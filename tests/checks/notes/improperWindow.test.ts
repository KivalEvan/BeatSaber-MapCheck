import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('improperWindow', () => {
   const [checkArgs, expectOutput] = getInput('improperWindow');
   const results = runCheck('improperWindow', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
