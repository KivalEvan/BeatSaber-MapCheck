import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('slowSlider', () => {
   const [checkArgs, expectOutput] = getInput('slowSlider');
   const results = runCheck('slowSlider', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
