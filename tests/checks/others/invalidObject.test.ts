import { it } from 'vitest';
import { createLightColorEventBoxGroup } from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('invalidObjectNoteBomb', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectNoteBomb');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('note', results, expectOutput[0]);
   getAndCompareTimeResult('bomb', results, expectOutput[1]);
});

it('invalidObjectChainArc', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectChainArc');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('arc', results, expectOutput[0]);
   getAndCompareTimeResult('chain', results, expectOutput[1]);
});

it('invalidObjectObstacle', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectObstacle');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('obstacle', results, expectOutput);
});

it('invalidObjectEvent', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectEvent');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('event', results, expectOutput);
});

it('invalidObjectGls', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectGls');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups.push(
         createLightColorEventBoxGroup({
            time: 4,
            id: 0,
            boxes: [{ brightnessDistributionType: 0 as never }],
         }),
      );
   });
   const results = runCheck('invalidObject', input);
   getAndCompareTimeResult('light color event', results, expectOutput.length ? expectOutput : [4]);
});
