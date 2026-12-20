import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import type { ILoadSessionReady } from '../../../core/load/contracts.ts';
import type { IInformationData, IInformationRequest } from '../../../types/information.ts';
import { getErrorMessage, isAbortError } from '../../../utils.ts';
import type { useApp } from '../../context.tsx';

type InformationApp = Pick<
   ReturnType<typeof useApp>,
   'session' | 'activeMainTab' | 'selection' | 'settings' | 'requestInformation'
>;

interface ICachedInformation {
   readonly loadId: string;
   readonly key: string;
   readonly data: IInformationData;
}

type InformationState =
   | { readonly kind: 'idle' | 'loading'; readonly cached: ICachedInformation | null }
   | { readonly kind: 'failed'; readonly cached: null; readonly message: string };

function informationRequest(
   app: InformationApp,
   { id, map }: ILoadSessionReady,
): IInformationRequest | null {
   const { characteristic, difficulty } = app.selection;
   if (!characteristic || !difficulty) return null;
   return {
      loadId: id,
      characteristic,
      difficulty,
      rounding: app.settings.rounding,
      duration: map.media.duration ?? map.metadata.duration,
   };
}

export function createInformationModel(app: InformationApp) {
   const [state, setState] = createSignal<InformationState>({ kind: 'idle', cached: null });

   createEffect(
      () => {
         const session = app.session();
         const ready = session.kind === 'ready' ? session : null;
         // Selection and formatting edits only matter while the panel is visible.
         const visible = app.activeMainTab() === 'info';
         return {
            loadId: ready?.id,
            request: visible && ready ? informationRequest(app, ready) : null,
            workerUnavailable: visible && !!ready?.workerError,
         };
      },
      ({ loadId, request, workerUnavailable }) => {
         const previous = untrack(state).cached;
         const cached = previous?.loadId === loadId ? previous : null;
         const key = JSON.stringify(request);
         if (cached?.key === key) {
            setState({ kind: 'idle', cached });
            return;
         }
         if (!request || workerUnavailable) {
            // A failed worker can only serve a matching cached result.
            setState({ kind: 'idle', cached: workerUnavailable ? null : cached });
            return;
         }

         // Keep the last result visible during refresh. Hiding or switching the map cancels this request.
         const controller = new AbortController();
         setState({ kind: 'loading', cached });
         void app.requestInformation(request, controller.signal).then(
            (data) => {
               if (controller.signal.aborted) return;
               setState({ kind: 'idle', cached: { loadId: request.loadId, key, data } });
            },
            (error: unknown) => {
               if (controller.signal.aborted || isAbortError(error)) return;
               setState({ kind: 'failed', cached: null, message: getErrorMessage(error) });
            },
         );
         return () => controller.abort();
      },
   );

   return {
      data: createMemo(() => state().cached?.data),
      loading: () => state().kind === 'loading',
      errorMessage: () => {
         const current = state();
         return current.kind === 'failed' ? current.message : null;
      },
   };
}
