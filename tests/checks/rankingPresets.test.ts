import { expect, it } from 'vitest';
import { getInput } from '../loader';
import { analyzeChecks } from '../../src/checks/analysisService';
import { checkDefinitions } from '../../src/checks/definitions';
import { createParameterSnapshot } from '../../src/checks/parameters';
import { workerCheckRegistry } from '../../src/checks/workerRegistry';
import { resolvePresetInput } from '../../src/core/settings/checkPresets';
import type { CheckContext } from '../../src/types/checks/contracts';

it('runs the service-specific ranking checks through the analysis registry', async () => {
   const [input] = getInput('outsidePlayable');
   const common = {
      allDifficulties: [input.beatmap],
      info: input.info,
      audioDuration: input.audioDuration,
      mapDuration: input.mapDuration,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: null },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
      run: { loadId: 'ranking', runId: 'ranking', scope: 'initial' as const },
   };
   const contexts: CheckContext[] = [
      { ...common, target: 'general', beatmap: null },
      { ...common, target: 'difficulty', beatmap: input.beatmap },
   ];
   const run = (preset: string) =>
      analyzeChecks(
         {
            contexts,
            parameters: createParameterSnapshot(checkDefinitions, resolvePresetInput(preset, {})),
            scope: 'initial',
            signal: new AbortController().signal,
         },
         workerCheckRegistry,
      );

   const scoreSaber = await run('ScoreSaber');
   const beatLeader = await run('BeatLeader');
   expect(scoreSaber.failures).toEqual([]);
   expect(beatLeader.failures).toEqual([]);
   expect(scoreSaber.difficulties[0].results.map((result) => result.id)).toContain(
      'rankability.game-mode',
   );
   expect(beatLeader.difficulties[0].results.map((result) => result.id)).not.toContain(
      'rankability.game-mode',
   );
   expect(beatLeader.difficulties[0].results.map((result) => result.id)).toContain(
      'mappedDuration.too-short',
   );
   expect(scoreSaber.difficulties[0].results.map((result) => result.id)).not.toContain(
      'mappedDuration.too-short',
   );
});
