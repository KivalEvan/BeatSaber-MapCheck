import type { Accessor } from 'solid-js';
import type { IAnalysisSnapshot, IDifficultyAnalysisSnapshot } from '../types/checks/contracts.ts';
import type { IAppError, LoadSession, MapSource, IStagedMedia } from '../core/load/contracts.ts';

export type MainTab = 'info' | 'checks' | 'stats' | 'compare' | 'settings';
export type CheckCategory = 'all' | 'note' | 'obstacle' | 'event' | 'other' | 'general';

export interface ISelectionState {
   readonly characteristic: string | null;
   readonly difficulty: string | null;
}

export interface IAnalysisAvailability {
   readonly general: boolean;
   readonly difficulties: ReadonlySet<string>;
}

export interface IAnalysisRunIdle {
   readonly kind: 'idle';
   readonly loadId: string | null;
}

export interface IAnalysisRunRunning {
   readonly kind: 'running';
   readonly loadId: string;
   readonly runId: string;
   readonly scope: 'initial' | 'selected' | 'all' | 'general';
   readonly previous: IAnalysisRunReady | null;
}

export interface IAnalysisRunReady {
   readonly kind: 'ready';
   readonly loadId: string;
   readonly runId: string;
   readonly results: IAnalysisSnapshot;
   readonly availability: IAnalysisAvailability;
}

export interface IAnalysisRunError {
   readonly kind: 'error';
   readonly loadId: string;
   readonly runId: string;
   readonly error: IAppError;
}

export type AnalysisRun =
   IAnalysisRunIdle | IAnalysisRunRunning | IAnalysisRunReady | IAnalysisRunError;

export interface IAppLoadActions {
   load(source: MapSource): Promise<void>;
   reset(): void;
   runAnalysis(scope: 'selected' | 'all' | 'general'): Promise<void>;
   refreshSelectedResults(
      signal: AbortSignal,
   ): Promise<IDifficultyAnalysisSnapshot & { readonly failedChecks: number }>;
}

export interface IAppLoadState extends IAppLoadActions {
   readonly session: Accessor<LoadSession>;
   readonly stagedMedia: Accessor<IStagedMedia | null>;
   readonly analysis: Accessor<AnalysisRun>;
}

export function currentMedia(app: IAppLoadState) {
   const session = app.session();
   if (session.kind === 'ready') return session.map.media;
   if (session.kind !== 'loading') return null;
   const staged = app.stagedMedia();
   return staged?.loadId === session.id ? staged : null;
}
