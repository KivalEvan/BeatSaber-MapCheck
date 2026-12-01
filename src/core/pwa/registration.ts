export interface IPwaRegistrationEvents {
   onNeedRefresh(): void;
   onOfflineReady(): void;
   onRegisterError(error: unknown): void;
}

export interface IPwaRegistration {
   /** Requests update activation and reloads after takeover, or immediately if no update is waiting. */
   applyUpdate(): Promise<void>;
}

const UPDATE_TIMEOUT_MS = 30_000;

function activateUpdate(
   serviceWorker: ServiceWorkerContainer,
   waiting: ServiceWorker,
): Promise<void> {
   return new Promise((resolve, reject) => {
      const cleanup = () => {
         clearTimeout(timeout);
         serviceWorker.removeEventListener('controllerchange', onControllerChange);
      };
      const onControllerChange = () => {
         if (serviceWorker.controller !== waiting) return;
         cleanup();
         resolve();
      };
      const timeout = window.setTimeout(() => {
         cleanup();
         reject(new Error('The update did not take control in time. Try Reload again.'));
      }, UPDATE_TIMEOUT_MS);
      serviceWorker.addEventListener('controllerchange', onControllerChange);
      if (serviceWorker.controller === waiting) {
         onControllerChange();
         return;
      }
      try {
         waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch (error) {
         cleanup();
         reject(error);
      }
   });
}

export async function registerPwa(
   events: IPwaRegistrationEvents,
): Promise<IPwaRegistration | null> {
   if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null;

   try {
      const { registerSW } = await import('virtual:pwa-register');
      const serviceWorker = navigator.serviceWorker;
      registerSW({
         onNeedRefresh: events.onNeedRefresh,
         onOfflineReady: events.onOfflineReady,
         onRegisterError: events.onRegisterError,
         // Only this tab's explicit update action can reload it.
         onNeedReload: () => {},
      });
      let update: Promise<void> | undefined;
      const applyUpdate = async () => {
         const registration = await serviceWorker.getRegistration();
         if (registration?.waiting) await activateUpdate(serviceWorker, registration.waiting);
         window.location.reload();
      };
      return {
         applyUpdate() {
            return (update ??= applyUpdate().finally(() => {
               update = undefined;
            }));
         },
      };
   } catch (error) {
      events.onRegisterError(error);
      return null;
   }
}
