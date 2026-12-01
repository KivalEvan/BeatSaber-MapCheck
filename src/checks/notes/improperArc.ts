import type { PreparedArc } from '../../beatmap/precalculate';
import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { nearEqual, normalize, NoteColor, NoteDirection, Vector3, vectorDistance } from 'bsmap';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { vectorLerp } from '../../utils/vector';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteResult, runTransitionalNote, timedNoteResult } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { improperArcDefinition, type IImproperArcParams } from './improperArc.definition';

function tailPoint(arc: PreparedArc) {
   return {
      precalculated: {
         [PrecalculateKey.POSITION]: precalculated(arc)[PrecalculateKey.TAIL_POSITION],
      },
   };
}

function tailNote(arc: PreparedArc) {
   return {
      precalculated: {
         [PrecalculateKey.POSITION]: precalculated(arc)[PrecalculateKey.TAIL_POSITION],
         [PrecalculateKey.ANGLE]: precalculated(arc)[PrecalculateKey.TAIL_ANGLE],
      },
   };
}

function arcImproper(noteContainer: ICheckArgs['beatmap']['noteContainer'], signal: AbortSignal) {
   const result: PreparedArc[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const arc = noteContainer[i];
      if (arc.type === ObjectContainerType.ARC) {
         const arcData = arc.data;
         const arcPrecalculatedData = precalculated(arcData);
         if (nearEqual(arcData.time, arcData.tailTime)) {
            result.push(arcData);
            continue;
         }
         const tailSecondTime = arcPrecalculatedData[PrecalculateKey.TAIL_SECOND_TIME];
         const tailNotes = arcPrecalculatedData[PrecalculateKey.TAIL_NOTES];
         const tail = tailNotes.length ? undefined : tailNote(arcData);

         for (let j = i; j < len; j++) {
            if (signal.aborted) return [];
            const other = noteContainer[j];
            const otherData = other.data;
            const otherSecondTime = precalculated(otherData)[PrecalculateKey.SECOND_TIME];
            if (otherSecondTime > tailSecondTime + 0.25) {
               break;
            }
            if (other.type === ObjectContainerType.COLOR) {
               if (
                  arcData.color !== otherData.color &&
                  ((arcData.posX === otherData.posX &&
                     arcData.posY === otherData.posY &&
                     nearEqual(otherData.time, arcData.time)) ||
                     (arcData.tailPosX === otherData.posX &&
                        arcData.tailPosY === otherData.posY &&
                        nearEqual(otherData.time, arcData.tailTime)) ||
                     (!tailNotes.length &&
                        nearEqual(tailSecondTime, otherSecondTime, 0.25) &&
                        noteDistance(tail!, otherData) <= 1.5 &&
                        isNotePointing(tail!, otherData, 15)))
               ) {
                  result.push(arcData);
                  break;
               }
            }
            if (other.type === ObjectContainerType.BOMB) {
               if (
                  (arcData.posX === otherData.posX &&
                     arcData.posY === otherData.posY &&
                     nearEqual(otherData.time, arcData.time)) ||
                  (arcData.tailPosX === otherData.posX &&
                     arcData.tailPosY === otherData.posY &&
                     nearEqual(otherData.time, arcData.tailTime)) ||
                  (!tailNotes.length &&
                     nearEqual(tailSecondTime, otherSecondTime, 0.25) &&
                     noteDistance(tail!, otherData) <= 1.5 &&
                     isNotePointing(tail!, otherData, 15))
               ) {
                  result.push(arcData);
                  break;
               }
            }
         }
      }
   }
   return result;
}

function arcDisconnected(
   noteContainer: ICheckArgs['beatmap']['noteContainer'],
   signal: AbortSignal,
) {
   const result: PreparedArc[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const arc = noteContainer[i];
      if (arc.type === ObjectContainerType.ARC) {
         for (let j = i + 1; j < len; j++) {
            if (signal.aborted) return [];
            const other = noteContainer[j];
            if (
               precalculated(other.data)[PrecalculateKey.SECOND_TIME] >
               precalculated(arc.data)[PrecalculateKey.TAIL_SECOND_TIME] + 0.25
            ) {
               break;
            }
            if (other.type === ObjectContainerType.COLOR) {
               if (
                  (other.data.color === arc.data.color &&
                     arc.data.time < other.data.time &&
                     other.data.time < arc.data.tailTime) ||
                  (!precalculated(arc.data)[PrecalculateKey.TAIL_NOTES].length &&
                     nearEqual(
                        precalculated(arc.data)[PrecalculateKey.TAIL_SECOND_TIME],
                        precalculated(other.data)[PrecalculateKey.SECOND_TIME],
                        0.25,
                     ) &&
                     noteDistance(tailPoint(arc.data), other.data) <= 1.5 &&
                     isNotePointing(tailNote(arc.data), other.data, 15))
               ) {
                  result.push(arc.data);
                  break;
               }
            }
         }
      }
   }

   return result;
}

