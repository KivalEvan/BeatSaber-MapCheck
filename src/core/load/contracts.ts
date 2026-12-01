import type { BEATMAP_SCHEMA_ERROR } from '../../beatmap/loading/schemaError.ts';
import type { IContributorImageUrl } from '../../beatmap/contributor.ts';
import type { IBeatmapDto, IPreparedMapDto } from '../../worker/protocol.ts';
import type { IMediaSnapshot } from './mediaResources.ts';

export interface IMapSourceArrayBuffer {
   readonly kind: 'arrayBuffer';
   readonly archive: ArrayBuffer;
   readonly name?: string;
}

export interface IMapSourceFile {
   readonly kind: 'file';
   readonly file: File;
}

export interface IMapSourceUrl {
   readonly kind: 'url';
   readonly url: string;
}

export interface IMapSourceId {
   readonly kind: 'id';
   readonly id: string;
}

export interface IMapSourceHash {
   readonly kind: 'hash';
   readonly hash: string;
}

export type MapSource =
   IMapSourceArrayBuffer | IMapSourceFile | IMapSourceUrl | IMapSourceId | IMapSourceHash;

export type LoadStage =
   'resolving' | 'downloading' | 'extracting' | 'parsing' | 'preparing' | 'analysing';

export interface IAppError {
   readonly code?: typeof BEATMAP_SCHEMA_ERROR;
   readonly name: string;
   readonly message: string;
   readonly stack?: string;
}

export interface ILoadSessionIdle {
   readonly kind: 'idle';
}

export interface ILoadSessionLoading {
   readonly kind: 'loading';
   readonly id: string;
   readonly source: MapSource;
   readonly stage: LoadStage;
   readonly progress: number;
   readonly message: string;
   readonly metadata?: ILoadedMapMetadata;
}

export interface ILoadSessionReady {
   readonly kind: 'ready';
   readonly id: string;
   readonly map: ILoadedMap;
   readonly message: string;
}

export interface ILoadSessionError {
   readonly kind: 'error';
   readonly id: string;
   readonly sourceKind: MapSource['kind'];
   readonly error: IAppError;
}

export type LoadSession =
   ILoadSessionIdle | ILoadSessionLoading | ILoadSessionReady | ILoadSessionError;

export interface IStagedMedia extends IMediaSnapshot {
   readonly loadId: string;
}

export interface ILoadedMapMetadata {
   readonly source: { readonly mapLink?: string; readonly mapId?: string };
   readonly info: IPreparedMapDto['info'];
   readonly beatmaps: readonly IBeatmapDto[];
   readonly contributors: readonly IContributorImageUrl[];
   readonly nested: boolean;
   readonly audioInfo: IPreparedMapDto['audioInfo'];
   readonly duration: number | null;
   readonly loadSettings: ILoadSettingsSnapshot;
   readonly bpm: { readonly base: number; readonly minimum: number; readonly maximum: number };
}

export interface ILoadedMap {
   readonly metadata: ILoadedMapMetadata;
   readonly media: IMediaSnapshot;
}

export interface ILoadSettingsSnapshot {
   readonly load: {
      readonly audio: boolean;
      readonly cover: boolean;
      readonly contributor: boolean;
   };
   readonly parse: {
      readonly sorting: boolean;
      readonly dataCheck: boolean;
      readonly dataError: boolean;
      /** Opts into ZIP CRC verification and JSON value/nesting scans for this load. */
      readonly archiveSafetyChecks?: boolean;
   };
   readonly facts: {
      readonly aprilFooled: number;
   };
}
