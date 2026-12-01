import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import { checkDefinitions } from '../../../checks/definitions.ts';
import type { ControlSpec, IToggleControlSpec } from '../../../types/checks/contracts.ts';
import { useApp } from '../../context.tsx';
import { Icon } from '../../components/Icon.tsx';
import { createBookmarkSet, downloadBookmarkSet, randomBookmarkColor } from './bookmark.ts';
import { CheckControl } from './CheckControls.tsx';
import checkControlsStyles from './CheckControls.module.scss';
import { OutputBox } from './CheckResults.tsx';
import { selectedBeatmap } from './selectedBeatmap.ts';
import { isCheckVisibleInUi } from './visibility.ts';
import { handleTabListKeyDown } from '../../components/tabKeyboard.ts';
import checksPanelStyles from './ChecksPanel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';
import tabsStyles from '../../components/Tabs.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';

const PRESETS = ['Default', 'Beginner', 'ScoreSaber', 'BeatLeader', 'Custom'] as const;
const DIFFICULTY_COLORS: Readonly<Record<string, string>> = Object.freeze({
   Easy: '3cb472',
   Normal: '57b0f4',
   Hard: 'ff6347',
   Expert: 'c02a43',
   ExpertPlus: '8f48db',
});
const CATEGORIES = [
   ['note', 'Note'],
   ['obstacle', 'Obstacle'],
   ['event', 'Event'],
   ['other', 'Other'],
   ['general', 'General'],
] as const;
const CATEGORY_TABS = [['all', 'All'], ...CATEGORIES] as const;
const CATEGORY_LABELS = Object.fromEntries(CATEGORIES) as Readonly<Record<string, string>>;
type CheckSort = 'default' | 'title-ascending' | 'title-descending';
type CheckSettingsVisibility = 'unopened' | 'hidden' | 'visible';

function findEnableControl(controls: readonly ControlSpec[]): IToggleControlSpec | undefined {
   for (const control of controls) {
      if (control.type === 'toggle' && control.key === 'enabled') return control;
      if (control.type === 'group') {
         const nested = findEnableControl(control.controls);
         if (nested) return nested;
      }
   }
   return undefined;
}

function withoutEnableControl(controls: readonly ControlSpec[]): readonly ControlSpec[] {
   const result: ControlSpec[] = [];
   for (const control of controls) {
      if (control.type === 'toggle' && control.key === 'enabled') continue;
      if (control.type !== 'group') {
         result.push(control);
         continue;
      }
      const nested = withoutEnableControl(control.controls);
      if (nested.length) result.push({ ...control, controls: nested });
   }
   return result;
}

