import {
   createInfo,
   createInfoBeatmap,
   loadDifficulty,
   createArc,
   createBeatmap,
   createColorNote,
   NoteDirection,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { precalculated, PrecalculateKey as Key } from '../../src/beatmap/precalculate';

const requirements = [
   [],
   ['Mapping Extensions'],
   ['Noodle Extensions'],
   ['Mapping Extensions', 'Noodle Extensions'],
] as const;

const positions = [
   { raw: [2, 1], decoded: [2, 1] },
   { raw: [999, -999], decoded: [999, -999] },
   { raw: [1000, -1000], decoded: [0, 0] },
   { raw: [-1000, 1000], decoded: [0, 0] },
   { raw: [1125, -2375], decoded: [0.125, -1.375] },
   { raw: [-2375, 1125], decoded: [-1.375, 0.125] },
];

function prepare(
   version: 2 | 3,
   mods: (typeof requirements)[number],
   legacy: Record<string, unknown>,
   modern: Record<string, unknown>,
) {
   const info = createInfo({ audio: { bpm: 120 } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData: { _requirements: [...mods] },
   });
   const jsonDifficulty =
      version === 2
         ? { _version: '2.6.0' as const, ...legacy }
         : { version: '3.0.0' as const, ...modern };
   return createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version,
   }).data.difficulty;
}

it.each([2, 3] as const)(
   'resolves v%i grid positions with each declared extension combination',
   (version) => {
      for (const mods of requirements) {
         const [mapping, noodle] = [
            mods.some((mod) => mod === 'Mapping Extensions'),
            mods.some((mod) => mod === 'Noodle Extensions'),
         ];
         const authored = positions.flatMap((position) =>
            [undefined, ['invalid', 0], [-0.75, 1.5]].map((override) => ({
               ...position,
               override,
            })),
         );
         const wrongVersionOverride = [3.25, 2.75];
         const legacy = {
            _notes: authored.flatMap(({ raw: [x, y], override }, i) =>
               [0, 3].map((_type) => ({
                  _time: i + 1,
                  _lineIndex: x,
                  _lineLayer: y,
                  _type,
                  _cutDirection: 1,
                  _customData: { _position: override, coordinates: wrongVersionOverride },
               })),
            ),
         };
         const modern = {
            colorNotes: authored.map(({ raw: [x, y], override }, i) => ({
               b: i + 1,
               x,
               y,
               c: 0,
               d: 1,
               customData: { coordinates: override, _position: wrongVersionOverride },
            })),
            bombNotes: authored.map(({ raw: [x, y], override }, i) => ({
               b: i + 1,
               x,
               y,
               customData: { coordinates: override, _position: wrongVersionOverride },
            })),
         };
         const expected = authored.map(({ raw, decoded, override }) =>
            noodle && override && typeof override[0] === 'number'
               ? [1.25, 1.5]
               : mapping
                 ? decoded
                 : raw,
         );
         const { colorNotes, bombNotes } = prepare(version, mods, legacy, modern);
         for (const notes of [colorNotes, bombNotes]) {
            expect(
               notes.map((note) => precalculated(note)[Key.POSITION]),
               mods.join(', '),
            ).toEqual(expected);
         }
      }
   },
);

it('resolves v3 arc heads and tails independently', () => {
   for (const mods of requirements) {
      const [mapping, noodle] = [
         mods.some((mod) => mod === 'Mapping Extensions'),
         mods.some((mod) => mod === 'Noodle Extensions'),
      ];
      const headOverride = [-0.75, 1.5];
      const tailOverride = [2.75, 0.5];
      const authored = positions.flatMap((head, index) => {
         const tail = positions.at(index - 1)!;
         return [false, true].flatMap((overrideHead) =>
            [false, true].map((overrideTail) => ({ head, tail, overrideHead, overrideTail })),
         );
      });
      const arcs = prepare(
         3,
         mods,
         {},
         {
            sliders: authored.map(({ head, tail, overrideHead, overrideTail }, i) => ({
               b: 4 * i + 1,
               tb: 4 * i + 2,
               c: 0,
               d: 1,
               tc: 1,
               mu: 1,
               tmu: 1,
               m: 0,
               x: head.raw[0],
               y: head.raw[1],
               tx: tail.raw[0],
               ty: tail.raw[1],
               customData: {
                  ...(overrideHead ? { coordinates: headOverride } : {}),
                  ...(overrideTail ? { tailCoordinates: tailOverride } : {}),
               },
            })),
         },
      ).arcs;
      expect(
         arcs.map((arc) => [
            precalculated(arc)[Key.POSITION],
            precalculated(arc)[Key.TAIL_POSITION],
         ]),
         mods.join(', '),
      ).toEqual(
         authored.map(({ head, tail, overrideHead, overrideTail }) => [
            noodle && overrideHead ? [1.25, 1.5] : mapping ? head.decoded : head.raw,
            noodle && overrideTail ? [4.75, 0.5] : mapping ? tail.decoded : tail.raw,
         ]),
      );
   }
});

