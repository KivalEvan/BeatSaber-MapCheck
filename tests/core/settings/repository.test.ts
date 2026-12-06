import { expect, it } from 'vitest';
import { checkDefinitions } from '../../../src/checks/definitions';
import {
   CUSTOM_CHECKS_STORAGE_KEY,
   DEFAULT_SETTINGS,
   MAX_DISPLAY_ROUNDING,
   SETTINGS_STORAGE_KEY,
   SettingsRepository,
   type IStorageLike,
} from '../../../src/core/settings/repository';

function memoryStorage(): IStorageLike {
   const values = new Map<string, string>();
   return {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
   };
}

it('saves and reloads parameters for every current check', () => {
   const repository = new SettingsRepository(memoryStorage());
   const checks = Object.fromEntries(
      checkDefinitions.map((definition) => [definition.id, definition.defaults]),
   );
   checks.rankability = { enabled: true, ruleset: 'BeatLeader' };
   checks.mappedDuration = { enabled: true, min: 60 };
   checks.wallVisibility = { enabled: true };
   checks.hotStart = { enabled: false, time: 2 };

   repository.saveCustomChecks(checks);

   expect(repository.load().customChecks).toEqual(checks);
});

it('migrates legacy wrapped check parameters when loading saved checks', () => {
   const storage = memoryStorage();
   storage.setItem('checks', JSON.stringify({ hotStart: { params: { enabled: false, time: 2 } } }));
   const repository = new SettingsRepository(storage);

   expect(repository.load().customChecks).toEqual({ hotStart: { enabled: false, time: 2 } });
   expect(JSON.parse(storage.getItem(CUSTOM_CHECKS_STORAGE_KEY)!)).toEqual({
      version: 1,
      value: { hotStart: { enabled: false, time: 2 } },
   });
   expect(storage.getItem('checks')).toBeNull();
});

it('caps display precision at the supported maximum', () => {
   const storage = memoryStorage();
   storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
         version: 1,
         value: {
            ...DEFAULT_SETTINGS,
            rounding: 309,
         },
      }),
   );

   const { settings } = new SettingsRepository(storage).load();
   expect(settings.rounding).toBe(MAX_DISPLAY_ROUNDING);
});

function settingsStorage() {
   const storage = new Map<string, string>();
   return {
      getItem: (key: string) => storage.get(key) ?? null,
      put(key: string, value: unknown) {
         storage.set(key, JSON.stringify(value));
      },
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
   };
}

it.each([true, false])(
   'migrates and preserves stored preferences around optional fields (legacy: %s)',
   (legacy) => {
      const optional = [
         ['lastVisitedTab', 'stats'],
         ['dataError', false],
         ['archiveSafetyChecks', true],
         ['rounding', 7],
      ] as const;
      for (const present of [0, (1 << optional.length) - 1]) {
         const storage = settingsStorage();
         const settings = {
            ...DEFAULT_SETTINGS,
            version: 6,
            theme: 'Light',
            rounding: DEFAULT_SETTINGS.rounding,
            load: { audio: false, imageCover: true, imageContributor: false },
            sorting: false,
            checks: { persistent: false, preset: 'Beginner' },
         };
         const raw: Record<string, unknown> = { ...settings };
         const expected = { ...settings, version: DEFAULT_SETTINGS.version };
         optional.forEach(([key, value], index) => {
            if (present & (1 << index)) {
               raw[key] = value;
               Object.assign(expected, { [key]: value });
            } else {
               delete raw[key];
            }
         });
         const customChecks = { hotStart: { enabled: false, time: present + 1 } };
         const repository = new SettingsRepository(storage);
         storage.put(
            legacy ? 'settings' : SETTINGS_STORAGE_KEY,
            legacy ? raw : { version: 1, value: raw },
         );
         storage.put(
            legacy ? 'checks' : CUSTOM_CHECKS_STORAGE_KEY,
            legacy ? customChecks : { version: 1, value: customChecks },
         );
         const loaded = repository.load();
         expect(loaded).toEqual({ settings: expected, customChecks });
         expect(repository.saveSettings(loaded.settings)).toEqual(expected);
         expect(repository.load()).toEqual({ settings: expected, customChecks });
         expect(storage.getItem('settings')).toBeNull();
         expect(storage.getItem('checks')).toBeNull();
      }
   },
);

it('tries legacy settings when required fields in the current record are invalid', () => {
   const invalid = [
      { sorting: 'false' },
      { theme: false },
      { beatNumbering: [] },
      { infoRowCount: 0 },
      { version: '6' },
      { load: null },
      { load: { audio: 1, imageCover: true, imageContributor: false } },
      { checks: { persistent: 1, preset: 'Beginner' } },
   ];
   const fallback = { ...DEFAULT_SETTINGS, theme: 'Monochrome', infoRowCount: 7 };
   for (const fields of invalid) {
      const storage = settingsStorage();
      const customChecks = { hotStart: { enabled: false, time: 2 } };
      storage.put(SETTINGS_STORAGE_KEY, {
         version: 1,
         value: { ...DEFAULT_SETTINGS, theme: 'Light', ...fields },
      });
      storage.put('settings', { ...fallback, version: 6 });
      storage.put(CUSTOM_CHECKS_STORAGE_KEY, { version: 1, value: customChecks });
      const repository = new SettingsRepository(storage);
      expect(repository.load()).toEqual({ settings: fallback, customChecks });
      expect(repository.load()).toEqual({ settings: fallback, customChecks });
      expect(storage.getItem('settings')).toBeNull();
   }
});

it('defaults invalid precision without discarding saved load settings', () => {
   for (const rounding of [null, '6', [], -1, 4.5]) {
      const storage = settingsStorage();
      const value = { ...DEFAULT_SETTINGS, rounding, theme: 'Light', sorting: false };
      storage.put(SETTINGS_STORAGE_KEY, { version: 1, value });
      const repository = new SettingsRepository(storage);
      const settings = { ...value, rounding: DEFAULT_SETTINGS.rounding };
      expect(repository.load().settings).toEqual(settings);
      expect(repository.load().settings).toEqual(settings);
   }
});

it('ignores an inherited name as a check identifier', () => {
   const id = '__proto__';
   const storage = settingsStorage();
   const selected = { hotStart: { enabled: false, time: 3 } };
   const other = { hotStart: { enabled: true, time: 2 }, [id]: { enabled: true, time: 1 } };
   storage.put(CUSTOM_CHECKS_STORAGE_KEY, { version: 1, value: other });
   storage.put('checks', selected);
   const repository = new SettingsRepository(storage);
   expect(repository.load().customChecks).toEqual(selected);
   repository.saveCustomChecks(other);
   expect(repository.load().customChecks).toEqual({ hotStart: other.hotStart });
});
