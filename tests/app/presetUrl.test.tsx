// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import type { ICheckParameterSnapshot } from '../../src/types/checks/contracts';
import type { IInitialAnalysisContext } from '../../src/core/load/coordinator';
import type { ILoadedMap, MapSource } from '../../src/core/load/contracts';

const mocked = vi.hoisted(() => ({
   source: vi.fn(),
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
      async load(source: MapSource) {
         mocked.source(source);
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
   history.replaceState(null, '', '/');
   vi.clearAllMocks();
});

async function mount(query: string) {
   history.replaceState(null, '', `/${query}`);
   const { render } = await import('solid-js/web');
   const { AppProvider, useApp } = await import('../../src/app/context.tsx');
   let app: ReturnType<typeof useApp> | undefined;
   function Probe() {
      app = useApp();
      return <span>{app.checkPreset()}</span>;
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
   await Promise.resolve();
   return { app: app!, host };
}

it('applies a URL preset without a map, without changing the saved selection', async () => {
   const { SettingsRepository, DEFAULT_SETTINGS } =
      await import('../../src/core/settings/repository');
   new SettingsRepository().saveSettings({
      ...DEFAULT_SETTINGS,
      checks: { persistent: true, preset: 'Beginner' },
   });
   const { app, host } = await mount('?preset=beatsaber');
   expect(host.textContent).toBe('Beginner');
   expect(app.settings.checks.preset).toBe('Beginner');
   dispose?.();
   dispose = undefined;
   const valid = await mount('?preset=beatleader');
   expect(valid.host.textContent).toBe('BeatLeader');
   expect(valid.app.checkParameters().rankability.ruleset).toBe('BeatLeader');
   expect(valid.app.settings.checks.preset).toBe('Beginner');
});

it('uses the URL preset for initial analysis of a linked map', async () => {
   mocked.analyze.mockImplementation(
      async (request: {
         run: { loadId: string; runId: string; scope: string };
         parameters: ICheckParameterSnapshot;
      }) => ({
         ...request.run,
         general: [],
         difficulties: [],
         failures: [],
      }),
   );
   const { app } = await mount('?id=53137&preset=ScoreSaber');
   await vi.waitFor(() => expect(mocked.analyze).toHaveBeenCalledOnce());
   expect(mocked.source).toHaveBeenCalledWith({ kind: 'id', id: '53137' });
   const request = mocked.analyze.mock.calls[0][0] as { parameters: ICheckParameterSnapshot };
   expect(request.parameters.rankability.ruleset).toBe('ScoreSaber');
   expect(request.parameters.progression.enabled).toBe(true);
   expect(app.checkPreset()).toBe('ScoreSaber');
});

it('respects a later preset selection before loading a map', async () => {
   mocked.analyze.mockImplementation(
      async (request: { run: { loadId: string; runId: string; scope: string } }) => ({
         ...request.run,
         general: [],
         difficulties: [],
         failures: [],
      }),
   );
   const { app } = await mount('?preset=ScoreSaber');
   app.applyCheckPreset('BeatLeader');
   await app.load({ kind: 'id', id: '53137' });
   const request = mocked.analyze.mock.calls[0][0] as { parameters: ICheckParameterSnapshot };
   expect(app.checkPreset()).toBe('BeatLeader');
   expect(request.parameters.rankability.ruleset).toBe('BeatLeader');
});

it('reanalyses edits made during initial analysis before publishing ready results', async () => {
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
            general: [],
            difficulties: [
               {
                  characteristic: 'Standard',
                  difficulty: 'Expert',
                  results: [
                     {
                        id: 'rankability.ruleset',
                        checkId: 'rankability',
                        code: 'ruleset',
                        message: [
                           {
                              type: 'text',
                              text: `${request.parameters.rankability.ruleset}:${request.parameters.progression.enabled}`,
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
   const { app } = await mount('?preset=ScoreSaber');
   const load = app.load({ kind: 'id', id: '53137' });
   await vi.waitFor(() => expect(mocked.analyze).toHaveBeenCalledOnce());
   app.applyCheckPreset('BeatLeader');
   completeInitial();
   await vi.waitFor(() => expect(mocked.analyze).toHaveBeenCalledTimes(2));
   expect(app.session().kind).toBe('loading');
   expect(app.analysis().kind).toBe('running');
   app.updateCheckParameter('progression', 'enabled', true);
   completeRetry();
   await load;

   expect(app.session().kind).toBe('ready');
   expect(mocked.analyze).toHaveBeenCalledTimes(3);
   const latest = mocked.analyze.mock.calls[2][0] as { parameters: ICheckParameterSnapshot };
   expect(latest.parameters.rankability.ruleset).toBe('BeatLeader');
   expect(latest.parameters.progression.enabled).toBe(true);
   const run = app.analysis();
   expect(run.kind).toBe('ready');
   if (run.kind === 'ready')
      expect(run.results.difficulties[0].results[0].message[0].text).toBe('BeatLeader:true');
});

it('commits linked vision block limits together and rejects an inverted maximum', async () => {
   const { app } = await mount('?preset=Beginner');
   app.updateCheckParameter('visionBlock', 'minTime', 1);
   const snapshot = app.checkParameters();

   expect(snapshot.visionBlock.minTime).toBe(1);
   expect(snapshot.visionBlock.maxTime).toBe(1);
   expect(() => app.updateCheckParameter('visionBlock', 'maxTime', 0.5)).toThrow('maximum time');
   expect(app.checkParameters()).toBe(snapshot);
});
