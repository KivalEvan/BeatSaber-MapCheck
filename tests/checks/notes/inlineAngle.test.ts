import { createColorNote, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('inlineAngle', () => expectTestTrackLocations('inlineAngle'));

it.each([
   {
      name: 'does not flag a rotated arrow outside the sharp-angle limit',
      previousDirection: NoteDirection.DOWN,
      previousOffset: 0,
      direction: NoteDirection.LEFT,
      angleOffset: 45,
      expected: false,
   },
   {
      name: 'detects a rotated arrow within the sharp-angle limit',
      previousDirection: NoteDirection.DOWN,
      previousOffset: 22.5,
      direction: NoteDirection.UP_LEFT,
      angleOffset: -45,
      expected: true,
   },
   {
      name: 'does not assign a cut direction to a dot note',
      previousDirection: NoteDirection.UP,
      previousOffset: 0,
      direction: NoteDirection.ANY,
      angleOffset: 0,
      expected: false,
   },
])('$name', ({ previousDirection, previousOffset, direction, angleOffset, expected }) => {
   const [template] = getInput('inlineAngle');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({
            time: 1,
            posX: 1,
            posY: 1,
            color: 0,
            direction: previousDirection,
            angleOffset: previousOffset,
         }),
         createColorNote({
            time: 1.25,
            posX: 1,
            posY: 1,
            color: 0,
            direction,
            angleOffset,
         }),
      ];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.chains = [];
   });

   const results = runCheck('inlineAngle', input);
   if (expected)
      expect(results).toMatchObject([
         { code: 'inline-sharp-angle', locations: [{ source: 'colorNote', index: 1, beat: 1.25 }] },
      ]);
   else expect(results).toEqual([]);
});
