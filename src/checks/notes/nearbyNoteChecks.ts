import { NoteDirection, lowestDifferenceMod } from 'bsmap';
import {
   ObjectContainerType,
   type IObjectContainer,
   type IObjectContainerBomb,
   type IObjectContainerColor,
} from '../../beatmap/container.ts';
import {
   PrecalculateKey,
   precalculated,
   type PreparedColorNote,
} from '../../beatmap/precalculate.ts';
import { isNotePointing, noteDistance, isNoteSwingable } from '../../beatmap/objects.ts';
import { createTimedNoteExecutor } from './transitionalNoteResults.ts';
import {
   hitboxPathDefinition,
   parallelNotesDefinition,
   handclapDefinition,
} from './checks.definition.ts';

type HitboxObject = IObjectContainerColor | IObjectContainerBomb;
const timeTolerance = 0.01;

function nearbyNoteMatches(
   noteContainer: readonly IObjectContainer[],
   signal: AbortSignal,
   matches: (note: PreparedColorNote, other: HitboxObject) => boolean,
): PreparedColorNote[] {
   const objects = noteContainer.filter(
      (object) =>
         object.type === ObjectContainerType.COLOR || object.type === ObjectContainerType.BOMB,
   );
   const result: PreparedColorNote[] = [];
   let lastMatchTime = -Infinity;
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return [];
      const object = objects[index];
      if (object.type !== ObjectContainerType.COLOR) continue;
      const note = object.data;
      const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
      if (time < lastMatchTime + timeTolerance || note.direction === NoteDirection.ANY) continue;
      for (let otherIndex = index + 1; otherIndex < objects.length; otherIndex++) {
         if (signal.aborted) return [];
         const other = objects[otherIndex];
         if (precalculated(other.data)[PrecalculateKey.SECOND_TIME] > time + timeTolerance) break;
         // The cutoff applies to the next note, so keep multiple matches for this one.
         if (matches(note, other)) {
            result.push(note);
            lastMatchTime = time;
         }
      }
   }
   return result;
}

function matchesHitboxPath(current: PreparedColorNote, target: HitboxObject): boolean {
   const { type, data: other } = target;
   if (type === ObjectContainerType.COLOR && current.color === other.color) return false;
   return (
      noteDistance(current, other) <= 2 &&
      (!isNotePointing(current, other, 150) ||
         (type === ObjectContainerType.COLOR &&
            other.direction !== NoteDirection.ANY &&
            !isNotePointing(other, current, 150)))
   );
}

export const hitboxPathExecutor = createTimedNoteExecutor(
   hitboxPathDefinition,
   'error',
   'hitbox-path',
   'Hitbox path',
   (args, signal) => nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesHitboxPath),
);

function matchesParallelNotes(current: PreparedColorNote, target: HitboxObject): boolean {
   if (target.type !== ObjectContainerType.COLOR) return false;
   const other = target.data;
   if (
      current.color !== other.color ||
      other.direction === NoteDirection.ANY ||
      lowestDifferenceMod(
         precalculated(current)[PrecalculateKey.ANGLE],
         precalculated(other)[PrecalculateKey.ANGLE],
         360,
      ) > 45
   )
      return false;
   return !isNoteSwingable(current, other, 30);
}

export const parallelNotesExecutor = createTimedNoteExecutor(
   parallelNotesDefinition,
   'error',
   'parallel-notes',
   'Parallel notes',
   (args, signal) => nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesParallelNotes),
);

function matchesHandclap(current: PreparedColorNote, target: HitboxObject): boolean {
   if (target.type !== ObjectContainerType.COLOR) return false;
   const other = target.data;
   if (current.color === other.color || other.direction === NoteDirection.ANY) return false;

   const distance = noteDistance(current, other);
   return (
      (distance <= 1 && isNotePointing(current, other, 45) && isNotePointing(other, current, 45)) ||
      (distance <= 1.5 &&
         isNotePointing(current, other, 30) &&
         isNotePointing(other, current, 30)) ||
      (distance <= 2 && isNotePointing(current, other, 15) && isNotePointing(other, current, 15)) ||
      (distance <= 1 &&
         !isNotePointing(current, other, 135 - 0.001) &&
         !isNotePointing(other, current, 135 - 0.001)) ||
      (distance <= 1.5 &&
         !isNotePointing(current, other, 160 - 0.001) &&
         !isNotePointing(other, current, 160 - 0.001))
   );
}

export const handclapExecutor = createTimedNoteExecutor(
   handclapDefinition,
   'error',
   'handclap-pattern',
   'Handclap pattern',
   (args, signal) => nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesHandclap),
);
