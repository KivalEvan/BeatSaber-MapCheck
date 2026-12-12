import { sortObjectFn } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import type { IAcceptablePrecParams } from './checks.definition.ts';

function checkBeatPrecision(
   args: ICheckArgs,
   params: IAcceptablePrecParams,
   signal: AbortSignal,
): NoteResult[] {
   if (!params.prec.length) return [];
   const result = [];
   for (const swing of args.beatmap.swingAnalysis.container) {
      if (signal.aborted) return [];
      const note = swing.data.toSorted(sortObjectFn)[0];
      const beat = precalculated(note)[PrecalculateKey.BEAT_TIME];
      const onGrid = params.prec.some((precision) => {
         const step = 1 / precision;
         const remainder = (beat + 0.001) % step;
         return (remainder < 0 ? remainder + step : remainder) < 0.01;
      });
      if (!onGrid) result.push(note);
   }
   return result.length
      ? [timedNoteResult('warning', 'off-beat-precision', 'Off-beat precision', result)]
      : [];
}

export const acceptablePrecExecutor = createNoteExecutor('acceptablePrec', checkBeatPrecision);

export { checkBeatPrecision as runLegacy };
