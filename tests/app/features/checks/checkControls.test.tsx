// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';

let dispose: (() => void) | undefined;
afterEach(() => {
   dispose?.();
   document.body.replaceChildren();
   vi.resetModules();
});

it('gives Expert and Expert+ progression controls distinct accessible names', async () => {
   vi.doMock('../../../../src/app/context.tsx', () => ({
      useApp: () => ({
         checkParameters: () => ({ progression: { Expert: true, ExpertPlus: true } }),
         updateCheckParameter: vi.fn(),
      }),
   }));
   const { render } = await import('solid-js/web');
   const { CheckControl } = await import('../../../../src/app/features/checks/CheckControls.tsx');
   const { progressionDefinition } =
      await import('../../../../src/checks/general/progression.definition.ts');
   const host = document.createElement('div');
   document.body.append(host);
   dispose = render(
      () =>
         CheckControl({
            definition: progressionDefinition,
            control: progressionDefinition.controls[1],
         }),
      host,
   );

   expect(
      host.querySelector('#checks__control-progression-toggle-Expert')?.getAttribute('aria-label'),
   ).toBe('Difficulty Progression: Expert');
   expect(
      host
         .querySelector('#checks__control-progression-toggle-ExpertPlus')
         ?.getAttribute('aria-label'),
   ).toBe('Difficulty Progression: Expert+');
});
