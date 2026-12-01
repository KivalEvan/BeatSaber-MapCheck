import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('effectiveBPM', () => {
   const [checkArgs, expectOutput] = getInput('effectiveBPM');
   const results = runCheck('effectiveBPM', checkArgs);
   getAndCompareTimeResult('EBPM warning', results, expectOutput[1]);
   getAndCompareTimeResult('swing', results, expectOutput[0]);
});
