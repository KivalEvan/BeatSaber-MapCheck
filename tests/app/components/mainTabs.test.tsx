// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MainTab } from '../../../src/app/state.ts';

function deferred() {
   let resolve!: () => void;
   let reject!: (reason: Error) => void;
   const promise = new Promise<void>((yes, no) => {
      resolve = yes;
      reject = no;
   });
   return { promise, resolve, reject };
}

let dispose: (() => void) | undefined;

afterEach(() => {
   dispose?.();
   dispose = undefined;
   document.body.replaceChildren();
});

async function mountTabs(options: { initialTab?: MainTab; deferInformation?: boolean } = {}) {
   // Each instance needs fresh lazy-module caches, including failed imports.
   vi.resetModules();
   const { createSignal } = await import('solid-js');
   const { render } = await import('solid-js/web');
   const [activeMainTab, setActive] = createSignal<MainTab>(options.initialTab ?? 'info');
   const [session] = createSignal({ kind: 'idle' as const });
   const setActiveMainTab = vi.fn((tab: MainTab) => setActive(tab));
   const checks = deferred();
   const stats = deferred();
   const information = deferred();
   const panel = (text: string) => () => {
      const element = document.createElement('p');
      element.textContent = text;
      return element;
   };
   vi.doMock('../../../src/app/context.tsx', () => ({
      useApp: () => ({ activeMainTab, session, setActiveMainTab }),
   }));
   vi.doMock('../../../src/app/components/MapSelection.tsx', () => ({
      MapSelection: () => null,
   }));
   vi.doMock('../../../src/app/features/information/InformationPanel.tsx', async () => {
      if (options.deferInformation) await information.promise;
      return { InformationPanel: panel('Information content') };
   });
   vi.doMock('../../../src/app/features/checks/ChecksPanel.tsx', async () => {
      await checks.promise;
      return { ChecksPanel: panel('Checks content') };
   });
   vi.doMock('../../../src/app/features/stats/StatsPanel.tsx', async () => {
      await stats.promise;
      return { StatsPanel: panel('Stats content') };
   });
   vi.doMock('../../../src/app/features/settings/SettingsPanel.tsx', () => ({
      SettingsPanel: panel('Settings content'),
   }));
   const { MainTabs } = await import('../../../src/app/components/MainTabs.tsx');
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(() => MainTabs(), host);
   const tab = (name: MainTab) => host.querySelector<HTMLButtonElement>(`#tabs__${name}`)!;
   const content = (name: MainTab) => host.querySelector<HTMLElement>(`#panel__${name}`)!;
   if (!options.deferInformation && (options.initialTab ?? 'info') === 'info')
      await vi.waitFor(() => expect(content('info').textContent).toBe('Information content'));
   return { host, tab, content, checks, stats, information, activeMainTab, setActiveMainTab };
}

