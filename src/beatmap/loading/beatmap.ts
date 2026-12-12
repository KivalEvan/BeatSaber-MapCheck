import {
   deepEqual,
   getLogger,
   type InferBeatmapSerial,
   loadDifficulty,
   loadLightshow,
   sortNoteFn,
   sortObjectFn,
   type wrapper,
} from 'bsmap';
import { encodeDifficultyKey, getErrorMessage, isRecord, loadTag } from '../../utils.ts';
import { eventBoxSources, type IBeatmapAudio, type IBeatmapContainer } from '../container.ts';
import type { IArchiveFile, IMapArchive } from './archive.ts';
import {
   assertUsableBaseBpm,
   type PreparationInputs,
   prepareBeatmapContainer,
   readRequirements,
   resolvePreparationInputs,
   serializedSchemaVersion,
} from './prepareContainer.ts';
import { PREPARATION_LIMITS } from './resourceLimits.ts';
import { BeatmapSchemaError } from './schemaError.ts';
import {
   DEFAULT_MAP_PARSE_OPTIONS,
   checkedSchemaOptions,
   type IMapParseOptions,
   type SchemaErrorReporter,
} from './schemaCheck.ts';

export { createBeatmapContainer, type ICreateBeatmapContainerOptions } from './prepareContainer.ts';
export { createChainLinks } from './prepareObjects.ts';

interface IExtractBeatmapOptions {
   readonly path?: string;
   readonly parse?: IMapParseOptions;
   readonly audioInfo?: IBeatmapAudio | null | Promise<IBeatmapAudio | null>;
   readonly onWarning?: (message: string) => void;
   readonly onSchemaError?: SchemaErrorReporter;
   readonly onEntrySettled?: (
      index: number,
      outcome: PromiseSettledResult<IBeatmapContainer | null>,
   ) => void;
}

type SerializedDifficulty = InferBeatmapSerial<'difficulty'>;
type SerializedLightshow = InferBeatmapSerial<'lightshow'>;
type LightshowReader = (infoBeatmap: wrapper.IWrapInfoBeatmap) => wrapper.IWrapBeatmap | undefined;

interface IParseFailure {
   readonly parseError: unknown;
}

interface IParsedDifficulty {
   readonly json: SerializedDifficulty;
   readonly schemaCheck: ReturnType<typeof checkedSchemaOptions>;
}

interface ICachedPreparation {
   readonly inputs: PreparationInputs;
   readonly result: Promise<{ container: IBeatmapContainer } | IParseFailure>;
}

function readDifficulty(
   file: IArchiveFile,
   filename: string,
   parse: IMapParseOptions,
   onSchemaError?: SchemaErrorReporter,
): IParsedDifficulty | IParseFailure {
   let json: SerializedDifficulty;
   try {
      const value: unknown = JSON.parse(file.text());
      if (!isRecord(value)) throw new Error('Difficulty JSON must contain an object.');
      json = value as SerializedDifficulty;
   } catch (parseError) {
      // Several Info entries can share the file. Each needs its own error label.
      return { parseError };
   }
   const schemaCheck = checkedSchemaOptions(
      'difficulty',
      json,
      parse,
      onSchemaError && ((message) => onSchemaError(filename, message)),
   );
   return { json, schemaCheck };
}

function reportLightshowError(
   logger: ReturnType<typeof getLogger>,
   infoDiff: wrapper.IWrapInfoBeatmap,
   options: IMapParseOptions,
   error: unknown,
   warn?: (message: string) => void,
): undefined {
   if (options.dataError) throw error;
   const message = `Could not load lightshow ${infoDiff.lightshowFilename}. ${error}`;
   logger?.tError(loadTag('extractLightshow'), message);
   warn?.(message);
   return undefined;
}

