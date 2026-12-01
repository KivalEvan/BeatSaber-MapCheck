import type { ILoadedMap, LoadSession } from '../core/load/contracts.ts';
import { difficultyKey, fallbackSelection, selectedBeatmap } from './selection.ts';
import type { ISelectionState } from './state.ts';

export type AnalysisQueueScope = 'selected' | 'general';

interface IAnalysisQueueOptions {
   readonly session: () => LoadSession;
   readonly revisionFor: (scope: AnalysisQueueScope) => number;
   readonly isCached: (scope: AnalysisQueueScope, selection: ISelectionState) => boolean;
   readonly run: (task: {
      readonly scope: AnalysisQueueScope;
      readonly map: ILoadedMap;
      readonly loadId: string;
      readonly signal: AbortSignal;
      readonly selection: ISelectionState;
      readonly isFresh: () => boolean;
   }) => Promise<void>;
}

interface IQueuedAnalysis {
   readonly key: string;
   readonly loadId: string;
   readonly scope: AnalysisQueueScope;
   readonly selection: ISelectionState;
   readonly promise: Promise<void>;
   readonly resolve: () => void;
   readonly reject: (error: unknown) => void;
   startedRevision?: number;
}

/**
 * Serializes ready-map analysis, coalescing requests by load and difficulty (or general scope).
 * Revisions are captured when work starts, so queued work uses the latest analysis parameters.
 */
export function createAnalysisQueue(options: IAnalysisQueueOptions) {
   const queued: IQueuedAnalysis[] = [];
   const pending = new Map<string, IQueuedAnalysis>();
   let active: IQueuedAnalysis | null = null;
   let activeController: AbortController | null = null;
   let drainScheduled = false;
   let draining = false;

   const drain = async (): Promise<void> => {
      if (draining) return;
      draining = true;
      try {
         while (queued.length) {
            const task = queued.shift()!;
            pending.delete(task.key);
            const current = options.session();
            if (current.kind !== 'ready' || current.id !== task.loadId) {
               task.reject(new DOMException('The operation was aborted.', 'AbortError'));
               continue;
            }
            const controller = new AbortController();
            const revision = options.revisionFor(task.scope);
            task.startedRevision = revision;
            active = task;
            activeController = controller;
            try {
               await options.run({
                  scope: task.scope,
                  map: current.map,
                  loadId: current.id,
                  signal: controller.signal,
                  selection: task.selection,
                  isFresh: () => options.revisionFor(task.scope) === revision,
               });
               if (controller.signal.aborted)
                  throw new DOMException('The operation was aborted.', 'AbortError');
               task.resolve();
            } catch (error) {
               task.reject(error);
            } finally {
               if (activeController === controller) activeController = null;
               active = null;
            }
         }
      } finally {
         draining = false;
      }
   };

   const scheduleDrain = (): void => {
      if (drainScheduled) return;
      drainScheduled = true;
      queueMicrotask(() => {
         drainScheduled = false;
         void drain();
      });
   };

   return {
      /**
       * Rejects if no ready map or selected beatmap exists. Reuses pending work and active work
       * at the same revision; force bypasses only the completed-result cache. Run errors propagate.
       */
      enqueue(
         scope: AnalysisQueueScope,
         requestedSelection: ISelectionState,
         force = false,
      ): Promise<void> {
         const current = options.session();
         if (current.kind !== 'ready')
            return Promise.reject(new Error('A loaded map is required before analysing.'));
         const selected = fallbackSelection(current.map.metadata.info, requestedSelection);
         if (scope === 'selected' && !selectedBeatmap(current.map, selected))
            return Promise.reject(
               new Error('Select a loaded characteristic and difficulty before analysing.'),
            );
         const target = scope === 'general' ? 'general' : difficultyKey(selected)!;
         const key = `${current.id}:${target}`;
         const revision = options.revisionFor(scope);
         if (active?.key === key && active.startedRevision === revision) return active.promise;
         const existing = pending.get(key);
         if (existing) return existing.promise;
         if (!force && options.isCached(scope, selected)) return Promise.resolve();
         let resolve!: () => void;
         let reject!: (error: unknown) => void;
         const promise = new Promise<void>((nextResolve, nextReject) => {
            resolve = nextResolve;
            reject = nextReject;
         });
         const task: IQueuedAnalysis = {
            key,
            loadId: current.id,
            scope,
            selection: selected,
            promise,
            resolve,
            reject,
         };
         queued.push(task);
         pending.set(key, task);
         scheduleDrain();
         return promise;
      },
      /** Rejects queued work with AbortError and aborts active work, which settles after run returns. */
      cancel(): void {
         const error = new DOMException('The operation was aborted.', 'AbortError');
         for (const task of queued.splice(0)) task.reject(error);
         pending.clear();
         activeController?.abort();
         activeController = null;
      },
   };
}
