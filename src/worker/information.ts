import {
   ColorScheme,
   ColorSchemeRename,
   CustomColorRename,
   EnvironmentSchemeName,
   minToHhmmss,
   round,
   secToMmss,
   type wrapper,
} from 'bsmap';
import { EnvironmentRename } from 'bsmap/environment';
import * as renamer from 'bsmap/extensions/renamer';
import { indexTimingForBatch } from '../beatmap/timingIndex.ts';
import type { IPreparedMap } from '../beatmap/loading/prepare.ts';
import { isRecord } from '../utils.ts';
import type {
   IInformationData,
   IInformationRequest,
   IInformationRow,
   IInformationSummary,
} from '../types/information.ts';

interface IColorValues {
   readonly values: string[];
   readonly colors: string[];
}

const environmentFields = new Set([
   'id',
   '_id',
   'geometry',
   '_geometry',
   'lookupMethod',
   '_lookupMethod',
]);
const eventFields = new Set(['_duration', '_easing', '_track', 'duration', 'easing', 'track']);

function abbreviateFields(
   source: object,
   abbreviations: Readonly<Record<string, string>>,
   excluded: ReadonlySet<string>,
): string {
   let fields = '';
   for (const [key, value] of Object.entries(source)) {
      if (value != null && !excluded.has(key)) fields += abbreviations[key] ?? key;
   }
   return fields;
}

interface IEditor {
   readonly version?: string;
}

function recordList(value: unknown): Record<string, unknown>[] {
   return Array.isArray(value) ? value.filter(isRecord) : [];
}

function environmentLabel(name: string): string {
   return Object.hasOwn(EnvironmentRename, name)
      ? EnvironmentRename[name as keyof typeof EnvironmentRename]
      : `Unknown (${name})`;
}

function strings(input: unknown): string[] {
   return Array.isArray(input)
      ? input.filter((item): item is string => typeof item === 'string')
      : [];
}

function colorComponentHex(value: number): string {
   return Math.round(Math.max(0, Math.min(255, value <= 1 ? value * 255 : value)))
      .toString(16)
      .padStart(2, '0');
}

function colorHex(color: unknown): string | null {
   if (typeof color === 'string') {
      const normalized = color.trim();
      if (!/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(normalized)) return null;
      return normalized.length === 7 ? `${normalized.toLowerCase()}ff` : normalized.toLowerCase();
   }
   let values: unknown[];
   let alpha: unknown;
   if (Array.isArray(color)) {
      values = color.slice(0, 3);
      alpha = color[3] ?? 1;
   } else if (typeof color === 'object' && color !== null) {
      const { r, g, b, a = 1 } = color as Record<string, unknown>;
      values = [r, g, b];
      alpha = a;
   } else return null;
   if (
      values.length < 3 ||
      !values.every(
         (value): value is number => typeof value === 'number' && Number.isFinite(value),
      ) ||
      typeof alpha !== 'number' ||
      !Number.isFinite(alpha)
   )
      return null;
   return `#${values.map(colorComponentHex).join('')}${colorComponentHex(alpha)}`;
}

function namedColors(
   source: object | undefined,
   names: Readonly<Record<string, string>>,
): IColorValues {
   const values: string[] = [];
   const colors: string[] = [];
   for (const [key, color] of Object.entries(source ?? {})) {
      const hex = colorHex(color);
      if (hex && names[key]) {
         values.push(`${hex} -- ${names[key]}`);
         colors.push(hex);
      }
   }
   return { values, colors };
}

const customColorKeys = [
   '_colorLeft',
   '_colorRight',
   '_envColorLeft',
   '_envColorRight',
   '_envColorWhite',
   '_envColorLeftBoost',
   '_envColorRightBoost',
   '_envColorWhiteBoost',
   '_obstacleColor',
] as const;

