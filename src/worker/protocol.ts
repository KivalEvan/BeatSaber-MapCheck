import type { BEATMAP_SCHEMA_ERROR } from '../beatmap/loading/schemaError.ts';
import type { IBeatmapAudio, IBeatmapContainer } from '../beatmap/container.ts';
import type { EventBoxCollection } from '../beatmap/eventBoxGroups.ts';
import type { IContributorImage } from '../beatmap/contributor.ts';
import type { IImageData } from '../beatmap/image.ts';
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

export interface IBeatmapDto {
   readonly info: IBeatmapContainer['info'];
   readonly timeProcessor: ITimeProcessorDto;
   readonly noteDistributions: readonly INoteDistribution[];
   readonly stats: IBeatmapDisplayStatsDto;
   readonly statsValues: Readonly<Record<string, string>>;
   readonly counts: IBeatmapCounts;
   readonly eventNames: Readonly<Record<string, string | undefined>>;
   readonly eventGroupNames: Readonly<Record<string, string | undefined>>;
   readonly statsExtensions: IStatsExtensionsDto;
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
