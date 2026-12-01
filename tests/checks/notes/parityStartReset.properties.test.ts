import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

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
