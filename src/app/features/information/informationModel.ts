import { createEffect, createMemo, createSignal, onCleanup, untrack } from 'solid-js';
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

   createEffect(() => {
      const session = app.session();
      const previous = untrack(state).cached;
      const cached = session.kind === 'ready' && previous?.loadId === session.id ? previous : null;
      // Hidden panels track map replacement, but do not subscribe to selection or formatting edits.
      if (app.activeMainTab() !== 'info' || session.kind !== 'ready') {
         setState({ kind: 'idle', cached });
         return;
      }
      const request = informationRequest(app, session);
      const key = JSON.stringify(request);
      if (cached?.key === key) {
         setState({ kind: 'idle', cached });
         return;
      }
      if (!request || session.workerError) {
         // A failed worker can only serve a matching cached result.
         setState({ kind: 'idle', cached: session.workerError ? null : cached });
         return;
      }

      // Keep the last result visible during refresh. Hiding or switching the map cancels this request.
      const controller = new AbortController();
      onCleanup(() => controller.abort());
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
   });

   return {
      data: createMemo(() => state().cached?.data),
      loading: () => state().kind === 'loading',
      errorMessage: () => {
         const current = state();
         return current.kind === 'failed' ? current.message : null;
      },
   };
}
