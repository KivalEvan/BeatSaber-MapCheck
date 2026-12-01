import { createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('handclap', () => {
   const [checkArgs, expectOutput] = getInput('handclap');
   const results = runCheck('handclap', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});

it.each([0, 2])('detects a handclap at beat %s', (time) => {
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
