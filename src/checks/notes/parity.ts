import { NoteColor, PosX, wrapper } from 'bsmap';
import { Parity } from 'bsmap/extensions/parity';
import { nextNoteSwing } from '../../beatmap/noteSwing';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteResult, createNoteExecutor, appendTimedNoteResult } from './transitionalNoteResults';
import type { IParityParams } from './checks.definition.ts';

interface ParityHand {
   analyzer: Parity<wrapper.IWrapColorNote, wrapper.IWrapBombNote>;
   swing: wrapper.IWrapColorNote[];
   bombs: wrapper.IWrapBombNote[];
   previousBombs: wrapper.IWrapBombNote[];
}

function checkParity(args: ICheckArgs, params: IParityParams, signal: AbortSignal): NoteResult[] {
   const { noteContainer, timeProcessor, orderedDifficulty } = args.beatmap;
   const { colorNotes, bombNotes } = orderedDifficulty;
   function createHand(color: number, column: number): ParityHand {
      return {
         analyzer: new Parity(
            colorNotes,
            bombNotes.filter(({ posX }) => posX === column),
            color,
            params.warningThres,
            params.errorThres,
            params.allowedRot,
         ),
         swing: [],
         bombs: [],
         previousBombs: [],
      };
   }

   const hands: Record<number, ParityHand> = {
      [NoteColor.RED]: createHand(NoteColor.RED, PosX.MIDDLE_LEFT),
      [NoteColor.BLUE]: createHand(NoteColor.BLUE, PosX.MIDDLE_RIGHT),
   };
   const warnings: wrapper.IWrapColorNote[] = [];
   const errors: wrapper.IWrapColorNote[] = [];

   function checkSwing({ analyzer, swing, bombs, previousBombs }: ParityHand) {
      // Same-beat bombs follow notes. Let the analyzer apply its reset cutoff across both swings.
      const nearbyBombs = bombs.length ? previousBombs.concat(bombs) : previousBombs;
      const status = analyzer.check(swing, nearbyBombs);
      if (status === 'warning') warnings.push(swing[0]);
      if (status === 'error') errors.push(swing[0]);
      return nearbyBombs;
   }

   for (const item of noteContainer) {
      if (signal.aborted) return [];
      if (item.type === ObjectContainerType.BOMB) {
         hands[NoteColor.RED].bombs.push(item.data);
         hands[NoteColor.BLUE].bombs.push(item.data);
         continue;
      }
      if (item.type !== ObjectContainerType.COLOR) continue;
      const note = item.data;
      const hand = hands[note.color];
      const previous = hand.swing.at(-1);
      if (previous && nextNoteSwing(note, previous, timeProcessor, hand.swing)) {
         const nearbyBombs = checkSwing(hand);
         hand.analyzer.next(hand.swing, nearbyBombs);
         hand.previousBombs = hand.bombs;
         hand.bombs = [];
         hand.swing = [];
      }
      hand.swing.push(note);
   }
   for (const color of [NoteColor.RED, NoteColor.BLUE]) {
      if (signal.aborted) return [];
      const hand = hands[color];
      if (hand.swing.length) checkSwing(hand);
   }

   const results: NoteResult[] = [];
   appendTimedNoteResult(results, 'warning', 'parity-warning', 'Parity warning', warnings);
   appendTimedNoteResult(results, 'error', 'parity-error', 'Parity error', errors);
   return results;
}

export const parityExecutor = createNoteExecutor('parity', checkParity);

export { checkParity as runLegacy };
