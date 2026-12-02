import { createColorNote } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('stackedNote', () => expectTestTrackLocations('stackedNote'));

it('detects stacked notes at beat zero', () => {
   const time = 0;
   const [template] = getInput('stackedNote');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time, posX: 1, posY: 1, color: 0 }),
         createColorNote({ time, posX: 1, posY: 1, color: 1 }),
      ];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });
   expect(runCheck('stackedNote', input)).toMatchObject([
      { code: 'stacked-note', locations: [{ source: 'colorNote', index: 0, beat: time }] },
   ]);
});
