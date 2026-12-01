import { expect, it } from 'vitest';
import { mergeAnalysis } from '../../src/app/analysisState';
import type { IAnalysisRunReady } from '../../src/app/state';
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

   const initial = mergeAnalysis(null, previous, 'initial', map, selected);
   const merged = mergeAnalysis(ready(initial), replacement, 'selected', map, selected);
   expect(merged.results.general).toEqual(previous.general);
   expect(merged.results.difficulties).toEqual([
      previous.difficulties[0],
      replacement.difficulties[0],
   ]);
   expect(merged.results.failures).toEqual([
      generalFailure,
      easyFailure,
      { ...replacement.failures[0], contextIndex: 2 },
   ]);
   const general = { ...replacement, scope: 'general' as const, difficulties: [], failures: [] };
   const refreshed = mergeAnalysis(ready(merged), general, 'general', map, selected);
   expect(refreshed.results.difficulties).toEqual(merged.results.difficulties);
   expect(refreshed.results.failures).toEqual(
      merged.results.failures.filter((failure) => failure.target !== 'general'),
   );
   expect(refreshed.results.general).toEqual([]);
   expect(previous.failures).toHaveLength(3);
   expect(Object.isFrozen(refreshed.results)).toBe(true);
});

it('retains availability across queued difficulty and general runs', () => {
   const easy = { characteristic: 'Standard', difficulty: 'Easy' };
   const snapshot: IAnalysisSnapshot = {
      loadId: 'load',
      runId: 'selected',
      scope: 'selected',
      general: [],
      difficulties: [{ ...easy, results: [] }],
      failures: [],
   };
   const previous = mergeAnalysis(null, snapshot, 'selected', map, easy);
   const next = mergeAnalysis(
      ready(previous),
      { ...snapshot, difficulties: [{ ...selected, results: [] }] },
      'selected',
      map,
      selected,
   );
   const general = { ...snapshot, scope: 'general' as const, difficulties: [] };
   const complete = mergeAnalysis(ready(next), general, 'general', map, selected);
   const initial = mergeAnalysis(null, { ...general, scope: 'initial' }, 'initial', map, selected);
   expect(complete.availability).toEqual(initial.availability);
   expect(previous.availability.general).toBe(false);
   expect([...previous.availability.difficulties]).toEqual([JSON.stringify(['Standard', 'Easy'])]);
});

function ready(result: Pick<IAnalysisRunReady, 'results' | 'availability'>): IAnalysisRunReady {
   return { kind: 'ready', loadId: result.results.loadId, runId: result.results.runId, ...result };
}
