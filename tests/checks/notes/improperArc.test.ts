import { createArc, createColorNote, NoteDirection, type wrapper } from 'bsmap';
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
