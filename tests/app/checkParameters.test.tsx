// @vitest-environment jsdom

import { flush } from 'solid-js';
import { afterEach, expect, it, vi } from 'vitest';
import type { ICheckParameterSnapshot } from '../../src/types/checks/contracts';
import type { IInitialAnalysisContext } from '../../src/core/load/coordinator';
import type { ILoadedMap } from '../../src/core/load/contracts';

const mocked = vi.hoisted(() => ({
   analyze: vi.fn(),
}));

vi.mock('../../src/worker/client.ts', () => ({
   MapWorkerClient: class {
      warmup() {
         return Promise.resolve();
      }
      analyze = mocked.analyze;
   },
}));

vi.mock('../../src/core/load/coordinator.ts', () => ({
   LoadCoordinator: class {
      private listener?: (event: unknown) => void;
      constructor(
         private readonly deps: {
            prepareAnalysis: (map: ILoadedMap, context: IInitialAnalysisContext) => Promise<void>;
         },
      ) {}
      subscribe(listener: (event: unknown) => void) {
         this.listener = listener;
         listener({ session: { kind: 'idle' }, stagedMedia: null });
         return () => {};
      }
      async load() {
         const id = 'load';
         this.listener?.({ session: { kind: 'loading', id }, stagedMedia: null });
         const entry = { characteristic: 'Standard', difficulty: 'Expert' };
         const map = {
            metadata: {
               info: { difficulties: [entry] },
               beatmaps: [{ info: entry, timeProcessor: { bpm: 120 } }],
               nested: false,
               duration: 60,
               loadSettings: { load: { audio: true, cover: false } },
            },
            media: { audioDecoded: true },
         } as unknown as ILoadedMap;
         await this.deps.prepareAnalysis(map, {
            loadId: id,
            signal: new AbortController().signal,
            reportProgress() {},
         });
         this.listener?.({
            session: { kind: 'ready', id, map, message: 'Ready' },
            stagedMedia: null,
         });
      }
      dispose() {}
   },
}));

let dispose: (() => void) | undefined;
afterEach(() => {
   dispose?.();
   document.body.replaceChildren();
   localStorage.clear();
   mocked.analyze.mockReset();
});

async function mount() {
   const { render } = await import('@solidjs/web');
   const { AppProvider, useApp } = await import('../../src/app/context.tsx');
   let app: ReturnType<typeof useApp> | undefined;
   function Probe() {
      app = useApp();
      return null;
   }
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(
      () => (
         <AppProvider>
            <Probe />
         </AppProvider>
      ),
      host,
   );
   return app!;
}

it('publishes results using the latest individual check settings after an initial load', async () => {
   let completeInitial!: () => void;
   const initial = new Promise<void>((resolve) => (completeInitial = resolve));
   let completeRetry!: () => void;
   const retry = new Promise<void>((resolve) => (completeRetry = resolve));
   mocked.analyze.mockImplementation(
      async (request: {
         run: { loadId: string; runId: string; scope: string };
         parameters: ICheckParameterSnapshot;
      }) => {
         if (mocked.analyze.mock.calls.length === 1) await initial;
         else if (mocked.analyze.mock.calls.length === 2) await retry;
         return {
            ...request.run,
            general: request.parameters.progression.enabled
               ? [
                    {
                       id: 'progression.test-result',
                       checkId: 'progression',
                       code: 'test-result',
                       message: [{ type: 'text', text: 'Progression enabled' }],
                    },
                 ]
               : [],
            difficulties: [
               {
                  characteristic: 'Standard',
                  difficulty: 'Expert',
                  results: [
                     {
                        id: 'hotStart.test-result',
                        checkId: 'hotStart',
                        code: 'test-result',
                        message: [
                           {
                              type: 'text',
                              text: `Hot Start threshold: ${request.parameters.hotStart.time}`,
                           },
                        ],
                     },
                  ],
               },
            ],
            failures: [],
         };
      },
   );
   const app = await mount();
   const load = app.load({ kind: 'id', id: '53137' });
   await vi.waitFor(() => expect(mocked.analyze).toHaveBeenCalledOnce());
   app.updateCheckParameter('hotStart', 'time', 2.5);
   completeInitial();
   await vi.waitFor(() => expect(mocked.analyze).toHaveBeenCalledTimes(2));
   expect(app.session().kind).toBe('loading');
   expect(app.analysis().kind).toBe('running');
   app.updateCheckParameter('progression', 'enabled', true);
   completeRetry();
   await load;
   flush();

   expect(app.session().kind).toBe('ready');
   expect(mocked.analyze).toHaveBeenCalledTimes(3);
   const latest = mocked.analyze.mock.calls[2][0] as { parameters: ICheckParameterSnapshot };
   expect(latest.parameters.hotStart.time).toBe(2.5);
   expect(latest.parameters.progression.enabled).toBe(true);
   const run = app.analysis();
   if (run.kind !== 'ready') throw new Error('Expected ready check results');
   expect(run.results.difficulties[0].results[0].message[0].text).toBe('Hot Start threshold: 2.5');
   expect(run.results.general.map(({ checkId }) => checkId)).toEqual(['progression']);
});

it('commits linked vision block limits together and rejects an inverted maximum', async () => {
   const app = await mount();
   app.updateCheckParameter('visionBlock', 'specific', 'time');
   app.updateCheckParameter('visionBlock', 'minTime', 1);
   flush();
   const snapshot = app.checkParameters();

   expect(snapshot.visionBlock.minTime).toBe(1);
   expect(snapshot.visionBlock.maxTime).toBe(1);
   expect(() => app.updateCheckParameter('visionBlock', 'maxTime', 0.5)).toThrow('maximum time');
   expect(app.checkParameters()).toBe(snapshot);
});
