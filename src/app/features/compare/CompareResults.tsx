import { For, Show, createMemo, createSignal } from 'solid-js';
import type { IGameplayDiff, IGameplayTimeGroup } from '../../../types/gameplayDiff.ts';
import type { JsonValue } from '../../../types/checks/contracts.ts';
import comparePanelStyles from './ComparePanel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';

type Change = IGameplayDiff['changes'][number];
interface ITimeGroup extends IGameplayTimeGroup {
   readonly changes: readonly Change[];
}
const PAGE_SIZE = 50;
const KIND_LABELS: Record<Change['kind'], string> = {
   note: 'Note',
   bomb: 'Bomb',
   obstacle: 'Wall',
   arc: 'Arc',
   chain: 'Chain',
   njs: 'VNJS',
};
const STATUS_LABELS = { added: 'Added', removed: 'Removed', modified: 'Modified' } as const;
const FIELD_LABELS: Readonly<Record<string, string>> = {
   posX: 'Lane',
   posY: 'Layer',
   color: 'Color',
   direction: 'Cut direction',
   angleOffset: 'Angle offset',
   laneRotation: 'Lane rotation',
   duration: 'Duration',
   width: 'Width',
   height: 'Height',
   tailTime: 'Tail beat',
   tailPosX: 'Tail lane',
   tailPosY: 'Tail layer',
   tailDirection: 'Tail direction',
   tailLaneRotation: 'Tail lane rotation',
   lengthMultiplier: 'Head multiplier',
   tailLengthMultiplier: 'Tail multiplier',
   midAnchor: 'Mid anchor',
   sliceCount: 'Slice count',
   squish: 'Squish',
   customData: 'Custom data',
   value: 'NJS offset',
   previous: 'Use previous',
   easing: 'Easing',
};