function customColors(
   custom: wrapper.IWrapInfoBeatmap['customData'],
   environment: string | undefined,
): IColorValues {
   if (!customColorKeys.some((key) => custom[key])) return { values: [], colors: [] };
   const schemeName = EnvironmentSchemeName[
      (environment ?? 'DefaultEnvironment') as keyof typeof EnvironmentSchemeName
   ] as keyof typeof ColorScheme | undefined;
   const scheme = schemeName ? ColorScheme[schemeName] : undefined;
   const colors = {} as Record<(typeof customColorKeys)[number], string | null>;
   for (const key of customColorKeys)
      colors[key] = colorHex(custom[key]) ?? colorHex(scheme?.[key]);
   const hasNote = !!(custom._colorLeft || custom._colorRight);
   const hasEvent = !!(custom._envColorLeft || custom._envColorRight);
   const hasBoost = !!(custom._envColorLeftBoost || custom._envColorRightBoost);
   for (const side of ['Left', 'Right'] as const) {
      const note = `_color${side}` as const;
      const event = `_envColor${side}` as const;
      const boost = `${event}Boost` as const;
      if (!custom[event] && custom[note]) colors[event] = colorHex(custom[note]);
      if (hasBoost) colors[boost] ??= colors[event];
      if (!hasNote) colors[note] = null;
      if (!hasEvent) colors[event] = hasNote ? colors[note] : null;
   }
   if (!custom._obstacleColor) colors._obstacleColor = null;
   return namedColors(colors, CustomColorRename as Record<string, string>);
}

function summaryField(id: string, label: string, value: string) {
   return { id, label, values: [{ value }] };
}

export function createInformationSummary(prepared: IPreparedMap): IInformationSummary {
   const info = prepared.info;
   const mappers = [...new Set(info.difficulties.flatMap((item) => item.authors.mappers))];
   const lighters = [...new Set(info.difficulties.flatMap((item) => item.authors.lighters))];
   const environments = [
      ...new Set(
         [
            info.environmentBase.normal,
            info.environmentBase.allDirections,
            ...info.difficulties.map((item) => info.environmentNames[item.environmentId]),
         ].filter(
            (value): value is NonNullable<typeof value> =>
               typeof value === 'string' && value.length > 0,
         ),
      ),
   ];
   const editor = info.customData._editors as Record<string, IEditor | string> | undefined;
   const last = typeof editor?._lastEditedBy === 'string' ? editor._lastEditedBy : null;
   const author = `${mappers.join(', ')}${lighters.length ? ` and lit by ${lighters.join(', ')}` : ''}`;
   const environmentNames = environments.map(environmentLabel).join(', ');
   const editorName = last
      ? `Last edited on ${last}${typeof editor?.[last] === 'object' && editor[last] ? ` v${editor[last].version ?? ''}` : ''}`
      : null;
   return {
      fields: [
         summaryField(
            'info__info-version',
            'Info version',
            prepared.serializedInfoVersion ?? String(info.version),
         ),
         {
            id: 'preview',
            label: 'Preview',
            values: [
               { label: 'Start', value: `${info.audio.previewStartTime}s` },
               { label: 'Duration', value: `${info.audio.previewDuration}s` },
            ],
         },
         summaryField('audio-file', 'Audio file', info.audio.filename),
         summaryField('cover-file', 'Cover image', info.coverImageFilename),
         summaryField('level-author', 'Level author', author),
         summaryField('environment', 'Environment', environmentNames),
         summaryField('editor', 'Editor', editorName ?? ''),
      ].flatMap((field) => {
         const values = field.values.filter(
            (value) => typeof value.value === 'string' && value.value.trim() !== '',
         );
         return values.length ? [{ ...field, values }] : [];
      }),
   };
}

export function createInformationRows(
   prepared: IPreparedMap,
   request: IInformationRequest,
): readonly IInformationRow[] {
   const selected = prepared.beatmaps.find(
      (beatmap) =>
         beatmap.info.characteristic === request.characteristic &&
         beatmap.info.difficulty === request.difficulty,
   );
   if (!selected)
      throw new Error('Select a loaded characteristic and difficulty before viewing information.');
   const stopIndexingTiming = indexTimingForBatch(selected.timeProcessor);
   try {
      return createSelectedInformationRows(prepared, selected, request);
   } finally {
      stopIndexingTiming?.();
   }
}

const paginated = { paginate: true };

const customTextRows = [
   ['requirements', 'Requirements'],
   ['suggestions', 'Suggestions'],
   ['information', 'Information'],
   ['warnings', 'Warnings'],
] as const;

function informationRow(
   name: string,
   label: string,
   values: readonly string[],
   options?: Pick<IInformationRow, 'colors' | 'paginate'>,
): IInformationRow {
   return { id: `info__${name}`, label, values, ...options };
}

function pointDescription(name: unknown, points: unknown): string[] {
   return typeof name === 'string' && Array.isArray(points)
      ? [`${name} -- ${points.length} point(s)`]
      : [];
}

