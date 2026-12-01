import { expect, it, vi } from 'vitest';
import type { IBeatmapContainer } from '../../src/beatmap/container';
import type { IAnalysisCheck } from '../../src/checks/analysisService';
import type { CheckContext, ICheckResult } from '../../src/types/checks/contracts';
import { cachePreparedCheckResults } from '../../src/worker/preparedCheckCache';

function context(): CheckContext {
   return { target: 'difficulty', beatmap: {} as IBeatmapContainer } as CheckContext;
}

function preparedExecutor(run: IAnalysisCheck['executor']['run'], id = 'parity') {
   const check: IAnalysisCheck = {
      id,
      target: 'difficulty',
      executor: { id, run },
   };
   return cachePreparedCheckResults({ checks: [check], byId: new Map([[check.id, check]]) })
      .checks[0].executor;
}

it('matches only the same chart and exact flat settings within a loaded map', async () => {
   const original = vi.fn(() => []);
   const executor = preparedExecutor(original);
   const first = context();
   const second = context();
   const signal = new AbortController().signal;
   for (const value of [-0, -0, 0, NaN, NaN]) {
      await executor.run(first, { enabled: true, value }, signal);
   }
   expect(original).toHaveBeenCalledTimes(3);

   await executor.run(second, { enabled: true, value: NaN }, signal);
   await preparedExecutor(original).run(first, { enabled: true, value: NaN }, signal);
   for (let index = 0; index < 2; index++) {
      await executor.run(first, { enabled: true, nested: { value: 1 } }, signal);
   }
   expect(original).toHaveBeenCalledTimes(7);
});

it('keeps Outside Playable results tied to the requested audio duration', async () => {
   const original = vi.fn((context: CheckContext): ICheckResult[] => [
      {
         id: 'outsidePlayable.note-after-end',
         checkId: 'outsidePlayable',
         code: 'note-after-end',
         message: [],
         numbers: [context.audioDuration ?? -1],
      },
   ]);
   const executor = preparedExecutor(original, 'outsidePlayable');
   const chart = context();
   const params = { enabled: true };
   const signal = new AbortController().signal;
   for (const audioDuration of [null, null, 50, 50, 60, 60, null]) {
      const results = await executor.run({ ...chart, audioDuration }, params, signal);
      expect(results[0].numbers).toEqual([audioDuration ?? -1]);
   }
   expect(original).toHaveBeenCalledTimes(4);
});

it('reruns failed checks and successes interrupted by cancellation', async () => {
   const controller = new AbortController();
   const original = vi
      .fn(() => [])
      .mockImplementationOnce(() => {
         throw new Error('failed');
      })
      .mockImplementationOnce(() => {
         controller.abort();
         return [];
      });
   const executor = preparedExecutor(original);
   const chart = context();
   const params = { enabled: true };
   const signal = new AbortController().signal;
   await expect(executor.run(chart, params, signal)).rejects.toThrow('failed');
   await executor.run(chart, params, controller.signal);
   await executor.run(chart, params, signal);
   await executor.run(chart, params, signal);
   expect(original).toHaveBeenCalledTimes(3);
});

it('keeps retained results within one loaded map budget', async () => {
   const location = { source: 'colorNote', index: 0, beat: 1 };
   const results: ICheckResult[] = [
      {
         id: 'parity.error',
         checkId: 'parity',
         code: 'error',
         message: [],
         locations: Array.from({ length: 4_000 }, () => location),
      },
   ];
   const original = vi.fn(() => results);
   const executor = preparedExecutor(original);
   const signal = new AbortController().signal;
   const params = { enabled: true };
   const charts = Array.from({ length: 5 }, context);
   for (let pass = 0; pass < 2; pass++)
      for (const chart of charts) await executor.run(chart, params, signal);
   expect(original).toHaveBeenCalledTimes(6);
});
