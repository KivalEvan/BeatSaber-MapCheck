import { BEATMAP_SCHEMA_ERROR, BeatmapSchemaError } from '../../beatmap/loading/schemaError.ts';
import type {
   IAppError,
   ILoadedMap,
   ILoadedMapMetadata,
   LoadSession,
   ILoadSettingsSnapshot,
   MapSource,
   IStagedMedia,
} from './contracts.ts';
import type { IPreparedMapDto } from '../../worker/protocol.ts';
import { MediaResource } from './mediaResources.ts';
import { resolveMapSource, type MapSourceResolver } from './sourceResolver.ts';
import { MapWorkerClient } from '../../worker/client.ts';

export interface ILoadCoordinatorEvent {
   readonly session: LoadSession;
   readonly stagedMedia: IStagedMedia | null;
}

export type LoadCoordinatorListener = (event: ILoadCoordinatorEvent) => void;

export interface IInitialAnalysisContext {
   readonly loadId: string;
   readonly signal: AbortSignal;
   reportProgress(progress: number, message: string): void;
}

export interface ILoadCoordinatorDependencies {
   readonly getSettings: () => ILoadSettingsSnapshot;
   readonly resolveSource?: MapSourceResolver;
   readonly workerClient?: MapWorkerClient;
   readonly prepareAnalysis?: (map: ILoadedMap, context: IInitialAnalysisContext) => Promise<void>;
}

interface IActiveLoad {
   readonly controller: AbortController;
   readonly media: MediaResource;
   highWater: number;
}

const PROGRESS_RANGES = {
   downloading: [5, 25],
   extracting: [25, 30],
   parsing: [30, 80],
   preparing: [80, 85],
   analysing: [85, 100],
} as const;

const nearEqual = (left: number, right: number, tolerance: number) =>
   Math.abs(left - right) <= tolerance;
const round = (value: number, decimals: number) => {
   const factor = 10 ** decimals;
   return Math.round(value * factor) / factor;
};

function progressInRange(range: readonly [number, number], progress: number): number {
   const fraction = Math.max(0, Math.min(1, progress));
   return range[0] + (range[1] - range[0]) * fraction;
}

function isAbortError(error: unknown): boolean {
   return (
      typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
   );
}

function toAppError(error: unknown): IAppError {
   if (error instanceof Error) {
      return {
         name: error.name,
         message: error.message,
         ...(error instanceof BeatmapSchemaError ? { code: BEATMAP_SCHEMA_ERROR } : {}),
         ...(error.stack === undefined ? {} : { stack: error.stack }),
      };
   }
   return { name: 'Error', message: String(error) };
}

function copySettings(settings: ILoadSettingsSnapshot): ILoadSettingsSnapshot {
   return {
      load: { ...settings.load },
      parse: { ...settings.parse },
      facts: { ...settings.facts },
   };
}

function createMetadata(
   prepared: IPreparedMapDto,
   duration: number | null,
   loadSettings: ILoadSettingsSnapshot,
   source: { readonly mapLink?: string; readonly mapId?: string },
   contributors: ILoadedMapMetadata['contributors'],
): ILoadedMapMetadata {
   let minimum = prepared.info.audio.bpm;
   let maximum = prepared.info.audio.bpm;
   for (const beatmap of prepared.beatmaps) {
      for (const change of beatmap.timeProcessor._bpmChange) {
         minimum = Math.min(minimum, change.BPM);
         maximum = Math.max(maximum, change.BPM);
      }
      for (const timescale of beatmap.timeProcessor._timeScale) {
         const bpm = beatmap.timeProcessor.bpm / timescale.scale!;
         minimum = Math.min(minimum, bpm);
         maximum = Math.max(maximum, bpm);
      }
   }
   for (const change of prepared.audioInfo?.bpm ?? []) {
      minimum = Math.min(minimum, change.bpm);
      maximum = Math.max(maximum, change.bpm);
   }
   if (nearEqual(minimum, maximum, 0.001)) minimum = maximum = prepared.info.audio.bpm;
   return {
      source,
      info: prepared.info,
      beatmaps: prepared.beatmaps,
      contributors,
      nested: prepared.nested,
      audioInfo: prepared.audioInfo,
      duration,
      loadSettings,
      bpm: { base: prepared.info.audio.bpm, minimum, maximum },
   };
}

export class LoadCoordinator {
   private active: IActiveLoad | null = null;
   private sequence = 0;
   private session: LoadSession = { kind: 'idle' };
   private stagedMedia: IStagedMedia | null = null;
   private readonly listeners = new Set<LoadCoordinatorListener>();
   private readonly resolveSource: MapSourceResolver;
   private readonly workerClient: MapWorkerClient;

   constructor(private readonly dependencies: ILoadCoordinatorDependencies) {
      this.resolveSource = dependencies.resolveSource ?? resolveMapSource;
      this.workerClient = dependencies.workerClient ?? new MapWorkerClient();
   }

   snapshot(): ILoadCoordinatorEvent {
      return { session: this.session, stagedMedia: this.stagedMedia };
   }

   subscribe(listener: LoadCoordinatorListener): () => void {
      this.listeners.add(listener);
      listener(this.snapshot());
      return () => this.listeners.delete(listener);
   }

