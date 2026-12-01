import { expect, it } from 'vitest';
import {
   availabilityFor,
   mergeAnalysisSnapshot,
   mergeAvailability,
} from '../../src/app/analysisState';
import type { ILoadedMap } from '../../src/core/load/contracts';
import type { IAnalysisSnapshot } from '../../src/types/checks/contracts';

const map = {
   metadata: {
      beatmaps: ['Easy', 'Hard'].map((difficulty) => ({
         info: { characteristic: 'Standard', difficulty },
      })),
   },
} as unknown as ILoadedMap;
const selected = { characteristic: 'Standard', difficulty: 'Hard' };

it('merges queued difficulty runs without discarding general or other difficulty results', () => {
   const generalFailure = {
      checkId: 'audio',
      target: 'general' as const,
      contextIndex: 0,
      name: 'Error',
      message: 'general failure',
   };
   const easyFailure = {
      ...generalFailure,
      checkId: 'parity',
      target: 'difficulty' as const,
      contextIndex: 1,
   };
   const previous: IAnalysisSnapshot = {
      loadId: 'load',
      runId: 'initial',
      scope: 'initial',
      general: [{ id: 'audio.ok', checkId: 'audio', code: 'ok', message: [] }],
      difficulties: ['Easy', 'Hard'].map((difficulty) => ({
         characteristic: 'Standard',
         difficulty,
         results: [],
      })),
      failures: [generalFailure, easyFailure, { ...easyFailure, contextIndex: 2 }],
   };
   const replacement: IAnalysisSnapshot = {
      ...previous,
      runId: 'selected',
      scope: 'selected',
      general: [],
      difficulties: [
         {
            ...selected,
            results: [{ id: 'parity.new', checkId: 'parity', code: 'new', message: [] }],
         },
      ],
      failures: [{ ...easyFailure, contextIndex: 0, message: 'new failure' }],
   };

   const merged = mergeAnalysisSnapshot(previous, replacement, 'selected', map, selected);
   expect(merged.general).toEqual(previous.general);
   expect(merged.difficulties).toEqual([previous.difficulties[0], replacement.difficulties[0]]);
   expect(merged.failures).toEqual([
      generalFailure,
      easyFailure,
      { ...replacement.failures[0], contextIndex: 2 },
   ]);
   const general = { ...replacement, scope: 'general' as const, difficulties: [], failures: [] };
   const refreshed = mergeAnalysisSnapshot(merged, general, 'general', map, selected);
   expect(refreshed.difficulties).toEqual(merged.difficulties);
   expect(refreshed.failures).toEqual(
      merged.failures.filter((failure) => failure.target !== 'general'),
   );
   expect(refreshed.general).toEqual([]);
   expect(previous.failures).toHaveLength(3);
   expect(Object.isFrozen(refreshed)).toBe(true);
});

it('retains availability across queued difficulty and general runs', () => {
   const easy = { characteristic: 'Standard', difficulty: 'Easy' };
   const previous = availabilityFor('selected', map, easy);
   const selectedAvailability = mergeAvailability(
      previous,
      availabilityFor('selected', map, selected),
      'selected',
   );
   const complete = mergeAvailability(
      selectedAvailability,
      availabilityFor('general', map, selected),
      'general',
   );
   expect(complete).toEqual(availabilityFor('initial', map, selected));
   expect(previous.general).toBe(false);
   expect([...previous.difficulties]).toEqual([JSON.stringify(['Standard', 'Easy'])]);
});
