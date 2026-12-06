import {
   createBeatmap,
   createColorNote,
   ColorScheme,
   colorFrom,
   createInfo,
   createInfoBeatmap,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('labels identical saber and arrow colors as indistinguishable', () => {
   const [template] = getInput('stackedNote');
   const input = {
      ...template,
      beatmap: createBeatmapContainer({
         info: template.info,
         infoBeatmap: {
            ...template.beatmap.info,
            customData: {
               _colorLeft: { r: 1, g: 1, b: 1 },
               _colorRight: { r: 1, g: 1, b: 1 },
            },
         },
         beatmap: createBeatmap({ version: 3 }),
         version: 3,
      }),
   };
   expect(
      runCheck('colorCheck', input).map((result) => [result.code, result.message[0].text]),
   ).toEqual([
      ['similar-note-color', 'Indistinguishable note color (dE0)'],
      ['similar-arrow-note-color', 'Indistinguishable arrow note color (dE0)'],
   ]);
});

function chromaInput(oneSaberKey?: '_oneSaber' | 'oneSaber') {
   const [template] = getInput('stackedNote');
   const info = { ...template.info, colorSchemes: [] };
   return {
      ...template,
      info,
      beatmap: createBeatmapContainer({
         info,
         infoBeatmap: {
            ...template.beatmap.info,
            colorSchemeId: -1,
            customData: { _suggestions: ['Chroma'], ...(oneSaberKey && { [oneSaberKey]: true }) },
         },
         beatmap: createBeatmap({
            version: 3,
            difficulty: {
               colorNotes: [
                  createColorNote({
                     time: 1,
                     color: oneSaberKey ? 1 : 0,
                     customData: { color: [1, 1, 0] },
                  }),
                  createColorNote({
                     time: 2,
                     color: 1,
                     customData: { color: oneSaberKey ? [0, 0, 1] : [1, 1, 0] },
                  }),
               ],
            },
         }),
         version: 3,
      }),
   };
}

it('checks Chroma note colors without a custom map color scheme', () => {
   expect(runCheck('colorCheck', chromaInput())).toMatchObject([
      {
         code: 'problematic-chroma-color',
         locations: [{ source: 'colorNote', index: 1, beat: 2 }],
      },
   ]);
});

it('distinguishes color pairs with the same concatenated channel values', () => {
   const input = mutateInputBeatmap(chromaInput(), (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time: 1, color: 0, customData: { color: [0, 0, 0, 0.1] } }),
         createColorNote({ time: 2, color: 0, customData: { color: [10, 0, 0] } }),
         createColorNote({ time: 3, color: 0, customData: { color: [0, 0, 0, 0.11] } }),
         createColorNote({ time: 4, color: 0, customData: { color: [0, 0, 0] } }),
      ];
   });
   expect(runCheck('colorCheck', input)[0].locations?.map(({ beat }) => beat)).toEqual([2, 3]);
});

it.each(['_oneSaber', 'oneSaber'] as const)('skips Chroma color comparisons for %s maps', (key) => {
   expect(runCheck('colorCheck', chromaInput(key))).toEqual([]);
});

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
