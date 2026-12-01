import { expect, it } from 'vitest';
import { createBombNote, createColorNote, createObstacle } from 'bsmap';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

function emptyInput() {
   const [input] = getInput('outsidePlayable');
   return mutateInputBeatmap(input, (beatmap) => {
      beatmap.difficulty.colorNotes = [];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.chains = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.obstacles = [];
      beatmap.difficulty.rotationEvents = [];
   });
}

it('reports objects within standard walls and preserves their original source indexes', () => {
   const input = mutateInputBeatmap(emptyInput(), (beatmap) => {
      beatmap.difficulty.obstacles = [
         createObstacle({ time: 20, duration: 1, posX: 3, posY: 0, width: 1, height: 5 }),
         createObstacle({ time: 1, duration: 3, posX: 0, posY: 0, width: 1, height: 5 }),
      ];
      beatmap.difficulty.colorNotes = [
         createColorNote({ time: 3, posX: 1, posY: 0 }),
         createColorNote({ time: 2, posX: 0, posY: 1 }),
      ];
      beatmap.difficulty.bombNotes = [createBombNote({ time: 2.5, posX: 0, posY: 2 })];
   });
   const results = runCheck('wallVisibility', input);
   const overlap = results.find((result) => result.code === 'overlap-candidate');
   expect(overlap?.severity).toBe('warning');
   expect(overlap?.locations).toEqual([
      { source: 'colorNote', index: 1, beat: 2 },
      { source: 'bombNote', index: 0, beat: 2.5 },
   ]);
   expect(results.map((result) => result.code)).toEqual(['overlap-candidate']);
});

it('limits crouch-wall candidates to the top row and leaves exact temporal boundaries for review', () => {
   const input = mutateInputBeatmap(emptyInput(), (beatmap) => {
      beatmap.difficulty.obstacles = [
         createObstacle({ time: 1, duration: 3, posX: 1, posY: 2, width: 1, height: 3 }),
      ];
      beatmap.difficulty.colorNotes = [
         createColorNote({ time: 1, posX: 1, posY: 2 }),
         createColorNote({ time: 2, posX: 1, posY: 1 }),
         createColorNote({ time: 3, posX: 1, posY: 2 }),
         createColorNote({ time: 4, posX: 1, posY: 2 }),
      ];
   });
   const results = runCheck('wallVisibility', input);
   expect(results.find((result) => result.code === 'overlap-candidate')?.locations).toEqual([
      { source: 'colorNote', index: 2, beat: 3 },
   ]);
});

it('does not produce findings from bomb visibility reminders alone', () => {
   const empty = emptyInput();
   expect(runCheck('wallVisibility', empty)).toEqual([]);
   const isolatedBomb = mutateInputBeatmap(empty, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 2, posX: 1, posY: 1 })];
   });
   expect(runCheck('wallVisibility', isolatedBomb)).toEqual([]);
   const withNote = mutateInputBeatmap(isolatedBomb, (beatmap) => {
      beatmap.difficulty.colorNotes = [createColorNote({ time: 3, posX: 1, posY: 1 })];
   });
   const results = runCheck('wallVisibility', withNote);
   expect(results).toEqual([]);
});