type ISelectedBeatmap = IPreparedMap['beatmaps'][number];
type IDifficultyCustomData = ISelectedBeatmap['data']['difficulty']['customData'];

interface IBeatFormatting {
   readonly formatTiming: (adjustedBeat: number, beat: number) => string;
   readonly formatBeat: (beat: number) => string;
}

function createBeatFormatting(
   time: ISelectedBeatmap['timeProcessor'],
   rounding: number,
): IBeatFormatting {
   const formatTiming = (adjustedBeat: number, beat: number): string =>
      `${round(adjustedBeat, rounding)} | ${secToMmss(time.toRealTime(beat))}`;
   let lastBeat: number | undefined;
   let lastTime = '';
   const formatBeat = (beat: number): string => {
      if (beat !== lastBeat || lastBeat === undefined) {
         lastTime = formatTiming(time.adjustTime(beat), beat);
         lastBeat = beat;
      }
      return lastTime;
   };
   return { formatTiming, formatBeat };
}

function bookmarkValues(
   difficulty: IDifficultyCustomData,
   formatBeat: IBeatFormatting['formatBeat'],
): IColorValues {
   const modern = Array.isArray(difficulty.bookmarks);
   const values: string[] = [];
   const colors: string[] = [];
   for (const entry of recordList(modern ? difficulty.bookmarks : difficulty._bookmarks)) {
      const beat = modern ? entry.b : entry._time;
      const name = modern ? entry.n : entry._name;
      if (typeof beat !== 'number' || !Number.isFinite(beat) || typeof name !== 'string') continue;
      values.push(`${formatBeat(beat)} -- ${name !== '' ? name : '**EMPTY NAME**'}`);
      colors.push(colorHex(modern ? entry.c : entry._color) ?? '#333333ff');
   }
   return { values, colors };
}

function averageBpm(
   time: ISelectedBeatmap['timeProcessor'],
   duration: number | null,
   rounding: number,
): string {
   if (time.timescale.length === 0) return String(round(time.bpm, rounding));
   if (duration == null || !Number.isFinite(duration) || duration <= 0) return 'N/A';
   const average = (60 * (time.toBeatTime(duration) - time.toBeatTime(0))) / duration;
   return Number.isFinite(average) && average > 0 ? String(round(average, rounding)) : 'N/A';
}

function customEventValues(
   difficulty: IDifficultyCustomData,
   formatBeat: IBeatFormatting['formatBeat'],
): string[] {
   const modern = Array.isArray(difficulty.customEvents);
   const values: string[] = [];
   for (const entry of recordList(modern ? difficulty.customEvents : difficulty._customEvents)) {
      const beat = modern ? entry.b : entry._time;
      const type = modern ? entry.t : entry._type;
      const data = modern ? entry.d : entry._data;
      if (
         typeof beat !== 'number' ||
         !Number.isFinite(beat) ||
         typeof type !== 'string' ||
         !isRecord(data)
      )
         continue;
      const fields = abbreviateFields(data, renamer.NEDataAbbreviation, eventFields);
      const value = 'track' in data ? data.track : '_track' in data ? data._track : null;
      const track = typeof value === 'string' ? value : strings(value).join(', ');
      values.push(`${formatBeat(beat)} -- ${type} -> [${fields}]${track ? `(${track})` : ''}`);
   }
   return values;
}

function environmentEnhancementValues(difficulty: IDifficultyCustomData): string[] {
   const modern = Array.isArray(difficulty.environment);
   const values: string[] = [];
   for (const entry of recordList(modern ? difficulty.environment : difficulty._environment)) {
      const id = modern ? entry.id : entry._id;
      const geometry = modern ? entry.geometry : entry._geometry;
      const lookupMethod = modern ? entry.lookupMethod : entry._lookupMethod;
      const track = modern ? entry.track : entry._track;
      const shape = isRecord(geometry) ? geometry : undefined;
      if (!shape && (typeof id !== 'string' || !id)) continue;
      const suffix = typeof track === 'string' && track ? `(${track})` : '';
      const fields = abbreviateFields(
         entry,
         renamer.ChromaEnvironmentAbbreviation,
         environmentFields,
      );
      const method = shape ? 'Geometry' : lookupMethod;
      const target = shape ? (shape.type ?? shape._type) : id;
      values.push(
         `${typeof method === 'string' ? method : 'Unknown'} [${fields}]${suffix} -> ${typeof target === 'string' ? target : 'Unknown'}`,
      );
   }
   return values;
}

