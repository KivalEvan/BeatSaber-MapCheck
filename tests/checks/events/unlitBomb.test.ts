import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('unlitBomb', () => {
   const [checkArgs, expectOutput] = getInput('unlitBomb');
   const results = runCheck('unlitBomb', {
      ...checkArgs,
      beatmap: { ...checkArgs.beatmap, environment: 'PyroEnvironment' },
   });
   getAndCompareTimeResult(0, results, expectOutput);
});
