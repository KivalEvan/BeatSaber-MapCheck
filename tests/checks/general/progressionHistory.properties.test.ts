import {
   createInfo,
   createInfoBeatmap,
   loadDifficulty,
   NoteDirection,
   type CharacteristicName,
   type DifficultyName,
   type v3,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { progressionDefinition } from '../../../src/checks/general/progression.definition';
import { progressionExecutor } from '../../../src/checks/general/progression';
import type { IGeneralCheckContext } from '../../../src/types/checks/contracts';

it.each([60, 120, 240])('uses only eligible charts and the previous SPS at %s BPM', async (bpm) => {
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
      const container = createBeatmapContainer({
         info,
         infoBeatmap,
         beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
         jsonDifficulty,
         version: 3,
      });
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
