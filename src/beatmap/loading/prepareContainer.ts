import {
   ColorScheme,
   colorFrom,
   EnvironmentName,
   EnvironmentSchemeName,
   type InferBeatmapSerial,
   isInteractiveObstacle,
   lowestDifferenceMod,
   nearEqual,
   NoteColor,
   NoteDirection,
   NoteJumpSpeed,
   resolveNoteAngle,
   TimeProcessor,
   type wrapper,
} from 'bsmap';
import * as stats from 'bsmap/extensions/stats';
import * as swing from 'bsmap/extensions/swing';
import type { IBeatmapAudio, IBeatmapContainer } from '../container.ts';
import { isRecord } from '../../utils.ts';
import { isNoteSwingableRaw } from '../objects.ts';
import {
   PrecalculateKey,
   precalculated,
   type PreparedBeatmap,
   type PreparedColorNote,
   type PreparedChain,
} from '../precalculate.ts';
import { calculatePreparedScore } from '../score.ts';
import { indexTimingForBatch } from '../timingIndex.ts';
import {
   getNoteContainer,
   precalculateObjects,
   prepareObject,
   prepareLoadedObject,
} from './prepareObjects.ts';
import { PREPARATION_LIMITS } from './resourceLimits.ts';

type SerializedDifficulty = InferBeatmapSerial<'difficulty'>;

export type PreparationInputs = ReturnType<typeof resolvePreparationInputs>;

export function readRequirements(value: unknown): readonly string[] | null {
   if (value === undefined) return [];
   return Array.isArray(value) && value.every((entry) => typeof entry === 'string') ? value : null;
}

function resolveColor(
   fallback: Parameters<typeof colorFrom>[0],
   ...candidates: (Parameters<typeof colorFrom>[0] | undefined)[]
) {
   for (const candidate of candidates) {
      if (candidate == null) continue;
      try {
         const color = colorFrom(candidate);
         if (color.every(Number.isFinite)) return color;
      } catch {
         // An unusable optional color leaves the next source available.
      }
   }
   return colorFrom(fallback);
}

export function resolvePreparationInputs(
   info: wrapper.IWrapInfo,
   mapInfo: wrapper.IWrapInfoBeatmap,
   requirements: readonly string[] | null,
) {
   const colorScheme = info.colorSchemes[mapInfo.colorSchemeId];
   const indexedEnvironment = info.environmentNames[mapInfo.environmentId];
   const defaultColors =
      ColorScheme[
         Object.hasOwn(EnvironmentSchemeName, indexedEnvironment)
            ? EnvironmentSchemeName[indexedEnvironment]
            : 'The First'
      ];
   const selectedEnvironment =
      indexedEnvironment ||
      (mapInfo.characteristic === '360Degree' || mapInfo.characteristic === '90Degree'
         ? info.environmentBase.allDirections
         : info.environmentBase.normal) ||
      'DefaultEnvironment';
   const originalEnvironment =
      typeof selectedEnvironment === 'string' ? selectedEnvironment : 'DefaultEnvironment';
   const editorOffset = mapInfo.customData?._editorOffset ?? 0;
   const fallbackNjs = Object.hasOwn(NoteJumpSpeed.FallbackNJS, mapInfo.difficulty)
      ? NoteJumpSpeed.FallbackNJS[mapInfo.difficulty]
      : 0;
   // This is also consumed by preparation itself: cache equivalence must include
   // every per-entry input, not a separate list that can drift from preparation.
   return {
      characteristic: mapInfo.characteristic,
      difficulty: mapInfo.difficulty,
      editorOffset: Number.isFinite(editorOffset) ? editorOffset : 0,
      njs: (Number.isFinite(mapInfo.njs) && mapInfo.njs) || fallbackNjs,
      njsOffset: Number.isFinite(mapInfo.njsOffset) ? mapInfo.njsOffset : 0,
      colorLeft: resolveColor(
         ColorScheme['The First']._colorLeft!,
         mapInfo.customData?._colorLeft,
         colorScheme?.saberLeftColor,
         defaultColors._colorLeft,
      ),
      colorRight: resolveColor(
         ColorScheme['The First']._colorRight!,
         mapInfo.customData?._colorRight,
         colorScheme?.saberRightColor,
         defaultColors._colorRight,
      ),
      // Legacy names such as Origins have no current lighting definition.
      environment: EnvironmentName.includes(originalEnvironment)
         ? originalEnvironment
         : 'DefaultEnvironment',
      originalEnvironment,
      mod: {
         'Mapping Extensions': !!requirements?.includes('Mapping Extensions'),
         'Noodle Extensions': !!requirements?.includes('Noodle Extensions'),
      },
   };
}

