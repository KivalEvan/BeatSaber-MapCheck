import {
   EventBoxRows,
   EventRows,
   StatsColumnHeadings,
   StatsMatrix,
   StatsTable,
} from './StatsTableRows.tsx';
import statsPanelStyles from './StatsPanel.module.scss';

const boxCounts = ['Group', 'Box', 'Base'];
const boxRows = ['Total', 'Color', 'Rotate', 'Translate', 'FX'].map((label) => ({
   label,
   cells: boxCounts.map((count) => ({
      id: `stats__table-ebg-${count.toLowerCase()}-${label.toLowerCase()}`,
   })),
}));

export function StatsEventsColumn() {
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
