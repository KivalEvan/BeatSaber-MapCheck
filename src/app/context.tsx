import {
   createContext,
   createEffect,
   onMount,
   createSignal,
   onCleanup,
   untrack,
   useContext,
   type ParentProps,
} from 'solid-js';
import { createStore } from 'solid-js/store';
import { LoadCoordinator, type IInitialAnalysisContext } from '../core/load/coordinator.ts';
import type { LoadSession, ILoadedMap, MapSource, IStagedMedia } from '../core/load/contracts.ts';
import { resolvePresetInput, type ICheckParameterInput } from '../core/settings/checkPresets.ts';
import { MapWorkerClient } from '../worker/client.ts';
import { createDefaultParameterSnapshot, createParameterSnapshot } from '../checks/parameters.ts';
import { checkDefinitions } from '../checks/definitions.ts';
import {
   adjustEffectiveBPMParams,
   type IEffectiveBPMParams,
} from '../checks/notes/effectiveBPM.definition.ts';
import type {
   IAnalysisProgress,
   ICheckParameterSnapshot,
   JsonValue,
} from '../types/checks/contracts.ts';
import type { ISettingsProps } from '../types/settings.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';
import type { IGameplayDiff, IGameplayDiffRequest } from '../types/gameplayDiff.ts';
import type {
   IAppLoadState,
   IAnalysisAvailability,
   AnalysisRun,
   CheckCategory,
   MainTab,
   ISelectionState,
} from './state.ts';
import { availabilityFor, mergeAnalysisSnapshot, mergeAvailability } from './analysisState.ts';
import { createAnalysisQueue, type AnalysisQueueScope } from './analysisQueue.ts';
import { difficultyKey, fallbackSelection, sameSelection, selectedBeatmap } from './selection.ts';
import { createAppSettings } from './settings.ts';

interface IAppContextValue extends IAppLoadState {
   readonly settings: ISettingsProps;
   readonly settingsError: () => string | null;
   readonly customChecks: () => ICheckParameterInput;
   readonly checkParameters: () => ICheckParameterSnapshot;
   readonly checkPreset: () => string;
   readonly selection: ISelectionState;
   readonly activeMainTab: () => MainTab;
   readonly activeCheckCategory: () => CheckCategory;
   requestInformation(request: IInformationRequest, signal: AbortSignal): Promise<IInformationData>;
   compareGameplay(request: IGameplayDiffRequest, signal: AbortSignal): Promise<IGameplayDiff>;
   updateSettings(updater: (settings: ISettingsProps) => ISettingsProps): void;
   setSelection(selection: ISelectionState): void;
   setActiveMainTab(tab: MainTab): void;
   setActiveCheckCategory(category: CheckCategory): void;
   applyCheckPreset(preset: string): void;
   updateCheckParameter(checkId: string, key: string, value: JsonValue): void;
   resetCheckPreset(): void;
   saveCustomChecks(): void;
   clearSettings(): boolean;
}

const AppContext = createContext<IAppContextValue>();

function isAbortError(error: unknown): boolean {
   return (
      (error instanceof DOMException && error.name === 'AbortError') ||
      (typeof error === 'object' &&
         error !== null &&
         'name' in error &&
         error.name === 'AbortError')
   );
}

function selectionKey(loadId: string, selected: ISelectionState): string {
   return JSON.stringify([loadId, selected.characteristic, selected.difficulty]);
}

