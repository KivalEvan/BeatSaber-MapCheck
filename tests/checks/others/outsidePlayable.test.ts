import { createArc, createChain, createColorNote, createObstacle } from 'bsmap';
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
   expect(
      runCheck('outsidePlayable', { ...input, audioDuration: null }).filter((result) =>
         result.code.startsWith('colorNote-'),
      ),
   ).toEqual([results[0]]);
});

it('finds walls and slider tails ending after the song while allowing the exact boundary', () => {
   const [template] = getInput('outsidePlayable');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.obstacles = [
         createObstacle({ time: 62, duration: 2 }),
         createObstacle({ time: 62, duration: 3 }),
         createObstacle({ time: 65, duration: 1 }),
      ];
      beatmap.difficulty.arcs = [createArc({ time: 62, tailTime: 65 })];
      beatmap.difficulty.chains = [createChain({ time: 62, tailTime: 65, sliceCount: 3 })];
   });
   const results = runCheck('outsidePlayable', input).filter((result) =>
      result.code.includes('end-after-end'),
   );
   expect(results).toMatchObject([
      { code: 'obstacle-end-after-end', locations: [{ source: 'obstacle', index: 1, beat: 62 }] },
      { code: 'arc-end-after-end', locations: [{ source: 'arc', index: 0, beat: 62 }] },
      { code: 'chain-end-after-end', locations: [{ source: 'chain', index: 0, beat: 62 }] },
   ]);
});