export function serializedSchemaVersion(
   difficulty: SerializedDifficulty | null | undefined,
): string | null {
   if (!difficulty) return null;
   if ('_version' in difficulty && typeof difficulty._version === 'string')
      return difficulty._version;
   if ('version' in difficulty && typeof difficulty.version === 'string') return difficulty.version;
   return null;
}

function editorBpmChanges(value: unknown): { b: number; m: number; p: number; o: number }[] {
   if (!Array.isArray(value)) return [];
   return value.flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const b = entry.time ?? entry._time ?? entry.b;
      const m = entry.BPM ?? entry._BPM ?? entry._bpm ?? entry.bpm ?? entry.m;
      if (
         typeof b !== 'number' ||
         !Number.isFinite(b) ||
         typeof m !== 'number' ||
         !Number.isFinite(m) ||
         m <= 0
      )
         return [];
      const p = entry.beatsPerBar ?? entry._beatsPerBar ?? entry.p;
      const o = entry.metronomeOffset ?? entry._metronomeOffset ?? entry.o;
      return [
         {
            b,
            m,
            p: typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : 4,
            o: typeof o === 'number' && Number.isFinite(o) ? o : 0,
         },
      ];
   });
}

function selectEditorBpmChanges(
   { customData }: wrapper.IWrapBeatmap['difficulty'],
   version: number,
) {
   switch (version) {
      case 1:
         return editorBpmChanges(customData._bpmChanges);
      case 2:
         return editorBpmChanges(customData._BPMChanges ?? customData._bpmChanges);
      case 3:
         return editorBpmChanges(customData.BPMChanges);
      default:
         return [];
   }
}

