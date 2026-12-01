// @vitest-environment jsdom

import { createInfo } from 'bsmap';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { MapSelection } from '../../../src/app/components/MapSelection.tsx';
import { fallbackSelection } from '../../../src/app/selection.ts';
import type { ISelectionState } from '../../../src/app/state.ts';

const context = vi.hoisted(() => ({ app: {} }));
vi.mock('../../../src/app/context.tsx', () => ({ useApp: () => context.app }));

const names = [...Object.getOwnPropertyNames(Object.prototype), 'CustomMode'];

it.each(names)('keeps %s selectable beside a recognized characteristic', (characteristic) => {
   const info = createInfo({
      difficulties: [
         { characteristic: 'Lawless', difficulty: 'Expert' },
         { characteristic: 'Standard', difficulty: 'Normal' },
      ],
   });
   // Permissive Info loading can preserve a characteristic outside bsmap's enum.
   Object.assign(info.difficulties[0], { characteristic });
   const fallback = fallbackSelection(info, { characteristic: null, difficulty: null });
   expect(fallback).toEqual({ characteristic: 'Standard', difficulty: 'Normal' });
   const [selection, setSelection] = createStore<ISelectionState>(fallback);
   context.app = {
      session: () => ({ kind: 'ready', map: { metadata: { info } } }),
      activeMainTab: () => 'info',
      selection,
      setSelection: (requested: ISelectionState) =>
         setSelection(fallbackSelection(info, requested)),
   };
   const host = document.createElement('div');
   document.body.append(host);
   let dispose: (() => void) | undefined;
   try {
      dispose = render(() => <MapSelection />, host);
      const labels = [...host.querySelectorAll<HTMLLabelElement>('#select-characteristic label')];
      expect(labels.map((label) => label.textContent)).toEqual(['Standard', characteristic]);
      expect(labels[1].querySelector('img')).toBeNull();
      const unknown = labels[1].control as HTMLInputElement;
      unknown.click();
      expect(unknown.checked).toBe(true);
      expect(selection).toMatchObject({ characteristic, difficulty: 'Expert' });
      expect(host.querySelector<HTMLInputElement>('#select-Expert')?.checked).toBe(true);
   } finally {
      dispose?.();
      host.remove();
   }
});
