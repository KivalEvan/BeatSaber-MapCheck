import { expect, it } from 'vitest';
import { getAndCompareStringValue } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('Insufficient Light v3', () => {
   const [checkArgs] = getInput('insufficientLight1');
   const results = runCheck('insufficientLight', checkArgs);
   getAndCompareStringValue(0, results, 'v3 environment light should be manually checked');
});

it('Insufficient Light pre-v3', () => {
   const [checkArgs] = getInput('insufficientLight2');
   const results = runCheck('insufficientLight', checkArgs);
   expect(results).toMatchObject([
      {
         code: 'insufficient-light',
         severity: 'rank',
         message: [{ type: 'text', text: 'Insufficient light event' }],
      },
   ]);
});
