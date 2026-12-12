import { createEffect, createSignal } from 'solid-js';
import { createStore, type SetStoreFunction } from 'solid-js/store';
import { checkDefinitions, getCheckDefinition } from '../checks/definitions.ts';
import { createParameterSnapshot } from '../checks/parameters.ts';
import type { ICheckParameterInput } from '../core/settings/checkPresets.ts';
import { SettingsRepository } from '../core/settings/repository.ts';
import type { IMapParseOptions } from '../beatmap/loading/schemaCheck.ts';
import type { ISettingsProps } from '../types/settings.ts';

export function mapParseOptions(settings: ISettingsProps): IMapParseOptions {
   const { sorting, dataCheck, dataError, archiveSafetyChecks } = settings;
   return { sorting, dataCheck, dataError, archiveSafetyChecks };
}

/**
 * Owns preferences and the body theme within the app's reactive owner.
 * Storage failures are reported through settingsError without discarding session edits.
 * Invalid saved custom presets are discarded, with an active Custom preset reset to Default.
 */
export function createAppSettings() {
   const repository = new SettingsRepository();
   const memoryRepository = new SettingsRepository(null);
   const [settingsError, setSettingsError] = createSignal<string | null>(null);
   const [customChecksError, setCustomChecksError] = createSignal<string | null>(null);
   let persisted;
   try {
      persisted = repository.load();
   } catch (error) {
      console.warn('Could not read saved settings.', error);
      persisted = memoryRepository.load();
      setSettingsError(
         'Saved settings could not be read. Defaults are in use. Allow site storage and reload to restore your settings.',
      );
   }
   if (Object.keys(persisted.customChecks).length) {
      try {
         createParameterSnapshot(checkDefinitions, persisted.customChecks);
      } catch (error) {
         console.warn('Saved custom checks are invalid.', error);
         const recovered = Object.fromEntries(
            Object.entries(persisted.customChecks).filter(([id, parameters]) => {
               const definition = getCheckDefinition(id);
               if (!definition) return false;
               try {
                  createParameterSnapshot([definition], { [id]: parameters });
                  return true;
               } catch {
                  return false;
               }
            }),
         );
         const resetActivePreset =
            persisted.settings.checks.preset === 'Custom' && Object.keys(recovered).length === 0;
         persisted = {
            settings: resetActivePreset
               ? {
                    ...persisted.settings,
                    checks: { ...persisted.settings.checks, preset: 'Default' },
                 }
               : persisted.settings,
            customChecks: recovered,
         };
         try {
            // Save the selection first so a failed write leaves invalid checks available for retry.
            if (resetActivePreset) repository.saveSettings(persisted.settings);
            repository.saveCustomChecks(persisted.customChecks);
         } catch (error) {
            console.warn('Could not save the custom preset reset.', error);
            setCustomChecksError(
               'The invalid custom preset was reset for this session, but the reset could not be saved. Allow site storage or free browser storage, then reload.',
            );
         }
      }
   }
   const [settings, setSettings] = createStore<ISettingsProps>(persisted.settings);
   const [customChecks, setCustomChecks] = createSignal<ICheckParameterInput>(
      persisted.customChecks,
   );

   createEffect(() => {
      const theme = settings.theme;
      for (const className of [...document.body.classList]) {
         if (className.startsWith('theme-')) document.body.classList.remove(className);
      }
      document.body.classList.add(`theme-${theme.toLowerCase()}`);
   });

   return {
      settings,
      settingsError: () => [settingsError(), customChecksError()].filter(Boolean).join(' ') || null,
      customChecks,
      updateSettings(updater: (settings: ISettingsProps) => ISettingsProps): void {
         const next = updater(JSON.parse(JSON.stringify(settings)) as ISettingsProps);
         let saved;
         try {
            saved = repository.saveSettings(next);
            setSettingsError(null);
         } catch (error) {
            console.warn('Could not save settings.', error);
            saved = memoryRepository.saveSettings(next);
            setSettingsError(
               'Changes apply for this session but could not be saved. Allow site storage or free browser storage, then try again.',
            );
         }
         (setSettings as SetStoreFunction<ISettingsProps>)(saved);
      },
      saveCustomChecks(snapshot: ICheckParameterInput): void {
         try {
            repository.saveCustomChecks(snapshot);
            setCustomChecksError(null);
         } catch (error) {
            console.warn('Could not save custom checks.', error);
            setCustomChecksError(
               'The custom preset could not be saved. Allow site storage or free browser storage, then select Save again.',
            );
            return;
         }
         setCustomChecks(snapshot);
      },
      clearSettings(): boolean {
         try {
            repository.clear();
            setSettingsError(null);
            setCustomChecksError(null);
            return true;
         } catch (error) {
            console.warn('Could not clear settings.', error);
            setSettingsError('Settings could not be cleared. Allow site storage, then try again.');
            return false;
         }
      },
   };
}
