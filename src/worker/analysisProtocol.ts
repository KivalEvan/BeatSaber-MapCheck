import type {
   IAnalysisProgress,
   IAnalysisSnapshot,
   ICheckDeterministicFacts,
   ICheckLoadFacts,
   ICheckParameterSnapshot,
   ICheckRunMetadata,
} from '../types/checks/contracts.ts';
import type { ISerializedWorkerError } from './protocol.ts';

export interface IAnalysisWorkerRequest {
   readonly type: 'analyze';
   readonly requestId: string;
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
}

export interface IAnalysisWorkerCancel {
   readonly type: 'cancelAnalysis';
   readonly requestId: string;
}

export type AnalysisWorkerRequest = IAnalysisWorkerRequest | IAnalysisWorkerCancel;

export interface IAnalysisWorkerProgress {
   readonly type: 'progress';
   readonly requestId: string;
   readonly progress: IAnalysisProgress;
}

export interface IAnalysisWorkerComplete {
   readonly type: 'complete';
   readonly requestId: string;
   readonly snapshot: IAnalysisSnapshot;
}

export interface IAnalysisWorkerError {
   readonly type: 'error';
   readonly requestId: string;
   readonly error: ISerializedWorkerError;
}

export type AnalysisWorkerResponse =
   IAnalysisWorkerProgress | IAnalysisWorkerComplete | IAnalysisWorkerError;
