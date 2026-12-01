import { IBeatmapContainer, IChainLink } from '../container';
import { IObjectContainer, ObjectContainerType } from '../container';
import type { IBeatmapAudio } from '../container';
import type { IMapParseOptions } from '../../worker/protocol';
import {
   ColorScheme,
   colorFrom,
   createBeatmap,
   deepEqual,
   degToRad,
   EnvironmentName,
   EnvironmentSchemeName,
   getFirstInteractiveTime,
   getLastInteractiveTime,
   getLogger,
   type InferBeatmapSerial,
   isVector2,
   lerp,
   loadDifficulty,
   loadLightshow,
   lowestDifferenceMod,
   mod,
   ModRequirements,
   nearEqual,
   NoteColor,
   NoteDirection,
   NoteJumpSpeed,
   radToDeg,
   resolveGridPosition,
   resolveNoteAngle,
   sortNoteFn,
   sortObjectFn,
   TimeProcessor,
   Vector2,
   Vector3,
   vectorMagnitude,
   vectorSub,
   wrapper,
} from 'bsmap';
import { indexTimingForBatch } from '../timingIndex.ts';
import { SaberPositionIndex } from '../saberPositionIndex';
import { calculatePreparedScore } from '../score';
import * as stats from 'bsmap/extensions/stats';
import * as swing from 'bsmap/extensions/swing';
import {
   PrecalculateKey,
   precalculated,
   resetPrecalculated,
   finishPrecalculated,
   type PreparedBeatmap,
   type PreparedChain,
   type PreparedArc,
   type PreparedColorNote,
   type PrecalculatedByKind,
   type IPrecalculatedDraft,
   type PreparedEventBoxGroup,
} from '../precalculate';
import { getArcPathSegments, isNoteSwingableRaw } from '../objects';
import { DEFAULT_MAP_PARSE_OPTIONS, checkedSchemaOptions } from './schemaCheck.ts';
import type { IMapArchive } from './archive.ts';

type SerializedDifficulty = InferBeatmapSerial<'difficulty'>;
type SerializedLightshow = InferBeatmapSerial<'lightshow'>;
type SerializedBpmChange = NonNullable<Parameters<typeof TimeProcessor.create>[1]>[number];

type ParsedLightshow = { readonly json: SerializedLightshow };

function cloneParsedLightshow(parsedLightshow: ParsedLightshow): ParsedLightshow {
   // bsmap wrappers keep raw serialized leaves by reference (e.g. event box easing
   // arrays), so each distinct resource must load from its own object graph; exact
   // aliases share one prepared resource and never reach this clone.
   return { json: cloneJson(parsedLightshow.json) };
}

function cloneJson<T>(value: T): T {
   if (Array.isArray(value)) {
      const result = new Array(value.length);
      for (let i = 0; i < value.length; i++) result[i] = cloneJson(value[i]);
      return result as T;
   }
   if (value !== null && typeof value === 'object') {
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
         const cloned = cloneJson((value as T & Record<string, unknown>)[key]);
         // '__proto__' is the only key whose assignment mutates the clone
         // prototype instead of creating an own data property; keep JSON.parse
         // semantics by defining it explicitly.
         if (key === '__proto__') {
            Object.defineProperty(result, key, {
               value: cloned,
               writable: true,
               enumerable: true,
               configurable: true,
            });
         } else {
            result[key] = cloned;
         }
      }
      return result as T;
   }
   return value;
}

type DifficultyPreparationResult =
   | {
        readonly container: IBeatmapContainer;
     }
   | { readonly parseError: unknown };

type PreparationInputs = ReturnType<typeof resolvePreparationInputs>;

function resolvePreparationInputs(info: wrapper.IWrapInfo, mapInfo: wrapper.IWrapInfoBeatmap) {
   const colorScheme = info.colorSchemes[mapInfo.colorSchemeId];
   const environment = info.environmentNames[mapInfo.environmentId];
   const defaultColors = ColorScheme[EnvironmentSchemeName[environment] ?? 'The First'];
   const selectedEnvironment =
      info.environmentNames.at(mapInfo.environmentId) ||
      (mapInfo.characteristic === '360Degree' || mapInfo.characteristic === '90Degree'
         ? info.environmentBase.allDirections
         : info.environmentBase.normal) ||
      'DefaultEnvironment';
   // This is also consumed by preparation itself: cache equivalence must include
   // every per-entry input, not a separate list that can drift from preparation.
   return {
      characteristic: mapInfo.characteristic,
      difficulty: mapInfo.difficulty,
      editorOffset: mapInfo.customData?._editorOffset ?? 0,
      njs: mapInfo.njs || NoteJumpSpeed.FallbackNJS[mapInfo.difficulty] || 0,
      njsOffset: mapInfo.njsOffset,
      colorLeft: colorFrom(
         mapInfo.customData?._colorLeft ?? colorScheme?.saberLeftColor ?? defaultColors._colorLeft,
      ),
      colorRight: colorFrom(
         mapInfo.customData?._colorRight ??
            colorScheme?.saberRightColor ??
            defaultColors._colorRight,
      ),
      // Legacy names such as Origins have no current lighting definition.
      environment: EnvironmentName.includes(selectedEnvironment)
         ? selectedEnvironment
         : 'DefaultEnvironment',
      mod: {
         'Mapping Extensions': !!mapInfo.customData._requirements?.includes('Mapping Extensions'),
         'Noodle Extensions': !!mapInfo.customData._requirements?.includes('Noodle Extensions'),
      },
   };
}