const directions = Object.values(NoteDirection);

function prepareDirections(
   noteDirections: readonly { direction: number; angleOffset: number }[],
   arcDirections: readonly { direction: number; tailDirection: number }[],
   mappingExtensions: boolean,
) {
   const info = createInfo({ audio: { bpm: 120 } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData: { _requirements: mappingExtensions ? ['Mapping Extensions'] : [] },
   });
   const chart = createBeatmap({ version: 3 });
   chart.difficulty.colorNotes = noteDirections.map(({ direction, angleOffset }, index) =>
      createColorNote({ time: 8 + index, direction, angleOffset }),
   );
   chart.difficulty.arcs = arcDirections.map(({ direction, tailDirection }, index) =>
      createArc({ time: 200 + index * 4, tailTime: 201 + index * 4, direction, tailDirection }),
   );
   const { data } = createBeatmapContainer({ info, infoBeatmap, beatmap: chart, version: 3 });

   return {
      notes: data.difficulty.colorNotes.map((note) => precalculated(note)[Key.ANGLE]),
      arcs: data.difficulty.arcs.map((arc) => [
         precalculated(arc)[Key.ANGLE],
         precalculated(arc)[Key.TAIL_ANGLE],
      ]),
   };
}

it('retains ordinary note and arc angles when Mapping Extensions is declared', () => {
   const noteDirections = directions.flatMap((direction) =>
      [-45, 0, 30].map((angleOffset) => ({ direction, angleOffset })),
   );
   const arcDirections = directions.flatMap((direction) =>
      directions.map((tailDirection) => ({ direction, tailDirection })),
   );

   expect(prepareDirections(noteDirections, arcDirections, true)).toEqual(
      prepareDirections(noteDirections, arcDirections, false),
   );
});

it('keeps independently encoded Mapping Extensions head and tail angles', () => {
   const angles = [0, 1, 45, 90, 180, 270, 359, 360];
   const expected = angles.flatMap((head) => angles.map((tail) => [head, tail] as const));
   const arcDirections = [1360, 2360].flatMap((headBase) =>
      expected.map(([head, tail]) => ({ direction: headBase - head, tailDirection: 1360 - tail })),
   );
   const noteDirections = [1360, 2360].flatMap((base) =>
      angles.map((angle) => ({ direction: base - angle, angleOffset: 0 })),
   );

   expect(prepareDirections(noteDirections, arcDirections, true)).toEqual({
      notes: [...angles, ...angles],
      arcs: [...expected, ...expected],
   });
});

it('attaches mixed grid and Noodle arc endpoints using the resolved lane of each axis', () => {
   const difficulty = prepare(
      3,
      ['Noodle Extensions'],
      {},
      {
         colorNotes: [
            { b: 1, x: 2, y: 1, c: 0, d: 1 },
            { b: 2, x: 0, y: 0, c: 0, d: 1, customData: { coordinates: [-1] } },
         ],
         sliders: [
            {
               b: 1,
               x: 0,
               y: 1,
               c: 0,
               d: 1,
               tb: 2,
               tx: 1,
               ty: 2,
               tc: 1,
               customData: { coordinates: [0, null], tailCoordinates: [null, 0] },
            },
         ],
      },
   );
   const arc = precalculated(difficulty.arcs[0]);
   expect(arc[Key.HEAD_NOTES]).toEqual([difficulty.colorNotes[0]]);
   expect(arc[Key.TAIL_NOTES]).toMatchObject([{ posX: 1, posY: 0 }]);
   expect(difficulty.colorNotes[1].posX).toBe(0);
});
