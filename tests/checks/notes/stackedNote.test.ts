import { createColorNote, createInfo, createInfoBeatmap, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it('stackedNote', () => expectTestTrackLocations('stackedNote'));

it('detects stacked notes at beat zero', () => {
   const time = 0;
   const [template] = getInput('stackedNote');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time, posX: 1, posY: 1, color: 0 }),
         createColorNote({ time, posX: 1, posY: 1, color: 1 }),
      ];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });
   expect(runCheck('stackedNote', input)).toMatchObject([
      { code: 'stacked-note', locations: [{ source: 'colorNote', index: 0, beat: time }] },
   ]);
});

function stackResults(base: number, changed: number, njs: number, bombs: readonly v3.IBombNote[]) {
   const info = createInfo({ audio: { bpm: base } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs,
   });
   const jsonDifficulty: v3.IDifficulty = {
      version: '3.0.0',
      bpmEvents: [{ b: 8, m: changed }],
      bombNotes: [...bombs],
   };
   const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
   return runCheck('stackedNote', { info, beatmap, audioDuration: null, mapDuration: null });
}

it.each([0, 1] as const)('uses elapsed overlap and NJS for bombs in lane %i', (lane) => {
   for (const [base, changed] of [
      [60, 120],
      [120, 60],
      [120, 240],
      [240, 120],
   ]) {
      const first = { b: 8 - base / 7680, x: lane, y: 1 };
      const after = (seconds: number, x: number = lane) => ({
         b: 8 + ((seconds - 1 / 128) * changed) / 60,
         x,
         y: 1,
      });
      for (const [gap, njs, x, finds] of [
         [1 / 64, 10, lane, true],
         [1 / 32, 10, lane, false],
         [1 / 64, 10, lane + 1, false],
         [15 / 128, 0.25, lane, false],
         [1 / 8, 0.25, lane, false],
         [17 / 128, 0.25, lane, true],
         [1, 0.25, lane, true],
         [129 / 128, 0.25, lane, false],
      ] as const) {
         const results = stackResults(base, changed, njs, [first, after(gap, x)]);
         if (finds) {
            expect(results).toMatchObject([
               {
                  code: 'stacked-bomb',
                  severity: 'error',
                  locations: [{ source: 'bombNote', index: 0, beat: first.b }],
               },
            ]);
         } else {
            expect(results).toEqual([]);
         }
      }
      expect(stackResults(base, changed, 10, [first, after(1 / 64), after(5 / 256)])).toMatchObject(
         [
            {
               code: 'stacked-bomb',
               locations: [
                  { source: 'bombNote', index: 0, beat: first.b },
                  { source: 'bombNote', index: 0, beat: first.b },
                  { source: 'bombNote', index: 1, beat: after(1 / 64).b },
               ],
            },
         ],
      );
   }
});

it('keeps the independent 20 ms overlap strict at high NJS', () => {
   const first = { b: 0, x: 1, y: 1 };
   expect(stackResults(60, 60, 10, [first, { ...first, b: 0.019 }])).toMatchObject([
      {
         code: 'stacked-bomb',
         locations: [{ source: 'bombNote', index: 0, beat: 0 }],
      },
   ]);
   expect(stackResults(60, 60, 10, [first, { ...first, b: 0.02 }])).toEqual([]);
});

it('checks Noodle stacks in lane space and reports the original source indices', () => {
   const info = createInfo({ audio: { bpm: 120 } });
   const entry = createInfoBeatmap({ customData: { _requirements: ['Noodle Extensions'] } });
   const beatmap = prepareSerializedBeatmap(
      info,
      entry,
      {
         version: '3.3.0',
         colorNotes: [
            { b: 1, x: 0, y: 1, c: 0, d: 1, customData: { coordinates: [0, null] } },
            { b: 1, x: 0, y: 1, c: 1, d: 1 },
            { b: 2, x: 0, y: 1, c: 0, d: 1, customData: { coordinates: [0, 1] } },
            { b: 2, x: 2, y: 1, c: 1, d: 1 },
         ],
         bombNotes: [
            { b: 3, x: 1, y: 2, customData: { coordinates: [null, 0] } },
            { b: 3, x: 1, y: 0 },
         ],
      },
      3,
   );
   expect(
      runCheck('stackedNote', { info, beatmap, audioDuration: null, mapDuration: null }),
   ).toMatchObject([
      { code: 'stacked-note', locations: [{ source: 'colorNote', index: 2, beat: 2 }] },
      { code: 'stacked-bomb', locations: [{ source: 'bombNote', index: 0, beat: 3 }] },
   ]);
   expect(beatmap.data.difficulty.colorNotes[2].posX).toBe(0);
});
