import { sortObjectFn } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { acceptablePrecDefinition, type IAcceptablePrecParams } from './checks.definition.ts';

export function runLegacy(
   args: ICheckArgs,
   params: IAcceptablePrecParams,
   signal: AbortSignal,
): NoteResult[] {
   const result = [];
   for (const swing of args.beatmap.swingAnalysis.container) {
      if (signal.aborted) return [];
      const note = swing.data.toSorted(sortObjectFn)[0];
      if (!params.prec.length) continue;
      const beat = precalculated(note)[PrecalculateKey.BEAT_TIME];
      if (
         !params.prec.some((precision) => {
            const step = 1 / precision;
            const remainder = (beat + 0.001) % step;
            return (remainder < 0 ? remainder + step : remainder) < 0.01;
         })
      )
         result.push(note);
   }
   return result.length
      ? [timedNoteResult('warning', 'off-beat-precision', 'Off-beat precision', result)]
      : [];
}
export const acceptablePrecExecutor = createNoteExecutor(acceptablePrecDefinition, runLegacy);
