import { round } from 'bsmap';
import {
   For,
   Show,
   createMemo,
   createRenderEffect,
   mapArray,
   onSettled,
   type Accessor,
} from 'solid-js';
import type {
   IAnalysisFailure,
   ICheckResult,
   IGroupLocationRef,
   ILocationRef,
   RichTextDto,
} from '../../../types/checks/contracts.ts';
import { getCheckDefinition } from '../../../checks/definitions.ts';
import { encodeDifficultyKey } from '../../../utils.ts';
import type { ISettingsProps } from '../../../types/settings.ts';
import { Icon } from '../../components/Icon.tsx';
import { difficultyContextIndex, retainedAnalysis } from '../../analysisState.ts';
import { useApp } from '../../context.tsx';
import { sameSelection, selectedBeatmapInSession } from '../../selection.ts';
import checkResultsStyles from './CheckResults.module.scss';
import panelStyles from '../../components/Panel.module.scss';

interface IOutputState {
   readonly available: boolean;
   readonly results: readonly ICheckResult[];
   readonly failures: readonly IAnalysisFailure[];
}

const emptyOutput: IOutputState = { available: false, results: [], failures: [] };

const HIDDEN_CHECK_IDS = new Set(['aprilFools']);

export function isCheckVisibleInUi(checkId: string): boolean {
   return !HIDDEN_CHECK_IDS.has(checkId);
}

type PresentationSettings = Pick<ISettingsProps, 'beatNumbering' | 'rounding' | 'deduplicateTime'>;

function secondsToText(seconds: number, milliseconds: boolean): string {
   const minutes = Math.floor(seconds / 60);
   const remaining = seconds - minutes * 60;
   const wholeSeconds = Math.floor(remaining);
   const base = `${minutes}:${wholeSeconds.toString().padStart(2, '0')}`;
   return milliseconds
      ? `${base}.${Math.floor((remaining - wholeSeconds) * 1000)
           .toString()
           .padStart(3, '0')}`
      : base;
}

const severities = {
   rank: { label: 'Ranking', title: 'Ranking: for rankability reason.' },
   error: { label: 'Error', title: 'Error: should be fixed unless you know what you are doing.' },
   warning: {
      label: 'Warning',
      title: 'Warning: not necessarily needed to be fixed, worth considering.',
   },
   info: { label: 'Info', title: 'Info: no action necessary, take note.' },
};

function RichText({ value }: { value: RichTextDto }) {
   const app = useApp();
   const aprilFools = () => {
      window.open('https://youtu.be/dQw4w9WgXcQ', '_blank', 'noopener,noreferrer');
      app.acknowledgeAprilFools();
   };
   const safeLink = (href: string): string | null => {
      try {
         const url = new URL(href);
         return url.protocol === 'https:' ? url.href : null;
      } catch {
         return null;
      }
   };
   return (
      <For each={value}>
         {(part) => {
            if (part.type === 'emphasis') return <b>{part.text}</b>;
            if (part.type === 'link') {
               const href = safeLink(part.href);
               return href ? (
                  <a class="link" href={href} target="_blank" rel="noopener noreferrer">
                     {part.text}
                  </a>
               ) : (
                  <span>{part.text}</span>
               );
            }
            if (part.type === 'action' && part.action === 'april-fools-info')
               return (
                  <button class="link" type="button" onClick={aprilFools}>
                     {part.text}
                  </button>
               );
            return <span>{part.text}</span>;
         }}
      </For>
   );
}

function adjustedBeat(location: ILocationRef): number {
   return location.adjustedBeat ?? location.beat;
}

function formatCoordinate(
   location: ILocationRef,
   { beatNumbering, rounding }: PresentationSettings,
) {
   const seconds = location.seconds;
   const unavailable = 'Time unavailable (seconds not provided)';
   if (beatNumbering === 'realtime' || beatNumbering === 'realtimems') {
      const beat = `Beat ${round(adjustedBeat(location), rounding)}`;
      return seconds === undefined
         ? { text: `${beat} (time unavailable)`, title: unavailable }
         : { text: secondsToText(seconds, beatNumbering === 'realtimems'), title: beat };
   }
   return {
      text: String(
         round(beatNumbering === 'jsontime' ? location.beat : adjustedBeat(location), rounding),
      ),
      title: seconds === undefined ? unavailable : `Time ${secondsToText(seconds, true)}`,
   };
}

