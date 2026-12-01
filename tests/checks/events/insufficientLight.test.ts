import { expect, it } from 'vitest';
import { createBasicEvent, createLightColorEventBoxGroup } from 'bsmap';
import { getAndCompareStringValue } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('Insufficient Light v3', () => {
   const [checkArgs] = getInput('insufficientLight1');
   const results = runCheck('insufficientLight', checkArgs);
   getAndCompareStringValue(0, results, 'v3 environment light should be manually checked');
});

it('BeatLeader measures basic light events against the audio length in beats', () => {
   const [template] = getInput('insufficientLight2');
   const beats = template.beatmap.timeProcessor.toBeatTime(template.audioDuration!);
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = Array.from({ length: Math.ceil(beats) - 1 }, (_, time) =>
         createBasicEvent({ time, type: 0, value: time % 2 ? 0 : 1, floatValue: 1 }),
      );
      beatmap.lightshow.basicEvents.push(
         createBasicEvent({ time: 1, type: 12, value: 1 }),
         createBasicEvent({ time: beats + 1, type: 0, value: 1 }),
      );
   });
   expect(runCheck('insufficientLight', input, { rule: 'beatleader' })).toMatchObject([
      { code: 'low-density', severity: 'rank' },
   ]);
   const sufficient = mutateInputBeatmap(input, (beatmap) => {
      beatmap.lightshow.basicEvents.push(
         createBasicEvent({ time: beats - 0.5, type: 0, value: 0 }),
      );
   });
   expect(runCheck('insufficientLight', sufficient, { rule: 'beatleader' })).toEqual([]);
});

it('BeatLeader leaves GLS event distribution for manual review', () => {
   const [template] = getInput('insufficientLight1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups = [createLightColorEventBoxGroup()];
   });
   const results = runCheck('insufficientLight', input, { rule: 'beatleader' });
   expect(results).toMatchObject([{ code: 'density-manual' }]);
   expect(results[0].severity).toBe('warning');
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
