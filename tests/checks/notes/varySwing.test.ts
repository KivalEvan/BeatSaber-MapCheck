import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('varySwing', () => {
   const [checkArgs, expectOutput] = getInput('varySwing');
   const results = runCheck('varySwing', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
