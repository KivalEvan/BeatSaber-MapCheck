import { Show, createEffect, createSignal, onSettled } from 'solid-js';
import buttonsStyles from './Buttons.module.scss';
import pwaStatusStyles from './PwaStatus.module.scss';
import { registerPwa, type IPwaRegistration } from '../../core/pwa/registration.ts';
import { useApp } from '../context.tsx';
import { capturePwaInstallPrompt, markPwaInstalled } from '../pwaInstall.ts';

export function PwaStatus() {
   const app = useApp();
   const [refreshReady, setRefreshReady] = createSignal(false);
   const [updateError, setUpdateError] = createSignal<string | null>(null);
   const [applyingUpdate, setApplyingUpdate] = createSignal(false);
   const [offlineReady, setOfflineReady] = createSignal(false);
   let registration: IPwaRegistration | null = null;
   let cachingWorkerAssets = false;

   onSettled(() => {
      const offerInstall = (event: Event) => {
         capturePwaInstallPrompt(event);
      };
      window.addEventListener('beforeinstallprompt', offerInstall);
      window.addEventListener('appinstalled', markPwaInstalled);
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
      return () => {
         window.removeEventListener('beforeinstallprompt', offerInstall);
         window.removeEventListener('appinstalled', markPwaInstalled);
      };
   });

   createEffect(
      () => app.session().kind === 'ready' && offlineReady(),
      (ready) => {
         if (!ready || cachingWorkerAssets) return;
         cachingWorkerAssets = true;
         void import('../../core/pwa/offline.ts')
            .then(({ prepareOfflineAssets }) => prepareOfflineAssets())
            .catch(() => {
               cachingWorkerAssets = false;
            });
      },
   );

   const applyUpdate = () => {
      if (!registration || applyingUpdate()) return;
      setApplyingUpdate(true);
      setUpdateError(null);
      void registration
         .applyUpdate()
         .catch((error: unknown) =>
            setUpdateError(error instanceof Error ? error.message : 'Update could not be applied.'),
         )
         .finally(() => setApplyingUpdate(false));
   };

   return (
      <Show when={refreshReady() || updateError()}>
         <aside class={pwaStatusStyles['pwa-status']}>
            <Show when={refreshReady()}>
               <span role="status">
                  {applyingUpdate() ? 'Applying update…' : 'A new version is ready.'}
               </span>
               <button
                  class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
                  type="button"
                  aria-disabled={applyingUpdate() ? 'true' : 'false'}
                  onClick={applyUpdate}
               >
                  Reload
               </button>
            </Show>
            <Show when={updateError()}>
               <span role="alert">{updateError()}</span>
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
