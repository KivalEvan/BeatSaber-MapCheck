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

it('recovers unsupported preset and precision fields without dropping other preferences', () => {
   const storage = memoryStorage();
   storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
         version: 1,
         value: {
            ...DEFAULT_SETTINGS,
            theme: 'Light',
            rounding: 309,
            checks: { persistent: false, preset: 'Unknown' },
         },
      }),
   );

   const { settings } = new SettingsRepository(storage).load();
   expect(settings.rounding).toBe(MAX_DISPLAY_ROUNDING);
   expect(settings.checks).toEqual({ persistent: false, preset: 'Default' });
   expect(settings.theme).toBe('Light');
});
