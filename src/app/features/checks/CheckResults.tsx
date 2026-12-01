import {
   For,
   Show,
   createMemo,
   createRenderEffect,
   createSignal,
   mapArray,
   onCleanup,
   type Accessor,
} from 'solid-js';
import type {
   ICheckResult,
   IGroupLocationRef,
   ILocationRef,
   RichTextDto,
} from '../../../types/checks/contracts.ts';
import type { ISettingsProps } from '../../../types/settings.ts';
import { Icon } from '../../components/Icon.tsx';
import { useApp } from '../../context.tsx';
import { selectedBeatmap } from './selectedBeatmap.ts';
import { isCheckVisibleInUi } from './visibility.ts';
import checkResultsStyles from './CheckResults.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';

const INITIAL_LOCATION_COUNT = 20;

interface IOutputState {
   readonly available: boolean;
   readonly results: readonly ICheckResult[];
}

const emptyOutput: IOutputState = { available: false, results: [] };

type PresentationSettings = Pick<ISettingsProps, 'beatNumbering' | 'rounding' | 'deduplicateTime'>;

function round(value: number, decimals: number): number {
   const factor = 10 ** decimals;
   return Math.round(value * factor) / factor;
}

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

function severityTitle(severity: ICheckResult['severity']): string | null {
   switch (severity) {
      case 'rank':
         return 'Ranking: for rankability reason.';
      case 'error':
         return 'Error: should be fixed unless you know what you are doing.';
      case 'warning':
         return 'Warning: not necessarily needed to be fixed, worth considering.';
      case 'info':
         return 'Info: no action necessary, take note.';
      default:
         return null;
   }
}

function severityLabel(severity: ICheckResult['severity']): string {
   switch (severity) {
      case 'rank':
         return 'Ranking';
      case 'error':
         return 'Error';
      case 'warning':
         return 'Warning';
      case 'info':
         return 'Info';
      default:
         return 'Notice';
   }
}

