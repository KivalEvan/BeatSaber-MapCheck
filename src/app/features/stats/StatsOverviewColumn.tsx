import { For } from 'solid-js';
import {
   StatsColumnHeadings,
   StatsHeading,
   StatsRow,
   StatsTable,
   StatsValueRow,
   Value,
} from './StatsTableRows.tsx';
import statsPanelStyles from './StatsPanel.module.scss';

const swingColumns = ['Total', 'Red', 'Blue'];
const swingMetrics = [
   { label: 'Calculated', id: 'avg' },
   { label: 'Median', id: 'median' },
   { label: 'Peak', id: 'peak' },
   { label: 'Total', id: 'total' },
];

export function StatsOverviewColumn() {
   return (
      <div
         class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--overview']}`}
      >
         <StatsTable caption="Map Settings">
            <tbody>
               <StatsValueRow
                  label="Version"
                  id="stats__table-settings-version"
                  labelSpan={2}
                  colSpan={2}
               />
               <tr>
                  <StatsHeading scope="rowgroup" rowSpan={4} colSpan={2}>
                     Note Jump Speed
                  </StatsHeading>
                  <Value id="stats__table-settings-njs" colSpan={2} />
               </tr>
               <StatsValueRow label="Min" id="stats__table-settings-njs-min" />
               <StatsValueRow label="Max" id="stats__table-settings-njs-max" />
               <StatsValueRow label="Events" id="stats__table-settings-njs-count" />
               <StatsValueRow
                  label="Spawn Distance Modifier"
                  id="stats__table-settings-sdm"
                  labelSpan={2}
                  colSpan={2}
               />
               <StatsValueRow
                  label="Half Jump Duration"
                  id="stats__table-settings-hjd"
                  labelSpan={2}
                  colSpan={2}
               />
               <StatsValueRow
                  label="Jump Distance"
                  id="stats__table-settings-jd"
                  labelSpan={2}
                  colSpan={2}
               />
               <StatsValueRow
                  label="Reaction Time"
                  id="stats__table-settings-rt"
                  labelSpan={2}
                  colSpan={2}
               />
            </tbody>
         </StatsTable>
         <StatsTable caption="Notes per Second (NPS)">
            <tbody>
               <StatsValueRow label="Overall" id="stats__table-nps-overall" labelSpan={2} />
               <StatsValueRow label="Mapped" id="stats__table-nps-mapped" labelSpan={2} />
               <tr>
                  <StatsHeading scope="rowgroup" rowSpan={3}>
                     Peak
                  </StatsHeading>
                  <StatsHeading>16-beat</StatsHeading>
                  <Value id="stats__table-nps-peak-16" />
               </tr>
               <StatsValueRow label="8-beat" id="stats__table-nps-peak-8" />
               <StatsValueRow label="4-beat" id="stats__table-nps-peak-4" />
            </tbody>
         </StatsTable>
         <StatsTable caption="Swings per Second (SPS)" variant="sps">
            <tbody>
               <StatsColumnHeadings labels={swingColumns} hiddenLabel="Metric" />
               <For each={swingMetrics}>
                  {(metric) => (
                     <StatsRow label={metric.label}>
                        <For each={swingColumns}>
                           {(hand) => (
                              <Value id={`stats__table-sps-${metric.id}-${hand.toLowerCase()}`} />
                           )}
                        </For>
                     </StatsRow>
                  )}
               </For>
            </tbody>
         </StatsTable>
      </div>
   );
}
