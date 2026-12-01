import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('handclap', () => {
   const [checkArgs, expectOutput] = getInput('handclap');
   const results = runCheck('handclap', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
