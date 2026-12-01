import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('speedPause', () => {
   const [checkArgs, expectOutput] = getInput('speedPause');
   const results = runCheck('speedPause', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
