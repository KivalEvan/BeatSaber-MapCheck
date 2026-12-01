import { it } from 'vitest';
import { getAndCompareStringLabel } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('excessiveDouble', () => {
   const [checkArgs, expectOutput] = getInput('excessiveDouble');
   const results = runCheck('excessiveDouble', checkArgs);
   getAndCompareStringLabel(0, results, '80%');
});