export function ChecksPanel() {
   const app = useApp();
   const [actionError, setActionError] = createSignal<string | null>(null);
   const [exporting, setExporting] = createSignal(false);
   let disposed = false;
   onCleanup(() => (disposed = true));
   const compactViewport = window.matchMedia('(max-width: 760px)');
   const [settingsVisibility, setSettingsVisibility] = createSignal<CheckSettingsVisibility>(
      compactViewport.matches ? 'unopened' : 'visible',
   );
   const settingsVisible = () => settingsVisibility() === 'visible';
   // After the first reveal, collapse keeps the controls mounted to retain drafts.
   const settingsOpened = createMemo(() => settingsVisibility() !== 'unopened');
   const revealSettingsOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) setSettingsVisibility('visible');
   };
   compactViewport.addEventListener('change', revealSettingsOnDesktop);
   onCleanup(() => compactViewport.removeEventListener('change', revealSettingsOnDesktop));
   const [checkSearch, setCheckSearch] = createSignal('');
   const [checkSort, setCheckSort] = createSignal<CheckSort>('default');
   const visibleDefinitions = createMemo(() => {
      if (!settingsOpened()) return [];
      const category = app.activeCheckCategory();
      const query = checkSearch().trim().toLocaleLowerCase();
      const definitions = checkDefinitions.filter(
         (definition) =>
            isCheckVisibleInUi(definition.id) &&
            (category === 'all' || definition.category === category) &&
            (!query ||
               definition.title.toLocaleLowerCase().includes(query) ||
               definition.description.toLocaleLowerCase().includes(query) ||
               definition.id.toLocaleLowerCase().includes(query)),
      );
      const sort = checkSort();
      return definitions.toSorted((left, right) => {
         if (sort === 'title-ascending') return left.title.localeCompare(right.title);
         if (sort === 'title-descending') return right.title.localeCompare(left.title);
         return left.order.input - right.order.input;
      });
   });
   const run = (scope: 'selected' | 'general') => {
      setActionError(null);
      void app
         .runAnalysis(scope)
         .catch((error: unknown) =>
            setActionError(error instanceof Error ? error.message : String(error)),
         );
   };
   const exportBookmarks = async () => {
      if (exporting()) return;
      const beatmap = selectedBeatmap(app);
      const session = app.session();
      if (!beatmap || session.kind !== 'ready') return;
      setActionError(null);
      setExporting(true);
      try {
         let parameters: ReturnType<typeof app.checkParameters>;
         do {
            parameters = app.checkParameters();
            await app.runAnalysis('selected');
            const currentSession = app.session();
            if (disposed || currentSession.kind !== 'ready' || currentSession.id !== session.id)
               return;
            if (selectedBeatmap(app) !== beatmap)
               throw new Error(
                  'The selected difficulty changed. Export again for the new selection.',
               );
            // A run invalidated by edits resolves without publishing its results.
         } while (parameters !== app.checkParameters());

         const current = app.analysis();
         const snapshot =
            current.kind === 'ready'
               ? current.results
               : current.kind === 'running'
                 ? current.previous
                 : null;
         const results = snapshot?.difficulties.find(
            (difficulty) =>
               difficulty.characteristic === beatmap.info.characteristic &&
               difficulty.difficulty === beatmap.info.difficulty,
         )?.results;
         if (!results) throw new Error('No current results are available. Retry the export.');
         const characteristic = beatmap.info.characteristic;
         const difficulty = beatmap.info.difficulty;
         downloadBookmarkSet(
            createBookmarkSet(
               results,
               characteristic,
               difficulty,
               DIFFICULTY_COLORS[difficulty] ?? randomBookmarkColor(),
            ),
         );
      } catch (error) {
         if (!disposed && app.session() === session)
            setActionError(error instanceof Error ? error.message : String(error));
      } finally {
         setExporting(false);
      }
   };
   return (
      <section class={checksPanelStyles.checks} aria-labelledby="checks-heading">
         <h2 class="visually-hidden" id="checks-heading">
            Checks
         </h2>
         <div class={checksPanelStyles.checks__toolbar}>
            <button
               class={`${checksPanelStyles['checks__settings-toggle']} ${buttonsStyles['action-button']}`}
               type="button"
               aria-expanded={settingsVisible()}
               aria-controls="checks-settings"
               onClick={() => setSettingsVisibility(settingsVisible() ? 'hidden' : 'visible')}
            >
               <Icon name="tune" />
               <span>Settings</span>
            </button>
            <label class={checksPanelStyles['checks__preset-field']} for="checks__preset">
               <span>Preset</span>
               <select
                  class={checksPanelStyles.checks__preset}
                  id="checks__preset"
                  value={app.checkPreset()}
                  onChange={(event) => app.applyCheckPreset(event.currentTarget.value)}
               >
                  <For each={PRESETS}>{(preset) => <option value={preset}>{preset}</option>}</For>
               </select>
            </label>
            <button
               class={buttonsStyles['action-button']}
               type="button"
               onClick={() => app.resetCheckPreset()}
            >
               Reset
            </button>
            <button
               class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
               type="button"
               disabled={app.checkPreset() !== 'Custom'}
               onClick={() => app.saveCustomChecks()}
            >
               Save
            </button>
         </div>
         <Show when={actionError()}>
            {(error) => (
               <div
                  class={`${checksPanelStyles['checks__action-error']} ${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                  role="alert"
               >
                  {`ERROR: ${error()}`}
               </div>
            )}
         </Show>
         <Show when={app.analysis().kind === 'running'}>
            <span class="visually-hidden" role="status">
               Analysis running.
            </span>
         </Show>
         <Show when={app.analysis().kind === 'ready'}>
            <span class="visually-hidden" role="status">
               Analysis complete.
            </span>
         </Show>
         <div
            class={checksPanelStyles.checks__layout}
            classList={{
               [checksPanelStyles['checks__layout--settings-hidden']]: !settingsVisible(),
            }}
         >
            <section
               class={checksPanelStyles.checks__settings}
               id="checks-settings"
               aria-label="Check settings"
               hidden={!settingsVisible()}
            >
               <Show when={settingsOpened()}>
                  <nav
                     class={`${tabsStyles.tabs__nav} ${checksPanelStyles['checks__category-tabs']}`}
                     aria-label="Check categories"
                     role="tablist"
                     onKeyDown={handleTabListKeyDown}
                  >
                     <For each={CATEGORY_TABS}>
                        {([category, label]) => (
                           <button
                              class={`${tabsStyles.tabs__label} ${tabsStyles['tabs__label-text']} ${checksPanelStyles['checks__category-tab']} unselectable`}
                              id={`tabs__${category}`}
                              type="button"
                              role="tab"
                              aria-selected={app.activeCheckCategory() === category}
                              aria-controls="panel__checks-settings"
                              tabIndex={app.activeCheckCategory() === category ? 0 : -1}
                              onClick={() => app.setActiveCheckCategory(category)}
                           >
                              {label}
                           </button>
                        )}
                     </For>
                  </nav>
                  <div class={checksPanelStyles['checks__settings-tools']}>
                     <label class={checksPanelStyles['checks__search-field']} for="checks__search">
                        <span>Search</span>
                        <input
                           id="checks__search"
                           type="search"
                           placeholder="Search checks"
                           value={checkSearch()}
                           onInput={(event) => setCheckSearch(event.currentTarget.value)}
                        />
                     </label>
                     <label class={checksPanelStyles['checks__sort-field']} for="checks__sort">
                        <span>Sort</span>
                        <select
                           id="checks__sort"
                           value={checkSort()}
                           onChange={(event) =>
                              setCheckSort(event.currentTarget.value as CheckSort)
                           }
                        >
                           <option value="default">Default</option>
                           <option value="title-ascending">Name: A-Z</option>
                           <option value="title-descending">Name: Z-A</option>
                        </select>
                     </label>
                  </div>
                  <div
                     class={`${tabsStyles.tabs__tab} ${checksPanelStyles['checks__category-panel']}`}
                     data-category={app.activeCheckCategory()}
                     id="panel__checks-settings"
                     role="tabpanel"
                     aria-labelledby={`tabs__${app.activeCheckCategory()}`}
                  >
                     <div class="visually-hidden" aria-live="polite">
                        {`${visibleDefinitions().length} checks shown.`}
                     </div>
                     <For
                        each={visibleDefinitions()}
                        fallback={
                           <p class={checksPanelStyles.checks__empty}>
                              No checks match your search.
                           </p>
                        }
                     >
                        {(definition) => (
                           <div
                              class={checkControlsStyles.checks__control}
                              data-check-id={definition.id}
                           >
                              <div class={checkControlsStyles['checks__control-title-row']}>
                                 <div class={checkControlsStyles['checks__control-heading']}>
                                    <h3 id={`checks__control-title-${definition.id}`}>
                                       {definition.title}
                                    </h3>
                                    <Show when={app.activeCheckCategory() === 'all'}>
                                       <span class={checkControlsStyles['checks__category-label']}>
                                          {CATEGORY_LABELS[definition.category]}
                                       </span>
                                    </Show>
                                 </div>
                                 <Show when={findEnableControl(definition.controls)}>
                                    {(control) => (
                                       <div
                                          class={`${checkControlsStyles['checks__control-part']} ${checkControlsStyles['checks__control-part--toggle']}`}
                                       >
                                          <CheckControl
                                             definition={definition}
                                             control={control()}
                                          />
                                       </div>
                                    )}
                                 </Show>
                              </div>
                              <div class={checkControlsStyles['checks__control-copy']}>
                                 <p>{definition.description}</p>
                              </div>
                              <div class={checkControlsStyles['checks__control-fields']}>
                                 <For each={withoutEnableControl(definition.controls)}>
                                    {(control) => (
                                       <div
                                          class={`${checkControlsStyles['checks__control-part']} ${checkControlsStyles[`checks__control-part--${control.type}`] ?? ''}`}
                                       >
                                          <CheckControl definition={definition} control={control} />
                                       </div>
                                    )}
                                 </For>
                              </div>
                           </div>
                        )}
                     </For>
                  </div>
               </Show>
            </section>
            <Show
               when={app.session().kind === 'ready'}
               fallback={
                  <Show when={app.session().kind !== 'loading'}>
                     <section
                        class={checksPanelStyles.checks__results}
                        aria-label="Analysis results"
                     >
                        <p class={panelStatusStyles['panel-status']} role="status">
                           Load a map to run checks.
                        </p>
                     </section>
                  </Show>
               }
            >
               <section class={checksPanelStyles.checks__results} aria-label="Analysis results">
                  <section
                     class={checksPanelStyles['checks__result-section']}
                     aria-labelledby="checks__difficulty-results-title"
                  >
                     <div class={checksPanelStyles['checks__result-heading']}>
                        <div>
                           <strong id="checks__difficulty-results-title">
                              Per Difficulty Results
                           </strong>
                        </div>
                        <button
                           class={`${checksPanelStyles.checks__refresh} ${buttonsStyles['action-button']}`}
                           type="button"
                           aria-label="Refresh per-difficulty results"
                           title="Refresh per-difficulty results"
                           onClick={() => run('selected')}
                        >
                           <Icon name="refresh" />
                        </button>
                     </div>
                     <OutputBox general={false} />
                  </section>
                  <section
                     class={checksPanelStyles['checks__result-section']}
                     aria-labelledby="checks__general-results-title"
                  >
                     <div class={checksPanelStyles['checks__result-heading']}>
                        <div>
                           <strong id="checks__general-results-title">General results</strong>
                        </div>
                        <button
                           class={`${checksPanelStyles.checks__refresh} ${buttonsStyles['action-button']}`}
                           type="button"
                           aria-label="Refresh general results"
                           title="Refresh general results"
                           onClick={() => run('general')}
                        >
                           <Icon name="refresh" />
                        </button>
                     </div>
                     <OutputBox general />
                  </section>
                  <div
                     class={checksPanelStyles.checks__export}
                     aria-labelledby="checks__export-title"
                  >
                     <div class={checksPanelStyles['checks__export-heading']}>
                        <strong id="checks__export-title">
                           Export to Official Editor Bookmark
                        </strong>
                        <input
                           class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
                           type="button"
                           value={exporting() ? 'Exporting…' : 'Selected'}
                           aria-label="Export selected results to Official Editor bookmark"
                           aria-busy={exporting()}
                           disabled={exporting() || !selectedBeatmap(app)}
                           onClick={exportBookmarks}
                        />
                     </div>
                     <p>Copy file to "/CustomLevels/BEATMAP_PATH/Bookmarks"</p>
                     <p>Create Bookmarks folder if does not exist.</p>
                  </div>
                  <aside
                     class={checksPanelStyles.checks__guidance}
                     aria-labelledby="checks__guidance-title"
                  >
                     <span class={checksPanelStyles['checks__guidance-icon']} aria-hidden="true">
                        <Icon name="info" class={checksPanelStyles['checks__guidance-glyph']} />
                     </span>
                     <div>
                        <strong id="checks__guidance-title">How to read these results</strong>
                        <p>
                           Check results are indicators, not requirements for playability. A map can
                           be playable without resolving every result. Use each result to identify
                           possible problems.
                        </p>
                     </div>
                  </aside>
               </section>
            </Show>
         </div>
      </section>
   );
}