function parseDifficultyJson(source: string): SerializedDifficulty {
   const value: unknown = JSON.parse(source);
   if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new Error('Difficulty JSON must contain an object.');
   return value as SerializedDifficulty;
}

function serializedSchemaVersion(
   difficulty: SerializedDifficulty | null | undefined,
): string | null {
   if (!difficulty) return null;
   if ('_version' in difficulty && typeof difficulty._version === 'string')
      return difficulty._version;
   if ('version' in difficulty && typeof difficulty.version === 'string') return difficulty.version;
   return null;
}

function serializedBpmChanges(
   difficulty: SerializedDifficulty | null | undefined,
   version: number,
): SerializedBpmChange[] {
   if (!difficulty) return [];
   if (version === 3 && 'bpmEvents' in difficulty) return difficulty.bpmEvents ?? [];
   if (version === 1 && '_BPMChanges' in difficulty) return difficulty._BPMChanges ?? [];
   return [];
}

function selectBpmChanges(
   beatmap: wrapper.IWrapBeatmap,
   jsonDifficulty: SerializedDifficulty | null | undefined,
   version: number,
): Parameters<typeof TimeProcessor.create>[1] {
   switch (version) {
      case 1:
         return serializedBpmChanges(jsonDifficulty, version);
      case 2:
         return (
            beatmap.difficulty.customData._BPMChanges ?? beatmap.difficulty.customData._bpmChanges
         );
      case 3:
         // Keep wrapper changes before serialized events, including equal-time entries.
         return [
            ...(beatmap.difficulty.customData.BPMChanges ?? []),
            ...serializedBpmChanges(jsonDifficulty, version),
         ];
      default:
         return [];
   }
}

function tag(name: string) {
   return ['load', name];
}

function extractLightshowJson(
   zip: IMapArchive,
   infoDiff: wrapper.IWrapInfoBeatmap,
   path: string,
   parseOptions: IMapParseOptions,
): ParsedLightshow | null {
   const logger = getLogger();
   const file = zip.file(path + infoDiff.lightshowFilename);
   if (!file) {
      logger?.tError(
         tag('extractLightshow'),
         `Missing ${infoDiff.lightshowFilename} lightshow file for ${infoDiff.characteristic} ${infoDiff.difficulty}, ignoring.`,
      );
   }
   logger?.tInfo(
      tag('extractLightshow'),
      `Loading ${infoDiff.characteristic} ${infoDiff.difficulty} lightshow`,
   );
   try {
      return { json: JSON.parse(file!.text()) as SerializedLightshow };
   } catch (err) {
      if (parseOptions.dataError) throw err;
      logger?.tError(
         tag('extractLightshow'),
         `Could not load ${infoDiff.lightshowFilename} lightshow file; ${err}`,
      );
   }
   return null;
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
   for (const groups of [
      lightshow.lightColorEventBoxGroups,
      lightshow.lightRotationEventBoxGroups,
      lightshow.lightTranslationEventBoxGroups,
      lightshow.fxEventBoxGroups,
   ]) {
      groups.sort(sortObjectFn);
      for (const group of groups) {
         for (const box of group.boxes) box.events.sort(sortObjectFn);
      }
   }
}

function loadParsedLightshow(
   parsedLightshow: ParsedLightshow,
   infoDiff: wrapper.IWrapInfoBeatmap,
   parseOptions: IMapParseOptions,
): wrapper.IWrapBeatmap | null {
   const logger = getLogger();
   try {
      return loadLightshow(parsedLightshow.json, {
         customDataOwnership: 'transfer',
         schemaCheck: checkedSchemaOptions('lightshow', parsedLightshow.json, parseOptions),
      });
   } catch (err) {
      if (parseOptions.dataError) throw err;
      logger?.tError(
         tag('extractLightshow'),
         `Could not load ${infoDiff.lightshowFilename} lightshow file; ${err}`,
      );
   }
   return null;
}

