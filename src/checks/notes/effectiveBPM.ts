import { ICheckArgs } from '../../types';
import { NoteResult, runTransitionalNote, timedNoteResult } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import type { IDifficultyCheckContext } from '../../types/checks/contracts';
import {
   adjustEffectiveBPMParams,
   effectiveBPMDefinition,
   type IEffectiveBPMParams,
} from './effectiveBPM.definition';

const SCORE_SABER_SUSTAINED_EBPM = 350;
const SCORE_SABER_MAXIMUM_EBPM = 425;
const EBPM_TOLERANCE = 0.001;

function scoreSaberBurstReview(
   context: IDifficultyCheckContext,
   signal: AbortSignal,
): ICheckResult[] {
   const swings = [...context.beatmap.swingAnalysis.container].sort((a, b) => a.time - b.time);
   const previous = new Map<number, (typeof swings)[number]>();
   const candidates = new Set<object>();
   let peak = 0;
   for (const swing of swings) {
      if (signal.aborted) return [];
      const color = swing.data[0].color;
      const preceding = previous.get(color);
      if (preceding) {
         // Stored EBPM belongs to an outgoing interval and is repeated on the final swing.
         const gap = swing.time - (preceding.time + preceding.duration);
         if (gap > 0) {
            const ebpm = 30 / gap;
            if (ebpm > SCORE_SABER_SUSTAINED_EBPM + EBPM_TOLERANCE) {
               peak = Math.max(peak, ebpm);
               candidates.add(preceding.data.at(-1)!);
               candidates.add(swing.data[0]);
            }
         }
      }
      previous.set(color, swing);
   }
   if (!candidates.size || signal.aborted) return [];
   return [
      {
         id: 'effectiveBPM.score-saber-burst-review',
         checkId: effectiveBPMDefinition.id,
         code: 'score-saber-burst-review',
         severity: 'warning',
         message: [
            { type: 'text', text: 'Review ScoreSaber burst limits' },
            {
               type: 'text',
               text: `: Detected swing gaps reach ${Math.round(peak * 10) / 10} EBPM${
                  peak > SCORE_SABER_MAXIMUM_EBPM + EBPM_TOLERANCE
                     ? ', above the 425 EBPM ceiling'
                     : ''
               }. Confirm the swing grouping, then check burst length (8 beats at 350–380, 6 at 381–400, 2 at 401–425 EBPM), recovery (1.5 times burst length or 1.5 beats, whichever is longer), and prohibited patterns. Beats are measured at EBPM; dots, multinotes, sliders, bombs, parity breaks and straight-swing abuse need review. `,
            },
            {
               type: 'link',
               text: 'ScoreSaber burst criteria',
               href: 'https://wiki.scoresaber.com/ranking/criteria/technical-limitations-criteria#burst-criteria',
            },
         ],
         locations: context.beatmap.data.difficulty.colorNotes.flatMap((note, index) =>
            candidates.has(note) ? [{ source: 'colorNote', index, beat: note.time }] : [],
         ),
      },
   ];
}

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
      results.push(
         timedNoteResult('warning', 'effective-bpm', `>${params.ebpmThres}EBPM warning`, base),
      );
   if (swing.length)
      results.push(
         timedNoteResult(
            'warning',
            'effective-bpm-swing',
            `>${params.ebpmsThres}EBPM (swing) warning`,
            swing,
         ),
      );
   return results;
}
export const effectiveBPMExecutor: ICheckExecutor<IEffectiveBPMParams> = {
   id: effectiveBPMDefinition.id,
   run(context, params, signal): ICheckResult[] {
      const adjusted =
         context.target === 'difficulty' && params.adjustToBpm
            ? adjustEffectiveBPMParams(params, context.beatmap.timeProcessor.bpm)
            : params;
      const results = runTransitionalNote(
         effectiveBPMDefinition.id,
         context,
         adjusted,
         signal,
         runLegacy,
      );
      if (params.scoreSaberBursts && context.target === 'difficulty')
         results.push(...scoreSaberBurstReview(context, signal));
      return signal.aborted ? [] : results;
   },
};
