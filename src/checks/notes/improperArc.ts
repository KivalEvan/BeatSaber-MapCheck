import type { PreparedArc, PreparedColorNote } from '../../beatmap/precalculate';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { type IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import {
   lerp,
   lowestDifferenceMod,
   nearEqual,
   NoteColor,
   NoteDirection,
   resolveNoteAngle,
} from 'bsmap';
import {
   type DirectedObject,
   type PositionedObject,
   PrecalculateKey,
   precalculated,
} from '../../beatmap/precalculate';
import { isNotePointing, isNotePointingRaw, noteDistance } from '../../beatmap/objects';
import {
   NoteResult,
   appendTimedNoteResult,
   createNoteExecutor,
   timedNoteResult,
} from './transitionalNoteResults';
import { improperArcDefinition, type IImproperArcParams } from './checks.definition.ts';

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

interface IArcTimeline {
   readonly objects: readonly IObjectContainer[];
   ordered?: boolean;
}

function canSeek(
   timeline: IArcTimeline,
   index: number,
   timing: PreparedArc['precalculated'],
): boolean {
   // Check ordering lazily when a long arc has enough candidates to repay the index.
   return (
      timing[PrecalculateKey.TAIL_SECOND_TIME] - timing[PrecalculateKey.SECOND_TIME] > 1 &&
      timeline.objects.length - index > 32 &&
      (timeline.ordered ??= hasOrderedArcTimes(timeline.objects))
   );
}

function firstArcCandidate<T>(
   objects: readonly T[],
   start: number,
   tooEarly: (object: T) => boolean,
): number {
   let end = objects.length;
   while (start < end) {
      const middle = start + Math.floor((end - start) / 2);
      if (tooEarly(objects[middle])) start = middle + 1;
      else end = middle;
   }
   return start;
}

function arcImproper(timeline: IArcTimeline, signal: AbortSignal) {
   const { objects: noteContainer } = timeline;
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
         const tail = unattachedTail(arcPrecalculatedData);

         let skipStart = -1;
         let skipEnd = -1;
         if (canSeek(timeline, i, arcPrecalculatedData)) {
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

function colorNoteIndex(objects: readonly IObjectContainer[]): Map<number, PreparedColorNote[]> {
   const index = new Map<number, PreparedColorNote[]>();
   for (const object of objects) {
      if (object.type !== ObjectContainerType.COLOR) continue;
      const { color } = object.data;
      const notes = index.get(color);
      if (notes) notes.push(object.data);
      else index.set(color, [object.data]);
   }
   return index;
}

function arcDisconnected(timeline: IArcTimeline, signal: AbortSignal) {
   const { objects: noteContainer } = timeline;
   const result: PreparedArc[] = [];
   let notesByColor: ReturnType<typeof colorNoteIndex> | undefined;
   for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const arc = noteContainer[i];
      if (arc.type !== ObjectContainerType.ARC) continue;
      const data = arc.data;
      const prepared = precalculated(data);
      const tailSecondTime = prepared[PrecalculateKey.TAIL_SECOND_TIME];
      const tail = unattachedTail(prepared);
      let start = i + 1;
      if (timeline.ordered && canSeek(timeline, i, prepared)) {
         const notes = (notesByColor ??= colorNoteIndex(noteContainer)).get(data.color);
         const nextNote = notes?.[firstArcCandidate(notes, 0, (note) => note.time <= data.time)];
         if (
            nextNote &&
            nextNote.color === data.color &&
            nextNote.time < data.tailTime &&
            precalculated(nextNote)[PrecalculateKey.SECOND_TIME] <= tailSecondTime + arcTailWindow
         ) {
            result.push(data);
            continue;
         }

         // With no intervening same-saber note, only the unattached tail can match.
         if (!tail) continue;
         start = firstArcCandidate(noteContainer, start, ({ data }) => {
            const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
            return seconds < tailSecondTime && !nearEqual(seconds, tailSecondTime, arcTailWindow);
         });
      }
      for (let j = start; j < len; j++) {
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

function arcHorizontalBounds(
   objects: readonly IObjectContainer[],
): readonly [number, number] | undefined {
   let min = Infinity;
   let max = -Infinity;
   for (const object of objects) {
      if (object.type !== ObjectContainerType.ARC) continue;
      const path = precalculated(object.data)[PrecalculateKey.BEZIER_PATH];
      for (let i = 1; i < path.length; i++) {
         const from = path[i - 1][0];
         // Include the rounded endpoint of the same interpolation used in the check.
         const to = lerp(1, from, path[i][0]);
         if (!Number.isFinite(from) || !Number.isFinite(to)) return;
         min = Math.min(min, from, to);
         max = Math.max(max, from, to);
      }
   }
   return [min, max];
}

function arcIntersect(timeline: IArcTimeline, signal: AbortSignal) {
   const { objects: noteContainer } = timeline;
   const bounds = timeline.ordered ? arcHorizontalBounds(noteContainer) : undefined;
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
         const candidates =
            !bounds || (bounds[0] - x < 0.5 && x - bounds[1] < 0.5) ? arcs.length : 0;
         search: for (let j = 0; j < candidates; j++) {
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
   const arcs = args.beatmap.orderedDifficulty.arcs;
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

function arcConnections(args: ICheckArgs, signal: AbortSignal): NoteResult[] {
   const arcs = args.beatmap.orderedDifficulty.arcs;
   const outgoing = new Map<PreparedColorNote, PreparedArc[]>();
   const swings = new Map<PreparedColorNote, readonly PreparedColorNote[]>();
   for (const swing of args.beatmap.swingAnalysis.container) {
      const notes = swing.data.filter(
         (note): note is PreparedColorNote => precalculated(note).kind === 'note',
      );
      if (notes.length > 1) for (const note of notes) swings.set(note, notes);
   }
   const direction = new Set<PreparedArc>();
   const attachment = new Set<PreparedArc>();
   const dotParity = new Set<PreparedArc>();
   for (const arc of arcs) {
      if (signal.aborted) return [];
      for (const note of precalculated(arc)[PrecalculateKey.HEAD_NOTES]) {
         const connected = outgoing.get(note);
         if (connected) connected.push(arc);
         else outgoing.set(note, [arc]);
         if (note.direction === NoteDirection.ANY && arc.direction !== NoteDirection.ANY)
            dotParity.add(arc);
         if (swings.get(note)?.some((other) => other.time > note.time)) attachment.add(arc);
         if (
            note.direction !== NoteDirection.ANY &&
            swings
               .get(note)
               ?.some(
                  (other) =>
                     other !== note &&
                     other.time === note.time &&
                     other.direction === note.direction &&
                     isNotePointingRaw(note, other, 0.001),
               )
         )
            attachment.add(arc);
      }
      for (const note of precalculated(arc)[PrecalculateKey.TAIL_NOTES]) {
         if (note.direction === NoteDirection.ANY) {
            if (arc.tailDirection !== NoteDirection.ANY) dotParity.add(arc);
         } else if (arc.tailDirection !== note.direction) direction.add(arc);
         if (swings.get(note)?.some((other) => other.time < note.time)) attachment.add(arc);
         if (
            note.direction !== NoteDirection.ANY &&
            swings
               .get(note)
               ?.some(
                  (other) =>
                     other !== note &&
                     other.time === note.time &&
                     other.direction === note.direction &&
                     isNotePointingRaw(other, note, 0.001),
               )
         )
            attachment.add(arc);
      }
   }
   for (const [note, connected] of outgoing) {
      if (signal.aborted) return [];
      if (note.direction === NoteDirection.ANY) continue;
      const hasMatchingDirection = connected.some((arc) => arc.direction === note.direction);
      for (const arc of connected) {
         if (
            !hasMatchingDirection ||
            arc.direction === NoteDirection.ANY ||
            lowestDifferenceMod(
               resolveNoteAngle(note.direction),
               resolveNoteAngle(arc.direction),
               360,
            ) > 45
         )
            direction.add(arc);
      }
   }
   const results: NoteResult[] = [];
   if (direction.size)
      results.push(
         timedNoteResult(
            'rank',
            'arc-direction',
            'Arc direction does not match its attached arrow note',
            [...direction],
         ),
      );
   if (attachment.size)
      results.push(
         timedNoteResult(
            'warning',
            'arc-attachment-review',
            'Review arc attachment within detected multinote swings',
            [...attachment],
         ),
      );
   if (dotParity.size)
      results.push(
         timedNoteResult(
            'warning',
            'arc-dot-parity-review',
            'Check that non-neutral arcs on dot notes follow parity',
            [...dotParity],
         ),
      );
   return results;
}

export function runLegacy(
   args: ICheckArgs,
   params: IImproperArcParams,
   signal: AbortSignal,
): NoteResult[] {
   const { noteContainer: objects, orderedDifficulty } = args.beatmap;
   if (
      orderedDifficulty.arcs.length === 0 &&
      !objects.some(({ type }) => type === ObjectContainerType.ARC)
   ) {
      return [];
   }
   const noteContainer = objects.toSorted(
      (a, b) =>
         a.data.time - b.data.time ||
         Number(b.type === ObjectContainerType.ARC) - Number(a.type === ObjectContainerType.ARC),
   );
   const timeline: IArcTimeline = { objects: noteContainer };
   const improper = arcImproper(timeline, signal);
   const disconnected = params.Disconnected ? arcDisconnected(timeline, signal) : [];
   const intersect = params.Intersected ? arcIntersect(timeline, signal) : [];
   const unrankable = params.Unrankable ? arcUnrankable(args, signal) : [];

   const results: NoteResult[] = [];
   appendTimedNoteResult(results, 'error', 'improper-arc', 'Improper arc', improper);
   appendTimedNoteResult(results, 'warning', 'disconnected-arc', 'Disconnected arc', disconnected);
   appendTimedNoteResult(results, 'warning', 'intersecting-arc', 'Intersecting arc', intersect);
   appendTimedNoteResult(results, 'rank', 'unrankable-arc', 'Unrankable arc', unrankable);

   if (params.Unrankable) results.push(...arcConnections(args, signal));

   return results;
}
export const improperArcExecutor = createNoteExecutor(improperArcDefinition, runLegacy);
