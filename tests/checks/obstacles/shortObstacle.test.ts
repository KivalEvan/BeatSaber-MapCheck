import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('shortObstacle', () => {
   const [checkArgs, expectOutput] = getInput('shortObstacle');
   const results = runCheck('shortObstacle', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
