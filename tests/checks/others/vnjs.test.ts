import { it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck } from '../../loader';

it('Very slow vNJS', () => {
   const [checkArgs, expectOutput] = getInput('vnjs');
   const results = runCheck('vnjs', checkArgs);
   getAndCompareTimeResult('slow', results, expectOutput[0]);
});

it('Very high vNJS', () => {
   const [checkArgs, expectOutput] = getInput('vnjs');
   const results = runCheck('vnjs', checkArgs);
   getAndCompareTimeResult('high', results, expectOutput[1]);
});

it('Quick vNJS change', () => {
   const [checkArgs, expectOutput] = getInput('vnjs');
   const results = runCheck('vnjs', checkArgs);
   getAndCompareTimeResult('Quick', results, expectOutput[2]);
});
