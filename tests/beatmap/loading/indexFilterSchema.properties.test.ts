import { loadDifficulty, loadLightshow } from 'bsmap';
import { expect, it } from 'vitest';
import { schemaCheckOptions } from '../../../src/beatmap/loading/schemaCheck';

const schema = {
   schemaCheck: schemaCheckOptions({ sorting: false, dataCheck: true, dataError: true }),
};

function readFilter(version: 3 | 4, random: number, limitAffectsType: number) {
   const filter = { f: 1, n: random, l: 0.5, d: limitAffectsType };
   const data =
      version === 3
         ? loadDifficulty(
              { version: '3.1.0', lightColorEventBoxGroups: [{ b: 4, g: 0, e: [{ f: filter }] }] },
              schema,
           )
         : loadLightshow(
              {
                 version: '4.0.0',
                 eventBoxGroups: [{ t: 1, b: 4, g: 0, e: [{ f: 0, e: 0, l: [] }] }],
                 indexFilters: [filter],
                 lightColorEventBoxes: [{}],
              },
              schema,
           );
   return data.lightshow.lightColorEventBoxGroups[0].boxes[0].filter;
}

it.each([3, 4] as const)('accepts combined index filter flags in v%i', (version) => {
   for (const random of [0, 1, 2, 3]) {
      for (const limitAffectsType of [0, 1, 2, 3]) {
         expect(readFilter(version, random, limitAffectsType)).toMatchObject({
            random,
            limitAffectsType,
         });
      }
   }
});

it.each([3, 4] as const)('rejects index filter flags outside the v%i bit mask', (version) => {
   for (const invalid of [-1, 4]) {
      expect(() => readFilter(version, invalid, 0)).toThrow(/\.n\"/);
      expect(() => readFilter(version, 0, invalid)).toThrow(/\.d\"/);
   }
});