export function extractBeatmaps(
   info: wrapper.IWrapInfo,
   zip: IMapArchive,
   path = '',
   parseOptions: IMapParseOptions = DEFAULT_MAP_PARSE_OPTIONS,
   audioInfo?: IBeatmapAudio | null | Promise<IBeatmapAudio | null>,
): Promise<IBeatmapContainer | null>[] {
   const loadedLightshowJson = new Map<string, Promise<ParsedLightshow | null>>();
   const loadedDifficultyJson = new Map<
      string,
      Promise<{ json: SerializedDifficulty } | { parseError: unknown }>
   >();
   const preparedResources = new Map<
      string,
      Map<
         string,
         {
            inputs: PreparationInputs;
            result: Promise<DifficultyPreparationResult>;
         }[]
      >
   >();
   const logger = getLogger();
   return info.difficulties.map(async (d) => {
      const infoDiff = d;
      const difficultyPath = path + infoDiff.filename;
      const lightshowPath = path + infoDiff.lightshowFilename;
      const difficultyFile = zip.file(difficultyPath);
      if (!difficultyFile) {
         logger?.tError(
            tag('extractBeatmaps'),
            `Missing ${infoDiff.filename} file for ${infoDiff.characteristic} ${infoDiff.difficulty}, ignoring.`,
         );
         return null;
      }
      logger?.tInfo(
         tag('extractBeatmaps'),
         `Loading ${infoDiff.characteristic} ${infoDiff.difficulty}`,
      );
      let loadedByLightshow = preparedResources.get(difficultyPath);
      if (!loadedByLightshow) {
         loadedByLightshow = new Map();
         preparedResources.set(difficultyPath, loadedByLightshow);
      }
      let preparations = loadedByLightshow.get(lightshowPath);
      if (!preparations) {
         preparations = [];
         loadedByLightshow.set(lightshowPath, preparations);
      }
      // BPM, audio data and parse options are common to this extraction. Paths
      // identify serialized inputs; the resolved entry inputs identify preparation.
      const inputs = resolvePreparationInputs(info, infoDiff);
      let loadedDifficulty = preparations.find((p) => deepEqual(p.inputs, inputs))?.result;
      const canonical = loadedDifficulty === undefined;
      if (!loadedDifficulty) {
         loadedDifficulty = Promise.resolve().then(async () => {
            let parsedDifficulty = loadedDifficultyJson.get(difficultyPath);
            if (!parsedDifficulty) {
               parsedDifficulty = Promise.resolve().then(() => {
                  try {
                     return { json: parseDifficultyJson(difficultyFile.text()) };
                  } catch (parseError) {
                     return { parseError };
                  }
               });
               loadedDifficultyJson.set(difficultyPath, parsedDifficulty);
            }
            const parsed = await parsedDifficulty;
            if ('parseError' in parsed) return parsed;
            const jsonDifficulty = parsed.json;
            const explicitSchemaVersion = serializedSchemaVersion(jsonDifficulty);
            const schemaVersion = explicitSchemaVersion ?? 'Unknown';
            const jsonVerStr = explicitSchemaVersion?.at(0);
            let jsonDifficultyVer: number;
            if (jsonVerStr) {
               jsonDifficultyVer = parseInt(jsonVerStr);
            } else {
               logger?.tWarn(
                  tag('extractBeatmaps'),
                  'Could not identify beatmap version from JSON, assume implicit version',
                  2,
               );
               jsonDifficultyVer = 2;
            }

            if ('_notes' in jsonDifficulty && 'version' in jsonDifficulty) {
               logger?.tError(
                  tag('extractBeatmaps'),
                  `${infoDiff.characteristic} ${infoDiff.difficulty} contains 2 version of the map in the same file, attempting to load v3 instead`,
               );
            }

            const data = loadDifficulty(jsonDifficulty, {
               customDataOwnership: 'transfer',
               schemaCheck: checkedSchemaOptions('difficulty', jsonDifficulty, parseOptions),
            });
            let lightshow = jsonDifficultyVer === 4 ? createBeatmap() : data;
            if (jsonDifficultyVer === 4) {
               let parsedLightshow = loadedLightshowJson.get(lightshowPath);
               if (!parsedLightshow) {
                  parsedLightshow = Promise.resolve().then(() =>
                     extractLightshowJson(zip, infoDiff, path, parseOptions),
                  );
                  loadedLightshowJson.set(lightshowPath, parsedLightshow);
               }
               const res = await parsedLightshow;
               if (res) {
                  const loaded = loadParsedLightshow(
                     cloneParsedLightshow(res),
                     infoDiff,
                     parseOptions,
                  );
                  if (loaded) lightshow = loaded;
               }
            }
            data.lightshow = lightshow.lightshow;
            if (parseOptions.sorting) sortLoadedBeatmap(data);

            const mapAudioInfo = jsonDifficultyVer === 4 ? await audioInfo : undefined;

            return {
               container: createBeatmapContainer({
                  info,
                  infoBeatmap: infoDiff,
                  beatmap: data,
                  jsonDifficulty,
                  version: jsonDifficultyVer,
                  audioInfo: mapAudioInfo,
                  schemaVersion,
               }),
            };
         });
         preparations.push({ inputs, result: loadedDifficulty });
      }
      const loadedResult = await loadedDifficulty;
      if ('parseError' in loadedResult)
         throw new Error(
            `${infoDiff.characteristic} ${infoDiff.difficulty} ${loadedResult.parseError}`,
         );
      return canonical ? loadedResult.container : { ...loadedResult.container, info: infoDiff };
   });
}

