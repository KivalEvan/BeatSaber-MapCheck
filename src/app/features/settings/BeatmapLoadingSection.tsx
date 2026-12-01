import panelStyles from '../../components/Panel.module.scss';
import { useApp } from '../../context.tsx';
import { SettingsCheck } from './SettingsControls.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

export function BeatmapLoadingSection() {
   const app = useApp();
   const update = app.updateSettings;
   return (
      <section
         class={`${panelStyles['panel']} ${panelStyles['panel--small']} ${panelStyles['panel--offset-half']} ${settingsPanelStyles['settings__section']}`}
         aria-labelledby="beatmap-loading-heading"
      >
         <h3 id="beatmap-loading-heading">Beatmap loading</h3>
         <SettingsCheck
            id="settings__load-audio"
            type="checkbox"
            name="audio"
            checked={app.settings.load.audio}
            label="Load audio"
            onChange={(event) =>
               update((settings) => ({
                  ...settings,
                  load: { ...settings.load, audio: event.currentTarget.checked },
               }))
            }
         />
         <SettingsCheck
            id="settings__load-imagecover"
            type="checkbox"
            name="imageCover"
            checked={app.settings.load.imageCover}
            label="Load cover image"
            onChange={(event) =>
               update((settings) => ({
                  ...settings,
                  load: { ...settings.load, imageCover: event.currentTarget.checked },
               }))
            }
         />
         <SettingsCheck
            id="settings__load-imagecontributor"
            type="checkbox"
            name="imageContributor"
            checked={app.settings.load.imageContributor}
            label="Load contributor image"
            onChange={(event) =>
               update((settings) => ({
                  ...settings,
                  load: { ...settings.load, imageContributor: event.currentTarget.checked },
               }))
            }
         />
         <SettingsCheck
            id="settings__sort"
            type="checkbox"
            checked={app.settings.sorting}
            label="Sorting"
            onChange={(event) =>
               update((settings) => ({ ...settings, sorting: event.currentTarget.checked }))
            }
         />
         <SettingsCheck
            id="settings__data-check"
            type="checkbox"
            checked={app.settings.dataCheck}
            label="Data check"
            onChange={(event) =>
               update((settings) => ({ ...settings, dataCheck: event.currentTarget.checked }))
            }
         />
         <SettingsCheck
            id="settings__data-error"
            type="checkbox"
            checked={app.settings.dataError}
            disabled={!app.settings.dataCheck}
            label="Data error"
            onChange={(event) =>
               update((settings) => ({ ...settings, dataError: event.currentTarget.checked }))
            }
         />
         <p class={settingsPanelStyles['settings__hint']}>
            Disabling these options makes loading faster. Check results can be incomplete.
         </p>
         <SettingsCheck
            id="settings__archive-safety-checks"
            type="checkbox"
            checked={app.settings.archiveSafetyChecks}
            label="Archive safety checks"
            descriptionId="settings__archive-safety-hint"
            onChange={(event) =>
               update((settings) => ({
                  ...settings,
                  archiveSafetyChecks: event.currentTarget.checked,
               }))
            }
         />
         <p id="settings__archive-safety-hint" class={settingsPanelStyles['settings__hint']}>
            Advanced: verify ZIP checksums and scan JSON value and nesting limits. Off by default.
            Slower on large maps. Applies to the next map or comparison upload, separately from Data
            check.
         </p>
      </section>
   );
}
