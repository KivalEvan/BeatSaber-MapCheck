import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hitboxReverseStair', () => {
   const [checkArgs, expectOutput] = getInput('hitboxReverseStair');
   const results = runCheck('hitboxReverseStair', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