/** Inputs for preparing one difficulty and its loaded lightshow. */
export interface ICreateBeatmapContainerOptions {
   /** Map metadata, including base BPM and environment settings. */
   readonly info: wrapper.IWrapInfo;
   /** Difficulty entry that supplies the preparation context. */
   readonly infoBeatmap: wrapper.IWrapInfoBeatmap;
   /** Loaded difficulty and lightshow wrappers; preparation mutates this graph. */
   readonly beatmap: wrapper.IWrapBeatmap;
   /** Serialized difficulty for version-specific BPM changes and schema version; may be absent. */
   readonly jsonDifficulty?: SerializedDifficulty | null;
   /** Source difficulty format's major version, independent of the wrapper version. */
   readonly version: number;
   /** Optional audio BPM timeline, applied only to version 4 difficulties. */
   readonly audioInfo?: IBeatmapAudio | null;
   /** Schema label override; otherwise read from jsonDifficulty, or use 'Unknown'. */
   readonly schemaVersion?: string;
}

/**
 * Prepares wrapper-owned analysis metadata and returns a container ready for checks.
 * Mutates the supplied wrappers but does not alter their customData. Do not reuse a
 * wrapper graph for a different preparation context while an existing container uses it.
 * Unknown environment names use DefaultEnvironment without changing the supplied Info data.
 * Swing rates use elapsed real time between the first and last interactive objects.
 * @throws {Error} If preparation cannot produce complete metadata for an object kind.
 */
export function createBeatmapContainer({
   info,
   infoBeatmap,
   beatmap,
   jsonDifficulty,
   version,
   audioInfo,
   schemaVersion,
}: ICreateBeatmapContainerOptions): IBeatmapContainer {
   const inputs = resolvePreparationInputs(info, infoBeatmap);
   const resolvedSchemaVersion =
      schemaVersion ?? serializedSchemaVersion(jsonDifficulty) ?? 'Unknown';
   const timeProcessor = TimeProcessor.create(
      info.audio.bpm,
      selectBpmChanges(beatmap, jsonDifficulty, version),
      inputs.editorOffset,
   );
   if (version === 4 && audioInfo) {
      timeProcessor.timescale = audioInfo.bpm;
   }
   const stopIndexingTiming = indexTimingForBatch(timeProcessor);
   let swingAnalysis = swing.info(beatmap, timeProcessor, inputs.characteristic, inputs.difficulty);
   // Remove this correction when bsmap's swing.info subtracts absolute timestamps
   // instead of converting a beat difference, which is incorrect with BPM changes or offsets.
   if (swingAnalysis.total.total !== 0) {
      const duration = Math.max(
         timeProcessor.toRealTime(getLastInteractiveTime(beatmap)) -
            timeProcessor.toRealTime(getFirstInteractiveTime(beatmap)),
         0,
      );
      const withRate = (summary: typeof swingAnalysis.total) => ({
         ...summary,
         perSecond: summary.total / duration,
      });
      swingAnalysis = {
         ...swingAnalysis,
         red: withRate(swingAnalysis.red),
         blue: withRate(swingAnalysis.blue),
         total: withRate(swingAnalysis.total),
      };
   }
   const preparedBeatmap = precalculateObjects(inputs, beatmap, timeProcessor, version);
   // bsmap's swing generator retains the supplied color note references.
   const preparedSwing = swingAnalysis as swing.ISwingAnalysis<PreparedColorNote>;
   applySnappedAngles(preparedSwing);

   const env = inputs.environment;
   const container: IBeatmapContainer = {
      info: infoBeatmap,
      environment: env,
      timeProcessor,
      njs: new NoteJumpSpeed(timeProcessor.bpm, inputs.njs, inputs.njsOffset),
      data: preparedBeatmap,
      noteContainer: getNoteContainer(preparedBeatmap, timeProcessor),
      swingAnalysis: preparedSwing,
      score: calculatePreparedScore(preparedBeatmap),
      stats: {
         basicEvents: stats.countEvent(
            beatmap.lightshow.basicEvents,
            beatmap.lightshow.colorBoostEvents,
            env,
            version,
         ),
         lightColorEventBoxGroups: stats.countEbg(beatmap.lightshow.lightColorEventBoxGroups, env),
         lightRotationEventBoxGroups: stats.countEbg(
            beatmap.lightshow.lightRotationEventBoxGroups,
            env,
         ),
         lightTranslationEventBoxGroups: stats.countEbg(
            beatmap.lightshow.lightTranslationEventBoxGroups,
            env,
         ),
         fxEventBoxGroups: stats.countEbg(beatmap.lightshow.fxEventBoxGroups, env),
         notes: stats.countNote(beatmap.difficulty.colorNotes),
         bombs: stats.countBomb(beatmap.difficulty.bombNotes),
         arcs: stats.countNote(beatmap.difficulty.arcs),
         chains: stats.countNote(beatmap.difficulty.chains),
         obstacles: stats.countObstacle(beatmap.difficulty.obstacles),
      },
      rawVersion: version as 4,
      schemaVersion: resolvedSchemaVersion,
   };
   stopIndexingTiming?.();
   return container;
}

