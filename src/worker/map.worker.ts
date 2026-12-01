import { getLastInteractiveTime, getLogger } from 'bsmap';
import {
   extractBeatmaps,
   extractBpmInfo,
   type extractInfo,
   extractInfoWithVersion,
} from '../beatmap/loading/index.ts';
import {
   isInfoFile,
   loadArchive,
   type ArchiveResourceKind,
   type IMapArchive,
} from '../beatmap/loading/archive.ts';
import type {
   AnalysisWorkerRequest,
   AnalysisWorkerResponse,
   IAnalysisWorkerRequest,
} from './analysisProtocol.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IImageData } from '../beatmap/image.ts';
import type {
   CheckContext,
   IAnalysisProgress,
   IAnalysisSnapshot,
} from '../types/checks/contracts.ts';
import type {
   IMapWorkerError,
   IMapWorkerAudio,
   IMapWorkerInformation,
   IMapWorkerInformationRequest,
   IMapWorkerGameplayDiff,
   IMapWorkerGameplayDiffRequest,
   IMapWorkerGameplaySnapshot,
   IMapWorkerGameplaySnapshotRequest,
   IMapWorkerLoadRequest,
   IMapWorkerPrepared,
   IMapWorkerProgress,
   IMapWorkerPreloadRequest,
   IMapWorkerPreloaded,
   IMapWorkerRequest,
   MapWorkerResponse,
   IPreparedMap,
   IPreparedMapDto,
   ISerializedWorkerError,
} from './protocol.ts';
import type { IGameplaySelection } from '../types/gameplayDiff.ts';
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
let analysisModules: Promise<
   readonly [
      typeof import('../checks/analysisService.ts'),
      typeof import('../checks/workerRegistry.ts'),
   ]
> | null = null;

function beginWorkerLoad(): number {
   const generation = ++currentLoadGeneration;
   preparedLoad = null;
   for (const controller of analysisControllers.values()) controller.abort();
   return generation;
}

function isCurrentLoad(generation: number): boolean {
   return currentLoadGeneration === generation;
}

function loadAnalysisModules() {
   analysisModules ??= Promise.all([
      import('../checks/analysisService.ts'),
      import('../checks/workerRegistry.ts'),
   ] as const);
   return analysisModules;
}

function tag(name: string) {
   return ['worker', name];
}

function serializeError(error: unknown): ISerializedWorkerError {
   if (error instanceof Error) {
      return {
         name: error.name,
         message: error.message,
         stack: error.stack,
      };
   }
   return {
      name: 'Error',
      message: String(error),
   };
}

function sendProgress(
   requestId: string,
   completed: number,
   total: number,
   percentage: number,
   status: string,
): void {
   const response: IMapWorkerProgress = {
      type: 'progress',
      requestId,
      completed,
      total,
      percentage,
      status,
   };
   workerScope.postMessage(response);
}

function sendError(requestId: string, error: unknown): void {
   const response: IMapWorkerError = {
      type: 'error',
      requestId,
      error: serializeError(error),
   };
   workerScope.postMessage(response);
}

function fileAt(zip: IMapArchive, path: string, filename: string) {
   return zip.file(path + filename);
}

function imageMimeType(filename: string): string {
   switch (filename.split('.').at(-1)?.toLowerCase()) {
      case 'avif':
         return 'image/avif';
      case 'bmp':
         return 'image/bmp';
      case 'gif':
         return 'image/gif';
      case 'jpg':
      case 'jpeg':
         return 'image/jpeg';
      case 'png':
         return 'image/png';
      case 'svg':
         return 'image/svg+xml';
      case 'webp':
         return 'image/webp';
      default:
         return 'application/octet-stream';
   }
}

