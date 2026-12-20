import { createSignal, onCleanup } from 'solid-js';
import { checkDefinitions, getCheckDefinition } from '../checks/definitions.ts';
import {
   adjustEffectiveBPMParams,
   effectiveBPMDefinition,
   type IEffectiveBPMParams,
} from '../checks/notes/checks.definition.ts';
import { createParameterSnapshot, editCheckParameter } from '../checks/parameters.ts';
import { parsePresetName, resolvePresetInput } from '../core/settings/checkPresets.ts';
import { createAbortError, isAbortError } from '../utils.ts';
import type { ILoadedMap, ILoadSessionReady, LoadSession } from '../core/load/contracts.ts';
import type { IInitialAnalysisContext } from '../core/load/coordinator.ts';
import type { MapWorkerClient } from '../worker/client.ts';
import type {
   IAnalysisSnapshot,
   ICheckDefinition,
   ICheckLoadFacts,
   ICheckParameterSnapshot,
   IJsonObject,
   JsonValue,
} from '../types/checks/contracts.ts';
import { mergeAnalysis } from './analysisState.ts';
import {
   difficultyKey,
   fallbackSelection,
   selectedBeatmap,
   selectedBeatmapInSession,
} from './selection.ts';
import type { createAppSettings } from './settings.ts';
import type { AnalysisRun, IAnalysisRunRunning, ISelectionState } from './state.ts';

type RefreshScope = 'selected' | 'general';
type AnalysisScope = 'initial' | RefreshScope;
type Beatmap = ILoadedMap['metadata']['beatmaps'][number];

