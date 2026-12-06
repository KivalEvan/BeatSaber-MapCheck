import { it, expect } from 'vitest';
import { getAndCompareStringValue } from '../../utils';
import { getInput, runCheck, mutateInputBeatmap } from '../../loader';
import {
   createBombNote,
   createChain,
   createColorNote,
   createBasicEvent,
   createBeatmap,
   createColorBoostEvent,
   createFxEventBoxGroup,
   createLightColorEventBoxGroup,
   createLightRotationEventBoxGroup,
   createLightTranslationEventBoxGroup,
   getLastInteractiveTime,
} from 'bsmap';
import { outroDefinition } from '../../../src/checks/others/checks.definition.ts';
import { outroExecutor } from '../../../src/checks/others/songCoverageChecks.ts';

it('hotStart', () => {
   const [checkArgs, expectOutput] = getInput('hotStart');
   const results = runCheck('hotStart', checkArgs);
   getAndCompareStringValue(0, results, '1s');
});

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

it('Outro Quick', () => {
   const [checkArgs, _] = getInput('outro1');
   const results = runCheck('outro', checkArgs);
   getAndCompareStringValue('Quick', results, '1s');
});

it('Outro Empty', () => {
   const [checkArgs, _] = getInput('outro2');
   const results = runCheck('outro', checkArgs);
   getAndCompareStringValue('Empty', results, '29s');
});

it('supports the inclusive BeatLeader minimum without imposing a maximum empty outro', () => {
   const [template] = getInput('outro1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [createColorNote({ time: 60 })];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.chains = [];
      beatmap.difficulty.obstacles = [];
   });
   expect(runCheck('outro', input).some((result) => result.code === 'quick')).toBe(true);
   expect(runCheck('outro', input, { minimumInclusive: true, checkMaximum: false })).toEqual([]);
   expect(
      runCheck(
         'outro',
         { ...input, audioDuration: 60 },
         {
            minimumInclusive: true,
            checkMaximum: false,
         },
      ),
   ).toEqual([]);
});

it('measures the interactive outro from the last chain link', () => {
   const [template] = getInput('outro1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [createColorNote({ time: 56 })];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.chains = [createChain({ time: 56, tailTime: 61, sliceCount: 3 })];
      beatmap.difficulty.obstacles = [];
   });
   const results = runCheck('outro', input, { minimumInclusive: true, checkMaximum: false });
   getAndCompareStringValue('Quick', results, '1.5s');
});

it('uses the latest basic light event when source order is retained', () => {
   const [template] = getInput('outro2');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow = createBeatmap().lightshow;
      beatmap.lightshow.basicEvents = [
         createBasicEvent({ time: 60 }),
         createBasicEvent({ time: 1 }),
      ];
   });
   expect(input.beatmap.data.lightshow.basicEvents.map((event) => event.time)).toEqual([60, 1]);
   expect(runCheck('outro', input)).toEqual([]);
});

it('counts a late Color Boost event when checking for an empty outro', () => {
   const [template] = getInput('outro2');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow = createBeatmap().lightshow;
      beatmap.lightshow.colorBoostEvents = [createColorBoostEvent({ time: 60 })];
   });
   expect(runCheck('outro', input)).toEqual([]);
});

it.each([
   'lightColorEventBoxGroups',
   'lightRotationEventBoxGroups',
   'lightTranslationEventBoxGroups',
   'fxEventBoxGroups',
] as const)('includes the latest nested event in %s in the empty outro', (source) => {
   const [template] = getInput('outro2');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow = createBeatmap().lightshow;
      const groups = {
         lightColorEventBoxGroups: createLightColorEventBoxGroup,
         lightRotationEventBoxGroups: createLightRotationEventBoxGroup,
         lightTranslationEventBoxGroups: createLightTranslationEventBoxGroup,
         fxEventBoxGroups: createFxEventBoxGroup,
      };
      const group = groups[source]({
         time: 2,
         boxes: [{ events: [{ time: 58 }, { time: 0 }] }],
      });
      Object.assign(beatmap.lightshow, { [source]: [group] });
   });
   expect(runCheck('outro', input)).toEqual([]);
});

it('requests audio instead of treating the last interactive time as the song end', async () => {
   const [input] = getInput('outro1');
   const mapDuration = input.beatmap.timeProcessor.toRealTime(
      getLastInteractiveTime(input.beatmap.data),
   );
   const results = await outroExecutor.run(
      {
         target: 'difficulty',
         beatmap: input.beatmap,
         allDifficulties: [input.beatmap],
         info: input.info,
         audioDuration: null,
         mapDuration,
         load: {
            nestedZip: false,
            audio: { requested: false, loaded: false, source: null },
            cover: { requested: false, loaded: false, source: null },
         },
         facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
         run: { loadId: 'test', runId: 'test', scope: 'selected' },
      },
      outroDefinition.defaults,
      new AbortController().signal,
   );
   expect(results).toMatchObject([{ code: 'audio-duration-unavailable', severity: 'warning' }]);
});