describe('MainTabs lazy navigation', () => {
   it('offers reload recovery if the initial panel fails to load', async () => {
      const view = await mountTabs({ deferInformation: true });
      expect(view.host.querySelector('[role="status"]')?.textContent).toContain(
         'Loading Information',
      );
      view.tab('info').focus();
      view.information.reject(new Error('Initial chunk unavailable'));
      await vi.waitFor(() => {
         expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
            'Could not load Information',
         );
      });
      const alert = view.host.querySelector('[role="alert"]')!;
      const reload = alert.querySelector('button')!;
      expect(reload.textContent).toBe('Reload application');
      expect(document.activeElement).toBe(view.tab('info'));
      reload.focus();
      expect(document.activeElement).toBe(reload);
      expect(view.tab('info').getAttribute('aria-selected')).toBe('true');
      expect(view.host.querySelector('[role="status"]')).toBeNull();

      view.tab('checks').click();
      view.checks.resolve();
      await vi.dynamicImportSettled();
      expect(view.activeMainTab()).toBe('checks');
      expect(view.content('checks').textContent).toBe('Checks content');
      expect(view.content('info').hidden).toBe(true);

      view.tab('info').click();
      expect(view.content('info').hidden).toBe(false);
      expect(view.content('info').querySelector('[role="alert"]')).toBe(alert);
   });

   it('recovers from a configured initial panel failure and allows another tab', async () => {
      const view = await mountTabs({ initialTab: 'checks' });
      expect(view.host.querySelector('[role="status"]')?.textContent).toContain('Loading Checks');
      view.checks.reject(new Error('Initial Checks chunk unavailable'));
      await vi.waitFor(() => {
         expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
            'Could not load Checks',
         );
      });
      expect(view.tab('checks').getAttribute('aria-selected')).toBe('true');
      expect(view.content('checks').querySelector('button')?.textContent).toBe(
         'Reload application',
      );

      view.tab('info').click();
      await vi.waitFor(() => expect(view.activeMainTab()).toBe('info'));
      expect(view.content('info').textContent).toBe('Information content');
      expect(view.content('checks').hidden).toBe(true);
   });

   it.each([
      ['checks', 'Checks'],
      ['stats', 'Stats'],
   ] as const)(
      'keeps the active content and announces pending %s navigation without a visible panel',
      async (target, label) => {
         const view = await mountTabs();
         view.tab(target).focus();
         view.tab(target).click();

         const status = view.host.querySelector('[role="status"]');
         expect(status?.textContent).toBe(`Loading ${label}…`);
         expect(status?.classList.contains('visually-hidden')).toBe(true);
         expect(status?.closest('[hidden], [aria-hidden="true"]')).toBeNull();
         expect(document.activeElement).toBe(view.tab(target));
         expect(view.tab('info').getAttribute('aria-selected')).toBe('true');
         expect(view.content('info').hidden).toBe(false);
         expect(view.content(target).hidden).toBe(true);
         expect(view.setActiveMainTab).not.toHaveBeenCalled();

         view[target].resolve();
         await vi.dynamicImportSettled();

         expect(view.activeMainTab()).toBe(target);
         expect(view.tab(target).getAttribute('aria-selected')).toBe('true');
         expect(view.content(target).hidden).toBe(false);
         expect(view.content(target).textContent).toBe(`${label} content`);
         expect(view.content('info').hidden).toBe(true);
         expect(view.host.querySelector('[role="status"]')).toBeNull();

         view.tab('info').click();
         expect(view.activeMainTab()).toBe('info');
         view.tab(target).click();
         expect(view.activeMainTab()).toBe(target);
         expect(view.host.querySelector('[role="status"]')).toBeNull();
      },
   );

   it('offers reload recovery after a failed chunk without replacing the active content', async () => {
      const view = await mountTabs();
      view.tab('checks').click();
      view.checks.reject(new Error('Chunk unavailable'));
      await vi.dynamicImportSettled();

      const alert = view.host.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('Could not load Checks');
      expect(alert?.textContent).toContain('You will need to load your map again');
      expect(alert?.querySelector('button')?.textContent).toBe('Reload application');
      expect(view.activeMainTab()).toBe('info');
      expect(view.content('info').hidden).toBe(false);
      expect(view.content('info').textContent).toBe('Information content');
      expect(view.setActiveMainTab).not.toHaveBeenCalled();
      expect(view.host.querySelector('[role="status"]')).toBeNull();

      view.tab('info').click();
      expect(view.host.querySelector('[role="alert"]')).toBeNull();
   });

   it.each(['resolve', 'reject'] as const)(
      'ignores an older preload %s after the newer selection succeeds',
      async (outcome) => {
         const view = await mountTabs();
         view.tab('checks').click();
         view.tab('stats').click();
         expect(view.host.querySelector('[role="status"]')?.textContent).toContain('Loading Stats');
         view.stats.resolve();
         await vi.waitFor(() => expect(view.activeMainTab()).toBe('stats'));
         if (outcome === 'resolve') view.checks.resolve();
         else view.checks.reject(new Error('Stale chunk failure'));
         await vi.dynamicImportSettled();
         expect(view.activeMainTab()).toBe('stats');
         expect(view.setActiveMainTab).toHaveBeenCalledExactlyOnceWith('stats');
         expect(view.host.querySelector('[role="status"]')).toBeNull();
         expect(view.host.querySelector('[role="alert"]')).toBeNull();
      },
   );

   it.each(['resolve', 'reject'] as const)(
      'ignores a preload %s after returning to an already loaded tab',
      async (outcome) => {
         const view = await mountTabs();
         view.tab('checks').click();
         view.tab('info').click();
         expect(view.host.querySelector('[role="status"]')).toBeNull();
         if (outcome === 'resolve') view.checks.resolve();
         else view.checks.reject(new Error('Stale chunk failure'));
         await vi.dynamicImportSettled();

         expect(view.activeMainTab()).toBe('info');
         expect(view.setActiveMainTab).toHaveBeenCalledExactlyOnceWith('info');
         expect(view.host.querySelector('[role="alert"]')).toBeNull();
         expect(view.content('checks').textContent).toBe('');
      },
   );

   it('does not update application state when a preload resolves after disposal', async () => {
      const view = await mountTabs();
      view.tab('checks').click();
      dispose!();
      dispose = undefined;
      view.checks.resolve();
      await vi.dynamicImportSettled();

      expect(view.setActiveMainTab).not.toHaveBeenCalled();
      expect(view.activeMainTab()).toBe('info');
      expect(view.host.childNodes).toHaveLength(0);
   });
});
