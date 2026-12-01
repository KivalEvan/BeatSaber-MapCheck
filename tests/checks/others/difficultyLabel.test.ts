import { expect, it } from 'vitest';
import { getInput, runCheck } from '../../loader';

it('checks the character limit and leaves manual-only label rules out of results', () => {
   const [template] = getInput('outro1');
   const input = {
      ...template,
      beatmap: {
         ...template.beatmap,
         info: {
            ...template.beatmap.info,
            customData: { _difficultyLabel: 'A'.repeat(31) },
         },
      },
   };
   expect(runCheck('difficultyLabel', input)).toMatchObject([
      { code: 'too-long', severity: 'rank' },
   ]);
   const results = runCheck('difficultyLabel', input, { rules: 'beatleader' });
   expect(results).toEqual([]);
});
