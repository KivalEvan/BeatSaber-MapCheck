import { createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('parallelNotes', () => {
   const [checkArgs, expectOutput] = getInput('parallelNotes');
   const results = runCheck('parallelNotes', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});

it.each([0, 2])('detects parallel notes at beat %s', (time) => {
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
