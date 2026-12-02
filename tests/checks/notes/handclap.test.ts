import { createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('handclap', () => expectTestTrackLocations('handclap'));

it('detects a handclap at beat zero', () => {
   const time = 0;
   const [template] = getInput('handclap');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time, posX: 1, posY: 1, color: 0, direction: NoteDirection.RIGHT }),
         createColorNote({ time, posX: 2, posY: 1, color: 1, direction: NoteDirection.LEFT }),
      ];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });
   expect(runCheck('handclap', input)).toMatchObject([
      { code: 'handclap-pattern', locations: [{ source: 'colorNote', index: 0, beat: time }] },
   ]);
});
