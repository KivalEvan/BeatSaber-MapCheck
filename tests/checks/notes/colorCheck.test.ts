import { createBeatmap, createColorNote } from 'bsmap';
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
