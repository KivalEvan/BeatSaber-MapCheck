import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

function prepare(base: number, changed: number, offset: number, colorNotes: v3.IColorNote[]) {
   const info = createInfo({ audio: { bpm: base } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs: 10,
      customData: { _editorOffset: offset },
   });
   const jsonDifficulty: v3.IDifficulty = {
      version: '3.0.0',
      bpmEvents: [{ b: 8, m: changed }],
      colorNotes,
   };
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
   expect(beatmap.timeProcessor.offset).toBe(offset);
   return { info, beatmap, audioDuration: null, mapDuration: null };
}

const changes = [
   [60, 120],
   [120, 60],
   [120, 240],
   [240, 120],
] as const;

it.each([0, 1] as const)(
   'uses elapsed slider speed and returns the initial head for saber %s',
   (color) => {
      for (const [base, changed] of changes) {
         for (const offset of [0, 250]) {
            const first = { b: 8 - base / 3840, x: color, y: 2, c: color, d: NoteDirection.DOWN };
            const next = { ...first, b: 8 + changed / 3840, y: 1 };
            const input = prepare(base, changed, offset, [first, next]);
            // Two 1/64-second segments cover one grid unit.
            for (const [minSpeed, detects] of [
               [0.03125 - 1 / 1024, true],
               [0.03125, false],
               [0.03125 + 1 / 1024, false],
            ] as const) {
               const results = runCheck('slowSlider', input, { minSpeed });
               expect(
                  results.map(({ code, severity, locations }) => ({ code, severity, locations })),
                  `${base} → ${changed} BPM, offset ${offset}, cutoff ${minSpeed}`,
               ).toEqual(
                  detects
                     ? [
                          {
                             code: 'slow-slider',
                             severity: 'warning',
                             locations: [{ source: 'colorNote', index: 0, beat: first.b }],
                          },
                       ]
                     : [],
               );
            }
            const lone = prepare(base, changed, offset, [first]);
            expect(runCheck('slowSlider', lone, { minSpeed: 1 / 64 })).toEqual([]);
         }
      }
   },
);

it.each([0, 1] as const)('checks the configured Shrado time boundary for saber %s', (color) => {
   for (const [base, changed] of changes) {
      for (const offset of [0, 250]) {
         const first = {
            b: 8 - base / 960,
            x: color === 0 ? 0 : 3,
            y: 2,
            c: color,
            d: color === 0 ? NoteDirection.DOWN_RIGHT : NoteDirection.DOWN_LEFT,
         };
         for (const [gap, detects] of [
            [0.125 - 1 / 128, true],
            [0.125, true],
            [0.125 + 1 / 128, false],
         ] as const) {
            const next = { ...first, x: color === 0 ? 2 : 1, y: 0, d: NoteDirection.UP };
            next.b = 8 + ((gap - 1 / 16) * changed) / 60;
            const dot = { ...next, d: NoteDirection.ANY };
            const resolving = { ...next, b: next.b + changed / 1920, y: 1 };
            const wrongAngle = { ...resolving, d: NoteDirection.RIGHT };
            for (const [notes, hasShrado] of [
               [[first, next], detects],
               [[first, dot, resolving], detects],
               [[first, dot, wrongAngle], false],
            ] as const) {
               const input = prepare(base, changed, offset, [...notes]);
               const results = runCheck('shradoAngle', input, { distance: 1, maxTime: 0.125 });
               expect(
                  results.map(({ code, severity, locations }) => ({ code, severity, locations })),
                  `${base} → ${changed} BPM, offset ${offset}, gap ${gap}, notes ${notes.length}`,
               ).toEqual(
                  hasShrado
                     ? [
                          {
                             code: 'shrado-angle',
                             severity: 'warning',
                             locations: [{ source: 'colorNote', index: 1, beat: next.b }],
                          },
                       ]
                     : [],
               );
            }
         }
      }
   }
});
