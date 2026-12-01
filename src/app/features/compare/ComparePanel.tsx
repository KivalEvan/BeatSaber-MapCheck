import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js';
import { LoadCoordinator } from '../../../core/load/coordinator.ts';
import type { LoadSession } from '../../../core/load/contracts.ts';
import { MapWorkerClient } from '../../../worker/client.ts';
import type { IGameplayDiff, IGameplaySelection } from '../../../types/gameplayDiff.ts';
import type { IBeatmapDto } from '../../../worker/protocol.ts';
import { useApp } from '../../context.tsx';
import { CHARACTERISTIC_LABELS, DIFFICULTY_LABELS } from '../../labels.ts';
import { CompareResults } from './CompareResults.tsx';
import comparePanelStyles from './ComparePanel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';

type ComparisonState =
   | { readonly kind: 'idle' | 'running' }
   | { readonly kind: 'error'; readonly message: string }
   | {
        readonly kind: 'ready';
        readonly result: IGameplayDiff;
        readonly beforeLabel: string;
        readonly afterLabel: string;
     };

function selectionKey(selection: IGameplaySelection): string {
   return JSON.stringify([selection.characteristic, selection.difficulty]);
}

function difficultyLabel(selection: IGameplaySelection): string {
   return `${CHARACTERISTIC_LABELS[selection.characteristic] ?? selection.characteristic} / ${DIFFICULTY_LABELS[selection.difficulty] ?? selection.difficulty}`;
}

function DifficultySelect(props: {
   readonly id: string;
   readonly label: string;
   readonly beatmaps: readonly IBeatmapDto[];
   readonly value: string;
   readonly onChange: (key: string) => void;
}) {
   return (
      <label class={comparePanelStyles.compare__field} for={props.id}>
         <span class="visually-hidden">{props.label}</span>
         <select
            id={props.id}
            disabled={!props.beatmaps.length}
            onChange={(event) => props.onChange(event.currentTarget.value)}
         >
            <Show when={!props.beatmaps.length}>
               <option value="">No map loaded</option>
            </Show>
            <For each={props.beatmaps}>
               {(beatmap) => (
                  <option
                     value={selectionKey(beatmap.info)}
                     selected={selectionKey(beatmap.info) === props.value}
                  >
                     {difficultyLabel(beatmap.info)}
                     {beatmap.info.customData._difficultyLabel
                        ? ` - ${beatmap.info.customData._difficultyLabel}`
                        : ''}
                  </option>
               )}
            </For>
         </select>
      </label>
   );
}

