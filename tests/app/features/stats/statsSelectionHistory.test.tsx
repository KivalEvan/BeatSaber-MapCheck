// @vitest-environment jsdom

import { createInfo } from 'bsmap';
import { render } from '@solidjs/web';
import { createStore, flush } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { MapSelection } from '../../../../src/app/components/MapSelection';
import { StatsPanel } from '../../../../src/app/features/stats/StatsPanel';
import { fallbackSelection } from '../../../../src/app/selection';
import type { ISelectionState } from '../../../../src/app/state';
import { buildNoteDistributions } from '../../../../src/worker/noteDistributions';
import { buildStatsDto } from '../../../../src/worker/stats';
import { prepareSerializedBeatmap } from '../../../prepareSerializedBeatmap';

const fixture = vi.hoisted(() => ({ app: {} }));
vi.mock('../../../../src/app/context.tsx', () => ({ useApp: () => fixture.app }));

it('updates Statistics on difficulty and characteristic changes', () => {
   const counts = [4, 2, 6, 5];
   const chartKeys = (['Standard', 'OneSaber'] as const).flatMap((characteristic) =>
      (['Easy', 'Expert'] as const).map((difficulty) => ({ characteristic, difficulty })),
   );
   const info = createInfo({
      audio: { bpm: 120 },
      difficulties: chartKeys.map((key, i) => ({ ...key, njs: 8 + i })),
   });
   info.difficulties.reverse();
   const chartIndex = (key: ISelectionState) =>
      chartKeys.findIndex(
         (candidate) =>
            candidate.characteristic === key.characteristic &&
            candidate.difficulty === key.difficulty,
      );
   const duration = 20;
   const beatmaps = info.difficulties.map((entry) => {
      const chart = prepareSerializedBeatmap(
         info,
         entry,
         {
            version: '3.0.0',
            colorNotes: Array.from({ length: counts[chartIndex(entry)] }, (_, i) => ({
               b: i + 1,
               x: 1,
               y: 1,
               c: 0,
               d: 1,
            })),
         },
         3,
      );
      return {
         info: chart.info,
         ...buildStatsDto(chart, duration),
         noteDistributions: buildNoteDistributions(chart.noteContainer),
         stats: chart.stats,
      };
   });
   const [selection, setSelection] = createStore<ISelectionState>(
      fallbackSelection(info, { characteristic: 'Standard', difficulty: 'Easy' }),
   );
   fixture.app = {
      session: () => ({ kind: 'ready', map: { metadata: { info, beatmaps, duration } } }),
      activeMainTab: () => 'stats',
      selection,
      setSelection: (next: ISelectionState) => setSelection(() => fallbackSelection(info, next)),
   };
   const host = document.body.appendChild(document.createElement('div'));
   const dispose = render(
      () => (
         <>
            <MapSelection />
            <StatsPanel />
         </>
      ),
      host,
   );
   const expectStats = (expectedIndex: number) => {
      expect(chartIndex(selection)).toBe(expectedIndex);
      expect(host.querySelector('#stats__table-nc-total')?.textContent).toBe(
         String(counts[expectedIndex]),
      );
      expect(host.querySelector('#stats__table-nps-overall')?.textContent).toBe(
         String(counts[expectedIndex] / duration),
      );
      expect(Number(host.querySelector('#stats__table-settings-njs')?.textContent)).toBe(
         8 + expectedIndex,
      );
   };
   const select = (value: string, expectedIndex: number) => {
      host.querySelector<HTMLInputElement>('#select-' + value)!.click();
      flush();
      expectStats(expectedIndex);
   };
   try {
      expectStats(0);
      select('Expert', 1);
      select('OneSaber', 3);
      select('Easy', 2);
      select('Standard', 0);
      select('Expert', 1);
   } finally {
      dispose();
      host.remove();
   }
});
