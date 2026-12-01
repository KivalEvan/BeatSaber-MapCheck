import type { PreparedColorNote } from '../../beatmap/precalculate';
import { isInline, NoteColor } from 'bsmap';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import { ICheckArgs } from '../../types';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { hitboxInlineDefinition, type IHitboxInlineParams } from './hitboxInline.definition';

const constant = 0;

function check(args: ICheckArgs, signal: AbortSignal) {
   const { timeProcessor, njs } = args.beatmap;

   const lastNote: { [key: number]: PreparedColorNote } = {};
   const swingNoteArray: { [key: number]: PreparedColorNote[] } = {
      [NoteColor.RED]: [],
      [NoteColor.BLUE]: [],
   };

   const arr: PreparedColorNote[] = [];
   for (let i = 0, len = args.beatmap.orderedDifficulty.colorNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      const note = args.beatmap.orderedDifficulty.colorNotes[i];
      if (lastNote[note.color]) {
         if (nextNoteSwing(note, lastNote[note.color], timeProcessor, swingNoteArray[note.color])) {
            swingNoteArray[note.color] = [];
         }
      }
      for (const other of swingNoteArray[(note.color + 1) % 2]) {
         if (signal.aborted) return [];
         // magic number 1.425 from saber length + good/bad hitbox
         // i wished i remembered what this was
         if (
            njs.value <
               1.425 /
                  (precalculated(note)[PrecalculateKey.SECOND_TIME] -
                     precalculated(other)[PrecalculateKey.SECOND_TIME] +
                     constant) &&
            isInline(note, other)
         ) {
            arr.push(note);
            break;
         }
      }
      lastNote[note.color] = note;
      swingNoteArray[note.color].push(note);
   }
   return arr;
}

export function runLegacy(
   args: ICheckArgs,
   params: IHitboxInlineParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = check(args, signal);

   return result.length ? [timedNoteResult('rank', 'hitbox-inline', 'Hitbox inline', result)] : [];
}
export const hitboxInlineExecutor = createNoteExecutor(hitboxInlineDefinition, runLegacy);
