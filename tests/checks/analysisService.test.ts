import { expect, it } from 'vitest';
import {
   analyzeChecks,
   type IAnalysisCheck,
   type IAnalysisRegistry,
} from '../../src/checks/analysisService';
import type { CheckContext, ICheckResult } from '../../src/types/checks/contracts';
import { checkDefinitions } from '../../src/checks/definitions';
import { workerCheckRegistry } from '../../src/checks/workerRegistry';

it('registers every check definition once with the matching worker target', () => {
   expect(workerCheckRegistry.checks.map((check) => check.id).toSorted()).toEqual(
      checkDefinitions.map((definition) => definition.id).toSorted(),
   );
   expect(workerCheckRegistry.byId.size).toBe(checkDefinitions.length);
   for (const definition of checkDefinitions) {
      const check = workerCheckRegistry.byId.get(definition.id)!;
      expect(check.executor.id).toBe(definition.id);
      expect(check.target).toBe(definition.category === 'general' ? 'general' : 'difficulty');
   }
});

function expectFrozenGraph(value: unknown, seen = new Set<object>()): void {
   if (typeof value !== 'object' || value === null || seen.has(value)) return;
   seen.add(value);
   expect(Object.isFrozen(value)).toBe(true);
   if (Array.isArray(value)) {
      value.forEach((entry) => expectFrozenGraph(entry, seen));
      return;
   }
   Reflect.ownKeys(value).forEach((key) => expectFrozenGraph(Reflect.get(value, key), seen));
}

function context(
   target: CheckContext['target'],
   runId: string,
   beatmap?: object,
   allDifficulties: readonly object[] = [],
   scope: CheckContext['run']['scope'] = 'initial',
): CheckContext {
   return {
      target,
      beatmap: target === 'difficulty' ? (beatmap as never) : null,
      allDifficulties: allDifficulties as never,
      info: (target === 'difficulty'
         ? { characteristic: `Characteristic ${runId}`, difficulty: `Difficulty ${runId}` }
         : {}) as never,
      audioDuration: null,
      mapDuration: null,
      load: {} as never,
      facts: {} as never,
      run: { loadId: 'load', runId, scope },
   } as CheckContext;
}

function registry(...checks: IAnalysisCheck[]): IAnalysisRegistry {
   return { checks, byId: new Map(checks.map((check) => [check.id, check])) };
}

function resultWithAllFields(
   message: ICheckResult['message'] = [
      {
         type: 'text',
         text: 'message',
         extra: { nested: { value: 'source value' } },
      } as ICheckResult['message'][number],
   ],
): ICheckResult {
   return {
      id: 'check.result',
      checkId: 'check',
      code: 'result',
      severity: 'warning',
      message,
      numbers: [1, 2, 3],
      locations: [
         {
            source: 'notes',
            index: 4,
            beat: 8,
            adjustedBeat: 99,
            seconds: 1.25,
            bookmark: true,
         },
      ],
      groupLocations: [
         {
            group: { source: 'chains', index: 5, beat: 10, adjustedBeat: 100 },
            groupId: 6,
            boxIndex: 7,
            item: { source: 'chainLinks', index: 8, beat: 11, seconds: 2.5 },
         },
      ],
   };
}

