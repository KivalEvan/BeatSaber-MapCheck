import { createMemo } from 'solid-js';
import loadingBarStyles from './LoadingBar.module.scss';
import { useApp } from '../context.tsx';

export function LoadingBar() {
   const app = useApp();
   let lastId: string | null = null;
   let lastProgress = 0;
   const state = createMemo(() => {
      const session = app.session();
      if (session.kind === 'loading') {
         if (lastId !== session.id) {
            lastId = session.id;
            lastProgress = 0;
         }
         lastProgress = Math.max(lastProgress, session.progress);
         return {
            progress: lastProgress,
            text: session.message,
            kind: session.kind,
            download: session.stage === 'downloading',
         };
      }
      if (session.kind === 'idle') {
         lastId = null;
         lastProgress = 0;
         return { progress: 0, text: 'No map loaded', kind: session.kind };
      }
      return {
         progress: 100,
         text: session.kind === 'ready' ? session.message : 'Load failed',
         kind: session.kind,
      };
   });
   const isLoading = () => state().kind === 'loading';
   const hasError = () => state().kind === 'error';
   return (
      <div
         class={`${loadingBarStyles.loading} ${state().kind === 'ready' ? loadingBarStyles['loading--complete'] : ''}`}
         role={isLoading() ? 'progressbar' : undefined}
         aria-label={isLoading() ? 'Map loading progress' : undefined}
         aria-valuemin={isLoading() ? 0 : undefined}
         aria-valuemax={isLoading() ? 100 : undefined}
         aria-valuenow={isLoading() ? Math.round(state().progress) : undefined}
         aria-valuetext={isLoading() ? state().text : undefined}
      >
         <div
            class={`${loadingBarStyles.loading__bar} ${hasError() ? loadingBarStyles['loading__bar--error'] : ''} ${state().download ? loadingBarStyles['loading__bar--download'] : ''}`}
            style={{ width: `${state().progress}%` }}
         />
         <span
            class={loadingBarStyles.loading__text}
            role={hasError() ? undefined : 'status'}
            aria-hidden={hasError() ? 'true' : undefined}
            title={state().text}
         >
            {state().text}
         </span>
      </div>
   );
}
