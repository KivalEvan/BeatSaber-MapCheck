import { expect, it } from 'vitest';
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
   expect(results.some((result) => result.code === 'beatleader-review')).toBe(false);
});

it('keeps BeatLeader candidates advisory and returns no result without candidates', () => {
   const [checkArgs] = getInput('visionBlock');
   const empty = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.difficulty.colorNotes = [];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.chains = [];
      beatmap.difficulty.arcs = [];
   });
   expect(runCheck('visionBlock', empty, { specific: 'beatleader' })).toEqual([]);

   const withCandidate = mutateInputBeatmap(empty, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time: 1, posX: 1, posY: 1, color: 0, direction: 0 }),
         createColorNote({ time: 1.5, posX: 0, posY: 1, color: 0, direction: 0 }),
      ];
   });
   const results = runCheck('visionBlock', withCandidate, { specific: 'beatleader' });
   const candidate = results.find((result) => result.code === 'vision-block');
   expect(candidate?.severity).toBe('warning');
   expect(candidate?.message[0].text).toBe('Potential vision block (heuristic)');
   expect(candidate?.locations?.map((location) => location.beat)).toEqual([1.5]);
});
