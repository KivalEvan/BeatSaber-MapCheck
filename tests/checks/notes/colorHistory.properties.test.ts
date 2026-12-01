import { ColorScheme, colorFrom, createBeatmap, createInfo, createInfoBeatmap } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getInput, runCheck } from '../../loader';

const red = { r: 1, g: 0, b: 0, a: 1 };
const blue = { r: 0, g: 0, b: 1, a: 1 };
const green = { r: 0, g: 1, b: 0, a: 1 };
const userMetadata = { __mc_c: true, __mc_calc: 'author keeps this', __mc_color: 'also user data' };

it.each([2, 3] as const)('keeps Chroma layers and metadata independent in v%i', (version) => {
   const [template] = getInput('stackedNote');
   const info = createInfo({
      audio: { bpm: 120 },
      environmentNames: ['DefaultEnvironment'],
      colorSchemes: [
         { saberLeftColor: green, saberRightColor: green },
         { saberLeftColor: red, saberRightColor: blue },
      ],
   });
   const fallback = ColorScheme['The First'];
   for (const activeScheme of [false, true]) {
      for (const difficultyOverride of [false, true]) {
         for (const noteOverride of [false, true]) {
            const infoBeatmap = createInfoBeatmap({
               characteristic: 'Standard',
               difficulty: 'Expert',
               colorSchemeId: activeScheme ? 1 : -1,
               environmentId: 0,
               customData: {
                  _requirements: ['Chroma'],
                  ...(difficultyOverride && { _colorLeft: green, _colorRight: green }),
               },
            });
            const override = version === 2 ? { _color: green } : { color: green };
            const ignored = version === 2 ? { color: red } : { _color: red };
            const chart = createBeatmap({
               version,
               difficulty: {
                  customData: userMetadata,
                  colorNotes: ([0, 1] as const).map((color) => ({
                     time: color + 1,
                     posX: color,
                     color,
                     direction: 1,
                     customData: { ...userMetadata, ...ignored, ...(noteOverride && override) },
                  })),
               },
            });
            const beatmap = createBeatmapContainer({ version, info, infoBeatmap, beatmap: chart });
            const clone = structuredClone(beatmap.data.difficulty);
            const expected =
               noteOverride || difficultyOverride
                  ? [green, green]
                  : activeScheme
                    ? [red, blue]
                    : [fallback._colorLeft!, fallback._colorRight!];
            expect(clone.customData).toEqual(userMetadata);
            for (const [index, note] of clone.colorNotes.entries()) {
               expect(note.precalculated).toMatchObject({
                  kind: 'note',
                  __mc_color: colorFrom(expected[index]),
                  __mc_st: (index + 1) / 2,
               });
               expect(Object.hasOwn(note.precalculated, '__mc_c')).toBe(false);
               expect(note.customData).toEqual({
                  ...userMetadata,
                  ...ignored,
                  ...(noteOverride && override),
               });
            }
            if (activeScheme || difficultyOverride) {
               const results = runCheck('colorCheck', { ...template, info, beatmap });
               expect(results.some(({ code }) => code === 'similar-note-color')).toBe(
                  difficultyOverride,
               );
               const chroma = results.find(({ code }) => code === 'problematic-chroma-color');
               expect(chroma?.locations?.map(({ index }) => index) ?? []).toEqual(
                  noteOverride || difficultyOverride ? [1] : [],
               );
            }
         }
      }
   }
});
