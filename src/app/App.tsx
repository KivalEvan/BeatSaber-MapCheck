import { createMemo, Show } from 'solid-js';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { LoadingBar } from './components/LoadingBar.tsx';
import { LoadWarnings } from './components/LoadWarnings.tsx';
import { MainTabs } from './components/MainTabs.tsx';
import { PwaStatus } from './components/PwaStatus.tsx';
import { AppProvider, useApp } from './context.tsx';
import { currentMedia } from './state.ts';
import appStyles from './App.module.scss';
import panelStyles from './components/Panel.module.scss';

function AppShell() {
   const app = useApp();
   const cover = createMemo(() => currentMedia(app)?.coverUrl);
   const readySession = () => {
      const session = app.session();
      return session.kind === 'ready' ? session : undefined;
   };

   return (
      <>
         <a class={appStyles['skip-link']} href="#main-content">
            Skip to main content
         </a>
         <div
            class={appStyles.backdrop}
            aria-hidden="true"
            data-visible={cover() ? '' : undefined}
            style={{ 'background-image': cover() ? `url("${cover()}")` : undefined }}
         />
         <div class={appStyles.wrapper}>
            <PwaStatus />
            <Header />
            <main class={appStyles.main} id="main-content" tabindex={-1}>
               <Show when={app.settingsError()}>
                  {(message) => (
                     <div
                        class={`${panelStyles['panel-status']} ${panelStyles['panel-status--error']}`}
                        role="alert"
                     >
                        {message()}
                     </div>
                  )}
               </Show>
               <LoadingBar />
               <LoadWarnings warnings={readySession()?.map.metadata.warnings} />
               <Show when={readySession()?.workerError}>
                  <div
                     class={`${panelStyles['panel-status']} ${panelStyles['panel-status--error']}`}
                     role="alert"
                  >
                     Map processing stopped. Reset the map and load it again to run checks or
                     compare.
                  </div>
               </Show>
               <MainTabs />
            </main>
            <Footer />
         </div>
      </>
   );
}

export function App() {
   return (
      <AppProvider>
         <AppShell />
      </AppProvider>
   );
}
