import { For } from 'solid-js';
import { useApp } from '../../context.tsx';
import { SettingsCheck, SettingsSection } from './SettingsControls.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

const mediaOptions = [
   ['audio', 'settings__load-audio', 'Load audio'],
   ['imageCover', 'settings__load-imagecover', 'Load cover image'],
   ['imageContributor', 'settings__load-imagecontributor', 'Load contributor image'],
] as const;

export function BeatmapLoadingSection() {
   const app = useApp();
   const update = app.updateSettings;
   const toggle =
      (key: 'sorting' | 'dataCheck' | 'dataError' | 'archiveSafetyChecks') =>
      (event: Event & { currentTarget: HTMLInputElement }) => {
         update((settings) => ({ ...settings, [key]: event.currentTarget.checked }));
      };
   return (
      <SettingsSection id="beatmap-loading-heading" heading="Beatmap loading">
         <For each={mediaOptions}>
            {([name, id, label]) => (
               <SettingsCheck
                  id={id}
                  type="checkbox"
                  name={name}
                  checked={app.settings.load[name]}
                  label={label}
                  onChange={(event) =>
                     update((settings) => ({
                        ...settings,
                        load: { ...settings.load, [name]: event.currentTarget.checked },
                     }))
                  }
               />
            )}
         </For>
         <SettingsCheck
            id="settings__sort"
            type="checkbox"
            checked={app.settings.sorting}
            label="Sorting"
            onChange={toggle('sorting')}
         />
         <SettingsCheck
            id="settings__data-check"
            type="checkbox"
            checked={app.settings.dataCheck}
            label="Validate map data"
            descriptionId="settings__data-check-hint"
            onChange={toggle('dataCheck')}
         />
         <SettingsCheck
            id="settings__data-error"
            type="checkbox"
            checked={app.settings.dataError}
            disabled={!app.settings.dataCheck}
            label="Stop on data errors"
            descriptionId="settings__data-check-hint"
            onChange={toggle('dataError')}
         />
         <p id="settings__data-check-hint" class={settingsPanelStyles['settings__hint']}>
            To try loading a map with data errors, turn off Stop on data errors. Validation remains
            active, but check results can be incomplete.
         </p>
         <SettingsCheck
            id="settings__archive-safety-checks"
            type="checkbox"
            checked={app.settings.archiveSafetyChecks}
            label="Archive safety checks"
            descriptionId="settings__archive-safety-hint"
            onChange={toggle('archiveSafetyChecks')}
         />
         <p id="settings__archive-safety-hint" class={settingsPanelStyles['settings__hint']}>
            Advanced: verify ZIP checksums and scan JSON value and nesting limits. Off by default.
            Slower on large maps. Applies to the next map or comparison upload, separately from
            Validate map data.
         </p>
      </SettingsSection>
   );
}
