import { BEATMAP_SCHEMA_ERROR, BeatmapSchemaError } from '../beatmap/loading/schemaError.ts';
import { prepareMapArchive, type IPreparedMap } from '../beatmap/loading/prepare.ts';
import {
   PACKED_LOCATION_TRANSPORT,
   type AnalysisWorkerRequest,
   type AnalysisWorkerResponse,
   type IAnalysisWorkerRequest,
   type IAnalysisWorkerComplete,
} from './analysisProtocol.ts';
import { createTimedLocationPacker } from './packedLocations.ts';
import { analyzePreparedMap, loadAnalysisModules } from './analysisRuntime.ts';
import type {
   IMapWorkerLoadRequest,
   IMapWorkerPreloadRequest,
   IMapWorkerRequest,
   MapWorkerResponse,
   IPreparedMapDto,
   ISerializedWorkerError,
} from './protocol.ts';
import type { IGameplaySelection } from '../types/gameplayDiff.ts';
import type { IAnalysisProgress } from '../types/checks/contracts.ts';
import type { ITimeProcessorDto } from '../beatmap/timeProcessor.ts';
import { createInformationData } from './information.ts';
import { buildStatsDto } from './stats.ts';
import { buildNoteDistributions } from './noteDistributions.ts';
import { compareGameplaySnapshots, createGameplaySnapshot } from './gameplayDiff.ts';

const workerScope = globalThis as typeof globalThis & {
   postMessage(
      message: MapWorkerResponse | AnalysisWorkerResponse,
      transfer?: Transferable[],
   ): void;
};

const LOADING_PROGRESS_INTERVAL_MS = 32;
const analysisControllers = new Map<string, AbortController>();
let currentLoadGeneration = 0;
let preparedLoad: { readonly loadId: string; readonly map: IPreparedMap } | null = null;
function beginWorkerLoad(): number {
   const generation = ++currentLoadGeneration;
   preparedLoad = null;
   for (const controller of analysisControllers.values()) controller.abort();
   return generation;
}

function isCurrentLoad(generation: number): boolean {
   return currentLoadGeneration === generation;
}

function sendError(requestId: string, error: unknown): void {
   const serialized: ISerializedWorkerError =
      error instanceof Error
         ? {
              name: error.name,
              message: error.message,
              ...(error instanceof BeatmapSchemaError ? { code: BEATMAP_SCHEMA_ERROR } : {}),
              stack: error.stack,
           }
         : { name: 'Error', message: String(error) };
   workerScope.postMessage({ type: 'error', requestId, error: serialized });
}

async function handleRequest({
   requestId,
   loadId,
   archive,
   options,
}: IMapWorkerLoadRequest): Promise<void> {
   const generation = beginWorkerLoad();
   try {
      const data = await prepareMapArchive(archive, options, {
         onProgress(progress) {
            if (!isCurrentLoad(generation)) return;
            workerScope.postMessage({ type: 'progress', requestId, ...progress });
         },
         onAudio(audio) {
            if (!isCurrentLoad(generation)) return;
            workerScope.postMessage({ type: 'audio', requestId, audio }, [audio]);
         },
      });
      if (!isCurrentLoad(generation)) return;
      preparedLoad = { loadId, map: data };
      const dto = preparedMapDto(data);
      const response = {
         type: 'prepared',
         requestId,
         data: dto,
      } as const satisfies MapWorkerResponse;
      const transfer: Transferable[] = [];
      if (dto.cover) transfer.push(dto.cover.data);
      for (const contributor of dto.contributors) {
         if (contributor._image) transfer.push(contributor._image.data);
      }
      workerScope.postMessage(response, transfer);
   } catch (error) {
      if (!isCurrentLoad(generation)) return;
      sendError(requestId, error);
   }
}

type MapQuery = Extract<
   IMapWorkerRequest,
   {
      type: 'information' | 'gameplaySnapshot' | 'compareGameplay';
   }
>;

function requirePreparedMap(
   operation: 'information' | 'analysis' | 'gameplay snapshot' | 'gameplay comparison',
   loadId?: () => string,
): IPreparedMap {
   const prepared = preparedLoad;
   if (!prepared) throw new Error(`No prepared map is available for ${operation}.`);
   if (loadId && loadId() !== prepared.loadId) {
      const subject =
         operation === 'analysis'
            ? 'Analysis run'
            : operation[0].toUpperCase() + operation.slice(1);
      throw new Error(`${subject} load ID does not match the prepared map.`);
   }
   return prepared.map;
}

function readGameplaySnapshot(
   loadId: string,
   selection: IGameplaySelection,
   operation: 'snapshot' | 'comparison',
) {
   const prepared = requirePreparedMap(`gameplay ${operation}`, () => loadId);
   const beatmap = prepared.beatmaps.find(
      (candidate) =>
         candidate.info.characteristic === selection.characteristic &&
         candidate.info.difficulty === selection.difficulty,
   );
   if (!beatmap)
      throw new Error(
         `Gameplay ${operation} selection was not found: ${selection.characteristic} / ${selection.difficulty}.`,
      );
   return createGameplaySnapshot(loadId, selection, beatmap);
}

