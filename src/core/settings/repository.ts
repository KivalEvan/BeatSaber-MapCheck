import { EXPECTED_CHECK_IDS } from '../../types/checks/order.ts';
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
   Object.fromEntries(EXPECTED_CHECK_IDS.map((id) => [id, id])),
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

function isOption<T extends string>(value: unknown, options: ReadonlySet<T>): value is T {
   return typeof value === 'string' && options.has(value as T);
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
      !isOption(value.beatNumbering, BEAT_NUMBERING) ||
      !isPositiveInteger(value.infoRowCount) ||
      !isNonNegativeInteger(value.rounding) ||
      typeof value.dataCheck !== 'boolean' ||
      (value.dataError !== undefined && typeof value.dataError !== 'boolean') ||
      (value.archiveSafetyChecks !== undefined && typeof value.archiveSafetyChecks !== 'boolean') ||
      typeof value.deduplicateTime !== 'boolean' ||
      !isOption(value.theme, THEMES) ||
      !isOption(value.show, SHOW_TABS) ||
      (value.lastVisitedTab !== undefined && !isOption(value.lastVisitedTab, MAIN_TABS)) ||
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
      beatNumbering: value.beatNumbering,
      infoRowCount: value.infoRowCount,
      rounding: value.rounding,
      dataCheck: value.dataCheck,
      dataError: value.dataError ?? DEFAULT_SETTINGS.dataError,
      archiveSafetyChecks: value.archiveSafetyChecks ?? DEFAULT_SETTINGS.archiveSafetyChecks,
      deduplicateTime: value.deduplicateTime,
      theme: value.theme,
      show: value.show,
      lastVisitedTab: value.lastVisitedTab ?? DEFAULT_SETTINGS.lastVisitedTab,
      checks: { persistent: checks.persistent, preset: checks.preset },
      aprilFooled: value.aprilFooled,
   };
}

function validateChecks(value: unknown, strict = false): ICheckParameterInput | null {
   if (!isJsonObject(value)) return null;
   const entries: [string, IJsonObject][] = [];
   for (const [id, params] of Object.entries(value)) {
      const checkId = LEGACY_CHECK_ID_MAP[id];
      if (checkId === undefined || !isJsonObject(params)) {
         if (strict) return null;
         continue;
      }
      entries.push([checkId, isJsonObject(params.params) ? params.params : params]);
   }
   return Object.fromEntries(entries);
}

function parseEnvelope(raw: string | null, version: number): JsonValue | undefined {
   const envelope = parse(raw);
   return isJsonObject(envelope) && envelope.version === version ? envelope.value : undefined;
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
      const storedSettings = validateSettings(
         parseEnvelope(this.storage.getItem(SETTINGS_STORAGE_KEY), SETTINGS_VERSION),
      );
      const storedChecks = validateChecks(
         parseEnvelope(this.storage.getItem(CUSTOM_CHECKS_STORAGE_KEY), CHECKS_VERSION),
         true,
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
            this.writeEnvelope(SETTINGS_STORAGE_KEY, SETTINGS_VERSION, settings);
            this.writeEnvelope(CUSTOM_CHECKS_STORAGE_KEY, CHECKS_VERSION, customChecks);
         }
         this.storage.removeItem(LEGACY_SETTINGS_STORAGE_KEY);
         this.storage.removeItem(LEGACY_CHECKS_STORAGE_KEY);
      } catch {
         // Keep the loaded values available when migration cannot be saved.
      }
      return { settings, customChecks };
   }

   saveSettings(settings: ISettingsProps): ISettingsProps {
      const validated = validateSettings(settings) ?? cloneSettings(DEFAULT_SETTINGS);
      this.writeEnvelope(SETTINGS_STORAGE_KEY, SETTINGS_VERSION, validated);
      return validated;
   }

   saveCustomChecks(customChecks: ICheckParameterInput): void {
      this.writeEnvelope(
         CUSTOM_CHECKS_STORAGE_KEY,
         CHECKS_VERSION,
         validateChecks(customChecks) ?? {},
      );
   }

   clear(): void {
      this.storage?.removeItem(SETTINGS_STORAGE_KEY);
      this.storage?.removeItem(CUSTOM_CHECKS_STORAGE_KEY);
      this.storage?.removeItem(LEGACY_SETTINGS_STORAGE_KEY);
      this.storage?.removeItem(LEGACY_CHECKS_STORAGE_KEY);
   }

   private writeEnvelope(
      key: string,
      version: number,
      value: ISettingsProps | ICheckParameterInput,
   ): void {
      this.storage?.setItem(key, JSON.stringify({ version, value }));
   }
}
