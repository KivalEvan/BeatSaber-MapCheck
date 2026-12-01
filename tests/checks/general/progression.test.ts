import { createBeatmap, createColorNote, createInfo, createInfoBeatmap } from 'bsmap';
import type { DifficultyName } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { progressionExecutor } from '../../../src/checks/general/progression';
import { progressionDefinition } from '../../../src/checks/general/progression.definition';
import type { IGeneralCheckContext } from '../../../src/types/checks/contracts';

function context(duration: number, rates: number[]): IGeneralCheckContext {
   const info = createInfo({ audio: { bpm: 120 } });
   const difficulties: DifficultyName[] = ['ExpertPlus', 'Expert', 'Hard', 'Normal', 'Easy'];
   const allDifficulties = rates.map((rate, index) => {
      const entry = createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: difficulties[index],
      });
      const beatmap = createBeatmap({ version: 3 });
      beatmap.difficulty.colorNotes = Array.from({ length: 100 }, (_, noteIndex) =>
         createColorNote({
            time: (noteIndex * 200) / (99 * rate),
            color: (noteIndex % 2) as 0 | 1,
            direction: Math.floor(noteIndex / 2) % 2,
         }),
      );
      const container = createBeatmapContainer({ info, infoBeatmap: entry, beatmap, version: 3 });
      expect(container.swingAnalysis.total.perSecond).toBeCloseTo(rate, 8);
      return container;
   });
   return {
      target: 'general',
      beatmap: null,
      allDifficulties,
      info,
      audioDuration: duration,
      mapDuration: duration,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: null },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
      run: { loadId: 'test', runId: 'test', scope: 'general' },
   };
}

function run(duration: number, rates: number[]) {
   return progressionExecutor.run(
      context(duration, rates),
      { ...progressionDefinition.defaults, enabled: true, songDuration: duration },
      new AbortController().signal,
   );
}

it('requires one progressing downmap for four-to-six-minute songs', () => {
   expect(run(300, [10, 7])).toEqual([]);
   expect(run(300, [5.2])).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'missing-downmap' })]),
   );
   expect(run(300, [5.1, 5])).toEqual([]);
   expect(run(360, [10])).toEqual([]);
});

it('keeps strict short-song SPS thresholds and the 60 percent downmap alternative', () => {
   expect(run(119, [3.2])).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'minimum-sps' })]),
   );
   expect(run(120, [4.2])).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'minimum-sps' })]),
   );
   expect(run(120, [12, 8, 4.8])).toEqual([]);
});

it('reports equal-SPS difficulties as needing progression review', () => {
   expect(run(119, [10, 10, 6, 3.6])).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'minimum-drop' })]),
   );
});

it('uses the supplied musical length and identifies the audio-length approximation', () => {
   const input = context(360, [10]);
   expect(
      progressionExecutor.run(
         input,
         { ...progressionDefinition.defaults, enabled: true },
         new AbortController().signal,
      ),
   ).toEqual([expect.objectContaining({ code: 'estimated-song-length', severity: 'warning' })]);
   expect(
      progressionExecutor.run(
         input,
         { ...progressionDefinition.defaults, enabled: true, songDuration: 300 },
         new AbortController().signal,
      ),
   ).toEqual([expect.objectContaining({ code: 'missing-downmap' })]);
});
