import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

it.each([0, 1] as const)(
   'retains earlier notes inside the Inline Angle window (saber %i)',
   (color) => {
      const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
      const maxTime = 0.125;
      for (const bpm of [60, 120, 240]) {
         const info = createInfo({ audio: { bpm } });
         for (const [seconds, hit] of [
            [0, false],
            [1 / 16, true],
            [1 / 8, true],
            [5 / 32, false],
         ] as const) {
            for (const direction of [NoteDirection.UP, NoteDirection.DOWN]) {
               const previousBeat = 4 + bpm / 480;
               const beat = previousBeat + (seconds * bpm) / 60;
               const x = 1 + color;
               const jsonDifficulty: v3.IDifficulty = {
                  version: '3.0.0',
                  colorNotes: [
                     { b: 4, c: color, x: color === 0 ? 0 : 3, y: 1, d: NoteDirection.DOWN },
                     { b: previousBeat, c: color, x, y: 1, d: NoteDirection.DOWN },
                     { b: beat, c: color, x, y: 1, d: direction },
                  ],
               };
               const beatmap = createBeatmapContainer({
                  info,
                  infoBeatmap,
                  beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
                  jsonDifficulty,
                  version: 3,
               });
               const results = runCheck(
                  'inlineAngle',
                  { info, beatmap, audioDuration: null, mapDuration: null },
                  { maxTime },
               );
               expect(
                  results.flatMap(({ locations }) => locations ?? []),
                  `gap ${seconds}s`,
               ).toEqual(
                  hit && direction === NoteDirection.DOWN
                     ? [{ source: 'colorNote', index: 2, beat }]
                     : [],
               );
            }
         }
      }
   },
);
