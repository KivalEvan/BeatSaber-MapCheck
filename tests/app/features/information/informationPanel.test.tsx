// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import type { IInformationData } from '../../../../src/types/information.ts';

let dispose: (() => void) | undefined;
afterEach(() => {
   dispose?.();
   document.body.replaceChildren();
   vi.resetModules();
});

async function setup(initialTab = 'info') {
   const { createSignal, createStore, flush } = await import('solid-js');
   const { render } = await import('@solidjs/web');
   const [activeMainTab, setActive] = createSignal(initialTab);
   const [sessionId, setSession] = createSignal<string | null>('map-a');
   const [loadError, setLoadError] = createSignal(false);
   const [workerError, setWorkerError] = createSignal<Error>();
   const [media, setMedia] = createStore({ duration: 120 });
   const [selection, setSelection] = createStore({
      characteristic: 'Standard',
      difficulty: 'Expert',
   });
   const [settings, setSettings] = createStore({ rounding: 3, infoRowCount: 10 });
   const pending: {
      signal: AbortSignal;
      resolve: (data: IInformationData) => void;
      reject: (error: Error) => void;
   }[] = [];
   const requestInformation = vi.fn(
      (_request: unknown, signal: AbortSignal) =>
         new Promise<IInformationData>((resolve, reject) =>
            pending.push({ signal, resolve, reject }),
         ),
   );
   vi.doMock('../../../../src/app/context.tsx', () => ({
      useApp: () => ({
         activeMainTab,
         selection,
         settings,
         requestInformation,
         session: () =>
            loadError()
               ? { kind: 'error' }
               : sessionId() === null
                 ? { kind: 'idle' }
                 : {
                      kind: 'ready',
                      id: sessionId(),
                      workerError: workerError(),
                      map: { media, metadata: { duration: 100, contributors: [] } },
                   },
      }),
   }));
   const { InformationPanel } =
      await import('../../../../src/app/features/information/InformationPanel.tsx');
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(() => InformationPanel(), host);
   return {
      host,
      flush,
      setActive,
      setSession,
      setLoadError,
      setWorkerError,
      setMedia,
      setSelection,
      setSettings,
      pending,
      requestInformation,
   };
}

function data(label: string): IInformationData {
   return {
      summary: { fields: [{ id: 'name', label: 'Name', values: [{ value: label }] }] },
      rows: [],
   };
}

