import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('Rankable Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Unrankable', results, expectOutput[0]);
});

it('Negative Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Negative: true });
   getAndCompareTimeResult('Negative', results, expectOutput[1]);
});

it('Excess Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Excess: true });
   getAndCompareTimeResult('Excess', results, expectOutput[2]);
});
