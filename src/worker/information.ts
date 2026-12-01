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
   type IColor,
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

interface IInformationEnvironment {
   readonly id: unknown;
   readonly geometry: unknown;
   readonly lookupMethod: unknown;
   readonly track: string | undefined;
   readonly source: object;
}

interface IInformationCustomEvent {
   readonly time: number;
   readonly type: string;
   readonly data: object;
}

const strings = (input: unknown): string[] =>
   Array.isArray(input) ? input.filter((item): item is string => typeof item === 'string') : [];

function parseColorObject(color: unknown): IColor | null {
   if (typeof color !== 'object' || color === null || Array.isArray(color)) return null;
   const alpha = 'a' in color ? color.a : undefined;
   if (
      !('r' in color) ||
      !('g' in color) ||
      !('b' in color) ||
      typeof color.r !== 'number' ||
      typeof color.g !== 'number' ||
      typeof color.b !== 'number' ||
      (alpha !== undefined && typeof alpha !== 'number')
   )
      return null;
   return alpha !== undefined
      ? { r: color.r, g: color.g, b: color.b, a: alpha }
      : { r: color.r, g: color.g, b: color.b };
}

const colorHex = (color: unknown): string | null => {
   if (typeof color === 'string') {
      const normalized = color.trim();
      if (!/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(normalized)) return null;
      return normalized.length === 7 ? `${normalized.toLowerCase()}ff` : normalized.toLowerCase();
   }
   const objectColor = parseColorObject(color);
   const values = Array.isArray(color)
      ? color.slice(0, 3)
      : objectColor
        ? [objectColor.r, objectColor.g, objectColor.b]
        : [];
   const alpha = Array.isArray(color) ? (color[3] ?? 1) : objectColor ? (objectColor.a ?? 1) : null;
   if (
      values.length < 3 ||
      !values
         .slice(0, 3)
         .every((value): value is number => typeof value === 'number' && Number.isFinite(value)) ||
      typeof alpha !== 'number' ||
      !Number.isFinite(alpha)
   )
      return null;
   const component = (value: number) =>
      Math.round(Math.max(0, Math.min(255, value <= 1 ? value * 255 : value)))
         .toString(16)
         .padStart(2, '0');
   return `#${values
      .slice(0, 3)
      .map((value) => component(value))
      .join('')}${component(alpha)}`;
};

function namedColors(source: object, names: Readonly<Record<string, string>>): IColorValues {
   const entries = Object.entries(source).flatMap(([key, color]) => {
      const hex = colorHex(color);
      return hex && names[key] ? [[`${hex} -- ${names[key]}`, hex] as const] : [];
   });
   return { values: entries.map(([text]) => text), colors: entries.map(([, color]) => color) };
}

