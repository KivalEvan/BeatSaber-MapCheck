import { ICheckArgs } from '../../types';
import { ObjectContainerType } from '../../beatmap/container';
import type { PreparedColorNote } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection } from 'bsmap';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { handclapDefinition, type IHandclapParams } from './handclap.definition';
import { nearbyNoteMatches, type HitboxObject } from './nearbyNoteMatches';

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

export function runLegacy(
   args: ICheckArgs,
   params: IHandclapParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesHandclap);

   return result.length
      ? [timedNoteResult('error', 'handclap-pattern', 'Handclap pattern', result)]
      : [];
}
export const handclapExecutor = createNoteExecutor(handclapDefinition, runLegacy);
