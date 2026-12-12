import { createMemo, For, Show } from 'solid-js';
import type { ILoadedMapMetadata } from '../../../core/load/contracts.ts';
import type { IInformationSummary } from '../../../types/information.ts';
import { createInformationModel } from './informationModel.ts';
import { useApp } from '../../context.tsx';
import panelStyles from '../../components/Panel.module.scss';
import { InformationTable } from './InformationTable.tsx';
import informationPanelStyles from './InformationPanel.module.scss';

const statusClass = `${panelStyles['panel-status']} ${informationPanelStyles['info__status']}`;
const errorStatusClass = `${panelStyles['panel-status']} ${panelStyles['panel-status--error']} ${informationPanelStyles['info__status']}`;

function MapOverview(props: {
   readonly summary: IInformationSummary | null | undefined;
   readonly contributors: ILoadedMapMetadata['contributors'];
}) {
   return (
      <section
         class={`${panelStyles['panel-card']} ${informationPanelStyles['info__overview']}`}
         aria-label="Map details and contributors"
      >
         <div class={informationPanelStyles['info__summary']}>
            <For each={props.summary?.fields}>
               {(field) => (
                  <div class={informationPanelStyles['info__summary-field']} title={field.label}>
                     <span class={informationPanelStyles['info__label']}>{field.label}</span>
                     <span class={informationPanelStyles['info__values']}>
                        {field.values.map((value) => (
                           <span class={informationPanelStyles['info__value']}>
                              {value.label && (
                                 <span class={informationPanelStyles['info__value-label']}>
                                    {value.label}
                                 </span>
                              )}
                              {value.value}
                           </span>
                        ))}
                     </span>
                  </div>
               )}
            </For>
         </div>
         <Show when={props.contributors.length > 0}>
            <section
               class={informationPanelStyles['info__contributors']}
               aria-labelledby="contributors-heading"
            >
               <h3
                  class={`${panelStyles['panel-heading']} ${informationPanelStyles['info__section-title']}`}
                  id="contributors-heading"
               >
                  Contributors
               </h3>
               <div class={informationPanelStyles['info__contributors-list']}>
                  <For each={props.contributors}>
                     {(contributor) => (
                        <div class={informationPanelStyles['info__contributors-card']}>
                           <img
                              class={informationPanelStyles['info__contributors-image']}
                              src={
                                 contributor._imageUrl ??
                                 `${import.meta.env.BASE_URL}img/unknown.jpg`
                              }
                              alt=""
                           />
                           <div class={informationPanelStyles['info__contributors-content']}>
                              <span class={informationPanelStyles['info__contributors-name']}>
                                 {contributor._name}
                              </span>
                              <span class={informationPanelStyles['info__contributors-role']}>
                                 {contributor._role}
                              </span>
                           </div>
                        </div>
                     )}
                  </For>
               </div>
            </section>
         </Show>
      </section>
   );
}

export function InformationPanel() {
   const app = useApp();
   const sessionMessage = createMemo(() => {
      const session = app.session();
      return session.kind === 'idle' || session.kind === 'error'
         ? 'Load a map to view information.'
         : null;
   });
   const map = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready' ? session.map : null;
   });
   const { data, loading, errorMessage } = createInformationModel(app);
   return (
      <Show when={map() || sessionMessage()}>
         <section
            class={`${panelStyles['panel']} ${panelStyles['panel-content']} ${panelStyles['panel-grid']} ${informationPanelStyles['info__content']}`}
            aria-labelledby="information-heading"
         >
            <h2 class="visually-hidden" id="information-heading">
               Information
            </h2>
            <Show
               when={map()}
               fallback={
                  <p class={statusClass} role="status">
                     {sessionMessage()}
                  </p>
               }
            >
               <MapOverview
                  summary={data()?.summary}
                  contributors={map()?.metadata.contributors ?? []}
               />
               <div
                  class={`${panelStyles['panel-card']} ${informationPanelStyles['info__table-card']}`}
                  aria-busy={loading() ? 'true' : 'false'}
               >
                  <Show when={errorMessage()}>
                     {(error) => (
                        <div class={errorStatusClass} role="alert">
                           {`ERROR: ${error()}`}
                        </div>
                     )}
                  </Show>
                  <Show when={loading()}>
                     <div
                        class={statusClass}
                        classList={{ 'visually-hidden': data() !== undefined }}
                        role="status"
                     >
                        Loading map information…
                     </div>
                  </Show>
                  <InformationTable rows={data()?.rows ?? []} count={app.settings.infoRowCount} />
               </div>
            </Show>
         </section>
      </Show>
   );
}
