import { For } from 'solid-js';
import {
   EventBoxRows,
   EventRows,
   StatsColumnHeadings,
   StatsRow,
   StatsTable,
   Value,
} from './StatsTableRows.tsx';
import statsPanelStyles from './StatsPanel.module.scss';

const boxCounts = ['Group', 'Box', 'Base'];
const boxTypes = ['Total', 'Color', 'Rotate', 'Translate', 'FX'];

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
            <tbody>
               <StatsColumnHeadings labels={boxCounts} hiddenLabel="Event type" />
               <For each={boxTypes}>
                  {(eventType) => (
                     <StatsRow label={eventType}>
                        <For each={boxCounts}>
                           {(count) => (
                              <Value
                                 id={`stats__table-ebg-${count.toLowerCase()}-${eventType.toLowerCase()}`}
                              />
                           )}
                        </For>
                     </StatsRow>
                  )}
               </For>
            </tbody>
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
