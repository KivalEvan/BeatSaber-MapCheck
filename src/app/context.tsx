import {
   createContext,
   createSignal,
   createStore,
   onCleanup,
   onSettled,
   useContext,
   type ParentProps,
} from 'solid-js';
import { LoadCoordinator } from '../core/load/coordinator.ts';
import type { LoadSession, MapSource, IStagedMedia } from '../core/load/contracts.ts';
import type { IGameplayDiff, IGameplayDiffRequest } from '../types/gameplayDiff.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';
import type { ICheckParameterSnapshot, JsonValue } from '../types/checks/contracts.ts';
import type { ISettingsProps } from '../types/settings.ts';
import { MapWorkerClient } from '../worker/client.ts';
import { createMapAnalysis } from './mapAnalysis.ts';
import { fallbackSelection, sameSelection } from './selection.ts';
import { createAppSettings, mapParseOptions } from './settings.ts';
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
   let currentSelection: ISelectionState = {
      characteristic: null,
      difficulty: null,
   };
   const [selection, setSelectionStore] = createStore({ ...currentSelection });
   const [session, setSession] = createSignal<LoadSession>({ kind: 'idle' });
   const [stagedMedia, setStagedMedia] = createSignal<IStagedMedia | null>(null);
   const { show, lastVisitedTab } = preferences.currentSettings();
   const [activeMainTab, setActiveMainTabSignal] = createSignal<MainTab>(
      show === 'lastVisited' ? lastVisitedTab : show,
   );
   const [activeCheckCategory, setActiveCheckCategory] = createSignal<CheckCategory>('all');
   const worker = new MapWorkerClient();
   const { prepareInitial, sessionChanged, selectionChanged, applyUrlPreset, ...checks } =
      createMapAnalysis({ currentSelection: () => currentSelection, worker, preferences });
   const coordinator = new LoadCoordinator({
      getSettings: () => {
         const settings = preferences.currentSettings();
         return {
            load: {
               audio: settings.load.audio,
               cover: settings.load.imageCover,
               contributor: settings.load.imageContributor,
            },
            parse: mapParseOptions(settings),
         };
      },
      workerClient: worker,
      prepareAnalysis: prepareInitial,
   });
   const updateSelection = (next: ISelectionState, current: LoadSession): void => {
      const selected =
         current.kind === 'ready' ? fallbackSelection(current.map.metadata.info, next) : next;
      selectionChanged(selected);
      if (sameSelection(selected, currentSelection)) return;
      currentSelection = selected;
      setSelectionStore(() => selected);
   };

   const load = async (source: MapSource): Promise<void> => {
      try {
         await coordinator.load(source);
      } catch {
         // The coordinator owns load errors and publishes them through session.
      }
   };
   function warmWorker() {
      void worker.warmup().catch(() => {
         // Map loading retries worker initialization and reports actionable failures.
      });
   }
   onSettled(() => {
      const unsubscribe = coordinator.subscribe((event) => {
         setSession(event.session);
         setStagedMedia(event.stagedMedia);
         sessionChanged(event.session);
         if (event.session.kind === 'idle')
            updateSelection({ characteristic: null, difficulty: null }, event.session);
         else if (event.session.kind === 'ready') updateSelection(currentSelection, event.session);
      });

      warmWorker();
      const query = new URLSearchParams(window.location.search);
      applyUrlPreset(query.get('preset'));
      const url = query.get('url');
      const id = query.get('id');
      const hash = query.get('hash');
      if (url) void load({ kind: 'url', url });
      else if (id) void load({ kind: 'id', id });
      else if (hash) void load({ kind: 'hash', hash });
      return unsubscribe;
   });
   onCleanup(() => coordinator.dispose());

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
      reset() {
         coordinator.reset();
         warmWorker();
      },
      requestInformation: (request, signal) => worker.information(request, signal),
      compareGameplay: (request, signal) => worker.compareGameplay(request, signal),
      updateSettings,
      setSelection: (next) => updateSelection(next, session()),
      setActiveMainTab(tab: MainTab): void {
         setActiveMainTabSignal(tab);
         if (preferences.currentSettings().lastVisitedTab !== tab)
            updateSettings((current) => ({ ...current, lastVisitedTab: tab }));
      },
      setActiveCheckCategory,
      clearSettings: preferences.clearSettings,
   };
   return <AppContext value={value}>{props.children}</AppContext>;
}

export function useApp(): IAppContextValue {
   const context = useContext(AppContext);
   if (!context) throw new Error('useApp must be called below AppProvider.');
   return context;
}
