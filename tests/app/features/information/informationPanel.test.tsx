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
   const { createSignal } = await import('solid-js');
   const { createStore } = await import('solid-js/store');
   const { render } = await import('solid-js/web');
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
   h.setActive('settings');
   h.setSelection('difficulty', 'Hard');
   h.setSettings('rounding', 1);
   h.setActive('stats');
   h.setMedia('duration', 150);
   expect(h.requestInformation).toHaveBeenCalledTimes(1);
   h.setActive('info');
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
   h.setActive('settings');
   h.setActive('info');
   expect(h.requestInformation).toHaveBeenCalledTimes(2);
   expect(h.host.textContent).toContain('latest');
});

it('retains matching cached information after the loaded worker fails', async () => {
   const h = await setup();
   h.pending[0].resolve(data('cached information'));
   await Promise.resolve();

   h.setWorkerError(new Error('Worker timed out.'));
   expect(h.host.textContent).toContain('cached information');
   h.setSelection('difficulty', 'Hard');
   expect(h.host.textContent).not.toContain('cached information');
   expect(h.requestInformation).toHaveBeenCalledTimes(1);
});

it('aborts hidden consumers, ignores late completion and retries on return', async () => {
   const h = await setup();
   h.setActive('stats');
   expect(h.pending[0].signal.aborted).toBe(true);
   h.setActive('info');
   expect(h.pending).toHaveLength(2);
   h.pending[1].resolve(data('current'));
   await Promise.resolve();
   h.pending[0].resolve(data('obsolete'));
   await Promise.resolve();
   expect(h.host.textContent).toContain('current');
   expect(h.host.textContent).not.toContain('obsolete');
});

it('does not request on a hidden mount and reuses success only for its full key', async () => {
   const h = await setup('settings');
   expect(h.pending).toHaveLength(0);
   h.setActive('info');
   h.pending[0].resolve(data('cached'));
   await Promise.resolve();
   h.setActive('settings');
   h.setSettings('rounding', 1);
   h.setMedia('duration', 150);
   h.setSelection('characteristic', 'OneSaber');
   h.setSettings('rounding', 3);
   h.setMedia('duration', 120);
   h.setSelection('characteristic', 'Standard');
   h.setActive('info');
   expect(h.pending).toHaveLength(1);
   h.setSelection('characteristic', 'OneSaber');
   expect(h.pending).toHaveLength(2);
   h.setActive('settings');
   h.pending[1].reject(new Error('hidden failure'));
   await Promise.resolve();
   h.setActive('info');
   expect(h.pending).toHaveLength(3);
   expect(h.host.textContent).not.toContain('hidden failure');
});

it('clears stale same-selection formatting after errors and ignores superseded errors', async () => {
   const h = await setup();
   h.pending[0].resolve(data('old rounding'));
   await Promise.resolve();
   h.setSettings('rounding', 1);
   h.setSettings('rounding', 2);
   h.pending[1].reject(new Error('obsolete error'));
   await Promise.resolve();
   expect(h.host.textContent).not.toContain('obsolete error');
   h.pending[2].reject(new Error('worker failed'));
   await Promise.resolve();
   expect(h.host.textContent).toContain('worker failed');
   expect(h.host.textContent).not.toContain('old rounding');
   expect(h.host.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('false');
});

it.each(['map-b', null])(
   'drops previous map data while hidden on session change to %s',
   async (nextSession) => {
      const h = await setup();
      h.pending[0].resolve(data('previous map'));
      await Promise.resolve();
      h.setActive('settings');
      h.setSession(nextSession);
      expect(h.host.textContent).not.toContain('previous map');
      expect(h.requestInformation).toHaveBeenCalledTimes(1);
      h.setSession('map-c');
      h.setActive('info');
      expect(h.requestInformation).toHaveBeenCalledTimes(2);
   },
);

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
      expect(readAuthors()).toEqual([
         'Amber Mappers A',
         'Amber Mappers B',
         'Amber Lighters A',
         'Amber Lighters B',
      ]);

      h.setSettings('rounding', 2);
      if (!visible) h.setActive('stats');
      h.setSession(null);
      expect(readAuthors()).toEqual([]);
      expect(h.pending[1].signal.aborted).toBe(true);

      h.setLoadError(true);
      h.setActive('info');
      expect(readAuthors()).toEqual([]);
      expect(h.host.textContent).toContain('Load a map to view information.');
      h.setSession('map-b');
      h.setLoadError(false);
      expect(readAuthors()).toEqual([]);
      h.pending[2].resolve(authors('Ocean'));
      await Promise.resolve();
      h.pending[1].resolve(authors('Amber'));
      await Promise.resolve();
      expect(readAuthors()).toEqual([
         'Ocean Mappers A',
         'Ocean Mappers B',
         'Ocean Lighters A',
         'Ocean Lighters B',
      ]);
   },
);
