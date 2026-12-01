import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hitboxInline', () => {
   const [checkArgs, expectOutput] = getInput('hitboxInline');
   const results = runCheck('hitboxInline', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
