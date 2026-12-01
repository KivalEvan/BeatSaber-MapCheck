import { expect, it } from 'vitest';
import { getInput, runCheck } from '../../loader';

it('does not report parity errors for an empty beatmap', () => {
   const [checkArgs] = getInput('parity');
   const results = runCheck('parity', checkArgs);
   expect(results).toEqual([]);
});
