import { createBombNote, createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('hitboxPath', () => expectTestTrackLocations('hitboxPath'));

it('detects an obstructed swing path at beat zero', () => {
   const time = 0;
   const [template] = getInput('hitboxPath');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time, posX: 1, posY: 1, color: 0, direction: NoteDirection.LEFT }),
      ];
      beatmap.difficulty.bombNotes = [createBombNote({ time, posX: 2, posY: 1 })];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });
   expect(runCheck('hitboxPath', input)).toMatchObject([
      { code: 'hitbox-path', locations: [{ source: 'colorNote', index: 0, beat: time }] },
   ]);
});