async function extractCover(
   zip: IMapArchive,
   info: Awaited<ReturnType<typeof extractInfo>>,
   path: string,
   enabled: boolean,
): Promise<IImageData | undefined> {
   const logger = getLogger();
   logger?.tInfo(tag('extractCover'), 'Loading cover image');
   const imageFile = enabled ? fileAt(zip, path, info.coverImageFilename) : undefined;
   if (enabled && imageFile) {
      try {
         return {
            data: imageFile.arrayBuffer(),
            mimeType: imageMimeType(info.coverImageFilename),
         };
      } catch (error) {
         logger?.tError(tag('extractCover'), error);
      }
   } else {
      logger?.tError(tag('extractCover'), `${info.coverImageFilename} does not exists.`);
   }
   return undefined;
}

async function extractContributors(
   zip: IMapArchive,
   info: Awaited<ReturnType<typeof extractInfo>>,
   path: string,
   enabled: boolean,
): Promise<IPreparedMap['contributors']> {
   const logger = getLogger();
   const contributors: IPreparedMap['contributors'] = [];
   if (!info.customData._contributors) {
      return contributors;
   }
   for (const contributor of info.customData._contributors) {
      logger?.tInfo(tag('extractContributors'), 'Loading contributor image ' + contributor._name);
      const imageFile = enabled ? fileAt(zip, path, contributor._iconPath) : undefined;
      let image: IImageData | null = null;
      if (enabled && imageFile) {
         try {
            image = {
               data: imageFile.arrayBuffer(),
               mimeType: imageMimeType(contributor._iconPath),
            };
         } catch (error) {
            logger?.tError(tag('extractContributors'), error);
         }
      } else {
         logger?.tError(tag('extractContributors'), `${contributor._iconPath} does not exists.`);
      }
      contributors.push({ ...contributor, _image: image });
   }
   return contributors;
}

async function extractAudio(
   zip: IMapArchive,
   info: Awaited<ReturnType<typeof extractInfo>>,
   path: string,
   enabled: boolean,
): Promise<ArrayBuffer | undefined> {
   const logger = getLogger();
   logger?.tInfo(tag('extractAudio'), 'Loading audio');
   const audioFile = enabled ? fileAt(zip, path, info.audio.filename) : undefined;
   if (enabled && audioFile) {
      try {
         return audioFile.arrayBuffer();
      } catch (error) {
         logger?.tError(tag('extractAudio'), error);
      }
   } else {
      logger?.tError(tag('extractAudio'), `${info.audio.filename} does not exist.`);
   }
   return undefined;
}

function itemStatus(pending: Set<string>, completed: number, total: number): string {
   return `Loading ${[...pending].join(', ')}... [${completed}/${total}]`;
}