function getNoteContainer(
   { difficulty }: PreparedBeatmap,
   timeProcessor: TimeProcessor,
): IObjectContainer[] {
   const objects: IObjectContainer[] = [];
   for (const data of difficulty.colorNotes)
      objects.push({ data, type: ObjectContainerType.COLOR });
   for (const data of difficulty.bombNotes) objects.push({ data, type: ObjectContainerType.BOMB });
   for (const data of difficulty.chains) objects.push({ data, type: ObjectContainerType.CHAIN });
   for (const data of difficulty.arcs) objects.push({ data, type: ObjectContainerType.ARC });
   for (const chain of difficulty.chains) {
      for (const data of createChainLinks(chain, timeProcessor))
         objects.push({ data, type: ObjectContainerType.LINK });
   }
   return objects.sort((a, b) => a.data.time - b.data.time);
}

function precalculateObjects(
   inputs: PreparationInputs,
   beatmap: wrapper.IWrapBeatmap,
   timeProcessor: TimeProcessor,
   version?: number,
): PreparedBeatmap {
   return Object.assign(beatmap, {
      difficulty: prepareDifficulty(inputs, beatmap.difficulty, timeProcessor, version),
      lightshow: prepareLightshow(beatmap.lightshow, timeProcessor),
   });
}

type ArcNotesByPosition = SaberPositionIndex<PreparedColorNote[]>;
const MAX_ARC_ENDPOINT_SCAN = 32;

function indexArcNotes(candidates: PreparedColorNote[]): ArcNotesByPosition {
   const index: ArcNotesByPosition = new SaberPositionIndex();
   for (const note of candidates) {
      const [x, y] = precalculated(note)[PrecalculateKey.POSITION];
      const notes = index.get(note.color, x, y);
      if (notes) notes.push(note);
      else index.set(note.color, x, y, [note]);
   }
   return index;
}

function prepareDifficulty(
   inputs: PreparationInputs,
   difficulty: wrapper.IWrapBeatmap['difficulty'],
   timeProcessor: TimeProcessor,
   version?: number,
): PreparedBeatmap['difficulty'] {
   const mod = inputs.mod;
   const applyTime = applyTimeFn(timeProcessor);
   const colorFor = colorForNote(inputs, version);
   const preparePosition = (object: wrapper.IWrapGridObject) => {
      const data = applyTime(object);
      applyPosition(data, object, mod, version);
      return data;
   };
   const prepareSaber = (
      object: wrapper.IWrapColorNote | wrapper.IWrapArc | wrapper.IWrapChain,
   ) => {
      const data = preparePosition(object);
      applyAngle(data, object, mod, version);
      data[PrecalculateKey.COLOR] = colorFor(object);
      return data;
   };
   const colorNotes = difficulty.colorNotes.map((note) =>
      prepareObject(note, 'note', prepareSaber(note)),
   );
   const bombNotes = difficulty.bombNotes.map((note) =>
      prepareObject(note, 'bomb', preparePosition(note)),
   );
   const obstacles = difficulty.obstacles.map((obstacle) =>
      prepareObject(obstacle, 'obstacle', preparePosition(obstacle)),
   );
   const notesByTime = new Map<number, PreparedColorNote[]>();
   for (const { time, tailTime } of difficulty.arcs) {
      if (!notesByTime.has(time)) notesByTime.set(time, []);
      if (!notesByTime.has(tailTime)) notesByTime.set(tailTime, []);
   }
   if (notesByTime.size) {
      for (const note of colorNotes) notesByTime.get(note.time)?.push(note);
   }
   // Small beat buckets can be scanned directly. Only densely stacked beats need a spatial lookup.
   let denseBeats: Map<number, ArcNotesByPosition> | undefined;
   const attachNotes = (
      beat: number,
      color: number,
      position: Vector2,
      attached: PreparedColorNote[],
   ) => {
      const candidates = notesByTime.get(beat);
      if (!candidates || Number.isNaN(beat)) return;
      if (candidates.length > MAX_ARC_ENDPOINT_SCAN) {
         denseBeats ??= new Map();
         let byPosition = denseBeats.get(beat);
         if (!byPosition) {
            byPosition = indexArcNotes(candidates);
            denseBeats.set(beat, byPosition);
         }
         const matches = byPosition.get(color, position[0], position[1]);
         if (matches) for (const note of matches) attached.push(note);
         return;
      }
      for (const note of candidates) {
         if (note.color !== color) continue;
         const notePosition = precalculated(note)[PrecalculateKey.POSITION];
         if (notePosition[0] === position[0] && notePosition[1] === position[1])
            attached.push(note);
      }
   };
   const arcs = difficulty.arcs.map((n) => {
      const data = prepareSaber(n);
      data[PrecalculateKey.HEAD_NOTES] = [];
      data[PrecalculateKey.TAIL_NOTES] = [];
      data[PrecalculateKey.BEZIER_PATH] = [];
      const arc = prepareObject(n, 'arc', data);
      if (!(arc.tailTime < arc.time)) {
         const geometry = precalculated(arc);
         attachNotes(
            arc.time,
            arc.color,
            geometry[PrecalculateKey.POSITION],
            geometry[PrecalculateKey.HEAD_NOTES],
         );
         attachNotes(
            arc.tailTime,
            arc.color,
            geometry[PrecalculateKey.TAIL_POSITION],
            geometry[PrecalculateKey.TAIL_NOTES],
         );
      }
      applyBezier(arc);
      return arc;
   });
   const chains = difficulty.chains.map((chain) => {
      const data = prepareSaber(chain);
      data[PrecalculateKey.CHAIN_LINKS] = [];
      return prepareObject(chain, 'chain', data);
   });
   const event = <T extends wrapper.IWrapBaseObject>(n: T) =>
      prepareObject(n, 'event', applyTime(n));
   return Object.assign(difficulty, {
      colorNotes,
      bombNotes,
      obstacles,
      arcs,
      chains,
      bpmEvents: difficulty.bpmEvents.map(event),
      njsEvents: difficulty.njsEvents.map(event),
      rotationEvents: difficulty.rotationEvents.map(event),
   });
}

