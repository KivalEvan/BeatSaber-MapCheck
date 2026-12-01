import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('stackedNote', () => {
   const [checkArgs, expectOutput] = getInput('stackedNote');
   const results = runCheck('stackedNote', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
