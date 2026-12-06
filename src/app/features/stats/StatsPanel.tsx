import { Show } from 'solid-js';
import panelStyles from '../../components/Panel.module.scss';
import statsPanelStyles from './StatsPanel.module.scss';
import { useApp } from '../../context.tsx';
import { StatsNotesColumn } from './StatsNotesColumn.tsx';
import { StatsModelContext, createStatsModel } from './statsModel.ts';
import {
   EventBoxRows,
   EventRows,
   StatsColumnHeadings,
   StatsHeading,
   StatsMatrix,
   StatsTable,
   StatsValueRow,
   StatsValueRows,
   Value,
} from './StatsTableRows.tsx';

const swingColumns = ['Total', 'Red', 'Blue'];
const swingMetrics = [
   { label: 'Calculated', id: 'avg' },
   { label: 'Median', id: 'median' },
   { label: 'Peak', id: 'peak' },
   { label: 'Total', id: 'total' },
];

const swingRows = swingMetrics.map((metric) => ({
   label: metric.label,
   cells: swingColumns.map((hand) => ({
      id: `stats__table-sps-${metric.id}-${hand.toLowerCase()}`,
   })),
}));

const jumpRows = [
   { label: 'Spawn Distance Modifier', id: 'stats__table-settings-sdm' },
   { label: 'Half Jump Duration', id: 'stats__table-settings-hjd' },
   { label: 'Jump Distance', id: 'stats__table-settings-jd' },
   { label: 'Reaction Time', id: 'stats__table-settings-rt' },
];

function StatsOverviewColumn() {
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
               <StatsValueRow label="Min target" id="stats__table-settings-njs-min" />
               <StatsValueRow label="Max target" id="stats__table-settings-njs-max" />
               <StatsValueRow
                  label="Events"
                  id="stats__table-settings-njs-count"
                  count="njsEvents"
               />
               <StatsValueRows rows={jumpRows} labelSpan={2} colSpan={2} />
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
            <StatsMatrix columns={swingColumns} hiddenLabel="Metric" rows={swingRows} />
         </StatsTable>
      </div>
   );
}

const boxCounts = ['Group', 'Box', 'Base'];
const boxRows = ['Total', 'Color', 'Rotate', 'Translate', 'FX'].map((label) => ({
   label,
   cells: boxCounts.map((count) => ({
      id: `stats__table-ebg-${count.toLowerCase()}-${label.toLowerCase()}`,
   })),
}));

function StatsEventsColumn() {
   return (
      <div class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--events']}`}>
         <StatsTable caption="Events" variant="events">
            <thead>
               <StatsColumnHeadings labels={['ID', 'Event', 'Count']} />
            </thead>
            <tbody id="stats__table-events-content">
               <EventRows />
            </tbody>
         </StatsTable>
         <StatsTable caption="Event Box Groups">
            <StatsMatrix columns={boxCounts} hiddenLabel="Event type" rows={boxRows} />
         </StatsTable>
         <StatsTable caption="Event Box Groups by ID" variant="event-groups">
            <thead>
               <StatsColumnHeadings labels={['ID', 'Group', 'Type', 'Groups', 'Boxes', 'Bases']} />
            </thead>
            <tbody id="stats__table-ebg-content">
               <EventBoxRows />
            </tbody>
         </StatsTable>
      </div>
   );
}

export function StatsPanel() {
   const app = useApp();
   const model = createStatsModel(app);
   return (
      <StatsModelContext.Provider value={model}>
         <section
            class={`${panelStyles.panel} ${panelStyles['panel-content']} ${panelStyles['panel-grid']} ${statsPanelStyles.stats__content}`}
            aria-labelledby="stats-heading"
         >
            <h2 class="visually-hidden" id="stats-heading">
               Statistics
            </h2>
            <Show
               when={app.session().kind === 'ready'}
               fallback={
                  <Show when={app.session().kind === 'idle' || app.session().kind === 'error'}>
                     <p
                        class={`${panelStyles['panel-status']} ${statsPanelStyles['stats__status']}`}
                        role="status"
                     >
                        Load a map to view statistics.
                     </p>
                  </Show>
               }
            >
               <StatsOverviewColumn />
               <StatsNotesColumn />
               <StatsEventsColumn />
            </Show>
         </section>
      </StatsModelContext.Provider>
   );
}
