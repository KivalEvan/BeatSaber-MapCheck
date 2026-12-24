// @vitest-environment jsdom

import { File as LocalFile } from 'node:buffer';
import { createInfo } from 'bsmap';
import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { Header } from '../../../src/app/components/Header.tsx';
import { LoadCoordinator } from '../../../src/core/load/coordinator.ts';
import type { LoadSession, MapSource } from '../../../src/core/load/contracts.ts';

const worker = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock('../../../src/worker/client.ts', () => ({
   MapWorkerClient: class {
      load = worker.load;
      subscribeToWorkerLoss() {
         return () => {};
      }
      terminate() {}
   },
}));

vi.mock('../../../src/app/context.tsx', () => ({
   useApp: () => ({ session, stagedMedia: () => null, load: (source: MapSource) => load(source) }),
}));

const [session, setSession] = createSignal<LoadSession>({ kind: 'idle' });
let load: (source: MapSource) => Promise<void>;

it('renders native BPM ranges and excludes editor-only tempo changes', async () => {
   const base = 120;
   const settings = {
      load: { audio: false, cover: false, contributor: false },
      parse: { sorting: false, dataCheck: false, dataError: false },
      facts: { aprilFooled: 0 },
   };
   const coordinator = new LoadCoordinator({ getSettings: () => settings });
   const unsubscribe = coordinator.subscribe(({ session }) => setSession(session));
   const host = document.createElement('div');
   const dispose = render(() => <Header />, host);
   try {
      for (const source of ['editor', 'timescale', 'audio'] as const) {
         for (const [below, above, collapses] of [
            [0, 0, true],
            [0.00045, 0.0005, true],
            [0.0005, 0.00055, false],
            [12, 23, false],
         ] as const) {
            const minimum = base - below;
            const maximum = base + above;
            const timeProcessor = {
               bpm: base,
               _bpmChange: source === 'editor' ? [{ BPM: minimum }, { BPM: maximum }] : [],
               _timeScale:
                  source === 'timescale'
                     ? [{ scale: base / minimum }, { scale: base / maximum }]
                     : [],
            };
            worker.load.mockResolvedValueOnce({
               info: createInfo({ audio: { bpm: base } }),
               beatmaps: [{ timeProcessor }],
               contributors: [],
               nested: false,
               audioInfo:
                  source === 'audio'
                     ? { duration: 30, bpm: [{ bpm: minimum }, { bpm: maximum }] }
                     : null,
               duration: 30,
            });
            const loaded = await coordinator.load({
               kind: 'arrayBuffer',
               archive: new ArrayBuffer(0),
            });
            flush();
            const summary = loaded?.metadata.bpm;
            const details = `${source} source, BPM spread ${below + above}`;
            expect(summary?.base, details).toBe(base);
            const constant = source === 'editor' || collapses;
            expect(summary?.minimum, details).toBeCloseTo(constant ? base : minimum, 10);
            expect(summary?.maximum, details).toBeCloseTo(constant ? base : maximum, 10);
            expect(
               host.querySelector('[aria-label="Map metadata"] > span')?.textContent,
               details,
            ).toBe(source !== 'editor' && below === 12 ? '108–143 BPM' : `${base} BPM`);
         }
      }
   } finally {
      dispose();
      unsubscribe();
      await coordinator.dispose();
      setSession({ kind: 'idle' });
   }
});

it('displays new map metadata after a failed file load', async () => {
   const coordinator = new LoadCoordinator({
      getSettings: () => ({
         load: { audio: false, cover: false, contributor: false },
         parse: { sorting: false, dataCheck: false, dataError: false },
         facts: { aprilFooled: 0 },
      }),
   });
   load = async (source) => {
      await coordinator.load(source).catch(() => {});
   };
   const unsubscribe = coordinator.subscribe(({ session }) => setSession(session));
   const host = document.body.appendChild(document.createElement('div'));
   const dispose = render(() => <Header />, host);
   const input = host.querySelector<HTMLInputElement>('#input__file')!;
   const file = new LocalFile(['map'], 'fixture.bsl');
   const select = (files: readonly LocalFile[]) => {
      Object.defineProperty(input, 'files', { configurable: true, value: files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
   };

   worker.load.mockReset();
   worker.load
      .mockImplementationOnce(async () => {
         // Simulate the browser dropping focus when staged media hides the source form.
         input.blur();
         throw new Error('Unreadable archive');
      })
      .mockResolvedValueOnce({
         info: createInfo({ song: { title: 'Recovered map' }, audio: { bpm: 120 } }),
         beatmaps: [],
         contributors: [],
         nested: false,
         audioInfo: null,
         duration: null,
      });
   try {
      input.focus();
      select([]);
      expect(worker.load).not.toHaveBeenCalled();
      select([file]);
      await vi.waitFor(() =>
         expect(host.querySelector('[role="alert"]')?.textContent).toContain('Unreadable archive'),
      );
      expect(host.querySelector('h2')).toBeNull();
      expect(document.activeElement).toBe(input);

      select([file]);
      await vi.waitFor(() => expect(host.querySelector('h2')?.textContent).toBe('Recovered map'));
      expect(host.querySelector('[role="alert"]')).toBeNull();
   } finally {
      dispose();
      host.remove();
      unsubscribe();
      await coordinator.dispose();
      setSession({ kind: 'idle' });
      worker.load.mockReset();
   }
});
