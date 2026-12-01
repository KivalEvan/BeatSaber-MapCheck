import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';
import { lowestDifferenceMod, NoteDirection } from 'bsmap';
import { isNoteSwingable } from '../../beatmap/objects';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { parallelNotesDefinition, type IParallelNotesParams } from './parallelNotes.definition';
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

export function runLegacy(
   args: ICheckArgs,
   params: IParallelNotesParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesParallelNotes);

   return result.length
      ? [timedNoteResult('error', 'parallel-notes', 'Parallel notes', result)]
      : [];
}
export const parallelNotesExecutor = createNoteExecutor(parallelNotesDefinition, runLegacy);