function customColors(
   custom: wrapper.IWrapInfoBeatmap['customData'],
   environment: string | undefined,
): IColorValues {
   if (
      ![
         '_colorLeft',
         '_colorRight',
         '_envColorLeft',
         '_envColorRight',
         '_envColorLeftBoost',
         '_envColorRightBoost',
         '_envColorWhite',
         '_envColorWhiteBoost',
         '_obstacleColor',
      ].some((key) => custom[key])
   ) {
      return { values: [], colors: [] };
   }
   const schemeName = EnvironmentSchemeName[
      (environment ?? 'DefaultEnvironment') as keyof typeof EnvironmentSchemeName
   ] as keyof typeof ColorScheme | undefined;
   const scheme = schemeName ? ColorScheme[schemeName] : undefined;
   const keys = [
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
   const colors = Object.fromEntries(keys.map((key) => [key, colorHex(scheme?.[key])])) as Record<
      string,
      string | null
   >;
   const hasNote = !!(custom._colorLeft || custom._colorRight);
   const hasEvent = !!(custom._envColorLeft || custom._envColorRight);
   const hasBoost = !!(custom._envColorLeftBoost || custom._envColorRightBoost);
   const hasObstacle = !!custom._obstacleColor;
   for (const key of keys) {
      const hex = colorHex(custom[key]);
      if (hex) colors[key] = hex;
   }
   if (!custom._envColorLeft && custom._colorLeft)
      colors._envColorLeft = colorHex(custom._colorLeft);
   if (!custom._envColorRight && custom._colorRight)
      colors._envColorRight = colorHex(custom._colorRight);
   if (hasBoost) {
      colors._envColorLeftBoost =
         colorHex(custom._envColorLeftBoost) ?? colors._envColorLeftBoost ?? colors._envColorLeft;
      colors._envColorRightBoost =
         colorHex(custom._envColorRightBoost) ??
         colors._envColorRightBoost ??
         colors._envColorRight;
   }
   if (!hasNote) colors._colorLeft = colors._colorRight = null;
   if (!hasEvent) {
      colors._envColorLeft = hasNote ? colors._colorLeft : null;
      colors._envColorRight = hasNote ? colors._colorRight : null;
   }
   if (!hasObstacle) colors._obstacleColor = null;
   return namedColors(colors, CustomColorRename as Record<string, string>);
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
         {
            id: 'info__info-version',
            label: 'Info version',
            values: [{ value: prepared.serializedInfoVersion ?? String(info.version) }],
         },
         {
            id: 'preview',
            label: 'Preview',
            values: [
               { label: 'Start', value: `${info.audio.previewStartTime}s` },
               { label: 'Duration', value: `${info.audio.previewDuration}s` },
            ],
         },
         {
            id: 'audio-file',
            label: 'Audio file',
            values: [{ value: info.audio.filename }],
         },
         {
            id: 'cover-file',
            label: 'Cover image',
            values: [{ value: info.coverImageFilename }],
         },
         { id: 'level-author', label: 'Level author', values: [{ value: author }] },
         { id: 'environment', label: 'Environment', values: [{ value: environmentNames }] },
         { id: 'editor', label: 'Editor', values: [{ value: editorName ?? '' }] },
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
   const events: readonly IInformationCustomEvent[] = difficulty.customEvents
      ? difficulty.customEvents.map((event) => ({ time: event.b, type: event.t, data: event.d }))
      : (difficulty._customEvents ?? []).map((event) => ({
           time: event._time,
           type: event._type,
           data: event._data,
        }));
   const environments: readonly IInformationEnvironment[] = difficulty.environment
      ? difficulty.environment.map((environment) => ({
           id: environment.id,
           geometry: environment.geometry,
           lookupMethod: environment.lookupMethod,
           track: environment.track,
           source: environment,
        }))
      : (difficulty._environment ?? []).map((environment) => ({
           id: environment._id,
           geometry: environment._geometry,
           lookupMethod: environment._lookupMethod,
           track: environment._track,
           source: environment,
        }));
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
   const first = time.toRealTime(getFirstInteractiveTime(selected.data));
   const last = time.toRealTime(getLastInteractiveTime(selected.data));
   return [
      {
         id: 'info__version',
         label: 'Version',
         values: selected.schemaVersion === 'Unknown' ? [] : [selected.schemaVersion],
      },
      {
         id: 'info__mappers',
         label: 'Mappers',
         values: selected.info.authors.mappers,
         paginate: true,
      },
      {
         id: 'info__lighters',
         label: 'Lighters',
         values: selected.info.authors.lighters,
         paginate: true,
      },
      {
         id: 'info__environmentId',
         label: 'Environment',
         values: [prepared.info.environmentNames.at(selected.info.environmentId)].flatMap(
            (environment) =>
               environment
                  ? [EnvironmentRename[environment as keyof typeof EnvironmentRename] ?? 'Unknown']
                  : [],
         ),
      },
      {
         id: 'info__play-time',
         label: 'Play Time',
         values:
            first || last
               ? [
                    `${secToMmss(first)} to ${secToMmss(last)}${request.duration ? ` -- [ ${secToMmss(last - first)} / ${secToMmss(request.duration)} ]` : ''}`,
                 ]
               : [],
      },
      {
         id: 'info__time-spend',
         label: 'Time Spent',
         values: typeof timeSpent === 'number' ? [minToHhmmss(timeSpent)] : [],
      },
      {
         id: 'info__color-scheme',
         label: 'Color Scheme',
         values: colors.values,
         colors: colors.colors,
         paginate: false,
      },
      {
         id: 'info__custom-color',
         label: 'Custom Color',
         values: inheritedCustomColors.values,
         colors: inheritedCustomColors.colors,
         paginate: false,
      },
      {
         id: 'info__requirements',
         label: 'Requirements',
         values: strings(custom.requirements ?? custom._requirements),
         paginate: true,
      },
      {
         id: 'info__suggestions',
         label: 'Suggestions',
         values: strings(custom.suggestions ?? custom._suggestions),
         paginate: true,
      },
      {
         id: 'info__information',
         label: 'Information',
         values: strings(custom.information ?? custom._information),
         paginate: true,
      },
      {
         id: 'info__warnings',
         label: 'Warnings',
         values: strings(custom.warnings ?? custom._warnings),
         paginate: true,
      },
      {
         id: 'info__bookmarks',
         label: 'Bookmarks',
         values: bookmarks.map((bookmark) => {
            return `${formatBeat(bookmark.time)} -- ${bookmark.name !== '' ? bookmark.name : '**EMPTY NAME**'}`;
         }),
         colors: bookmarks.map((bookmark) => {
            return colorHex(bookmark.color) ?? '#333333ff';
         }),
         paginate: true,
      },
      {
         id: 'info__bpm-changes',
         label: 'BPM Changes',
         values: changes,
         paginate: true,
      },
      {
         id: 'info__environment-enhancement',
         label: 'Environment',
         values: environments.map((environment, index) => {
            const fields = abbreviateFields(
               environment.source,
               renamer.ChromaEnvironmentAbbreviation,
               environmentFields,
            );
            return environment.id || environment.geometry
               ? `${environment.geometry ? 'Geometry' : environment.lookupMethod} [${fields}]${environment.track ? `(${environment.track})` : ''} -> ${environment.geometry && typeof environment.geometry === 'object' ? ('type' in environment.geometry ? environment.geometry.type : '_type' in environment.geometry ? environment.geometry._type : 'Unknown') : environment.id}`
               : `Error parsing environment[${index}]`;
         }),
         paginate: true,
      },
      {
         id: 'info__point-definitions',
         label: 'Point Definitions',
         values: legacyPoints
            ? legacyPoints.map((point) => `${point._name} -- ${point._points.length} point(s)`)
            : modernPoints
              ? Object.entries(modernPoints).map(
                   ([name, point]) =>
                      `${name} -- ${Array.isArray(point) ? point.length : 0} point(s)`,
                )
              : [],
         paginate: true,
      },
      {
         id: 'info__custom-events',
         label: 'Custom Events',
         values: events.map((event) => {
            const at = formatBeat(event.time);
            const fields = abbreviateFields(event.data, renamer.NEDataAbbreviation, eventFields);
            const track =
               'track' in event.data
                  ? event.data.track
                  : '_track' in event.data
                    ? event.data._track
                    : null;
            return `${at} -- ${event.type} -> [${fields}]${track ? `(${track})` : ''}`;
         }),
         paginate: true,
      },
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
