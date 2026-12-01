import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('inlineAngle', () => {
   const [checkArgs, expectOutput] = getInput('inlineAngle');
   const results = runCheck('inlineAngle', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
