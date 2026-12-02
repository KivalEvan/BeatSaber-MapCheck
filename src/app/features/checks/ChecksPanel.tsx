import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import { checkDefinitions, getCheckDefinition } from '../../../checks/definitions.ts';
import type { ControlSpec, IToggleControlSpec } from '../../../types/checks/contracts.ts';
import type { ILoadSessionReady } from '../../../core/load/contracts.ts';
import type { IBeatmapCounts } from '../../../worker/protocol.ts';
import { useApp } from '../../context.tsx';
import { Icon } from '../../components/Icon.tsx';
import { createBookmarkSet, downloadBookmarkSet, randomBookmarkColor } from './bookmark.ts';
import { CheckControl, checkControlId, controlPartClass } from './CheckControls.tsx';
import checkControlsStyles from './CheckControls.module.scss';
import { OutputBox } from './CheckResults.tsx';
import { selectedBeatmap } from './selectedBeatmap.ts';
import { isCheckVisibleInUi } from './visibility.ts';
import { handleTabListKeyDown } from '../../components/tabKeyboard.ts';
import checksPanelStyles from './ChecksPanel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';
import tabsStyles from '../../components/Tabs.module.scss';
import panelStyles from '../../components/Panel.module.scss';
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

function splitControls(controls: readonly ControlSpec[]) {
   let enableControl: IToggleControlSpec | undefined;
   const fieldsWithoutEnable = (entries: readonly ControlSpec[]): ControlSpec[] => {
      const fields: ControlSpec[] = [];
      for (const control of entries) {
         if (control.type === 'toggle' && control.key === 'enabled') {
            enableControl ??= control;
         } else if (control.type === 'group') {
            const nested = fieldsWithoutEnable(control.controls);
            if (nested.length) fields.push({ ...control, controls: nested });
         } else {
            fields.push(control);
         }
      }
      return fields;
   };
   const fields = fieldsWithoutEnable(controls);
   return { enableControl, fields };
}

function matchesQuery(definition: (typeof checkDefinitions)[number], query: string): boolean {
   return (
      !query ||
      definition.title.toLocaleLowerCase().includes(query) ||
      definition.description.toLocaleLowerCase().includes(query) ||
      definition.id.toLocaleLowerCase().includes(query)
   );
}

function GuidanceLink(props: { href: string; children: string }) {
   return (
      <a class="link" href={props.href} target="_blank" rel="noopener noreferrer">
         {props.children}
      </a>
   );
}

const RESULT_SECTIONS = [
   {
      id: 'checks__difficulty-results-title',
      title: 'Per Difficulty Results',
      refresh: 'Refresh per-difficulty results',
      scope: 'selected',
   },
   {
      id: 'checks__general-results-title',
      title: 'General results',
      refresh: 'Refresh general results',
      scope: 'general',
   },
] as const;