function extractLightshowReader(
   zip: IMapArchive,
   infoDiff: wrapper.IWrapInfoBeatmap,
   path: string,
   parseOptions: IMapParseOptions,
   onSchemaError: SchemaErrorReporter | undefined,
   warn?: (message: string) => void,
): LightshowReader | undefined {
   const logger = getLogger();
   logger?.tInfo(
      loadTag('extractLightshow'),
      `Loading ${infoDiff.characteristic} ${infoDiff.difficulty} lightshow`,
   );
   try {
      const filename = path + infoDiff.lightshowFilename;
      const file = zip.file(filename);
      if (!file) throw new Error('File is missing.');
      const text = file.text();
      // Each distinct preparation owns the graph consumed by the wrapper.
      let first: SerializedLightshow | undefined = JSON.parse(text);
      let validated = false;
      return (entry) => {
         const json: SerializedLightshow = first === undefined ? JSON.parse(text) : first;
         first = undefined;
         const currentLogger = getLogger();
         const allowReuse =
            parseOptions.dataCheck && (onSchemaError !== undefined || !currentLogger);
         try {
            // The input text is fixed. Always give deserialization its own parsed graph.
            const schemaCheck =
               allowReuse && validated
                  ? { enabled: false }
                  : checkedSchemaOptions(
                       'lightshow',
                       json,
                       parseOptions,
                       onSchemaError && ((message) => onSchemaError(filename, message)),
                    );
            const loaded = loadLightshow(json, { customDataOwnership: 'transfer', schemaCheck });
            if (allowReuse) validated = true;
            return loaded;
         } catch (error) {
            return reportLightshowError(currentLogger, entry, parseOptions, error, warn);
         }
      };
   } catch (error) {
      return reportLightshowError(logger, infoDiff, parseOptions, error, warn);
   }
}

// The loader returns plain wrapper records. Apply the bsmap class sort rules
// in place while retaining the loaded objects and their custom data.
function sortLoadedBeatmap({ difficulty, lightshow }: wrapper.IWrapBeatmap): void {
   difficulty.bpmEvents.sort(sortObjectFn);
   difficulty.rotationEvents.sort(sortObjectFn);
   difficulty.colorNotes.sort(sortNoteFn);
   difficulty.bombNotes.sort(sortNoteFn);
   difficulty.obstacles.sort(sortObjectFn);
   difficulty.arcs.sort(sortNoteFn);
   difficulty.chains.sort(sortNoteFn);

   lightshow.waypoints.sort(sortObjectFn);
   lightshow.basicEvents.sort(sortObjectFn);
   lightshow.colorBoostEvents.sort(sortObjectFn);
   for (const [, field] of eventBoxSources) {
      const groups = lightshow[field];
      groups.sort(sortObjectFn);
      for (const group of groups) {
         for (const box of group.boxes) box.events.sort(sortObjectFn);
      }
   }
}

function getCached<K, V>(cache: Map<K, V>, key: K, create: () => NoInfer<V>): V {
   const existing = cache.get(key);
   if (existing !== undefined) return existing;
   const value = create();
   cache.set(key, value);
   return value;
}

// Cache the promise before reading so entries sharing a file also share any read failure.
function readOnce<T>(cache: Map<string, Promise<T>>, filename: string, read: () => T): Promise<T> {
   return getCached(cache, filename, () => Promise.resolve().then(read));
}

