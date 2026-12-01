import { expect, it } from 'vitest';
import type { IGameplaySnapshot } from '../../src/types/gameplayDiff.ts';
import { compareGameplaySnapshots } from '../../src/worker/gameplayDiff.ts';

it('consumes duplicate matches from the end of the source collection', () => {
   const before: IGameplaySnapshot = {
      loadId: 'before',
      selection: { characteristic: 'Standard', difficulty: 'Expert' },
      objects: [
         { kind: 'note', index: 0, beat: 4, fields: { posX: 1 } },
         { kind: 'note', index: 1, beat: 4, fields: { posX: 1 } },
      ],
   };
   const after: IGameplaySnapshot = {
      ...before,
      loadId: 'after',
      objects: [
         { kind: 'note', index: 0, beat: 4, fields: { posX: 1 } },
         { kind: 'note', index: 1, beat: 4, fields: { posX: 2 } },
      ],
   };

   const result = compareGameplaySnapshots(before, after);
   expect(result.counts).toEqual({ unchanged: 1, added: 0, removed: 0, modified: 1 });
   expect(result.changes).toEqual([
      {
         kind: 'note',
         status: 'modified',
         beat: 4,
         before: { index: 0, beat: 4, fields: { posX: 1 } },
         after: { index: 1, beat: 4, fields: { posX: 2 } },
         changedFields: ['posX'],
      },
   ]);
});
