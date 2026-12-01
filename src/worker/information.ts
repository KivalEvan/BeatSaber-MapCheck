import {
   ColorScheme,
   ColorSchemeRename,
   CustomColorRename,
   EnvironmentSchemeName,
   getFirstInteractiveTime,
   getLastInteractiveTime,
   minToHhmmss,
   round,
   secToMmss,
   type wrapper,
} from 'bsmap';
import { EnvironmentRename } from 'bsmap/environment';
import * as renamer from 'bsmap/extensions/renamer';
import { indexTimingForBatch } from '../beatmap/timingIndex.ts';
import type { IPreparedMap } from './protocol.ts';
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

interface IInformationBookmark {
   readonly time: number;
   readonly name: string;
   readonly color: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
   return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recordList(value: unknown): Record<string, unknown>[] {
   return Array.isArray(value) ? value.filter(isRecord) : [];
}

const strings = (input: unknown): string[] =>
   Array.isArray(input) ? input.filter((item): item is string => typeof item === 'string') : [];

const colorComponentHex = (value: number): string =>
   Math.round(Math.max(0, Math.min(255, value <= 1 ? value * 255 : value)))
      .toString(16)
      .padStart(2, '0');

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

function namedColors(source: object, names: Readonly<Record<string, string>>): IColorValues {
   const values: string[] = [];
   const colors: string[] = [];
   for (const [key, color] of Object.entries(source)) {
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
            ...info.difficulties.map((item) => info.environmentNames.at(item.environmentId)),
         ].filter(Boolean),
      ),
   ];
   const editor = info.customData._editors as Record<string, IEditor | string> | undefined;
   const last = typeof editor?._lastEditedBy === 'string' ? editor._lastEditedBy : null;
   const author = `${mappers.join(', ')}${lighters.length ? ` and lit by ${lighters.join(', ')}` : ''}`;
   const environmentNames = environments
      .map(
         (environment) =>
            EnvironmentRename[environment as keyof typeof EnvironmentRename] ??
            `Unknown (${environment})`,
      )
      .join(', ');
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
      ]
         .map((field) => ({
            ...field,
            values: field.values.filter((value) => value.value.trim() !== ''),
         }))
         .filter((field) => field.values.length > 0),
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

function informationRow(
   name: string,
   label: string,
   values: readonly string[],
   options?: Pick<IInformationRow, 'colors' | 'paginate'>,
): IInformationRow {
   return { id: `info__${name}`, label, values, ...options };
}

