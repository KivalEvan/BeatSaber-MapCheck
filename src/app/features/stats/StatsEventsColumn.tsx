import { EventBoxRows, EventRows, Value } from './StatsTableRows.tsx';
import statsPanelStyles from './StatsPanel.module.scss';

export function StatsEventsColumn() {
   return (
      <div class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--events']}`}>
         <div class={statsPanelStyles.stats__card}>
            <table
               class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__table--events']}`}
            >
               <caption class={statsPanelStyles['stats__table-caption']}>Events</caption>
               <thead>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        ID
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Event
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Count
                     </th>
                  </tr>
               </thead>
               <tbody id="stats__table-events-content">
                  <EventRows />
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>Event Box Groups</caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        <span class="visually-hidden">Event type</span>
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Group
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Box
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Base
                     </th>
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Total
                     </th>
                     <Value id="stats__table-ebg-group-total" />
                     <Value id="stats__table-ebg-box-total" />
                     <Value id="stats__table-ebg-base-total" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Color
                     </th>
                     <Value id="stats__table-ebg-group-color" />
                     <Value id="stats__table-ebg-box-color" />
                     <Value id="stats__table-ebg-base-color" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Rotate
                     </th>
                     <Value id="stats__table-ebg-group-rotate" />
                     <Value id="stats__table-ebg-box-rotate" />
                     <Value id="stats__table-ebg-base-rotate" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Translate
                     </th>
                     <Value id="stats__table-ebg-group-translate" />
                     <Value id="stats__table-ebg-box-translate" />
                     <Value id="stats__table-ebg-base-translate" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        FX
                     </th>
                     <Value id="stats__table-ebg-group-fx" />
                     <Value id="stats__table-ebg-box-fx" />
                     <Value id="stats__table-ebg-base-fx" />
                  </tr>
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table
               class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__table--event-groups']}`}
            >
               <caption class={statsPanelStyles['stats__table-caption']}>
                  Event Box Groups by ID
               </caption>
               <thead>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        ID
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Group
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Type
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Groups
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Boxes
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Bases
                     </th>
                  </tr>
               </thead>
               <tbody id="stats__table-ebg-content">
                  <EventBoxRows />
               </tbody>
            </table>
         </div>
      </div>
   );
}