function formatGroupCoordinate(location: IGroupLocationRef, settings: PresentationSettings) {
   const item = formatCoordinate(location.item, settings);
   const group = formatCoordinate(location.group, settings);
   return {
      text: `${item.text} in group ${location.groupId} time ${group.text} box ${location.boxIndex}`,
      title: `Item: ${item.title}; group ${location.groupId} time: ${group.title}; box ${location.boxIndex}`,
   };
}

function deduplicateLocations(
   locations: readonly ILocationRef[],
   deduplicate: boolean,
): readonly ILocationRef[] {
   if (!deduplicate || locations.length < 2) return locations;
   const seen = new Set<number>();
   return locations.filter(({ beat }) => {
      if (seen.has(beat)) return false;
      seen.add(beat);
      return true;
   });
}

function CoordinateList<T>(props: {
   locations: Accessor<readonly T[]>;
   settings: Accessor<PresentationSettings>;
   format: (
      location: T,
      settings: PresentationSettings,
   ) => {
      text: string;
      title: string;
   };
}) {
   // Coordinates share presentation settings. Update them in one list-level effect,
   // rather than allocating formatting effects and separator controls per coordinate.
   const chipTemplate = document.createElement('span');
   chipTemplate.className = checkResultsStyles['checks__output-time'];
   chipTemplate.setAttribute('role', 'listitem');
   chipTemplate.tabIndex = -1;
   chipTemplate.append(document.createTextNode(''));
   const separatorTemplate = document.createElement('span');
   separatorTemplate.className = checkResultsStyles['checks__output-hidden'];
   separatorTemplate.setAttribute('aria-hidden', 'true');
   separatorTemplate.textContent = ', ';
   const entries = createMemo(
      mapArray(props.locations, (location) => {
         const node = chipTemplate.cloneNode(true) as HTMLSpanElement;
         return {
            location,
            node,
            text: node.firstChild as Text,
            separator: separatorTemplate.cloneNode(true),
            title: '',
            label: '',
         };
      }),
   );
   createRenderEffect(
      () => ({ settings: props.settings(), entries: entries(), format: props.format }),
      ({ settings, entries, format }) => {
         for (const entry of entries) {
            const { text, title } = format(entry.location, settings);
            const label = `${text}. ${title}`;
            if (entry.text.data !== text) entry.text.data = text;
            if (entry.title !== title) entry.node.title = entry.title = title;
            if (entry.label !== label) {
               entry.node.setAttribute('aria-label', label);
               entry.label = label;
            }
         }
      },
   );
   const nodes = () => {
      const nodes: Node[] = [];
      for (const entry of entries()) {
         if (nodes.length) nodes.push(entry.separator);
         nodes.push(entry.node);
      }
      return nodes;
   };
   return <span role="list">{nodes()}</span>;
}

