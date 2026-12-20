import type { JSX } from '@solidjs/web';
import panelStyles from '../../components/Panel.module.scss';
import { For, Show, createMemo, type ParentProps, type Setter } from 'solid-js';
import type { IBeatmapCounts } from '../../../worker/protocol.ts';
import statsPanelStyles from './StatsPanel.module.scss';
import { useStatsModel } from './statsModel.ts';

interface IStatsTableProps {
   caption: string;
   variant?: 'sps' | 'events' | 'event-groups';
}

export function StatsTable(props: ParentProps<IStatsTableProps>) {
   const tableClass = () =>
      `${statsPanelStyles.stats__table}${props.variant ? ` ${statsPanelStyles[`stats__table--${props.variant}`]}` : ''}`;
   return (
      <div class={`${panelStyles['panel-card']} ${statsPanelStyles.stats__card}`}>
         <table class={tableClass()}>
            <caption
               class={`${panelStyles['panel-heading']} ${statsPanelStyles['stats__table-caption']}`}
            >
               {props.caption}
            </caption>
            {props.children}
         </table>
      </div>
   );
}

interface IStatsHeadingProps {
   scope?: 'row' | 'rowgroup' | 'col';
   colSpan?: number;
   rowSpan?: number;
}

export function StatsHeading(props: ParentProps<IStatsHeadingProps>) {
   return (
      <th
         class={statsPanelStyles['stats__table-header']}
         scope={props.scope ?? 'row'}
         colspan={props.colSpan}
         rowspan={props.rowSpan}
      >
         {props.children}
      </th>
   );
}

export function StatsColumnHeadings(props: { labels: readonly string[]; hiddenLabel?: string }) {
   return (
      <tr>
         <Show when={props.hiddenLabel}>
            <StatsHeading scope="col">
               <span class="visually-hidden">{props.hiddenLabel}</span>
            </StatsHeading>
         </Show>
         <For each={props.labels}>
            {(label) => <StatsHeading scope="col">{label}</StatsHeading>}
         </For>
      </tr>
   );
}

interface IStatsRowProps {
   label: string;
   labelSpan?: number;
   class?: string;
}

export function StatsRow(props: ParentProps<IStatsRowProps>) {
   return (
      <tr class={props.class}>
         <StatsHeading colSpan={props.labelSpan}>{props.label}</StatsHeading>
         {props.children}
      </tr>
   );
}

interface IValueProps {
   id: string;
   colSpan?: number;
   children?: string;
   count?: keyof IBeatmapCounts;
}

export function Value(props: IValueProps) {
   const model = useStatsModel();
   const value = () =>
      props.count === undefined
         ? model().values[props.id]
         : model().current?.beatmap?.counts[props.count];
   return (
      <td class={statsPanelStyles['stats__table-element']} id={props.id} colspan={props.colSpan}>
         {value() ?? props.children ?? <span aria-hidden="true">&nbsp;</span>}
      </td>
   );
}

type StatsValueRowProps = IStatsRowProps & Omit<IValueProps, 'children'>;

export function StatsValueRow(props: StatsValueRowProps) {
   return (
      <StatsRow label={props.label} labelSpan={props.labelSpan} class={props.class}>
         <Value id={props.id} colSpan={props.colSpan} count={props.count} />
      </StatsRow>
   );
}

export function StatsValueRows(props: {
   rows: readonly StatsValueRowProps[];
   labelSpan?: number;
   colSpan?: number;
}) {
   return (
      <For each={props.rows}>
         {(row) => <StatsValueRow labelSpan={props.labelSpan} colSpan={props.colSpan} {...row} />}
      </For>
   );
}

interface IStatsMatrixRow {
   label: string;
   class?: string;
   cells: readonly IValueProps[];
}

export function StatsMatrix(props: {
   columns: readonly string[];
   hiddenLabel: string;
   rows: readonly IStatsMatrixRow[];
}) {
   return (
      <tbody>
         <StatsColumnHeadings labels={props.columns} hiddenLabel={props.hiddenLabel} />
         <For each={props.rows}>
            {(row) => (
               <StatsRow label={row.label} class={row.class}>
                  <For each={row.cells}>{(cell) => <Value {...cell} />}</For>
               </StatsRow>
            )}
         </For>
      </tbody>
   );
}

