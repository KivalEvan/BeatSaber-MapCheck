import panelStyles from '../../components/Panel.module.scss';
import buttonsStyles from '../../components/Buttons.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import { Show, createSignal, onMount } from 'solid-js';
import { pwaInstallState, requestPwaInstall, type PwaInstallState } from '../../pwaInstall.ts';
import { isOfflinePrepared, prepareOfflineAssets } from '../../../core/pwa/offline.ts';
import settingsPanelStyles from './SettingsPanel.module.scss';

type OfflineState = 'checking' | 'available' | 'preparing' | 'ready' | 'unavailable';

export function OfflineSection() {
   const [state, setState] = createSignal<OfflineState>('checking');
   const [error, setError] = createSignal<string | null>(null);
   const [installError, setInstallError] = createSignal<string | null>(null);

   onMount(() => {
      if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
         setState('unavailable');
         return;
      }
      void isOfflinePrepared().then((prepared) => setState(prepared ? 'ready' : 'available'));
   });

   const prepare = () => {
      const current = state();
      if (current !== 'available' && current !== 'ready') return;
      setError(null);
      setState('preparing');
      void prepareOfflineAssets().then(
         () => setState('ready'),
         (reason: unknown) => {
            setState('available');
            setError(reason instanceof Error ? reason.message : String(reason));
         },
      );
   };

   const install = () => {
      setInstallError(null);
      void requestPwaInstall().catch((reason: unknown) => {
         setInstallError(
            reason instanceof Error ? reason.message : 'The app could not be installed.',
         );
      });
   };

   const installLabel = (installState: PwaInstallState): string => {
      if (installState === 'installing') return 'Installing…';
      if (installState === 'installed') return 'Installed';
      return 'Install app';
   };

   return (
      <section
         class={`${panelStyles['panel']} ${panelStyles['panel--small']} ${panelStyles['panel--offset-half']} ${settingsPanelStyles['settings__section']} ${settingsPanelStyles['settings__offline']}`}
         aria-labelledby="offline-heading"
      >
         <h3 id="offline-heading">App and offline use</h3>
         <div class={settingsPanelStyles['settings__offline-option']}>
            <p>Install Map Check for faster access and offline use.</p>
            <button
               class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
               type="button"
               disabled={pwaInstallState() !== 'available'}
               aria-describedby="settings-install-status"
               onClick={install}
            >
               {installLabel(pwaInstallState())}
            </button>
            <div id="settings-install-status" role="status">
               {pwaInstallState() === 'available'
                  ? 'Ready to install.'
                  : pwaInstallState() === 'installed'
                    ? 'Map Check is installed.'
                    : pwaInstallState() === 'installing'
                      ? 'Complete installation in the browser prompt.'
                      : 'Installation is unavailable in this browser or the app is already installed.'}
            </div>
            <Show when={installError()}>
               {(message) => (
                  <div
                     class={`${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                     role="alert"
                  >
                     {message()}
                  </div>
               )}
            </Show>
         </div>
         <div class={settingsPanelStyles['settings__offline-option']}>
            <p>Download map-processing and analysis code for use without a connection.</p>
            <button
               class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
               type="button"
               disabled={state() === 'checking' || state() === 'unavailable'}
               aria-disabled={state() === 'preparing' || undefined}
               onClick={prepare}
            >
               {state() === 'preparing'
                  ? 'Preparing…'
                  : state() === 'ready'
                    ? 'Offline ready'
                    : 'Prepare'}
            </button>
            <div role="status">
               {state() === 'preparing'
                  ? 'Downloading offline assets…'
                  : state() === 'ready'
                    ? 'Map loading and checks are available offline.'
                    : state() === 'unavailable'
                      ? 'Offline preparation is unavailable in this browser.'
                      : ''}
            </div>
            <Show when={error()}>
               {(message) => (
                  <div
                     class={`${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                     role="alert"
                  >
                     {message()}
                  </div>
               )}
            </Show>
         </div>
      </section>
   );
}
