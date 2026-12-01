import { SettingsSection } from './SettingsControls.tsx';
import buttonsStyles from '../../components/Buttons.module.scss';
import panelStatusStyles from '../../components/PanelStatus.module.scss';
import { Show, createSignal, onCleanup, onMount } from 'solid-js';
import { pwaInstallState, requestPwaInstall, type PwaInstallState } from '../../pwaInstall.ts';
import {
   canPrepareOfflineAssets,
   prepareOfflineAssets,
   watchOfflineReadiness,
} from '../../../core/pwa/offline.ts';
import settingsPanelStyles from './SettingsPanel.module.scss';

type OfflineState = 'checking' | 'available' | 'preparing' | 'ready' | 'unavailable';

const installStatus: Readonly<Record<PwaInstallState, string>> = {
   available: 'Ready to install.',
   installed: 'Map Check is installed.',
   installing: 'Complete installation in the browser prompt.',
   unavailable: 'Installation is unavailable in this browser or the app is already installed.',
};

const errorClass = `${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`;

function OfflineError(props: { readonly message: string | null }) {
   return (
      <Show when={props.message}>
         <div class={errorClass} role="alert">
            {props.message}
         </div>
      </Show>
   );
}

export function OfflineSection() {
   const [state, setState] = createSignal<OfflineState>('checking');
   const [error, setError] = createSignal<string | null>(null);
   const [installError, setInstallError] = createSignal<string | null>(null);

   onMount(() => {
      if (!canPrepareOfflineAssets()) {
         setState('unavailable');
         return;
      }
      onCleanup(
         watchOfflineReadiness((prepared) => {
            if (state() === 'preparing') return;
            setState(prepared ? 'ready' : 'available');
            if (prepared) setError(null);
         }),
      );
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
      <SettingsSection
         id="offline-heading"
         heading="App and offline use"
         class={settingsPanelStyles['settings__offline']}
      >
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
               {installStatus[pwaInstallState()]}
            </div>
            <OfflineError message={installError()} />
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
            <OfflineError message={error()} />
         </div>
      </SettingsSection>
   );
}