function arcIntersect(noteContainer: ICheckArgs['beatmap']['noteContainer'], signal: AbortSignal) {
   const result = [];
   let arcs: PreparedArc[] = [];
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const object = noteContainer[i];
      if (object.type === ObjectContainerType.ARC) {
         arcs.push(object.data);
         continue;
      }

      if (
         object.type === ObjectContainerType.COLOR ||
         object.type === ObjectContainerType.BOMB ||
         object.type === ObjectContainerType.LINK
      ) {
         search: for (let j = 0; j < arcs.length; j++) {
            if (signal.aborted) return [];
            const arc = arcs[j];
            if (
               object.type === ObjectContainerType.COLOR &&
               (precalculated(arc)[PrecalculateKey.HEAD_NOTES].includes(object.data) ||
                  precalculated(arc)[PrecalculateKey.TAIL_NOTES].includes(object.data))
            ) {
               continue;
            }
            const bezier: Vector3[] = precalculated(arc)[PrecalculateKey.BEZIER_PATH];
            let prevPoint = bezier[0];
            for (let k = 1; k < bezier.length; k++) {
               if (signal.aborted) return [];
               const currPoint = bezier[k];
               if (
                  prevPoint[2] < precalculated(object.data)[PrecalculateKey.SECOND_TIME] &&
                  precalculated(object.data)[PrecalculateKey.SECOND_TIME] < currPoint[2] &&
                  vectorDistance(
                     [
                        ...precalculated(object.data)[PrecalculateKey.POSITION],
                        precalculated(object.data)[PrecalculateKey.SECOND_TIME],
                     ],
                     vectorLerp(
                        prevPoint,
                        currPoint,
                        normalize(
                           precalculated(object.data)[PrecalculateKey.SECOND_TIME],
                           prevPoint[2],
                           currPoint[2],
                        ),
                     ),
                  ) < 0.5
               ) {
                  result.push(object.data);
                  break search;
               }
               prevPoint = currPoint;
            }
         }
      }

      arcs = arcs.filter((a) => a.tailTime > object.data.time);
   }

   return result;
}

function arcUnrankable(args: ICheckArgs, signal: AbortSignal) {
   const arcs = args.beatmap.data.difficulty.arcs;
   const overlapLimit = 5;
   const tailsByColor: [number[], number[]] = [[], []];
   const result = [];
   for (const arc of arcs) {
      if (signal.aborted) return [];
      for (const tails of tailsByColor) {
         while (tails.length && !(tails[tails.length - 1] > arc.time)) tails.pop();
      }
      if (arc.tailTime > arc.time) {
         // A discarded tail expires no later than the six retained for its color.
         const tails = tailsByColor[arc.color === NoteColor.BLUE ? 1 : 0];
         let index = tails.length;
         while (index > 0 && tails[index - 1] < arc.tailTime) index--;
         if (index <= overlapLimit) {
            if (tails.length > overlapLimit) tails.pop();
            tails.splice(index, 0, arc.tailTime);
         }
      }
      if (
         tailsByColor.some((tails) => tails.length > overlapLimit) ||
         (precalculated(arc)[PrecalculateKey.HEAD_NOTES].length &&
            arc.direction === NoteDirection.ANY) ||
         arc.lengthMultiplier < 0.1 ||
         arc.lengthMultiplier > 1.5 ||
         arc.tailLengthMultiplier < 0.1 ||
         arc.tailLengthMultiplier > 1.5 ||
         (!precalculated(arc)[PrecalculateKey.HEAD_NOTES].length &&
            !precalculated(arc)[PrecalculateKey.TAIL_NOTES].length)
      ) {
         result.push(arc);
      }
   }

   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IImproperArcParams,
   signal: AbortSignal,
): NoteResult[] {
   const noteContainer = [...args.beatmap.noteContainer]
      .sort((a, b) =>
         a.type !== ObjectContainerType.ARC ? 1 : b.type !== ObjectContainerType.ARC ? -1 : 0,
      )
      .sort((a, b) => a.data.time - b.data.time);
   const improper = arcImproper(noteContainer, signal);
   const disconnected = params.Disconnected ? arcDisconnected(noteContainer, signal) : [];
   const intersect = params.Intersected ? arcIntersect(noteContainer, signal) : [];
   const unrankable = params.Unrankable ? arcUnrankable(args, signal) : [];

   const results: NoteResult[] = [];
   if (improper.length) {
      results.push(timedNoteResult('error', 'improper-arc', 'Improper arc', improper));
   }

   if (disconnected.length) {
      results.push(
         timedNoteResult('warning', 'disconnected-arc', 'Disconnected arc', disconnected),
      );
   }

   if (intersect.length) {
      results.push(timedNoteResult('warning', 'intersecting-arc', 'Intersecting arc', intersect));
   }

   if (unrankable.length) {
      results.push(timedNoteResult('rank', 'unrankable-arc', 'Unrankable arc', unrankable));
   }

   return results;
}
export const improperArcExecutor: ICheckExecutor<IImproperArcParams> = {
   id: improperArcDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(improperArcDefinition.id, context, params, signal, runLegacy);
   },
};
