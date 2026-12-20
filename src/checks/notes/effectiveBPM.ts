import { round } from 'bsmap/utils/math';
import type {
   ICheckArgs,
   ICheckExecutor,
   ICheckResult,
   IDifficultyCheckContext,
} from '../../types/checks/contracts.ts';
import { NoteResult, runTransitionalNote, appendTimedNoteResult } from './transitionalNoteResults';
import type { IEffectiveBPMParams } from './checks.definition.ts';
import { adjustEffectiveBPMParams } from '../sharedRules.ts';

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
               candidates.add(preceding.data.at(-1)!.precalculated);
               candidates.add(swing.data[0].precalculated);
            }
         }
      }
      previous.set(color, swing);
   }
   if (!candidates.size || signal.aborted) return [];
   return [
      {
         id: 'effectiveBPM.score-saber-burst-review',
         checkId: effectiveBPMExecutor.id,
         code: 'score-saber-burst-review',
         severity: 'warning',
         message: [
            { type: 'text', text: 'Review ScoreSaber burst limits' },
            {
               type: 'text',
               text: `: Detected swing gaps reach ${round(peak, 1)} EBPM${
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
            candidates.has(note.precalculated)
               ? [{ source: 'colorNote', index, beat: note.time }]
               : [],
         ),
      },
   ];
}

function checkEffectiveBPM(
   args: ICheckArgs,
   params: IEffectiveBPMParams,
   signal: AbortSignal,
): NoteResult[] {
   if (signal.aborted) return [];
   const baseLimit = params.ebpmThres + EBPM_TOLERANCE;
   const swingLimit = params.ebpmsThres + EBPM_TOLERANCE;
   const fastIntervals = [];
   const fastSwings = [];
   for (const swing of args.beatmap.swingAnalysis.container) {
      if (swing.ebpm > baseLimit) fastIntervals.push(swing.data[0]);
      if (swing.ebpmSwing > swingLimit) fastSwings.push(swing.data[0]);
   }
   const results: NoteResult[] = [];
   appendTimedNoteResult(
      results,
      'warning',
      'effective-bpm',
      `>${params.ebpmThres}EBPM warning`,
      fastIntervals,
   );
   appendTimedNoteResult(
      results,
      'warning',
      'effective-bpm-swing',
      `>${params.ebpmsThres}EBPM (swing) warning`,
      fastSwings,
   );
   return results;
}

export const effectiveBPMExecutor: ICheckExecutor<IEffectiveBPMParams> = {
   id: 'effectiveBPM',
   run(context, params, signal): ICheckResult[] {
      const adjusted =
         context.target === 'difficulty' && params.adjustToBpm
            ? adjustEffectiveBPMParams(params, context.beatmap.timeProcessor.bpm)
            : params;
      const results = runTransitionalNote(
         effectiveBPMExecutor.id,
         context,
         adjusted,
         signal,
         checkEffectiveBPM,
      );
      if (params.scoreSaberBursts && context.target === 'difficulty')
         results.push(...scoreSaberBurstReview(context, signal));
      return signal.aborted ? [] : results;
   },
};

export { checkEffectiveBPM as runLegacy };