function pointDefinitionValues(difficulty: IDifficultyCustomData): string[] {
   const legacy = difficulty._pointDefinitions;
   if (Array.isArray(legacy)) {
      return recordList(legacy).flatMap((point) => pointDescription(point._name, point._points));
   }
   if (!isRecord(difficulty.pointDefinitions)) return [];
   return Object.entries(difficulty.pointDefinitions).flatMap(([name, point]) =>
      pointDescription(name, point),
   );
}

function playTimeValue(range: ISelectedBeatmap['playableRange'], duration: number | null): string {
   if (!range) return 'N/A';
   const playTime = `${secToMmss(range.first)} to ${secToMmss(range.last)}`;
   return duration
      ? `${playTime} -- [ ${secToMmss(range.last - range.first)} / ${secToMmss(duration)} ]`
      : playTime;
}

function createSelectedInformationRows(
   prepared: IPreparedMap,
   selected: ISelectedBeatmap,
   request: IInformationRequest,
): readonly IInformationRow[] {
   const custom = selected.info.customData;
   const difficulty = selected.data.difficulty.customData;
   const formatting = createBeatFormatting(selected.timeProcessor, request.rounding);
   const bookmarks = bookmarkValues(difficulty, formatting.formatBeat);
   const time = selected.timeProcessor;
   const changes = time.timescale.map(
      ({ time: beat, bpm }) => `${formatting.formatTiming(beat, beat)} -- ${bpm}`,
   );
   const editorChanges = time.change.map(
      ({ newTime, time: beat, BPM }) => `${formatting.formatTiming(newTime, beat)} -- ${BPM}`,
   );
   const events = customEventValues(difficulty, formatting.formatBeat);
   const environments = environmentEnhancementValues(difficulty);
   const colors = namedColors(
      prepared.info.colorSchemes[selected.info.colorSchemeId],
      ColorSchemeRename,
   );
   const inheritedCustomColors = customColors(custom, selected.environment);
   const timeSpent = difficulty.time ?? difficulty._time;
   const playTime = playTimeValue(selected.playableRange, request.duration);
   const points = pointDefinitionValues(difficulty);
   return [
      informationRow(
         'version',
         'Version',
         selected.schemaVersion === 'Unknown' ? [] : [selected.schemaVersion],
      ),
      informationRow('mappers', 'Mappers', selected.info.authors.mappers, paginated),
      informationRow('lighters', 'Lighters', selected.info.authors.lighters, paginated),
      informationRow('environmentId', 'Environment', [
         environmentLabel(selected.originalEnvironment),
      ]),
      informationRow('play-time', 'Play Time', [playTime]),
      informationRow(
         'time-spend',
         'Time Spent',
         typeof timeSpent === 'number' ? [minToHhmmss(timeSpent)] : [],
      ),
      informationRow('color-scheme', 'Color Scheme', colors.values, {
         colors: colors.colors,
         paginate: false,
      }),
      informationRow('custom-color', 'Custom Color', inheritedCustomColors.values, {
         colors: inheritedCustomColors.colors,
         paginate: false,
      }),
      ...customTextRows.map(([key, label]) =>
         informationRow(key, label, strings(custom[key] ?? custom[`_${key}`]), paginated),
      ),
      informationRow('bookmarks', 'Bookmarks', bookmarks.values, {
         colors: bookmarks.colors,
         paginate: true,
      }),
      informationRow(
         'bpm-event-count',
         selected.rawVersion === 4 ? 'Audio BPM Region Count' : 'BPM Event Count',
         [String(changes.length)],
      ),
      informationRow('average-bpm', 'Average BPM (time-weighted)', [
         averageBpm(time, request.duration, request.rounding),
      ]),
      informationRow(
         'bpm-changes',
         selected.rawVersion === 4 ? 'Audio BPM Regions' : 'BPM Changes',
         changes,
         paginated,
      ),
      informationRow('editor-bpm-changes', 'Editor BPM Changes', editorChanges, paginated),
      informationRow('environment-enhancement', 'Environment', environments, paginated),
      informationRow('point-definitions', 'Point Definitions', points, paginated),
      informationRow('custom-events', 'Custom Events', events, paginated),
   ];
}

export function createInformationData(
   prepared: IPreparedMap,
   request: IInformationRequest,
): IInformationData {
   return {
      summary: createInformationSummary(prepared),
      rows: createInformationRows(prepared, request),
   };
}