function RichText({ value }: { value: RichTextDto }) {
   const app = useApp();
   const aprilFools = () => {
      window.open('https://youtu.be/dQw4w9WgXcQ', '_blank', 'noopener,noreferrer');
      app.updateSettings((settings) => ({ ...settings, aprilFooled: 2 }));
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

function alternativeTime(
   location: ILocationRef,
   beatNumbering: ISettingsProps['beatNumbering'],
   rounding: number,
): string {
   if (beatNumbering === 'realtime' || beatNumbering === 'realtimems')
      return location.seconds === undefined
         ? 'Time unavailable (seconds not provided)'
         : `Beat ${round(adjustedBeat(location), rounding)}`;
   return location.seconds === undefined
      ? 'Time unavailable (seconds not provided)'
      : `Time ${secondsToText(location.seconds, true)}`;
}

function formatLocation(
   location: ILocationRef,
   beatNumbering: ISettingsProps['beatNumbering'],
   rounding: number,
): string {
   switch (beatNumbering) {
      case 'realtime':
         return location.seconds === undefined
            ? `Beat ${round(adjustedBeat(location), rounding)} (time unavailable)`
            : secondsToText(location.seconds, false);
      case 'realtimems':
         return location.seconds === undefined
            ? `Beat ${round(adjustedBeat(location), rounding)} (time unavailable)`
            : secondsToText(location.seconds, true);
      case 'jsontime':
         return String(round(location.beat, rounding));
      default:
         return String(round(adjustedBeat(location), rounding));
   }
}

function deduplicateLocations(
   locations: readonly ILocationRef[],
   deduplicate: boolean,
): readonly ILocationRef[] {
   return deduplicate
      ? locations.filter(
           (location, index) => index === 0 || location.beat !== locations[index - 1].beat,
        )
      : locations;
}

function CoordinateList<T>(props: {
   locations: Accessor<readonly T[]>;
   settings: Accessor<PresentationSettings>;
   id: (location: T) => string;
   format: (
      location: T,
      settings: PresentationSettings,
   ) => {
      text: string;
      title: string;
      label?: string;
   };
}) {
   // Coordinates share presentation settings. Update them in one list-level effect,
   // rather than allocating formatting effects and separator controls per coordinate.
   const chipTemplate = (
      <span class={checkResultsStyles['checks__output-time']} role="listitem" tabIndex={-1} />
   ) as HTMLSpanElement;
   chipTemplate.append(document.createTextNode(''));
   const separatorTemplate = (
      <span class={checkResultsStyles['checks__output-hidden']} aria-hidden="true">
         ,{' '}
      </span>
   ) as HTMLSpanElement;
   const entries = createMemo(
      mapArray(props.locations, (location) => {
         const node = chipTemplate.cloneNode(true) as HTMLSpanElement;
         node.id = props.id(location);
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
   createRenderEffect(() => {
      const settings = props.settings();
      for (const entry of entries()) {
         const { text, title, label = title } = props.format(entry.location, settings);
         if (entry.text.data !== text) entry.text.data = text;
         if (entry.title !== title) entry.node.title = entry.title = title;
         if (entry.label !== label) {
            entry.node.setAttribute('aria-label', label);
            entry.label = label;
         }
      }
   });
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

function LocationList(props: {
   locations: readonly ILocationRef[];
   resultId: string;
   settings: Accessor<PresentationSettings>;
}) {
   return (
      <CoordinateList
         locations={() => props.locations}
         settings={props.settings}
         id={(location) =>
            `checks__location-${props.resultId}-${location.source}-${location.index}`
         }
         format={(location, { beatNumbering, rounding }) => {
            const text = formatLocation(location, beatNumbering, rounding);
            const title = alternativeTime(location, beatNumbering, rounding);
            return { text, title, label: `${text}. ${title}` };
         }}
      />
   );
}

function GroupLocationList(props: {
   locations: readonly IGroupLocationRef[];
   resultId: string;
   settings: Accessor<PresentationSettings>;
}) {
   return (
      <CoordinateList
         locations={() => props.locations}
         settings={props.settings}
         id={(location) =>
            `checks__gls-location-${props.resultId}-${location.group.source}-${location.group.index}-${location.boxIndex}-${location.item.source}-${location.item.index}`
         }
         format={(location, { beatNumbering, rounding }) => {
            const item = formatLocation(location.item, beatNumbering, rounding);
            const group = formatLocation(location.group, beatNumbering, rounding);
            const title = `Item: ${alternativeTime(location.item, beatNumbering, rounding)}; group ${location.groupId} time: ${alternativeTime(location.group, beatNumbering, rounding)}; box ${location.boxIndex}`;
            const text = `${item} in group ${location.groupId} time ${group} box ${location.boxIndex}`;
            return {
               text,
               title,
               label: `${text}. ${title}`,
            };
         }}
      />
   );
}

function ResultOutput({
   result,
   settings,
}: {
   result: ICheckResult;
   settings: Accessor<PresentationSettings>;
}) {
   const marker = severityTitle(result.severity);
   const locations = result.locations ?? [];
   const displayedLocations = createMemo(() =>
      deduplicateLocations(locations, settings().deduplicateTime),
   );
   const groupLocations = result.groupLocations ?? [];
   const [allLocationsVisible, setAllLocationsVisible] = createSignal(false);
   const locationCount = () => displayedLocations().length + groupLocations.length;
   const visibleLocations = () =>
      allLocationsVisible()
         ? displayedLocations()
         : displayedLocations().slice(0, INITIAL_LOCATION_COUNT);
   const visibleGroupLocations = () =>
      allLocationsVisible()
         ? groupLocations
         : groupLocations.slice(
              0,
              Math.max(0, INITIAL_LOCATION_COUNT - displayedLocations().length),
           );
   const resultName = result.message.map((part) => part.text).join('');
   const locationOrNumberOutput =
      locations.length || groupLocations.length || result.numbers?.length;
   const scalarText =
      result.message.length === 2 &&
      result.message[1].type === 'text' &&
      result.message[1].text.length > 0;
   const scalarColon =
      !locations.length && !groupLocations.length && (result.numbers?.length || scalarText);
   return (
      <div
         class={`${checkResultsStyles['checks__output-result']} ${checkResultsStyles[`checks__output-result--${result.severity}`] ?? ''}`}
      >
         <Show when={marker}>
            {(current) => (
               <span class={checkResultsStyles['checks__output-severity']} title={current()}>
                  {severityLabel(result.severity)}
               </span>
            )}
         </Show>
         <div class={checkResultsStyles['checks__output-content']}>
            <b>
               <RichText
                  value={locationOrNumberOutput ? result.message : result.message.slice(0, 1)}
               />
               <Show when={locationCount()}>{` [${locationCount()}]:`}</Show>
               <Show when={scalarColon}>:</Show>
            </b>
            <Show when={!locationOrNumberOutput && result.message.length > 1}>
               <Show when={scalarColon}> </Show>
               <RichText value={result.message.slice(1)} />
            </Show>
            <Show when={result.numbers?.length}>
               {scalarColon ? ' ' : ''}
               {result.numbers!.join(', ')}
            </Show>
            <Show when={locationCount() > INITIAL_LOCATION_COUNT}>
               <button
                  class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']} ${checkResultsStyles['checks__output-locations-toggle']}`}
                  type="button"
                  aria-expanded={allLocationsVisible()}
                  aria-label={`${allLocationsVisible() ? 'Show fewer' : `Show all ${locationCount()}`} locations for ${resultName}`}
                  onClick={() => setAllLocationsVisible((visible) => !visible)}
               >
                  {allLocationsVisible()
                     ? 'Show fewer locations'
                     : `Show all ${locationCount()} locations`}
               </button>
            </Show>
            <Show when={locations.length}>
               {' '}
               <LocationList
                  locations={visibleLocations()}
                  resultId={result.id}
                  settings={settings}
               />
            </Show>
            <Show when={groupLocations.length}>
               {' '}
               <GroupLocationList
                  locations={visibleGroupLocations()}
                  resultId={result.id}
                  settings={settings}
               />
            </Show>
         </div>
      </div>
   );
}

export function OutputBox({ general }: { general: boolean }) {
   const app = useApp();
   let box!: HTMLDivElement;
   const tooltip = document.createElement('div');
   tooltip.className = checkResultsStyles['checks__time-tooltip'];
   tooltip.setAttribute('aria-hidden', 'true');
   tooltip.hidden = true;
   document.body.append(tooltip);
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
   const hasLocations = () =>
      output().available &&
      output().results.some((result) => result.locations?.length || result.groupLocations?.length);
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
   window.addEventListener('scroll', positionTooltip, true);
   window.addEventListener('resize', positionTooltip);
   window.addEventListener('keydown', dismissTooltip);
   onCleanup(() => {
      hideTooltip();
      tooltip.remove();
      window.removeEventListener('scroll', positionTooltip, true);
      window.removeEventListener('resize', positionTooltip);
      window.removeEventListener('keydown', dismissTooltip);
   });
   const isActive = () => app.activeMainTab() === 'checks';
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
   }, null);
   const presentation = createMemo(() => {
      const run = app.analysis();
      return run.kind === 'ready'
         ? { snapshot: run.results, availability: run.availability }
         : run.kind === 'running' && run.previous && run.previousAvailability
           ? { snapshot: run.previous, availability: run.previousAvailability }
           : null;
   });
   const beatmap = () => selectedBeatmap(app);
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
         };
      const selected = beatmap();
      const key =
         selected && JSON.stringify([selected.info.characteristic, selected.info.difficulty]);
      return selected && key
         ? {
              available: current.availability.difficulties.has(key),
              results:
                 current.snapshot.difficulties
                    .find(
                       (difficulty) =>
                          difficulty.characteristic === selected.info.characteristic &&
                          difficulty.difficulty === selected.info.difficulty,
                    )
                    ?.results.filter((result) => isCheckVisibleInUi(result.checkId)) ?? [],
           }
         : emptyOutput;
   }, emptyOutput);
   createRenderEffect(() => {
      isActive();
      settings();
      output();
      hideTooltip();
   });
   return (
      <div
         ref={box}
         class={checkResultsStyles['checks__output-box']}
         data-scope={general ? 'general' : 'difficulty'}
         tabIndex={hasLocations() ? 0 : undefined}
         role={hasLocations() ? 'group' : undefined}
         aria-label={
            hasLocations()
               ? 'Check locations. Press Right Arrow to inspect; use Left and Right Arrow to move between locations.'
               : undefined
         }
         onKeyDown={handleArrow}
         onPointerOver={(event) => {
            const chip = chipFrom(event.target);
            if (chip) showTooltip(chip);
         }}
         onPointerOut={(event) => {
            if (chipFrom(event.target) && !chipFrom(event.relatedTarget)) hideTooltip();
         }}
         onFocusIn={(event) => {
            const chip = chipFrom(event.target);
            if (chip) showTooltip(chip);
         }}
         onFocusOut={(event) => {
            if (chipFrom(event.target) && !chipFrom(event.relatedTarget)) hideTooltip();
         }}
      >
         <Show when={errorMessage()}>
            {(error) => (
               <div
                  class={`${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                  role="alert"
               >
                  {`Analysis failed: ${error()}`}
               </div>
            )}
         </Show>
         <Show when={!errorMessage()}>
            <Show
               when={output().available}
               fallback={
                  <div class={checkResultsStyles['checks__output-empty']} role="status">
                     <span
                        class={checkResultsStyles['checks__output-empty-mark']}
                        aria-hidden="true"
                     >
                        <Icon
                           name="hourglass"
                           class={checkResultsStyles['checks__output-empty-glyph']}
                        />
                     </span>
                     <strong>Awaiting analysis</strong>
                     <span>Waiting for queued checks to complete.</span>
                  </div>
               }
            >
               <Show
                  when={output().results.length}
                  fallback={
                     <div
                        class={`${checkResultsStyles['checks__output-empty']} ${checkResultsStyles['checks__output-empty--clear']}`}
                        role="status"
                     >
                        <span
                           class={checkResultsStyles['checks__output-empty-mark']}
                           aria-hidden="true"
                        >
                           <Icon
                              name="check-circle"
                              class={checkResultsStyles['checks__output-empty-glyph']}
                           />
                        </span>
                        <strong>No issues found.</strong>
                        <span>
                           {general
                              ? 'Beatmap-wide checks completed successfully.'
                              : 'Selected difficulty checks completed successfully.'}
                        </span>
                     </div>
                  }
               >
                  <For each={output().results}>
                     {(result) => <ResultOutput result={result} settings={settings} />}
                  </For>
               </Show>
            </Show>
         </Show>
      </div>
   );
}
