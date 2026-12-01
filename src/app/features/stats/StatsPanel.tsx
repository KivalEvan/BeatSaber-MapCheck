import { Show } from 'solid-js';
import panelStyles from '../../components/Panel.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import statsPanelStyles from './StatsPanel.module.scss';
import { useApp } from '../../context.tsx';
import { StatsEventsColumn } from './StatsEventsColumn.tsx';
import { StatsNotesColumn } from './StatsNotesColumn.tsx';
import { StatsOverviewColumn } from './StatsOverviewColumn.tsx';
import { StatsModelContext, createStatsModel } from './statsModel.ts';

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
                        class={`${panelStatusStyles['panel-status']} ${statsPanelStyles['stats__status']}`}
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
