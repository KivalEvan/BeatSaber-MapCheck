import { Show, createEffect, createMemo, createSignal } from 'solid-js';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { LoadingBar } from './components/LoadingBar.tsx';
import { MainTabs } from './components/MainTabs.tsx';
import { PwaStatus } from './components/PwaStatus.tsx';
import { AppProvider, useApp } from './context.tsx';
import appStyles from './App.module.scss';
import panelStatusStyles from './components/PanelStatus.module.scss';

function AppShell() {
   const app = useApp();
   const coverImage = createMemo(() => {
      const session = app.session();
      if (session.kind === 'ready') return session.map.media.coverUrl;
      const staged = app.stagedMedia();
      return session.kind === 'loading' && staged?.loadId === session.id
         ? staged.coverUrl
         : undefined;
   });
   const [retainedCoverImage, setRetainedCoverImage] = createSignal<string>();
   createEffect(() => {
      const source = coverImage();
      if (source) setRetainedCoverImage(source);
   });
   const displayedCoverImage = () => coverImage() ?? retainedCoverImage();

   return (
      <>
         <a class={appStyles['skip-link']} href="#main-content">
            Skip to main content
         </a>
         <div
            class={appStyles['shell-backdrop']}
            classList={{ [appStyles['shell-backdrop--visible']]: !!coverImage() }}
            onTransitionEnd={(event) => {
               if (event.propertyName === 'opacity' && !coverImage())
                  setRetainedCoverImage(undefined);
            }}
            aria-hidden="true"
         >
            <Show when={displayedCoverImage()}>
               {(source) => (
                  <img class={appStyles['shell-backdrop__image']} src={source()} alt="" />
               )}
            </Show>
         </div>
         <div class={`${appStyles.wrapper} ${appStyles['wrapper--shadow']}`}>
            <PwaStatus />
            <Header />
            <main class={appStyles.main} id="main-content" tabIndex={-1}>
               <Show when={app.settingsError()}>
                  {(message) => (
                     <div
                        class={`${panelStatusStyles['panel-status']} ${panelStatusStyles['panel-status--error']}`}
                        role="alert"
                     >
                        {message()}
                     </div>
                  )}
               </Show>
               <LoadingBar />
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
