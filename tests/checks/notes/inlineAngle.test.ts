import { createColorNote, NoteDirection, createInfo, createInfoBeatmap, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { expectTestTrackLocations, getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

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

it.each([0, 1] as const)(
   'retains earlier notes inside the Inline Angle window (saber %i)',
   (color) => {
      const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
      const maxTime = 0.125;
      for (const bpm of [60, 120, 240]) {
         const info = createInfo({ audio: { bpm } });
         for (const [seconds, hit] of [
            [0, false],
            [1 / 16, true],
            [1 / 8, true],
            [5 / 32, false],
         ] as const) {
            for (const direction of [NoteDirection.UP, NoteDirection.DOWN]) {
               const previousBeat = 4 + bpm / 480;
               const beat = previousBeat + (seconds * bpm) / 60;
               const x = 1 + color;
               const jsonDifficulty: v3.IDifficulty = {
                  version: '3.0.0',
                  colorNotes: [
                     { b: 4, c: color, x: color === 0 ? 0 : 3, y: 1, d: NoteDirection.DOWN },
                     { b: previousBeat, c: color, x, y: 1, d: NoteDirection.DOWN },
                     { b: beat, c: color, x, y: 1, d: direction },
                  ],
               };
               const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
               const results = runCheck(
                  'inlineAngle',
                  { info, beatmap, audioDuration: null, mapDuration: null },
                  { maxTime },
               );
               expect(
                  results.flatMap(({ locations }) => locations ?? []),
                  `gap ${seconds}s`,
               ).toEqual(
                  hit && direction === NoteDirection.DOWN
                     ? [{ source: 'colorNote', index: 2, beat }]
                     : [],
               );
            }
         }
      }
   },
);
