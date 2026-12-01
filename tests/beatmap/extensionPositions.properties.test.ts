import { createInfo, createInfoBeatmap, loadDifficulty } from 'bsmap';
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
               ? override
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
            noodle && overrideHead ? headOverride : mapping ? head.decoded : head.raw,
            noodle && overrideTail ? tailOverride : mapping ? tail.decoded : tail.raw,
         ]),
      );
   }
});
