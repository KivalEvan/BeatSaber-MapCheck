export interface IPwaRegistrationEvents {
   onNeedRefresh(): void;
   onOfflineReady(): void;
   onRegisterError(error: unknown): void;
}

export interface IPwaRegistration {
   /** Requests update activation and reloads after takeover, or immediately if no update is waiting. */
   applyUpdate(): Promise<void>;
}

export async function registerPwa(
   events: IPwaRegistrationEvents,
): Promise<IPwaRegistration | null> {
   if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null;

   try {
      const { registerSW } = await import('virtual:pwa-register');
      const serviceWorker = navigator.serviceWorker;
      let reloadRequested = false;
      const reloadAfterUpdate = () => {
         if (!reloadRequested) return;
         reloadRequested = false;
         serviceWorker.removeEventListener('controllerchange', reloadAfterUpdate);
         window.location.reload();
      };
      const updateSW = registerSW({
         onNeedRefresh: events.onNeedRefresh,
         onOfflineReady: events.onOfflineReady,
         onRegisterError: events.onRegisterError,
         onNeedReload: reloadAfterUpdate,
      });
      return {
         async applyUpdate() {
            reloadRequested = true;
            // Workbox's isUpdate flag can remain false for updates during a first visit.
            serviceWorker.addEventListener('controllerchange', reloadAfterUpdate);
            try {
               const registration = await serviceWorker.getRegistration();
               if (!registration?.waiting) {
                  reloadAfterUpdate();
                  return;
               }
               await updateSW(true);
            } catch (error) {
               reloadRequested = false;
               serviceWorker.removeEventListener('controllerchange', reloadAfterUpdate);
               throw error;
            }
         },
      };
   } catch (error) {
      events.onRegisterError(error);
      return null;
   }
}
