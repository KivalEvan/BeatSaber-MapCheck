import type { ICheckArgs } from '../../types/checks/contracts.ts';
import type { IBeatmapContainer } from '../../beatmap/container.ts';
import { isInline, wrapper } from 'bsmap';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { stackedNoteDefinition, type IStackedNoteParams } from './checks.definition.ts';

function checkNote(map: IBeatmapContainer, signal: AbortSignal) {
   const colorNotes = map.orderedDifficulty.colorNotes;

   const result: wrapper.IWrapBaseObject[] = [];
   // to avoid multiple of stack popping up, ignore anything within this time
   let lastTime = -Infinity;
   for (let i = 0, len = colorNotes.length; i < len; i++) {
      if (signal.aborted) return [];
      if (precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME] < lastTime + 0.01) {
         continue;
      }
      for (let j = i + 1; j < len; j++) {
         if (signal.aborted) return [];
         if (
            precalculated(colorNotes[j])[PrecalculateKey.SECOND_TIME] >
            precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME] + 0.01
         ) {
            break;
         }
         if (isInline(colorNotes[j], colorNotes[i])) {
            result.push(colorNotes[i]);
            lastTime = precalculated(colorNotes[i])[PrecalculateKey.SECOND_TIME];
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

export function runLegacy(
   args: ICheckArgs,
   params: IStackedNoteParams,
   signal: AbortSignal,
): NoteResult[] {
   const resultNote = checkNote(args.beatmap, signal);
   const resultBomb = checkBomb(args.beatmap, signal);

   const results: NoteResult[] = [];
   if (resultNote.length) {
      results.push(timedNoteResult('error', 'stacked-note', 'Stacked note', resultNote));
   }
   if (resultBomb.length) {
      results.push(timedNoteResult('error', 'stacked-bomb', 'Stacked bomb', resultBomb));
   }

   return results;
}
export const stackedNoteExecutor = createNoteExecutor(stackedNoteDefinition, runLegacy);
