import { For } from 'solid-js';
import { useApp } from '../../context.tsx';
import { SettingsCheck, SettingsSection } from './SettingsControls.tsx';

const choices = [
   ['lastVisited', 'Last Visited', 'last-visited'],
   ['info', 'Information', 'info'],
   ['checks', 'Checks', 'checks'],
   ['stats', 'Stats', 'stats'],
   ['compare', 'Compare', 'compare'],
   ['settings', 'Settings', 'settings'],
] as const;

export function DefaultTabSection() {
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
