import panelStyles from '../../components/Panel.module.scss';
import { useApp } from '../../context.tsx';
import { SettingsCheck } from './SettingsControls.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

export function DefaultTabSection() {
   const app = useApp();
   const update = app.updateSettings;
   return (
      <section
         class={`${panelStyles['panel']} ${panelStyles['panel--small']} ${panelStyles['panel--offset-half']} ${settingsPanelStyles['settings__section']}`}
         role="radiogroup"
         aria-labelledby="default-tab-heading"
      >
         <h3 id="default-tab-heading">Default tab</h3>
         <SettingsCheck
            id="settings__show-last-visited"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'lastVisited'}
            label="Last Visited"
            onChange={() => update((settings) => ({ ...settings, show: 'lastVisited' }))}
         />
         <SettingsCheck
            id="settings__show-info"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'info'}
            label="Information"
            onChange={() => update((settings) => ({ ...settings, show: 'info' }))}
         />
         <SettingsCheck
            id="settings__show-checks"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'checks'}
            label="Checks"
            onChange={() => update((settings) => ({ ...settings, show: 'checks' }))}
         />
         <SettingsCheck
            id="settings__show-stats"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'stats'}
            label="Stats"
            onChange={() => update((settings) => ({ ...settings, show: 'stats' }))}
         />
         <SettingsCheck
            id="settings__show-compare"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'compare'}
            label="Compare"
            onChange={() => update((settings) => ({ ...settings, show: 'compare' }))}
         />
         <SettingsCheck
            id="settings__show-settings"
            type="radio"
            name="settings__radio"
            checked={app.settings.show === 'settings'}
            label="Settings"
            onChange={() => update((settings) => ({ ...settings, show: 'settings' }))}
         />
      </section>
   );
}
