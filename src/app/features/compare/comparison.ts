import { createEffect, createMemo, createSignal, onSettled, untrack } from 'solid-js';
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
   onSettled(() => {
      const unsubscribe = uploadCoordinator.subscribe(({ session }) => setUploadSession(session));
      return () => {
         unsubscribe();
         uploadCoordinator.dispose();
      };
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
   const baselineSession = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready' ? session : null;
   });
   const baselineId = createMemo(() => baselineSession()?.id);
   const hasBaseline = createMemo(() => baselineId() !== undefined);
   const [source, setSource] = createSignal((): ComparisonSource => {
      hasBaseline();
      return 'upload';
   });
   const [baselineKey, setBaselineKey] = createSignal(() => {
      if (baselineId() === undefined) return '';
      // Seed the comparison selection only when the map changes.
      return untrack(() => {
         const { map } = baselineSession()!;
         const selected = selectedBeatmap(map, app.selection) ?? map.metadata.beatmaps[0];
         return selected ? selectionKey(selected.info) : '';
      });
   });
   const [targetKey, setTargetKey] = createSignal(() => {
      baselineId();
      return '';
   });
   const { uploadWorker, uploadSession, upload, clearUpload, loadUpload } = createComparisonUpload(
      app,
      source,
   );
   createEffect(hasBaseline, (ready, wasReady) => {
      if (!ready && wasReady) clearUpload();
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
   const request = createMemo(
      () => {
         const before = comparisonEntry(baselineSession(), baseline());
         const after = comparisonEntry(targetSession(), target());
         if (!before || !after) return null;
         const targetSource = source();
         const key = JSON.stringify([
            before.loadId,
            baselineKey(),
            targetSource,
            after.loadId,
            selectedTargetKey(),
         ]);
         return { key, before, after, source: targetSource };
      },
      { equals: (previous, next) => previous?.key === next?.key },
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
      hasBaseline,
      request,
      uploadWorker,
   };
}

export function createComparison(app: ComparisonApp) {
   const { request, uploadWorker, ...inputs } = createComparisonInputs(app);
   const [comparison, setComparison] = createSignal<ComparisonState>({ kind: 'idle' });
   let controller: AbortController | null = null;

   async function run(current: NonNullable<ReturnType<typeof request>>) {
      if (controller) return;
      const { before, after, source } = current;
      const operation = new AbortController();
      controller = operation;
      const { signal } = operation;
      const isCurrent = () => !signal.aborted && request() === current;
      setComparison({ kind: 'running' });
      try {
         const target =
            source === 'current'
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
      () => {
         const current = request();
         // Losing a worker leaves the completed comparison available.
         return current && !untrack(inputs.workerUnavailable) ? current : null;
      },
      (current) => {
         setComparison({ kind: 'idle' });
         if (current) void run(current);
         return () => {
            controller?.abort();
            controller = null;
         };
      },
   );

   return {
      ...inputs,
      comparison,
      async compare() {
         const current = request();
         if (current && !inputs.workerUnavailable()) await run(current);
      },
   };
}
