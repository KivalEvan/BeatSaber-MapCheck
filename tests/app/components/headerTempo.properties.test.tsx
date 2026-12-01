// @vitest-environment jsdom

import { createInfo } from 'bsmap';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { Header } from '../../../src/app/components/Header.tsx';
import { LoadCoordinator } from '../../../src/core/load/coordinator.ts';
import type { LoadSession } from '../../../src/core/load/contracts.ts';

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
   useApp: () => ({ session, stagedMedia: () => null }),
}));

const [session, setSession] = createSignal<LoadSession>({ kind: 'idle' });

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
