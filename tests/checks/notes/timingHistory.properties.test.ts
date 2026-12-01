import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck, type ICheckTestInput } from '../../loader';

function prepare(
   jsonDifficulty: v3.IDifficulty,
   bpm: number,
   njs = 10,
   njsOffset = 0,
): ICheckTestInput {
   const info = createInfo({ audio: { bpm } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs,
      njsOffset,
   });
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
   return { info, beatmap, audioDuration: null, mapDuration: null };
}

it.each([0, 1] as const)(
   'measures elapsed EBPM and marks the outgoing swing head (saber %s)',
   (color) => {
      for (const [base, changed] of [
         [60, 120],
         [120, 60],
         [120, 240],
         [240, 120],
      ] as const) {
         const lane = (x: number) => (color === 0 ? x : 3 - x);
         const beat = (seconds: number) => 8 + (seconds * (seconds < 0 ? base : changed)) / 60;
         const first = beat(-0.0625);
         const end = beat(-0.03125);
         const next = beat(0.0625);
         const final = beat(0.3125);
         const input = prepare(
            {
               version: '3.0.0',
               bpmEvents: [{ b: 8, m: changed }],
               colorNotes: [
                  { b: first, x: lane(0), y: 2, c: color, d: NoteDirection.DOWN },
                  { b: end, x: lane(0), y: 1, c: color, d: NoteDirection.DOWN },
                  { b: next, x: lane(1), y: 0, c: color, d: NoteDirection.UP },
                  { b: final, x: lane(1), y: 1, c: color, d: NoteDirection.DOWN },
               ],
            },
            base,
         );

         // The tail-to-next gap is 3/32s (320 EBPM) and head-to-next is 1/8s (240 EBPM).
         for (const [below, detects] of [
            [0.002, true],
            [0.0005, false],
            [0, false],
         ] as const) {
            const results = runCheck('effectiveBPM', input, {
               adjustToBpm: false,
               ebpmThres: 320 - below,
               ebpmsThres: 240 - below,
            });
            expect(
               results.map(({ code, severity, locations }) => ({ code, severity, locations })),
               `${base} → ${changed} BPM, threshold ${below} below the observed pace`,
            ).toEqual(
               detects
                  ? ['effective-bpm', 'effective-bpm-swing'].map((code) => ({
                       code,
                       severity: 'warning',
                       locations: [{ source: 'colorNote', index: 0, beat: first }],
                    }))
                  : [],
            );
         }
      }
   },
);

it.each([0, 1] as const)(
   'clears a resolved dot and respects hand-specific DD resets (saber %s)',
   (color) => {
      const lane = (x: number) => (color === 0 ? x : 3 - x);
      for (const bpm of [60, 120, 240]) {
         const beat = (seconds: number) => 4 + (seconds * bpm) / 60;
         const note = (seconds: number, x: number, y: number, direction: NoteDirection) => ({
            b: beat(seconds),
            x: lane(x),
            y,
            c: color,
            d: direction,
         });
         const arrow = note(0, 0, 2, NoteDirection.DOWN);
         const dot = note(0.125, 0, 0, NoteDirection.ANY);
         const resolving = note(0.15625, 0, 1, NoteDirection.UP);
         const following = note(0.1875, 0, 2, NoteDirection.UP);
         expect(
            runCheck(
               'doubleDirectional',
               prepare(
                  {
                     version: '3.0.0',
                     colorNotes: [arrow, dot, resolving, following],
                  },
                  bpm,
               ),
            ),
         ).toEqual([]);

         for (const [row, direction] of [
            [0, NoteDirection.UP],
            [2, NoteDirection.DOWN],
         ] as const) {
            const restart = note(0.15625, 0, 1, direction);
            const initial = { ...arrow, d: direction };
            for (const [bombX, ignoresDot] of [
               [1, true],
               [2, false],
            ] as const) {
               const input = prepare(
                  {
                     version: '3.0.0',
                     colorNotes: [initial, dot, restart],
                     bombNotes: [{ b: beat(0.140625), x: lane(bombX), y: row }],
                  },
                  bpm,
               );
               expect(
                  runCheck('doubleDirectional', input).map(({ code, severity, locations }) => ({
                     code,
                     severity,
                     locations,
                  })),
                  `${bpm} BPM, bomb x ${bombX}, row ${row}`,
               ).toEqual(
                  ignoresDot
                     ? []
                     : [
                          {
                             code: 'double-directional',
                             severity: 'warning',
                             locations: [{ source: 'colorNote', index: 2, beat: restart.b }],
                          },
                       ],
               );
            }
         }
      }
   },
);

it.each([60, 120, 240])('clamps raw HJD and offset HJD separately at %s BPM', (bpm) => {
   for (const [unitsPerBeat, raw] of [
      [4, 4],
      [4.5, 2],
      [8.99, 2],
      [9, 1],
      [18, 1],
      [64, 1],
   ] as const) {
      const speed = (unitsPerBeat * bpm) / 60;
      for (const difference of [-0.125, 0, 0.125, raw - 0.25]) {
         const offset = 0.25 - raw + difference;
         const input = prepare({ version: '3.0.0' }, bpm, speed, offset);
         const expected = Math.max(0.25, raw + offset);
         const details = `${unitsPerBeat} units/beat, offset ${offset}`;
         expect(input.beatmap.njs.calcHjd(0), details).toBe(raw);
         expect(input.beatmap.njs.hjd, details).toBe(expected);
         expect(input.beatmap.njs.jd, details).toBeCloseTo(2 * unitsPerBeat * expected, 12);
         expect(
            runCheck('njs', input).some(({ code }) => code === 'negative-offset'),
            details,
         ).toBe(difference < 0);
      }
   }
});
