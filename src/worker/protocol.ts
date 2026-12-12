import type {
   IAnalysisProgress,
   IAnalysisSnapshot,
   ICheckDeterministicFacts,
   ICheckLoadFacts,
   ICheckParameterSnapshot,
   ICheckRunMetadata,
} from '../types/checks/contracts.ts';
import type { BEATMAP_SCHEMA_ERROR } from '../beatmap/loading/schemaError.ts';
import type { EventBoxCollection, IBeatmapAudio, IBeatmapContainer } from '../beatmap/container.ts';
import type { IContributorImage, IImageData } from '../beatmap/media.ts';
import type {
   IMapPreparationOptions,
   IMapPreparationProgress,
   IPreparedMap,
} from '../beatmap/loading/prepare.ts';
import type { IInformationData, IInformationRequest } from '../types/information.ts';
import type { ITimeProcessorDto } from '../beatmap/timeProcessor.ts';
import type {
   IGameplayDiff,
   IGameplayDiffRequest,
   IGameplaySnapshot,
   IGameplaySnapshotRequest,
} from '../types/gameplayDiff.ts';

export interface IWorkerMessage<Type extends string> {
   type: Type;
   requestId: string;
}

export interface IStatsExtensionsDto {
   readonly chroma: boolean;
   readonly noodle: boolean;
   readonly mapping: boolean;
   readonly obstacleChroma: boolean;
   readonly obstacleNoodle: boolean;
   readonly obstacleMapping: boolean;
}

export type IBeatmapDisplayStatsDto = Pick<
   IBeatmapContainer['stats'],
   'basicEvents' | EventBoxCollection
>;

/** One count group per object type and saber color, with chain heads and links grouped together. */
export interface INoteDistribution {
   readonly type: 'note' | 'bomb' | 'arc' | 'chain';
   readonly color?: 'red' | 'blue';
   readonly total: number;
   readonly positions: readonly (readonly number[])[];
   readonly outsideGrid: number;
   readonly angles: readonly number[];
   readonly unknownAngles: number;
}

export interface IBeatmapCounts {
   readonly notes: number;
   readonly bombs: number;
   readonly chains: number;
   readonly obstacles: number;
   readonly njsEvents: number;
}

export interface IStatsDto {
   readonly statsValues: Readonly<Record<string, string>>;
   readonly counts: IBeatmapCounts;
   readonly eventNames: Readonly<Record<string, string | undefined>>;
   readonly eventGroupNames: Readonly<Record<string, string | undefined>>;
   readonly statsExtensions: IStatsExtensionsDto;
   /** True when either slider speed is nonzero at the displayed precision. */
   readonly hasSliderSpeed: boolean;
}

export interface IBeatmapDto extends IStatsDto {
   readonly info: IBeatmapContainer['info'];
   readonly timeProcessor: ITimeProcessorDto;
   readonly noteDistributions: readonly INoteDistribution[];
   readonly stats: IBeatmapDisplayStatsDto;
}

export interface IMapWorkerLoadRequest extends IWorkerMessage<'load'> {
   loadId: string;
   archive: ArrayBuffer;
   options: IMapPreparationOptions;
}

export type IMapWorkerInformationRequest = Readonly<IWorkerMessage<'information'>> &
   IInformationRequest;

export type IMapWorkerPreloadRequest = Readonly<IWorkerMessage<'preload'>>;

export type IMapWorkerGameplaySnapshotRequest = Readonly<IWorkerMessage<'gameplaySnapshot'>> &
   IGameplaySnapshotRequest;

export type IMapWorkerGameplayDiffRequest = Readonly<IWorkerMessage<'compareGameplay'>> &
   IGameplayDiffRequest;

export type IMapWorkerRequest =
   | IMapWorkerLoadRequest
   | IMapWorkerInformationRequest
   | IMapWorkerPreloadRequest
   | IMapWorkerGameplaySnapshotRequest
   | IMapWorkerGameplayDiffRequest;

export interface IPreparedMapDto {
   readonly info: IPreparedMap['info'];
   readonly beatmaps: readonly IBeatmapDto[];
   readonly nested: boolean;
   readonly contributors: readonly IContributorImage[];
   readonly cover?: IImageData;
   readonly audioInfo: IBeatmapAudio | null;
   readonly duration: number | null;
   readonly warnings?: readonly string[];
}

export type IMapWorkerProgress = IWorkerMessage<'progress'> & IMapPreparationProgress;

export interface IMapWorkerPrepared extends IWorkerMessage<'prepared'> {
   data: IPreparedMapDto;
}

export interface IMapWorkerAudio extends IWorkerMessage<'audio'> {
   audio: ArrayBuffer;
}

export interface IMapWorkerInformation extends IWorkerMessage<'information'> {
   data: IInformationData;
}

export type IMapWorkerPreloaded = Readonly<IWorkerMessage<'preloaded'>>;

export interface IMapWorkerGameplaySnapshot extends Readonly<IWorkerMessage<'gameplaySnapshot'>> {
   readonly snapshot: IGameplaySnapshot;
}

export interface IMapWorkerGameplayDiff extends Readonly<IWorkerMessage<'gameplayDiff'>> {
   readonly diff: IGameplayDiff;
}

export interface ISerializedWorkerError {
   code?: typeof BEATMAP_SCHEMA_ERROR;
   name: string;
   message: string;
   stack?: string;
}

export interface IMapWorkerError extends IWorkerMessage<'error'> {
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

// Analysis messages

export const PACKED_LOCATION_TRANSPORT = 'float64-v1';

export interface IAnalysisWorkerRequest extends Readonly<IWorkerMessage<'analyze'>> {
   readonly parameters: ICheckParameterSnapshot;
   readonly scope: IAnalysisSnapshot['scope'];
   readonly selection?: {
      readonly characteristic: string;
      readonly difficulty: string;
   };
   readonly run: ICheckRunMetadata;
   readonly audioDuration: number | null;
   readonly load: ICheckLoadFacts;
   readonly facts: ICheckDeterministicFacts;
   readonly batchSize?: number;
   /** Defaults to one progress event per check for subscribed consumers. */
   readonly progressMode?: 'sampled' | 'none';
   /** Requests transferable location lists when the worker supports this format. */
   readonly locationTransport?: typeof PACKED_LOCATION_TRANSPORT;
}

export type IAnalysisWorkerCancel = Readonly<IWorkerMessage<'cancelAnalysis'>>;

export type AnalysisWorkerRequest = IAnalysisWorkerRequest | IAnalysisWorkerCancel;

export interface IAnalysisWorkerProgress extends Readonly<IWorkerMessage<'progress'>> {
   readonly progress: IAnalysisProgress;
}

export interface IPackedLocationList {
   readonly ordinal: number;
   readonly source: string;
   readonly rows: Float64Array<ArrayBuffer>;
}

export interface IAnalysisWorkerComplete extends Readonly<IWorkerMessage<'complete'>> {
   readonly snapshot: IAnalysisSnapshot;
   readonly packedLocations?: readonly IPackedLocationList[];
}

export type IAnalysisWorkerError = Readonly<IMapWorkerError>;

export type AnalysisWorkerResponse =
   IAnalysisWorkerProgress | IAnalysisWorkerComplete | IAnalysisWorkerError;