export function ComparePanel() {
   const app = useApp();
   let uploadInput: HTMLInputElement | undefined;
   const [source, setSource] = createSignal<'current' | 'upload'>('upload');
   const [baselineKey, setBaselineKey] = createSignal('');
   const [targetKey, setTargetKey] = createSignal('');
   const [uploadSession, setUploadSession] = createSignal<LoadSession>({ kind: 'idle' });
   const [filename, setFilename] = createSignal('');
   const [comparison, setComparison] = createSignal<ComparisonState>({ kind: 'idle' });
   let controller: AbortController | null = null;

   // Comparison uploads do not replace the active map or its check results.
   const uploadWorker = new MapWorkerClient();
   const uploadCoordinator = new LoadCoordinator({
      workerClient: uploadWorker,
      getSettings: () => ({
         load: { audio: false, cover: false, contributor: false },
         parse: {
            sorting: app.settings.sorting,
            dataCheck: app.settings.dataCheck,
            dataError: app.settings.dataError,
            archiveSafetyChecks: app.settings.archiveSafetyChecks,
         },
         facts: { aprilFooled: app.settings.aprilFooled },
      }),
   });
   const unsubscribe = uploadCoordinator.subscribe(({ session }) => setUploadSession(session));
   const baselineSession = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready' ? session : null;
   });
   const targetSession = createMemo(() => {
      if (source() === 'current') return baselineSession();
      const session = uploadSession();
      return session.kind === 'ready' ? session : null;
   });
   const baselineBeatmaps = () => baselineSession()?.map.metadata.beatmaps ?? [];
   const targetBeatmaps = () => targetSession()?.map.metadata.beatmaps ?? [];
   const baseline = createMemo(() =>
      baselineBeatmaps().find((beatmap) => selectionKey(beatmap.info) === baselineKey()),
   );
   const target = createMemo(() => {
      const beatmaps = targetBeatmaps();
      return (
         beatmaps.find((beatmap) => selectionKey(beatmap.info) === targetKey()) ??
         beatmaps.find((beatmap) =>
            source() === 'current'
               ? selectionKey(beatmap.info) !== baselineKey()
               : selectionKey(beatmap.info) === baselineKey(),
         ) ??
         beatmaps[0]
      );
   });
   const selectedTargetKey = () => {
      const beatmap = target();
      return beatmap ? selectionKey(beatmap.info) : '';
   };
   const clearUpload = () => {
      uploadCoordinator.reset();
      uploadWorker.terminate();
      setFilename('');
   };
   createEffect(
      on(baselineSession, (session, previous) => {
         if (session?.id === previous?.id) return;
         const beatmaps = session?.map.metadata.beatmaps ?? [];
         const selected =
            beatmaps.find(
               (beatmap) =>
                  beatmap.info.characteristic === app.selection.characteristic &&
                  beatmap.info.difficulty === app.selection.difficulty,
            ) ?? beatmaps[0];
         setBaselineKey(selected ? selectionKey(selected.info) : '');
         setTargetKey('');
         if (!session) {
            clearUpload();
            setSource('upload');
         }
      }),
   );
   const inputKey = createMemo(() =>
      JSON.stringify([
         baselineSession()?.id,
         baselineKey(),
         source(),
         targetSession()?.id,
         selectedTargetKey(),
      ]),
   );

   const compare = async () => {
      const before = baselineSession();
      const after = targetSession();
      const beforeBeatmap = baseline();
      const afterBeatmap = target();
      if (!before || !after || !beforeBeatmap || !afterBeatmap || controller) return;
      const operation = new AbortController();
      controller = operation;
      const key = inputKey();
      const beforeSelection: IGameplaySelection = {
         characteristic: beforeBeatmap.info.characteristic,
         difficulty: beforeBeatmap.info.difficulty,
      };
      const afterSelection: IGameplaySelection = {
         characteristic: afterBeatmap.info.characteristic,
         difficulty: afterBeatmap.info.difficulty,
      };
      setComparison({ kind: 'running' });
      try {
         const targetData =
            source() === 'current'
               ? { kind: 'selection' as const, selection: afterSelection }
               : {
                    kind: 'snapshot' as const,
                    snapshot: await uploadWorker.gameplaySnapshot(
                       { loadId: after.id, selection: afterSelection },
                       operation.signal,
                    ),
                 };
         if (operation.signal.aborted) return;
         const result = await app.compareGameplay(
            { loadId: before.id, baseline: beforeSelection, target: targetData },
            operation.signal,
         );
         if (operation.signal.aborted || inputKey() !== key) return;
         setComparison({
            kind: 'ready',
            result,
            beforeLabel: `${before.map.metadata.info.song.title} · ${difficultyLabel(beforeSelection)}`,
            afterLabel: `${after.map.metadata.info.song.title} · ${difficultyLabel(afterSelection)}`,
         });
      } catch (error) {
         if (!operation.signal.aborted && inputKey() === key)
            setComparison({
               kind: 'error',
               message: error instanceof Error ? error.message : String(error),
            });
      } finally {
         if (controller === operation) controller = null;
      }
   };
   createEffect(
      on(inputKey, () => {
         controller?.abort();
         controller = null;
         setComparison({ kind: 'idle' });
         void compare();
      }),
   );
   onCleanup(() => {
      controller?.abort();
      unsubscribe();
      uploadCoordinator.dispose();
   });
   const loadUpload = async (file: File | undefined) => {
      if (!file || !baselineSession()) return;
      setFilename(file.name);
      try {
         await uploadCoordinator.load({ kind: 'file', file });
      } catch {
         // Load failures are published by the coordinator.
      }
   };
   const readyResult = () => {
      const state = comparison();
      return state.kind === 'ready' ? state : null;
   };
   const comparisonError = () => {
      const state = comparison();
      return state.kind === 'error' ? state.message : null;
   };
   const uploadError = () => {
      const session = uploadSession();
      return session.kind === 'error' ? session.error.message : null;
   };

   const clearComparisonFile = () => {
      clearUpload();
      uploadInput?.focus();
   };
   return (
      <section class={comparePanelStyles.compare} aria-labelledby="compare-heading">
         <h2 id="compare-heading">Gameplay diff</h2>
         <Show
            when={baselineSession()}
            fallback={
               <Show when={app.session().kind === 'idle' || app.session().kind === 'error'}>
                  <p
                     class={`${comparePanelStyles.compare__notice} ${panelStatusStyles['panel-status']}`}
                     role="status"
                  >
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
                     value={source()}
                     onChange={(event) =>
                        setSource(event.currentTarget.value === 'upload' ? 'upload' : 'current')
                     }
                  >
                     <option value="upload">Upload another map</option>
                     <option value="current">Current map</option>
                  </select>
               </label>
               <Show when={source() === 'upload'}>
                  <div class={comparePanelStyles['compare__upload-control']}>
                     <input
                        id="compare-file"
                        ref={uploadInput}
                        class="visually-hidden"
                        type="file"
                        accept=".zip,.bsl"
                        aria-label="Comparison map ZIP or BSL"
                        aria-describedby={filename() ? 'compare-filename' : undefined}
                        aria-invalid={uploadError() ? 'true' : undefined}
                        onChange={(event) => {
                           void loadUpload(event.currentTarget.files?.[0]);
                           event.currentTarget.value = '';
                        }}
                     />
                     <label
                        class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']} ${comparePanelStyles['compare__toolbar-action']}`}
                        for="compare-file"
                     >
                        {uploadSession().kind === 'ready' ? 'Replace map' : 'Choose map'}
                     </label>
                  </div>
                  <Show when={filename()}>
                     <span
                        class={comparePanelStyles.compare__filename}
                        id="compare-filename"
                        title={filename()}
                     >
                        {filename()}
                     </span>
                  </Show>
                  <Show when={uploadSession().kind === 'loading'}>
                     <span role="status">Loading…</span>
                     <button
                        class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']} ${comparePanelStyles['compare__toolbar-action']}`}
                        type="button"
                        onClick={clearComparisonFile}
                     >
                        Cancel upload
                     </button>
                  </Show>
                  <Show when={uploadSession().kind === 'ready'}>
                     <button
                        class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']} ${comparePanelStyles['compare__toolbar-action']}`}
                        type="button"
                        aria-label="Remove comparison map"
                        onClick={clearComparisonFile}
                     >
                        Remove
                     </button>
                  </Show>
               </Show>
            </div>
            <Show when={uploadError() && source() === 'upload'}>
               <p
                  class={`${comparePanelStyles.compare__notice} ${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                  role="alert"
               >
                  {uploadError()} Choose another file.
               </p>
            </Show>
            <div class={comparePanelStyles.compare__sources}>
               <section
                  class={comparePanelStyles.compare__source}
                  aria-labelledby="compare-before-heading"
               >
                  <div class={comparePanelStyles['compare__source-heading']}>
                     <h3 id="compare-before-heading">Before</h3>
                     <span
                        class={comparePanelStyles['compare__map-name']}
                        title={baselineSession()?.map.metadata.info.song.title}
                     >
                        {baselineSession()?.map.metadata.info.song.title}
                     </span>
                  </div>
                  <DifficultySelect
                     id="compare-baseline"
                     label="Baseline difficulty"
                     beatmaps={baselineBeatmaps()}
                     value={baselineKey()}
                     onChange={setBaselineKey}
                  />
               </section>
               <section
                  class={comparePanelStyles.compare__source}
                  aria-labelledby="compare-after-heading"
               >
                  <div class={comparePanelStyles['compare__source-heading']}>
                     <h3 id="compare-after-heading">After</h3>
                     <span
                        class={comparePanelStyles['compare__map-name']}
                        title={targetSession()?.map.metadata.info.song.title}
                     >
                        {targetSession()?.map.metadata.info.song.title ?? 'No map selected'}
                     </span>
                  </div>
                  <DifficultySelect
                     id="compare-target"
                     label="Comparison difficulty"
                     beatmaps={targetBeatmaps()}
                     value={selectedTargetKey()}
                     onChange={setTargetKey}
                  />
               </section>
            </div>
            <Show when={comparison().kind === 'running'}>
               <p class={comparePanelStyles.compare__progress} role="status">
                  Comparing…
               </p>
            </Show>
            <Show when={comparisonError()}>
               {(message) => (
                  <div
                     class={`${comparePanelStyles.compare__notice} ${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                     role="alert"
                  >
                     <p>{message()}</p>
                     <button
                        class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`}
                        type="button"
                        onClick={() => void compare()}
                     >
                        Retry comparison
                     </button>
                  </div>
               )}
            </Show>
            <Show when={readyResult()} keyed>
               {(result) => (
                  <CompareResults
                     result={result.result}
                     beforeLabel={result.beforeLabel}
                     afterLabel={result.afterLabel}
                  />
               )}
            </Show>
         </Show>
      </section>
   );
}