function prepareLightshow(
   lightshow: wrapper.IWrapBeatmap['lightshow'],
   timeProcessor: TimeProcessor,
): PreparedBeatmap['lightshow'] {
   const applyTime = applyTimeFn(timeProcessor);
   const event = <T extends wrapper.IWrapBaseObject>(n: T) =>
      prepareObject(n, 'event', applyTime(n));
   const group = <T extends wrapper.IWrapEventBoxGroup>(n: T): PreparedEventBoxGroup<T> => {
      const boxes = n.boxes.map((box) =>
         Object.assign(box, {
            events: box.events.map((e) =>
               prepareObject(e, 'event', {
                  [PrecalculateKey.SECOND_TIME]: timeProcessor.toRealTime(n.time + e.time),
                  [PrecalculateKey.BEAT_TIME]: timeProcessor.adjustTime(n.time + e.time),
               }),
            ),
         }),
      );
      // The generic bsmap group constraint erases each box's specific event subtype.
      // Every original event has just been finalized without changing its subtype.
      return Object.assign(event(n), { boxes }) as PreparedEventBoxGroup<T>;
   };
   return Object.assign(lightshow, {
      waypoints: lightshow.waypoints.map(event),
      basicEvents: lightshow.basicEvents.map(event),
      colorBoostEvents: lightshow.colorBoostEvents.map(event),
      lightColorEventBoxGroups: lightshow.lightColorEventBoxGroups.map(group),
      lightRotationEventBoxGroups: lightshow.lightRotationEventBoxGroups.map(group),
      lightTranslationEventBoxGroups: lightshow.lightTranslationEventBoxGroups.map(group),
      fxEventBoxGroups: lightshow.fxEventBoxGroups.map(group),
   });
}

function prepareObject<T extends object, K extends keyof PrecalculatedByKind>(
   object: T,
   kind: K,
   data: IPrecalculatedDraft,
) {
   // Callers supply a fresh draft; attach it without allocating and copying a second one.
   Object.defineProperty(object, 'precalculated', {
      value: data,
      enumerable: true,
      writable: true,
      configurable: true,
   });
   finishPrecalculated(object, kind);
   return object;
}

