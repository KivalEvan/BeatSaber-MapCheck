import type { ISettingsProps } from '../../types/settings.ts';
import type { IJsonObject, JsonValue } from '../../types/checks/contracts.ts';
import type { ICheckParameterInput } from './checkPresets.ts';

export const SETTINGS_STORAGE_KEY = 'map-check:settings:v1';
export const CUSTOM_CHECKS_STORAGE_KEY = 'map-check:checks:v1';
const LEGACY_SETTINGS_STORAGE_KEY = 'settings';
const LEGACY_CHECKS_STORAGE_KEY = 'checks';
const SETTINGS_VERSION = 1;
const CHECKS_VERSION = 1;
export const DEFAULT_SETTINGS: Readonly<ISettingsProps> = Object.freeze({
   version: 8,
   load: { audio: true, imageCover: true, imageContributor: true },
   sorting: true,
   beatNumbering: 'beattime',
   infoRowCount: 5,
   rounding: 3,
   dataCheck: true,
   dataError: true,
   archiveSafetyChecks: false,
   deduplicateTime: true,
   theme: 'Dark',
   show: 'lastVisited',
   lastVisitedTab: 'info',
   checks: { persistent: true, preset: 'Default' },
   aprilFooled: 1,
});
const BEAT_NUMBERING = new Set<ISettingsProps['beatNumbering']>([
   'beattime',
   'jsontime',
   'realtime',
   'realtimems',
]);
const THEMES = new Set<ISettingsProps['theme']>(['Dark', 'Light', 'Monochrome']);
const MAIN_TABS = new Set<ISettingsProps['lastVisitedTab']>([
   'info',
   'checks',
   'stats',
   'compare',
   'settings',
]);
const SHOW_TABS = new Set<ISettingsProps['show']>(['lastVisited', ...MAIN_TABS]);
const LEGACY_CHECK_ID_MAP: Readonly<Record<string, string>> = Object.freeze(
   Object.fromEntries(
      [
         'aprilFools',
         'zip',
         'audio',
         'coverImage',
         'previewTime',
         'progression',
         'timingDifference',
         'invalidObject',
         'outsidePlayable',
         'hotStart',
         'outro',
         'njs',
         'vnjs',
         'difficultyLabel',
         'insufficientLight',
         'invalidEventBox',
         'unlitBomb',
         'oneSaber',
         'excessiveDouble',
         'colorCheck',
         'effectiveBPM',
         'acceptablePrec',
         'parity',
         'varySwing',
         'slowSlider',
         'inlineAngle',
         'shradoAngle',
         'speedPause',
         'improperArc',
         'improperChain',
         'improperWindow',
         'hitboxStair',
         'hitboxReverseStair',
         'hitboxInline',
         'hitboxPath',
         'parallelNotes',
         'handclap',
         'hammerHit',
         'angleOffset',
         'stackedNote',
         'doubleDirectional',
         'visionBlock',
         'shortObstacle',
         'centerObstacle',
         'zeroObstacle',
         'rankableObstacle',
      ].map((id) => [id, id]),
   ),
);

export interface IStorageLike {
   getItem(key: string): string | null;
   setItem(key: string, value: string): void;
   removeItem(key: string): void;
}

export interface ISettingsRepositoryState {
   readonly settings: ISettingsProps;
   readonly customChecks: ICheckParameterInput;
}

interface ISettingsEnvelope {
   readonly version: number;
   readonly value: ISettingsProps;
}

interface IChecksEnvelope {
   readonly version: number;
   readonly value: ICheckParameterInput;
}

function cloneSettings(settings: Readonly<ISettingsProps>): ISettingsProps {
   return JSON.parse(JSON.stringify(settings)) as ISettingsProps;
}

function isJsonObject(value: unknown): value is IJsonObject {
   return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every(isJsonValue)
   );
}

function isJsonValue(value: unknown): value is JsonValue {
   if (
      value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))
   )
      return true;
   if (Array.isArray(value)) return value.every(isJsonValue);
   return isJsonObject(value);
}

function parse(value: string | null): unknown {
   if (!value) return null;
   try {
      return JSON.parse(value);
   } catch {
      return null;
   }
}

