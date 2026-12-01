import type { PreparedArc } from '../../beatmap/precalculate';
import { ICheckArgs } from '../../types';
import { type IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { lerp, nearEqual, NoteColor, NoteDirection } from 'bsmap';
import {
   type DirectedObject,
   type PositionedObject,
   PrecalculateKey,
   precalculated,
} from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteResult, appendTimedNoteResult, createNoteExecutor } from './transitionalNoteResults';
import { improperArcDefinition, type IImproperArcParams } from './improperArc.definition';

function unattachedTail(data: PreparedArc['precalculated']): DirectedObject | undefined {
   if (data[PrecalculateKey.TAIL_NOTES].length) return;
   return {
      precalculated: {
         [PrecalculateKey.POSITION]: data[PrecalculateKey.TAIL_POSITION],
         [PrecalculateKey.ANGLE]: data[PrecalculateKey.TAIL_ANGLE],
      },
   };
}

const arcTailWindow = 0.25;

function pointsTowardNearbyObject(
   tail: DirectedObject | undefined,
   tailTime: number,
   other: PositionedObject,
   otherTime: number,
): boolean {
   return (
      tail !== undefined &&
      nearEqual(tailTime, otherTime, arcTailWindow) &&
      noteDistance(tail, other) <= 1.5 &&
      isNotePointing(tail, other, 15)
   );
}

function hasOrderedArcTimes(objects: readonly IObjectContainer[]): boolean {
   let previousBeat = -Infinity;
   let previousSeconds = -Infinity;
   for (const { data } of objects) {
      const { time } = data;
      const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
      if (
         !Number.isFinite(time) ||
         !Number.isFinite(seconds) ||
         time < previousBeat ||
         seconds < previousSeconds
      )
         return false;
      previousBeat = time;
      previousSeconds = seconds;
   }
   return true;
}

function firstArcCandidate(
   objects: readonly IObjectContainer[],
   start: number,
   tooEarly: (object: IObjectContainer) => boolean,
): number {
   let end = objects.length;
   while (start < end) {
      const middle = start + Math.floor((end - start) / 2);
      if (tooEarly(objects[middle])) start = middle + 1;
      else end = middle;
   }
   return start;
}

function arcImproper(noteContainer: ICheckArgs['beatmap']['noteContainer'], signal: AbortSignal) {
   const result: PreparedArc[] = [];
   let orderedTimes: boolean | undefined;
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
         const tail = unattachedTail(arcPrecalculatedData);

         let skipStart = -1;
         let skipEnd = -1;
         if (
            // Short arcs rarely repay two searches. Leave them on the local scan.
            tailSecondTime - arcPrecalculatedData[PrecalculateKey.SECOND_TIME] > 1 &&
            len - i > 32 &&
            (orderedTimes ??= hasOrderedArcTimes(noteContainer))
         ) {
            // The middle can match neither endpoint beat nor the tail's time window.
            const head = arcData.time;
            const tailBeat = arcData.tailTime;
            const headEnd = firstArcCandidate(
               noteContainer,
               i + 1,
               ({ data }) => data.time <= head || nearEqual(data.time, head),
            );
            const tailStart = firstArcCandidate(noteContainer, headEnd, ({ data }) => {
               if (data.time >= tailBeat || nearEqual(data.time, tailBeat)) return false;
               const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
               return (
                  seconds < tailSecondTime && !nearEqual(seconds, tailSecondTime, arcTailWindow)
               );
            });
            if (headEnd < tailStart) {
               skipStart = headEnd;
               skipEnd = tailStart;
            }
         }

         for (let j = i; j < len; j = j + 1 === skipStart ? skipEnd : j + 1) {
            if (signal.aborted) return [];
            const other = noteContainer[j];
            const otherData = other.data;
            const otherSecondTime = precalculated(otherData)[PrecalculateKey.SECOND_TIME];
            if (otherSecondTime > tailSecondTime + arcTailWindow) {
               break;
            }
            if (
               other.type !== ObjectContainerType.BOMB &&
               (other.type !== ObjectContainerType.COLOR || arcData.color === other.data.color)
            ) {
               continue;
            }
            if (
               (arcData.posX === otherData.posX &&
                  arcData.posY === otherData.posY &&
                  nearEqual(otherData.time, arcData.time)) ||
               (arcData.tailPosX === otherData.posX &&
                  arcData.tailPosY === otherData.posY &&
                  nearEqual(otherData.time, arcData.tailTime)) ||
               pointsTowardNearbyObject(tail, tailSecondTime, otherData, otherSecondTime)
            ) {
               result.push(arcData);
               break;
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
      if (arc.type !== ObjectContainerType.ARC) continue;
      const data = arc.data;
      const prepared = precalculated(data);
      const tailSecondTime = prepared[PrecalculateKey.TAIL_SECOND_TIME];
      const tail = unattachedTail(prepared);
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         const other = noteContainer[j];
         const otherSecondTime = precalculated(other.data)[PrecalculateKey.SECOND_TIME];
         if (otherSecondTime > tailSecondTime + arcTailWindow) break;
         if (other.type !== ObjectContainerType.COLOR) continue;
         if (
            (other.data.color === data.color &&
               data.time < other.data.time &&
               other.data.time < data.tailTime) ||
            pointsTowardNearbyObject(tail, tailSecondTime, other.data, otherSecondTime)
         ) {
            result.push(data);
            break;
         }
      }
   }
   return result;
}

