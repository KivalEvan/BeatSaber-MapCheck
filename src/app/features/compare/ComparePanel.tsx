import panelStyles from '../../components/Panel.module.scss';
import { For, Show } from 'solid-js';
import { useApp } from '../../context.tsx';
import { LoadWarnings } from '../../components/LoadWarnings.tsx';
import { createComparison, type IComparisonSide } from './comparison.ts';
import { CompareResults } from './CompareResults.tsx';
import comparePanelStyles from './ComparePanel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';

const compactButtonClass = `${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`;
const toolbarActionClass = `${compactButtonClass} ${comparePanelStyles['compare__toolbar-action']}`;
const noticeClass = `${comparePanelStyles.compare__notice} ${panelStyles['panel-status']}`;
const errorClass = `${noticeClass} ${panelStyles['panel-status--error']}`;

function CompareSource(props: {
   readonly kind: 'baseline' | 'target';
   readonly side: IComparisonSide;
   readonly onChange: (key: string) => void;
}) {
   const baseline = props.kind === 'baseline';
   const side = baseline ? 'Before' : 'After';
   const headingId = `compare-${side.toLowerCase()}-heading`;
   const selectId = `compare-${props.kind}`;
   return (
      <section class={comparePanelStyles.compare__source} aria-labelledby={headingId}>
         <div class={comparePanelStyles['compare__source-heading']}>
            <h3 class={panelStyles['panel-heading']} id={headingId}>
               {side}
            </h3>
            <span class={comparePanelStyles['compare__map-name']} title={props.side.title}>
               {props.side.title ?? (baseline ? undefined : 'No map selected')}
            </span>
         </div>
         <label class={comparePanelStyles.compare__field} for={selectId}>
            <span class="visually-hidden">
               {baseline ? 'Baseline difficulty' : 'Comparison difficulty'}
            </span>
            <select
               id={selectId}
               disabled={!props.side.options.length}
               onChange={(event) => props.onChange(event.currentTarget.value)}
            >
               <Show when={!props.side.options.length}>
                  <option value="">No map loaded</option>
               </Show>
               <For each={props.side.options}>
                  {(option) => (
                     <option value={option.key} selected={option.key === props.side.selected}>
                        {option.label}
                     </option>
                  )}
               </For>
            </select>
         </label>
      </section>
   );
}

export function ComparePanel() {
   const app = useApp();
   let uploadInput: HTMLInputElement | undefined;
   const model = createComparison(app);
   const uploadAction = () => {
      const kind = model.upload().kind;
      return kind === 'loading' || kind === 'ready' ? kind : undefined;
   };
   const clearComparisonFile = () => {
      model.clearUpload();
      uploadInput?.focus();
   };
   return (
      <section
         class={`${panelStyles['panel-content']} ${comparePanelStyles.compare}`}
         aria-labelledby="compare-heading"
      >
         <h2 class={panelStyles['panel-heading']} id="compare-heading">
            Gameplay diff
         </h2>
         <Show
            when={model.hasBaseline()}
            fallback={
               <Show when={app.session().kind === 'idle' || app.session().kind === 'error'}>
                  <p class={noticeClass} role="status">
                     Load a map to compare.
                  </p>
               </Show>
            }
         >
            <div class={comparePanelStyles.compare__toolbar}>
               <label class={comparePanelStyles['compare__source-choice']} for="compare-source">
                  <span class="visually-hidden">Comparison source</span>
                  <select
                     id="compare-source"
                     value={model.source()}
                     onChange={(event) =>
                        model.setSource(
                           event.currentTarget.value === 'upload' ? 'upload' : 'current',
                        )
                     }
                  >
                     <option value="upload">Upload another map</option>
                     <option value="current">Current map</option>
                  </select>
               </label>
               <Show when={model.source() === 'upload'}>
                  <div class={comparePanelStyles['compare__upload-control']}>
                     <input
                        id="compare-file"
                        ref={uploadInput}
                        class="visually-hidden"
                        type="file"
                        accept=".zip,.bsl"
                        aria-label="Comparison map ZIP or BSL"
                        aria-describedby={model.upload().filename ? 'compare-filename' : undefined}
                        aria-invalid={model.upload().error ? 'true' : undefined}
                        aria-errormessage={model.upload().error ? 'compare-file-error' : undefined}
                        onChange={(event) => {
                           void model.loadUpload(event.currentTarget.files?.[0]);
                           event.currentTarget.value = '';
                        }}
                     />
                     <label class={toolbarActionClass} for="compare-file">
                        {uploadAction() === 'ready' ? 'Replace map' : 'Choose map'}
                     </label>
                  </div>
                  <Show when={model.upload().filename}>
                     <span
                        class={comparePanelStyles.compare__filename}
                        id="compare-filename"
                        title={model.upload().filename}
                     >
                        {model.upload().filename}
                     </span>
                  </Show>
                  <Show when={uploadAction() === 'loading'}>
                     <span role="status">Loading…</span>
                  </Show>
                  <Show when={uploadAction()} keyed>
                     {(action) => (
                        <button
                           class={toolbarActionClass}
                           type="button"
                           aria-label={action === 'ready' ? 'Remove comparison map' : undefined}
                           onClick={clearComparisonFile}
                        >
                           {action === 'loading' ? 'Cancel upload' : 'Remove'}
                        </button>
                     )}
                  </Show>
               </Show>
            </div>
            <Show when={model.upload().error}>
               <p id="compare-file-error" class={errorClass} role="alert">
                  {model.upload().error}
               </p>
            </Show>
            <LoadWarnings warnings={model.upload().warnings} />
            <Show when={model.upload().workerUnavailable}>
               <p class={errorClass} role="alert">
                  Comparison map processing stopped. Choose the file again to compare.
               </p>
            </Show>
            <div class={comparePanelStyles.compare__sources}>
               <CompareSource
                  kind="baseline"
                  side={model.before()}
                  onChange={model.setBaselineKey}
               />
               <CompareSource kind="target" side={model.after()} onChange={model.setTargetKey} />
            </div>
            <Show when={model.comparison().kind === 'running'}>
               <p class={comparePanelStyles.compare__progress} role="status">
                  Comparing…
               </p>
            </Show>
            <Show when={model.comparison()} keyed>
               {(state) => {
                  switch (state.kind) {
                     case 'error':
                        return (
                           <div class={errorClass} role="alert">
                              <p>{state.message}</p>
                              <button
                                 class={compactButtonClass}
                                 type="button"
                                 disabled={model.workerUnavailable()}
                                 onClick={() => void model.compare()}
                              >
                                 Retry comparison
                              </button>
                           </div>
                        );
                     case 'ready':
                        return <CompareResults {...state} />;
                     case 'idle':
                     case 'running':
                        return undefined;
                  }
               }}
            </Show>
         </Show>
      </section>
   );
}
