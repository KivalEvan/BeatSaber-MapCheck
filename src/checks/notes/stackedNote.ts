import type { ICheckArgs } from '../../types/checks/contracts.ts';
import type { IBeatmapContainer } from '../../beatmap/container.ts';
import { isInline, wrapper } from 'bsmap';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, appendTimedNoteResult } from './transitionalNoteResults';
import type { IStackedNoteParams } from './checks.definition.ts';

const NOTE_STACK_SECONDS = 0.01;

function checkNote(map: IBeatmapContainer, signal: AbortSignal) {
   const colorNotes = map.orderedDifficulty.colorNotes;

   const result: wrapper.IWrapBaseObject[] = [];
   let lastStack = -Infinity;
   for (let i = 0; i < colorNotes.length; i++) {
      if (signal.aborted) return [];
      const note = colorNotes[i];
      const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
      // Suppress nearby starting notes, but report each match for the current one.
      if (time < lastStack + NOTE_STACK_SECONDS) continue;
      for (let j = i + 1; j < colorNotes.length; j++) {
         if (signal.aborted) return [];
         const other = colorNotes[j];
         if (precalculated(other)[PrecalculateKey.SECOND_TIME] > time + NOTE_STACK_SECONDS) break;
         if (isInline(other, note)) {
            result.push(note);
            lastStack = time;
         }
      }
   }
   return result;
}

const BOMB_LOOKAHEAD_SECONDS = 1;
const BOMB_NEAR_SECONDS = 0.02;
const BOMB_NJS_SCALE = 2;

function checkBomb(map: IBeatmapContainer, signal: AbortSignal) {
   const { value: njs } = map.njs;
   const bombNotes = map.orderedDifficulty.bombNotes;
   const result: wrapper.IWrapBaseObject[] = [];
   const canLimitWindow =
      njs >= BOMB_LOOKAHEAD_SECONDS * BOMB_NJS_SCALE &&
      bombNotes.every((bomb, index) => {
         const time = precalculated(bomb)[PrecalculateKey.SECOND_TIME];
         return (
            typeof bomb.posX === 'number' &&
            typeof bomb.posY === 'number' &&
            Number.isFinite(time) &&
            (index === 0 ||
               time >= precalculated(bombNotes[index - 1])[PrecalculateKey.SECOND_TIME])
         );
      });
   for (let i = 0, len = bombNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      const bomb = bombNotes[i];
      const time = precalculated(bomb)[PrecalculateKey.SECOND_TIME];
      const futureLimit = time + BOMB_LOOKAHEAD_SECONDS;
      const nearLimit = time + BOMB_NEAR_SECONDS;
      const onlyNearby = canLimitWindow && njs >= (futureLimit - time) * BOMB_NJS_SCALE;
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         const other = bombNotes[j];
         const otherTime = precalculated(other)[PrecalculateKey.SECOND_TIME];
         // When the complete scan window is too short for an NJS match, the near limit is enough.
         if (otherTime > futureLimit || (onlyNearby && otherTime >= nearLimit)) break;
         if (
            isInline(bomb, other) &&
            (njs < (otherTime - time) * BOMB_NJS_SCALE || otherTime < nearLimit)
         )
            result.push(bomb);
      }
   }
   return result;
}

function checkStacks(
   args: ICheckArgs,
   _params: IStackedNoteParams,
   signal: AbortSignal,
): NoteResult[] {
   const results: NoteResult[] = [];
   appendTimedNoteResult(
      results,
      'error',
      'stacked-note',
      'Stacked note',
      checkNote(args.beatmap, signal),
   );
   appendTimedNoteResult(
      results,
      'error',
      'stacked-bomb',
      'Stacked bomb',
      checkBomb(args.beatmap, signal),
   );
   return results;
}

export const stackedNoteExecutor = createNoteExecutor('stackedNote', checkStacks);

export { checkStacks as runLegacy };