function arcIntersect(noteContainer: ICheckArgs['beatmap']['noteContainer'], signal: AbortSignal) {
   const result = [];
   const arcs: PreparedArc[] = [];
   let nextTail = Infinity;
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const object = noteContainer[i];
      if (object.type === ObjectContainerType.ARC) {
         arcs.push(object.data);
         const tail = object.data.tailTime;
         nextTail = typeof tail === 'number' ? Math.min(nextTail, tail) : NaN;
         continue;
      }
      if (!arcs.length) continue;

      if (
         object.type === ObjectContainerType.COLOR ||
         object.type === ObjectContainerType.BOMB ||
         object.type === ObjectContainerType.LINK
      ) {
         const data = precalculated(object.data);
         const time = data[PrecalculateKey.SECOND_TIME];
         const [x, y] = data[PrecalculateKey.POSITION];
         search: for (let j = 0; j < arcs.length; j++) {
            if (signal.aborted) return [];
            const arc = precalculated(arcs[j]);
            if (
               object.type === ObjectContainerType.COLOR &&
               (arc[PrecalculateKey.HEAD_NOTES].includes(object.data) ||
                  arc[PrecalculateKey.TAIL_NOTES].includes(object.data))
            ) {
               continue;
            }
            const path = arc[PrecalculateKey.BEZIER_PATH];
            for (let k = 1; k < path.length; k++) {
               if (signal.aborted) return [];
               const from = path[k - 1];
               const to = path[k];
               if (!(from[2] < time && time < to[2])) continue;

               const t = (time - from[2]) / (to[2] - from[2]);
               const dx = x - lerp(t, from[0], to[0]);
               const dy = y - lerp(t, from[1], to[1]);
               const dt = time - lerp(t, from[2], to[2]);
               if (Math.sqrt(dx ** 2 + dy ** 2 + dt ** 2) < 0.5) {
                  result.push(object.data);
                  break search;
               }
            }
         }
      }

      const beat = object.data.time;
      if (typeof beat === 'number' && nextTail > beat) continue;

      // An arc remains eligible for the object that first reaches its tail.
      nextTail = Infinity;
      let remaining = 0;
      for (const arc of arcs) {
         const tail = arc.tailTime;
         if (tail > beat) {
            arcs[remaining++] = arc;
            nextTail = typeof tail === 'number' ? Math.min(nextTail, tail) : NaN;
         }
      }
      arcs.length = remaining;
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
   appendTimedNoteResult(results, 'error', 'improper-arc', 'Improper arc', improper);
   appendTimedNoteResult(results, 'warning', 'disconnected-arc', 'Disconnected arc', disconnected);
   appendTimedNoteResult(results, 'warning', 'intersecting-arc', 'Intersecting arc', intersect);
   appendTimedNoteResult(results, 'rank', 'unrankable-arc', 'Unrankable arc', unrankable);

   return results;
}
export const improperArcExecutor = createNoteExecutor(improperArcDefinition, runLegacy);
