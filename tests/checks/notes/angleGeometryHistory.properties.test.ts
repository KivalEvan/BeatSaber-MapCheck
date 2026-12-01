import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

const encodings = ['arrow', 'offset', 'mapping low range', 'mapping high range'] as const;
type Encoding = (typeof encodings)[number];

function cut(encoding: Encoding, direction: NoteDirection, angle: number) {
   switch (encoding) {
      case 'arrow':
         return { d: direction };
      case 'offset':
         return { d: NoteDirection.DOWN, a: -angle };
      case 'mapping low range':
         return { d: (1360 - angle) as NoteDirection };
      case 'mapping high range':
         return { d: (2360 - angle) as NoteDirection };
   }
}

function prepare(bpm: number, encoding: Encoding, colorNotes: v3.IColorNote[]) {
   const info = createInfo({ audio: { bpm } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs: 10,
      customData: encoding.startsWith('mapping') ? { _requirements: ['Mapping Extensions'] } : {},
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

it.each(encodings)('checks post-swing space for %s staircase directions', (encoding) => {
   for (const bpm of [90, 120, 180]) {
      for (const color of [0, 1] as const) {
         const mirror = (x: number) => (color === 0 ? x : 3 - x);
         const spacing = bpm / 1920;
         for (const diagonal of [false, true]) {
            const direction = diagonal
               ? color === 0
                  ? NoteDirection.DOWN_RIGHT
                  : NoteDirection.DOWN_LEFT
               : color === 0
                 ? NoteDirection.RIGHT
                 : NoteDirection.LEFT;
            const angle = diagonal ? (color === 0 ? 45 : 315) : color === 0 ? 90 : 270;
            const swing = { c: color, ...cut(encoding, direction, angle) };
            const other = { c: (1 - color) as 0 | 1, d: NoteDirection.UP };
            const seed = [
               { b: 1, x: mirror(3), y: 2, ...other },
               { b: 2, x: mirror(0), y: 2, ...swing },
               { b: 4, x: mirror(0), y: diagonal ? 1 : 0, ...swing },
            ];
            const tail = { b: 4 + spacing, x: mirror(1), y: 1, ...swing };
            const target = { b: 4 + 3 * spacing, x: mirror(2), y: diagonal ? 0 : 1, ...other };
            const opposite = { ...target, x: mirror(0), y: diagonal ? 2 : 1 };
            const partner = { ...swing, b: target.b, x: mirror(3), y: 2 };
            const cases = [
               ['tail', [tail, target], true],
               ['wrong projection', [tail, opposite], false],
               ['head position', [tail, { ...target, x: mirror(1), y: 0 }], false],
               ['simultaneous double', [tail, target, partner], false],
            ] as const;
            for (const [name, suffix, detects] of cases) {
               const result = runCheck('hitboxStair', prepare(bpm, encoding, [...seed, ...suffix]));
               expect(
                  result.map(({ code, locations }) => ({ code, locations })),
                  `${name} at ${bpm} BPM, saber ${color}, diagonal ${diagonal}`,
               ).toEqual(
                  detects
                     ? [
                          {
                             code: 'hitbox-staircase',
                             locations: [{ source: 'colorNote', index: 4, beat: target.b }],
                          },
                       ]
                     : [],
               );
            }
         }
      }
   }
});

it.each([0, 1] as const)(
   'keeps the swing projection when saber %i has a non-tail follow-up',
   (color) => {
      for (const bpm of [90, 120, 180]) {
         const mirror = (x: number) => (color === 0 ? x : 3 - x);
         const spacing = bpm / 1920;
         const swing = { c: color, d: color === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT };
         const other = { c: (1 - color) as 0 | 1, d: NoteDirection.UP };
         const beat = 4 + 3 * spacing;
         const input = prepare(bpm, 'arrow', [
            { b: 1, x: mirror(3), y: 2, ...other },
            { b: 2, x: mirror(0), y: 2, ...swing },
            { b: 4, x: mirror(1), y: 0, ...swing },
            { b: 4 + spacing, x: mirror(0), y: 0, ...swing },
            { b: beat, x: mirror(2), y: 0, ...other },
         ]);
         expect(runCheck('hitboxStair', input)).toMatchObject([
            {
               code: 'hitbox-staircase',
               locations: [{ source: 'colorNote', index: 4, beat }],
            },
         ]);
      }
   },
);

it.each(encodings)('checks the effective %s direction of both notes in a Shrado', (encoding) => {
   for (const bpm of [90, 120, 180]) {
      for (const color of [0, 1] as const) {
         const mirror = (x: number) => (color === 0 ? x : 3 - x);
         const first = {
            b: 4,
            x: mirror(0),
            y: 2,
            c: color,
            ...cut(
               encoding,
               color === 0 ? NoteDirection.DOWN_RIGHT : NoteDirection.DOWN_LEFT,
               color === 0 ? 45 : 315,
            ),
         };
         const next = {
            b: 4 + bpm / 480,
            x: mirror(2),
            y: 0,
            c: color,
            ...cut(encoding, NoteDirection.UP, 180),
         };
         const incorrectFirst = { ...first, ...cut(encoding, NoteDirection.DOWN, 0) };
         const incorrectNext = { ...next, ...cut(encoding, NoteDirection.RIGHT, 90) };
         for (const [notes, detects] of [
            [[first, next], true],
            [[incorrectFirst, next], false],
            [[first, incorrectNext], false],
         ] as const) {
            const input = prepare(bpm, encoding, [...notes]);
            const result = runCheck('shradoAngle', input, { maxTime: 0.15, distance: 1 });
            expect(
               result.map(({ code, locations }) => ({ code, locations })),
               `${bpm} BPM, saber ${color}, directions ${notes.map(({ d }) => d)}`,
            ).toEqual(
               detects
                  ? [
                       {
                          code: 'shrado-angle',
                          locations: [{ source: 'colorNote', index: 1, beat: next.b }],
                       },
                    ]
                  : [],
            );
         }
      }
   }
});
