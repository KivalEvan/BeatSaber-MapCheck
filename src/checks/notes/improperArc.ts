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
   type PreparedArc,
   type PreparedColorNote,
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
import type { IImproperArcParams } from './checks.definition.ts';

function unattachedTail(data: PreparedArc['precalculated']): DirectedObject | undefined {
   if (data[PrecalculateKey.TAIL_NOTES].length) return;
   return {
      precalculated: {
         [PrecalculateKey.POSITION]: data[PrecalculateKey.TAIL_POSITION],
         [PrecalculateKey.ANGLE]: data[PrecalculateKey.TAIL_ANGLE],
      },
   };
}

const ARC_TAIL_WINDOW_SECONDS = 0.25;
const MIN_SEEK_DURATION_SECONDS = 1;
const MIN_SEEK_CANDIDATES = 32;
const INTERSECTION_RADIUS = 0.5;
const OVERLAP_LIMIT = 5;

function pointsTowardNearbyObject(
   tail: DirectedObject | undefined,
   tailTime: number,
   other: PositionedObject,
   otherTime: number,
): boolean {
   return (
      tail !== undefined &&
      nearEqual(tailTime, otherTime, ARC_TAIL_WINDOW_SECONDS) &&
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
      timing[PrecalculateKey.TAIL_SECOND_TIME] - timing[PrecalculateKey.SECOND_TIME] >
         MIN_SEEK_DURATION_SECONDS &&
      timeline.objects.length - index > MIN_SEEK_CANDIDATES &&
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

// Ordered long arcs can skip objects outside both endpoint beats and the tail window.
function arcEndpointGap(objects: readonly IObjectContainer[], index: number, arc: PreparedArc) {
   const tailSeconds = precalculated(arc)[PrecalculateKey.TAIL_SECOND_TIME];
   const headEnd = firstArcCandidate(
      objects,
      index + 1,
      ({ data }) => data.time <= arc.time || nearEqual(data.time, arc.time),
   );
   const tailStart = firstArcCandidate(objects, headEnd, ({ data }) => {
      if (data.time >= arc.tailTime || nearEqual(data.time, arc.tailTime)) return false;
      const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
      return seconds < tailSeconds && !nearEqual(seconds, tailSeconds, ARC_TAIL_WINDOW_SECONDS);
   });
   return { headEnd, tailStart };
}

function arcImproper(timeline: IArcTimeline, signal: AbortSignal) {
   const { objects } = timeline;
   const result: PreparedArc[] = [];
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return [];
      const object = objects[index];
      if (object.type !== ObjectContainerType.ARC) continue;
      const arc = object.data;
      if (nearEqual(arc.time, arc.tailTime)) {
         result.push(arc);
         continue;
      }
      const geometry = precalculated(arc);
      const tailSeconds = geometry[PrecalculateKey.TAIL_SECOND_TIME];
      const tail = unattachedTail(geometry);
      const gap = canSeek(timeline, index, geometry)
         ? arcEndpointGap(objects, index, arc)
         : undefined;
      for (let candidate = index; candidate < objects.length; candidate++) {
         if (candidate === gap?.headEnd) {
            candidate = gap.tailStart;
            if (candidate === objects.length) break;
         }
         if (signal.aborted) return [];
         const other = objects[candidate];
         const seconds = precalculated(other.data)[PrecalculateKey.SECOND_TIME];
         if (seconds > tailSeconds + ARC_TAIL_WINDOW_SECONDS) break;
         if (
            other.type !== ObjectContainerType.BOMB &&
            (other.type !== ObjectContainerType.COLOR || arc.color === other.data.color)
         )
            continue;

         const { posX, posY, time } = other.data;
         const onHead = arc.posX === posX && arc.posY === posY && nearEqual(time, arc.time);
         const onTail =
            arc.tailPosX === posX && arc.tailPosY === posY && nearEqual(time, arc.tailTime);
         if (onHead || onTail || pointsTowardNearbyObject(tail, tailSeconds, other.data, seconds)) {
            result.push(arc);
            break;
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
            precalculated(nextNote)[PrecalculateKey.SECOND_TIME] <=
               tailSecondTime + ARC_TAIL_WINDOW_SECONDS
         ) {
            result.push(data);
            continue;
         }

         // With no intervening same-saber note, only the unattached tail can match.
         if (!tail) continue;
         start = firstArcCandidate(noteContainer, start, ({ data }) => {
            const seconds = precalculated(data)[PrecalculateKey.SECOND_TIME];
            return (
               seconds < tailSecondTime &&
               !nearEqual(seconds, tailSecondTime, ARC_TAIL_WINDOW_SECONDS)
            );
         });
      }
      for (let j = start; j < len; j++) {
         if (signal.aborted) return [];
         const other = noteContainer[j];
         const otherSecondTime = precalculated(other.data)[PrecalculateKey.SECOND_TIME];
         if (otherSecondTime > tailSecondTime + ARC_TAIL_WINDOW_SECONDS) break;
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

function intersectsPath(
   path: PreparedArc['precalculated'][PrecalculateKey.BEZIER_PATH],
   x: number,
   y: number,
   time: number,
   signal: AbortSignal,
): boolean {
   for (let index = 1; index < path.length; index++) {
      if (signal.aborted) return false;
      const from = path[index - 1];
      const to = path[index];
      if (!(from[2] < time && time < to[2])) continue;

      const t = (time - from[2]) / (to[2] - from[2]);
      const dx = x - lerp(t, from[0], to[0]);
      const dy = y - lerp(t, from[1], to[1]);
      const dt = time - lerp(t, from[2], to[2]);
      if (Math.sqrt(dx ** 2 + dy ** 2 + dt ** 2) < INTERSECTION_RADIUS) return true;
   }
   return false;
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
            !bounds || (bounds[0] - x < INTERSECTION_RADIUS && x - bounds[1] < INTERSECTION_RADIUS)
               ? arcs.length
               : 0;
         for (let j = 0; j < candidates; j++) {
            if (signal.aborted) return [];
            const arc = precalculated(arcs[j]);
            if (
               object.type === ObjectContainerType.COLOR &&
               (arc[PrecalculateKey.HEAD_NOTES].includes(object.data) ||
                  arc[PrecalculateKey.TAIL_NOTES].includes(object.data))
            ) {
               continue;
            }
            if (intersectsPath(arc[PrecalculateKey.BEZIER_PATH], x, y, time, signal)) {
               result.push(object.data);
               break;
            }
            if (signal.aborted) return [];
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
         if (index <= OVERLAP_LIMIT) {
            if (tails.length > OVERLAP_LIMIT) tails.pop();
            tails.splice(index, 0, arc.tailTime);
         }
      }
      if (
         tailsByColor.some((tails) => tails.length > OVERLAP_LIMIT) ||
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

function attachesInsideSwing(
   note: PreparedColorNote,
   swing: readonly PreparedColorNote[] | undefined,
   endpoint: 'head' | 'tail',
): boolean {
   if (!swing) return false;
   // An arc should leave the last note of a swing and arrive at the first.
   const head = endpoint === 'head';
   if (swing.some((other) => (head ? other.time > note.time : other.time < note.time))) return true;
   if (note.direction === NoteDirection.ANY) return false;
   return swing.some(
      (other) =>
         other !== note &&
         other.time === note.time &&
         other.direction === note.direction &&
         (head ? isNotePointingRaw(note, other, 0.001) : isNotePointingRaw(other, note, 0.001)),
   );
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
         if (attachesInsideSwing(note, swings.get(note), 'head')) attachment.add(arc);
      }
      for (const note of precalculated(arc)[PrecalculateKey.TAIL_NOTES]) {
         if (note.direction === NoteDirection.ANY) {
            if (arc.tailDirection !== NoteDirection.ANY) dotParity.add(arc);
         } else if (arc.tailDirection !== note.direction) direction.add(arc);
         if (attachesInsideSwing(note, swings.get(note), 'tail')) attachment.add(arc);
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

function checkArcs(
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

export const improperArcExecutor = createNoteExecutor('improperArc', checkArcs);

export { checkArcs as runLegacy };
