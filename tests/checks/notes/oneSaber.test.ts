import { createBeatmap, createColorNote, type wrapper } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getInput, runCheck } from '../../loader';

function oneSaberInput(
   color: 0 | 1,
   customData: wrapper.IWrapInfoBeatmap['customData'],
   characteristic: wrapper.IWrapInfoBeatmap['characteristic'] = 'Standard',
) {
   const [template] = getInput('handclap');
   const infoBeatmap = { ...template.beatmap.info, characteristic, customData };
   return {
      ...template,
      beatmap: createBeatmapContainer({
         info: template.info,
         infoBeatmap,
         beatmap: createBeatmap({
            version: 3,
            difficulty: { colorNotes: [createColorNote({ time: 1, color })] },
         }),
         version: 3,
      }),
   };
}

it.each(['_oneSaber', 'oneSaber'])('accepts blue notes with %s metadata', (key) => {
   expect(runCheck('oneSaber', oneSaberInput(1, { [key]: true }))).toEqual([]);
});

it.each(['_oneSaber', 'oneSaber'])('reports red notes with %s metadata', (key) => {
   const results = runCheck('oneSaber', oneSaberInput(0, { [key]: true }));
   expect(results).toMatchObject([
      {
         code: 'wrong-one-saber-note',
         severity: 'error',
         locations: [{ source: 'colorNote', index: 0, beat: 1 }],
      },
   ]);
});

it('keeps One Saber characteristic behavior', () => {
   expect(runCheck('oneSaber', oneSaberInput(1, {}, 'OneSaber'))).toEqual([]);
   expect(runCheck('oneSaber', oneSaberInput(0, {}, 'OneSaber'))[0].code).toBe(
      'wrong-one-saber-note',
   );
});

it('reports unmarked one-saber gameplay outside the One Saber characteristic', () => {
   expect(runCheck('oneSaber', oneSaberInput(1, {}))).toMatchObject([
      { code: 'unintended-one-saber', severity: 'rank' },
   ]);
});
