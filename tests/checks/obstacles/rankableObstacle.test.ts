import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('rankableObstacle', () => {
   const [checkArgs, expectOutput] = getInput('rankableObstacle');
   const results = runCheck('rankableObstacle', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
