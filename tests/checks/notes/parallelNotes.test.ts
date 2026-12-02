import { createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('parallelNotes', () => expectTestTrackLocations('parallelNotes'));

it('detects parallel notes at beat zero', () => {
   const time = 0;
   const [template] = getInput('parallelNotes');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time, posX: 0, posY: 1, color: 0, direction: NoteDirection.DOWN }),
         createColorNote({ time, posX: 3, posY: 1, color: 0, direction: NoteDirection.DOWN }),
      ];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });
   expect(runCheck('parallelNotes', input)).toMatchObject([
      { code: 'parallel-notes', locations: [{ source: 'colorNote', index: 0, beat: time }] },
   ]);
});
