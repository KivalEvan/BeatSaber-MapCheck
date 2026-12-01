import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hammerHit', () => {
   const [checkArgs, expectOutput] = getInput('hammerHit');
   const results = runCheck('hammerHit', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