async function prepareMap(
   request: IMapWorkerLoadRequest,
   isCurrent: () => boolean,
): Promise<IPreparedMap> {
   const logger = getLogger();
   const reportProgress = (
      completed: number,
      total: number,
      percentage: number,
      status: string,
   ): void => {
      if (!isCurrent()) return;
      sendProgress(request.requestId, completed, total, percentage, status);
   };
   reportProgress(0, 1, 0, 'Extracting zip');
   const zip = loadArchive(request.archive, {
      safetyChecks: request.options.parse.archiveSafetyChecks ?? false,
   });

   const entries = zip.paths
      .filter(isInfoFile)
      .map((path) => path.split('/'))
      .sort((a, b) => a.length - b.length);
   if (entries.length === 0) {
      throw new Error("Couldn't find Info.dat");
   }
   let path = entries[0].slice(0, -1).join('/');
   const nested = Boolean(path);
   if (path) {
      path += '/';
   }

   reportProgress(0, 1, 5, 'Parsing map info...');
   logger?.tInfo(tag('prepareMap'), 'Parsing map info');
   const { info, serializedInfoVersion } = await extractInfoWithVersion(
      zip,
      path,
      request.options.parse,
   );

   const selectedResources = new Map<string, ArchiveResourceKind>();
   const select = (filename: string | null | undefined, kind: ArchiveResourceKind): void => {
      if (!filename) return;
      const resourcePath = path + filename;
      const selectedKind = selectedResources.get(resourcePath);
      if (selectedKind && selectedKind !== kind) {
         throw new Error('Beatmap resource has conflicting file types.');
      }
      selectedResources.set(resourcePath, kind);
   };
   for (const difficulty of info.difficulties) {
      select(difficulty.filename, 'json');
      select(difficulty.lightshowFilename, 'json');
   }
   select(info.audio.audioDataFilename, 'json');
   select('BPMInfo.dat', 'json');
   if (request.options.load.cover) select(info.coverImageFilename, 'image');
   if (request.options.load.contributor) {
      for (const contributor of info.customData._contributors ?? []) {
         select(contributor._iconPath, 'image');
      }
   }
   if (request.options.load.audio) select(info.audio.filename, 'audio');
   zip.extract(
      [...selectedResources].map(([resourcePath, kind]) => ({ path: resourcePath, kind })),
   );

   const mapCount = info.difficulties.length;
   const total = mapCount + 5;
   let completed = 0;
   const pending = new Set(['map', 'cover image', 'contributors image', 'audio', 'audio/BPM data']);
   const reportItem = (name: string, amount = 1, complete = true): void => {
      completed += amount;
      if (complete) {
         pending.delete(name);
      }
      const percentage = 15 + (completed / total) * 65;
      reportProgress(
         completed,
         total,
         Math.min(80, Math.max(15, percentage)),
         itemStatus(pending, completed, total),
      );
   };
   reportProgress(0, total, 10, 'Parsing map info...');

   const audioInfoPromise = extractBpmInfo(info, zip, path)
      .catch((error): IPreparedMap['audioInfo'] => {
         logger?.tError(tag('extractBPMInfo'), error);
         return null;
      })
      .finally(() => reportItem('audio/BPM data'));

   if (mapCount === 0) {
      pending.delete('map');
   }
   const coverPromise = extractCover(zip, info, path, request.options.load.cover).finally(() =>
      reportItem('cover image'),
   );
   const contributorsPromise = extractContributors(
      zip,
      info,
      path,
      request.options.load.contributor,
   ).finally(() => reportItem('contributors image'));
   const audioTask = extractAudio(zip, info, path, request.options.load.audio)
      .then((audio) => {
         if (audio && isCurrent()) {
            const response: IMapWorkerAudio = {
               type: 'audio',
               requestId: request.requestId,
               audio,
            };
            workerScope.postMessage(response, [audio]);
         }
      })
      .finally(() => reportItem('audio', 2));

   let mapsCompleted = 0;
   const mapPromises = extractBeatmaps(
      info,
      zip,
      path,
      request.options.parse,
      audioInfoPromise,
   ).map(async (mapPromise) => {
      try {
         return await mapPromise;
      } catch (error) {
         if (request.options.parse.dataError) throw error;
         console.error(error);
         return null;
      } finally {
         mapsCompleted++;
         reportItem('map', 1, mapsCompleted === mapCount);
      }
   });
   const beatmapsPromise = Promise.all(mapPromises).then((maps) =>
      maps.filter((beatmap): beatmap is NonNullable<typeof beatmap> => beatmap !== null),
   );

   const [audioInfo, cover, contributors, , beatmaps] = await Promise.all([
      audioInfoPromise,
      coverPromise,
      contributorsPromise,
      audioTask,
      beatmapsPromise,
   ] as const);
   const v4Beatmap = beatmaps.find((beatmap) => beatmap.rawVersion === 4);
   if (v4Beatmap && !audioInfo) {
      throw new Error(
         `Cannot load v4 beatmap ${v4Beatmap.info.characteristic} ${v4Beatmap.info.difficulty}: missing BPM audio timing data.`,
      );
   }
   return {
      info,
      serializedInfoVersion,
      beatmaps,
      nested,
      contributors,
      ...(cover === undefined ? {} : { cover }),
      audioInfo,
   };
}