it('coalesces hidden selection, rounding and duration changes into one latest request', async () => {
   const h = await setup();
   h.pending[0].resolve(data('original'));
   await Promise.resolve();
   h.flush();
   h.setActive('settings');
   h.flush();
   h.setSelection((draft) => {
      draft.difficulty = 'Hard';
   });
   h.setSettings((draft) => {
      draft.rounding = 1;
   });
   h.setActive('stats');
   h.flush();
   h.setMedia((draft) => {
      draft.duration = 150;
   });
   h.flush();
   expect(h.requestInformation).toHaveBeenCalledTimes(1);
   h.setActive('info');
   h.flush();
   expect(h.requestInformation).toHaveBeenCalledTimes(2);
   expect(h.requestInformation.mock.calls[1][0]).toEqual({
      loadId: 'map-a',
      characteristic: 'Standard',
      difficulty: 'Hard',
      rounding: 1,
      duration: 150,
   });
   expect(h.host.textContent).toContain('original');
   expect(h.host.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
   h.pending[1].resolve(data('latest'));
   await Promise.resolve();
   h.flush();
   h.setActive('settings');
   h.flush();
   h.setActive('info');
   h.flush();
   expect(h.requestInformation).toHaveBeenCalledTimes(2);
   expect(h.host.textContent).toContain('latest');
});

it('retains matching cached information after the loaded worker fails', async () => {
   const h = await setup();
   h.pending[0].resolve(data('cached information'));
   await Promise.resolve();
   h.flush();

   h.setWorkerError(new Error('Worker timed out.'));
   h.flush();
   expect(h.host.textContent).toContain('cached information');
   h.setSelection((draft) => {
      draft.difficulty = 'Hard';
   });
   h.flush();
   expect(h.host.textContent).not.toContain('cached information');
   expect(h.requestInformation).toHaveBeenCalledTimes(1);
});

it('aborts hidden consumers, ignores late completion and retries on return', async () => {
   const h = await setup();
   h.setActive('stats');
   h.flush();
   expect(h.pending[0].signal.aborted).toBe(true);
   h.setActive('info');
   h.flush();
   expect(h.pending).toHaveLength(2);
   h.pending[1].resolve(data('current'));
   await Promise.resolve();
   h.flush();
   h.pending[0].resolve(data('obsolete'));
   await Promise.resolve();
   h.flush();
   expect(h.host.textContent).toContain('current');
   expect(h.host.textContent).not.toContain('obsolete');
});

it('clears stale same-selection formatting after errors and ignores superseded errors', async () => {
   const h = await setup();
   h.pending[0].resolve(data('old rounding'));
   await Promise.resolve();
   h.flush();
   h.setSettings((draft) => {
      draft.rounding = 1;
   });
   h.flush();
   h.setSettings((draft) => {
      draft.rounding = 2;
   });
   h.flush();
   h.pending[1].reject(new Error('obsolete error'));
   await Promise.resolve();
   h.flush();
   expect(h.host.textContent).not.toContain('obsolete error');
   h.pending[2].reject(new Error('worker failed'));
   await Promise.resolve();
   h.flush();
   expect(h.host.textContent).toContain('worker failed');
   expect(h.host.textContent).not.toContain('old rounding');
   expect(h.host.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('false');
});

it('drops previous map data when a different map loads while Information is hidden', async () => {
   const h = await setup();
   h.pending[0].resolve(data('previous map'));
   await Promise.resolve();
   h.flush();
   h.setActive('settings');
   h.flush();
   h.setSession('map-b');
   h.flush();
   expect(h.host.textContent).not.toContain('previous map');
   expect(h.requestInformation).toHaveBeenCalledTimes(1);
   h.setSession('map-c');
   h.flush();
   h.setActive('info');
   h.flush();
   expect(h.requestInformation).toHaveBeenCalledTimes(2);
});

it.each([true, false])(
   'clears author rows through reset, failure and replacement (visible at reset: %s)',
   async (visible) => {
      const h = await setup();
      const authors = (name: string): IInformationData => ({
         ...data(name),
         rows: ['Mappers', 'Lighters'].map((label) => ({
            id: `info__${label.toLowerCase()}`,
            label,
            paginate: true,
            values: [`${name} ${label} A`, `${name} ${label} B`],
         })),
      });
      const readAuthors = () =>
         [...h.host.querySelectorAll('tr')]
            .filter((row) => /^(Mappers|Lighters)/.test(row.querySelector('th')?.textContent ?? ''))
            .flatMap((row) =>
               [...(row.querySelector('td')?.lastElementChild?.children ?? [])].map(
                  (item) => item.textContent,
               ),
            );
      h.pending[0].resolve(authors('Amber'));
      await Promise.resolve();
      h.flush();
      expect(readAuthors()).toEqual([
         'Amber Mappers A',
         'Amber Mappers B',
         'Amber Lighters A',
         'Amber Lighters B',
      ]);

      h.setSettings((draft) => {
         draft.rounding = 2;
      });
      h.flush();
      if (!visible) {
         h.setActive('stats');
         h.flush();
      }
      h.setSession(null);
      h.flush();
      expect(readAuthors()).toEqual([]);
      expect(h.pending[1].signal.aborted).toBe(true);

      h.setLoadError(true);
      h.setActive('info');
      h.flush();
      expect(readAuthors()).toEqual([]);
      expect(h.host.textContent).toContain('Load a map to view information.');
      h.setSession('map-b');
      h.setLoadError(false);
      h.flush();
      expect(readAuthors()).toEqual([]);
      h.pending[2].resolve(authors('Ocean'));
      await Promise.resolve();
      h.flush();
      h.pending[1].resolve(authors('Amber'));
      await Promise.resolve();
      h.flush();
      expect(readAuthors()).toEqual([
         'Ocean Mappers A',
         'Ocean Mappers B',
         'Ocean Lighters A',
         'Ocean Lighters B',
      ]);
   },
);
