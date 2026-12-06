import { createArc, createColorNote, NoteDirection, type wrapper, NoteColor } from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

it('improperArc', () => {
   const [checkArgs, expectOutput] = getInput('improperArc');
   const results = runCheck('improperArc', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Improper', results, expectOutput[0]);
   getAndCompareTimeResult('Disconnect', results, expectOutput[1]);
   getAndCompareTimeResult('Intersect', results, expectOutput[2]);
   getAndCompareTimeResult('Unrankable', results, expectOutput[3]);
});

function connectedArcs(
   notes: wrapper.IWrapColorNote[],
   arcs: Partial<wrapper.IWrapArc>[],
   ranking = true,
) {
   const [template] = getInput('improperArc');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = notes;
      beatmap.difficulty.arcs = arcs.map((arc) =>
         createArc({
            time: 4,
            tailTime: 8,
            posX: 1,
            posY: 1,
            tailPosX: 1,
            tailPosY: 0,
            color: 0,
            direction: NoteDirection.DOWN,
            tailDirection: NoteDirection.DOWN,
            lengthMultiplier: 1,
            tailLengthMultiplier: 1,
            ...arc,
         }),
      );
      beatmap.difficulty.chains = [];
      beatmap.difficulty.bombNotes = [];
   });
   return runCheck('improperArc', input, {
      Unrankable: ranking,
      Disconnected: false,
      Intersected: false,
   });
}

function note(time = 4, posY = 1, direction: number = NoteDirection.DOWN) {
   return createColorNote({ time, posX: 1, posY, color: 0, direction });
}

it('matches arrow endpoints and allows up to 45 degrees only for extra outgoing arcs', () => {
   expect(connectedArcs([note()], [{}]).map((result) => result.code)).not.toContain(
      'arc-direction',
   );
   expect(
      connectedArcs([note()], [{ direction: NoteDirection.DOWN_LEFT }]).map(
         (result) => result.code,
      ),
   ).toContain('arc-direction');
   expect(
      connectedArcs([note()], [{}, { direction: NoteDirection.DOWN_LEFT }]).map(
         (result) => result.code,
      ),
   ).not.toContain('arc-direction');
   expect(
      connectedArcs([note()], [{}, { direction: NoteDirection.LEFT }]).map((result) => result.code),
   ).toContain('arc-direction');
   expect(
      connectedArcs([note(), note(8, 0, NoteDirection.UP)], [{}]).map((result) => result.code),
   ).toContain('arc-direction');
   expect(
      connectedArcs([note()], [{ direction: NoteDirection.RIGHT }], false).map(
         (result) => result.code,
      ),
   ).not.toContain('arc-direction');
});

it('allows neutral arcs on dots and requests parity review for directional dot arcs', () => {
   const neutral = connectedArcs(
      [note(4, 1, NoteDirection.ANY)],
      [{ direction: NoteDirection.ANY }],
   );
   expect(neutral.some((result) => result.severity === 'rank')).toBe(false);
   expect(neutral.map((result) => result.code)).not.toContain('arc-dot-parity-review');
   const directional = connectedArcs([note(4, 1, NoteDirection.ANY)], [{}]);
   expect(directional.find((result) => result.code === 'arc-dot-parity-review')?.severity).toBe(
      'warning',
   );
});

it('attaches incoming and outgoing arcs to the correct ends of straight simultaneous hits', () => {
   const stack = [note(4, 2), note(4, 1)];
   expect(connectedArcs(stack, [{ posY: 2 }]).map((result) => result.code)).toContain(
      'arc-attachment-review',
   );
   expect(connectedArcs(stack, [{}]).map((result) => result.code)).not.toContain(
      'arc-attachment-review',
   );
   const incoming = { time: 2, tailTime: 4, posY: 0, tailPosY: 1 };
   expect(connectedArcs(stack, [incoming]).map((result) => result.code)).toContain(
      'arc-attachment-review',
   );
   expect(
      connectedArcs(stack, [{ ...incoming, tailPosY: 2 }]).map((result) => result.code),
   ).not.toContain('arc-attachment-review');
});

it('requests review for attachment inside a detected sequential multinote swing', () => {
   const results = connectedArcs([note(), note(4.0625, 0)], [{}]);
   expect(results.find((result) => result.code === 'arc-attachment-review')?.severity).toBe(
      'warning',
   );
});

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
