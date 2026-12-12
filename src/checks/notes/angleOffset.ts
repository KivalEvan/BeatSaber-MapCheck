import { NoteDirection, wrapper } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, appendTimedNoteResult } from './transitionalNoteResults';
import type { IAngleOffsetParams } from './checks.definition.ts';

function checkAngleOffsets(
   args: ICheckArgs,
   params: IAngleOffsetParams,
   _signal: AbortSignal,
): NoteResult[] {
   const results: NoteResult[] = [];
   const directionalAngles: wrapper.IWrapColorNote[] = [];
   const negativeAngles: wrapper.IWrapColorNote[] = [];
   const excessAngles: wrapper.IWrapColorNote[] = [];
   if (!params.Unrankable && !params.Negative && !params.Excess) return results;

   for (const note of args.beatmap.data.difficulty.colorNotes) {
      const { direction, angleOffset } = note;
      const isDot = direction === NoteDirection.ANY;
      const checkOffset = params['Ignore Snap'] || !precalculated(note)[PrecalculateKey.SNAPPED];
      // A dot must use a multiple of 45 degrees even when its angle was snapped.
      if (params.Unrankable && (isDot ? angleOffset % 45 !== 0 : checkOffset && angleOffset !== 0))
         directionalAngles.push(note);
      if (!checkOffset) continue;
      if (params.Negative && angleOffset < 0) negativeAngles.push(note);
      if (params.Excess && Math.abs(angleOffset) >= (isDot ? 90 : 45)) excessAngles.push(note);
   }
   appendTimedNoteResult(
      results,
      'rank',
      'unrankable-angle-offset',
      'Unrankable angle offset',
      directionalAngles,
   );
   appendTimedNoteResult(
      results,
      'info',
      'negative-angle-offset',
      'Negative angle offset',
      negativeAngles,
   );
   appendTimedNoteResult(
      results,
      'info',
      'excess-angle-offset',
      'Excess angle offset',
      excessAngles,
   );
   return results;
}

export const angleOffsetExecutor = createNoteExecutor('angleOffset', checkAngleOffsets);

export { checkAngleOffsets as runLegacy };