function ResultOutput({
   result,
   settings,
   onNavigateToCheck,
}: {
   result: ICheckResult;
   settings: Accessor<PresentationSettings>;
   onNavigateToCheck: (checkId: string) => void;
}) {
   const severity =
      result.severity && Object.hasOwn(severities, result.severity)
         ? severities[result.severity]
         : undefined;
   const locations = result.locations ?? [];
   const displayedLocations = createMemo(() =>
      deduplicateLocations(locations, settings().deduplicateTime),
   );
   const groupLocations = result.groupLocations ?? [];
   const locationCount = () => displayedLocations().length + groupLocations.length;
   const hasNumbers = !!result.numbers?.length;
   const scalarText =
      result.message.length > 1 &&
      result.message[1].type === 'text' &&
      result.message[1].text.length > 0 &&
      (result.message.length === 2 || !/^\s/.test(result.message[1].text));
   const scalarDetail =
      !locations.length && !groupLocations.length && (result.numbers?.length || scalarText);
   const scalarColon = scalarDetail && !/[.!?:;]\s*$/.test(result.message[0]?.text ?? '');
   return (
      <div
         class={`${checkResultsStyles['checks__output-result']} ${checkResultsStyles[`checks__output-result--${result.severity}`] ?? ''}`}
      >
         <Show when={severity}>
            {(current) => (
               <span
                  class={`${checkResultsStyles['checks__output-severity']} unselectable`}
                  title={current().title}
               >
                  {current().label}
               </span>
            )}
         </Show>
         <div class={checkResultsStyles['checks__output-content']}>
            <b>
               <Show
                  when={
                     (result.message[0]?.type === 'text' ||
                        result.message[0]?.type === 'emphasis') &&
                     getCheckDefinition(result.checkId) !== undefined
                  }
                  fallback={<RichText value={result.message.slice(0, 1)} />}
               >
                  <button
                     class={checkResultsStyles['checks__output-title']}
                     type="button"
                     title="Show check settings"
                     onClick={() => onNavigateToCheck(result.checkId)}
                  >
                     <RichText value={result.message.slice(0, 1)} />
                  </button>
               </Show>
               <Show when={scalarColon && !hasNumbers}>:</Show>
            </b>
            <Show when={result.message.length > 1}>
               <Show when={scalarDetail && !hasNumbers}> </Show>
               <RichText value={result.message.slice(1)} />
            </Show>
            <Show when={locationCount()}>
               <b>{` [${locationCount()}]:`}</b>
            </Show>
            <Show when={hasNumbers}>
               <Show when={scalarColon}>
                  <b>:</b>
               </Show>
               {scalarDetail ? ' ' : ''}
               {result.numbers!.join(', ')}
            </Show>
            <Show when={locations.length}>
               {' '}
               <CoordinateList
                  locations={() => displayedLocations()}
                  settings={settings}
                  format={formatCoordinate}
               />
            </Show>
            <Show when={groupLocations.length}>
               {' '}
               <CoordinateList
                  locations={() => groupLocations}
                  settings={settings}
                  format={formatGroupCoordinate}
               />
            </Show>
         </div>
      </div>
   );
}

function OutputStatus(props: { completed?: string }) {
   return (
      <div
         class={[
            checkResultsStyles['checks__output-empty'],
            { [checkResultsStyles['checks__output-empty--clear']]: !!props.completed },
         ]}
         role="status"
      >
         <span class={checkResultsStyles['checks__output-empty-mark']} aria-hidden="true">
            <Icon
               name={props.completed ? 'check-circle' : 'hourglass'}
               class={checkResultsStyles['checks__output-empty-glyph']}
            />
         </span>
         <strong>{props.completed ? 'No issues found.' : 'Awaiting analysis'}</strong>
         <span>{props.completed ?? 'Waiting for queued checks to complete.'}</span>
      </div>
   );
}

function CheckFailures(props: { failures: readonly IAnalysisFailure[]; general: boolean }) {
   return (
      <div
         class={`${panelStyles['panel-status']} ${panelStyles['panel-status--error']} ${checkResultsStyles['checks__output-failure']}`}
         role="alert"
      >
         <strong>Some checks could not complete.</strong>
         <ul>
            <For each={props.failures}>
               {(failure) => (
                  <li>
                     <strong>
                        {getCheckDefinition(failure.checkId)?.title ?? failure.checkId}
                     </strong>
                     {`: ${failure.message}`}
                  </li>
               )}
            </For>
         </ul>
         Refresh {props.general ? 'general' : 'per-difficulty'} results to retry.
      </div>
   );
}

