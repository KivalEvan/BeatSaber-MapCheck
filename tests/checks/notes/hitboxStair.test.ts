import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hitboxStair', () => {
   const [checkArgs, expectOutput] = getInput('hitboxStair');
   const results = runCheck('hitboxStair', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