   async load(source: MapSource): Promise<ILoadedMap | null> {
      const startedAt = performance.now();
      this.stopActive();
      const id = `${Date.now()}-${++this.sequence}`;
      const controller = new AbortController();
      const active: IActiveLoad = {
         controller,
         highWater: 0,
         media: new MediaResource((snapshot) => {
            if (!this.isCurrent(active) || this.session.kind !== 'loading') return;
            this.stagedMedia = { loadId: id, ...snapshot };
            this.publish();
         }),
      };
      this.active = active;
      this.stagedMedia = null;
      this.session = {
         kind: 'loading',
         id,
         source,
         stage: 'resolving',
         progress: 0,
         message: 'Resolving map source',
      };
      this.publish();

      try {
         const settings = copySettings(this.dependencies.getSettings());
         const resolved = await this.resolveSource(source, controller.signal, (progress) => {
            if (!this.isCurrent(active)) return;
            const percentage = progress.total > 0 ? (progress.loaded / progress.total) * 100 : 0;
            this.updateLoading(
               active,
               'downloading',
               progressInRange(PROGRESS_RANGES.downloading, percentage / 100),
               'Downloading map',
            );
         });
         this.requireCurrent(active);
         this.updateLoading(active, 'extracting', PROGRESS_RANGES.extracting[0], 'Extracting zip');
         let audioDecode: Promise<number | null> | undefined;
         const prepared = await this.workerClient.load(
            resolved.archive,
            settings,
            controller.signal,
            id,
            {
               onProgress: (progress) => {
                  if (!this.isCurrent(active)) return;
                  this.updateLoading(
                     active,
                     'parsing',
                     progressInRange(PROGRESS_RANGES.parsing, progress.percentage / 80),
                     progress.status,
                  );
               },
               onAudio: (audio) => {
                  if (this.isCurrent(active))
                     audioDecode = active.media.setAudio(audio, controller.signal);
               },
            },
         );
         this.requireCurrent(active);
         const contributors = active.media.setContributors(prepared.contributors);
         const sourceMetadata = {
            ...(resolved.mapLink === undefined ? {} : { mapLink: resolved.mapLink }),
            ...(resolved.mapId === undefined ? {} : { mapId: resolved.mapId }),
         };
         const initialDuration =
            prepared.audioInfo?.duration ?? prepared.info.audio.duration ?? null;
         const baseMetadata = createMetadata(
            prepared,
            initialDuration,
            settings,
            sourceMetadata,
            contributors,
         );
         this.setLoadingMetadata(active, baseMetadata);
         await active.media.setCover(prepared.cover, controller.signal);
         this.updateLoading(active, 'preparing', PROGRESS_RANGES.preparing[1], 'Preparing map');
         const decodedDuration = audioDecode ? await audioDecode : null;
         this.requireCurrent(active);
         const duration =
            decodedDuration ?? prepared.audioInfo?.duration ?? prepared.info.audio.duration ?? null;
         const map: ILoadedMap = {
            metadata: { ...baseMetadata, duration },
            media: active.media.snapshot(),
         };
         if (this.dependencies.prepareAnalysis) {
            this.updateLoading(active, 'analysing', PROGRESS_RANGES.analysing[0], 'Analysing map');
            await this.dependencies.prepareAnalysis(map, {
               loadId: id,
               signal: controller.signal,
               reportProgress: (progress, message) => {
                  if (!this.isCurrent(active)) return;
                  this.updateLoading(
                     active,
                     'analysing',
                     progressInRange(PROGRESS_RANGES.analysing, progress),
                     message,
                  );
               },
            });
         }
         this.requireCurrent(active);
         const completionMessage = `Completed! (took ${round((performance.now() - startedAt) / 1000, 2)}s)`;
         this.updateLoading(
            active,
            this.dependencies.prepareAnalysis ? 'analysing' : 'preparing',
            this.dependencies.prepareAnalysis
               ? PROGRESS_RANGES.analysing[1]
               : PROGRESS_RANGES.preparing[1],
            completionMessage,
         );
         this.requireCurrent(active);
         this.stagedMedia = null;
         this.session = { kind: 'ready', id, map, message: completionMessage };
         this.publish();
         return map;
      } catch (error) {
         if (isAbortError(error) || !this.isCurrent(active)) return null;
         this.workerClient.terminate();
         await active.media.dispose();
         if (!this.isCurrent(active)) return null;
         this.active = null;
         this.stagedMedia = null;
         this.session = { kind: 'error', id, sourceKind: source.kind, error: toAppError(error) };
         this.publish();
         throw error;
      }
   }

   reset(): void {
      this.clearLoadState();
      void this.workerClient.warmup().catch(() => {});
      this.publish();
   }

   dispose(): void {
      this.clearLoadState();
      this.listeners.clear();
   }

   private clearLoadState(): void {
      this.stopActive();
      this.workerClient.terminate();
      this.stagedMedia = null;
      this.session = { kind: 'idle' };
   }

   private stopActive(): void {
      const active = this.active;
      if (!active) return;
      this.active = null;
      active.controller.abort();
      void active.media.dispose();
   }

   private isCurrent(active: IActiveLoad): boolean {
      return this.active === active && !active.controller.signal.aborted;
   }

   private requireCurrent(active: IActiveLoad): void {
      if (!this.isCurrent(active))
         throw new DOMException('The operation was aborted.', 'AbortError');
   }

   private updateLoading(
      active: IActiveLoad,
      stage: Extract<LoadSession, { kind: 'loading' }>['stage'],
      progress: number,
      message: string,
   ): void {
      if (!this.isCurrent(active) || this.session.kind !== 'loading') return;
      const boundedProgress = Math.max(0, Math.min(100, progress));
      active.highWater = Math.max(active.highWater, boundedProgress);
      this.session = {
         ...this.session,
         stage,
         progress: active.highWater,
         message,
      };
      this.publish();
   }

   private setLoadingMetadata(active: IActiveLoad, metadata: ILoadedMapMetadata): void {
      if (!this.isCurrent(active) || this.session.kind !== 'loading') return;
      this.session = { ...this.session, metadata };
      this.publish();
   }

   private publish(): void {
      const event = this.snapshot();
      for (const listener of this.listeners) listener(event);
   }
}