function prepareDifficultyEntries(
   info: wrapper.IWrapInfo,
   zip: IMapArchive,
   {
      path = '',
      parse = DEFAULT_MAP_PARSE_OPTIONS,
      audioInfo,
      onSchemaError,
      onWarning,
   }: IExtractBeatmapOptions,
): Promise<IBeatmapContainer | null>[] {
   assertUsableBaseBpm(info.audio.bpm);
   const logger = getLogger();
   const budget = { ...PREPARATION_LIMITS };
   const lightshowReaders = new Map<string, Promise<LightshowReader | undefined>>();
   const difficultyFiles = new Map<string, Promise<IParsedDifficulty | IParseFailure>>();
   const preparations = new Map<string, Map<string, ICachedPreparation[]>>();

   async function prepareResource(
      entry: wrapper.IWrapInfoBeatmap,
      file: IArchiveFile,
      inputs: PreparationInputs,
      requirements: readonly string[] | null,
   ) {
      const filename = path + entry.filename;
      const parsed = await readOnce(difficultyFiles, filename, () =>
         readDifficulty(file, filename, parse, onSchemaError),
      );
      if ('parseError' in parsed) return parsed;
      const { json, schemaCheck } = parsed;
      const schemaVersion = serializedSchemaVersion(json) ?? 'Unknown';
      if ('_notes' in json && 'version' in json) {
         logger?.tError(
            loadTag('extractBeatmaps'),
            `${entry.characteristic} ${entry.difficulty} contains 2 version of the map in the same file, attempting to load v3 instead`,
         );
      }

      const beatmap = loadDifficulty(json, { customDataOwnership: 'transfer', schemaCheck });
      const version = beatmap.version;
      let timing: IBeatmapAudio | null | undefined;
      if (version === 4) {
         timing = await audioInfo;
         if (!timing?.bpm.length) {
            throw new Error('Missing or invalid BPM audio timing data for v4 difficulty.');
         }
         const readLightshow = await readOnce(
            lightshowReaders,
            path + entry.lightshowFilename,
            () => extractLightshowReader(zip, entry, path, parse, onSchemaError, onWarning),
         );
         const loaded = readLightshow?.(entry);
         if (loaded) beatmap.lightshow = loaded.lightshow;
      }
      if (parse.sorting) sortLoadedBeatmap(beatmap);
      const container = prepareBeatmapContainer(
         { info, infoBeatmap: entry, beatmap, version, audioInfo: timing, schemaVersion },
         inputs,
         requirements,
         budget,
      );
      return { container };
   }

   return info.difficulties.map(async (entry) => {
      const difficultyPath = path + entry.filename;
      const lightshowPath = path + entry.lightshowFilename;
      const file = zip.file(difficultyPath);
      const label = `${entry.characteristic} ${entry.difficulty}`;
      if (!file) {
         const message = `Missing ${entry.filename} for ${label}.`;
         logger?.tError(loadTag('extractBeatmaps'), message);
         onWarning?.(message);
         return null;
      }
      logger?.tInfo(loadTag('extractBeatmaps'), `Loading ${label}`);
      const requirements = readRequirements(entry.customData._requirements);
      if (requirements === null) onWarning?.(`Invalid requirements list for ${label}.`);
      const inputs = resolvePreparationInputs(info, entry, requirements);

      // Only identical file pairs and preparation inputs can share the prepared graph.
      const byLightshow = getCached(preparations, difficultyPath, () => new Map());
      const variants = getCached(byLightshow, lightshowPath, () => []);
      const cached = variants.find((variant) => deepEqual(variant.inputs, inputs));
      const result =
         cached?.result ??
         Promise.resolve().then(() => prepareResource(entry, file, inputs, requirements));
      if (!cached) variants.push({ inputs, result });

      const loaded = await result;
      if ('parseError' in loaded) throw new Error(`${label} ${loaded.parseError}`);
      return cached ? { ...loaded.container, info: entry, requirements } : loaded.container;
   });
}

/** Prepares the available difficulties in Info order, keeping the first usable entry per selection. */
export async function extractBeatmaps(
   info: wrapper.IWrapInfo,
   zip: IMapArchive,
   options: IExtractBeatmapOptions = {},
): Promise<IBeatmapContainer[]> {
   const { parse = DEFAULT_MAP_PARSE_OPTIONS, onWarning, onEntrySettled } = options;
   const logger = getLogger();
   const entries = prepareDifficultyEntries(info, zip, options);
   const loaded = await Promise.all(
      entries.map((entry, index) =>
         entry.then(
            (beatmap) => {
               onEntrySettled?.(index, { status: 'fulfilled', value: beatmap });
               return beatmap;
            },
            (error: unknown) => {
               const { characteristic, difficulty } = info.difficulties[index];
               const reason = getErrorMessage(error);
               const message = `${characteristic} ${difficulty}: ${reason}`;
               const failure =
                  error instanceof BeatmapSchemaError
                     ? new BeatmapSchemaError(message, { cause: error })
                     : new Error(message, { cause: error });
               if (!parse.dataError) {
                  onWarning?.(`Skipped ${message}`);
                  logger?.tError(loadTag('extractBeatmaps'), message);
               }
               onEntrySettled?.(index, { status: 'rejected', reason: failure });
               if (parse.dataError) throw failure;
               return null;
            },
         ),
      ),
   );

   return firstUsableBeatmaps(loaded, onWarning);
}

function firstUsableBeatmaps(
   loaded: (IBeatmapContainer | null)[],
   onWarning?: (message: string) => void,
): IBeatmapContainer[] {
   const seen = new Set<string>();
   const duplicates = new Set<string>();
   const beatmaps: IBeatmapContainer[] = [];
   for (const beatmap of loaded) {
      if (!beatmap) continue;
      const { characteristic, difficulty } = beatmap.info;
      const key = encodeDifficultyKey(characteristic, difficulty);
      if (seen.has(key)) {
         duplicates.add(`${characteristic} ${difficulty}`);
      } else {
         seen.add(key);
         beatmaps.push(beatmap);
      }
   }
   if (duplicates.size)
      onWarning?.(
         `Ignored duplicate difficulties after the first usable entry: ${[...duplicates].join(', ')}.`,
      );
   return beatmaps;
}
