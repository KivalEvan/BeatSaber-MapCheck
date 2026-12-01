import { createBeatmap, createInfo, createInfoBeatmap, type DifficultyName } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';

const expectedDefaults = [
   ['Easy', 10],
   ['Normal', 10],
   ['Hard', 10],
   ['Expert', 12],
   ['ExpertPlus', 16],
] as const satisfies ReadonlyArray<readonly [DifficultyName, number]>;

it.each(expectedDefaults)(
   'prepares the default and explicit NJS for %s',
   (difficulty, fallback) => {
      for (const bpm of [60, 120, 240]) {
         for (const njs of [undefined, 0, 7.5, 11, 19.25]) {
            const info = createInfo({ audio: { bpm } });
            const infoBeatmap = createInfoBeatmap({
               characteristic: 'Standard',
               difficulty,
               ...(njs === undefined ? {} : { njs }),
            });
            const chart = createBeatmap({ version: 3 });
            const prepared = createBeatmapContainer({
               info,
               infoBeatmap,
               beatmap: chart,
               version: 3,
            });

            expect(prepared.njs.value, `BPM ${bpm}, authored NJS ${njs}`).toBe(njs || fallback);
         }
      }
   },
);
