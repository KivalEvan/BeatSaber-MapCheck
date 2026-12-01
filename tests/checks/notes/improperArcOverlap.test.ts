import { createArc, createColorNote, NoteColor, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it.each([0, 1, 2])('detects the same overlap as a full scan in arc stream %i', (pattern) => {
   const [template] = getInput('improperArc');
   const arcs = Array.from({ length: 96 }, (_, index) => {
      const time = 4 + Math.floor(index / 2);
      const blue = pattern === 2 || (pattern === 0 && index % 2 === 1);
      return createArc({
         time,
         tailTime: time + ((index * (pattern + 5)) % 20),
         color: blue ? NoteColor.BLUE : NoteColor.RED,
         posY: 1,
         tailPosY: 1,
         direction: NoteDirection.DOWN,
         tailDirection: NoteDirection.DOWN,
         lengthMultiplier: 1,
         tailLengthMultiplier: 1,
      });
   });
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.arcs = arcs;
      beatmap.difficulty.colorNotes = arcs.map((arc) =>
         createColorNote({
            time: arc.time,
            color: arc.color,
            posX: arc.posX,
            posY: arc.posY,
            direction: arc.direction,
         }),
      );
      beatmap.difficulty.chains = [];
      beatmap.difficulty.bombNotes = [];
   });
   const expected = arcs.flatMap((arc, index) => {
      const active = arcs.slice(0, index + 1).filter((other) => other.tailTime > arc.time);
      const blue = active.filter((other) => other.color === NoteColor.BLUE).length;
      return blue > 5 || active.length - blue > 5 ? [{ source: 'arc', index, beat: arc.time }] : [];
   });
   expect(expected.length).toBeGreaterThan(0);
   const results = runCheck('improperArc', input, {
      Disconnected: false,
      Intersected: false,
      Unrankable: true,
   });
   expect(results.find((result) => result.code === 'unrankable-arc')?.locations).toEqual(expected);
});
