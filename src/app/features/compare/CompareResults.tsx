import { For, Show, createMemo, createSignal } from 'solid-js';
import type { IGameplayDiff, IGameplayTimeGroup } from '../../../types/gameplayDiff.ts';
import type { JsonValue } from '../../../types/checks/contracts.ts';
import comparePanelStyles from './ComparePanel.module.scss';
import { TablePagination } from '../../components/TablePagination.tsx';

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
const STATUSES = ['added', 'removed', 'modified'] as const;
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
         const first = JSON.stringify(objects[0].fields[key]);
         return objects.some(
            (object, index) => index > 0 && JSON.stringify(object.fields[key]) !== first,
         );
      });
   });
   const side = (position: 'before' | 'after') => {
      const entries = createMemo(() => changes().filter((change) => change[position]));
      return (
         <td
            classList={{ [comparePanelStyles[`compare__side--${position}`]]: entries().length > 0 }}
         >
            <For each={entries()} fallback="-">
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
         </td>
      );
   };
   return (
      <tbody aria-label={`Beat ${props.group.beat}`}>
         <tr class={comparePanelStyles.compare__time}>
            <th scope="rowgroup" colSpan={2}>
               <span class={comparePanelStyles.compare__beat}>Beat {props.group.beat}</span>{' '}
               <span
                  class={`${comparePanelStyles['compare__group-status']} ${comparePanelStyles[`compare__group-status--${props.group.status}`]}`}
               >
                  {STATUS_LABELS[props.group.status]}
               </span>
            </th>
         </tr>
         <tr class={comparePanelStyles.compare__change}>
            {side('before')}
            {side('after')}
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
   const filters = [
      {
         id: 'compare-kind',
         label: 'Object type',
         all: 'All objects',
         options: Object.entries(KIND_LABELS),
         value: kind,
         setValue: setKind,
      },
      {
         id: 'compare-status',
         label: 'Change type',
         all: 'All changes',
         options: Object.entries(STATUS_LABELS),
         value: status,
         setValue: setStatus,
      },
   ];
   let resultsTable: HTMLTableElement | undefined;
   const groupsByKind = createMemo(() => {
      const selected = kind();
      const changes = new Map<number, Change[]>();
      for (const change of props.result.changes) {
         if (selected !== 'all' && change.kind !== selected) continue;
         const group = changes.get(change.beat);
         if (group) group.push(change);
         else changes.set(change.beat, [change]);
      }
      const groups: ITimeGroup[] = [];
      for (const group of props.result.timeGroups) {
         const entries = changes.get(group.beat);
         if (entries) groups.push({ ...group, changes: entries });
      }
      return groups;
   });
   const timeGroups = createMemo(() => {
      const selected = status();
      const groups = groupsByKind();
      return selected === 'all' ? groups : groups.filter((group) => group.status === selected);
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
            <For each={STATUSES}>
               {(kind) => (
                  <div class={comparePanelStyles[`compare__count--${kind}`]}>
                     <dt>{STATUS_LABELS[kind]}</dt>
                     <dd>{props.result.groupCounts[kind]}</dd>
                  </div>
               )}
            </For>
         </dl>
         <p role="status" class={comparePanelStyles.compare__summary}>
            {totalGroups() === 0
               ? 'No changes in notes, bombs, walls, arcs, chains, or variable NJS events.'
               : `${totalGroups()} changed beats`}
         </p>
         <Show when={props.result.omittedChanges > 0}>
            <p class={comparePanelStyles.compare__notice}>
               {props.result.omittedChanges} object changes not shown. Filters apply to shown
               changes.
            </p>
         </Show>
         <Show when={totalGroups() > 0}>
            <div class={comparePanelStyles.compare__filters}>
               <For each={filters}>
                  {(filter) => (
                     <label class={comparePanelStyles.compare__field} for={filter.id}>
                        <span>{filter.label}</span>
                        <select
                           id={filter.id}
                           value={filter.value()}
                           onChange={(event) => {
                              filter.setValue(event.currentTarget.value);
                              setPage(0);
                           }}
                        >
                           <option value="all">{filter.all}</option>
                           <For each={filter.options}>
                              {([key, label]) => <option value={key}>{label}</option>}
                           </For>
                        </select>
                     </label>
                  )}
               </For>
            </div>
            <Show when={timeGroups().length} fallback={<p role="status">No matching changes.</p>}>
               <div>
                  <table class={comparePanelStyles.compare__table} ref={resultsTable}>
                     <caption class="visually-hidden">Gameplay changes</caption>
                     <thead>
                        <tr>
                           <For each={['Before', 'After'] as const}>
                              {(side) => (
                                 <th scope="col">
                                    {side}
                                    <span class={comparePanelStyles['compare__map-label']}>
                                       {side === 'Before' ? props.beforeLabel : props.afterLabel}
                                    </span>
                                 </th>
                              )}
                           </For>
                        </tr>
                     </thead>
                     <For each={visible()}>{(group) => <TimeGroupRows group={group} />}</For>
                  </table>
                  <Show when={pages() > 1}>
                     <TablePagination
                        class={comparePanelStyles.compare__pagination}
                        label="Comparison result pages"
                        page={page()}
                        pages={pages()}
                        onPage={setPage}
                        scrollTarget={() => resultsTable}
                     />
                  </Show>
               </div>
            </Show>
         </Show>
      </section>
   );
}
