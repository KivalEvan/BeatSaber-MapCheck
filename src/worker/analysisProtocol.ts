import type {
   IAnalysisProgress,
   IAnalysisSnapshot,
   ICheckDeterministicFacts,
   ICheckLoadFacts,
   ICheckParameterSnapshot,
   ICheckRunMetadata,
} from '../types/checks/contracts.ts';
import type { IMapWorkerError, IWorkerMessage } from './protocol.ts';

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
