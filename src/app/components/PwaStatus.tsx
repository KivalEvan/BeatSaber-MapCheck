import { Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import buttonsStyles from './Buttons.module.scss';
import pwaStatusStyles from './PwaStatus.module.scss';
import { registerPwa, type IPwaRegistration } from '../../core/pwa/registration.ts';
import { useApp } from '../context.tsx';
import { capturePwaInstallPrompt, markPwaInstalled } from '../pwaInstall.ts';

export function PwaStatus() {
   const app = useApp();
   const [refreshReady, setRefreshReady] = createSignal(false);
   const [updateError, setUpdateError] = createSignal<string | null>(null);
   const [offlineReady, setOfflineReady] = createSignal(false);
   let registration: IPwaRegistration | null = null;
   let cachingWorkerAssets = false;

   onMount(() => {
      const offerInstall = (event: Event) => {
         capturePwaInstallPrompt(event);
      };
      window.addEventListener('beforeinstallprompt', offerInstall);
      window.addEventListener('appinstalled', markPwaInstalled);
      onCleanup(() => {
         window.removeEventListener('beforeinstallprompt', offerInstall);
         window.removeEventListener('appinstalled', markPwaInstalled);
      });
      void registerPwa({
         onNeedRefresh: () => setRefreshReady(true),
         onOfflineReady: () => setOfflineReady(true),
         onRegisterError: (error) =>
            setUpdateError(
               error instanceof Error ? error.message : 'Offline support could not start.',
            ),
      }).then((value) => {
         registration = value;
      });
   });

   createEffect(() => {
      if (app.session().kind !== 'ready' || !offlineReady() || cachingWorkerAssets) return;
      cachingWorkerAssets = true;
      void import('../../core/pwa/offline.ts')
         .then(({ prepareOfflineAssets }) => prepareOfflineAssets())
         .catch(() => {
            cachingWorkerAssets = false;
         });
   });

   const applyUpdate = () => {
      if (!registration) return;
      void registration.applyUpdate().catch((error: unknown) => {
         setRefreshReady(false);
         setUpdateError(error instanceof Error ? error.message : 'Update could not be applied.');
      });
   };

   return (
      <Show when={refreshReady() || updateError()}>
         <aside class={pwaStatusStyles['pwa-status']} role={updateError() ? 'alert' : 'status'}>
            <Show when={refreshReady()}>
               <span>A new version is ready.</span>
               <button
                  class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
                  type="button"
                  onClick={applyUpdate}
               >
                  Reload
               </button>
            </Show>
            <Show when={!refreshReady() && updateError()}>
               <span>{updateError()}</span>
               <button
                  class={buttonsStyles['action-button']}
                  type="button"
                  onClick={() => setUpdateError(null)}
               >
                  Dismiss
               </button>
            </Show>
         </aside>
      </Show>
   );
}
