import { it } from 'vitest';
import { getAndCompareStringValue } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('hotStart', () => {
   const [checkArgs, expectOutput] = getInput('hotStart');
   const results = runCheck('hotStart', checkArgs);
   getAndCompareStringValue(0, results, '1s');
});
