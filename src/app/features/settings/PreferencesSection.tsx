import panelStyles from '../../components/Panel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';
import inputStyles from '../../components/Input.module.scss';
import { For } from 'solid-js';
import type { ISettingsProps } from '../../../types/settings.ts';
import { useApp } from '../../context.tsx';
import { SettingsCheck } from './SettingsControls.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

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
      <section
         class={`${panelStyles['panel']} ${panelStyles['panel--small']} ${panelStyles['panel--offset-half']} ${settingsPanelStyles['settings__section']}`}
         aria-labelledby="preferences-heading"
      >
         <h3 id="preferences-heading">Preferences</h3>
         <div class={settingsPanelStyles['settings__field']}>
            <label for="settings__theme">
               <span>Theme</span>
            </label>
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
         </div>
         <div class={settingsPanelStyles['settings__field']}>
            <label for="settings__info-height">
               <span>Info row count</span>
            </label>
            <input
               class={inputStyles['input--small']}
               id="settings__info-height"
               type="number"
               step="1"
               min="1"
               value={app.settings.infoRowCount}
               onChange={(event) => setNumber('infoRowCount', event.currentTarget)}
            />
         </div>
         <div class={settingsPanelStyles['settings__field']}>
            <label for="settings__beat-numbering">
               <span>Beat numbering</span>
            </label>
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
         </div>
         <div class={settingsPanelStyles['settings__field']}>
            <label for="settings__rounding">
               <span>Rounding</span>
            </label>
            <input
               class={inputStyles['input--small']}
               id="settings__rounding"
               type="number"
               step="1"
               min="0"
               value={app.settings.rounding}
               onChange={(event) => setNumber('rounding', event.currentTarget)}
            />
         </div>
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
         <div class={settingsPanelStyles['settings__field']}>
            <label for="settings__checks-preset">
               <span>Checks preset</span>
            </label>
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
         </div>
         <div class={settingsPanelStyles['settings__actions']}>
            <input
               class={`${buttonsStyles['action-button']} ${settingsPanelStyles['settings__action']}`}
               id="settings__clear-button"
               type="button"
               value="Reset settings and presets"
               onClick={clear}
            />
         </div>
      </section>
   );
}
