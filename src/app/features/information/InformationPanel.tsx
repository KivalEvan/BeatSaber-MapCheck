import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import type { IInformationData } from '../../../types/information.ts';
import { useApp } from '../../context.tsx';
import panelStyles from '../../components/Panel.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import { InformationTable } from './InformationTable.tsx';
import informationPanelStyles from './InformationPanel.module.scss';

interface IInformationState {
   readonly sessionId: string | null;
   readonly requestKey: string | null;
   readonly cached: { readonly key: string; readonly data: IInformationData } | null;
   readonly loading: boolean;
   readonly error: string | null;
}

function isAbortError(error: unknown): boolean {
   return (
      (error instanceof DOMException && error.name === 'AbortError') ||
      (typeof error === 'object' &&
         error !== null &&
         'name' in error &&
         error.name === 'AbortError')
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
   const contributors = createMemo(() => map()?.metadata.contributors ?? []);
   const [information, setInformation] = createSignal<IInformationState>({
      sessionId: null,
      requestKey: null,
      cached: null,
      loading: false,
      error: null,
   });
   createEffect(() => {
      const session = app.session();
      const sessionId = session.kind === 'ready' ? session.id : null;
      const previous = untrack(information);
      const sameSession = previous.sessionId === sessionId;
      const retained = sameSession ? previous.cached : null;
      // Keep session invalidation live, but do not subscribe to hidden request inputs.
      // Effect cleanup cancels the previous consumer when the panel becomes hidden.
      if (app.activeMainTab() !== 'info') {
         setInformation({
            sessionId,
            requestKey: null,
            cached: retained,
            loading: false,
            error: null,
         });
         return;
      }
      const loaded = map();
      const characteristic = app.selection.characteristic;
      const difficulty = app.selection.difficulty;
      const duration = loaded?.media.duration ?? loaded?.metadata.duration ?? null;
      const mapKey =
         sessionId && characteristic && difficulty
            ? `${sessionId}:${characteristic}:${difficulty}`
            : null;
      const requestKey = mapKey ? JSON.stringify([mapKey, app.settings.rounding, duration]) : null;
      const hasCachedResponse = retained?.key === requestKey;
      setInformation({
         sessionId,
         requestKey,
         cached: retained,
         loading: !hasCachedResponse && loaded !== null && mapKey !== null,
         error: null,
      });
      if (hasCachedResponse || !loaded || !characteristic || !difficulty || !requestKey) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const isCurrentRequest = (): boolean =>
         !controller.signal.aborted && untrack(() => information().requestKey) === requestKey;
      void app
         .requestInformation(
            { characteristic, difficulty, rounding: app.settings.rounding, duration },
            controller.signal,
         )
         .then(
            (data) => {
               if (!isCurrentRequest()) return;
               setInformation({
                  sessionId,
                  requestKey,
                  cached: { key: requestKey, data },
                  loading: false,
                  error: null,
               });
            },
            (error: unknown) => {
               if (!isCurrentRequest() || isAbortError(error)) return;
               const message = error instanceof Error ? error.message : String(error);
               setInformation({
                  sessionId,
                  requestKey,
                  cached: null,
                  loading: false,
                  error: message,
               });
            },
         );
   });
   const top = () => information()?.cached?.data.summary ?? null;
   const rows = () => information()?.cached?.data.rows ?? [];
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
                  <p
                     class={`${panelStatusStyles['panel-status']} ${informationPanelStyles['info__status']}`}
                     role="status"
                  >
                     {sessionMessage()}
                  </p>
               }
            >
               <section
                  class={`${panelStyles['panel-card']} ${informationPanelStyles['info__overview']}`}
                  aria-label="Map details and contributors"
               >
                  <div class={informationPanelStyles['info__summary']}>
                     <For each={top()?.fields}>
                        {(field) => (
                           <div
                              class={informationPanelStyles['info__summary-field']}
                              title={field.label}
                           >
                              <span class={informationPanelStyles['info__label']}>
                                 {field.label}
                              </span>
                              <span class={informationPanelStyles['info__values']}>
                                 <For each={field.values}>
                                    {(value) => (
                                       <span class={informationPanelStyles['info__value']}>
                                          <Show when={value.label}>
                                             {(label) => (
                                                <span
                                                   class={
                                                      informationPanelStyles['info__value-label']
                                                   }
                                                >
                                                   {label()}
                                                </span>
                                             )}
                                          </Show>
                                          {value.value}
                                       </span>
                                    )}
                                 </For>
                              </span>
                           </div>
                        )}
                     </For>
                  </div>
                  <Show when={contributors().length > 0}>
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
                           <For each={contributors()}>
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
                                    <div
                                       class={informationPanelStyles['info__contributors-content']}
                                    >
                                       <span
                                          class={informationPanelStyles['info__contributors-name']}
                                       >
                                          {contributor._name}
                                       </span>
                                       <span
                                          class={informationPanelStyles['info__contributors-role']}
                                       >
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
               <div
                  class={`${panelStyles['panel-card']} ${informationPanelStyles['info__table-card']}`}
                  aria-busy={information().loading ? 'true' : 'false'}
               >
                  <Show when={information()?.error}>
                     {(error) => (
                        <div
                           class={`${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']} ${informationPanelStyles['info__status']}`}
                           role="alert"
                        >
                           {`ERROR: ${error()}`}
                        </div>
                     )}
                  </Show>
                  <Show when={information()?.loading}>
                     <div
                        class={`${panelStatusStyles['panel-status']} ${informationPanelStyles['info__status']}`}
                        classList={{ 'visually-hidden': information().cached !== null }}
                        role="status"
                     >
                        Loading map information…
                     </div>
                  </Show>
                  <InformationTable rows={rows()} count={app.settings.infoRowCount} />
               </div>
            </Show>
         </section>
      </Show>
   );
}