interface IDistributionCellProps {
   label: string;
   cell: { count: number; percentage: number; intensity: number };
   symbol?: string;
}

export function DistributionCell(props: IDistributionCellProps) {
   return (
      <td
         class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-cell']}`}
         style={`--stats-fill: ${props.cell.count ? 12 + props.cell.intensity * 38 : 0}%`}
         aria-label={`${props.label}: ${props.cell.count} objects, ${props.cell.percentage}%`}
      >
         <Show when={props.symbol}>
            <span class={statsPanelStyles['stats__direction']} aria-hidden="true">
               {props.symbol}
            </span>
         </Show>
         <strong>{props.cell.count}</strong>
         <span>{props.cell.percentage}%</span>
      </td>
   );
}

export function DistributionShare(props: { percentage: number }) {
   return (
      <td
         class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-total']}`}
      >
         {props.percentage}%
      </td>
   );
}

const noteTypes = ['Note', 'Arc', 'Chain'];

interface IDistributionTableProps {
   kind: 'placement' | 'angle';
   summary: JSX.Element;
   enabled: () => Record<string, boolean>;
   setEnabled: Setter<Record<string, boolean>>;
}

export function DistributionTable(props: ParentProps<IDistributionTableProps>) {
   const controls = () => `stats__table-${props.kind}`;
   const placement = () => props.kind === 'placement';
   const groups = () => [
      { name: 'Type', items: placement() ? [...noteTypes, 'Bomb'] : noteTypes },
      { name: 'Color', items: ['Red', 'Blue'] },
   ];
   return (
      <div
         class={`${panelStyles['panel-card']} ${statsPanelStyles.stats__card} ${statsPanelStyles['stats__card--distribution']}`}
      >
         <h3 class={`${panelStyles['panel-heading']} ${statsPanelStyles['stats__card-title']}`}>
            {placement() ? 'Note Placement' : 'Note Angle'}
         </h3>
         <div class={statsPanelStyles['stats__filters']} aria-label="Distribution filters">
            <For each={groups()}>
               {(group) => (
                  <fieldset>
                     <legend class="visually-hidden">
                        Note {props.kind}: filter by object {group.name.toLowerCase()}
                     </legend>
                     <span class={statsPanelStyles['stats__selector-label']} aria-hidden="true">
                        {group.name}
                     </span>
                     <div class={statsPanelStyles['stats__selector-options']}>
                        {group.items.map((item) => {
                           const key = item.toLowerCase();
                           const id = () => `${controls()}-${key}`;
                           const optionClass =
                              statsPanelStyles[`stats__selector-option--${key}`] ?? '';
                           return (
                              <label
                                 class={`${statsPanelStyles['stats__selector-option']} ${optionClass}`}
                                 for={id()}
                              >
                                 <input
                                    id={id()}
                                    type="checkbox"
                                    aria-controls={controls()}
                                    checked={props.enabled()[key]}
                                    onChange={(event) =>
                                       props.setEnabled((current) => ({
                                          ...current,
                                          [key]: event.currentTarget.checked,
                                       }))
                                    }
                                 />
                                 <i aria-hidden="true" />
                                 <span>{item}</span>
                              </label>
                           );
                        })}
                     </div>
                  </fieldset>
               )}
            </For>
         </div>
         <p class={statsPanelStyles['stats__distribution-summary']} role="status">
            {props.summary}
         </p>
         <table
            class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__distribution']} ${statsPanelStyles[`stats__distribution--${props.kind}`]}`}
         >
            <caption class="visually-hidden">
               {placement()
                  ? 'Filtered note placement by row and lane'
                  : 'Filtered note angle distribution'}
            </caption>
            {props.children}
         </table>
      </div>
   );
}

