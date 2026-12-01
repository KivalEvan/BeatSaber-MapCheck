import { ICheckArgs } from '../../types';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   adjustEffectiveBPMParams,
   effectiveBPMDefinition,
   type IEffectiveBPMParams,
} from './effectiveBPM.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IEffectiveBPMParams,
   signal: AbortSignal,
): NoteResult[] {
   if (signal.aborted) return [];
   const ebpmThres = params.ebpmThres + 0.001;
   const ebpmsThres = params.ebpmsThres + 0.001;
   const base = [];
   for (const swing of args.beatmap.swingAnalysis.container) {
      if (swing.ebpm > ebpmThres) base.push(swing.data[0]);
   }
   if (signal.aborted) return [];
   const swing = [];
   for (const item of args.beatmap.swingAnalysis.container) {
      if (item.ebpmSwing > ebpmsThres) swing.push(item.data[0]);
   }
   const results: NoteResult[] = [];
   if (base.length)
      results.push({
         severity: 'warning',
         code: 'effective-bpm',
         label: `>${params.ebpmThres}EBPM warning`,
         kind: 'time',
         values: base,
      });
   if (swing.length)
      results.push({
         severity: 'warning',
         code: 'effective-bpm-swing',
         label: `>${params.ebpmsThres}EBPM (swing) warning`,
         kind: 'time',
         values: swing,
      });
   return results;
}
export const effectiveBPMExecutor: ICheckExecutor<IEffectiveBPMParams> = {
   id: effectiveBPMDefinition.id,
   run(context, params, signal): ICheckResult[] {
      // Initial and all-map analysis retain legacy per-difficulty automatic thresholds.
      const adjusted =
         context.target === 'difficulty' &&
         (context.run.scope === 'initial' || context.run.scope === 'all' || params.adjustToBpm)
            ? adjustEffectiveBPMParams(params, context.beatmap.timeProcessor.bpm)
            : params;
      return runTransitionalNote(effectiveBPMDefinition.id, context, adjusted, signal, runLegacy);
   },
};
