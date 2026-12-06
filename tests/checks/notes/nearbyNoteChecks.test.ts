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
