import { createColorNote } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('outsidePlayable', () => {
   const [checkArgs, _] = getInput('outsidePlayable');
   const results = runCheck('outsidePlayable', checkArgs);
   getAndCompareTimeResult('before', results, [-1]);
   getAndCompareTimeResult('after', results, [65]);
});

it('finds objects outside the playable time when source order is retained', () => {
   const [template] = getInput('outsidePlayable');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [1, -1, 65, 2].map((time) =>
         createColorNote({ time, color: 0 }),
      );
   });
   expect(input.beatmap.data.difficulty.colorNotes.map((note) => note.time)).toEqual([
      1, -1, 65, 2,
   ]);

   const results = runCheck('outsidePlayable', input).filter((result) =>
      result.code.startsWith('colorNote-'),
   );
   expect(results).toMatchObject([
      {
         code: 'colorNote-before-start',
         locations: [{ source: 'colorNote', index: 1, beat: -1 }],
      },
      {
         code: 'colorNote-after-end',
         locations: [{ source: 'colorNote', index: 2, beat: 65, seconds: 32.5 }],
      },
   ]);
});
