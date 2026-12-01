// @vitest-environment jsdom

import { File as LocalFile } from 'node:buffer';
import { createInfo } from 'bsmap';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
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

it.each([60, 120, 240])(
   'collapses sub-threshold tempo metadata and renders base %s BPM',
   async (base) => {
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
               const summary = loaded?.metadata.bpm;
               const details = `${source} source, BPM spread ${below + above}`;
               expect(summary?.base, details).toBe(base);
               expect(summary?.minimum, details).toBeCloseTo(collapses ? base : minimum, 10);
               expect(summary?.maximum, details).toBeCloseTo(collapses ? base : maximum, 10);
               expect(
                  host.querySelector('[aria-label="Map metadata"] > span')?.textContent,
                  details,
               ).toBe(`${base} BPM`);
            }
         }
      } finally {
         dispose();
         unsubscribe();
         await coordinator.dispose();
         setSession({ kind: 'idle' });
      }
   },
);

it.each(['zip', 'bsl'])(
   'recovers from a failed %s load after an empty chooser event',
   async (ext) => {
      const settings = {
         load: { audio: true, cover: false, contributor: false },
         parse: { sorting: false, dataCheck: false, dataError: false },
         facts: { aprilFooled: 0 },
      };
      const coordinator = new LoadCoordinator({ getSettings: () => settings });
      load = async (source) => {
         await coordinator.load(source).catch(() => {});
      };
      const unsubscribe = coordinator.subscribe(({ session }) => setSession(session));
      const host = document.body.appendChild(document.createElement('div'));
      const dispose = render(() => <Header />, host);
      const file = host.querySelector<HTMLInputElement>('#input__file')!;
      const fetch = host.querySelector<HTMLButtonElement>('#input__search-button')!;
      const select = (files: readonly LocalFile[]) => {
         Object.defineProperty(file, 'files', { configurable: true, value: files });
         file.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const chosen = new LocalFile(['map'], 'fixture.' + ext);
      let fail!: (error: Error) => void;
      worker.load.mockReset();
      worker.load.mockImplementationOnce(
         () =>
            new Promise((_, reject) => {
               fail = reject;
            }),
      );
      try {
         file.focus();
         select([]);
         expect(worker.load).not.toHaveBeenCalled();
         expect(session().kind).toBe('idle');
         expect(document.activeElement).toBe(file);
         select([chosen]);
         expect(file.getAttribute('aria-disabled')).toBe('true');
         expect(fetch.getAttribute('aria-disabled')).toBe('true');
         await vi.waitFor(() => expect(worker.load).toHaveBeenCalledTimes(1));
         fail(new Error('Unreadable archive'));
         await vi.waitFor(() => expect(session().kind).toBe('error'));
         const error = host.querySelector('[role="alert"]');
         expect(error?.textContent).toContain('Unreadable archive');
         expect(file.getAttribute('aria-describedby')).toBe(error?.id);
         expect(file.getAttribute('aria-invalid')).toBe('true');
         expect(file.getAttribute('aria-disabled')).toBeNull();
         expect(fetch.getAttribute('aria-disabled')).toBeNull();
         expect(host.querySelector('header h2')).toBeNull();

         worker.load.mockResolvedValueOnce({
            info: createInfo({ song: { title: 'Recovered map' }, audio: { bpm: 120 } }),
            beatmaps: [],
            contributors: [],
            nested: false,
            audioInfo: null,
            duration: null,
         });
         select([chosen]);
         await vi.waitFor(() =>
            expect(host.querySelector('h2')?.textContent).toBe('Recovered map'),
         );
         expect(host.querySelector('[role="alert"]')).toBeNull();
         expect(host.querySelector('[aria-label="Map metadata"]')?.textContent).toContain(
            '- length',
         );
         expect(worker.load).toHaveBeenCalledTimes(2);
      } finally {
         dispose();
         host.remove();
         unsubscribe();
         coordinator.dispose();
         setSession({ kind: 'idle' });
         worker.load.mockReset();
      }
   },
);

it.each([
   [0, null, null],
   [-1, null, null],
   [1.5, null, 1.5],
   [2, 3, 3],
] as const)(
   'prepares duration from Info %s and AudioData %s',
   async (declared, timing, expected) => {
      const settings = {
         load: { audio: false, cover: false, contributor: false },
         parse: { sorting: false, dataCheck: false, dataError: false },
         facts: { aprilFooled: 0 },
      };
      const prepareAnalysis = vi.fn(async () => {});
      const coordinator = new LoadCoordinator({ getSettings: () => settings, prepareAnalysis });
      try {
         worker.load.mockResolvedValueOnce({
            info: createInfo({ audio: { bpm: 120, duration: declared } }),
            beatmaps: [],
            contributors: [],
            nested: false,
            audioInfo: timing === null ? null : { duration: timing, bpm: [] },
         });
         const result = await coordinator.load({
            kind: 'arrayBuffer',
            archive: new ArrayBuffer(0),
         });
         expect(result?.metadata.duration).toBe(expected);
         expect(prepareAnalysis).toHaveBeenCalledExactlyOnceWith(result, expect.anything());
      } finally {
         coordinator.dispose();
         worker.load.mockReset();
      }
   },
);