function applySnappedAngles(
   swingAnalysis: swing.ISwingAnalysis<PreparedColorNote | PreparedChain>,
) {
   for (const cont of swingAnalysis.container) {
      if (cont.data.length !== 2) {
         continue;
      }

      if (
         nearEqual(cont.data[0].time, cont.data[1].time) &&
         (cont.data[0].direction !== NoteDirection.ANY &&
         cont.data[1].direction !== NoteDirection.ANY
            ? resolveNoteAngle(cont.data[0].direction) ===
                 resolveNoteAngle(cont.data[1].direction) &&
              isNoteSwingableRaw(cont.data[0], cont.data[1], 30)
            : true)
      ) {
         const [pX, pY] = precalculated(cont.data[0])[PrecalculateKey.POSITION];
         const [qX, qY] = precalculated(cont.data[1])[PrecalculateKey.POSITION];
         const direction =
            resolveNoteAngle(cont.data[0].direction) || resolveNoteAngle(cont.data[1].direction);
         const angle1 = (Math.atan2(pY - qY, pX - qX) * 180) / Math.PI + 90;
         const angle2 = (Math.atan2(qY - pY, qX - pX) * 180) / Math.PI + 90;

         precalculated(cont.data[0])[PrecalculateKey.ANGLE] = precalculated(cont.data[1])[
            PrecalculateKey.ANGLE
         ] =
            lowestDifferenceMod(direction, angle1, 360) >
            lowestDifferenceMod(direction, angle2, 360)
               ? angle2
               : angle1;
         precalculated(cont.data[0])[PrecalculateKey.SNAPPED] = precalculated(cont.data[1])[
            PrecalculateKey.SNAPPED
         ] = true;
      }
   }
}

function decodeMappingCoordinate(position: number): number {
   if (position >= 1000) return position / 1000 - 1;
   if (position <= -1000) return position / 1000 + 1;
   return position;
}

function applyPosition(
   data: IPrecalculatedDraft,
   object: wrapper.IWrapGridObject & Partial<wrapper.IWrapBaseSlider>,
   mod?: { [key in ModRequirements]?: boolean },
   version?: number,
) {
   data[PrecalculateKey.POSITION] = resolveGridPosition(object);
   if (mod?.['Mapping Extensions']) {
      data[PrecalculateKey.POSITION] = [
         decodeMappingCoordinate(object.posX),
         decodeMappingCoordinate(object.posY),
      ];
   }
   if (mod?.['Noodle Extensions']) {
      switch (version) {
         case 2:
            if (isVector2(object.customData._position)) {
               data[PrecalculateKey.POSITION] = object.customData._position;
            }
            break;
         case 3:
            if (isVector2(object.customData.coordinates)) {
               data[PrecalculateKey.POSITION] = object.customData.coordinates;
            }
            break;
      }
   }
   if (typeof object.tailPosX === 'number' && typeof object.tailPosY === 'number') {
      data[PrecalculateKey.TAIL_POSITION] = [object.tailPosX, object.tailPosY];
      if (mod?.['Mapping Extensions']) {
         data[PrecalculateKey.TAIL_POSITION] = [
            decodeMappingCoordinate(object.tailPosX),
            decodeMappingCoordinate(object.tailPosY),
         ];
      }
      if (mod?.['Noodle Extensions']) {
         switch (version) {
            case 3:
               if (isVector2(object.customData.tailCoordinates)) {
                  data[PrecalculateKey.TAIL_POSITION] = object.customData.tailCoordinates;
               }
               break;
         }
      }
   }
}

function applyAngle(
   data: IPrecalculatedDraft,
   object: wrapper.IWrapBaseNote & { angleOffset?: number } & Partial<wrapper.IWrapArc>,
   mod?: { [key in ModRequirements]?: boolean },
   version?: number,
) {
   data[PrecalculateKey.ANGLE] = resolveNoteAngle(object.direction) + -(object.angleOffset || 0);
   data[PrecalculateKey.SNAPPED] = false;
   if (object.direction === NoteDirection.ANY) {
      data[PrecalculateKey.ANGLE] += 180;
   }
   if (mod?.['Mapping Extensions']) {
      data[PrecalculateKey.ANGLE] =
         object.direction >= 1000 && object.direction <= 1360
            ? 1360 - object.direction
            : object.direction >= 2000 && object.direction <= 2360
              ? 2360 - object.direction
              : data[PrecalculateKey.ANGLE];
   }
   if (mod?.['Noodle Extensions']) {
      switch (version) {
         case 2:
            if (object.customData._cutDirection) {
               data[PrecalculateKey.ANGLE] = object.customData._cutDirection;
            }
            break;
      }
   }
   if (typeof object.tailDirection === 'number') {
      data[PrecalculateKey.TAIL_ANGLE] = resolveNoteAngle(object.tailDirection);
      if (object.tailDirection === NoteDirection.ANY) {
         data[PrecalculateKey.TAIL_ANGLE] += 180;
      }
      if (mod?.['Mapping Extensions']) {
         data[PrecalculateKey.TAIL_ANGLE] =
            object.tailDirection >= 1000 && object.tailDirection <= 1360
               ? 1360 - object.tailDirection
               : data[PrecalculateKey.TAIL_ANGLE];
      }
   }
}

