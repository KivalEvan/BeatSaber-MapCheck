import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('parallelNotes', () => {
   const [checkArgs, expectOutput] = getInput('parallelNotes');
   const results = runCheck('parallelNotes', checkArgs);
   getAndCompareTimeResult(0, results, expectOutput);
});
