import { For } from 'solid-js';
import { useApp } from '../../context.tsx';
import { SettingsCheck, SettingsSection } from './SettingsControls.tsx';
import panelStyles from '../../components/Panel.module.scss';
import { PreferencesSection } from './PreferencesSection.tsx';
import { OfflineSection } from './OfflineSection.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

const mediaOptions = [
   ['audio', 'settings__load-audio', 'Load audio'],
   ['imageCover', 'settings__load-imagecover', 'Load cover image'],
   ['imageContributor', 'settings__load-imagecontributor', 'Load contributor image'],
] as const;

function BeatmapLoadingSection() {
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
            label="Stop on load errors"
            descriptionId="settings__data-check-hint"
            onChange={toggle('dataError')}
         />
         <p id="settings__data-check-hint" class={settingsPanelStyles['settings__hint']}>
            Schema errors appear in General checks when validation is on. Turn off Stop on load
            errors to continue when a difficulty or lightshow cannot load.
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

const choices = [
   ['lastVisited', 'Last Visited', 'last-visited'],
   ['info', 'Information', 'info'],
   ['checks', 'Checks', 'checks'],
   ['stats', 'Stats', 'stats'],
   ['compare', 'Compare', 'compare'],
   ['settings', 'Settings', 'settings'],
] as const;

function DefaultTabSection() {
   const app = useApp();
   return (
      <SettingsSection id="default-tab-heading" heading="Default tab" role="radiogroup">
         <For each={choices}>
            {([show, label, id]) => (
               <SettingsCheck
                  id={`settings__show-${id}`}
                  type="radio"
                  name="settings__radio"
                  checked={app.settings.show === show}
                  label={label}
                  onChange={() => app.updateSettings((settings) => ({ ...settings, show }))}
               />
            )}
         </For>
      </SettingsSection>
   );
}

export function SettingsPanel() {
   return (
      <section
         class={`${panelStyles['panel']} ${panelStyles['panel-content']} ${panelStyles['panel-grid']}`}
         aria-labelledby="settings-heading"
      >
         <h2 class="visually-hidden" id="settings-heading">
            Settings
         </h2>
         <div class={settingsPanelStyles['settings__column']}>
            <BeatmapLoadingSection />
            <DefaultTabSection />
         </div>
         <div class={settingsPanelStyles['settings__column']}>
            <PreferencesSection />
            <OfflineSection />
         </div>
      </section>
   );
}
