import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('doubleDirectional', () => {
   const [checkArgs, expectOutput] = getInput('doubleDirectional');
   const results = runCheck('doubleDirectional', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
