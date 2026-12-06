import { expect, it } from 'vitest';
import {
   createBasicEvent,
   createBombNote,
   createInfo,
   createInfoBeatmap,
   EventLightValue,
   type v3,
} from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it('unlitBomb', () => {
   const [checkArgs, expectOutput] = getInput('unlitBomb');
   const results = runCheck('unlitBomb', {
      ...checkArgs,
      beatmap: {
         ...checkArgs.beatmap,
         environment: 'PyroEnvironment',
         originalEnvironment: 'PyroEnvironment',
      },
   });
   getAndCompareTimeResult(0, results, expectOutput);
});

it('checks bombs in legacy environments, including maps with no light events', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 })];
      beatmap.lightshow.basicEvents = [];
      beatmap.lightshow.lightColorEventBoxGroups = [];
   });
   expect(
      runCheck('unlitBomb', {
         ...input,
         beatmap: { ...input.beatmap, environment: 'DefaultEnvironment' },
      }),
   ).toMatchObject([{ code: 'unlit-bomb', locations: [{ source: 'bombNote', beat: 4 }] }]);
});

it('BeatLeader requires continuous 50% basic lighting during the reaction interval', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 }), createBombNote({ time: 8 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 0, type: 0, value: 1, floatValue: 0.5 }),
         createBasicEvent({ time: 7.7, type: 0, value: 0 }),
         createBasicEvent({ time: 7.8, type: 0, value: 1, floatValue: 1 }),
      ];
   });
   const results = runCheck(
      'unlitBomb',
      {
         ...input,
         beatmap: { ...input.beatmap, environment: 'DefaultEnvironment' },
      },
      { rule: 'beatleader' },
   );
   expect(results).toMatchObject([
      { code: 'unlit-bomb', severity: 'rank', locations: [{ source: 'bombNote', beat: 8 }] },
   ]);
   expect(results[0].locations).toHaveLength(1);
});

it('keeps source locations when bombs and basic events are unsorted', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 8 }), createBombNote({ time: 4 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 6, type: 0, value: 0 }),
         createBasicEvent({ time: 0, type: 0, value: 1, floatValue: 1 }),
      ];
   });
   const results = runCheck('unlitBomb', input);
   expect(results[0].locations).toEqual([{ source: 'bombNote', index: 0, beat: 8 }]);
});

it('BeatLeader does not treat an unknown fade curve as established bomb lighting', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 0, type: 0, value: 3, floatValue: 1 }),
      ];
   });
   const results = runCheck('unlitBomb', input, { rule: 'beatleader' });
   expect(results).toMatchObject([{ code: 'manual-lighting' }]);
   expect(results[0].severity).toBe('warning');
});

const tempos = [
   [120, 120],
   [60, 240],
   [240, 60],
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
            const beatmap = prepareSerializedBeatmap(info, infoBeatmap, json, 3);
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
