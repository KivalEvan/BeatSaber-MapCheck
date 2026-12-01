import buttonsStyles from '../../components/Buttons.module.scss';
import inputStyles from '../../components/Input.module.scss';
import { For, type ParentProps } from 'solid-js';
import type { ISettingsProps } from '../../../types/settings.ts';
import { useApp } from '../../context.tsx';
import { MAX_DISPLAY_ROUNDING } from '../../../core/settings/repository.ts';
import { SettingsCheck, SettingsSection } from './SettingsControls.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

function PreferenceField(props: ParentProps<{ id: string; label: string }>) {
   return (
      <div class={settingsPanelStyles['settings__field']}>
         <label for={props.id}>
            <span>{props.label}</span>
         </label>
         {props.children}
      </div>
   );
}

export function PreferencesSection() {
   const app = useApp();
   const update = app.updateSettings;
   const setNumber = (key: 'infoRowCount' | 'rounding', input: HTMLInputElement) => {
      const number = Number.parseInt(input.value, 10);
      if (Number.isFinite(number))
         update((settings) => ({
            ...settings,
            [key]: Math.max(key === 'infoRowCount' ? 1 : 0, number),
         }));
      input.value = String(app.settings[key]);
   };
   const clear = () => {
      if (
         window.confirm(
            'Reset Map Check settings and presets? The page will reload and the current map will be cleared.',
         ) &&
         app.clearSettings()
      ) {
         window.location.reload();
      }
   };
   return (
      <SettingsSection id="preferences-heading" heading="Preferences">
         <PreferenceField id="settings__theme" label="Theme">
            <select
               id="settings__theme"
               value={app.settings.theme}
               onChange={(event) =>
                  update((settings) => ({
                     ...settings,
                     theme: event.currentTarget.value as ISettingsProps['theme'],
                  }))
               }
            >
               <option value="Dark">Dark</option>
               <option value="Light">Light</option>
               <option value="Monochrome">Monochrome</option>
            </select>
         </PreferenceField>
         <PreferenceField id="settings__info-height" label="Info row count">
            <input
               class={inputStyles['input--small']}
               id="settings__info-height"
               type="number"
               step="1"
               min="1"
               value={app.settings.infoRowCount}
               onChange={(event) => setNumber('infoRowCount', event.currentTarget)}
            />
         </PreferenceField>
         <PreferenceField id="settings__beat-numbering" label="Beat numbering">
            <select
               id="settings__beat-numbering"
               value={app.settings.beatNumbering}
               onChange={(event) =>
                  update((settings) => ({
                     ...settings,
                     beatNumbering: event.currentTarget.value as ISettingsProps['beatNumbering'],
                  }))
               }
            >
               <option value="beattime">Beat Time</option>
               <option value="jsontime">JSON Time</option>
               <option value="realtime">RT (MMSS)</option>
               <option value="realtimems">RT (MMSSms)</option>
            </select>
         </PreferenceField>
         <PreferenceField id="settings__rounding" label="Rounding">
            <input
               class={inputStyles['input--small']}
               id="settings__rounding"
               type="number"
               step="1"
               min="0"
               max={MAX_DISPLAY_ROUNDING}
               value={app.settings.rounding}
               onChange={(event) => setNumber('rounding', event.currentTarget)}
            />
         </PreferenceField>
         <div
            class={`${settingsPanelStyles['settings__field']} ${settingsPanelStyles['settings__field--check']}`}
         >
            <SettingsCheck
               id="settings__checks-persistent"
               type="checkbox"
               checked={app.settings.checks.persistent}
               label="Persistent checks preset"
               onChange={(event) =>
                  update((settings) => ({
                     ...settings,
                     checks: { ...settings.checks, persistent: event.currentTarget.checked },
                  }))
               }
            />
         </div>
         <PreferenceField id="settings__checks-preset" label="Checks preset">
            <select
               id="settings__checks-preset"
               value={app.settings.checks.preset}
               onChange={(event) =>
                  update((settings) => ({
                     ...settings,
                     checks: { ...settings.checks, preset: event.currentTarget.value },
                  }))
               }
            >
               <For each={['Default', 'Beginner', 'ScoreSaber', 'BeatLeader', 'Custom']}>
                  {(preset) => <option value={preset}>{preset}</option>}
               </For>
            </select>
         </PreferenceField>
         <div class={settingsPanelStyles['settings__actions']}>
            <input
               class={`${buttonsStyles['action-button']} ${settingsPanelStyles['settings__action']}`}
               id="settings__clear-button"
               type="button"
               value="Reset settings and presets"
               onClick={clear}
            />
         </div>
      </SettingsSection>
   );
}
