import {
   createContext,
   createEffect,
   createSignal,
   on,
   onCleanup,
   onMount,
   useContext,
   type ParentProps,
} from 'solid-js';
import { createStore } from 'solid-js/store';
import { LoadCoordinator } from '../core/load/coordinator.ts';
import type { LoadSession, MapSource, IStagedMedia } from '../core/load/contracts.ts';
import type { IGameplayDiff, IGameplayDiffRequest } from '../types/gameplayDiff.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';
import type { ICheckParameterSnapshot, JsonValue } from '../types/checks/contracts.ts';
import type { ISettingsProps } from '../types/settings.ts';
import { MapWorkerClient } from '../worker/client.ts';
import { createMapAnalysis } from './mapAnalysis.ts';
import { fallbackSelection, sameSelection } from './selection.ts';
import { createAppSettings } from './settings.ts';
import type { IAppLoadState, CheckCategory, MainTab, ISelectionState } from './state.ts';

interface IAppContextValue extends IAppLoadState {
   readonly settings: ISettingsProps;
   readonly settingsError: () => string | null;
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
   acknowledgeAprilFools(): void;
   resetCheckPreset(): void;
   saveCustomChecks(): void;
   clearSettings(): boolean;
}

const AppContext = createContext<IAppContextValue>();

export function AppProvider(props: ParentProps) {
   const preferences = createAppSettings();
   const { settings, settingsError, updateSettings } = preferences;
   const [selection, setSelectionStore] = createStore<ISelectionState>({
      characteristic: null,
      difficulty: null,
   });
   const [session, setSession] = createSignal<LoadSession>({ kind: 'idle' });
   const [stagedMedia, setStagedMedia] = createSignal<IStagedMedia | null>(null);
   const [activeMainTab, setActiveMainTabSignal] = createSignal<MainTab>(
      settings.show === 'lastVisited' ? settings.lastVisitedTab : settings.show,
   );
   const [activeCheckCategory, setActiveCheckCategory] = createSignal<CheckCategory>('all');
   const worker = new MapWorkerClient();
   const { prepareInitial, sessionChanged, selectionChanged, applyUrlPreset, ...checks } =
      createMapAnalysis({ session, selection, worker, preferences });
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
      }),
      workerClient: worker,
      prepareAnalysis: prepareInitial,
   });
   const unsubscribe = coordinator.subscribe((event) => {
      setSession(event.session);
      setStagedMedia(event.stagedMedia);
      sessionChanged(event.session);
      if (event.session.kind === 'idle')
         setSelectionStore({ characteristic: null, difficulty: null });
   });

   const setSelection = (next: ISelectionState): void => {
      const current = session();
      const selected =
         current.kind === 'ready' ? fallbackSelection(current.map.metadata.info, next) : next;
      selectionChanged(selected);
      if (!sameSelection(selected, selection)) setSelectionStore(selected);
   };
   createEffect(
      on(session, (current) => {
         if (current.kind === 'ready') setSelection(selection);
      }),
   );

   const load = async (source: MapSource): Promise<void> => {
      try {
         await coordinator.load(source);
      } catch {
         // The coordinator owns load errors and publishes them through session.
      }
   };
   onMount(() => {
      void worker.warmup().catch(() => {
         // Map loading retries worker initialization and reports actionable failures.
      });
      const query = new URLSearchParams(window.location.search);
      applyUrlPreset(query.get('preset'));
      const url = query.get('url');
      const id = query.get('id');
      const hash = query.get('hash');
      if (url) void load({ kind: 'url', url });
      else if (id) void load({ kind: 'id', id });
      else if (hash) void load({ kind: 'hash', hash });
   });
   onCleanup(() => {
      unsubscribe();
      coordinator.dispose();
   });

   const value: IAppContextValue = {
      ...checks,
      session,
      stagedMedia,
      settings,
      settingsError,
      selection,
      activeMainTab,
      activeCheckCategory,
      load,
      reset: () => coordinator.reset(),
      requestInformation: (request, signal) => worker.information(request, signal),
      compareGameplay: (request, signal) => worker.compareGameplay(request, signal),
      updateSettings,
      setSelection,
      setActiveMainTab(tab: MainTab): void {
         setActiveMainTabSignal(tab);
         if (settings.lastVisitedTab !== tab)
            updateSettings((current) => ({ ...current, lastVisitedTab: tab }));
      },
      setActiveCheckCategory,
      clearSettings: preferences.clearSettings,
   };
   return <AppContext.Provider value={value}>{props.children}</AppContext.Provider>;
}

export function useApp(): IAppContextValue {
   const context = useContext(AppContext);
   if (!context) throw new Error('useApp must be called below AppProvider.');
   return context;
}