/** Inputs for preparing one difficulty and its loaded lightshow. */
export interface ICreateBeatmapContainerOptions {
   /** Map metadata, including base BPM and environment settings. */
   readonly info: wrapper.IWrapInfo;
   /** Difficulty entry that supplies the preparation context. */
   readonly infoBeatmap: wrapper.IWrapInfoBeatmap;
   /** Loaded difficulty and lightshow wrappers; preparation mutates this graph. */
   readonly beatmap: wrapper.IWrapBeatmap;
   /** Serialized difficulty used to read the schema version when no override is supplied. */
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
export function createBeatmapContainer(options: ICreateBeatmapContainerOptions): IBeatmapContainer {
   assertUsableBaseBpm(options.info.audio.bpm);
   const requirements = readRequirements(options.infoBeatmap.customData._requirements);
   return prepareBeatmapContainer(
      options,
      resolvePreparationInputs(options.info, options.infoBeatmap, requirements),
      requirements,
      { ...PREPARATION_LIMITS },
      prepareObject,
   );
}

interface IPreparationBudget {
   chainLinks: number;
   swingSeconds: number;
}

export function assertUsableBaseBpm(bpm: number): void {
   if (!Number.isFinite(bpm) || bpm <= 0) {
      throw new Error('Map analysis requires a positive base BPM.');
   }
}

function hasSaberColor(object: { color: number }): boolean {
   return object.color === NoteColor.RED || object.color === NoteColor.BLUE;
}

function analysisOrder<
   T extends { time: number; precalculated: { [PrecalculateKey.SECOND_TIME]: number } },
>(source: T[], usable?: (object: T) => boolean): T[] {
   let filtered: T[] | undefined;
   let ordered = true;
   let lastBeat = -Infinity;
   for (let index = 0; index < source.length; index++) {
      const object = source[index];
      if (
         !Number.isFinite(object.time) ||
         !Number.isFinite(precalculated(object)[PrecalculateKey.SECOND_TIME]) ||
         (usable && !usable(object))
      ) {
         filtered ??= source.slice(0, index);
         continue;
      }
      if (object.time < lastBeat) ordered = false;
      lastBeat = object.time;
      filtered?.push(object);
   }
   const values = filtered ?? source;
   return ordered ? values : values.toSorted((a, b) => a.time - b.time);
}

function createTimeProcessor(
   { info, beatmap, version, audioInfo }: ICreateBeatmapContainerOptions,
   editorOffset: number,
): TimeProcessor {
   const timeProcessor = TimeProcessor.create(info.audio.bpm, [], editorOffset);
   // Legacy custom data stretches the editor timeline only.
   timeProcessor.change = selectEditorBpmChanges(beatmap.difficulty, version);
   if (version === 2 || version === 3) {
      // bsmap normalizes native BPM events separately from editor custom data.
      timeProcessor.timescale = beatmap.difficulty.bpmEvents.map(({ time, bpm }) => ({
         b: time,
         m: bpm,
      }));
   }
   if (version === 4 && audioInfo) {
      timeProcessor.timescale = audioInfo.bpm;
   }
   if (
      timeProcessor.timescale.some(
         ({ scale }) => scale === undefined || !Number.isFinite(scale) || scale <= 0,
      )
   ) {
      throw new Error('Difficulty has an invalid BPM scale.');
   }
   return timeProcessor;
}

function orderForAnalysis(
   difficulty: PreparedBeatmap['difficulty'],
): PreparedBeatmap['difficulty'] {
   return {
      ...difficulty,
      colorNotes: analysisOrder(difficulty.colorNotes, hasSaberColor),
      bombNotes: analysisOrder(difficulty.bombNotes),
      arcs: analysisOrder(difficulty.arcs, hasSaberColor),
      chains: analysisOrder(difficulty.chains, hasSaberColor),
      obstacles: analysisOrder(
         difficulty.obstacles,
         (obstacle) =>
            Number.isFinite(obstacle.time + obstacle.duration) &&
            Number.isFinite(precalculated(obstacle)[PrecalculateKey.DURATION_SECOND_TIME]),
      ),
      njsEvents: analysisOrder(difficulty.njsEvents),
   };
}

function findPlayableRange(
   difficulty: PreparedBeatmap['difficulty'],
   timeProcessor: TimeProcessor,
): IBeatmapContainer['playableRange'] {
   let first = Infinity;
   let last = -Infinity;
   for (const objects of [difficulty.colorNotes, difficulty.bombNotes, difficulty.chains]) {
      if (objects.length === 0) continue;
      first = Math.min(first, precalculated(objects[0])[PrecalculateKey.SECOND_TIME]);
      last = Math.max(
         last,
         precalculated(objects[objects.length - 1])[PrecalculateKey.SECOND_TIME],
      );
   }
   for (const obstacle of difficulty.obstacles) {
      if (!isInteractiveObstacle(obstacle)) continue;
      const start = precalculated(obstacle)[PrecalculateKey.SECOND_TIME];
      first = Math.min(first, start);
      last = Math.max(last, timeProcessor.toRealTime(obstacle.time + obstacle.duration), start);
   }
   return first === Infinity ? null : { first, last };
}

function checkPreparationBudget(
   chains: readonly PreparedChain[],
   lastPlayableSecond: number,
   timeProcessor: TimeProcessor,
   budget: IPreparationBudget,
): IPreparationBudget {
   // bsmap sizes its arrays from max(0, latest interactive beat) converted to seconds.
   const swingSeconds = Math.floor(
      Math.max(0, lastPlayableSecond, timeProcessor.toRealTime(0)) + 1,
   );
   if (!Number.isFinite(swingSeconds) || swingSeconds > budget.swingSeconds) {
      throw new Error(
         `Swing analysis exceeds the ${PREPARATION_LIMITS.swingSeconds} second map preparation budget.`,
      );
   }
   let chainLinks = 0;
   for (const chain of chains) {
      if (chain.sliceCount > 1) chainLinks += Math.ceil(chain.sliceCount) - 1;
   }
   if (chainLinks > budget.chainLinks) {
      throw new Error(
         `Chain expansion exceeds the ${PREPARATION_LIMITS.chainLinks} link map preparation budget.`,
      );
   }
   return { chainLinks, swingSeconds };
}

function analyzeSwings(
   orderedBeatmap: PreparedBeatmap,
   timeProcessor: TimeProcessor,
   inputs: PreparationInputs,
   playableRange: IBeatmapContainer['playableRange'],
): IBeatmapContainer['swingAnalysis'] {
   let swingAnalysis = swing.info(
      orderedBeatmap,
      timeProcessor,
      inputs.characteristic,
      inputs.difficulty,
   );
   // Remove this correction when bsmap's swing.info subtracts absolute timestamps
   // instead of converting a beat difference, which is incorrect with BPM changes or offsets.
   if (swingAnalysis.total.total !== 0) {
      const duration = playableRange ? playableRange.last - playableRange.first : 0;
      const withRate = (summary: typeof swingAnalysis.total) => ({
         ...summary,
         perSecond: duration > 0 ? summary.total / duration : 0,
      });
      swingAnalysis = {
         ...swingAnalysis,
         red: withRate(swingAnalysis.red),
         blue: withRate(swingAnalysis.blue),
         total: withRate(swingAnalysis.total),
      };
   }
   // bsmap's swing generator retains the supplied color note references.
   const preparedSwing = swingAnalysis as swing.ISwingAnalysis<PreparedColorNote>;
   applySnappedAngles(preparedSwing);

   return preparedSwing;
}

function applySnappedAngles(
   swingAnalysis: swing.ISwingAnalysis<PreparedColorNote | PreparedChain>,
) {
   for (const { data: notes } of swingAnalysis.container) {
      if (notes.length !== 2) continue;
      const [first, second] = notes;
      if (!nearEqual(first.time, second.time)) continue;
      const firstDirection = resolveNoteAngle(first.direction);
      const secondDirection = resolveNoteAngle(second.direction);
      if (
         first.direction !== NoteDirection.ANY &&
         second.direction !== NoteDirection.ANY &&
         (firstDirection !== secondDirection || !isNoteSwingableRaw(first, second, 30))
      )
         continue;

      const firstData = precalculated(first);
      const secondData = precalculated(second);
      const [pX, pY] = firstData[PrecalculateKey.POSITION];
      const [qX, qY] = secondData[PrecalculateKey.POSITION];
      const direction = firstDirection || secondDirection;
      const angle1 = (Math.atan2(pY - qY, pX - qX) * 180) / Math.PI + 90;
      const angle2 = (Math.atan2(qY - pY, qX - pX) * 180) / Math.PI + 90;
      firstData[PrecalculateKey.ANGLE] = secondData[PrecalculateKey.ANGLE] =
         lowestDifferenceMod(direction, angle1, 360) > lowestDifferenceMod(direction, angle2, 360)
            ? angle2
            : angle1;
      firstData[PrecalculateKey.SNAPPED] = secondData[PrecalculateKey.SNAPPED] = true;
   }
}

function scorableBeatmap(beatmap: PreparedBeatmap): PreparedBeatmap {
   const { difficulty } = beatmap;
   if (difficulty.chains.every((chain) => Number.isInteger(chain.sliceCount))) return beatmap;
   // Keep malformed chains available to checks, but exclude them from score calculation.
   const chains = difficulty.chains.filter((chain) => Number.isInteger(chain.sliceCount));
   return { ...beatmap, difficulty: { ...difficulty, chains } };
}

function countObjects(
   { lightshow, difficulty }: wrapper.IWrapBeatmap,
   env: EnvironmentName,
   version: number,
): IBeatmapContainer['stats'] {
   return {
      basicEvents: stats.countEvent(
         lightshow.basicEvents,
         lightshow.colorBoostEvents,
         env,
         version,
      ),
      lightColorEventBoxGroups: stats.countEbg(lightshow.lightColorEventBoxGroups, env),
      lightRotationEventBoxGroups: stats.countEbg(lightshow.lightRotationEventBoxGroups, env),
      lightTranslationEventBoxGroups: stats.countEbg(lightshow.lightTranslationEventBoxGroups, env),
      fxEventBoxGroups: stats.countEbg(lightshow.fxEventBoxGroups, env),
      notes: stats.countNote(difficulty.colorNotes),
      bombs: stats.countBomb(difficulty.bombNotes),
      arcs: stats.countNote(difficulty.arcs),
      chains: stats.countNote(difficulty.chains),
      obstacles: stats.countObstacle(difficulty.obstacles),
   };
}

export function prepareBeatmapContainer(
   options: ICreateBeatmapContainerOptions,
   inputs: PreparationInputs,
   requirements: readonly string[] | null,
   budget: IPreparationBudget,
   prepare: typeof prepareObject = prepareLoadedObject,
): IBeatmapContainer {
   const { infoBeatmap, beatmap, version, jsonDifficulty, schemaVersion } = options;
   const resolvedSchemaVersion =
      schemaVersion ?? serializedSchemaVersion(jsonDifficulty) ?? 'Unknown';
   const timeProcessor = createTimeProcessor(options, inputs.editorOffset);
   const stopIndexingTiming = indexTimingForBatch(timeProcessor);
   try {
      const { prepared: preparedBeatmap, analysis } = precalculateObjects(
         inputs,
         beatmap,
         timeProcessor,
         version,
         prepare,
      );
      // Checks still need the source order and invalid objects. Use a separate view for analysis.
      const orderedDifficulty = orderForAnalysis(analysis);
      const orderedBeatmap = { ...preparedBeatmap, difficulty: orderedDifficulty };
      const playableRange = findPlayableRange(orderedDifficulty, timeProcessor);
      const cost = checkPreparationBudget(
         orderedDifficulty.chains,
         playableRange?.last ?? -Infinity,
         timeProcessor,
         budget,
      );
      const swingAnalysis = analyzeSwings(orderedBeatmap, timeProcessor, inputs, playableRange);
      const container: IBeatmapContainer = {
         info: infoBeatmap,
         environment: inputs.environment,
         originalEnvironment: inputs.originalEnvironment,
         requirements,
         saberColors: [inputs.colorLeft, inputs.colorRight],
         timeProcessor,
         njs: new NoteJumpSpeed(timeProcessor.bpm, inputs.njs, inputs.njsOffset),
         data: preparedBeatmap,
         orderedDifficulty,
         playableRange,
         noteContainer: getNoteContainer(orderedBeatmap, timeProcessor),
         swingAnalysis,
         score: calculatePreparedScore(scorableBeatmap(orderedBeatmap)),
         stats: countObjects(beatmap, inputs.environment, version),
         rawVersion: version as IBeatmapContainer['rawVersion'],
         schemaVersion: resolvedSchemaVersion,
      };

      // A skipped difficulty must leave the archive budget available to later entries.
      budget.chainLinks -= cost.chainLinks;
      budget.swingSeconds -= cost.swingSeconds;
      return container;
   } finally {
      stopIndexingTiming?.();
   }
}
