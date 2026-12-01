import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('improperChain', () => {
   const [checkArgs, expectOutput] = getInput('improperChain');
   const results = runCheck('improperChain', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Improper', results, expectOutput[0]);
   getAndCompareTimeResult('Unrankable', results, expectOutput[1]);
});
