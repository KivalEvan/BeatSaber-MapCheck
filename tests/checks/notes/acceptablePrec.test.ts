import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('acceptablePrec', () => {
   const [checkArgs, expectOutput] = getInput('acceptablePrec');
   const results = runCheck('acceptablePrec', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