export function EventRows() {
   const model = useStatsModel();
   const rows = createMemo(() => {
      const beatmap = model().current?.beatmap;
      if (!beatmap) return [];
      const entries = Object.entries(beatmap.stats.basicEvents);
      let total = 0;
      let chroma = 0;
      let chromaOld = 0;
      for (const [, count] of entries) {
         total += count.total;
         chroma += count.chroma;
         chromaOld += count.chromaOld;
      }
      const percentage = (count: number) => Math.round((count / total) * 1000) / 10;
      const row = (label: string, name: string | undefined, value: number, percentage: number) => ({
         label,
         name,
         value,
         percentage,
      });
      const rows = [row('Total', 'All basic events', total, total ? 100 : 0)];
      for (const [id, { total: count }] of entries) {
         rows.push(row(id, beatmap.eventNames[id], count, total ? percentage(count) : 0));
      }
      if (chroma) rows.push(row('Chroma', 'Chroma events', chroma, percentage(chroma)));
      if (chromaOld)
         rows.push(row('OG Chroma', 'Legacy Chroma events', chromaOld, percentage(chromaOld)));
      return rows;
   });
   return (
      <For each={rows()}>
         {(row) => (
            <tr>
               <StatsHeading>{row.label}</StatsHeading>
               <td class={statsPanelStyles['stats__event-name']}>{row.name}</td>
               <td
                  class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__bar-value']}`}
                  style={`--stats-fill: ${row.percentage}%`}
                  aria-label={`${row.value} events, ${row.percentage}% of basic events`}
               >
                  <strong>{row.value}</strong>
                  <span>{row.percentage}%</span>
               </td>
            </tr>
         )}
      </For>
   );
}

export function EventBoxRows() {
   const model = useStatsModel();
   const eventTypes = [
      { name: 'Color', letter: 'C' },
      { name: 'Rotate', letter: 'R' },
      { name: 'Translate', letter: 'T' },
      { name: 'FX', letter: 'F' },
   ];
   const groups = createMemo(() => {
      const beatmap = model().current?.beatmap;
      if (!beatmap) return [];
      const series = [
         beatmap.stats.lightColorEventBoxGroups,
         beatmap.stats.lightRotationEventBoxGroups,
         beatmap.stats.lightTranslationEventBoxGroups,
         beatmap.stats.fxEventBoxGroups,
      ];
      const keys = [...new Set(series.flatMap((counts) => Object.keys(counts)))];
      return keys.map((id) => ({
         id,
         name: beatmap.eventGroupNames[id],
         values: series.map(
            (counts) =>
               (counts as Record<string, { groups: number; boxes: number; bases: number }>)[id] ?? {
                  groups: 0,
                  boxes: 0,
                  bases: 0,
               },
         ),
      }));
   });
   return (
      <Show
         when={groups().length}
         fallback={
            <tr>
               <td class={statsPanelStyles['stats__empty']} colspan={6}>
                  No event box groups in this difficulty
               </td>
            </tr>
         }
      >
         <For each={groups()}>
            {(group) => (
               <For each={group.values}>
                  {(value, index) => (
                     <tr>
                        <Show when={index() === 0}>
                           <th
                              class={`${statsPanelStyles['stats__table-header']} ${statsPanelStyles['stats__event-group-id']}`}
                              scope="rowgroup"
                              rowspan={group.values.length}
                           >
                              {group.id}
                           </th>
                           <td
                              class={statsPanelStyles['stats__event-name']}
                              rowspan={group.values.length}
                           >
                              {group.name}
                           </td>
                        </Show>
                        <StatsHeading>
                           <span class="visually-hidden">{eventTypes[index()].name}</span>
                           <abbr aria-hidden="true" title={eventTypes[index()].name}>
                              {eventTypes[index()].letter}
                           </abbr>
                        </StatsHeading>
                        <td class={statsPanelStyles['stats__table-element']}>{value.groups}</td>
                        <td class={statsPanelStyles['stats__table-element']}>{value.boxes}</td>
                        <td class={statsPanelStyles['stats__table-element']}>{value.bases}</td>
                     </tr>
                  )}
               </For>
            )}
         </For>
      </Show>
   );
}
