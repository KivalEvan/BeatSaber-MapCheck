import { For, Show, createMemo } from 'solid-js';
import statsPanelStyles from './StatsPanel.module.scss';
import { useStatsModel } from './statsModel.ts';

interface IValueProps {
   id: string;
   colSpan?: number;
   children?: string;
}

export function Value(props: IValueProps) {
   const model = useStatsModel();
   return (
      <td class={statsPanelStyles['stats__table-element']} id={props.id} colSpan={props.colSpan}>
         {model().values[props.id] ?? props.children ?? <span aria-hidden="true">&nbsp;</span>}
      </td>
   );
}

interface ISelectorsProps {
   prefix: 'placement' | 'angle';
   controls: string;
   types: string[];
   colors: string[];
   enabled: () => Record<string, boolean>;
   setEnabled: (key: string, value: boolean) => void;
}

export function Selectors(props: ISelectorsProps) {
   const distribution = props.prefix === 'placement' ? 'Note placement' : 'Note angle';
   const options = (items: string[]) =>
      items.map((item) => {
         const key = item.toLowerCase();
         const id = `stats__table-${props.prefix}-${key}`;
         const optionClass = statsPanelStyles[`stats__selector-option--${key}`] ?? '';
         return (
            <label class={`${statsPanelStyles['stats__selector-option']} ${optionClass}`} for={id}>
               <input
                  class={statsPanelStyles['stats__table-select']}
                  id={id}
                  type="checkbox"
                  aria-controls={props.controls}
                  checked={props.enabled()[key]}
                  onChange={(event) => props.setEnabled(key, event.currentTarget.checked)}
               />
               <span>{item}</span>
            </label>
         );
      });
   return (
      <div class={statsPanelStyles['stats__filters']} aria-label="Distribution filters">
         <fieldset>
            <legend class="visually-hidden">{distribution}: filter by object type</legend>
            <span class={statsPanelStyles['stats__selector-label']} aria-hidden="true">
               Type
            </span>
            <div class={statsPanelStyles['stats__selector-options']}>{options(props.types)}</div>
         </fieldset>
         <fieldset>
            <legend class="visually-hidden">{distribution}: filter by object color</legend>
            <span class={statsPanelStyles['stats__selector-label']} aria-hidden="true">
               Color
            </span>
            <div class={statsPanelStyles['stats__selector-options']}>{options(props.colors)}</div>
         </fieldset>
      </div>
   );
}

export function EventRows() {
   const model = useStatsModel();
   const rows = createMemo(() => {
      const beatmap = model().current?.beatmap;
      if (!beatmap) return [];
      const counts = beatmap.stats.basicEvents;
      const total = Object.values(counts).reduce((sum, count) => sum + count.total, 0);
      const chroma = Object.values(counts).reduce((sum, count) => sum + count.chroma, 0);
      const chromaOld = Object.values(counts).reduce((sum, count) => sum + count.chromaOld, 0);
      return [
         { label: 'Total', name: 'All basic events', value: total, percentage: total ? 100 : 0 },
         ...Object.entries(counts).map(([id, count]) => ({
            label: id,
            name: beatmap.eventNames[id],
            value: count.total,
            percentage: total ? Math.round((count.total / total) * 1000) / 10 : 0,
         })),
         ...(chroma
            ? [
                 {
                    label: 'Chroma',
                    name: 'Chroma events',
                    value: chroma,
                    percentage: Math.round((chroma / total) * 1000) / 10,
                 },
              ]
            : []),
         ...(chromaOld
            ? [
                 {
                    label: 'OG Chroma',
                    name: 'Legacy Chroma events',
                    value: chromaOld,
                    percentage: Math.round((chromaOld / total) * 1000) / 10,
                 },
              ]
            : []),
      ];
   });
   return (
      <For each={rows()}>
         {(row) => (
            <tr>
               <th class={statsPanelStyles['stats__table-header']} scope="row">
                  {row.label}
               </th>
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
   const eventTypes = ['Color', 'Rotate', 'Translate', 'FX'];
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
               <td class={statsPanelStyles['stats__empty']} colSpan={6}>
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
                              rowSpan={group.values.length}
                           >
                              {group.id}
                           </th>
                           <td
                              class={statsPanelStyles['stats__event-name']}
                              rowSpan={group.values.length}
                           >
                              {group.name}
                           </td>
                        </Show>
                        <th class={statsPanelStyles['stats__table-header']} scope="row">
                           {eventTypes[index()]}
                        </th>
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
