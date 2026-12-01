import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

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
               const beatmap = createBeatmapContainer({
                  info,
                  infoBeatmap,
                  jsonDifficulty,
                  version: 3,
                  beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
               });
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
