import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { lowestDifferenceMod, NoteDirection } from 'bsmap';
import { isNoteSwingable } from '../../beatmap/objects';
import { createTimedNoteExecutor } from './transitionalNoteResults';
import { parallelNotesDefinition } from './parallelNotes.definition';
import { nearbyNoteMatches, type HitboxObject } from './nearbyNoteMatches';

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
