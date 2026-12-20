// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import checkResultsStyles from '../../../../src/app/features/checks/CheckResults.module.scss';
import type { IAnalysisSnapshot } from '../../../../src/types/checks/contracts.ts';

let dispose: (() => void) | undefined;
afterEach(() => {
   dispose?.();
   document.body.replaceChildren();
   vi.resetModules();
});

it('retains hidden formatting and applies the latest numbering, rounding and deduplication on return', async () => {
   const { createSignal, createStore, flush } = await import('solid-js');
   const { render } = await import('@solidjs/web');
   const [activeMainTab, setActive] = createSignal('checks');
   const [settings, setSettings] = createStore({
      beatNumbering: 'beattime',
      rounding: 3,
      deduplicateTime: true,
   });
   const location = { source: 'notes', index: 0, beat: 9.417, seconds: 4.431 };
   vi.doMock('../../../../src/app/context.tsx', () => ({
      useApp: () => ({
         activeMainTab,
         settings,
         analysis: () => ({
            kind: 'ready',
            availability: { general: true },
            results: {
               failures: [],
               general: [
                  {
                     id: 'example',
                     checkId: 'hotStart',
                     severity: 'warning',
                     message: [{ type: 'text', text: 'Locations' }],
                     locations: [location, { ...location, index: 1 }],
                  },
               ],
            },
         }),
      }),
   }));
   const { OutputBox } = await import('../../../../src/app/features/checks/CheckResults.tsx');
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(() => OutputBox({ general: true, onNavigateToCheck: vi.fn() }), host);
   const locations = () =>
      [...host.querySelectorAll(`.${checkResultsStyles['checks__output-time']}`)].map(
         (e) => e.textContent,
      );
   expect(locations()).toEqual(['9.417']);
   setActive('settings');
   flush();
   const observer = new MutationObserver(() => {});
   observer.observe(host, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
   });
   setSettings((draft) => {
      draft.rounding = 0;
      draft.beatNumbering = 'realtimems';
      draft.deduplicateTime = false;
   });
   flush();
   expect(observer.takeRecords()).toHaveLength(0);
   expect(locations()).toEqual(['9.417']);
   setActive('checks');
   flush();
   expect(locations()).toEqual(['0:04.431', '0:04.431']);
   expect(
      host.querySelector(`.${checkResultsStyles['checks__output-time']}`)?.getAttribute('title'),
   ).toBe('Beat 9');
   observer.takeRecords();
   setActive('settings');
   flush();
   setActive('checks');
   flush();
   expect(observer.takeRecords()).toHaveLength(0);
   observer.disconnect();
});

async function mountOutput(general: boolean, snapshot: IAnalysisSnapshot) {
   const { createStore, flush } = await import('solid-js');
   const { render } = await import('@solidjs/web');
   const [selection, setSelection] = createStore({
      characteristic: 'Standard',
      difficulty: 'Easy',
   });
   const beatmaps = ['Easy', 'Expert', 'ExpertPlus'].map((difficulty) => ({
      info: { characteristic: 'Standard', difficulty },
   }));
   vi.doMock('../../../../src/app/context.tsx', () => ({
      useApp: () => ({
         activeMainTab: () => 'checks',
         settings: { beatNumbering: 'beattime', rounding: 3, deduplicateTime: true },
         selection,
         session: () => ({ kind: 'ready', id: 'load', map: { metadata: { beatmaps } } }),
         analysis: () => ({
            kind: 'ready',
            availability: {
               general: true,
               difficulties: new Set(
                  beatmaps.map((beatmap) =>
                     JSON.stringify([beatmap.info.characteristic, beatmap.info.difficulty]),
                  ),
               ),
            },
            results: snapshot,
         }),
      }),
   }));
   const { OutputBox } = await import('../../../../src/app/features/checks/CheckResults.tsx');
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(() => OutputBox({ general, onNavigateToCheck: vi.fn() }), host);
   return {
      host,
      selectDifficulty(difficulty: string) {
         setSelection((draft) => {
            draft.difficulty = difficulty;
         });
         flush();
      },
   };
}