function isNonNegativeInteger(value: unknown): value is number {
   return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
   return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function validateSettings(value: unknown): ISettingsProps | null {
   if (!isJsonObject(value) || !isNonNegativeInteger(value.version) || !isJsonObject(value.load))
      return null;
   const { load, checks } = value;
   if (
      typeof load.audio !== 'boolean' ||
      typeof load.imageCover !== 'boolean' ||
      typeof load.imageContributor !== 'boolean' ||
      typeof value.sorting !== 'boolean' ||
      typeof value.beatNumbering !== 'string' ||
      !BEAT_NUMBERING.has(value.beatNumbering as ISettingsProps['beatNumbering']) ||
      !isPositiveInteger(value.infoRowCount) ||
      !isNonNegativeInteger(value.rounding) ||
      typeof value.dataCheck !== 'boolean' ||
      (value.dataError !== undefined && typeof value.dataError !== 'boolean') ||
      (value.archiveSafetyChecks !== undefined && typeof value.archiveSafetyChecks !== 'boolean') ||
      typeof value.deduplicateTime !== 'boolean' ||
      typeof value.theme !== 'string' ||
      !THEMES.has(value.theme as ISettingsProps['theme']) ||
      typeof value.show !== 'string' ||
      !SHOW_TABS.has(value.show as ISettingsProps['show']) ||
      (value.lastVisitedTab !== undefined &&
         (typeof value.lastVisitedTab !== 'string' ||
            !MAIN_TABS.has(value.lastVisitedTab as ISettingsProps['lastVisitedTab']))) ||
      !isJsonObject(checks) ||
      typeof checks.persistent !== 'boolean' ||
      typeof checks.preset !== 'string' ||
      !isNonNegativeInteger(value.aprilFooled)
   ) {
      return null;
   }
   return {
      version: DEFAULT_SETTINGS.version,
      load: {
         audio: load.audio,
         imageCover: load.imageCover,
         imageContributor: load.imageContributor,
      },
      sorting: value.sorting,
      beatNumbering: value.beatNumbering as ISettingsProps['beatNumbering'],
      infoRowCount: value.infoRowCount,
      rounding: value.rounding,
      dataCheck: value.dataCheck,
      dataError:
         typeof value.dataError === 'boolean' ? value.dataError : DEFAULT_SETTINGS.dataError,
      archiveSafetyChecks:
         typeof value.archiveSafetyChecks === 'boolean'
            ? value.archiveSafetyChecks
            : DEFAULT_SETTINGS.archiveSafetyChecks,
      deduplicateTime: value.deduplicateTime,
      theme: value.theme as ISettingsProps['theme'],
      show: value.show as ISettingsProps['show'],
      lastVisitedTab:
         value.lastVisitedTab === undefined
            ? DEFAULT_SETTINGS.lastVisitedTab
            : (value.lastVisitedTab as ISettingsProps['lastVisitedTab']),
      checks: { persistent: checks.persistent, preset: checks.preset },
      aprilFooled: value.aprilFooled,
   };
}

function validateChecks(value: unknown, strict = false): ICheckParameterInput | null {
   if (!isJsonObject(value)) return null;
   const normalizeParams = (params: JsonValue): IJsonObject | null => {
      if (!isJsonObject(params)) return null;
      return isJsonObject(params.params) ? params.params : params;
   };
   if (
      strict &&
      Object.entries(value).some(
         ([id, params]) =>
            LEGACY_CHECK_ID_MAP[id] === undefined || normalizeParams(params) === null,
      )
   ) {
      return null;
   }
   return Object.fromEntries(
      Object.entries(value).flatMap(([id, params]) => {
         const normalized = normalizeParams(params);
         return LEGACY_CHECK_ID_MAP[id] !== undefined && normalized !== null
            ? [[LEGACY_CHECK_ID_MAP[id], normalized]]
            : [];
      }),
   );
}

function parseSettingsEnvelope(value: unknown): ISettingsProps | null {
   if (!isJsonObject(value) || value.version !== SETTINGS_VERSION || !('value' in value))
      return null;
   return validateSettings(value.value);
}

function parseChecksEnvelope(value: unknown): ICheckParameterInput | null {
   if (!isJsonObject(value) || value.version !== CHECKS_VERSION || !('value' in value)) return null;
   return validateChecks(value.value, true);
}

export class SettingsRepository {
   constructor(private readonly storageOverride?: IStorageLike | null) {}

   private get storage(): IStorageLike | null {
      return this.storageOverride === undefined
         ? typeof localStorage === 'undefined'
            ? null
            : localStorage
         : this.storageOverride;
   }

   load(): ISettingsRepositoryState {
      const defaults = cloneSettings(DEFAULT_SETTINGS);
      if (!this.storage) return { settings: defaults, customChecks: {} };
      const storedSettings = parseSettingsEnvelope(
         parse(this.storage.getItem(SETTINGS_STORAGE_KEY)),
      );
      const storedChecks = parseChecksEnvelope(
         parse(this.storage.getItem(CUSTOM_CHECKS_STORAGE_KEY)),
      );
      const settings =
         storedSettings ??
         validateSettings(parse(this.storage.getItem(LEGACY_SETTINGS_STORAGE_KEY))) ??
         defaults;
      const customChecks =
         storedChecks ??
         validateChecks(parse(this.storage.getItem(LEGACY_CHECKS_STORAGE_KEY)), true) ??
         {};

      try {
         if (!storedSettings || !storedChecks) {
            this.writeSettings(settings);
            this.writeChecks(customChecks);
         }
         this.storage.removeItem(LEGACY_SETTINGS_STORAGE_KEY);
         this.storage.removeItem(LEGACY_CHECKS_STORAGE_KEY);
      } catch {
         return { settings, customChecks };
      }
      return { settings, customChecks };
   }

   saveSettings(settings: ISettingsProps): ISettingsProps {
      const validated = validateSettings(settings) ?? cloneSettings(DEFAULT_SETTINGS);
      this.writeSettings(validated);
      return validated;
   }

   saveCustomChecks(customChecks: ICheckParameterInput): void {
      this.writeChecks(validateChecks(customChecks) ?? {});
   }

   clear(): void {
      this.storage?.removeItem(SETTINGS_STORAGE_KEY);
      this.storage?.removeItem(CUSTOM_CHECKS_STORAGE_KEY);
      this.storage?.removeItem(LEGACY_SETTINGS_STORAGE_KEY);
      this.storage?.removeItem(LEGACY_CHECKS_STORAGE_KEY);
   }

   private writeSettings(settings: ISettingsProps): void {
      this.storage?.setItem(
         SETTINGS_STORAGE_KEY,
         JSON.stringify({ version: SETTINGS_VERSION, value: settings } satisfies ISettingsEnvelope),
      );
   }

   private writeChecks(customChecks: ICheckParameterInput): void {
      this.storage?.setItem(
         CUSTOM_CHECKS_STORAGE_KEY,
         JSON.stringify({ version: CHECKS_VERSION, value: customChecks } satisfies IChecksEnvelope),
      );
   }
}
