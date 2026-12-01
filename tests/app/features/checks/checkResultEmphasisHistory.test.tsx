// @vitest-environment jsdom

import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { OutputBox } from '../../../../src/app/features/checks/CheckResults.tsx';
import checkResultsStyles from '../../../../src/app/features/checks/CheckResults.module.scss';
import type { ICheckResult } from '../../../../src/types/checks/contracts.ts';

const fixture = vi.hoisted(() => ({ results: { general: [] as ICheckResult[], failures: [] } }));
vi.mock('../../../../src/app/context.tsx', () => ({
   useApp: () => ({
      activeMainTab: () => 'checks',
      settings: { beatNumbering: 'beattime', rounding: 3, deduplicateTime: true },
      analysis: () => ({
         kind: 'ready',
         availability: { general: true },
         results: fixture.results,
      }),
   }),
}));

it.each(['text', 'locations', 'numbers'] as const)(
   'keeps ordinary %s result guidance outside label emphasis',
   (kind) => {
      const label = 'Review check';
      const prose = 'Plain <detail>';
      const emphasized = 'important note';
      const link = 'Review guidance';
      const extras =
         kind === 'locations'
            ? {
                 locations: [1, 3, 8].map((beat, index) => ({ source: 'colorNote', index, beat })),
              }
            : kind === 'numbers'
              ? { numbers: [12, 18] }
              : {};
      fixture.results.general = [
         {
            id: 'historical-format',
            checkId: 'hotStart',
            code: 'historical-format',
            message: [
               { type: 'text', text: label },
               { type: 'text', text: ` ${prose} ` },
               { type: 'emphasis', text: emphasized },
               { type: 'link', text: link, href: 'https://example.com/' },
            ],
            ...extras,
         },
      ];
      const host = document.createElement('div');
      const props = { general: true, onNavigateToCheck: vi.fn() };
      const dispose = render(() => OutputBox(props), host);
      try {
         const spans = [...host.querySelectorAll('span')];
         const title = spans.find((item) => item.textContent === label);
         const details = spans.find((item) => item.textContent === ` ${prose} `);
         expect(title?.closest('b')).toBeTruthy();
         expect(details).toBeDefined();
         expect(details?.closest('b')).toBeNull();
         expect(host.querySelector('detail')).toBeNull();
         expect(
            [...host.querySelectorAll('b')].some((item) => item.textContent === emphasized),
         ).toBe(true);
         const guidance = host.querySelector('a[href="https://example.com/"]');
         expect(guidance?.textContent).toBe(link);
         expect(guidance?.closest('b')).toBeNull();
         if (kind === 'locations') {
            expect(
               [...host.querySelectorAll('b')].some((item) => item.textContent?.endsWith('[3]:')),
            ).toBe(true);
            expect(
               [...host.querySelectorAll('[role="listitem"]')].map((item) => item.textContent),
            ).toEqual(['1', '3', '8']);
         }
         if (kind === 'numbers') {
            expect(host.textContent).toContain('12, 18');
            expect(
               [...host.querySelectorAll('b')].some((item) => item.textContent?.includes('12, 18')),
            ).toBe(false);
         }
      } finally {
         dispose();
      }
   },
);

it('retains each severity across text, number and timed results', () => {
   const expected = [
      ['info', 'Info', 'Info: no action necessary, take note.'],
      ['warning', 'Warning', 'Warning: not necessarily needed to be fixed, worth considering.'],
      ['error', 'Error', 'Error: should be fixed unless you know what you are doing.'],
      ['rank', 'Ranking', 'Ranking: for rankability reason.'],
      [undefined, null, null],
   ] as const;
   const layouts: readonly Pick<ICheckResult, 'numbers' | 'locations'>[] = [
      {},
      { numbers: [1, 4] },
      { locations: [{ source: 'colorNote', index: 0, beat: 2, seconds: 1 }] },
   ];
   fixture.results.general = expected.flatMap(([severity]) =>
      layouts.map<ICheckResult>((layout, index) => ({
         id: String(severity) + index,
         code: 'severity-test',
         checkId: 'hotStart',
         ...(severity ? { severity } : {}),
         message: [{ type: 'text', text: String(severity) + index }],
         ...layout,
      })),
   );
   const host = document.createElement('div');
   const props = { general: true, onNavigateToCheck: vi.fn() };
   const dispose = render(() => OutputBox(props), host);
   try {
      const rows = [...host.querySelectorAll('.' + checkResultsStyles['checks__output-result'])];
      expect(rows).toHaveLength(expected.length * layouts.length);
      for (const [index, row] of rows.entries()) {
         const [severity, label, title] = expected[Math.floor(index / layouts.length)];
         expect(row.textContent).toContain(String(severity) + (index % layouts.length));
         const span = row.querySelector('.' + checkResultsStyles['checks__output-severity']);
         expect(span?.textContent ?? null).toBe(label);
         expect(span?.getAttribute('title') ?? null).toBe(title);
      }
   } finally {
      dispose();
   }
});
