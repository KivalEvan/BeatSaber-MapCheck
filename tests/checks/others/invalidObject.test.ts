import { it, expect } from 'vitest';
import {
   createLightColorEventBoxGroup,
   createInfo,
   createInfoBeatmap,
   EventLightValue,
   EventType,
   loadDifficulty,
   type EnvironmentName,
   type v2,
   type v3,
} from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';
import { schemaCheckOptions } from '../../../src/beatmap/loading/schemaCheck';

it('invalidObjectNoteBomb', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectNoteBomb');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('note', results, expectOutput[0]);
   getAndCompareTimeResult('bomb', results, expectOutput[1]);
});

it('invalidObjectChainArc', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectChainArc');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('arc', results, expectOutput[0]);
   getAndCompareTimeResult('chain', results, expectOutput[1]);
});

it('invalidObjectObstacle', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectObstacle');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('obstacle', results, expectOutput);
});

it('invalidObjectEvent', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectEvent');
   const results = runCheck('invalidObject', checkArgs);
   getAndCompareTimeResult('event', results, expectOutput);
});

it('invalidObjectGls', () => {
   const [checkArgs, expectOutput] = getInput('invalidObjectGls');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups.push(
         createLightColorEventBoxGroup({
            time: 4,
            id: 0,
            boxes: [{ brightnessDistributionType: 0 as never }],
         }),
      );
   });
   const results = runCheck('invalidObject', input);
   getAndCompareTimeResult('light color event', results, expectOutput.length ? expectOutput : [4]);
});

function prepare(
   environment: EnvironmentName,
   version: 2 | 3,
   jsonDifficulty: v2.IDifficulty | v3.IDifficulty,
) {
   const info = createInfo({ audio: { bpm: 120 }, environmentNames: [environment] });
   const infoBeatmap = createInfoBeatmap({ environmentId: 0, njs: 10 });
   const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, version);
   return { info, beatmap, audioDuration: null, mapDuration: null };
}

it.each([2, 3] as const)(
   'recognizes laser speeds and basic light transitions in v%i',
   (version) => {
      const events = [
         ...[EventType.LEFT_LASER_ROTATION, EventType.RIGHT_LASER_ROTATION].flatMap((type) =>
            [7, 8, 12, 16].map((value) => ({ type, value })),
         ),
         ...[EventType.BACK_LASERS, EventType.RIGHT_LASERS].flatMap((type) =>
            [EventLightValue.RED_FADE, EventLightValue.RED_TRANSITION].map((value) => ({
               type,
               value,
            })),
         ),
         { type: 999, value: 1 },
      ];
      const input = prepare(
         'DefaultEnvironment',
         version,
         version === 2
            ? {
                 _version: '2.0.0',
                 _events: events.map(({ type, value }, index) => ({
                    _time: index + 2,
                    _type: type,
                    _value: value,
                 })),
              }
            : {
                 version: '3.0.0',
                 basicBeatmapEvents: events.map(({ type, value }, index) => ({
                    b: index + 2,
                    et: type,
                    i: value,
                 })),
              },
      );
      expect(
         input.beatmap.data.lightshow.basicEvents.map(({ type, value }) => ({ type, value })),
      ).toEqual(events);
      expect(runCheck('invalidObject', input)).toMatchObject([
         {
            code: 'event',
            severity: 'error',
            locations: [
               { source: 'basicEvent', index: events.length - 1, beat: events.length + 1 },
            ],
         },
      ]);
   },
);

it.each([2, 3] as const)('retains environment-specific zero-count tracks in v%i', (version) => {
   for (const [environment, present, absent] of [
      ['DefaultEnvironment', [12, 13], [6, 10, 16]],
      ['SkrillexEnvironment', [6, 7], [10, 16]],
      ['InterscopeEnvironment', [6, 16, 17], [10, 11]],
      ['BillieEnvironment', [6, 10, 11], []],
   ] as const) {
      const json = version === 2 ? { _version: '2.0.0' as const } : { version: '3.0.0' as const };
      const { beatmap } = prepare(environment, version, json);
      expect(beatmap.environment).toBe(environment);
      for (const type of present) expect(beatmap.stats.basicEvents[type]?.total).toBe(0);
      for (const type of absent) expect(beatmap.stats.basicEvents).not.toHaveProperty(String(type));
   }
});

const strict = {
   schemaCheck: schemaCheckOptions({ sorting: false, dataCheck: true, dataError: true }),
};

function lightGroups(axis: number, loop: number, easing: number, direction: number) {
   return {
      version: '3.2.0' as const,
      lightRotationEventBoxGroups: [
         {
            b: 4,
            g: 0,
            e: [
               {
                  a: axis,
                  t: 1,
                  i: easing,
                  f: { l: direction / 2 },
                  l: [{ e: easing, l: loop, o: direction }],
               },
            ],
         },
      ],
      lightTranslationEventBoxGroups: [
         { b: 8, g: 0, e: [{ a: axis, t: 1, i: easing, l: [{ e: easing }] }] },
      ],
   };
}

it.each([0, 1, 2])('accepts axis %i, signed easing and nonnegative rotation loops', (axis) => {
   for (const loop of [0, 1, 2, 5]) {
      for (const easing of [-1, 0, 102]) {
         for (const direction of [0, 1, 2]) {
            const json = lightGroups(axis, loop, easing, direction);
            const { lightshow } = loadDifficulty(json, 3, strict);
            const rotation = lightshow.lightRotationEventBoxGroups[0].boxes[0];
            expect(rotation).toMatchObject({
               axis,
               easing,
               filter: { limit: direction / 2 },
               events: [{ loop, easing, direction }],
            });
            expect(lightshow.lightTranslationEventBoxGroups[0].boxes[0]).toMatchObject({
               axis,
               easing,
               events: [{ easing }],
            });
            const input = prepare('WeaveEnvironment', 3, json as v3.IDifficulty);
            expect(runCheck('invalidObject', input)).toEqual([]);
         }
      }
   }
});

it.each([
   [-1, 2, -1, 0, true],
   [3, 2, -1, 0, true],
   [2, -1, -1, 0, false],
   [2, 2, -2, 0, true],
   [2, 2, 104, 0, true],
   [2, 2, -1, -1, false],
   [2, 2, -1, 3, false],
] as const)(
   'reports only the invalid group for axis %i, loop %i, easing %i and direction %i',
   (axis, loop, easing, direction, translation) => {
      const input = prepare(
         'WeaveEnvironment',
         3,
         lightGroups(axis, loop, easing, direction) as v3.IDifficulty,
      );
      const expected = [
         {
            code: 'light-rotation-event',
            locations: [{ source: 'lightRotationEventBoxGroup', index: 0, beat: 4 }],
         },
      ];
      if (translation) {
         expected.push({
            code: 'light-translation-event',
            locations: [{ source: 'lightTranslationEventBoxGroup', index: 0, beat: 8 }],
         });
      }
      expect(runCheck('invalidObject', input)).toMatchObject(expected);
   },
);

it('retains the historical easing upper bound when load validation is disabled', () => {
   const json = lightGroups(2, 3, 103, 1) as v3.IDifficulty;
   expect(() => loadDifficulty(json, 3, strict)).toThrow(/lightRotationEventBoxGroups/);
   expect(runCheck('invalidObject', prepare('WeaveEnvironment', 3, json))).toEqual([]);
});
