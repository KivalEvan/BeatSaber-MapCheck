import { createSignal, onCleanup, untrack } from 'solid-js';
import { checkDefinitions, getCheckDefinition } from '../checks/definitions.ts';
import {
   adjustEffectiveBPMParams,
   effectiveBPMDefinition,
   type IEffectiveBPMParams,
} from '../checks/notes/effectiveBPM.definition.ts';
import { createParameterSnapshot, editCheckParameter } from '../checks/parameters.ts';
import { parsePresetName, resolvePresetInput } from '../core/settings/checkPresets.ts';
import type { ILoadedMap, ILoadSessionReady, LoadSession } from '../core/load/contracts.ts';
import type { IInitialAnalysisContext } from '../core/load/coordinator.ts';
import type { MapWorkerClient } from '../worker/client.ts';
import type {
   IAnalysisSnapshot,
   ICheckDefinition,
   ICheckParameterSnapshot,
   IJsonObject,
   JsonValue,
} from '../types/checks/contracts.ts';
import { mergeAnalysis } from './analysisState.ts';
import { difficultyKey, fallbackSelection, selectedBeatmap } from './selection.ts';
import type { createAppSettings } from './settings.ts';
import type { AnalysisRun, IAnalysisRunRunning, ISelectionState } from './state.ts';

type RefreshScope = 'selected' | 'general';
type AnalysisScope = 'initial' | RefreshScope;
type Beatmap = ILoadedMap['metadata']['beatmaps'][number];

interface IMapAnalysisOptions {
   readonly session: () => LoadSession;
   readonly selection: ISelectionState;
   readonly worker: Pick<MapWorkerClient, 'analyze'>;
   readonly preferences: Pick<
      ReturnType<typeof createAppSettings>,
      'settings' | 'updateSettings' | 'customChecks' | 'saveCustomChecks'
   >;
}

interface IQueuedAnalysis {
   readonly loadId: string;
   readonly scope: RefreshScope;
   readonly selection: ISelectionState;
   readonly promise: Promise<IAnalysisSnapshot | undefined>;
   readonly resolve: (snapshot: IAnalysisSnapshot | undefined) => void;
   readonly reject: (error: unknown) => void;
}

interface IAnalysisWork {
   readonly map: ILoadedMap;
   readonly loadId: string;
   readonly scope: AnalysisScope;
   readonly signal: AbortSignal;
   readonly selection: ISelectionState;
   readonly revision: number;
   readonly reportProgress?: IInitialAnalysisContext['reportProgress'];
}

