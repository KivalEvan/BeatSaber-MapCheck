import { it } from 'vitest';
import { createColorNote } from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('visionBlock', () => {
   const [checkArgs, expectOutput] = getInput('visionBlock');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.difficulty.colorNotes.push(
         createColorNote({ time: 1, posX: 1, posY: 1, color: 0, direction: 0 }),
         createColorNote({ time: 1.5, posX: 0, posY: 1, color: 0, direction: 0 }),
      );
   });
   const results = runCheck('visionBlock', input);
   getAndCompareTimeResult(0, results, expectOutput.length ? expectOutput : [1.5]);
});
