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
            kind: 'active',
            error: false,
            download: session.stage === 'downloading',
         };
      }
      if (session.kind === 'ready')
         return {
            progress: 100,
            text: session.message,
            kind: 'complete',
            error: false,
            download: false,
         };
      if (session.kind === 'error')
         return {
            progress: 100,
            text: 'Load failed',
            kind: 'error',
            error: true,
            download: false,
         };
      lastId = null;
      lastProgress = 0;
      return {
         progress: 0,
         text: 'No map loaded',
         kind: 'idle',
         error: false,
         download: false,
      };
   });
   return (
      <div
         class={`${loadingBarStyles.loading} ${state().kind === 'complete' ? loadingBarStyles['loading--complete'] : ''}`}
         role={state().kind === 'active' ? 'progressbar' : undefined}
         aria-label={state().kind === 'active' ? 'Map loading progress' : undefined}
         aria-valuemin={state().kind === 'active' ? 0 : undefined}
         aria-valuemax={state().kind === 'active' ? 100 : undefined}
         aria-valuenow={state().kind === 'active' ? Math.round(state().progress) : undefined}
         aria-valuetext={state().kind === 'active' ? state().text : undefined}
      >
         <div
            class={`${loadingBarStyles.loading__bar} ${state().error ? loadingBarStyles['loading__bar--error'] : ''} ${state().download ? loadingBarStyles['loading__bar--download'] : ''}`}
            style={{ width: `${state().progress}%` }}
         />
         <span
            class={loadingBarStyles.loading__text}
            role={state().error ? undefined : 'status'}
            aria-hidden={state().error ? 'true' : undefined}
            title={state().text}
         >
            {state().text}
         </span>
      </div>
   );
}