async function handleRequest(request: IMapWorkerLoadRequest): Promise<void> {
   const generation = beginWorkerLoad();
   try {
      const data = await prepareMap(request, () => isCurrentLoad(generation));
      if (!isCurrentLoad(generation)) return;
      preparedLoad = { loadId: request.loadId, map: data };
      const dto = preparedMapDto(data);
      const response: IMapWorkerPrepared = {
         type: 'prepared',
         requestId: request.requestId,
         data: dto,
      };
      const transfer: Transferable[] = [];
      if (dto.cover) transfer.push(dto.cover.data);
      for (const contributor of dto.contributors) {
         if (contributor._image) transfer.push(contributor._image.data);
      }
      workerScope.postMessage(response, transfer);
   } catch (error) {
      if (!isCurrentLoad(generation)) return;
      sendError(request.requestId, error);
   }
}

function handleInformation(request: IMapWorkerInformationRequest): void {
   try {
      const prepared = preparedLoad;
      if (!prepared) throw new Error('No prepared map is available for information.');
      const response: IMapWorkerInformation = {
         type: 'information',
         requestId: request.requestId,
         data: createInformationData(prepared.map, request),
      };
      workerScope.postMessage(response);
   } catch (error) {
      sendError(request.requestId, error);
   }
}

function gameplayBeatmap(
   loadId: string,
   selection: IGameplaySelection,
   operation: string,
): { readonly preparedLoadId: string; readonly beatmap: IBeatmapContainer } {
   const prepared = preparedLoad;
   if (!prepared) throw new Error(`No prepared map is available for gameplay ${operation}.`);
   if (loadId !== prepared.loadId)
      throw new Error(`Gameplay ${operation} load ID does not match the prepared map.`);
   const beatmap = prepared.map.beatmaps.find(
      (candidate) =>
         candidate.info.characteristic === selection.characteristic &&
         candidate.info.difficulty === selection.difficulty,
   );
   if (!beatmap)
      throw new Error(
         `Gameplay ${operation} selection was not found: ${selection.characteristic} / ${selection.difficulty}.`,
      );
   return { preparedLoadId: prepared.loadId, beatmap };
}

function handleGameplaySnapshot(request: IMapWorkerGameplaySnapshotRequest): void {
   try {
      const { preparedLoadId, beatmap } = gameplayBeatmap(
         request.loadId,
         request.selection,
         'snapshot',
      );
      const response: IMapWorkerGameplaySnapshot = {
         type: 'gameplaySnapshot',
         requestId: request.requestId,
         snapshot: createGameplaySnapshot(preparedLoadId, request.selection, beatmap),
      };
      workerScope.postMessage(response);
   } catch (error) {
      sendError(request.requestId, error);
   }
}

function handleGameplayDiff(request: IMapWorkerGameplayDiffRequest): void {
   try {
      const baseline = gameplayBeatmap(request.loadId, request.baseline, 'comparison');
      const before = createGameplaySnapshot(
         baseline.preparedLoadId,
         request.baseline,
         baseline.beatmap,
      );
      const after =
         request.target.kind === 'snapshot'
            ? request.target.snapshot
            : (() => {
                 const target = gameplayBeatmap(
                    request.loadId,
                    request.target.selection,
                    'comparison',
                 );
                 return createGameplaySnapshot(
                    target.preparedLoadId,
                    request.target.selection,
                    target.beatmap,
                 );
              })();
      const response: IMapWorkerGameplayDiff = {
         type: 'gameplayDiff',
         requestId: request.requestId,
         diff: compareGameplaySnapshots(before, after),
      };
      workerScope.postMessage(response);
   } catch (error) {
      sendError(request.requestId, error);
   }
}