const failedSnapshot: IAnalysisSnapshot = {
   loadId: 'load',
   runId: 'run',
   scope: 'initial',
   general: [],
   difficulties: [
      {
         characteristic: 'Standard',
         difficulty: 'Easy',
         results: [
            {
               id: 'easy-hot-start',
               checkId: 'hotStart',
               code: 'hot-start',
               message: [{ type: 'text', text: 'Notes begin too early.' }],
            },
         ],
      },
      { characteristic: 'Standard', difficulty: 'Expert', results: [] },
      { characteristic: 'Standard', difficulty: 'ExpertPlus', results: [] },
   ],
   failures: [
      {
         checkId: 'audio',
         contextIndex: 0,
         target: 'general',
         name: 'Error',
         message: 'Audio decoding failed.',
      },
      {
         checkId: 'parity',
         contextIndex: 1,
         target: 'difficulty',
         name: 'Error',
         message: 'Easy parity analysis failed.',
      },
      {
         checkId: 'parity',
         contextIndex: 2,
         target: 'difficulty',
         name: 'Error',
         message: 'Expert parity analysis failed.',
      },
   ],
};

it('shows general check failures without reporting a clean success or unrelated difficulty failures', async () => {
   const { host } = await mountOutput(true, failedSnapshot);

   expect(host.querySelector('[role="alert"]')?.textContent).toContain('Audio decoding failed.');
   expect(host.textContent).not.toContain('parity analysis failed');
   expect(host.textContent).not.toContain('No issues found.');
   expect(host.textContent).not.toContain('checks completed successfully.');
});

it('keeps valid results and shows only failures for the selected difficulty', async () => {
   const { host, selectDifficulty } = await mountOutput(false, failedSnapshot);

   expect(host.textContent).toContain('Notes begin too early.');
   expect(host.textContent).toContain('Easy parity analysis failed.');
   expect(host.textContent).not.toContain('Expert parity analysis failed.');
   expect(host.textContent).not.toContain('Audio decoding failed.');

   selectDifficulty('Expert');
   expect(host.textContent).toContain('Expert parity analysis failed.');
   expect(host.textContent).not.toContain('Easy parity analysis failed.');
   expect(host.textContent).not.toContain('No issues found.');

   selectDifficulty('ExpertPlus');
   expect(host.querySelector('[role="alert"]')).toBeNull();
   expect(host.textContent).toContain('No issues found.');
});

it('separates a notice title from linked review guidance', async () => {
   const snapshot: IAnalysisSnapshot = {
      ...failedSnapshot,
      failures: [],
      difficulties: [
         {
            characteristic: 'Standard',
            difficulty: 'Easy',
            results: [
               {
                  id: 'wallVisibility.viewpoint-review',
                  checkId: 'wallVisibility',
                  code: 'viewpoint-review',
                  message: [
                     { type: 'text', text: 'Review wall and bomb visibility in game' },
                     { type: 'text', text: 'Check the applicable ' },
                     { type: 'link', text: 'wall rules', href: 'https://example.com/rules' },
                     { type: 'text', text: '.' },
                  ],
               },
               {
                  id: 'difficultyLabel.display-review',
                  checkId: 'difficultyLabel',
                  code: 'display-review',
                  message: [
                     { type: 'text', text: 'Check labels in game.' },
                     { type: 'text', text: 'Verify star order. ' },
                     { type: 'link', text: 'Criteria', href: 'https://example.com/criteria' },
                  ],
               },
            ],
         },
      ],
   };
   const { host } = await mountOutput(false, snapshot);

   expect(host.textContent).toContain(
      'Review wall and bomb visibility in game: Check the applicable wall rules.',
   );
   expect(host.querySelector('a')?.getAttribute('href')).toBe('https://example.com/rules');
   expect(host.textContent).toContain('Check labels in game. Verify star order. Criteria');
});