function mapQueryResponse(request: MapQuery): MapWorkerResponse {
   switch (request.type) {
      case 'information': {
         const map = requirePreparedMap('information', () => request.loadId);
         return {
            type: 'information',
            requestId: request.requestId,
            data: createInformationData(map, request),
         };
      }
      case 'gameplaySnapshot':
         return {
            type: 'gameplaySnapshot',
            requestId: request.requestId,
            snapshot: readGameplaySnapshot(request.loadId, request.selection, 'snapshot'),
         };
      case 'compareGameplay': {
         const before = readGameplaySnapshot(request.loadId, request.baseline, 'comparison');
         const after =
            request.target.kind === 'snapshot'
               ? request.target.snapshot
               : readGameplaySnapshot(request.loadId, request.target.selection, 'comparison');
         return {
            type: 'gameplayDiff',
            requestId: request.requestId,
            diff: compareGameplaySnapshots(before, after),
         };
      }
   }
}

function handleMapQuery(request: MapQuery): void {
   try {
      workerScope.postMessage(mapQueryResponse(request));
   } catch (error) {
      sendError(request.requestId, error);
   }
}

function preparedMapDto(prepared: IPreparedMap): IPreparedMapDto {
   return {
      // Selectors use loaded difficulties; checks retain the original Info in the worker.
      info: { ...prepared.info, difficulties: prepared.beatmaps.map((beatmap) => beatmap.info) },
      nested: prepared.nested,
      contributors: prepared.contributors,
      ...(prepared.cover === undefined ? {} : { cover: prepared.cover }),
      audioInfo: prepared.audioInfo,
      duration: prepared.duration,
      ...(prepared.warnings ? { warnings: prepared.warnings } : {}),
      beatmaps: prepared.beatmaps.map((beatmap) => {
         const time = beatmap.timeProcessor as unknown as ITimeProcessorDto;
         return {
            info: beatmap.info,
            ...buildStatsDto(beatmap, prepared.duration),
            timeProcessor: {
               bpm: time.bpm,
               _bpmChange: time._bpmChange,
               _timeScale: time._timeScale,
               _offset: time._offset,
            },
            noteDistributions: buildNoteDistributions(beatmap.noteContainer),
            stats: {
               basicEvents: beatmap.stats.basicEvents,
               lightColorEventBoxGroups: beatmap.stats.lightColorEventBoxGroups,
               lightRotationEventBoxGroups: beatmap.stats.lightRotationEventBoxGroups,
               lightTranslationEventBoxGroups: beatmap.stats.lightTranslationEventBoxGroups,
               fxEventBoxGroups: beatmap.stats.fxEventBoxGroups,
            },
         };
      }),
   };
}

async function handleAnalysis(request: IAnalysisWorkerRequest): Promise<void> {
   const controller = new AbortController();
   analysisControllers.set(request.requestId, controller);
   try {
      let nextUpdate = -Infinity;
      const onProgress = (progress: IAnalysisProgress): void => {
         if (controller.signal.aborted) return;
         if (request.progressMode === 'sampled' && progress.completed !== progress.total) {
            const now = performance.now();
            if (now < nextUpdate) return;
            nextUpdate = now + LOADING_PROGRESS_INTERVAL_MS;
         }
         workerScope.postMessage({ type: 'progress', requestId: request.requestId, progress });
      };
      const packer =
         request.locationTransport === PACKED_LOCATION_TRANSPORT
            ? createTimedLocationPacker()
            : undefined;
      const snapshot = await analyzePreparedMap(
         () => requirePreparedMap('analysis', () => request.run.loadId),
         request,
         controller.signal,
         request.progressMode === 'none' ? undefined : onProgress,
         packer?.add,
      );
      if (controller.signal.aborted) return;
      const completion: IAnalysisWorkerComplete = {
         type: 'complete',
         requestId: request.requestId,
         snapshot,
      };
      const packedLocations = packer?.lists;
      if (packedLocations?.length) {
         workerScope.postMessage(
            { ...completion, packedLocations },
            packedLocations.map(({ rows }) => rows.buffer),
         );
      } else workerScope.postMessage(completion);
   } catch (error) {
      if (!controller.signal.aborted) sendError(request.requestId, error);
   } finally {
      analysisControllers.delete(request.requestId);
   }
}

async function handlePreload(request: IMapWorkerPreloadRequest): Promise<void> {
   try {
      await loadAnalysisModules();
      workerScope.postMessage({ type: 'preloaded', requestId: request.requestId });
   } catch (error) {
      sendError(request.requestId, error);
   }
}

workerScope.addEventListener(
   'message',
   (event: MessageEvent<IMapWorkerRequest | AnalysisWorkerRequest>) => {
      const request = event.data;
      if (request.type === 'load') void handleRequest(request);
      else if (
         request.type === 'information' ||
         request.type === 'gameplaySnapshot' ||
         request.type === 'compareGameplay'
      )
         handleMapQuery(request);
      else if (request.type === 'analyze') void handleAnalysis(request);
      else if (request.type === 'preload') void handlePreload(request);
      else analysisControllers.get(request.requestId)?.abort();
   },
);
