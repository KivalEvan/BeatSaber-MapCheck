import { it, expect } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, runCheck, mutateInputBeatmap } from '../../loader';
import { createColorNote, NoteDirection } from 'bsmap';

it('Rankable Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Unrankable: true });
   getAndCompareTimeResult('Unrankable', results, expectOutput[0]);
});

it('Negative Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Negative: true });
   getAndCompareTimeResult('Negative', results, expectOutput[1]);
});

it('Excess Angle Offset', () => {
   const [checkArgs, expectOutput] = getInput('angleOffset');
   const results = runCheck('angleOffset', checkArgs, { Excess: true });
   getAndCompareTimeResult('Excess', results, expectOutput[2]);
});

const toggles = [
   ['Unrankable', 'unrankable-angle-offset', 'rank', 'Unrankable angle offset'],
   ['Negative', 'negative-angle-offset', 'info', 'Negative angle offset'],
   ['Excess', 'excess-angle-offset', 'info', 'Excess angle offset'],
] as const;

it.each(Array.from({ length: 8 }, (_, index) => index))(
   'only reports enabled angle offset categories for option mask %i',
   (mask) => {
      const [template] = getInput('angleOffset');
      const cases = [
         [NoteDirection.DOWN, 0, []],
         [NoteDirection.DOWN, 44, [0]],
         [NoteDirection.DOWN, -45, [0, 1, 2]],
         [NoteDirection.DOWN, 45, [0, 2]],
         [NoteDirection.ANY, 46, [0]],
         [NoteDirection.ANY, -45, [1]],
         [NoteDirection.DOWN, 90, [0, 2]],
         [NoteDirection.ANY, -91, [0, 1, 2]],
      ] as const;
      const enabled = toggles.map((_, index) => (mask & (1 << index)) !== 0);
      const noteTime = (index: number) => 4 + 4 * index;
      const input = mutateInputBeatmap(template, (beatmap) => {
         beatmap.difficulty.colorNotes = cases.map(([direction, angleOffset], index) =>
            createColorNote({ time: noteTime(index), direction, angleOffset }),
         );
      });
      const expected = toggles.flatMap(([, code, severity, label], category) =>
         enabled[category]
            ? [
                 {
                    code,
                    severity,
                    label,
                    locations: cases.flatMap(([, , categories], index) =>
                       categories.some((entry) => entry === category)
                          ? [{ source: 'colorNote', index, beat: noteTime(index) }]
                          : [],
                    ),
                 },
              ]
            : [],
      );
      const results = runCheck('angleOffset', input, {
         Unrankable: enabled[0],
         Negative: enabled[1],
         Excess: enabled[2],
      });

      expect(
         results.map(({ code, severity, message, locations }) => ({
            code,
            severity,
            label: message[0]?.type === 'text' ? message[0].text : undefined,
            locations,
         })),
      ).toEqual(expected);
   },
);
