import { Show } from 'solid-js';
import { eventBoxSources } from '../../../beatmap/container.ts';
import { statsFields, swingHands, boxMeasures } from '../../../beatmap/statsFields.ts';
import panelStyles from '../../components/Panel.module.scss';
import statsPanelStyles from './StatsPanel.module.scss';
import { useApp } from '../../context.tsx';
import { StatsNotesColumn } from './StatsNotesColumn.tsx';
import { StatsModelContext, createStatsModel, statsColumnLabel } from './statsModel.ts';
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

const swingColumns = swingHands.map(statsColumnLabel);
const swingMetrics = [
   { label: 'Calculated', id: 'avg' },
   { label: 'Median', id: 'median' },
   { label: 'Peak', id: 'peak' },
   { label: 'Total', id: 'total' },
] as const;

const swingRows = swingMetrics.map((metric) => ({
   label: metric.label,
   cells: swingHands.map((hand) => ({
      id: statsFields.swings(metric.id, hand),
   })),
}));

const jumpRows = [
   { label: 'Spawn Distance Modifier', id: statsFields.spawnDistanceModifier },
   { label: 'Half Jump Duration', id: statsFields.halfJumpDuration },
   { label: 'Jump Distance', id: statsFields.jumpDistance },
   { label: 'Reaction Time', id: statsFields.reactionTime },
];

function StatsOverviewColumn() {
   return (
      <div
         class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--overview']}`}
      >
         <StatsTable caption="Map Settings">
            <tbody>
               <StatsValueRow label="Version" id={statsFields.version} labelSpan={2} colSpan={2} />
               <tr>
                  <StatsHeading scope="rowgroup" rowSpan={4} colSpan={2}>
                     Note Jump Speed
                  </StatsHeading>
                  <Value id={statsFields.njs} colSpan={2} />
               </tr>
               <StatsValueRow label="Min target" id={statsFields.minNjs} />
               <StatsValueRow label="Max target" id={statsFields.maxNjs} />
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
               <StatsValueRow label="Overall" id={statsFields.overallNps} labelSpan={2} />
               <StatsValueRow label="Mapped" id={statsFields.mappedNps} labelSpan={2} />
               <tr>
                  <StatsHeading scope="rowgroup" rowSpan={3}>
                     Peak
                  </StatsHeading>
                  <StatsHeading>16-beat</StatsHeading>
                  <Value id={statsFields.peakNps(16)} />
               </tr>
               <StatsValueRow label="8-beat" id={statsFields.peakNps(8)} />
               <StatsValueRow label="4-beat" id={statsFields.peakNps(4)} />
            </tbody>
         </StatsTable>
         <StatsTable caption="Swings per Second (SPS)" variant="sps">
            <StatsMatrix columns={swingColumns} hiddenLabel="Metric" rows={swingRows} />
         </StatsTable>
      </div>
   );
}

const boxCounts = boxMeasures.map(statsColumnLabel);
const boxTypes = ['total', ...eventBoxSources.map(([type]) => type)] as const;
const boxRows = boxTypes.map((type) => ({
   label: statsColumnLabel(type),
   cells: boxMeasures.map((measure) => ({ id: statsFields.eventBoxes(measure, type) })),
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