function displayValue(value: JsonValue | undefined): string {
   if (value === undefined) return '-';
   return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function TimeGroupRows(props: { readonly group: ITimeGroup }) {
   const changes = createMemo(() => [
      ...props.group.changes.filter((change) => change.status === 'modified'),
      ...props.group.changes.filter((change) => change.status !== 'modified'),
   ]);
   const sideChanges = (position: 'before' | 'after') =>
      changes().filter((change) => change[position]);
   // Show replacement sets without guessing which ambiguous objects correspond.
   const replacementFields = createMemo(() => {
      const before = changes().filter((change) => change.status === 'removed');
      const after = changes().filter((change) => change.status === 'added');
      if (!before.length || !after.length) return [];
      const objects = [
         ...before.map((change) => change.before!),
         ...after.map((change) => change.after!),
      ];
      const keys = [...new Set(objects.flatMap((object) => Object.keys(object.fields)))].sort();
      return keys.filter((key) => {
         const values = objects.map((object) => JSON.stringify(object.fields[key]));
         return values.some((value) => value !== values[0]);
      });
   });
   const side = (position: 'before' | 'after') => (
      <For each={sideChanges(position)} fallback="-">
         {(change) => (
            <div class={comparePanelStyles.compare__object}>
               <span class={comparePanelStyles['compare__object-marker']} aria-hidden="true">
                  {position === 'before' ? '-' : '+'}
               </span>
               <strong>{KIND_LABELS[change.kind]}</strong>
               <For
                  each={(change.status === 'modified'
                     ? change.changedFields
                     : replacementFields()
                  ).filter((field) => Object.hasOwn(change[position]!.fields, field))}
               >
                  {(field) => (
                     <span class={comparePanelStyles['compare__object-field']}>
                        <span class={comparePanelStyles.compare__property}>
                           {FIELD_LABELS[field] ?? field}
                        </span>{' '}
                        {displayValue(change[position]?.fields[field])}
                     </span>
                  )}
               </For>
            </div>
         )}
      </For>
   );
   return (
      <tbody aria-label={`Beat ${props.group.beat}`}>
         <tr class={comparePanelStyles.compare__time}>
            <th scope="rowgroup" colSpan={2}>
               <span class={comparePanelStyles.compare__beat}>Beat {props.group.beat}</span>{' '}
               <span
                  class={comparePanelStyles['compare__group-status']}
                  classList={{
                     [comparePanelStyles['compare__group-status--added']]:
                        props.group.status === 'added',
                     [comparePanelStyles['compare__group-status--removed']]:
                        props.group.status === 'removed',
                     [comparePanelStyles['compare__group-status--modified']]:
                        props.group.status === 'modified',
                  }}
               >
                  {STATUS_LABELS[props.group.status]}
               </span>
            </th>
         </tr>
         <tr class={comparePanelStyles.compare__change}>
            <td
               classList={{
                  [comparePanelStyles['compare__side--before']]: sideChanges('before').length > 0,
               }}
            >
               {side('before')}
            </td>
            <td
               classList={{
                  [comparePanelStyles['compare__side--after']]: sideChanges('after').length > 0,
               }}
            >
               {side('after')}
            </td>
         </tr>
         <Show when={props.group.omittedChanges > 0}>
            <tr>
               <td colSpan={2} class={comparePanelStyles.compare__hint}>
                  {props.group.omittedChanges} more objects not shown
               </td>
            </tr>
         </Show>
      </tbody>
   );
}

export function CompareResults(props: {
   readonly result: IGameplayDiff;
   readonly beforeLabel: string;
   readonly afterLabel: string;
}) {
   const [kind, setKind] = createSignal('all');
   const [status, setStatus] = createSignal('all');
   const [page, setPage] = createSignal(0);
   let resultsTable: HTMLTableElement | undefined;
   const changePage = (nextPage: number, button: HTMLButtonElement) => {
      const hadFocus = document.activeElement === button;
      setPage(nextPage);
      queueMicrotask(() => {
         resultsTable?.scrollIntoView({ block: 'start', behavior: 'instant' });
         if (hadFocus && button.disabled)
            button.parentElement
               ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
               ?.focus({ preventScroll: true });
      });
   };
   const timeGroups = createMemo(() => {
      const changes = new Map<number, Change[]>();
      for (const change of props.result.changes) {
         if (kind() !== 'all' && change.kind !== kind()) continue;
         const group = changes.get(change.beat);
         if (group) group.push(change);
         else changes.set(change.beat, [change]);
      }
      return props.result.timeGroups
         .filter(
            (group) => (status() === 'all' || group.status === status()) && changes.has(group.beat),
         )
         .map((group) => ({ ...group, changes: changes.get(group.beat)! }));
   });
   const pages = () => Math.max(1, Math.ceil(timeGroups().length / PAGE_SIZE));
   const visible = () => timeGroups().slice(page() * PAGE_SIZE, (page() + 1) * PAGE_SIZE);
   const totalGroups = () =>
      props.result.groupCounts.added +
      props.result.groupCounts.removed +
      props.result.groupCounts.modified;
   return (
      <section aria-label="Comparison results">
         <dl class={comparePanelStyles.compare__counts} aria-label="Changed beat counts">
            <div class={comparePanelStyles['compare__count--added']}>
               <dt>Added</dt>
               <dd>{props.result.groupCounts.added}</dd>
            </div>
            <div class={comparePanelStyles['compare__count--removed']}>
               <dt>Removed</dt>
               <dd>{props.result.groupCounts.removed}</dd>
            </div>
            <div class={comparePanelStyles['compare__count--modified']}>
               <dt>Modified</dt>
               <dd>{props.result.groupCounts.modified}</dd>
            </div>
         </dl>
         <p role="status" class={comparePanelStyles.compare__summary}>
            {totalGroups() === 0 ? 'No gameplay differences.' : `${totalGroups()} changed beats`}
         </p>
         <Show when={props.result.omittedChanges > 0}>
            <p class={comparePanelStyles.compare__notice}>
               {props.result.omittedChanges} object changes not shown. Filters apply to shown
               changes.
            </p>
         </Show>
         <Show when={totalGroups() > 0}>
            <div class={comparePanelStyles.compare__filters}>
               <label class={comparePanelStyles.compare__field} for="compare-kind">
                  <span>Object type</span>
                  <select
                     id="compare-kind"
                     value={kind()}
                     onChange={(event) => {
                        setKind(event.currentTarget.value);
                        setPage(0);
                     }}
                  >
                     <option value="all">All objects</option>
                     <For each={Object.entries(KIND_LABELS)}>
                        {([key, label]) => <option value={key}>{label}</option>}
                     </For>
                  </select>
               </label>
               <label class={comparePanelStyles.compare__field} for="compare-status">
                  <span>Change type</span>
                  <select
                     id="compare-status"
                     value={status()}
                     onChange={(event) => {
                        setStatus(event.currentTarget.value);
                        setPage(0);
                     }}
                  >
                     <option value="all">All changes</option>
                     <For each={Object.entries(STATUS_LABELS)}>
                        {([key, label]) => <option value={key}>{label}</option>}
                     </For>
                  </select>
               </label>
            </div>
            <Show when={timeGroups().length} fallback={<p role="status">No matching changes.</p>}>
               <div>
                  <table class={comparePanelStyles.compare__table} ref={resultsTable}>
                     <caption class="visually-hidden">Gameplay changes</caption>
                     <thead>
                        <tr>
                           <th scope="col">
                              Before
                              <span class={comparePanelStyles['compare__map-label']}>
                                 {props.beforeLabel}
                              </span>
                           </th>
                           <th scope="col">
                              After
                              <span class={comparePanelStyles['compare__map-label']}>
                                 {props.afterLabel}
                              </span>
                           </th>
                        </tr>
                     </thead>
                     <For each={visible()}>{(group) => <TimeGroupRows group={group} />}</For>
                  </table>
                  <Show when={pages() > 1}>
                     <nav
                        class={comparePanelStyles.compare__pagination}
                        aria-label="Comparison result pages"
                     >
                        <button
                           type="button"
                           class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`}
                           disabled={page() === 0}
                           onClick={(event) => changePage(page() - 1, event.currentTarget)}
                        >
                           Previous
                        </button>
                        <span role="status">
                           {page() + 1} / {pages()}
                        </span>
                        <button
                           type="button"
                           class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`}
                           disabled={page() + 1 >= pages()}
                           onClick={(event) => changePage(page() + 1, event.currentTarget)}
                        >
                           Next
                        </button>
                     </nav>
                  </Show>
               </div>
            </Show>
         </Show>
      </section>
   );
}