function createLocationNavigation(isActive: Accessor<boolean>) {
   let box!: HTMLDivElement;
   const tooltip = document.createElement('div');
   tooltip.className = checkResultsStyles['checks__time-tooltip'];
   tooltip.setAttribute('aria-hidden', 'true');
   tooltip.hidden = true;
   let tooltipAnchor: HTMLElement | null = null;
   let nativeTitle = '';
   const hideTooltip = () => {
      tooltip.hidden = true;
      if (tooltipAnchor && !tooltipAnchor.hasAttribute('title')) tooltipAnchor.title = nativeTitle;
      tooltipAnchor = null;
   };
   const positionTooltip = () => {
      if (!tooltipAnchor || tooltip.hidden) return;
      const anchor = tooltipAnchor.getBoundingClientRect();
      const bounds = box.getBoundingClientRect();
      if (
         !tooltipAnchor.isConnected ||
         !isActive() ||
         !anchor.height ||
         anchor.bottom <= Math.max(0, bounds.top) ||
         anchor.top >= Math.min(window.innerHeight, bounds.bottom)
      ) {
         hideTooltip();
         return;
      }
      tooltip.style.left = '0px';
      const { width, height } = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - width - 8))}px`;
      tooltip.style.top = `${anchor.bottom + height + 8 > window.innerHeight ? Math.max(8, anchor.top - height - 6) : anchor.bottom + 6}px`;
   };
   const showTooltip = (chip: HTMLElement) => {
      if (tooltipAnchor !== chip) {
         hideTooltip();
         tooltipAnchor = chip;
         nativeTitle = chip.title;
         // Avoid a second, native tooltip while the visible counterpart is open.
         chip.removeAttribute('title');
      }
      tooltip.textContent = nativeTitle;
      tooltip.hidden = false;
      positionTooltip();
   };
   const chipFrom = (target: EventTarget | null): HTMLElement | null => {
      const chip =
         target instanceof HTMLElement
            ? target.closest<HTMLElement>(`.${checkResultsStyles['checks__output-time']}`)
            : null;
      return chip && box.contains(chip) ? chip : null;
   };
   const showChipTooltip = (event: Event) => {
      const chip = chipFrom(event.target);
      if (chip) showTooltip(chip);
   };
   const hideChipTooltip = (event: MouseEvent | FocusEvent) => {
      if (chipFrom(event.target) && !chipFrom(event.relatedTarget)) hideTooltip();
   };
   const handleArrow = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const current = chipFrom(event.target);
      if (event.target !== box && !current) return;
      const chips = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT, (node) =>
         (node as Element).classList.contains(checkResultsStyles['checks__output-time'])
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_SKIP,
      );
      const backwards = event.key === 'ArrowLeft';
      chips.currentNode = current ?? box;
      const adjacent = backwards ? chips.previousNode() : chips.nextNode();
      chips.currentNode = box;
      const next = adjacent ?? (backwards ? chips.lastChild() : chips.firstChild());
      if (next instanceof HTMLElement) {
         event.preventDefault();
         next.focus();
      }
   };
   const dismissTooltip = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || tooltip.hidden) return;
      event.preventDefault();
      // Keep the native title suppressed until the pointer or focus leaves the chip.
      tooltip.hidden = true;
   };
   onSettled(() => {
      document.body.append(tooltip);
      window.addEventListener('scroll', positionTooltip, true);
      window.addEventListener('resize', positionTooltip);
      window.addEventListener('keydown', dismissTooltip);
      return () => {
         hideTooltip();
         tooltip.remove();
         window.removeEventListener('scroll', positionTooltip, true);
         window.removeEventListener('resize', positionTooltip);
         window.removeEventListener('keydown', dismissTooltip);
      };
   });
   return {
      setBox(element: HTMLDivElement) {
         box = element;
      },
      showChipTooltip,
      hideChipTooltip,
      hideTooltip,
      handleArrow,
   };
}

export function OutputBox({
   general,
   onNavigateToCheck,
}: {
   general: boolean;
   onNavigateToCheck: (checkId: string) => void;
}) {
   const app = useApp();
   const isActive = () => app.activeMainTab() === 'checks';
   const navigation = createLocationNavigation(isActive);
   // Retain hidden formatting; consumers catch up once when Checks becomes active.
   const settings = createMemo<PresentationSettings>((previous) => {
      if (!isActive() && previous) return previous;
      const { beatNumbering, rounding, deduplicateTime } = app.settings;
      return previous &&
         previous.beatNumbering === beatNumbering &&
         previous.rounding === rounding &&
         previous.deduplicateTime === deduplicateTime
         ? previous
         : { beatNumbering, rounding, deduplicateTime };
   });
   const errorMessage = createMemo<string | null>((previous) => {
      if (!isActive()) return previous ?? null;
      const current = app.analysis();
      return current.kind === 'error' ? current.error.message : null;
   });
   const presentation = createMemo(() => {
      const ready = retainedAnalysis(app.analysis());
      return ready ? { snapshot: ready.results, availability: ready.availability } : null;
   });
   const beatmap = () => selectedBeatmapInSession(app.session(), app.selection);
   const output = createMemo<IOutputState>((previous) => {
      if (!isActive()) return previous ?? emptyOutput;
      const current = presentation();
      if (!current) return emptyOutput;
      if (general)
         return {
            available: current.availability.general,
            results: current.snapshot.general.filter((result) =>
               isCheckVisibleInUi(result.checkId),
            ),
            failures: current.snapshot.failures.filter((failure) => failure.target === 'general'),
         };
      const selected = beatmap();
      const session = app.session();
      const contextIndex =
         session.kind === 'ready' ? difficultyContextIndex(session.map, app.selection) : null;
      if (!selected) return emptyOutput;
      const key = encodeDifficultyKey(selected.info.characteristic, selected.info.difficulty);
      return {
         available: current.availability.difficulties.has(key),
         results:
            current.snapshot.difficulties
               .find((difficulty) => sameSelection(difficulty, selected.info))
               ?.results.filter((result) => isCheckVisibleInUi(result.checkId)) ?? [],
         failures: current.snapshot.failures.filter(
            (failure) => failure.target === 'difficulty' && failure.contextIndex === contextIndex,
         ),
      };
   });
   const hasLocations = () =>
      output().available &&
      output().results.some((result) => result.locations?.length || result.groupLocations?.length);
   createRenderEffect(() => [isActive(), settings(), output()], navigation.hideTooltip);
   return (
      <div
         ref={navigation.setBox}
         class={checkResultsStyles['checks__output-box']}
         data-scope={general ? 'general' : 'difficulty'}
         tabindex={hasLocations() ? 0 : undefined}
         role={hasLocations() ? 'group' : undefined}
         aria-label={
            hasLocations()
               ? 'Check locations. Press Right Arrow to inspect; use Left and Right Arrow to move between locations.'
               : undefined
         }
         onKeyDown={navigation.handleArrow}
         onPointerOver={navigation.showChipTooltip}
         onPointerOut={navigation.hideChipTooltip}
         onFocusIn={navigation.showChipTooltip}
         onFocusOut={navigation.hideChipTooltip}
      >
         <Show
            when={errorMessage()}
            fallback={
               <Show when={output().available} fallback={<OutputStatus />}>
                  <Show when={output().failures.length}>
                     <CheckFailures failures={output().failures} general={general} />
                  </Show>
                  <For
                     each={output().results}
                     fallback={
                        <Show when={!output().failures.length}>
                           <OutputStatus
                              completed={
                                 general
                                    ? 'Beatmap-wide checks completed successfully.'
                                    : 'Selected difficulty checks completed successfully.'
                              }
                           />
                        </Show>
                     }
                  >
                     {(result) => (
                        <ResultOutput
                           result={result}
                           settings={settings}
                           onNavigateToCheck={onNavigateToCheck}
                        />
                     )}
                  </For>
               </Show>
            }
         >
            {(error) => (
               <div
                  class={`${panelStyles['panel-status']} ${panelStyles['panel-status--error']}`}
                  role="alert"
               >
                  {`Analysis failed: ${error()}`}
               </div>
            )}
         </Show>
      </div>
   );
}