it('returns an immutable isolated snapshot without changing optional-field semantics', async () => {
   const symbol = Symbol('shared');
   const prototype = { kind: 'nested-prototype' };
   const shared = Object.create(prototype) as Record<PropertyKey, unknown>;
   shared.value = 'shared';
   const hiddenNested = { value: 'hidden' };
   Object.defineProperty(shared, 'hiddenNested', {
      value: hiddenNested,
      enumerable: false,
   });
   const cycle: Record<PropertyKey, unknown> = { shared };
   cycle.self = cycle;
   const values = new Array<unknown>(4);
   values[0] = shared;
   values[2] = cycle;
   Object.defineProperty(values, 'label', { value: 'array', enumerable: true });
   let getterInvocations = 0;
   const firstPart = {
      type: 'text' as const,
      text: 'message',
      extra: shared,
      graph: cycle,
      values,
   } as ICheckResult['message'][number] & Record<PropertyKey, unknown>;
   Object.defineProperty(firstPart, symbol, {
      value: shared,
      enumerable: true,
   });
   Object.defineProperty(firstPart, 'hidden', {
      value: { value: 'excluded' },
      enumerable: false,
   });
   Object.defineProperty(firstPart, 'computed', {
      enumerable: true,
      get: () => {
         getterInvocations++;
         return shared;
      },
   });
   const secondPart = {
      type: 'emphasis' as const,
      text: 'alias',
      extra: shared,
      graph: cycle,
      values,
   } as ICheckResult['message'][number] & Record<PropertyKey, unknown>;
   Object.defineProperty(secondPart, symbol, { value: shared, enumerable: true });
   const sourceResult = resultWithAllFields([firstPart, secondPart]);
   const sourceNestedExtra = shared;
   const sourceNumbers = sourceResult.numbers!;
   const sourceLocations = sourceResult.locations!;
   const sourceGroupLocations = sourceResult.groupLocations!;
   const minimalResult: ICheckResult = {
      id: 'check.minimal',
      checkId: 'check',
      code: 'minimal',
      message: [{ type: 'text', text: 'minimal' }],
   };
   const difficultyData = {};
   const difficulty = {
      data: difficultyData,
      info: { characteristic: 'Standard', difficulty: 'Expert' },
   };
   const general = context('general', 'run', undefined, [difficulty]);
   const difficultyContext = context('difficulty', 'run', difficulty, [difficulty]);
   const checks: IAnalysisCheck[] = [
      {
         id: 'check',
         target: 'general',
         executor: { id: 'check', run: () => [sourceResult, minimalResult] },
      },
      {
         id: 'difficulty-check',
         target: 'difficulty',
         executor: { id: 'difficulty-check', run: () => [minimalResult] },
      },
      {
         id: 'failure',
         target: 'general',
         executor: {
            id: 'failure',
            run: () => {
               throw new Error('executor failed');
            },
         },
      },
   ];

   const snapshot = await analyzeChecks(
      {
         contexts: [general, difficultyContext],
         parameters: {
            check: { enabled: true },
            'difficulty-check': { enabled: true },
            failure: { enabled: true },
         },
         scope: 'initial',
         signal: new AbortController().signal,
      },
      registry(...checks),
   );
   expect(getterInvocations).toBe(1);
   expectFrozenGraph(snapshot);
   expect(snapshot.general).toHaveLength(2);
   expect(snapshot.difficulties).toHaveLength(1);
   expect(snapshot.failures).toEqual([
      {
         checkId: 'failure',
         contextIndex: 0,
         target: 'general',
         name: 'Error',
         message: 'executor failed',
      },
   ]);

   const output = snapshot.general[0];
   const outputFirstPart = output.message[0] as typeof firstPart;
   const outputSecondPart = output.message[1] as typeof secondPart;
   const outputValues = outputFirstPart.values as typeof values;
   const outputShared = outputFirstPart.extra as typeof shared;
   const outputCycle = outputFirstPart.graph as typeof cycle;
   expect(output).not.toBe(sourceResult);
   expect(output.message).not.toBe(sourceResult.message);
   expect(output.message[0]).not.toBe(sourceResult.message[0]);
   expect(output.numbers).not.toBe(sourceNumbers);
   expect(output.locations).not.toBe(sourceLocations);
   expect(output.locations![0]).not.toBe(sourceLocations[0]);
   expect(output.groupLocations).not.toBe(sourceGroupLocations);
   expect(output.groupLocations![0]).not.toBe(sourceGroupLocations[0]);
   expect(output.groupLocations![0].group).not.toBe(sourceGroupLocations[0].group);
   expect(output.groupLocations![0].item).not.toBe(sourceGroupLocations[0].item);
   expect(output.message).toHaveLength(2);
   expect(outputFirstPart.extra).toBe(outputSecondPart.extra);
   expect(outputFirstPart.graph).toBe(outputSecondPart.graph);
   expect(outputFirstPart.values).toBe(outputSecondPart.values);
   expect(outputFirstPart[symbol]).toBe(outputShared);
   expect(outputSecondPart[symbol]).toBe(outputShared);
   expect(outputFirstPart.computed).toBe(outputShared);
   expect(outputFirstPart).not.toHaveProperty('hidden');
   expect(Object.prototype.hasOwnProperty.call(outputFirstPart, 'hidden')).toBe(false);
   expect(Object.getOwnPropertyDescriptor(outputFirstPart, 'computed')).toMatchObject({
      enumerable: true,
      writable: false,
      configurable: false,
   });
   expect(Object.getOwnPropertyDescriptor(outputFirstPart, symbol)).toMatchObject({
      enumerable: true,
      writable: false,
      configurable: false,
   });
   expect(Object.getPrototypeOf(outputShared)).toBe(prototype);
   expect(outputShared).not.toBe(shared);
   expect(outputCycle).not.toBe(cycle);
   expect(outputCycle.self).toBe(outputCycle);
   expect(outputCycle.shared).toBe(outputShared);
   expect(outputValues).not.toBe(values);
   expect(outputValues).toHaveLength(4);
   expect(Object.prototype.hasOwnProperty.call(outputValues, 0)).toBe(true);
   expect(Object.prototype.hasOwnProperty.call(outputValues, 1)).toBe(false);
   expect(Object.prototype.hasOwnProperty.call(outputValues, 2)).toBe(true);
   expect(Object.prototype.hasOwnProperty.call(outputValues, 3)).toBe(false);
   expect(outputValues[0]).toBe(outputShared);
   expect(outputValues[2]).toBe(outputCycle);
   expect((outputValues as unknown as Record<string, unknown>).label).toBe('array');
   const outputHiddenNested = Object.getOwnPropertyDescriptor(outputShared, 'hiddenNested')!.value;
   expect(outputHiddenNested).not.toBe(hiddenNested);
   expect(Object.getOwnPropertyDescriptor(outputShared, 'hiddenNested')).toMatchObject({
      enumerable: false,
   });
   expect(output).toMatchObject({
      severity: 'warning',
      numbers: [1, 2, 3],
      locations: [{ source: 'notes', index: 4, beat: 8, seconds: 1.25, bookmark: true }],
      groupLocations: [
         {
            group: { source: 'chains', index: 5, beat: 10 },
            groupId: 6,
            boxIndex: 7,
            item: { source: 'chainLinks', index: 8, beat: 11, seconds: 2.5 },
         },
      ],
   });
   expect(output.locations![0]).not.toHaveProperty('adjustedBeat');
   expect(output.groupLocations![0].group).not.toHaveProperty('adjustedBeat');
   expect(output.message[0]).toMatchObject({
      type: 'text',
      text: 'message',
      extra: { value: 'shared' },
   });
   expect(
      (output.message[0] as (typeof output.message)[number] & { extra: object }).extra,
   ).not.toBe(sourceNestedExtra);

   expect(snapshot.general[1]).not.toHaveProperty('severity');
   expect(snapshot.general[1]).not.toHaveProperty('numbers');
   expect(snapshot.general[1]).not.toHaveProperty('locations');
   expect(snapshot.general[1]).not.toHaveProperty('groupLocations');
   expect(Object.isFrozen(shared)).toBe(false);
   expect(Object.isFrozen(hiddenNested)).toBe(false);
   expect(Object.isFrozen(cycle)).toBe(false);
   expect(Object.isFrozen(values)).toBe(false);
   expect(Object.isFrozen(sourceNestedExtra)).toBe(false);
});