export function ChecksPanel() {
   const app = useApp();
   const [actionFeedback, setActionFeedback] = createSignal<{
      loadId: string;
      kind: 'error' | 'notice';
      message: string;
   }>();
   const currentFeedback = () => {
      const session = app.session();
      const feedback = actionFeedback();
      return session.kind === 'ready' && feedback?.loadId === session.id ? feedback : undefined;
   };
   const [exporting, setExporting] = createSignal(false);
   const actions = new AbortController();
   onCleanup(() => actions.abort());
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
   const workerUnavailable = () => {
      const session = app.session();
      return session.kind === 'ready' && !!session.workerError;
   };
   const checkEnabled = (id: string) => app.checkParameters()[id]?.enabled === true;
   const counts = createMemo(() => selectedBeatmap(app)?.counts);
   const statCount = (key: keyof IBeatmapCounts) => counts()?.[key] ?? 0;
   const labelLineLimit = () => {
      const session = app.session();
      if (session.kind !== 'ready') return 0;
      return Math.min(
         3,
         session.map.metadata.info.difficulties.filter(
            (difficulty) => difficulty.characteristic === app.selection.characteristic,
         ).length,
      );
   };
   const visibleDefinitions = createMemo(() => {
      if (!settingsOpened()) return [];
      const category = app.activeCheckCategory();
      const query = checkSearch().trim().toLocaleLowerCase();
      const definitions = checkDefinitions.filter(
         (definition) =>
            isCheckVisibleInUi(definition.id) &&
            (category === 'all' || definition.category === category) &&
            matchesQuery(definition, query),
      );
      const sort = checkSort();
      return definitions.sort((left, right) => {
         if (sort === 'title-ascending') return left.title.localeCompare(right.title);
         if (sort === 'title-descending') return right.title.localeCompare(left.title);
         return left.order.input - right.order.input;
      });
   });
   const navigateToCheck = (checkId: string) => {
      const definition = getCheckDefinition(checkId);
      if (!definition || !isCheckVisibleInUi(checkId)) return;
      const category = app.activeCheckCategory();
      if (category !== 'all' && category !== definition.category)
         app.setActiveCheckCategory(definition.category);
      const query = checkSearch().trim().toLocaleLowerCase();
      if (!matchesQuery(definition, query)) setCheckSearch('');
      setSettingsVisibility('visible');
      queueMicrotask(() => {
         const heading = document.getElementById(`checks__control-title-${checkId}`);
         heading?.focus({ preventScroll: true });
         heading?.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
   };
   const reportActionError = (session: ILoadSessionReady, error: unknown) => {
      const current = app.session();
      if (actions.signal.aborted || current.kind !== 'ready' || current.id !== session.id) return;
      if (error instanceof Error && error.name === 'AbortError') return;
      setActionFeedback({
         loadId: session.id,
         kind: 'error',
         message: error instanceof Error ? error.message : String(error),
      });
   };
   const run = (scope: 'selected' | 'general') => {
      const session = app.session();
      if (session.kind !== 'ready') return;
      setActionFeedback(undefined);
      void app.runAnalysis(scope).catch((error: unknown) => reportActionError(session, error));
   };
   const exportBookmarks = async () => {
      if (exporting()) return;
      const session = app.session();
      if (!selectedBeatmap(app) || session.kind !== 'ready') return;
      setActionFeedback(undefined);
      setExporting(true);
      try {
         const { characteristic, difficulty, results, failedChecks } =
            await app.refreshSelectedResults(actions.signal);
         if (actions.signal.aborted) return;
         downloadBookmarkSet(
            createBookmarkSet(
               results,
               characteristic,
               difficulty,
               DIFFICULTY_COLORS[difficulty] ?? randomBookmarkColor(),
            ),
         );
         if (failedChecks) {
            setActionFeedback({
               loadId: session.id,
               kind: 'notice',
               message: `Exported available bookmarks. ${failedChecks} ${failedChecks === 1 ? 'check' : 'checks'} failed.`,
            });
         }
      } catch (error) {
         reportActionError(session, error);
      } finally {
         setExporting(false);
      }
   };
   return (
      <section
         class={`${panelStyles['panel-content']} ${checksPanelStyles.checks}`}
         aria-labelledby="checks-heading"
      >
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
         <Show when={currentFeedback()}>
            {(feedback) => (
               <div
                  class={`${checksPanelStyles['checks__action-error']} ${panelStatusStyles['panel-status']}`}
                  classList={{
                     [panelStatusStyles['panel-status--error']]: feedback().kind === 'error',
                  }}
                  role={feedback().kind === 'error' ? 'alert' : 'status'}
               >
                  {feedback().message}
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
                        {(definition) => {
                           const { enableControl, fields } = splitControls(definition.controls);
                           return (
                              <div
                                 class={checkControlsStyles.checks__control}
                                 data-check-id={definition.id}
                              >
                                 <div class={checkControlsStyles['checks__control-title-row']}>
                                    <div class={checkControlsStyles['checks__control-heading']}>
                                       <h3
                                          id={`checks__control-title-${definition.id}`}
                                          tabIndex={-1}
                                       >
                                          <Show when={enableControl} fallback={definition.title}>
                                             {(control) => (
                                                <label
                                                   for={checkControlId(
                                                      definition.id,
                                                      control().type,
                                                      control().key,
                                                   )}
                                                >
                                                   {definition.title}
                                                </label>
                                             )}
                                          </Show>
                                       </h3>
                                       <Show when={app.activeCheckCategory() === 'all'}>
                                          <span
                                             class={checkControlsStyles['checks__category-label']}
                                          >
                                             {CATEGORY_LABELS[definition.category]}
                                          </span>
                                       </Show>
                                    </div>
                                    <Show when={enableControl}>
                                       {(control) => (
                                          <div class={controlPartClass('toggle')}>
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
                                    <For each={fields}>
                                       {(control) => (
                                          <div class={controlPartClass(control.type)}>
                                             <CheckControl
                                                definition={definition}
                                                control={control}
                                             />
                                          </div>
                                       )}
                                    </For>
                                 </div>
                              </div>
                           );
                        }}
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
                  <For each={RESULT_SECTIONS}>
                     {(section) => (
                        <section
                           class={checksPanelStyles['checks__result-section']}
                           aria-labelledby={section.id}
                        >
                           <div class={checksPanelStyles['checks__result-heading']}>
                              <div>
                                 <strong class={panelStyles['panel-heading']} id={section.id}>
                                    {section.title}
                                 </strong>
                              </div>
                              <button
                                 class={`${checksPanelStyles.checks__refresh} ${buttonsStyles['action-button']}`}
                                 type="button"
                                 aria-label={section.refresh}
                                 title={section.refresh}
                                 disabled={workerUnavailable()}
                                 onClick={() => run(section.scope)}
                              >
                                 <Icon name="refresh" />
                              </button>
                           </div>
                           <OutputBox
                              general={section.scope === 'general'}
                              onNavigateToCheck={navigateToCheck}
                           />
                        </section>
                     )}
                  </For>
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
                           disabled={workerUnavailable() || exporting() || !selectedBeatmap(app)}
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
                        <strong class={panelStyles['panel-heading']} id="checks__guidance-title">
                           How to read these results
                        </strong>
                        <p>
                           Check results are indicators, not requirements for playability. A map can
                           be playable without resolving every result. Use each result to identify
                           possible problems.
                        </p>
                        <Show
                           when={
                              app.checkPreset() === 'ScoreSaber' ||
                              app.checkPreset() === 'BeatLeader'
                           }
                        >
                           <p>
                              Ranking also requires manual review of timing, readability, metadata
                              and other criteria.{' '}
                              <GuidanceLink
                                 href={
                                    app.checkPreset() === 'ScoreSaber'
                                       ? 'https://wiki.scoresaber.com/ranking/criteria'
                                       : 'https://beatleader.wiki/en/ranking/rules/criteria'
                                 }
                              >
                                 Review the criteria
                              </GuidanceLink>
                              .
                           </p>
                        </Show>
                        <Show
                           when={
                              checkEnabled('wallVisibility') &&
                              (statCount('obstacles') > 0 ||
                                 (statCount('bombs') > 0 &&
                                    statCount('bombs') + statCount('notes') + statCount('chains') >
                                       1))
                           }
                        >
                           <p>
                              Review wall and bomb visibility in game; grid overlap cannot establish
                              viewpoint or occlusion. See the{' '}
                              <GuidanceLink href="https://wiki.scoresaber.com/ranking/criteria/mapping-criteria#2-patterns">
                                 ScoreSaber wall rules
                              </GuidanceLink>{' '}
                              or{' '}
                              <GuidanceLink href="https://beatleader.wiki/en/ranking/rules/criteria#r5-vision-and-readability">
                                 BeatLeader visibility rules
                              </GuidanceLink>
                              .
                           </p>
                        </Show>
                        <Show
                           when={
                              checkEnabled('difficultyLabel') &&
                              app.checkParameters().difficultyLabel?.rules === 'beatleader'
                           }
                        >
                           <p>
                              Check difficulty labels in game: at most {labelLineLimit()}{' '}
                              {labelLineLimit() === 1 ? 'line' : 'lines'} per label, without
                              overlap. Verify increasing star order with at most 0.5 stars of
                              leniency.{' '}
                              <GuidanceLink href="https://beatleader.wiki/en/ranking/rules/criteria#h-difficulties">
                                 BeatLeader difficulty criteria
                              </GuidanceLink>
                              .
                           </p>
                        </Show>
                        <Show
                           when={
                              checkEnabled('visionBlock') &&
                              app.checkParameters().visionBlock?.specific === 'beatleader'
                           }
                        >
                           <p>
                              BeatLeader visibility candidates are heuristic; pass and tech ratings
                              and exceptions require review in game or with ArcViewer.{' '}
                              <GuidanceLink href="https://beatleader.wiki/en/ranking/rules/criteria#r5-vision-and-readability">
                                 BeatLeader visibility rules
                              </GuidanceLink>
                              .
                           </p>
                        </Show>
                        <Show
                           when={
                              checkEnabled('improperChain') &&
                              app.checkParameters().improperChain?.BeatLeader === true &&
                              statCount('chains') > 0
                           }
                        >
                           <p>
                              Review BeatLeader chain density and section-relative duration: confirm
                              at least 12.5% links versus empty space and a duration no more than
                              twice the section’s average effective slider duration.
                           </p>
                        </Show>
                        <Show
                           when={
                              checkEnabled('vnjs') &&
                              app.checkParameters().vnjs?.reviewGameplay === true &&
                              statCount('njsEvents') > 0
                           }
                        >
                           <p>
                              Review variable NJS in game: check speed during easing, base NJS use
                              in interactable sections, and that future objects stay outside the{' '}
                              {app.checkParameters().vnjs?.rules === 'beatleader' ? '1.5 m ' : ''}
                              hittable range.
                           </p>
                        </Show>
                     </div>
                  </aside>
               </section>
            </Show>
         </div>
      </section>
   );
}
