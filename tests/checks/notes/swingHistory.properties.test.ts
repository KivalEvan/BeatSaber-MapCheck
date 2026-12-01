import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

function prepare(bpm: number, colorNotes: v3.IColorNote[]) {
   const info = createInfo({ audio: { bpm } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs: 10,
   });
   const jsonDifficulty: v3.IDifficulty = { version: '3.0.0', colorNotes };
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
   return { info, beatmap, audioDuration: null, mapDuration: null };
}

it.each([0, 1] as const)('uses the direction rule for saber %i at any beat', (c) => {
   for (const bpm of [60, 120, 240]) {
      for (const beat of [0, 8, 103.5, 110]) {
         const first = { b: beat, x: 0, y: 1, c, d: NoteDirection.DOWN };
         const b = beat + bpm / 3840;
         for (const d of [NoteDirection.DOWN, NoteDirection.UP]) {
            const input = prepare(bpm, [first, { ...first, b, x: 1, d }]);
            expect(
               input.beatmap.swingAnalysis.container.map(({ data }) =>
                  data.map(({ time }) => time),
               ),
            ).toEqual(d === first.d ? [[beat, b]] : [[beat], [b]]);
         }
      }
   }
});

it.each([0, 1] as const)('checks a same-time stack followed by a slider for saber %i', (c) => {
   for (const bpm of [60, 120, 240]) {
      for (const beat of [8, 103.5, 110]) {
         const mirror = (x: number) => (c === 0 ? x : 3 - x);
         const d = c === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT;
         const left = { x: mirror(0), y: 1, b: beat, c, d };
         const right = { ...left, x: mirror(1) };
         const step = bpm / 1920;
         const tail = { ...left, x: mirror(2), b: beat + step };
         const later = { ...tail, x: mirror(3), b: beat + step * 8 };
         for (const stack of [
            [left, right],
            [right, left],
         ]) {
            for (const suffix of [[tail], [tail, later]]) {
               const results = runCheck('varySwing', prepare(bpm, [...stack, ...suffix]));
               expect(results).toMatchObject([
                  {
                     code: 'varying-swing-speed',
                     locations: [{ source: 'colorNote', index: 0, beat }],
                  },
               ]);
            }
         }
         const curve = [
            left,
            { ...right, b: beat + step / 2 },
            { ...tail, y: 2, b: beat + (3 * step) / 2 },
         ];
         expect(runCheck('varySwing', prepare(bpm, curve))).toEqual([]);
      }
   }
});
