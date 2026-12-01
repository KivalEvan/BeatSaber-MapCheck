import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

it.each([0, 1] as const)('requires a slanted window inside one swing (saber %i)', (color) => {
   const info = createInfo({ audio: { bpm: 120 } });
   const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
   const startBeat = 8 - 0.04;
   for (const changedBpm of [60, 120, 240]) {
      for (const [gap, x, y, d, hit] of [
         [0.069, 2, 1, NoteDirection.UP, true],
         [0.071, 2, 1, NoteDirection.UP, false],
         [0.069, 2, 2, NoteDirection.UP, false],
         [0.069, 2, 0, NoteDirection.UP, false],
         [0.069, 0, 2, NoteDirection.UP, false],
         [0.069, 1, 1, NoteDirection.UP, false],
         [0.069, 2, 1, NoteDirection.ANY, false],
         [0, 2, 1, NoteDirection.UP, false],
      ] as const) {
         const beat = gap === 0 ? startBeat : 8 + ((gap - 0.02) * changedBpm) / 60;
         const jsonDifficulty: v3.IDifficulty = {
            version: '3.0.0',
            bpmEvents: [{ b: 8, m: changedBpm }],
            colorNotes: [
               { b: startBeat, c: color, x: color === 0 ? 0 : 3, y: 0, d: NoteDirection.UP },
               { b: beat, c: color, x: color === 0 ? x : 3 - x, y, d },
            ],
         };
         const beatmap = createBeatmapContainer({
            info,
            infoBeatmap,
            beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
            jsonDifficulty,
            version: 3,
         });
         const results = runCheck('improperWindow', {
            info,
            beatmap,
            audioDuration: null,
            mapDuration: null,
         });
         expect(
            results.map(({ code, severity, locations }) => ({ code, severity, locations })),
            `${changedBpm} BPM, ${gap}s, offset (${x}, ${y}), direction ${d}`,
         ).toEqual(
            hit
               ? [
                    {
                       code: 'improper-window-snap',
                       severity: 'error',
                       locations: [{ source: 'colorNote', index: 0, beat: startBeat }],
                    },
                 ]
               : [],
         );
      }
   }
});