function createSelectedInformationRows(
   prepared: IPreparedMap,
   selected: IPreparedMap['beatmaps'][number],
   request: IInformationRequest,
): readonly IInformationRow[] {
   const custom = selected.info.customData;
   const difficulty = selected.data.difficulty.customData;
   const time = selected.timeProcessor;
   let lastBeat: number | undefined;
   let lastTime = '';
   const formatBeat = (beat: number): string => {
      if (beat !== lastBeat || lastBeat === undefined) {
         lastTime = `${round(time.adjustTime(beat), request.rounding)} | ${secToMmss(time.toRealTime(beat))}`;
         lastBeat = beat;
      }
      return lastTime;
   };
   const bookmarks: readonly IInformationBookmark[] = difficulty.bookmarks
      ? difficulty.bookmarks.map((bookmark) => ({
           time: bookmark.b,
           name: bookmark.n,
           color: bookmark.c,
        }))
      : (difficulty._bookmarks ?? []).map((bookmark) => ({
           time: bookmark._time,
           name: bookmark._name,
           color: bookmark._color,
        }));
   const changes = time.change.map(
      (change) =>
         `${round(change.newTime, request.rounding)} | ${secToMmss(time.toRealTime(change.time))} -- ${change.BPM}`,
   );
   const eventValues: string[] = [];
   const modernEvents = Array.isArray(difficulty.customEvents);
   for (const entry of recordList(
      modernEvents ? difficulty.customEvents : difficulty._customEvents,
   )) {
      const beat = modernEvents ? entry.b : entry._time;
      const type = modernEvents ? entry.t : entry._type;
      const data = modernEvents ? entry.d : entry._data;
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
      eventValues.push(`${formatBeat(beat)} -- ${type} -> [${fields}]${track ? `(${track})` : ''}`);
   }
   const environmentValues: string[] = [];
   const modernEnvironments = Array.isArray(difficulty.environment);
   for (const entry of recordList(
      modernEnvironments ? difficulty.environment : difficulty._environment,
   )) {
      const id = modernEnvironments ? entry.id : entry._id;
      const geometry = modernEnvironments ? entry.geometry : entry._geometry;
      const lookupMethod = modernEnvironments ? entry.lookupMethod : entry._lookupMethod;
      const track = modernEnvironments ? entry.track : entry._track;
      const suffix = typeof track === 'string' && track ? `(${track})` : '';
      if (!isRecord(geometry) && (typeof id !== 'string' || !id)) continue;
      const fields = abbreviateFields(
         entry,
         renamer.ChromaEnvironmentAbbreviation,
         environmentFields,
      );
      if (isRecord(geometry)) {
         const type = geometry.type ?? geometry._type;
         environmentValues.push(
            `Geometry [${fields}]${suffix} -> ${typeof type === 'string' ? type : 'Unknown'}`,
         );
      } else {
         environmentValues.push(
            `${typeof lookupMethod === 'string' ? lookupMethod : 'Unknown'} [${fields}]${suffix} -> ${id}`,
         );
      }
   }
   const legacyPoints = difficulty._pointDefinitions;
   const modernPoints = difficulty.pointDefinitions;
   const colorScheme = prepared.info.colorSchemes[selected.info.colorSchemeId];
   const colors = colorScheme
      ? namedColors(colorScheme, ColorSchemeRename as Record<string, string>)
      : { values: [], colors: [] };
   const inheritedCustomColors = customColors(
      custom,
      prepared.info.environmentNames.at(selected.info.environmentId),
   );
   const timeSpent = difficulty.time ?? difficulty._time;
   const firstBeat = getFirstInteractiveTime(selected.data);
   const range =
      firstBeat === Number.MAX_VALUE
         ? null
         : {
              first: time.toRealTime(firstBeat),
              last: time.toRealTime(getLastInteractiveTime(selected.data)),
           };
   return [
      informationRow(
         'version',
         'Version',
         selected.schemaVersion === 'Unknown' ? [] : [selected.schemaVersion],
      ),
      informationRow('mappers', 'Mappers', selected.info.authors.mappers, paginated),
      informationRow('lighters', 'Lighters', selected.info.authors.lighters, paginated),
      informationRow(
         'environmentId',
         'Environment',
         [prepared.info.environmentNames.at(selected.info.environmentId)].flatMap((environment) =>
            environment
               ? [EnvironmentRename[environment as keyof typeof EnvironmentRename] ?? 'Unknown']
               : [],
         ),
      ),
      informationRow(
         'play-time',
         'Play Time',
         range
            ? [
                 `${secToMmss(range.first)} to ${secToMmss(range.last)}${request.duration ? ` -- [ ${secToMmss(range.last - range.first)} / ${secToMmss(request.duration)} ]` : ''}`,
              ]
            : ['N/A'],
      ),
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
      informationRow(
         'requirements',
         'Requirements',
         strings(custom.requirements ?? custom._requirements),
         paginated,
      ),
      informationRow(
         'suggestions',
         'Suggestions',
         strings(custom.suggestions ?? custom._suggestions),
         paginated,
      ),
      informationRow(
         'information',
         'Information',
         strings(custom.information ?? custom._information),
         paginated,
      ),
      informationRow(
         'warnings',
         'Warnings',
         strings(custom.warnings ?? custom._warnings),
         paginated,
      ),
      informationRow(
         'bookmarks',
         'Bookmarks',
         bookmarks.map((bookmark) => {
            return `${formatBeat(bookmark.time)} -- ${bookmark.name !== '' ? bookmark.name : '**EMPTY NAME**'}`;
         }),
         {
            colors: bookmarks.map((bookmark) => {
               return colorHex(bookmark.color) ?? '#333333ff';
            }),
            paginate: true,
         },
      ),
      informationRow('bpm-changes', 'BPM Changes', changes, paginated),
      informationRow('environment-enhancement', 'Environment', environmentValues, paginated),
      informationRow(
         'point-definitions',
         'Point Definitions',
         Array.isArray(legacyPoints)
            ? legacyPoints.flatMap((point) =>
                 typeof point?._name === 'string' && Array.isArray(point._points)
                    ? [`${point._name} -- ${point._points.length} point(s)`]
                    : [],
              )
            : modernPoints && typeof modernPoints === 'object' && !Array.isArray(modernPoints)
              ? Object.entries(modernPoints).flatMap(([name, point]) =>
                   Array.isArray(point) ? [`${name} -- ${point.length} point(s)`] : [],
                )
              : [],
         paginated,
      ),
      informationRow('custom-events', 'Custom Events', eventValues, paginated),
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