function preparedMapDto(prepared: IPreparedMap): IPreparedMapDto {
   const duration = prepared.audioInfo?.duration ?? prepared.info.audio.duration ?? 0;
   return {
      // Selectors use loaded difficulties; checks retain the original Info in the worker.
      info: { ...prepared.info, difficulties: prepared.beatmaps.map((beatmap) => beatmap.info) },
      nested: prepared.nested,
      contributors: prepared.contributors,
      ...(prepared.cover === undefined ? {} : { cover: prepared.cover }),
      audioInfo: prepared.audioInfo,
      beatmaps: prepared.beatmaps.map((beatmap) => {
         const time = beatmap.timeProcessor as unknown as ITimeProcessorDto;
         return {
            info: beatmap.info,
            ...buildStatsDto(prepared, beatmap, duration),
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

function analysisContexts(request: IAnalysisWorkerRequest, prepared: IPreparedMap): CheckContext[] {
   const shared = {
      allDifficulties: prepared.beatmaps,
      info: prepared.info,
      audioDuration: request.audioDuration,
      mapDuration: prepared.info.audio.duration ?? null,
      load: request.load,
      facts: request.facts,
      run: request.run,
   };
   const difficultyContext = (beatmap: IBeatmapContainer): CheckContext => ({
      ...shared,
      target: 'difficulty',
      beatmap,
      mapDuration: beatmap.timeProcessor.toRealTime(getLastInteractiveTime(beatmap.data)),
   });
   const selected = request.selection
      ? prepared.beatmaps.find(
           (beatmap) =>
              beatmap.info.characteristic === request.selection?.characteristic &&
              beatmap.info.difficulty === request.selection.difficulty,
        )
      : undefined;
   if (request.scope === 'selected') {
      if (!selected)
         throw new Error('Select a loaded characteristic and difficulty before analysing.');
      return [difficultyContext(selected)];
   }
   if (request.scope === 'general') return [{ ...shared, target: 'general', beatmap: null }];
   if (request.scope === 'all') return prepared.beatmaps.map(difficultyContext);
   return [
      { ...shared, target: 'general', beatmap: null },
      ...prepared.beatmaps.map(difficultyContext),
   ];
}

async function handleAnalysis(request: IAnalysisWorkerRequest): Promise<void> {
   const controller = new AbortController();
   analysisControllers.set(request.requestId, controller);
   try {
      const prepared = preparedLoad;
      if (!prepared) throw new Error('No prepared map is available for analysis.');
      if (request.run.loadId !== prepared.loadId)
         throw new Error('Analysis run load ID does not match the prepared map.');
      const [{ analyzeChecks }, { workerCheckRegistry }] = await loadAnalysisModules();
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
      const snapshot = await analyzeChecks(
         {
            contexts: analysisContexts(request, prepared.map),
            parameters: request.parameters,
            scope: request.scope,
            signal: controller.signal,
            batchSize: request.batchSize,
            onProgress: request.progressMode === 'none' ? undefined : onProgress,
            includeLocationTimes: true,
         },
         workerCheckRegistry,
      );
      if (!controller.signal.aborted)
         workerScope.postMessage({
            type: 'complete',
            requestId: request.requestId,
            snapshot,
         });
   } catch (error) {
      if (!controller.signal.aborted)
         workerScope.postMessage({
            type: 'error',
            requestId: request.requestId,
            error: serializeError(error),
         });
   } finally {
      analysisControllers.delete(request.requestId);
   }
}

async function handlePreload(request: IMapWorkerPreloadRequest): Promise<void> {
   try {
      await loadAnalysisModules();
      const response: IMapWorkerPreloaded = {
         type: 'preloaded',
         requestId: request.requestId,
      };
      workerScope.postMessage(response);
   } catch (error) {
      sendError(request.requestId, error);
   }
}

workerScope.addEventListener(
   'message',
   (event: MessageEvent<IMapWorkerRequest | AnalysisWorkerRequest>) => {
      const request = event.data;
      if (request.type === 'load') void handleRequest(request);
      else if (request.type === 'information') handleInformation(request);
      else if (request.type === 'gameplaySnapshot') handleGameplaySnapshot(request);
      else if (request.type === 'compareGameplay') handleGameplayDiff(request);
      else if (request.type === 'analyze') void handleAnalysis(request);
      else if (request.type === 'preload') void handlePreload(request);
      else analysisControllers.get(request.requestId)?.abort();
   },
);
