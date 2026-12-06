import {
   createBeatmap,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   type DifficultyName,
   NoteDirection,
   type CharacteristicName,
   type v3,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { progressionExecutor } from '../../../src/checks/general/progression';
import { progressionDefinition } from '../../../src/checks/general/checks.definition.ts';
import type { IGeneralCheckContext } from '../../../src/types/checks/contracts';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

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

it('uses only eligible charts and the previous SPS', async () => {
   const bpm = 120;
   const info = createInfo({ audio: { bpm } });
   function chart(
      difficulty: DifficultyName,
      rate: number,
      characteristic: CharacteristicName = 'Standard',
   ) {
      const infoBeatmap = createInfoBeatmap({ characteristic, difficulty });
      const noteCount = 12;
      const colorNotes: v3.IColorNote[] = rate
         ? Array.from({ length: noteCount }, (_, index) => ({
              b: (index * bpm * noteCount) / (60 * (noteCount - 1) * rate),
              c: 0,
              d: index % 2 === 0 ? NoteDirection.UP : NoteDirection.DOWN,
              x: 0,
              y: 0,
           }))
         : [];
      const jsonDifficulty: v3.IDifficulty = { version: '3.0.0', colorNotes };
      const container = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
      expect(container.swingAnalysis.total.total).toBe(colorNotes.length);
      if (rate) expect(container.swingAnalysis.total.perSecond).toBeCloseTo(rate, 12);
      return container;
   }

   const params = {
      ...progressionDefinition.defaults,
      enabled: true,
      songDuration: 90,
      Hard: false,
   };
   const context: IGeneralCheckContext = {
      target: 'general',
      beatmap: null,
      allDifficulties: [],
      info,
      audioDuration: 90,
      mapDuration: 90,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: null },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
      run: { loadId: 'test', runId: 'test', scope: 'general' },
   };
   const top = chart('ExpertPlus', 10);
   const ineligible = [
      ['another characteristic', chart('ExpertPlus', 13.5, 'Lawless')],
      ['disabled difficulty', chart('Hard', 10.5)],
      ['empty difficulty', chart('Normal', 0)],
   ] as const;
   const signal = new AbortController().signal;
   for (const [rate, drop] of [
      [3.9, 'maximum-drop'],
      [5.9, 'maximum-drop'],
      [6.1, null],
      [6.7, null],
      [8.9, null],
      [9.1, 'minimum-drop'],
   ] as const) {
      const next = chart('Expert', rate);
      const baseline = await progressionExecutor.run(
         { ...context, allDifficulties: [top, next] },
         params,
         signal,
      );
      for (const [kind, extra] of ineligible) {
         expect(
            await progressionExecutor.run(
               { ...context, allDifficulties: [extra, top, next] },
               params,
               signal,
            ),
            `lower chart at ${rate} SPS with ${kind}`,
         ).toEqual(baseline);
      }
      expect(
         baseline.filter(({ code }) => code.endsWith('-drop')).map(({ code }) => code),
         `10 SPS followed by ${rate} SPS`,
      ).toEqual(drop ? [drop] : []);
   }
});
