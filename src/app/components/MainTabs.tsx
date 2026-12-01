import { createSignal, For, lazy, onCleanup, Show, Suspense } from 'solid-js';
import buttonsStyles from './Buttons.module.scss';
import panelStyles from './Panel.module.scss';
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
const ChecksPanel = lazy(() =>
   import('../features/checks/ChecksPanel.tsx').then((module) => ({
      default: module.ChecksPanel,
   })),
);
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
   { id: 'info', label: 'Information', icon: 'info', component: InformationPanel },
   { id: 'checks', label: 'Checks', icon: 'fact-check', component: ChecksPanel },
   { id: 'stats', label: 'Stats', icon: 'query-stats', component: StatsPanel },
   { id: 'compare', label: 'Compare', icon: 'compare', component: ComparePanel },
   { id: 'settings', label: 'Settings', icon: 'settings', component: SettingsPanel },
] as const;
type Tab = (typeof tabs)[number];

export function MainTabs() {
   const app = useApp();
   const [loadedTabs, setLoadedTabs] = createSignal<ReadonlySet<MainTab>>(
      new Set([app.activeMainTab()]),
   );
   const [pendingTab, setPendingTab] = createSignal<Tab | null>(null);
   const [failedTab, setFailedTab] = createSignal<Tab | null>(null);
   let navigationRequest = 0;
   onCleanup(() => navigationRequest++);
   const activateTab = async (tab: Tab) => {
      const request = ++navigationRequest;
      setFailedTab(null);
      setPendingTab(null);
      if (!loadedTabs().has(tab.id)) {
         setPendingTab(tab);
         try {
            await tab.component.preload();
         } catch {
            if (request === navigationRequest) {
               setPendingTab(null);
               setFailedTab(tab);
            }
            return;
         }
      }
      if (request !== navigationRequest) return;
      setPendingTab(null);
      if (!loadedTabs().has(tab.id)) setLoadedTabs((loaded) => new Set([...loaded, tab.id]));
      app.setActiveMainTab(tab.id);
   };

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
                           tabIndex={app.activeMainTab() === tab.id ? 0 : -1}
                           onClick={() => activateTab(tab)}
                        >
                           <Icon name={tab.icon} />
                           <span>{tab.label}</span>
                        </button>
                     )}
                  </For>
               </div>
            </div>
         </nav>
         <Show when={pendingTab()}>
            {(tab) => (
               <div class="visually-hidden" role="status">
                  Loading {tab().label}…
               </div>
            )}
         </Show>
         <Show when={failedTab()}>
            {(tab) => (
               <div class={panelStyles.panel} role="alert">
                  <p>Could not load {tab().label}. You can continue using the current tab.</p>
                  <p>Reload the application to try again. You will need to load your map again.</p>
                  <button
                     class={buttonsStyles['action-button']}
                     type="button"
                     onClick={() => window.location.reload()}
                  >
                     Reload application
                  </button>
               </div>
            )}
         </Show>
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
                     <Suspense
                        fallback={
                           <div class="visually-hidden" role="status">
                              Loading {tab.label}...
                           </div>
                        }
                     >
                        <tab.component />
                     </Suspense>
                  </Show>
               </div>
            )}
         </For>
      </div>
   );
}