it('isolates frozen results when a difficulty outcome is reused from the cache', async () => {
   const sourceResult = resultWithAllFields();
   const firstData = {};
   const first = {
      data: firstData,
      info: { characteristic: 'Standard', difficulty: 'Hard' },
   };
   const second = {
      data: firstData,
      info: { characteristic: 'Standard', difficulty: 'Expert' },
   };
   const firstContext = context('difficulty', 'run', first, [first, second], 'all');
   const secondContext = context('difficulty', 'run', second, [first, second], 'all');
   let executions = 0;
   const check: IAnalysisCheck = {
      id: 'cached',
      target: 'difficulty',
      reuseByPreparedData: true,
      executor: {
         id: 'cached',
         run: () => {
            executions++;
            return [sourceResult];
         },
      },
   };

   const snapshot = await analyzeChecks(
      {
         contexts: [firstContext, secondContext],
         parameters: { cached: { enabled: true } },
         scope: 'all',
         signal: new AbortController().signal,
      },
      registry(check),
   );

   expect(executions).toBe(1);
   expect(snapshot.difficulties).toHaveLength(2);
   const firstResult = snapshot.difficulties[0].results[0];
   const secondResult = snapshot.difficulties[1].results[0];
   expect(firstResult).not.toBe(secondResult);
   expect(firstResult.message).not.toBe(secondResult.message);
   expect(firstResult.numbers).not.toBe(secondResult.numbers);
   expect(firstResult.locations).not.toBe(secondResult.locations);
   expect(firstResult.groupLocations).not.toBe(secondResult.groupLocations);
   expect(
      (firstResult.message[0] as (typeof firstResult.message)[number] & { extra: object }).extra,
   ).not.toBe(
      (secondResult.message[0] as (typeof secondResult.message)[number] & { extra: object }).extra,
   );
   expectFrozenGraph(snapshot.difficulties);
});

it('evaluates entry-specific metadata separately when prepared data is shared', async () => {
   const data = {};
   const first = {
      data,
      info: { characteristic: 'Standard', difficulty: 'Expert', customData: { _requirements: [] } },
   };
   const second = {
      data,
      info: {
         characteristic: 'Standard',
         difficulty: 'Expert',
         customData: { _requirements: ['Chroma'] },
      },
   };
   const entries = [first, second];
   const snapshot = await analyzeChecks(
      {
         contexts: entries.map((entry) => context('difficulty', 'run', entry, entries, 'all')),
         parameters: { requirements: { enabled: true } },
         scope: 'all',
         signal: new AbortController().signal,
      },
      registry({
         id: 'requirements',
         target: 'difficulty',
         executor: {
            id: 'requirements',
            run(current) {
               return current.target === 'difficulty' &&
                  current.beatmap.info.customData._requirements?.length
                  ? [resultWithAllFields()]
                  : [];
            },
         },
      }),
   );

   expect(snapshot.difficulties.map(({ results }) => results.length)).toEqual([0, 1]);
});