export function AppProvider(props: ParentProps) {
   const preferences = createAppSettings();
   const { settings, settingsError, customChecks, updateSettings } = preferences;
   const [selection, setSelectionStore] = createStore<ISelectionState>({
      characteristic: null,
      difficulty: null,
   });
   const [session, setSession] = createSignal<LoadSession>({ kind: 'idle' });
   const [stagedMedia, setStagedMedia] = createSignal<IStagedMedia | null>(null);
   const [analysis, setAnalysis] = createSignal<AnalysisRun>({ kind: 'idle', loadId: null });
   const definitions = checkDefinitions;
   const mapWorker = new MapWorkerClient();
   const [checkPreset, setCheckPreset] = createSignal(
      settings.checks.persistent ? settings.checks.preset : 'Default',
   );
   const [checkParameters, setCheckParameters] = createSignal<ICheckParameterSnapshot>(
      createParameterSnapshot(definitions, resolvePresetInput(checkPreset(), customChecks())),
   );
   const [activeMainTab, setActiveMainTabSignal] = createSignal<MainTab>(
      settings.show === 'lastVisited' ? settings.lastVisitedTab : settings.show,
   );
   const [activeCheckCategory, setActiveCheckCategory] = createSignal<CheckCategory>('all');
   let startupPreset: string | null = null;
   let analysisSequence = 0;
   let adjustedReadySelection: string | null = null;
   let difficultyAnalysisRevision = 0;
   let generalAnalysisRevision = 0;
   const difficultyResultRevisions = new Map<string, number>();
   let generalResultRevision = -1;
   const adjustEffectiveBPMSnapshot = (
      parameters: ICheckParameterSnapshot,
      beatmap: ILoadedMap['metadata']['beatmaps'][number] | undefined,
   ): ICheckParameterSnapshot => {
      if (!beatmap) return parameters;
      const effectiveBPM = parameters.effectiveBPM as IEffectiveBPMParams;
      if (!effectiveBPM.adjustToBpm) return parameters;
      const adjusted = {
         ...adjustEffectiveBPMParams(effectiveBPM, beatmap.timeProcessor.bpm),
         adjustToBpm: true,
      };
      if (
         effectiveBPM.ebpmThres === adjusted.ebpmThres &&
         effectiveBPM.ebpmsThres === adjusted.ebpmsThres
      )
         return parameters;
      return createParameterSnapshot(definitions, {
         ...parameters,
         effectiveBPM: adjusted,
      });
   };
   const isCurrentAnalysis = (
      loadId: string,
      runId: string,
      signal: AbortSignal,
      phase: 'loading' | 'ready',
   ): boolean => {
      const currentSession = session();
      const currentAnalysis = analysis();
      return (
         !signal.aborted &&
         currentSession.kind === phase &&
         currentSession.id === loadId &&
         currentAnalysis.kind === 'running' &&
         currentAnalysis.loadId === loadId &&
         currentAnalysis.runId === runId
      );
   };
   const runMapAnalysis = async (
      scope: 'initial' | 'selected' | 'general',
      map: ILoadedMap,
      loadId: string,
      signal: AbortSignal,
      phase: 'loading' | 'ready',
      reportProgress?: IInitialAnalysisContext['reportProgress'],
      requestedSelection?: ISelectionState,
      isFresh: () => boolean = () => true,
   ): Promise<void> => {
      const runId = `${loadId}-${++analysisSequence}`;
      const now = new Date();
      const facts = {
         date: { day: now.getDate(), month: now.getMonth() },
         aprilFooled: settings.aprilFooled,
      };
      const loadFacts = {
         nestedZip: map.metadata.nested,
         audio: {
            requested: map.metadata.loadSettings.load.audio,
            loaded: map.media.audioDecoded,
            source: map.media.audioUrl ?? null,
         },
         cover: {
            requested: map.metadata.loadSettings.load.cover,
            loaded: map.media.coverUrl !== undefined,
            source: map.media.coverUrl ?? null,
            ...(map.media.cover === undefined ? {} : { decoded: map.media.cover }),
         },
      };
      const currentSession = session();
      if (signal.aborted || currentSession.kind !== phase || currentSession.id !== loadId) return;
      const previous = analysis();
      const restorePrevious = (): void => {
         const current = analysis();
         if (
            current.kind === 'running' &&
            current.loadId === loadId &&
            current.runId === runId &&
            current.previous &&
            current.previousAvailability
         ) {
            setAnalysis({
               kind: 'ready',
               loadId,
               runId: current.previous.runId,
               results: current.previous,
               availability: current.previousAvailability,
            });
            return;
         }
         setAnalysis(previous);
      };
      setAnalysis({
         kind: 'running',
         loadId,
         runId,
         scope,
         previous:
            previous.kind === 'ready' && previous.loadId === loadId ? previous.results : null,
         previousAvailability:
            previous.kind === 'ready' && previous.loadId === loadId ? previous.availability : null,
      });
      if (!isCurrentAnalysis(loadId, runId, signal, phase)) return;
      const persistentChecks = settings.checks.persistent;
      const usesStartupPreset = scope === 'initial' && startupPreset !== null;
      const preset = usesStartupPreset
         ? startupPreset!
         : persistentChecks
           ? settings.checks.preset
           : 'Default';
      if (scope === 'initial') startupPreset = null;
      const persistedCustomChecks = customChecks();
      const storedParameters = usesStartupPreset ? null : checkParameters();
      const selectionSnapshot: ISelectionState = requestedSelection
         ? { ...requestedSelection }
         : scope === 'initial'
           ? fallbackSelection(map.metadata.info, { ...selection })
           : { ...selection };
      const beatmap = selectedBeatmap(map, selectionSnapshot);
      try {
         if (!isCurrentAnalysis(loadId, runId, signal, phase)) return;
         const parameterSnapshot = createParameterSnapshot(
            definitions,
            storedParameters ?? resolvePresetInput(preset, persistedCustomChecks),
         );
         const uiParameterSnapshot = adjustEffectiveBPMSnapshot(parameterSnapshot, beatmap);
         if (!isCurrentAnalysis(loadId, runId, signal, phase)) return;
         if (scope === 'initial') {
            if (beatmap) adjustedReadySelection = selectionKey(loadId, selectionSnapshot);
            setCheckParameters(uiParameterSnapshot);
         }
         if (usesStartupPreset) setCheckPreset(preset);
         const analysisParameterSnapshot =
            scope === 'general' ? parameterSnapshot : uiParameterSnapshot;
         const run = { loadId, runId, scope };
         if (scope === 'selected' && !beatmap)
            throw new Error('Select a loaded characteristic and difficulty before analysing.');
         const snapshot = await mapWorker.analyze(
            {
               parameters: analysisParameterSnapshot,
               scope,
               ...(selectionSnapshot.characteristic && selectionSnapshot.difficulty
                  ? {
                       selection: {
                          characteristic: selectionSnapshot.characteristic,
                          difficulty: selectionSnapshot.difficulty,
                       },
                    }
                  : {}),
               run,
               audioDuration: map.metadata.duration,
               load: loadFacts,
               facts,
               progressMode: 'sampled',
               onProgress: reportProgress
                  ? (progress: IAnalysisProgress) => {
                       if (!isCurrentAnalysis(loadId, runId, signal, phase)) return;
                       reportProgress(
                          progress.total === 0 ? 1 : progress.completed / progress.total,
                          `Analysing ${progress.checkId}`,
                       );
                    }
                  : undefined,
            },
            signal,
         );
         if (!isCurrentAnalysis(loadId, runId, signal, phase)) return;
         if (!isFresh()) {
            restorePrevious();
            return;
         }
         const replacementAvailability = availabilityFor(scope, map, selectionSnapshot);
         const currentBeforeMerge = analysis();
         const previousResults =
            currentBeforeMerge.kind === 'running' &&
            currentBeforeMerge.loadId === loadId &&
            currentBeforeMerge.runId === runId
               ? currentBeforeMerge.previous
               : previous.kind === 'ready' && previous.loadId === loadId
                 ? previous.results
                 : null;
         const previousAvailability =
            currentBeforeMerge.kind === 'running' &&
            currentBeforeMerge.loadId === loadId &&
            currentBeforeMerge.runId === runId
               ? currentBeforeMerge.previousAvailability
               : previous.kind === 'ready' && previous.loadId === loadId
                 ? previous.availability
                 : null;
         setAnalysis({
            kind: 'ready',
            loadId,
            runId,
            results: mergeAnalysisSnapshot(
               previousResults,
               snapshot,
               scope,
               map,
               selectionSnapshot,
            ),
            availability: mergeAvailability(previousAvailability, replacementAvailability, scope),
         });
         if (scope === 'initial' || scope === 'general')
            generalResultRevision = generalAnalysisRevision;
         if (scope === 'initial') {
            for (const beatmap of map.metadata.beatmaps) {
               difficultyResultRevisions.set(
                  JSON.stringify([beatmap.info.characteristic, beatmap.info.difficulty]),
                  difficultyAnalysisRevision,
               );
            }
         } else if (scope === 'selected') {
            const key = difficultyKey(selectionSnapshot);
            if (key) difficultyResultRevisions.set(key, difficultyAnalysisRevision);
         }
      } catch (error) {
         if (isAbortError(error) || !isCurrentAnalysis(loadId, runId, signal, phase)) return;
         if (!isFresh()) {
            restorePrevious();
            return;
         }
         setAnalysis({
            kind: 'error',
            loadId,
            runId,
            error:
               error instanceof Error
                  ? { name: error.name, message: error.message, stack: error.stack }
                  : { name: 'Error', message: String(error) },
         });
         throw error;
      }
   };
   const analysisRevisionFor = (scope: AnalysisQueueScope): number =>
      scope === 'general' ? generalAnalysisRevision : difficultyAnalysisRevision;
   const cachedAvailability = (): IAnalysisAvailability | null => {
      const current = analysis();
      if (current.kind === 'ready') return current.availability;
      if (current.kind === 'running') return current.previousAvailability;
      return null;
   };
   const taskIsCached = (scope: AnalysisQueueScope, selected: ISelectionState): boolean => {
      const availability = cachedAvailability();
      if (!availability) return false;
      if (scope === 'general')
         return availability.general && generalResultRevision === generalAnalysisRevision;
      const key = difficultyKey(selected);
      return (
         key !== null &&
         availability.difficulties.has(key) &&
         difficultyResultRevisions.get(key) === difficultyAnalysisRevision
      );
   };
   const analysisQueue = createAnalysisQueue({
      session,
      revisionFor: analysisRevisionFor,
      isCached: taskIsCached,
      run: ({ scope, map, loadId, signal, selection, isFresh }) =>
         runMapAnalysis(scope, map, loadId, signal, 'ready', undefined, selection, isFresh),
   });
   const invalidateAnalysis = (target: 'difficulty' | 'general' | 'all'): void => {
      if (target === 'difficulty' || target === 'all') difficultyAnalysisRevision++;
      if (target === 'general' || target === 'all') generalAnalysisRevision++;
   };
   const queueDifficultyAnalyses = (): void => {
      const current = session();
      if (current.kind !== 'ready') return;
      const selectedKey = difficultyKey({ ...selection });
      const beatmaps = current.map.metadata.beatmaps.toSorted((left, right) => {
         const leftKey = JSON.stringify([left.info.characteristic, left.info.difficulty]);
         const rightKey = JSON.stringify([right.info.characteristic, right.info.difficulty]);
         return Number(rightKey === selectedKey) - Number(leftKey === selectedKey);
      });
      for (const beatmap of beatmaps) {
         void analysisQueue
            .enqueue('selected', {
               characteristic: beatmap.info.characteristic,
               difficulty: beatmap.info.difficulty,
            })
            .catch(() => {});
      }
   };
   const queueGeneralAnalysis = (): void => {
      void analysisQueue.enqueue('general', { ...selection }).catch(() => {});
   };
   const invalidateAndQueue = (target: 'difficulty' | 'general' | 'all'): void => {
      invalidateAnalysis(target);
      if (target === 'difficulty' || target === 'all') queueDifficultyAnalyses();
      if (target === 'general' || target === 'all') queueGeneralAnalysis();
   };
   const prepareInitialAnalysis = (
      map: ILoadedMap,
      context: IInitialAnalysisContext,
   ): Promise<void> =>
      runMapAnalysis(
         'initial',
         map,
         context.loadId,
         context.signal,
         'loading',
         context.reportProgress,
      );
   const coordinator = new LoadCoordinator({
      getSettings: () => ({
         load: {
            audio: settings.load.audio,
            cover: settings.load.imageCover,
            contributor: settings.load.imageContributor,
         },
         parse: {
            sorting: settings.sorting,
            dataCheck: settings.dataCheck,
            dataError: settings.dataError,
            archiveSafetyChecks: settings.archiveSafetyChecks,
         },
         facts: { aprilFooled: settings.aprilFooled },
      }),
      workerClient: mapWorker,
      prepareAnalysis: prepareInitialAnalysis,
   });
   const unsubscribe = coordinator.subscribe((event) => {
      setSession(event.session);
      setStagedMedia(event.stagedMedia);
      if (event.session.kind === 'loading' && analysis().loadId !== event.session.id) {
         analysisQueue.cancel();
         difficultyResultRevisions.clear();
         generalResultRevision = -1;
         setAnalysis({ kind: 'idle', loadId: event.session.id });
      } else if (event.session.kind === 'idle') {
         analysisQueue.cancel();
         setAnalysis({ kind: 'idle', loadId: null });
         setSelectionStore({ characteristic: null, difficulty: null });
      }
   });

   createEffect(() => {
      const current = session();
      if (current.kind !== 'ready') return;
      const fallback = fallbackSelection(current.map.metadata.info, selection);
      const beatmap = selectedBeatmap(current.map, fallback);
      if (!beatmap) return;
      const key = selectionKey(current.id, fallback);
      if (!sameSelection(fallback, selection)) setSelectionStore(fallback);
      if (key === adjustedReadySelection) return;
      adjustedReadySelection = key;
      untrack(() => {
         setCheckParameters(adjustEffectiveBPMSnapshot(checkParameters(), beatmap));
      });
   });
   onMount(() => {
      void mapWorker.warmup().catch(() => {
         // Map loading retries worker initialization and reports actionable failures.
      });
      const query = new URLSearchParams(window.location.search);
      startupPreset = query.get('preset');
      const source = query.get('url')
         ? { kind: 'url' as const, url: query.get('url')! }
         : query.get('id')
           ? { kind: 'id' as const, id: query.get('id')! }
           : query.get('hash')
             ? { kind: 'hash' as const, hash: query.get('hash')! }
             : null;
      if (source) void value.load(source);
   });
   onCleanup(() => {
      analysisQueue.cancel();
      unsubscribe();
      coordinator.dispose();
   });

   const value: IAppContextValue = {
      settingsError,
      session,
      stagedMedia,
      analysis,
      checkParameters,
      checkPreset,
      settings,
      customChecks,
      selection,
      activeMainTab,
      activeCheckCategory,
      async load(source: MapSource): Promise<void> {
         try {
            await coordinator.load(source);
         } catch (error) {
            if (!isAbortError(error)) return;
         }
      },
      requestInformation: (request, signal) => mapWorker.information(request, signal),
      compareGameplay: (request, signal) => mapWorker.compareGameplay(request, signal),
      reset: () => coordinator.reset(),
      async runAnalysis(scope: 'selected' | 'all' | 'general'): Promise<void> {
         const current = session();
         if (current.kind !== 'ready')
            throw new Error('A loaded map is required before analysing.');
         if (scope === 'selected') return analysisQueue.enqueue('selected', { ...selection }, true);
         if (scope === 'general') return analysisQueue.enqueue('general', { ...selection }, true);
         await Promise.all(
            current.map.metadata.beatmaps.map((beatmap) =>
               analysisQueue.enqueue(
                  'selected',
                  {
                     characteristic: beatmap.info.characteristic,
                     difficulty: beatmap.info.difficulty,
                  },
                  true,
               ),
            ),
         );
      },
      updateSettings,
      setSelection(next: ISelectionState): void {
         const current = session();
         const normalized =
            current.kind === 'ready' ? fallbackSelection(current.map.metadata.info, next) : next;
         if (sameSelection(normalized, selection)) return;
         if (current.kind === 'ready') {
            const beatmap = selectedBeatmap(current.map, normalized);
            if (beatmap) {
               adjustedReadySelection = selectionKey(current.id, normalized);
               untrack(() => {
                  setCheckParameters(adjustEffectiveBPMSnapshot(checkParameters(), beatmap));
               });
            }
         }
         setSelectionStore(normalized);
      },
      setActiveMainTab(tab: MainTab): void {
         setActiveMainTabSignal(tab);
         if (settings.lastVisitedTab !== tab)
            updateSettings((current) => ({ ...current, lastVisitedTab: tab }));
      },
      setActiveCheckCategory,
      applyCheckPreset(preset: string): void {
         if (preset === checkPreset()) return;
         const input = resolvePresetInput(preset, customChecks());
         const current = session();
         const snapshot = adjustEffectiveBPMSnapshot(
            createParameterSnapshot(definitions, input),
            current.kind === 'ready' ? selectedBeatmap(current.map, selection) : undefined,
         );
         setCheckParameters(snapshot);
         setCheckPreset(preset);
         if (settings.checks.persistent) {
            updateSettings((current) => ({
               ...current,
               checks: { ...current.checks, preset },
            }));
         }
         invalidateAndQueue('all');
      },
      updateCheckParameter(checkId: string, key: string, value: JsonValue): void {
         const current = checkParameters();
         const params = current[checkId];
         if (!params || !(key in params))
            throw new Error(`Unknown parameter "${key}" for check "${checkId}".`);
         const updated = { ...params, [key]: value };
         if (checkId === 'effectiveBPM' && (key === 'ebpmThres' || key === 'ebpmsThres'))
            updated.adjustToBpm = false;
         setCheckParameters(
            createParameterSnapshot(definitions, {
               ...current,
               [checkId]: updated,
            }),
         );
         invalidateAndQueue(
            definitions.find((definition) => definition.id === checkId)?.category === 'general'
               ? 'general'
               : 'difficulty',
         );
      },
      resetCheckPreset(): void {
         const preset = checkPreset();
         const snapshot =
            preset === 'Custom'
               ? createDefaultParameterSnapshot(definitions)
               : createParameterSnapshot(definitions, resolvePresetInput(preset, customChecks()));
         const current = session();
         setCheckParameters(
            adjustEffectiveBPMSnapshot(
               snapshot,
               current.kind === 'ready' ? selectedBeatmap(current.map, selection) : undefined,
            ),
         );
         if (preset === 'Custom') preferences.saveCustomChecks({});
         invalidateAndQueue('all');
      },
      saveCustomChecks(): void {
         preferences.saveCustomChecks(checkParameters());
      },
      clearSettings: preferences.clearSettings,
   };
   return <AppContext.Provider value={value}>{props.children}</AppContext.Provider>;
}

export function useApp(): IAppContextValue {
   const context = useContext(AppContext);
   if (!context) throw new Error('useApp must be called below AppProvider.');
   return context;
}
