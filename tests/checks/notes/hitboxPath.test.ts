import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hitboxPath', () => {
   const [checkArgs, expectOutput] = getInput('hitboxPath');
   const results = runCheck('hitboxPath', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
