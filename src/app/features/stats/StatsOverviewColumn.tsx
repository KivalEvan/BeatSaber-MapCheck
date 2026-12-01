import { Value } from './StatsTableRows.tsx';
import statsPanelStyles from './StatsPanel.module.scss';

export function StatsOverviewColumn() {
   return (
      <div
         class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--overview']}`}
      >
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>Map Settings</caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Version
                     </th>
                     <Value id="stats__table-settings-version" colSpan={2} />
                  </tr>
                  <tr>
                     <th
                        class={statsPanelStyles['stats__table-header']}
                        scope="rowgroup"
                        rowSpan={4}
                        colSpan={2}
                     >
                        Note Jump Speed
                     </th>
                     <Value id="stats__table-settings-njs" colSpan={2} />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Min
                     </th>
                     <Value id="stats__table-settings-njs-min" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Max
                     </th>
                     <Value id="stats__table-settings-njs-max" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Events
                     </th>
                     <Value id="stats__table-settings-njs-count" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Spawn Distance Modifier
                     </th>
                     <Value id="stats__table-settings-sdm" colSpan={2} />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Half Jump Duration
                     </th>
                     <Value id="stats__table-settings-hjd" colSpan={2} />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Jump Distance
                     </th>
                     <Value id="stats__table-settings-jd" colSpan={2} />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Reaction Time
                     </th>
                     <Value id="stats__table-settings-rt" colSpan={2} />
                  </tr>
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>
                  Notes per Second (NPS)
               </caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Overall
                     </th>
                     <Value id="stats__table-nps-overall" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Mapped
                     </th>
                     <Value id="stats__table-nps-mapped" />
                  </tr>
                  <tr>
                     <th
                        class={statsPanelStyles['stats__table-header']}
                        scope="rowgroup"
                        rowSpan={3}
                     >
                        Peak
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        16-beat
                     </th>
                     <Value id="stats__table-nps-peak-16" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        8-beat
                     </th>
                     <Value id="stats__table-nps-peak-8" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        4-beat
                     </th>
                     <Value id="stats__table-nps-peak-4" />
                  </tr>
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table
               class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__table--sps']}`}
            >
               <caption class={statsPanelStyles['stats__table-caption']}>
                  Swings per Second (SPS)
               </caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        <span class="visually-hidden">Metric</span>
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Total
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Red
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Blue
                     </th>
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Calculated
                     </th>
                     <Value id="stats__table-sps-avg-total" />
                     <Value id="stats__table-sps-avg-red" />
                     <Value id="stats__table-sps-avg-blue" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Median
                     </th>
                     <Value id="stats__table-sps-median-total" />
                     <Value id="stats__table-sps-median-red" />
                     <Value id="stats__table-sps-median-blue" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Peak
                     </th>
                     <Value id="stats__table-sps-peak-total" />
                     <Value id="stats__table-sps-peak-red" />
                     <Value id="stats__table-sps-peak-blue" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Total
                     </th>
                     <Value id="stats__table-sps-total-total" />
                     <Value id="stats__table-sps-total-red" />
                     <Value id="stats__table-sps-total-blue" />
                  </tr>
               </tbody>
            </table>
         </div>
      </div>
   );
}
