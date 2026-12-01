import type { IBeatmapAudio, IBeatmapContainer } from '../beatmap/container.ts';
import type { IContributorImage } from '../beatmap/contributor.ts';
import type { IImageData } from '../beatmap/image.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';
import type { wrapper } from 'bsmap';
import type { ITimeProcessorDto } from '../beatmap/timeProcessor.ts';
import type {
   IGameplayDiff,
   IGameplayDiffRequest,
   IGameplaySnapshot,
   IGameplaySnapshotRequest,
} from '../types/gameplayDiff.ts';

export interface IStatsExtensionsDto {
   readonly chroma: boolean;
   readonly noodle: boolean;
   readonly mapping: boolean;
   readonly obstacleChroma: boolean;
   readonly obstacleNoodle: boolean;
   readonly obstacleMapping: boolean;
}

export interface IBeatmapDisplayStatsDto {
   readonly basicEvents: IBeatmapContainer['stats']['basicEvents'];
   readonly lightColorEventBoxGroups: IBeatmapContainer['stats']['lightColorEventBoxGroups'];
   readonly lightRotationEventBoxGroups: IBeatmapContainer['stats']['lightRotationEventBoxGroups'];
   readonly lightTranslationEventBoxGroups: IBeatmapContainer['stats']['lightTranslationEventBoxGroups'];
   readonly fxEventBoxGroups: IBeatmapContainer['stats']['fxEventBoxGroups'];
}

/**
 * Display-only note fields; the complete prepared object graph stays in the worker.
 * Positions use chart-grid coordinates; color and direction retain their source values.
 * Angle is the prepared cut angle in degrees. Color, direction and angle are undefined for bombs.
 * Nonfinite numbers are retained for malformed objects.
 */
export interface INoteStatsDto {
   readonly type: IBeatmapContainer['noteContainer'][number]['type'];
   readonly data: {
      readonly posX: number;
      readonly posY: number;
      readonly color?: number;
      readonly direction?: number;
      readonly angle?: number;
   };
}

export interface IBeatmapDto {
   readonly info: IBeatmapContainer['info'];
   readonly timeProcessor: ITimeProcessorDto;
   readonly noteContainer: readonly INoteStatsDto[];
   readonly stats: IBeatmapDisplayStatsDto;
   readonly statsValues: Readonly<Record<string, string>>;
   readonly statsNoteCount: number;
   readonly eventNames: Readonly<Record<string, string | undefined>>;
   readonly eventGroupNames: Readonly<Record<string, string | undefined>>;
   readonly statsExtensions: IStatsExtensionsDto;
}

export interface IMapParseOptions {
   sorting: boolean;
   dataCheck: boolean;
   dataError: boolean;
   /** Enables ZIP CRC verification and JSON value/nesting scans. Defaults to false. */
   archiveSafetyChecks?: boolean;
}

export interface IWorkerLoadOptions {
   audio: boolean;
   cover: boolean;
   contributor: boolean;
}

export interface IMapWorkerLoadRequest {
   type: 'load';
   requestId: string;
   loadId: string;
   archive: ArrayBuffer;
   options: {
      load: IWorkerLoadOptions;
      parse: IMapParseOptions;
   };
}

export interface IMapWorkerInformationRequest extends IInformationRequest {
   readonly type: 'information';
   readonly requestId: string;
}

export interface IMapWorkerPreloadRequest {
   readonly type: 'preload';
   readonly requestId: string;
   readonly warmAnalysis?: boolean;
}

export interface IMapWorkerGameplaySnapshotRequest extends IGameplaySnapshotRequest {
   readonly type: 'gameplaySnapshot';
   readonly requestId: string;
}

export interface IMapWorkerGameplayDiffRequest extends IGameplayDiffRequest {
   readonly type: 'compareGameplay';
   readonly requestId: string;
}

export type IMapWorkerRequest =
   | IMapWorkerLoadRequest
   | IMapWorkerInformationRequest
   | IMapWorkerPreloadRequest
   | IMapWorkerGameplaySnapshotRequest
   | IMapWorkerGameplayDiffRequest;

export interface IPreparedMap {
   info: wrapper.IWrapInfo;
   serializedInfoVersion?: string;
   beatmaps: IBeatmapContainer[];
   nested: boolean;
   contributors: IContributorImage[];
   cover?: IImageData;
   audioInfo: IBeatmapAudio | null;
}

export interface IPreparedMapDto {
   readonly info: IPreparedMap['info'];
   readonly beatmaps: readonly IBeatmapDto[];
   readonly nested: boolean;
   readonly contributors: readonly IContributorImage[];
   readonly cover?: IImageData;
   readonly audioInfo: IBeatmapAudio | null;
}

export interface IMapWorkerProgress {
   type: 'progress';
   requestId: string;
   completed: number;
   total: number;
   percentage: number;
   status: string;
}

export interface IMapWorkerPrepared {
   type: 'prepared';
   requestId: string;
   data: IPreparedMapDto;
}

export interface IMapWorkerAudio {
   type: 'audio';
   requestId: string;
   audio: ArrayBuffer;
}

export interface IMapWorkerInformation {
   type: 'information';
   requestId: string;
   data: IInformationData;
}

export interface IMapWorkerPreloaded {
   readonly type: 'preloaded';
   readonly requestId: string;
}

export interface IMapWorkerGameplaySnapshot {
   readonly type: 'gameplaySnapshot';
   readonly requestId: string;
   readonly snapshot: IGameplaySnapshot;
}

export interface IMapWorkerGameplayDiff {
   readonly type: 'gameplayDiff';
   readonly requestId: string;
   readonly diff: IGameplayDiff;
}

export interface ISerializedWorkerError {
   name: string;
   message: string;
   stack?: string;
}

export interface IMapWorkerError {
   type: 'error';
   requestId: string;
   error: ISerializedWorkerError;
}

export type MapWorkerResponse =
   | IMapWorkerProgress
   | IMapWorkerPrepared
   | IMapWorkerAudio
   | IMapWorkerInformation
   | IMapWorkerPreloaded
   | IMapWorkerGameplaySnapshot
   | IMapWorkerGameplayDiff
   | IMapWorkerError;
