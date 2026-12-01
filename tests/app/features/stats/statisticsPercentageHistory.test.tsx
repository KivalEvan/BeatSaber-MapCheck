// @vitest-environment jsdom

import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { EventRows, Value } from '../../../../src/app/features/stats/StatsTableRows.tsx';

const fixture = vi.hoisted(() => ({ model: (): unknown => undefined }));
vi.mock('../../../../src/app/features/stats/statsModel.ts', () => ({
   useStatsModel: () => fixture.model,
}));

it.each([
   [
      [0, 0],
      [0, 0],
   ],
   [
      [1, 0],
      [100, 0],
   ],
   [
      [1, 2],
      [33.3, 66.7],
   ],
   [
      [1, 999],
      [0.1, 99.9],
   ],
   [
      [999, 1],
      [99.9, 0.1],
   ],
] as const)('paints the displayed share of basic event counts %j', (counts, percentages) => {
   const total = counts[0] + counts[1];
   fixture.model = () => ({
      values: {},
      current: {
         beatmap: {
            stats: {
               basicEvents: Object.fromEntries(
                  counts.map((count, id) => [id, { total: count, chroma: 0, chromaOld: 0 }]),
               ),
            },
            eventNames: { 0: 'Back lasers', 1: 'Ring lights' },
         },
      },
   });
   const table = document.createElement('table');
   const dispose = render(
      () => (
         <tbody>
            <EventRows />
            <tr>
               <Value id="missing-value" />
            </tr>
         </tbody>
      ),
      table,
   );
   try {
      const all = [[total, total ? 100 : 0], ...counts.map((count, i) => [count, percentages[i]])];
      expect(
         [...table.querySelectorAll<HTMLTableCellElement>('td[aria-label]')].map((cell) => [
            cell.querySelector('strong')?.textContent,
            cell.querySelector('span')?.textContent,
            cell.style.getPropertyValue('--stats-fill').trim(),
            cell.getAttribute('aria-label'),
         ]),
      ).toEqual(
         all.map(([count, percentage]) => [
            String(count),
            `${percentage}%`,
            `${percentage}%`,
            `${count} events, ${percentage}% of basic events`,
         ]),
      );
      expect(table.querySelector('#missing-value > [aria-hidden="true"]')?.textContent).toBe(' ');
   } finally {
      dispose();
   }
});
