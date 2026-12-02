import {
   createEffect,
   createSignal,
   ErrorBoundary,
   For,
   lazy,
   onCleanup,
   Show,
   Suspense,
} from 'solid-js';
import buttonsStyles from './Buttons.module.scss';
import panelStyles from './Panel.module.scss';
import panelStatusStyles from './PanelStatus.module.scss';
import tabsStyles from './Tabs.module.scss';
import mainTabsStyles from './MainTabs.module.scss';
import { useApp } from '../context.tsx';
import type { MainTab } from '../state.ts';
import { Icon } from './Icon.tsx';
import { MapSelection } from './MapSelection.tsx';
import { handleTabListKeyDown } from './tabKeyboard.ts';

const InformationPanel = lazy(() =>
   import('../features/information/InformationPanel.tsx').then((module) => ({
      default: module.InformationPanel,
   })),
);
const loadChecksPanel = () =>
   import('../features/checks/ChecksPanel.tsx').then((module) => ({
      default: module.ChecksPanel,
   }));
const ChecksPanel = lazy(loadChecksPanel);
const StatsPanel = lazy(() =>
   import('../features/stats/StatsPanel.tsx').then((module) => ({ default: module.StatsPanel })),
);
const SettingsPanel = lazy(() =>
   import('../features/settings/SettingsPanel.tsx').then((module) => ({
      default: module.SettingsPanel,
   })),
);
const ComparePanel = lazy(() =>
   import('../features/compare/ComparePanel.tsx').then((module) => ({
      default: module.ComparePanel,
   })),
);

const tabs = [
   {
      id: 'info',
      label: 'Information',
      shortLabel: 'Info',
      icon: 'info',
      component: InformationPanel,
   },
   { id: 'checks', label: 'Checks', icon: 'fact-check', component: ChecksPanel },
   { id: 'stats', label: 'Stats', icon: 'query-stats', component: StatsPanel },
   { id: 'compare', label: 'Compare', icon: 'compare', component: ComparePanel },
   { id: 'settings', label: 'Settings', icon: 'settings', component: SettingsPanel },
] as const;
type Tab = (typeof tabs)[number];
type TabNavigation =
   | { readonly kind: 'idle' }
   | { readonly kind: 'loading'; readonly tab: Tab }
   | { readonly kind: 'failed'; readonly tab: Tab };

const idleNavigation: TabNavigation = { kind: 'idle' };

function PanelLoadFailure(props: { tab: Tab }) {
   return (
      <div
         class={`${panelStyles.panel} ${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']} ${mainTabsStyles['load-error']}`}
         role="alert"
      >
         <p>Could not load {props.tab.label}.</p>
         <p>Reload the application to try again. You will need to load your map again.</p>
         <button
            class={buttonsStyles['action-button']}
            type="button"
            onClick={() => window.location.reload()}
         >
            Reload application
         </button>
      </div>
   );
}

export function MainTabs() {
   const app = useApp();
   const [loadedTabs, setLoadedTabs] = createSignal<ReadonlySet<MainTab>>(
      new Set([app.activeMainTab()]),
   );
   const [navigation, setNavigation] = createSignal<TabNavigation>(idleNavigation);
   const navigationTab = (kind: 'loading' | 'failed') => {
      const current = navigation();
      return current.kind === kind ? current.tab : null;
   };
   let navigationRequest = 0;
   onCleanup(() => navigationRequest++);
   const activateTab = async (tab: Tab) => {
      const request = ++navigationRequest;
      setNavigation(idleNavigation);
      if (!loadedTabs().has(tab.id)) {
         setNavigation({ kind: 'loading', tab });
         try {
            await tab.component.preload();
         } catch {
            if (request === navigationRequest) setNavigation({ kind: 'failed', tab });
            return;
         }
      }
      if (request !== navigationRequest) return;
      setNavigation(idleNavigation);
      if (!loadedTabs().has(tab.id)) setLoadedTabs((loaded) => new Set([...loaded, tab.id]));
      app.setActiveMainTab(tab.id);
   };
   // Metadata is published after archive preparation, while media and analysis can still be
   // pending. Keep speculative loading separate from tab navigation, which reports errors.
   let checksWarmupStarted = false;
   createEffect(() => {
      if (checksWarmupStarted) return;
      const session = app.session();
      if (session.kind !== 'loading' || !session.metadata) return;
      checksWarmupStarted = true;
      void loadChecksPanel().catch(() => {
         // Warmup is speculative; the tab handles any failure when it is opened.
      });
   });

   return (
      <div class={`${tabsStyles.tabs__container} ${mainTabsStyles['main-tabs']}`}>
         <nav
            class={`${tabsStyles.tabs__nav} ${mainTabsStyles.topbar}`}
            aria-label="Main sections"
            role="tablist"
            onKeyDown={handleTabListKeyDown}
         >
            <div class={mainTabsStyles.topbar__inner}>
               <div class={mainTabsStyles['primary-nav']}>
                  <For each={tabs}>
                     {(tab) => (
                        <button
                           class={`${tabsStyles.tabs__label} ${tabsStyles['tabs__label-block']} ${mainTabsStyles['nav-item']} unselectable`}
                           id={`tabs__${tab.id}`}
                           type="button"
                           role="tab"
                           aria-selected={app.activeMainTab() === tab.id}
                           aria-controls={`panel__${tab.id}`}
                           aria-label={'shortLabel' in tab ? tab.label : undefined}
                           tabIndex={app.activeMainTab() === tab.id ? 0 : -1}
                           onClick={() => activateTab(tab)}
                        >
                           <Icon name={tab.icon} />
                           <span
                              class={
                                 'shortLabel' in tab ? mainTabsStyles['nav-label-full'] : undefined
                              }
                           >
                              {tab.label}
                           </span>
                           {'shortLabel' in tab && (
                              <span class={mainTabsStyles['nav-label-short']} aria-hidden="true">
                                 {tab.shortLabel}
                              </span>
                           )}
                        </button>
                     )}
                  </For>
               </div>
            </div>
         </nav>
         <Show when={navigationTab('loading')}>
            {(tab) => (
               <div class="visually-hidden" role="status">
                  Loading {tab().label}…
               </div>
            )}
         </Show>
         <Show when={navigationTab('failed')}>{(tab) => <PanelLoadFailure tab={tab()} />}</Show>
         <Show when={app.activeMainTab() !== 'compare'}>
            <MapSelection />
         </Show>
         <For each={tabs}>
            {(tab) => (
               <div
                  class={tabsStyles.tabs__tab}
                  id={`panel__${tab.id}`}
                  role="tabpanel"
                  aria-labelledby={`tabs__${tab.id}`}
                  hidden={app.activeMainTab() !== tab.id}
               >
                  <Show when={loadedTabs().has(tab.id)}>
                     <ErrorBoundary
                        fallback={(error) => {
                           console.error(`Could not load ${tab.label}.`, error);
                           return <PanelLoadFailure tab={tab} />;
                        }}
                     >
                        <Suspense
                           fallback={
                              <div class="visually-hidden" role="status">
                                 Loading {tab.label}...
                              </div>
                           }
                        >
                           <tab.component />
                        </Suspense>
                     </ErrorBoundary>
                  </Show>
               </div>
            )}
         </For>
      </div>
   );
}
