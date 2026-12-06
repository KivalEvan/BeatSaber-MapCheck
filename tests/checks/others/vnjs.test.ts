import { createColorNote, createNJSEvent, EaseType } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { VNJS_RULE_PARAMETERS, VnjsRules } from '../../../src/checks/others/checks.definition.ts';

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

it('reports a ScoreSaber NJS change while allowing repeated and extended values', () => {
   const [template] = getInput('vnjs');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.njsEvents = [
         createNJSEvent({ time: 4, value: 2 }),
         createNJSEvent({ time: 0, value: 0 }),
         createNJSEvent({ time: 6, previous: 1, value: -100 }),
         createNJSEvent({ time: 8, value: 2 }),
      ];
   });
   expect(
      runCheck('vnjs', input, VNJS_RULE_PARAMETERS[VnjsRules.ScoreSaber]).filter(
         (result) => result.code === 'nonconstant',
      ),
   ).toMatchObject([{ severity: 'rank', locations: [{ source: 'njsEvent', index: 0, beat: 4 }] }]);
});

it('does not call a fixed NJS set at beat zero variable', () => {
   const [template] = getInput('vnjs');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.njsEvents = [
         createNJSEvent({ time: 0, value: 2 }),
         createNJSEvent({ time: 4, previous: 1 }),
         createNJSEvent({ time: 8, value: 2 }),
      ];
   });
   expect(
      runCheck('vnjs', input, VNJS_RULE_PARAMETERS[VnjsRules.ScoreSaber]).some(
         (result) => result.code === 'nonconstant',
      ),
   ).toBe(false);
});

it('uses the settled target after same-beat writes and repeats', () => {
   const [template] = getInput('vnjs');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.njsEvents = [
         createNJSEvent({ time: 0, value: 2 }),
         createNJSEvent({ time: 4, value: 10 }),
         createNJSEvent({ time: 4, value: 2 }),
         createNJSEvent({ time: 4, previous: 1, value: -100 }),
         createNJSEvent({ time: 4.5, value: 5 }),
      ];
   });
   const results = runCheck('vnjs', input, VNJS_RULE_PARAMETERS[VnjsRules.ScoreSaber]);
   for (const code of ['quick-change', 'nonconstant']) {
      expect(results.find((result) => result.code === code)).toMatchObject({
         locations: [{ source: 'njsEvent', index: 4, beat: 4.5 }],
      });
   }
});

it('checks BeatLeader endpoint floor and supported easings without reading an extended value', () => {
   const [template] = getInput('vnjs');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.njsEvents = [
         createNJSEvent({ time: 0, value: 1 - template.beatmap.njs.value }),
         createNJSEvent({ time: 2, previous: 1, value: -100 }),
         createNJSEvent({ time: 4, value: 0.99 - template.beatmap.njs.value }),
         createNJSEvent({ time: 6, easing: EaseType.IN_SINE }),
         createNJSEvent({ time: 8, easing: EaseType.INOUT_SINE }),
      ];
   });
   const results = runCheck('vnjs', input, VNJS_RULE_PARAMETERS[VnjsRules.BeatLeader]);
   expect(results.find((result) => result.code === 'below-floor')).toMatchObject({
      severity: 'rank',
      locations: [{ index: 2, beat: 4 }],
   });
   expect(results.find((result) => result.code === 'unsupported-easing')).toMatchObject({
      severity: 'rank',
      locations: [{ index: 3, beat: 6 }],
   });
   expect(results.some((result) => result.code === 'gameplay-review')).toBe(false);
});

it('finds a base NJS excluded throughout gameplay but leaves overshooting easing for review', () => {
   const [template] = getInput('vnjs');
   const makeInput = (easing: EaseType) =>
      mutateInputBeatmap(template, (beatmap) => {
         beatmap.difficulty.colorNotes = [4, 8].map((time) => createColorNote({ time }));
         beatmap.difficulty.bombNotes = [];
         beatmap.difficulty.chains = [];
         beatmap.difficulty.obstacles = [];
         beatmap.difficulty.njsEvents = [
            createNJSEvent({ time: 0, value: 2 }),
            createNJSEvent({ time: 8, value: 4, easing }),
         ];
      });
   expect(
      runCheck('vnjs', makeInput(EaseType.LINEAR), VNJS_RULE_PARAMETERS[VnjsRules.BeatLeader]).find(
         (result) => result.code === 'base-outside-range',
      ),
   ).toMatchObject({ severity: 'rank' });
   expect(
      runCheck(
         'vnjs',
         makeInput(EaseType.IN_BACK),
         VNJS_RULE_PARAMETERS[VnjsRules.BeatLeader],
      ).some((result) => result.code === 'base-outside-range'),
   ).toBe(false);
});