interface IMapAnalysisOptions {
   readonly currentSelection: () => ISelectionState;
   readonly worker: Pick<MapWorkerClient, 'analyze'>;
   readonly preferences: Pick<
      ReturnType<typeof createAppSettings>,
      'currentSettings' | 'updateSettings' | 'customChecks' | 'saveCustomChecks'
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

function analysisLoadFacts({ metadata, media }: ILoadedMap): ICheckLoadFacts {
   return {
      nestedZip: metadata.nested,
      audio: {
         requested: metadata.loadSettings.load.audio,
         loaded: media.audioDecoded,
         source: media.audioUrl ?? null,
      },
      cover: {
         requested: metadata.loadSettings.load.cover,
         loaded: media.cover !== undefined,
         source: media.coverUrl ?? null,
         ...(media.cover === undefined ? {} : { decoded: media.cover }),
      },
   };
}

/** Serialize worker refreshes and share one pending request per map and target. */
function createRefreshQueue(
   session: () => LoadSession,
   revisionFor: (scope: RefreshScope) => number,
   run: (work: IAnalysisWork) => IQueuedAnalysis['promise'],
) {
   const queued = new Map<string, IQueuedAnalysis>();
   let active: {
      readonly key: string;
      readonly promise: IQueuedAnalysis['promise'];
      readonly controller: AbortController;
      readonly revision: number;
   } | null = null;
   let draining = false;

   const cancel = (): void => {
      const error = createAbortError();
      for (const task of queued.values()) task.reject(error);
      queued.clear();
      active?.controller.abort();
   };
   onCleanup(cancel);

   const drainQueue = async (): Promise<void> => {
      try {
         for (const [key, task] of queued) {
            queued.delete(key);
            const current = session();
            if (current.kind !== 'ready' || current.id !== task.loadId || current.workerError) {
               task.reject(createAbortError());
               continue;
            }
            const controller = new AbortController();
            const revision = revisionFor(task.scope);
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
               if (controller.signal.aborted) throw createAbortError();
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

   // Pending work reads settings at dispatch. A running job can only satisfy its own revision.
   const enqueue = (
      load: ILoadSessionReady,
      scope: RefreshScope,
      selected: ISelectionState,
   ): IQueuedAnalysis['promise'] => {
      const target = scope === 'general' ? 'general' : difficultyKey(selected)!;
      const key = `${load.id}:${target}`;
      const revision = revisionFor(scope);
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
         queueMicrotask(() => void drainQueue());
      }
      return promise;
   };

   return { enqueue, cancel };
}

function createAnalysisSettings(
   { preferences, currentSelection }: IMapAnalysisOptions,
   session: () => LoadSession,
   invalidate: (scope: RefreshScope | 'all') => void,
) {
   const { currentSettings, updateSettings, customChecks } = preferences;
   const { checks } = currentSettings();
   let currentPreset = checks.persistent ? checks.preset : 'Default';
   let currentParameters = createParameterSnapshot(
      checkDefinitions,
      resolvePresetInput(currentPreset, customChecks()),
   );
   const [checkPreset, publishCheckPreset] = createSignal(currentPreset);
   const [checkParameters, publishCheckParameters] = createSignal(currentParameters);
   let adjustedReadySelection: string | null = null;

   const currentBeatmap = () => selectedBeatmapInSession(session(), currentSelection());

   function setCheckPreset(preset: string): void {
      currentPreset = preset;
      publishCheckPreset(preset);
   }

   function setCheckParameters(parameters: ICheckParameterSnapshot): void {
      currentParameters = parameters;
      publishCheckParameters(parameters);
   }

   function setPresetParameters(preset: string | undefined, beatmap?: Beatmap): void {
      const input = preset === undefined ? undefined : resolvePresetInput(preset, customChecks());
      const parameters = createParameterSnapshot(checkDefinitions, input);
      setCheckParameters(parametersForBeatmap(parameters, beatmap));
   }

   const adjustSelection = (loadId: string, selected: ISelectionState, map: ILoadedMap): void => {
      const key = selectionKey(loadId, selected);
      if (key === adjustedReadySelection) return;
      const beatmap = selectedBeatmap(map, selected);
      if (!beatmap) return;
      adjustedReadySelection = key;
      setCheckParameters(parametersForBeatmap(currentParameters, beatmap));
   };

   return {
      checkParameters,
      checkPreset,
      currentParameters: () => currentParameters,
      parametersForRun({ scope, map, selection: selected, loadId }: IAnalysisWork) {
         const beatmap = scope === 'general' ? undefined : selectedBeatmap(map, selected);
         const parameters = parametersForBeatmap(currentParameters, beatmap);
         // A background refresh can target a different difficulty from the one shown in the controls.
         if (scope === 'initial') {
            if (beatmap) adjustedReadySelection = selectionKey(loadId, selected);
            setCheckParameters(parameters);
         }
         return parameters;
      },
      selectionChanged(selected: ISelectionState): void {
         const current = session();
         if (current.kind === 'ready') adjustSelection(current.id, selected, current.map);
      },
      applyUrlPreset(value: string | null): void {
         const preset = parsePresetName(value);
         if (preset === null) return;
         setPresetParameters(preset);
         setCheckPreset(preset);
      },
      applyCheckPreset(preset: string): void {
         if (preset === currentPreset) return;
         setPresetParameters(preset, currentBeatmap());
         setCheckPreset(preset);
         if (currentSettings().checks.persistent)
            updateSettings((current) => ({ ...current, checks: { ...current.checks, preset } }));
         invalidate('all');
      },
      updateCheckParameter(checkId: string, key: string, value: JsonValue): void {
         const definition = getCheckDefinition(checkId);
         if (!definition) throw new Error(`Unknown parameter "${key}" for check "${checkId}".`);
         setCheckParameters(editCheckParameter(currentParameters, definition, key, value));
         invalidate(definition.category === 'general' ? 'general' : 'selected');
      },
      acknowledgeAprilFools(): void {
         if (currentSettings().aprilFooled === 2) return;
         updateSettings((current) => ({ ...current, aprilFooled: 2 }));
         invalidate('general');
      },
      resetCheckPreset(): void {
         const preset = currentPreset;
         setPresetParameters(preset === 'Custom' ? undefined : preset, currentBeatmap());
         if (preset === 'Custom') preferences.saveCustomChecks({});
         invalidate('all');
      },
      saveCustomChecks(): void {
         preferences.saveCustomChecks(currentParameters);
      },
   };
}

/** Schedules analysis and publishes results for the active map. */
export function createMapAnalysis(options: IMapAnalysisOptions) {
   const { currentSelection, worker, preferences } = options;
   // Worker dispatch and load transitions can both run before Solid publishes queued writes.
   let currentSession: LoadSession = { kind: 'idle' };
   let currentAnalysis: AnalysisRun = { kind: 'idle', loadId: null };
   const session = () => currentSession;
   const [analysis, publishAnalysis] = createSignal<AnalysisRun>(currentAnalysis);
   const { parametersForRun, currentParameters, ...checkSettings } = createAnalysisSettings(
      options,
      session,
      invalidate,
   );
   function setAnalysis(next: AnalysisRun): void {
      currentAnalysis = next;
      publishAnalysis(next);
   }
   let analysisSequence = 0;
   let revision = 0;
   const revisions = { selected: 0, general: 0 };
   // An initial run covers both scopes. A refresh only depends on edits to its own scope.
   const revisionFor = (scope: AnalysisScope) =>
      scope === 'initial' ? revision : revisions[scope];

   const runAnalysisWork = async (work: IAnalysisWork): Promise<IAnalysisSnapshot | undefined> => {
      const { scope, map, loadId, signal, selection: selected, reportProgress } = work;
      const phase = scope === 'initial' ? 'loading' : 'ready';
      const currentLoad = (): boolean => {
         const current = session();
         return !signal.aborted && current.kind === phase && current.id === loadId;
      };
      if (!currentLoad()) return;
      const previous = currentAnalysis;
      const previousReady =
         previous.kind === 'ready' && previous.loadId === loadId ? previous : null;
      const run = { loadId, runId: `${loadId}-${++analysisSequence}`, scope };
      const running: IAnalysisRunRunning = { kind: 'running', ...run, previous: previousReady };
      const isCurrent = () => currentLoad() && currentAnalysis === running;
      const canPublish = () => {
         if (!isCurrent()) return false;
         if (revisionFor(scope) === work.revision) return true;
         // Settings changed during this run. Keep the previous results until the retry finishes.
         setAnalysis(previous);
         return false;
      };
      const now = new Date();
      const facts = {
         date: { day: now.getDate(), month: now.getMonth() },
         aprilFooled: preferences.currentSettings().aprilFooled,
      };
      setAnalysis(running);
      if (!isCurrent()) return;

      try {
         const parameters = parametersForRun(work);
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
               load: analysisLoadFacts(map),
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

   const { enqueue, cancel } = createRefreshQueue(session, revisionFor, runAnalysisWork);

   function invalidate(scope: RefreshScope | 'all'): void {
      const next = ++revision;
      if (scope !== 'general') revisions.selected = next;
      if (scope !== 'selected') revisions.general = next;
      const current = session();
      if (current.kind !== 'ready' || current.workerError) return;
      const selection = currentSelection();
      if (scope !== 'general') {
         // Prioritize the visible difficulty, then refresh the rest in Info order.
         const beatmaps = current.map.metadata.beatmaps;
         const selected = selectedBeatmap(current.map, selection);
         if (selected) void enqueue(current, 'selected', selected.info).catch(() => {});
         for (const beatmap of beatmaps) {
            if (beatmap !== selected)
               void enqueue(current, 'selected', beatmap.info).catch(() => {});
         }
      }
      if (scope !== 'selected') void enqueue(current, 'general', selection).catch(() => {});
   }

   const requireReady = (): ILoadSessionReady => {
      const current = session();
      if (current.kind !== 'ready') throw new Error('A loaded map is required before analysing.');
      if (current.workerError) throw new Error('Reset the map and load it again to run checks.');
      return current;
   };

   return {
      analysis,
      ...checkSettings,
      async prepareInitial(map: ILoadedMap, context: IInitialAnalysisContext): Promise<void> {
         while (!context.signal.aborted) {
            const initialRevision = revision;
            await runAnalysisWork({
               scope: 'initial',
               map,
               loadId: context.loadId,
               signal: context.signal,
               selection: fallbackSelection(map.metadata.info, currentSelection()),
               revision: initialRevision,
               reportProgress: context.reportProgress,
            });
            if (initialRevision === revision) return;
         }
      },
      sessionChanged(current: LoadSession): void {
         currentSession = current;
         if (current.kind === 'loading' && currentAnalysis.loadId !== current.id) {
            cancel();
            setAnalysis({ kind: 'idle', loadId: current.id });
         } else if (current.kind === 'idle') {
            cancel();
            setAnalysis({ kind: 'idle', loadId: null });
         } else if (current.kind === 'ready' && current.workerError) {
            cancel();
            const running = currentAnalysis;
            if (running.kind === 'running' && running.loadId === current.id)
               setAnalysis(running.previous ?? { kind: 'idle', loadId: current.id });
         }
      },
      async runAnalysis(scope: RefreshScope | 'all'): Promise<void> {
         const current = requireReady();
         if (scope === 'all') {
            await Promise.all(
               current.map.metadata.beatmaps.map(({ info }) => enqueue(current, 'selected', info)),
            );
            return;
         }
         const selected = fallbackSelection(current.map.metadata.info, currentSelection());
         if (scope === 'selected' && !selectedBeatmap(current.map, selected))
            throw new Error('Select a loaded characteristic and difficulty before analysing.');
         await enqueue(current, scope, selected);
      },
      async refreshSelectedResults(signal: AbortSignal) {
         if (signal.aborted) throw createAbortError();
         const load = requireReady();
         const beatmap = selectedBeatmap(load.map, currentSelection());
         if (!beatmap)
            throw new Error('Select a loaded characteristic and difficulty before analysing.');
         let parameters: ICheckParameterSnapshot;
         let snapshot: IAnalysisSnapshot | undefined;
         do {
            parameters = currentParameters();
            snapshot = await enqueue(load, 'selected', beatmap.info);
            const current = session();
            if (signal.aborted || current.kind !== 'ready' || current.id !== load.id)
               throw createAbortError();
            if (selectedBeatmap(current.map, currentSelection()) !== beatmap)
               throw new Error(
                  'The selected difficulty changed. Export again for the new selection.',
               );
         } while (parameters !== currentParameters());

         const result = snapshot?.difficulties[0];
         if (!result || !snapshot)
            throw new Error('No current results are available. Retry the export.');
         const failedChecks = snapshot.failures.filter(
            (failure) => failure.target === 'difficulty',
         ).length;
         return { ...result, failedChecks };
      },
   };
}
