import { createBombNote, createChain, createColorNote } from 'bsmap';
import { expect, it } from 'vitest';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('measures note span independently of audio padding and bomb placement', () => {
   const [template] = getInput('outro1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [92, 2].map((time) => createColorNote({ time }));
      beatmap.difficulty.chains = [];
      beatmap.difficulty.bombNotes = [createBombNote({ time: 120 })];
   });
   expect(runCheck('mappedDuration', { ...input, audioDuration: 120 })).toEqual([]);
   const shorter = mutateInputBeatmap(input, (beatmap) => {
      beatmap.difficulty.colorNotes[0].time = 91.998;
   });
   expect(runCheck('mappedDuration', { ...shorter, audioDuration: 120 })).toMatchObject([
      { code: 'too-short', severity: 'rank' },
   ]);
});

it('counts the final chain link toward mapped duration', () => {
   const [template] = getInput('outro1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [2, 80].map((time) => createColorNote({ time }));
      beatmap.difficulty.chains = [createChain({ time: 80, tailTime: 92, sliceCount: 4 })];
   });
   expect(runCheck('mappedDuration', input)).toEqual([]);
});
