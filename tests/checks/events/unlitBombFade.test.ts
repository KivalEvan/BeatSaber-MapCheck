import { createInfo, createInfoBeatmap, EventLightValue, loadDifficulty, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

const tempos = [
   [60, 60],
   [120, 120],
   [240, 240],
   [60, 240],
   [240, 60],
   [120, 240],
] as const;

it.each(tempos)('ends a fade after an explicit off event at %i → %i BPM', (base, changed) => {
   const changeTime = 2.03125;
   const changeBeat = (changeTime * base) / 60;
   const beat = (seconds: number) =>
      seconds <= changeTime
         ? (seconds * base) / 60
         : changeBeat + ((seconds - changeTime) * changed) / 60;
   const firstLight = 2;
   const reaction = 0.25;
   const info = createInfo({ audio: { bpm: base }, environmentNames: ['PyroEnvironment'] });
   const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });

   for (const track of [0, 1]) {
      for (const fadeCount of [0, 1, 2]) {
         for (const offAt of [2.125, 2.9375]) {
            const fades = Array.from({ length: fadeCount }, (_, index) => firstLight + index / 16);
            const naturalDark = fades.length ? fades.at(-1)! + 1 : Infinity;
            const darkAt = Math.min(naturalDark, offAt + reaction);
            const cutoffs = [
               1,
               firstLight - 1 / 32,
               firstLight,
               darkAt - 1 / 32,
               darkAt,
               darkAt + 1 / 32,
            ];
            const bombs = cutoffs.map((time) => ({ b: beat(time + reaction), x: 1, y: 0 }));
            const json: v3.IDifficulty = {
               version: '3.3.0',
               bpmEvents: [{ b: changeBeat, m: changed }],
               bombNotes: bombs,
               basicBeatmapEvents: [
                  ...(fadeCount
                     ? fades.map((time) => ({
                          b: beat(time),
                          et: track,
                          i: EventLightValue.BLUE_FADE,
                          f: 1,
                       }))
                     : [{ b: beat(firstLight), et: track, i: EventLightValue.BLUE_ON, f: 1 }]),
                  { b: beat(offAt), et: track, i: EventLightValue.OFF, f: 0 },
               ],
            };
            const beatmap = createBeatmapContainer({
               info,
               infoBeatmap,
               beatmap: loadDifficulty(json, 3, { schemaCheck: { enabled: false } }),
               version: 3,
               jsonDifficulty: json,
            });
            const results = runCheck('unlitBomb', {
               info,
               beatmap,
               audioDuration: null,
               mapDuration: null,
            });
            expect(
               results.find((result) => result.code === 'unlit-bomb')?.locations,
               ['track', track, 'fades', fadeCount, 'off at', offAt].join(' '),
            ).toEqual(
               [0, 1, 4, 5].map((index) => ({
                  source: 'bombNote',
                  index,
                  beat: bombs[index].b,
               })),
            );
         }
      }
   }
});
