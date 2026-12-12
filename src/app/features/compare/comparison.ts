import { createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js';
import { encodeDifficultyKey, getErrorMessage } from '../../../utils.ts';
import { LoadCoordinator } from '../../../core/load/coordinator.ts';
import type { LoadSession, ILoadSessionReady } from '../../../core/load/contracts.ts';
import { MapWorkerClient } from '../../../worker/client.ts';
import type { IGameplayDiff, IGameplaySelection } from '../../../types/gameplayDiff.ts';
import type { IBeatmapDto } from '../../../worker/protocol.ts';
import type { useApp } from '../../context.tsx';
import { CHARACTERISTIC_LABELS, DIFFICULTY_LABELS } from '../../labels.ts';
import { loadErrorMessage } from '../../loadError.ts';
import { mapParseOptions } from '../../settings.ts';
import { selectedBeatmap } from '../../selection.ts';

type ComparisonState =
   | { readonly kind: 'idle' | 'running' }
   | { readonly kind: 'error'; readonly message: string }
   | {
        readonly kind: 'ready';
        readonly result: IGameplayDiff;
        readonly beforeLabel: string;
        readonly afterLabel: string;
     };

function difficultyLabel(selection: IGameplaySelection): string {
   return `${CHARACTERISTIC_LABELS[selection.characteristic] ?? selection.characteristic} / ${DIFFICULTY_LABELS[selection.difficulty] ?? selection.difficulty}`;
}

function selectionKey({ characteristic, difficulty }: IGameplaySelection): string {
   return encodeDifficultyKey(characteristic, difficulty);
}

export interface IComparisonSide {
   readonly title: string | undefined;
   readonly selected: string;
   readonly options: readonly { readonly key: string; readonly label: string }[];
}

function comparisonOptions(beatmaps: readonly IBeatmapDto[]): IComparisonSide['options'] {
   return beatmaps.map(({ info }) => ({
      key: selectionKey(info),
      label: info.customData._difficultyLabel
         ? `${difficultyLabel(info)} - ${info.customData._difficultyLabel}`
         : difficultyLabel(info),
   }));
}

type ComparisonApp = Pick<
   ReturnType<typeof useApp>,
   'session' | 'selection' | 'settings' | 'compareGameplay'
>;
type ComparisonSource = 'current' | 'upload';

function createComparisonUpload(app: ComparisonApp, source: () => ComparisonSource) {
   const [uploadSession, setUploadSession] = createSignal<LoadSession>({ kind: 'idle' });
   const [filename, setFilename] = createSignal('');
   // Comparison uploads do not replace the active map or its check results.
   const uploadWorker = new MapWorkerClient();
   const uploadCoordinator = new LoadCoordinator({
      workerClient: uploadWorker,
      getSettings: () => ({
         load: { audio: false, cover: false, contributor: false },
         parse: mapParseOptions(app.settings),
      }),
   });
   const unsubscribe = uploadCoordinator.subscribe(({ session }) => setUploadSession(session));
   onCleanup(() => {
      unsubscribe();
      uploadCoordinator.dispose();
   });

   const clearUpload = () => {
      uploadCoordinator.reset();
      setFilename('');
   };
   const loadUpload = async (file: File | undefined) => {
      if (!file || app.session().kind !== 'ready') return;
      setFilename(file.name);
      try {
         await uploadCoordinator.load({ kind: 'file', file });
      } catch {
         // Load failures are published by the coordinator.
      }
   };
   const upload = createMemo(() => {
      const session = uploadSession();
      const showingUpload = source() === 'upload';
      return {
         kind: session.kind,
         filename: filename(),
         error:
            showingUpload && session.kind === 'error'
               ? loadErrorMessage(session.error, 'file')
               : undefined,
         warnings:
            showingUpload && session.kind === 'ready' ? session.map.metadata.warnings : undefined,
         workerUnavailable: showingUpload && session.kind === 'ready' && !!session.workerError,
      };
   });
   return { uploadWorker, uploadSession, upload, clearUpload, loadUpload };
}

function selectTarget(
   beatmaps: readonly IBeatmapDto[],
   requested: string,
   baseline: string,
   source: ComparisonSource,
) {
   const selected = beatmaps.find(({ info }) => selectionKey(info) === requested);
   if (selected) return selected;
   // Compare a different difficulty on this map, or the matching one on a second map.
   const preferred =
      source === 'current'
         ? beatmaps.find(({ info }) => selectionKey(info) !== baseline)
         : beatmaps.find(({ info }) => selectionKey(info) === baseline);
   return preferred ?? beatmaps[0];
}

function comparisonEntry(session: ILoadSessionReady | null, beatmap: IBeatmapDto | undefined) {
   if (!session || !beatmap) return;
   const { characteristic, difficulty } = beatmap.info;
   const selection = { characteristic, difficulty };
   return {
      loadId: session.id,
      selection,
      label: `${session.map.metadata.info.song.title} · ${difficultyLabel(selection)}`,
   };
}

function createComparisonInputs(app: ComparisonApp) {
   const [source, setSource] = createSignal<ComparisonSource>('upload');
   const [baselineKey, setBaselineKey] = createSignal('');
   const [targetKey, setTargetKey] = createSignal('');
   const { uploadWorker, uploadSession, upload, clearUpload, loadUpload } = createComparisonUpload(
      app,
      source,
   );
   const baselineSession = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready' ? session : null;
   });
   const targetSession = createMemo(() => {
      if (source() === 'current') return baselineSession();
      const session = uploadSession();
      return session.kind === 'ready' ? session : null;
   });
   const workerUnavailable = () =>
      !!(baselineSession()?.workerError || targetSession()?.workerError);
   const baselineBeatmaps = () => baselineSession()?.map.metadata.beatmaps ?? [];
   const targetBeatmaps = () => targetSession()?.map.metadata.beatmaps ?? [];
   const baseline = createMemo(() =>
      baselineBeatmaps().find((beatmap) => selectionKey(beatmap.info) === baselineKey()),
   );
   const target = createMemo(() =>
      selectTarget(targetBeatmaps(), targetKey(), baselineKey(), source()),
   );
   const selectedTargetKey = () => {
      const beatmap = target();
      return beatmap ? selectionKey(beatmap.info) : '';
   };
   createEffect(
      on(baselineSession, (session, previous) => {
         if (session?.id === previous?.id) return;
         const selected = session
            ? (selectedBeatmap(session.map, app.selection) ?? session.map.metadata.beatmaps[0])
            : undefined;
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

   const beforeOptions = createMemo(() => comparisonOptions(baselineBeatmaps()));
   const afterOptions = createMemo(() => comparisonOptions(targetBeatmaps()));
   const before = (): IComparisonSide => ({
      title: baselineSession()?.map.metadata.info.song.title,
      selected: baselineKey(),
      options: beforeOptions(),
   });
   const after = (): IComparisonSide => ({
      title: targetSession()?.map.metadata.info.song.title,
      selected: selectedTargetKey(),
      options: afterOptions(),
   });

   return {
      source,
      setSource,
      before,
      after,
      setBaselineKey,
      setTargetKey,
      upload,
      loadUpload,
      clearUpload,
      workerUnavailable,
      hasBaseline: () => baselineSession() !== null,
      inputKey,
      uploadWorker,
      baselineEntry: () => comparisonEntry(baselineSession(), baseline()),
      targetEntry: () => comparisonEntry(targetSession(), target()),
   };
}

export function createComparison(app: ComparisonApp) {
   const { inputKey, uploadWorker, baselineEntry, targetEntry, ...inputs } =
      createComparisonInputs(app);
   const [comparison, setComparison] = createSignal<ComparisonState>({ kind: 'idle' });
   let controller: AbortController | null = null;

   async function compare() {
      const before = baselineEntry();
      const after = targetEntry();
      if (!before || !after || controller || inputs.workerUnavailable()) return;
      const operation = new AbortController();
      controller = operation;
      const { signal } = operation;
      const key = inputKey();
      const isCurrent = () => !signal.aborted && inputKey() === key;
      setComparison({ kind: 'running' });
      try {
         const target =
            inputs.source() === 'current'
               ? { kind: 'selection' as const, selection: after.selection }
               : {
                    kind: 'snapshot' as const,
                    snapshot: await uploadWorker.gameplaySnapshot(
                       { loadId: after.loadId, selection: after.selection },
                       signal,
                    ),
                 };
         if (signal.aborted) return;
         const result = await app.compareGameplay(
            { loadId: before.loadId, baseline: before.selection, target },
            signal,
         );
         if (!isCurrent()) return;
         setComparison({
            kind: 'ready',
            result,
            beforeLabel: before.label,
            afterLabel: after.label,
         });
      } catch (error) {
         if (!isCurrent()) return;
         setComparison(
            inputs.workerUnavailable()
               ? { kind: 'idle' }
               : { kind: 'error', message: getErrorMessage(error) },
         );
      } finally {
         if (controller === operation) controller = null;
      }
   }

   createEffect(
      on(inputKey, () => {
         controller?.abort();
         controller = null;
         setComparison({ kind: 'idle' });
         void compare();
      }),
   );
   onCleanup(() => controller?.abort());

   return { ...inputs, comparison, compare };
}
