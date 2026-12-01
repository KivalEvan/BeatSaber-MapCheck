import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('improperArc', () => {
   const [checkArgs, expectOutput] = getInput('improperArc');
   const results = runCheck('improperArc', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Improper', results, expectOutput[0]);
   getAndCompareTimeResult('Disconnect', results, expectOutput[1]);
   getAndCompareTimeResult('Intersect', results, expectOutput[2]);
   getAndCompareTimeResult('Unrankable', results, expectOutput[3]);
});
