import { createChain, createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('improperChain', () => {
   const [checkArgs, expectOutput] = getInput('improperChain');
   const results = runCheck('improperChain', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Improper', results, expectOutput[0]);
   getAndCompareTimeResult('Unrankable', results, expectOutput[1]);
});

it('handles one-slice chains while retaining opening and multi-link restrictions', () => {
   const [template] = getInput('improperChain');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = Array.from({ length: 19 }, (_, time) =>
         createColorNote({ time, posX: 1, posY: 1, direction: NoteDirection.DOWN, color: 0 }),
      );
      beatmap.difficulty.chains = [15, 17, 18].map((time) =>
         createChain({
            time,
            tailTime: time + 0.5,
            posX: 1,
            posY: 1,
            tailPosX: 1,
            tailPosY: 0,
            direction: NoteDirection.DOWN,
            color: 0,
            sliceCount: time === 18 ? 2 : 1,
            squish: 1,
         }),
      );
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.bombNotes = [];
   });

   const results = runCheck('improperChain', input, { Unrankable: true });
   expect(results.map((result) => result.code)).toEqual(['unrankable-chain']);
   getAndCompareTimeResult('Unrankable', results, [15, 18]);
});
