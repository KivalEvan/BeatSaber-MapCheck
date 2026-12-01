import { it } from 'vitest';
import { createLightColorEventBoxGroup } from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('invalidEventBox', () => {
   const [checkArgs, expectOutput] = getInput('invalidEventBox');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups.push(
         createLightColorEventBoxGroup({ time: 4, id: 999, boxes: [{}] }),
      );
   });
   const results = runCheck('invalidEventBox', input);
   getAndCompareTimeResult(0, results, expectOutput.length ? expectOutput : [4]);
});