function abortError(): DOMException {
   return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbortError(error: unknown): boolean {
   return (
      typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
   );
}

function selectionKey(loadId: string, selected: ISelectionState): string {
   return JSON.stringify([loadId, selected.characteristic, selected.difficulty]);
}

function replaceCheckParameters(
   parameters: ICheckParameterSnapshot,
   definition: ICheckDefinition<IJsonObject>,
   updated: IJsonObject,
): ICheckParameterSnapshot {
   const replacement = createParameterSnapshot([definition], { [definition.id]: updated });
   return Object.freeze({ ...parameters, ...replacement });
}

function parametersForBeatmap(
   parameters: ICheckParameterSnapshot,
   beatmap?: Beatmap,
): ICheckParameterSnapshot {
   if (!beatmap) return parameters;
   const effectiveBPM = parameters.effectiveBPM as IEffectiveBPMParams;
   if (!effectiveBPM.adjustToBpm) return parameters;
   const adjusted = adjustEffectiveBPMParams(effectiveBPM, beatmap.timeProcessor.bpm);
   if (
      effectiveBPM.ebpmThres === adjusted.ebpmThres &&
      effectiveBPM.ebpmsThres === adjusted.ebpmsThres
   )
      return parameters;
   return replaceCheckParameters(parameters, effectiveBPMDefinition, {
      ...adjusted,
      adjustToBpm: true,
   });
}

/** Owns check settings, scheduling, and published results for the active map. */
export function createMapAnalysis({
   session,
   selection,
   worker,
   preferences,
}: IMapAnalysisOptions) {
   const { settings, updateSettings, customChecks } = preferences;
   const [analysis, setAnalysis] = createSignal<AnalysisRun>({ kind: 'idle', loadId: null });
   const [checkPreset, setCheckPreset] = createSignal(
      settings.checks.persistent ? settings.checks.preset : 'Default',
   );
   const [checkParameters, setCheckParameters] = createSignal(
      createParameterSnapshot(checkDefinitions, resolvePresetInput(checkPreset(), customChecks())),
   );
   let analysisSequence = 0;
   let adjustedReadySelection: string | null = null;
   let revision = 0;
   const revisions = { selected: 0, general: 0 };
   const queued = new Map<string, IQueuedAnalysis>();
   let active: {
      readonly key: string;
      readonly promise: IQueuedAnalysis['promise'];
      readonly controller: AbortController;
      readonly revision: number;
   } | null = null;
   let draining = false;

   const revisionFor = (scope: AnalysisScope) =>
      scope === 'initial' ? revision : revisions[scope];
   const cancel = (): void => {
      const error = abortError();
      for (const task of queued.values()) task.reject(error);
      queued.clear();
      active?.controller.abort();
   };
   onCleanup(cancel);

   const adjustSelection = (loadId: string, selected: ISelectionState, map: ILoadedMap): void => {
      const key = selectionKey(loadId, selected);
      if (key === adjustedReadySelection) return;
      const beatmap = selectedBeatmap(map, selected);
      if (!beatmap) return;
      adjustedReadySelection = key;
      setCheckParameters((parameters) => parametersForBeatmap(parameters, beatmap));
   };

   const run = async (work: IAnalysisWork): Promise<IAnalysisSnapshot | undefined> => {
      const { scope, map, loadId, signal, selection: selected, reportProgress } = work;
      const phase = scope === 'initial' ? 'loading' : 'ready';
      const currentLoad = (): boolean => {
         const current = session();
         return !signal.aborted && current.kind === phase && current.id === loadId;
      };
      if (!currentLoad()) return;
      const previous = analysis();
      const previousReady =
         previous.kind === 'ready' && previous.loadId === loadId ? previous : null;
      const run = { loadId, runId: `${loadId}-${++analysisSequence}`, scope };
      const running: IAnalysisRunRunning = { kind: 'running', ...run, previous: previousReady };
      const isCurrent = () => currentLoad() && analysis() === running;
      const canPublish = () => {
         if (!isCurrent()) return false;
         if (revisionFor(scope) === work.revision) return true;
         setAnalysis(previous);
         return false;
      };
      const now = new Date();
      const facts = {
         date: { day: now.getDate(), month: now.getMonth() },
         aprilFooled: settings.aprilFooled,
      };
      setAnalysis(running);
      if (!isCurrent()) return;

      try {
         const beatmap = scope === 'general' ? undefined : selectedBeatmap(map, selected);
         const parameters = parametersForBeatmap(checkParameters(), beatmap);
         if (scope === 'initial') {
            if (beatmap) adjustedReadySelection = selectionKey(loadId, selected);
            setCheckParameters(parameters);
         }
         if (!isCurrent()) return;
         const snapshot = await worker.analyze(
            {
               parameters,
               scope,
               ...(selected.characteristic && selected.difficulty
                  ? {
                       selection: {
                          characteristic: selected.characteristic,
                          difficulty: selected.difficulty,
                       },
                    }
                  : {}),
               run,
               audioDuration: map.metadata.duration,
               load: {
                  nestedZip: map.metadata.nested,
                  audio: {
                     requested: map.metadata.loadSettings.load.audio,
                     loaded: map.media.audioDecoded,
                     source: map.media.audioUrl ?? null,
                  },
                  cover: {
                     requested: map.metadata.loadSettings.load.cover,
                     loaded: map.media.cover !== undefined,
                     source: map.media.coverUrl ?? null,
                     ...(map.media.cover === undefined ? {} : { decoded: map.media.cover }),
                  },
               },
               facts,
               progressMode: 'sampled',
               onProgress: reportProgress
                  ? (progress) => {
                       if (!isCurrent()) return;
                       reportProgress(
                          progress.total === 0 ? 1 : progress.completed / progress.total,
                          `Analysing ${progress.checkId}`,
                       );
                    }
                  : undefined,
            },
            signal,
         );
         if (!canPublish()) return;
         setAnalysis({
            kind: 'ready',
            loadId,
            runId: run.runId,
            ...mergeAnalysis(previousReady, snapshot, scope, map, selected),
         });
         return snapshot;
      } catch (error) {
         if (isAbortError(error) || !canPublish()) return;
         setAnalysis({
            kind: 'error',
            loadId,
            runId: run.runId,
            error:
               error instanceof Error
                  ? { name: error.name, message: error.message, stack: error.stack }
                  : { name: 'Error', message: String(error) },
         });
         throw error;
      }
   };

   const drain = async (): Promise<void> => {
      try {
         for (const [key, task] of queued) {
            queued.delete(key);
            const current = session();
            if (current.kind !== 'ready' || current.id !== task.loadId || current.workerError) {
               task.reject(abortError());
               continue;
            }
            const controller = new AbortController();
            const revision = revisions[task.scope];
            active = { key, promise: task.promise, controller, revision };
            try {
               const snapshot = await run({
                  scope: task.scope,
                  map: current.map,
                  loadId: current.id,
                  signal: controller.signal,
                  selection: task.selection,
                  revision,
               });
               if (controller.signal.aborted) throw abortError();
               task.resolve(snapshot);
            } catch (error) {
               task.reject(error);
            } finally {
               active = null;
            }
         }
      } finally {
         draining = false;
      }
   };

   const enqueue = (
      load: ILoadSessionReady,
      scope: RefreshScope,
      selected: ISelectionState,
   ): IQueuedAnalysis['promise'] => {
      const target = scope === 'general' ? 'general' : difficultyKey(selected)!;
      const key = `${load.id}:${target}`;
      const revision = revisions[scope];
      if (active?.key === key && active.revision === revision) return active.promise;
      const pending = queued.get(key);
      if (pending) return pending.promise;
      let resolve!: IQueuedAnalysis['resolve'];
      let reject!: (error: unknown) => void;
      const promise = new Promise<IAnalysisSnapshot | undefined>((nextResolve, nextReject) => {
         resolve = nextResolve;
         reject = nextReject;
      });
      queued.set(key, { scope, loadId: load.id, selection: selected, promise, resolve, reject });
      if (!draining) {
         draining = true;
         queueMicrotask(() => void drain());
      }
      return promise;
   };

   const invalidate = (scope: RefreshScope | 'all'): void => {
      const next = ++revision;
      if (scope !== 'general') revisions.selected = next;
      if (scope !== 'selected') revisions.general = next;
      const current = session();
      if (current.kind !== 'ready' || current.workerError) return;
      if (scope !== 'general') {
         const selectedKey = difficultyKey(selection);
         const beatmaps = current.map.metadata.beatmaps.toSorted(
            (left, right) =>
               Number(difficultyKey(right.info) === selectedKey) -
               Number(difficultyKey(left.info) === selectedKey),
         );
         for (const { info } of beatmaps) void enqueue(current, 'selected', info).catch(() => {});
      }
      if (scope !== 'selected') void enqueue(current, 'general', { ...selection }).catch(() => {});
   };

   const currentBeatmap = (): Beatmap | undefined => {
      const current = session();
      return current.kind === 'ready' ? selectedBeatmap(current.map, selection) : undefined;
   };

   const requireReady = (): ILoadSessionReady => {
      const current = session();
      if (current.kind !== 'ready') throw new Error('A loaded map is required before analysing.');
      if (current.workerError) throw new Error('Reset the map and load it again to run checks.');
      return current;
   };

   const setPresetParameters = (preset: string | undefined, adjustForSelection = false): void => {
      const input = preset === undefined ? undefined : resolvePresetInput(preset, customChecks());
      const parameters = createParameterSnapshot(checkDefinitions, input);
      setCheckParameters(
         parametersForBeatmap(parameters, adjustForSelection ? currentBeatmap() : undefined),
      );
   };

   return {
      analysis,
      checkParameters,
      checkPreset,
      async prepareInitial(map: ILoadedMap, context: IInitialAnalysisContext): Promise<void> {
         while (!context.signal.aborted) {
            const initialRevision = revision;
            await run({
               scope: 'initial',
               map,
               loadId: context.loadId,
               signal: context.signal,
               selection: fallbackSelection(map.metadata.info, selection),
               revision: initialRevision,
               reportProgress: context.reportProgress,
            });
            if (initialRevision === revision) return;
         }
      },
      sessionChanged(current: LoadSession): void {
         if (current.kind === 'loading' && analysis().loadId !== current.id) {
            cancel();
            setAnalysis({ kind: 'idle', loadId: current.id });
         } else if (current.kind === 'idle') {
            cancel();
            setAnalysis({ kind: 'idle', loadId: null });
         } else if (current.kind === 'ready' && current.workerError) {
            cancel();
            const running = analysis();
            if (running.kind === 'running' && running.loadId === current.id)
               setAnalysis(running.previous ?? { kind: 'idle', loadId: current.id });
         }
      },
      selectionChanged(selected: ISelectionState): void {
         const current = session();
         if (current.kind === 'ready')
            untrack(() => adjustSelection(current.id, selected, current.map));
      },
      async runAnalysis(scope: RefreshScope | 'all'): Promise<void> {
         const current = requireReady();
         if (scope === 'all') {
            await Promise.all(
               current.map.metadata.beatmaps.map(({ info }) => enqueue(current, 'selected', info)),
            );
            return;
         }
         const selected = fallbackSelection(current.map.metadata.info, selection);
         if (scope === 'selected' && !selectedBeatmap(current.map, selected))
            throw new Error('Select a loaded characteristic and difficulty before analysing.');
         await enqueue(current, scope, selected);
      },
      async refreshSelectedResults(signal: AbortSignal) {
         if (signal.aborted) throw abortError();
         const load = requireReady();
         const beatmap = selectedBeatmap(load.map, selection);
         if (!beatmap)
            throw new Error('Select a loaded characteristic and difficulty before analysing.');
         let parameters: ICheckParameterSnapshot;
         let snapshot: IAnalysisSnapshot | undefined;
         do {
            parameters = checkParameters();
            snapshot = await enqueue(load, 'selected', beatmap.info);
            const current = session();
            if (signal.aborted || current.kind !== 'ready' || current.id !== load.id)
               throw abortError();
            if (selectedBeatmap(current.map, selection) !== beatmap)
               throw new Error(
                  'The selected difficulty changed. Export again for the new selection.',
               );
         } while (parameters !== checkParameters());

         const result = snapshot?.difficulties[0];
         if (!result || !snapshot)
            throw new Error('No current results are available. Retry the export.');
         const failedChecks = snapshot.failures.filter(
            (failure) => failure.target === 'difficulty',
         ).length;
         return { ...result, failedChecks };
      },
      applyUrlPreset(value: string | null): void {
         const preset = parsePresetName(value);
         if (preset === null) return;
         setPresetParameters(preset);
         setCheckPreset(preset);
      },
      applyCheckPreset(preset: string): void {
         if (preset === checkPreset()) return;
         setPresetParameters(preset, true);
         setCheckPreset(preset);
         if (settings.checks.persistent)
            updateSettings((current) => ({ ...current, checks: { ...current.checks, preset } }));
         invalidate('all');
      },
      updateCheckParameter(checkId: string, key: string, value: JsonValue): void {
         const definition = getCheckDefinition(checkId);
         if (!definition) throw new Error(`Unknown parameter "${key}" for check "${checkId}".`);
         setCheckParameters(editCheckParameter(checkParameters(), definition, key, value));
         invalidate(definition.category === 'general' ? 'general' : 'selected');
      },
      acknowledgeAprilFools(): void {
         if (settings.aprilFooled === 2) return;
         updateSettings((current) => ({ ...current, aprilFooled: 2 }));
         invalidate('general');
      },
      resetCheckPreset(): void {
         const preset = checkPreset();
         setPresetParameters(preset === 'Custom' ? undefined : preset, true);
         if (preset === 'Custom') preferences.saveCustomChecks({});
         invalidate('all');
      },
      saveCustomChecks(): void {
         preferences.saveCustomChecks(checkParameters());
      },
   };
}
