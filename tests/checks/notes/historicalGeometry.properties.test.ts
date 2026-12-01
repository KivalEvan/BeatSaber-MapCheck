import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

function locations(
   checkId: 'hitboxPath' | 'inlineAngle',
   bpm: number,
   objects: Pick<v3.IDifficulty, 'colorNotes' | 'bombNotes'>,
   mappingExtensions = false,
) {
   const jsonDifficulty: v3.IDifficulty = { version: '3.0.0', ...objects };
   const info = createInfo({ audio: { bpm } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData: mappingExtensions ? { _requirements: ['Mapping Extensions'] } : {},
   });
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
   return runCheck(checkId, { info, beatmap, audioDuration: null, mapDuration: null }).flatMap(
      ({ locations }) => locations ?? [],
   );
}

it.each([0, 1] as const)('tests both saber directions along a Hitbox Path (saber %i)', (color) => {
   const x = (lane: number) => (color === 0 ? lane : 3 - lane);
   const paths =
      color === 0
         ? ([
              [1, NoteDirection.RIGHT, NoteDirection.LEFT],
              [2, NoteDirection.UP_RIGHT, NoteDirection.DOWN_LEFT],
           ] as const)
         : ([
              [1, NoteDirection.LEFT, NoteDirection.RIGHT],
              [2, NoteDirection.UP_LEFT, NoteDirection.DOWN_RIGHT],
           ] as const);
   const beat = 8;
   for (const [y, toward, away] of paths) {
      for (const bpm of [60, 120, 240]) {
         for (const seconds of [1 / 256, 1 / 128]) {
            for (const [first, second, hit] of [
               [toward, away, false],
               [away, away, true],
               [toward, toward, true],
               [away, toward, true],
            ] as const) {
               const colorNotes = [
                  { b: beat, x: x(1), y: 1, c: color, d: first },
                  { b: beat + (seconds * bpm) / 60, x: x(2), y, c: color === 0 ? 1 : 0, d: second },
               ] satisfies v3.IColorNote[];
               expect(
                  locations('hitboxPath', bpm, { colorNotes }),
                  JSON.stringify(colorNotes),
               ).toEqual(hit ? [{ source: 'colorNote', index: 0, beat }] : []);
            }
         }
      }
   }
});

it.each([0, 1] as const)(
   'only uses directional sabers to attack a Hitbox Path (saber %i)',
   (color) => {
      const x = 1 + color;
      for (const bpm of [60, 120, 240]) {
         const beat = 4;
         const next = beat + bpm / 7680;
         const dotBelow = {
            b: next,
            x,
            y: 0,
            c: color === 0 ? 1 : 0,
            d: NoteDirection.ANY,
         } as const;
         const dotAbove = {
            b: next,
            x,
            y: 2,
            c: color === 0 ? 1 : 0,
            d: NoteDirection.ANY,
         } as const;
         const hit = [{ source: 'colorNote', index: 0, beat }];
         for (const [direction, dot, expected] of [
            [NoteDirection.UP, dotBelow, hit],
            [NoteDirection.UP, dotAbove, []],
            [NoteDirection.ANY, dotBelow, []],
         ] as const) {
            const colorNotes = [{ b: beat, x, y: 1, c: color, d: direction }, dot];
            expect(
               locations('hitboxPath', bpm, { colorNotes }),
               JSON.stringify(colorNotes),
            ).toEqual(expected);
         }
         for (const [direction, expected] of [
            [NoteDirection.UP, hit],
            [NoteDirection.DOWN, []],
            [NoteDirection.ANY, []],
         ] as const) {
            const colorNotes = [{ b: beat, x, y: 1, c: color, d: direction }];
            const bombNotes = [{ b: next, x, y: 0 }];
            expect(
               locations('hitboxPath', bpm, { colorNotes, bombNotes }),
               direction.toString(),
            ).toEqual(expected);
         }
         expect(
            locations('hitboxPath', bpm, {
               colorNotes: [{ b: next, x, y: 1, c: color, d: NoteDirection.UP }],
               bombNotes: [{ b: beat, x, y: 0 }],
            }),
         ).toEqual([]);
      }
   },
);

it.each([0, 1] as const)(
   'uses decoded fractional positions for Hitbox Path (saber %i)',
   (color) => {
      const x = (lane: number) => (color === 0 ? lane : 3 - lane);
      const away = color === 0 ? NoteDirection.DOWN_LEFT : NoteDirection.DOWN_RIGHT;
      const toward = color === 0 ? NoteDirection.UP_RIGHT : NoteDirection.UP_LEFT;
      for (const bpm of [60, 120, 240]) {
         for (const [offset, expected] of [
            [1.25, true],
            [1.5, false],
         ] as const) {
            const colorNotes = [
               { b: 4, x: x(1), y: 1, c: color, d: away },
               {
                  b: 4 + bpm / 7680,
                  x: (x(1 + offset) + 1) * 1000,
                  y: (2 + offset) * 1000,
                  c: color === 0 ? 1 : 0,
                  d: away,
               },
            ] satisfies v3.IColorNote[];
            expect(locations('hitboxPath', bpm, { colorNotes }, true)).toEqual(
               expected ? [{ source: 'colorNote', index: 0, beat: 4 }] : [],
            );
            expect(locations('hitboxPath', bpm, { colorNotes })).toEqual([]);
            expect(
               locations(
                  'hitboxPath',
                  bpm,
                  { colorNotes: [{ ...colorNotes[0], d: toward }, colorNotes[1]] },
                  true,
               ),
            ).toEqual([]);
         }
      }
   },
);

it.each([0, 1] as const)(
   'changes Inline Angle only for a bomb reset in its saber lane (saber %i)',
   (color) => {
      const x = 1 + color;
      for (const bpm of [60, 120, 240]) {
         for (const [row, reset] of [
            [0, NoteDirection.UP],
            [2, NoteDirection.DOWN],
         ] as const) {
            for (const previous of [NoteDirection.UP, NoteDirection.DOWN]) {
               const beat = 4 + bpm / 480;
               const colorNotes = [
                  { b: 4, x, y: row, c: color, d: previous },
                  { b: beat, x, y: row, c: color, d: reset },
               ];
               for (const bombX of [x, 3 - x, color === 0 ? 0 : 3]) {
                  const bombNotes = [{ b: 4 + bpm / 960, x: bombX, y: row }];
                  expect(locations('inlineAngle', bpm, { colorNotes, bombNotes })).toEqual(
                     bombX === x || previous === reset
                        ? [{ source: 'colorNote', index: 1, beat }]
                        : [],
                  );
               }
            }
         }
      }
   },
);

it.each([0, 1] as const)(
   'clears an unresolved Inline Angle dot on the matching bomb reset (saber %i)',
   (color) => {
      const x = 1 + color;
      for (const bpm of [60, 120, 240]) {
         // The initial arrow starts a different swing and cannot be the in-line note.
         const beat = 4 + bpm / 640;
         const colorNotes = [
            { b: 4 - bpm / 120, x: color === 0 ? 0 : 3, y: 1, c: color, d: NoteDirection.UP },
            { b: 4, x, y: 0, c: color, d: NoteDirection.ANY },
            { b: beat, x, y: 0, c: color, d: NoteDirection.DOWN },
         ];
         for (const bombX of [x, 3 - x]) {
            const bombNotes = [{ b: 4 + bpm / 1280, x: bombX, y: 0 }];
            expect(locations('inlineAngle', bpm, { colorNotes, bombNotes })).toEqual(
               bombX === x ? [] : [{ source: 'colorNote', index: 2, beat }],
            );
         }
      }
   },
);
