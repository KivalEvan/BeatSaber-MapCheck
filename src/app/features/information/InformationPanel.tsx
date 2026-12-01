import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import type { IInformationData } from '../../../types/information.ts';
import { useApp } from '../../context.tsx';
import panelStyles from '../../components/Panel.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import { InformationTable } from './InformationTable.tsx';
import informationPanelStyles from './InformationPanel.module.scss';

const statusClass = `${panelStatusStyles['panel-status']} ${informationPanelStyles['info__status']}`;
const errorStatusClass = `${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']} ${informationPanelStyles['info__status']}`;

type InformationRequestState =
   | { readonly kind: 'idle' }
   | { readonly kind: 'loading'; readonly key: string }
   | { readonly kind: 'failed'; readonly message: string };

interface IInformationState {
   readonly sessionId: string | null;
   readonly cached: { readonly key: string; readonly data: IInformationData } | null;
   readonly request: InformationRequestState;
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
      cached: null,
      request: { kind: 'idle' },
   });
   createEffect(() => {
      const session = app.session();
      const sessionId = session.kind === 'ready' ? session.id : null;
      const previous = untrack(information);
      const sameSession = previous.sessionId === sessionId;
      const retained = sameSession ? previous.cached : null;
      // Keep session invalidation live, but do not subscribe to hidden request inputs.
      // Effect cleanup cancels the previous consumer when the panel becomes hidden.
      if (app.activeMainTab() !== 'info' || session.kind !== 'ready') {
         setInformation({
            sessionId,
            cached: retained,
            request: { kind: 'idle' },
         });
         return;
      }
      const characteristic = app.selection.characteristic;
      const difficulty = app.selection.difficulty;
      const duration = session.map.media.duration ?? session.map.metadata.duration;
      const requestKey =
         characteristic && difficulty
            ? JSON.stringify([
                 session.id,
                 characteristic,
                 difficulty,
                 app.settings.rounding,
                 duration,
              ])
            : null;
      if (session.workerError) {
         setInformation({
            sessionId,
            cached: retained?.key === requestKey ? retained : null,
            request: { kind: 'idle' },
         });
         return;
      }
      if (retained?.key === requestKey || !characteristic || !difficulty || !requestKey) {
         setInformation({ sessionId, cached: retained, request: { kind: 'idle' } });
         return;
      }
      const request = { kind: 'loading', key: requestKey } as const;
      setInformation({ sessionId, cached: retained, request });
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const isCurrentRequest = (): boolean =>
         !controller.signal.aborted && untrack(() => information().request) === request;
      void app
         .requestInformation(
            {
               loadId: session.id,
               characteristic,
               difficulty,
               rounding: app.settings.rounding,
               duration,
            },
            controller.signal,
         )
         .then(
            (data) => {
               if (!isCurrentRequest()) return;
               setInformation({
                  sessionId,
                  cached: { key: request.key, data },
                  request: { kind: 'idle' },
               });
            },
            (error: unknown) => {
               if (!isCurrentRequest() || isAbortError(error)) return;
               const message = error instanceof Error ? error.message : String(error);
               setInformation({
                  sessionId,
                  cached: null,
                  request: { kind: 'failed', message },
               });
            },
         );
   });
   const loading = () => information().request.kind === 'loading';
   const errorMessage = () => {
      const request = information().request;
      return request.kind === 'failed' ? request.message : null;
   };
   const data = createMemo(() => information().cached?.data);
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
               <section
                  class={`${panelStyles['panel-card']} ${informationPanelStyles['info__overview']}`}
                  aria-label="Map details and contributors"
               >
                  <div class={informationPanelStyles['info__summary']}>
                     <For each={data()?.summary?.fields}>
                        {(field) => (
                           <div
                              class={informationPanelStyles['info__summary-field']}
                              title={field.label}
                           >
                              <span class={informationPanelStyles['info__label']}>
                                 {field.label}
                              </span>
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
                        classList={{ 'visually-hidden': information().cached !== null }}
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
