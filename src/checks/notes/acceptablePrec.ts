import { sortObjectFn } from 'bsmap';
import { ICheckArgs } from '../../types';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { acceptablePrecDefinition, type IAcceptablePrecParams } from './acceptablePrec.definition';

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
      if (!params.prec.some((precision) => (beat + 0.001) % (1 / precision) < 0.01))
         result.push(note);
   }
   return result.length
      ? [
           {
              severity: 'warning',
              code: 'off-beat-precision',
              label: 'Off-beat precision',
              kind: 'time',
              values: result,
           },
        ]
      : [];
}
export const acceptablePrecExecutor: ICheckExecutor<IAcceptablePrecParams> = {
   id: acceptablePrecDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(acceptablePrecDefinition.id, context, params, signal, runLegacy);
   },
};
