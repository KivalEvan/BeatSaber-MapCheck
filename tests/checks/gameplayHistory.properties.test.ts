import {
   createInfo,
   createInfoBeatmap,
   loadDifficulty,
   NoteDirection,
   type v2,
   type v3,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { buildStatsValues } from '../../src/worker/stats';
import { runCheck, type ICheckTestInput } from '../loader';

const infoBeatmap = createInfoBeatmap({
   characteristic: 'Standard',
   difficulty: 'Expert',
   njs: 10,
});

function prepare(jsonDifficulty: v2.IDifficulty | v3.IDifficulty, bpm = 120): ICheckTestInput {
   const version = 'version' in jsonDifficulty ? 3 : 2;
   const info = createInfo({ audio: { bpm } });
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, version, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version,
   });
   return { info, beatmap, audioDuration: null, mapDuration: null };
}

it.each([0, 1] as const)(
   'keeps the arc tail bomb guard separate from direct overlaps (saber %s)',
   (color) => {
      const direction = color === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT;
      const lane = (leftX: number) => (color === 0 ? leftX : 3 - leftX);
      for (const bpm of [60, 120, 240]) {
         const arc = {
            b: 4,
            tb: 8,
            x: lane(0),
            tx: lane(1),
            y: 1,
            ty: 1,
            c: color,
            d: direction,
            tc: direction,
            mu: 1,
            tmu: 1,
            m: 0 as const,
         };
         for (const tail of ['absent', 'matched', 'different row'] as const) {
            for (const [bombX, seconds, expected] of [
               [1, 0, true],
               [2, 0.125, tail !== 'matched'],
               [2, 0.5, false],
               [0, 0.125, false],
            ] as const) {
               const input = prepare(
                  {
                     version: '3.0.0',
                     sliders: [{ ...arc, b: 16, tb: 20 }, arc],
                     colorNotes:
                        tail === 'absent'
                           ? []
                           : [
                                {
                                   b: 8,
                                   x: lane(1),
                                   y: tail === 'matched' ? 1 : 2,
                                   c: color,
                                   d: direction,
                                },
                             ],
                     bombNotes: [{ b: 8 + (bpm * seconds) / 60, x: lane(bombX), y: 1 }],
                  },
                  bpm,
               );
               const results = runCheck('improperArc', input, {
                  Intersected: false,
                  Disconnected: false,
               });
               expect(
                  results.map(({ code, severity, locations }) => ({ code, severity, locations })),
                  `${bpm} BPM, tail ${tail}, bomb at x ${bombX} and ${seconds}s after tail`,
               ).toEqual(
                  expected
                     ? [
                          {
                             code: 'improper-arc',
                             severity: 'error',
                             locations: [{ source: 'arc', index: 1, beat: 4 }],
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
   'accepts width-four vanilla v2 walls and rejects width zero (type %s)',
   (type) => {
      for (const mirrored of [false, true]) {
         const widths = [4, 0, 1, 3, 2];
         const input = prepare({
            _version: '2.0.0',
            _obstacles: widths.map((_width, index) => ({
               _time: 2 + 2 * index,
               _lineIndex: mirrored ? 4 - Math.max(1, _width) : 0,
               _width,
               _type: type,
               _duration: 0.5,
            })),
         });
         const locations = [{ source: 'obstacle', index: 1, beat: 4 }];
         for (const [id, code] of [
            ['invalidObject', 'obstacle'],
            ['zeroObstacle', 'zero-value'],
         ]) {
            expect(runCheck(id, input)).toMatchObject([{ code, severity: 'error', locations }]);
         }
      }
   },
);

function horizontalChain(color: 0 | 1): v3.IChain {
   return {
      b: 24,
      tb: 24.0625,
      x: color === 0 ? 1 : 2,
      tx: color === 0 ? 3 : 0,
      y: 1,
      ty: 1,
      c: color,
      d: color === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT,
      sc: 4,
      s: 1,
   };
}

it.each([0, 1] as const)(
   'requires a matching directional head for a one-slice chain (saber %s)',
   (color) => {
      const chain = horizontalChain(color);
      for (const sliceCount of [1, 4]) {
         for (const [direction, expected] of [
            [chain.d!, false],
            [NoteDirection.UP, true],
            ...(sliceCount === 1 ? [[NoteDirection.ANY, true] as const] : []),
         ] as const) {
            const input = prepare({
               version: '3.0.0',
               burstSliders: [{ ...chain, sc: sliceCount }],
               colorNotes: [{ b: chain.b, x: chain.x, y: chain.y, c: color, d: direction }],
            });
            expect(
               runCheck('improperChain', input).map(({ code, severity, locations }) => ({
                  code,
                  severity,
                  locations,
               })),
            ).toEqual(
               expected
                  ? [
                       {
                          code: 'improper-chain',
                          severity: 'error',
                          locations: [{ source: 'chain', index: 0, beat: chain.b }],
                       },
                    ]
                  : [],
            );
         }
      }
   },
);

it.each([0, 1] as const)(
   'validates chain time and both vertical bounds independently (saber %s)',
   (color) => {
      const chains = [
         { y: 0 },
         { y: 2 },
         { ty: 0 },
         { ty: 2 },
         { tb: 24 },
         {},
         { y: -1 },
         { y: 3 },
         { ty: -1 },
         { ty: 3 },
         { tb: 23.9375 },
      ].map((fields) => ({ ...horizontalChain(color), ...fields }));
      const input = prepare({ version: '3.0.0', burstSliders: chains });
      expect(runCheck('invalidObject', input)).toMatchObject([
         {
            code: 'chain',
            severity: 'error',
            locations: [6, 7, 8, 9, 10].map((index) => ({ source: 'chain', index, beat: 24 })),
         },
      ]);
   },
);

it.each([0, 1] as const)(
   'checks actual chain link positions and duration per distance (saber %s)',
   (color) => {
      const head = horizontalChain(color);
      const colorNotes = [
         ...Array.from({ length: 17 }, (_, index) => ({
            b: index + 1,
            x: 1,
            y: 1,
            c: color,
            d: NoteDirection.DOWN,
         })),
         { b: head.b, x: head.x, y: head.y, c: color, d: head.d },
      ];
      for (const elapsed of [0.0625, 0.5]) {
         for (const squish of [0.875, 2]) {
            const input = prepare({
               version: '3.0.0',
               burstSliders: [{ ...head, tb: 24 + elapsed, s: squish }],
               colorNotes,
            });
            expect(
               runCheck('improperChain', input, { Unrankable: true }).map(
                  ({ code, severity, locations }) => ({
                     code,
                     severity,
                     locations,
                  }),
               ),
               `duration ${elapsed} beats and squish ${squish}`,
            ).toEqual(
               elapsed > 0.1 * (2 * squish) || squish === 2
                  ? [
                       {
                          code: 'unrankable-chain',
                          severity: 'rank',
                          locations: [{ source: 'chain', index: 0, beat: 24 }],
                       },
                    ]
                  : [],
            );
         }
      }
   },
);

it.each([60, 120, 240])('uses the latest interactive object for Outro at %s BPM', (bpm) => {
   const at = (seconds: number) => (seconds * bpm) / 60;
   const arc = {
      b: at(35),
      tb: at(36),
      x: 0,
      y: 1,
      tx: 2,
      ty: 1,
      c: 0 as const,
      d: NoteDirection.RIGHT,
      tc: NoteDirection.RIGHT,
      m: 0 as const,
      mu: 1,
      tmu: 1,
   };
   const wall = { b: at(35), d: at(1), y: 0, h: 5 };
   const endings: [Partial<v3.IDifficulty>, string | null][] = [
      [{ bombNotes: [{ b: at(35), x: 1, y: 1 }] }, '2s'],
      [{ sliders: [arc] }, null],
      [{ obstacles: [{ ...wall, x: -1, w: 1 }] }, null],
      [{ obstacles: [{ ...wall, x: -1, w: 3 }] }, '1s'],
      [{ obstacles: [{ ...wall, x: 3, w: 1 }] }, null],
      [{ obstacles: [{ ...wall, x: 1, w: 1 }] }, '1s'],
   ];
   for (const [ending, expected] of endings) {
      const input = prepare(
         {
            version: '3.0.0',
            colorNotes: [{ b: at(10), c: 0, x: 1, y: 1, d: NoteDirection.DOWN }],
            ...ending,
         },
         bpm,
      );
      const results = runCheck('outro', { ...input, audioDuration: 37 }, { min: 3, max: 60 });
      expect(
         results.map(({ code, severity, message }) => ({
            code,
            severity,
            time: message.at(-1),
         })),
         JSON.stringify(ending),
      ).toEqual(
         expected
            ? [{ code: 'quick', severity: 'rank', time: { type: 'text', text: expected } }]
            : [],
      );
   }
});

it.each([60, 120, 240])(
   'starts measured swing time at the first interactive object at %s BPM',
   (bpm) => {
      const at = (seconds: number) => (seconds * bpm) / 60;
      const wall = { b: at(2), d: at(0.5), y: 0, h: 5 };
      const arc = {
         b: at(2),
         tb: at(3),
         x: 0,
         y: 1,
         tx: 2,
         ty: 1,
         c: 0 as const,
         d: NoteDirection.RIGHT,
         tc: NoteDirection.RIGHT,
         m: 0 as const,
         mu: 1,
         tmu: 1,
      };
      const starts: [Partial<v3.IDifficulty>, number][] = [
         [{ bombNotes: [{ b: at(2), x: 1, y: 1 }] }, 2],
         [{ sliders: [arc] }, 10],
         [{ obstacles: [{ ...wall, x: -1, w: 1 }] }, 10],
         [{ obstacles: [{ ...wall, x: -1, w: 3 }] }, 2],
         [{ obstacles: [{ ...wall, x: 3, w: 1 }] }, 10],
         [{ obstacles: [{ ...wall, x: 1, w: 1 }] }, 2],
      ];
      for (const [objects, first] of starts) {
         const { info, beatmap } = prepare(
            {
               version: '3.0.0',
               colorNotes: [
                  { b: at(10), c: 0, x: 1, y: 1, d: NoteDirection.DOWN },
                  { b: at(20), c: 0, x: 1, y: 1, d: NoteDirection.UP },
               ],
               ...objects,
            },
            bpm,
         );
         const stats = buildStatsValues(
            { info, beatmaps: [beatmap], nested: false, contributors: [], audioInfo: null },
            beatmap,
            37,
         );
         expect(beatmap.swingAnalysis.total.total).toBe(2);
         expect(beatmap.swingAnalysis.total.perSecond, JSON.stringify(objects)).toBeCloseTo(
            2 / (20 - first),
            12,
         );
         expect(stats['stats__table-sps-avg-total']).toBe(first === 2 ? '0.11' : '0.2');
      }
   },
);
