import { createBeatmap, createChain, createColorNote, createInfo, createInfoBeatmap } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { rankabilityExecutor } from '../../../src/checks/others/rankingEligibilityChecks.ts';
import {
   rankabilityDefinition,
   type RankingRuleset,
   type IRankabilityParams,
} from '../../../src/checks/others/checks.definition.ts';
import { createParameterSnapshot } from '../../../src/checks/parameters';
import type { IDifficultyCheckContext } from '../../../src/types/checks/contracts';
import { getInput, runCheck } from '../../loader';

function context(
   version: 3 | 4 = 3,
   audioDuration: number | null = 60,
   chain = false,
   customData?: NonNullable<Parameters<typeof createInfoBeatmap>[0]>['customData'],
): IDifficultyCheckContext {
   const info = createInfo({ audio: { bpm: 120 } });
   const entry = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData,
   });
   const beatmap = createBeatmap({ version });
   beatmap.difficulty.colorNotes = [createColorNote({ time: 4 }), createColorNote({ time: 8 })];
   if (chain) beatmap.difficulty.chains.push(createChain({ time: 16, tailTime: 16.5 }));
   return {
      target: 'difficulty',
      beatmap: createBeatmapContainer({ info, infoBeatmap: entry, beatmap, version }),
      allDifficulties: [],
      info,
      audioDuration,
      mapDuration: 60,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: audioDuration !== null, source: null },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
      run: { loadId: 'test', runId: 'test', scope: 'selected' },
   };
}

function run(input: IDifficultyCheckContext, ruleset: RankingRuleset = 'ScoreSaber') {
   const snapshot = createParameterSnapshot([rankabilityDefinition], {
      rankability: { enabled: true, ruleset },
   });
   return rankabilityExecutor.run(
      input,
      snapshot.rankability as IRankabilityParams,
      new AbortController().signal,
   );
}

it('applies ScoreSaber restrictions without rejecting BeatLeader v4 chains or game modes', () => {
   const input = context(4, 60, true);
   input.beatmap.info.characteristic = 'OneSaber';
   expect(run(input)).toEqual(
      expect.arrayContaining([
         expect.objectContaining({ code: 'game-mode' }),
         expect.objectContaining({ code: 'format' }),
         expect.objectContaining({
            code: 'chains',
            locations: [{ source: 'chain', index: 0, beat: 16 }],
         }),
      ]),
   );
   expect(run(input, 'BeatLeader')).toEqual([]);
});

it('reports required mods under both ranking systems without rejecting suggestions', () => {
   expect(run(context(3, 60, false, { _suggestions: ['Chroma'] }))).toEqual([]);
   const input = context(3, 60, false, { _requirements: ['Noodle Extensions'] });
   for (const ruleset of ['ScoreSaber', 'BeatLeader'] as const) {
      expect(run(input, ruleset)).toEqual([
         expect.objectContaining({ code: 'required-mods', severity: 'rank' }),
      ]);
   }
});

it('reports a v4 info file even when the difficulty uses an older format', () => {
   const input = context();
   input.info.version = 4;
   expect(run(input)).toEqual([expect.objectContaining({ code: 'format' })]);
   expect(run(input, 'BeatLeader')).toEqual([]);
});

it('reports malformed requirements without blocking a usable difficulty', () => {
   const input = context(3, 60, false, {
      _requirements: 'Chroma',
   } as unknown as NonNullable<Parameters<typeof createInfoBeatmap>[0]>['customData']);
   expect(run(input)).toMatchObject([{ code: 'invalid-requirements', severity: 'warning' }]);
});

it('checks strict ScoreSaber audio limits and reports unavailable audio', () => {
   expect(run(context(3, 20))).toEqual([expect.objectContaining({ code: 'audio-too-short' })]);
   expect(run(context(3, 20.01))).toEqual([]);
   expect(run(context(3, 600))).toEqual([]);
   expect(run(context(3, 600.01))).toEqual([expect.objectContaining({ code: 'audio-too-long' })]);
   expect(run(context(3, null))).toEqual([
      expect.objectContaining({ code: 'unknown-audio-length', severity: 'warning' }),
   ]);
});

it('checks the character limit and leaves manual-only label rules out of results', () => {
   const [template] = getInput('outro1');
   const input = {
      ...template,
      beatmap: {
         ...template.beatmap,
         info: {
            ...template.beatmap.info,
            customData: { _difficultyLabel: 'A'.repeat(31) },
         },
      },
   };
   expect(runCheck('difficultyLabel', input)).toMatchObject([
      { code: 'too-long', severity: 'rank' },
   ]);
   const results = runCheck('difficultyLabel', input, { rules: 'beatleader' });
   expect(results).toEqual([]);
});