function applyTimeFn(timeProcessor: TimeProcessor) {
   return function (object: wrapper.IWrapBaseObject) {
      const startSecondTime = timeProcessor.toRealTime(object.time);
      const data: IPrecalculatedDraft = {
         [PrecalculateKey.SECOND_TIME]: startSecondTime,
         [PrecalculateKey.BEAT_TIME]: timeProcessor.adjustTime(object.time),
      };
      if ('tailTime' in object) {
         data[PrecalculateKey.TAIL_SECOND_TIME] = timeProcessor.toRealTime(
            object.tailTime as number,
         );
         data[PrecalculateKey.TAIL_BEAT_TIME] = timeProcessor.adjustTime(object.tailTime as number);
      }
      if ('duration' in object) {
         data[PrecalculateKey.DURATION_SECOND_TIME] =
            timeProcessor.toRealTime(object.time + (object.duration as number)) - startSecondTime;
         data[PrecalculateKey.DURATION_BEAT_TIME] = object.duration as number;
      }
      return data;
   };
}

function colorForNote({ colorLeft, colorRight }: PreparationInputs, version?: number) {
   return function (object: wrapper.IWrapBaseNote) {
      let color = null;
      switch (version) {
         case 2:
            color = object.customData._color;
            break;
         case 3:
            color = object.customData.color;
            break;
      }
      return color == null
         ? object.color === NoteColor.RED
            ? colorLeft
            : colorRight
         : colorFrom(color);
   };
}

function cubicCoordinate(start: number, first: number, second: number, end: number, t: number) {
   const initial = lerp(t, start, first);
   const middle = lerp(t, first, second);
   const final = lerp(t, second, end);
   return lerp(t, lerp(t, initial, middle), lerp(t, middle, final));
}

function applyBezier(arc: PreparedArc) {
   const RESOLUTION = 15;
   const result: Vector3[] = Array(RESOLUTION + 1);
   const data = precalculated(arc);
   const startTime = data[PrecalculateKey.SECOND_TIME];
   const segments = getArcPathSegments(arc);
   const segmentSize = Math.ceil(RESOLUTION / segments.length);
   for (const [segmentIndex, [start, first, second, end]] of segments.entries()) {
      for (let i = 0; i < segmentSize; i++) {
         const t = i / segmentSize;
         result[segmentIndex * segmentSize + i] = [
            cubicCoordinate(start[0], first[0], second[0], end[0], t),
            cubicCoordinate(start[1], first[1], second[1], end[1], t),
            cubicCoordinate(start[2], first[2], second[2], end[2], t) + startTime,
         ];
      }
   }
   const end = segments.at(-1)![3];
   result[RESOLUTION] = [end[0], end[1], end[2] + startTime];

   data[PrecalculateKey.BEZIER_PATH] = result;
}

/**
 * Creates fresh prepared links for a prepared chain and replaces its cached link array.
 * Links retain their parent chain, own their metadata, and have empty customData.
 * Times use real seconds and adjusted beats, as defined by the supplied time processor.
 */
export function createChainLinks(chain: PreparedChain, timeProcessor: TimeProcessor): IChainLink[] {
   const p2: Vector2 = vectorSub(
      precalculated(chain)[PrecalculateKey.TAIL_POSITION],
      precalculated(chain)[PrecalculateKey.POSITION],
   );

   const mag = vectorMagnitude(p2);
   const f = degToRad(precalculated(chain)[PrecalculateKey.ANGLE] - 90);
   const p1: Vector2 = [Math.cos(f) * mag * 0.5, Math.sin(f) * mag * 0.5];

   const result: IChainLink[] = [];
   for (let index = 1; index < chain.sliceCount; index++) {
      const alpha = index / (chain.sliceCount - 1);
      const t = alpha * chain.squish;
      const n = 1 - t;
      const head = precalculated(chain)[PrecalculateKey.POSITION];
      const pos: Vector2 = [
         head[0] + 2 * n * t * p1[0] + t * t * p2[0],
         head[1] + 2 * n * t * p1[1] + t * t * p2[1],
      ];
      const tangent: Vector2 = [
         2 * n * p1[0] + 2 * t * (p2[0] - p1[0]),
         2 * n * p1[1] + 2 * t * (p2[1] - p1[1]),
      ];
      const linkTime = lerp(alpha, chain.time, chain.tailTime);
      const link = {
         time: linkTime,
         color: chain.color,
         posX: pos[0],
         posY: pos[1],
         direction: chain.direction,
         laneRotation: chain.laneRotation,
         chain: chain,
         customData: {},
      };
      const data = resetPrecalculated(link);
      data[PrecalculateKey.SECOND_TIME] = timeProcessor.toRealTime(linkTime);
      data[PrecalculateKey.BEAT_TIME] = timeProcessor.adjustTime(linkTime);
      data[PrecalculateKey.POSITION] = pos;
      data[PrecalculateKey.ANGLE] = mod(radToDeg(Math.atan2(tangent[1], tangent[0])), 360);
      finishPrecalculated(link, 'link');
      result.push(link);
   }
   precalculated(chain)[PrecalculateKey.CHAIN_LINKS] = result;
   return result;
}
