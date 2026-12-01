import { it } from 'vitest';
import { getAndCompareStringValue } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('Outro Quick', () => {
   const [checkArgs, _] = getInput('outro1');
   const results = runCheck('outro', checkArgs);
   getAndCompareStringValue('Quick', results, '1s');
});

it('Outro Empty', () => {
   const [checkArgs, _] = getInput('outro2');
   const results = runCheck('outro', checkArgs);
   getAndCompareStringValue('Empty', results, '29s');
});
