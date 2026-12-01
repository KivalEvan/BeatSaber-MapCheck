import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('centerObstacle', () => {
   const [checkArgs, expectOutput] = getInput('centerObstacle');
   const results = runCheck('centerObstacle', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
