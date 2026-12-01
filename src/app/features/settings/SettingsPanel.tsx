import panelStyles from '../../components/Panel.module.scss';
import { BeatmapLoadingSection } from './BeatmapLoadingSection.tsx';
import { DefaultTabSection } from './DefaultTabSection.tsx';
import { PreferencesSection } from './PreferencesSection.tsx';
import { OfflineSection } from './OfflineSection.tsx';
import settingsPanelStyles from './SettingsPanel.module.scss';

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
