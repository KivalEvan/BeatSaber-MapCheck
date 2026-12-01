import { BEATMAP_SCHEMA_ERROR, BeatmapSchemaError } from '../beatmap/loading/schemaError.ts';
import { getLastInteractiveTime, getLogger } from 'bsmap';
import {
   extractBeatmaps,
   extractBpmInfo,
   extractInfoWithVersion,
} from '../beatmap/loading/index.ts';
import {
   isInfoFile,
   loadArchive,
   type ArchiveResourceKind,
   type IArchiveFile,
   type IMapArchive,
} from '../beatmap/loading/archive.ts';
import {
   PACKED_LOCATION_TRANSPORT,
   type AnalysisWorkerRequest,
   type AnalysisWorkerResponse,
   type IAnalysisWorkerRequest,
   type IAnalysisWorkerComplete,
} from './analysisProtocol.ts';
import { createTimedLocationPacker } from './packedLocations.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IImageData } from '../beatmap/image.ts';
import type {
   CheckContext,
   IAnalysisProgress,
   IAnalysisSnapshot,
} from '../types/checks/contracts.ts';
import type {
   IMapWorkerLoadRequest,
   IMapWorkerPreloadRequest,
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

const supportedImageExtensions = new Set([
   'avif',
   'bmp',
   'gif',
   'jpg',
   'jpeg',
   'png',
   'svg',
   'webp',
]);

function imageMimeType(filename: string): string {
   const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
   if (!supportedImageExtensions.has(extension)) {
      return 'application/octet-stream';
   }

   const subtype = extension === 'jpg' ? 'jpeg' : extension === 'svg' ? 'svg+xml' : extension;
   return `image/${subtype}`;
}

const mediaLogSource = {
   cover: 'extractCover',
   contributor: 'extractContributors',
   audio: 'extractAudio',
} as const;

function archiveMedia(
   zip: IMapArchive,
   path: string,
   load: IMapWorkerLoadRequest['options']['load'],
) {
   function read<T>(
      kind: keyof typeof mediaLogSource,
      filename: string,
      logger: ReturnType<typeof getLogger>,
      convert: (file: IArchiveFile, filename: string) => T,
   ): T | undefined {
      const file = load[kind] ? zip.file(path + filename) : undefined;
      const source = mediaLogSource[kind];
      if (!file) {
         const suffix = kind === 'audio' ? 'does not exist.' : 'does not exists.';
         logger?.tError(tag(source), `${filename} ${suffix}`);
         return undefined;
      }
      try {
         return convert(file, filename);
      } catch (error) {
         logger?.tError(tag(source), error);
         return undefined;
      }
   }

   function image(file: IArchiveFile, filename: string): IImageData {
      return { data: file.arrayBuffer(), mimeType: imageMimeType(filename) };
   }

   return {
      async cover(filename: string) {
         const logger = getLogger();
         logger?.tInfo(tag('extractCover'), 'Loading cover image');
         return read('cover', filename, logger, image);
      },
      async contributors(
         entries: NonNullable<IPreparedMap['info']['customData']['_contributors']>,
      ): Promise<IPreparedMap['contributors']> {
         const logger = getLogger();
         const contributors: IPreparedMap['contributors'] = [];
         for (const contributor of entries) {
            logger?.tInfo(
               tag('extractContributors'),
               'Loading contributor image ' + contributor._name,
            );
            const data = read('contributor', contributor._iconPath, logger, image);
            contributors.push({ ...contributor, _image: data ?? null });
         }
         return contributors;
      },
      async audio(filename: string) {
         const logger = getLogger();
         logger?.tInfo(tag('extractAudio'), 'Loading audio');
         return read('audio', filename, logger, (file) => file.arrayBuffer());
      },
   };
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
      workerScope.postMessage({
         type: 'progress',
         requestId: request.requestId,
         completed,
         total,
         percentage,
         status,
      });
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
   const media = archiveMedia(zip, path, request.options.load);
   const coverPromise = media
      .cover(info.coverImageFilename)
      .finally(() => reportItem('cover image'));
   const contributorsPromise = media
      .contributors(info.customData._contributors || [])
      .finally(() => reportItem('contributors image'));
   const audioTask = media
      .audio(info.audio.filename)
      .then((audio) => {
         if (audio && isCurrent()) {
            workerScope.postMessage({ type: 'audio', requestId: request.requestId, audio }, [
               audio,
            ]);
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
   let usableBeatmaps = beatmaps;
   if (!audioInfo) {
      const v4Beatmap = beatmaps.find((beatmap) => beatmap.rawVersion === 4);
      if (v4Beatmap) {
         usableBeatmaps = beatmaps.filter((beatmap) => beatmap.rawVersion !== 4);
         if (request.options.parse.dataError || !usableBeatmaps.length) {
            throw new Error(
               `Cannot load v4 beatmap ${v4Beatmap.info.characteristic} ${v4Beatmap.info.difficulty}: missing BPM audio timing data.`,
            );
         }
      }
   }
   const seen = new Set<string>();
   const duplicates = new Set<string>();
   const uniqueBeatmaps = usableBeatmaps.filter(({ info: { characteristic, difficulty } }) => {
      const key = JSON.stringify([characteristic, difficulty]);
      if (seen.has(key)) {
         duplicates.add(`${characteristic} ${difficulty}`);
         return false;
      }
      seen.add(key);
      return true;
   });
   if (duplicates.size) {
      logger?.tWarn(
         tag('prepareMap'),
         `Ignored duplicate difficulties after the first usable entry: ${[...duplicates].join(', ')}.`,
      );
   }
   return {
      info,
      serializedInfoVersion,
      beatmaps: uniqueBeatmaps,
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
      const response = {
         type: 'prepared',
         requestId: request.requestId,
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
      sendError(request.requestId, error);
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
         const map = requirePreparedMap('information');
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
      const map = requirePreparedMap('analysis', () => request.run.loadId);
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
      const packer =
         request.locationTransport === PACKED_LOCATION_TRANSPORT
            ? createTimedLocationPacker()
            : undefined;
      const snapshot = await analyzeChecks(
         {
            contexts: analysisContexts(request, map),
            parameters: request.parameters,
            scope: request.scope,
            signal: controller.signal,
            batchSize: request.batchSize,
            onProgress: request.progressMode === 'none' ? undefined : onProgress,
            includeLocationTimes: true,
            packTimedLocations: packer?.add,
         },
         workerCheckRegistry,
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
