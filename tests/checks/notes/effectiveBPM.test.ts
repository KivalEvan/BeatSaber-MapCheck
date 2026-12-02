import { createBeatmap, createColorNote } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';
import { effectiveBPMExecutor } from '../../../src/checks/notes/effectiveBPM';
import { effectiveBPMDefinition } from '../../../src/checks/notes/effectiveBPM.definition';

it('effectiveBPM', () => {
   const [checkArgs, expectOutput] = getInput('effectiveBPM');
   const results = runCheck('effectiveBPM', checkArgs);
   getAndCompareTimeResult('EBPM warning', results, expectOutput[1]);
   getAndCompareTimeResult('swing', results, expectOutput[0]);
});

function burstInput(ebpm: number) {
   const [template] = getInput('effectiveBPM');
   const info = { ...template.info, audio: { ...template.info.audio, bpm: 120 } };
   return {
      ...template,
      info,
      beatmap: createBeatmapContainer({
         info,
         infoBeatmap: template.beatmap.info,
         beatmap: createBeatmap({
            version: 3,
            difficulty: {
               colorNotes: [
                  createColorNote({ time: 1, color: 0, direction: 0 }),
                  createColorNote({ time: 1 + 60 / ebpm, color: 0, direction: 1 }),
               ],
            },
         }),
         version: 3,
      }),
   };
}

it.each(['initial', 'all'] as const)(
   'keeps manual EBPM thresholds during %s analysis',
   async (scope) => {
      const input = burstInput(380);
      const context = {
         ...input,
         target: 'difficulty' as const,
         allDifficulties: [input.beatmap],
         load: {
            nestedZip: false,
            audio: { requested: true, loaded: true, source: null },
            cover: { requested: false, loaded: false, source: null },
         },
         facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
         run: { loadId: 'test', runId: 'test', scope },
      };
      const parameters = {
         ...effectiveBPMDefinition.defaults,
         adjustToBpm: false,
         ebpmThres: 1000,
         ebpmsThres: 1000,
      };
      expect(
         await effectiveBPMExecutor.run(context, parameters, new AbortController().signal),
      ).toEqual([]);
      expect(
         await effectiveBPMExecutor.run(
            context,
            { ...parameters, adjustToBpm: true },
            new AbortController().signal,
         ),
      ).toEqual(
         expect.arrayContaining([
            expect.objectContaining({ code: 'effective-bpm' }),
            expect.objectContaining({ code: 'effective-bpm-swing' }),
         ]),
      );
   },
);

it('omits the burst advisory when the individual option is disabled', () => {
   const results = runCheck('effectiveBPM', burstInput(426), { scoreSaberBursts: false });
   expect(results.map(({ code }) => code)).not.toContain('score-saber-burst-review');
});

it('does not flag the 350 EBPM sustained boundary as a burst', () => {
   expect(
      runCheck('effectiveBPM', burstInput(350), { scoreSaberBursts: true }).map(
         (result) => result.code,
      ),
   ).not.toContain('score-saber-burst-review');
});

it.each([380, 426])('highlights a %s EBPM swing gap for manual burst review', (ebpm) => {
   const result = runCheck('effectiveBPM', burstInput(ebpm), { scoreSaberBursts: true }).find(
      (entry) => entry.code === 'score-saber-burst-review',
   );
   expect(result).toMatchObject({
      severity: 'warning',
      locations: [
         { source: 'colorNote', index: 0, beat: 1 },
         { source: 'colorNote', index: 1, beat: 1 + 60 / ebpm },
      ],
   });
   const explanation = result!.message.map((part) => part.text).join(' ');
   expect(explanation.includes('above the 425 EBPM ceiling')).toBe(ebpm > 425);
   expect(explanation).toContain('Confirm the swing grouping');
});
