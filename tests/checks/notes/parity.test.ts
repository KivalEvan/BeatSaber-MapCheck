import { expect, it } from 'vitest';
import { getInput, runCheck } from '../../loader';
import { createInfo, createInfoBeatmap, NoteDirection, type v3 } from 'bsmap';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it('does not report parity errors for an empty beatmap', () => {
   const [checkArgs] = getInput('parity');
   const results = runCheck('parity', checkArgs);
   expect(results).toEqual([]);
});

it.each([
   [NoteDirection.DOWN, 2],
   [NoteDirection.UP, 0],
] as const)(
   'uses only a hand’s central lane for starting parity (direction %s)',
   (direction, row) => {
      const info = createInfo({ audio: { bpm: 120 } });
      const infoBeatmap = createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Expert',
         njs: 10,
      });
      for (const order of [
         [0, 1],
         [1, 0],
      ] as const) {
         for (const x of [0, 1, 2, 3]) {
            const jsonDifficulty: v3.IDifficulty = {
               version: '3.0.0',
               colorNotes: order.map((c) => ({ b: 4, x: 1 + c, y: 1, d: direction, c })),
               bombNotes: [{ b: 3, x, y: row }],
            };
            const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
            const results = runCheck('parity', {
               beatmap,
               info,
               audioDuration: null,
               mapDuration: null,
            });
            const index = order.findIndex((color) => x === 1 + color);
            expect(
               results.map(({ code, severity, locations }) => ({ code, severity, locations })),
               `bomb lane ${x}, order ${order}`,
            ).toEqual(
               index === -1
                  ? []
                  : [
                       {
                          code: 'parity-error',
                          severity: 'error',
                          locations: [{ source: 'colorNote', index, beat: 4 }],
                       },
                    ],
            );
         }
      }
   },
);

it.each([0, 1] as const)(
   'applies recent own-hand bombs to the final parity swing (saber %s)',
   (color) => {
      const infoBeatmap = createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Expert',
         njs: 10,
      });
      const lane = color === 0 ? 1 : 2;
      for (const bpm of [60, 120, 240]) {
         const info = createInfo({ audio: { bpm } });
         for (const [direction, resetRow] of [
            [NoteDirection.DOWN, 0],
            [NoteDirection.UP, 2],
         ] as const) {
            const reset = { b: 7, x: lane, y: resetRow };
            const cases: { bombs: v3.IBombNote[]; error: boolean }[] = [
               { bombs: [], error: true },
               { bombs: [reset], error: false },
               { bombs: [{ ...reset, x: 3 - lane }], error: true },
               { bombs: [{ ...reset, y: 1 }], error: true },
               { bombs: [{ ...reset, b: 8 }], error: false },
               { bombs: [reset, { ...reset, b: 8, y: 2 - resetRow }], error: true },
            ];
            for (const { bombs, error } of cases) {
               const jsonDifficulty: v3.IDifficulty = {
                  version: '3.0.0',
                  colorNotes: [4, 8].map((b) => ({ b, x: lane, y: 1, d: direction, c: color })),
                  bombNotes: bombs,
               };
               const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
               const results = runCheck('parity', {
                  beatmap,
                  info,
                  audioDuration: null,
                  mapDuration: null,
               });
               expect(
                  results.map(({ code, severity, locations }) => ({ code, severity, locations })),
                  `${bpm} BPM, direction ${direction}, bombs ${JSON.stringify(bombs)}`,
               ).toEqual(
                  error
                     ? [
                          {
                             code: 'parity-error',
                             severity: 'error',
                             locations: [{ source: 'colorNote', index: 1, beat: 8 }],
                          },
                       ]
                     : [],
               );
            }
         }
      }
   },
);

it.each([0, 1] as const)(
   'keeps the same reset window when the tested parity swing is followed by another (saber %s)',
   (color) => {
      const infoBeatmap = createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Expert',
         njs: 10,
      });
      const lane = 1 + color;
      for (const bpm of [60, 120, 240]) {
         const info = createInfo({ audio: { bpm } });
         for (const [d, opposing, resetRow] of [
            [NoteDirection.DOWN, NoteDirection.UP, 0],
            [NoteDirection.UP, NoteDirection.DOWN, 2],
         ] as const) {
            for (const [b, bombLane, y, expected] of [
               [7, lane, resetRow, []],
               [8, lane, resetRow, []],
               [8.0005, lane, resetRow, []],
               [8.002, lane, resetRow, [{ source: 'colorNote', index: 1, beat: 8 }]],
               [8, 3 - lane, resetRow, [{ source: 'colorNote', index: 1, beat: 8 }]],
               [8, lane, 1, [{ source: 'colorNote', index: 1, beat: 8 }]],
            ] as const) {
               const colorNotes: v3.IColorNote[] = [
                  { b: 4, x: lane, y: 1, c: color, d },
                  { b: 8, x: lane, y: 1, c: color, d },
                  { b: 12, x: lane, y: 1, c: color, d: opposing },
               ];
               const jsonDifficulty: v3.IDifficulty = {
                  version: '3.0.0',
                  colorNotes,
                  bombNotes: [{ b, x: bombLane, y }],
               };
               const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
               const locations = runCheck('parity', {
                  beatmap,
                  info,
                  audioDuration: null,
                  mapDuration: null,
               })
                  .filter(({ code }) => code === 'parity-error')
                  .flatMap(({ locations }) => locations ?? [])
                  .filter(({ beat }) => beat === 8);
               expect(
                  locations,
                  `${bpm} BPM, direction ${d}, bomb (${bombLane}, ${y}) at ${b}`,
               ).toEqual(expected);
            }
         }
      }
   },
);
