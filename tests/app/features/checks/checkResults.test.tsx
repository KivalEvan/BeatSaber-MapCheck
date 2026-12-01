// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import checkResultsStyles from '../../../../src/app/features/checks/CheckResults.module.scss';

let dispose: (() => void) | undefined;
afterEach(() => {
   dispose?.();
   document.body.replaceChildren();
   vi.resetModules();
});

it('retains hidden formatting and applies the latest numbering, rounding and deduplication on return', async () => {
   const { createSignal } = await import('solid-js');
   const { createStore } = await import('solid-js/store');
   const { render } = await import('solid-js/web');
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
   dispose = render(() => OutputBox({ general: true }), host);
   const locations = () =>
      [...host.querySelectorAll(`.${checkResultsStyles['checks__output-time']}`)].map(
         (e) => e.textContent,
      );
   expect(locations()).toEqual(['9.417']);
   setActive('settings');
   const observer = new MutationObserver(() => {});
   observer.observe(host, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
   });
   setSettings({ rounding: 0, beatNumbering: 'realtimems', deduplicateTime: false });
   expect(observer.takeRecords()).toHaveLength(0);
   expect(locations()).toEqual(['9.417']);
   setActive('checks');
   expect(locations()).toEqual(['0:04.431', '0:04.431']);
   expect(
      host.querySelector(`.${checkResultsStyles['checks__output-time']}`)?.getAttribute('title'),
   ).toBe('Beat 9');
   observer.takeRecords();
   setActive('settings');
   setActive('checks');
   expect(observer.takeRecords()).toHaveLength(0);
   observer.disconnect();
});
