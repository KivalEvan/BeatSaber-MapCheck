import { expect, it, vi } from 'vitest';
import {
   createBookmarkSet,
   downloadBookmarkSet,
} from '../../../../src/app/features/checks/bookmark.ts';
import type { ICheckResult } from '../../../../src/types/checks/contracts.ts';

it.each([
   ['Standard', 'Expert'],
   ['OneSaber', 'Hard'],
   ['90Degree', 'ExpertPlus'],
])(
   'exports eligible location beats to the %s %s bookmark file',
   async (characteristic, difficulty) => {
      const anchor = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
      const createObjectUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:bookmarks');
      const revokeObjectUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.stubGlobal('document', { createElement: () => anchor, body: { append: vi.fn() } });
      try {
         for (const beat of [0, 0.125, 4, 24]) {
            const first = { source: 'notes', index: 0, beat, adjustedBeat: beat + 10, seconds: 30 };
            const beats = [
               { ...first, beat: beat + 1, index: 2, bookmark: true },
               first,
               { ...first, beat: beat + 0.25, index: 1, bookmark: false },
            ];
            const results: ICheckResult[] = [
               {
                  id: 'mixed',
                  checkId: 'first',
                  code: 'test',
                  message: [
                     { type: 'text', text: ' Early\n' },
                     { type: 'emphasis', text: '  warning ' },
                  ],
                  locations: beats,
               },
               { id: 'blank', checkId: 'fallback', code: 'test', message: [], locations: [first] },
               {
                  id: 'lighting',
                  checkId: 'lighting',
                  code: 'test',
                  message: [],
                  groupLocations: [{ group: first, groupId: 1, boxIndex: 0, item: first }],
               },
            ];
            downloadBookmarkSet(createBookmarkSet(results, characteristic, difficulty, '#a1b2c3'));
            expect(anchor.download).toBe(`MC.${characteristic}.${difficulty}.bookmarks.dat`);
            expect(anchor.href).toBe('blob:bookmarks');
            const blob = createObjectUrl.mock.lastCall?.[0];
            if (!(blob instanceof Blob)) throw new Error('Expected a bookmark file.');
            expect(blob.type).toBe('application/json');
            expect(JSON.parse(await blob.text())).toEqual({
               name: 'Map Check Auto-generated',
               characteristic,
               difficulty,
               color: '#a1b2c3',
               bookmarks: [
                  { beat, label: 'Early warning', text: '' },
                  { beat, label: 'fallback', text: '' },
                  { beat: beat + 1, label: 'Early warning', text: '' },
               ],
            });
            expect(beats.map((location) => location.beat)).toEqual([beat + 1, beat, beat + 0.25]);
         }
         expect(anchor.click).toHaveBeenCalledTimes(4);
         expect(anchor.remove).toHaveBeenCalledTimes(4);
         expect(revokeObjectUrl.mock.calls).toEqual(
            Array.from({ length: 4 }, () => ['blob:bookmarks']),
         );
      } finally {
         vi.unstubAllGlobals();
         vi.restoreAllMocks();
      }
   },
);
