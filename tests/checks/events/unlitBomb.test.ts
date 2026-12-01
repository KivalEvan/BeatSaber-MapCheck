import { expect, it } from 'vitest';
import { createBasicEvent, createBombNote } from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('unlitBomb', () => {
   const [checkArgs, expectOutput] = getInput('unlitBomb');
   const results = runCheck('unlitBomb', {
      ...checkArgs,
      beatmap: {
         ...checkArgs.beatmap,
         environment: 'PyroEnvironment',
         originalEnvironment: 'PyroEnvironment',
      },
   });
   getAndCompareTimeResult(0, results, expectOutput);
});

it('checks bombs in legacy environments, including maps with no light events', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 })];
      beatmap.lightshow.basicEvents = [];
      beatmap.lightshow.lightColorEventBoxGroups = [];
   });
   expect(
      runCheck('unlitBomb', {
         ...input,
         beatmap: { ...input.beatmap, environment: 'DefaultEnvironment' },
      }),
   ).toMatchObject([{ code: 'unlit-bomb', locations: [{ source: 'bombNote', beat: 4 }] }]);
});

it('BeatLeader requires continuous 50% basic lighting during the reaction interval', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 }), createBombNote({ time: 8 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 0, type: 0, value: 1, floatValue: 0.5 }),
         createBasicEvent({ time: 7.7, type: 0, value: 0 }),
         createBasicEvent({ time: 7.8, type: 0, value: 1, floatValue: 1 }),
      ];
   });
   const results = runCheck(
      'unlitBomb',
      {
         ...input,
         beatmap: { ...input.beatmap, environment: 'DefaultEnvironment' },
      },
      { rule: 'beatleader' },
   );
   expect(results).toMatchObject([
      { code: 'unlit-bomb', severity: 'rank', locations: [{ source: 'bombNote', beat: 8 }] },
   ]);
   expect(results[0].locations).toHaveLength(1);
});

it('keeps source locations when bombs and basic events are unsorted', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 8 }), createBombNote({ time: 4 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 6, type: 0, value: 0 }),
         createBasicEvent({ time: 0, type: 0, value: 1, floatValue: 1 }),
      ];
   });
   const results = runCheck('unlitBomb', input);
   expect(results[0].locations).toEqual([{ source: 'bombNote', index: 0, beat: 8 }]);
});

it('BeatLeader does not treat an unknown fade curve as established bomb lighting', () => {
   const [template] = getInput('unlitBomb');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.bombNotes = [createBombNote({ time: 4 })];
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 0, type: 0, value: 3, floatValue: 1 }),
      ];
   });
   const results = runCheck('unlitBomb', input, { rule: 'beatleader' });
   expect(results).toMatchObject([{ code: 'manual-lighting' }]);
   expect(results[0].severity).toBe('warning');
});
