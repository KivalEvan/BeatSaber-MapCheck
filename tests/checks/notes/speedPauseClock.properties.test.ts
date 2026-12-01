import { createInfo, createInfoBeatmap, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it.each([0, 1] as const)('measures both Speed Pause windows in seconds (saber %s)', (saber) => {
   const otherSaber = saber === 0 ? 1 : 0;
   const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
   for (const [base, changed] of [
      [60, 120],
      [120, 60],
      [120, 120],
      [120, 240],
      [240, 120],
   ]) {
      const info = createInfo({ audio: { bpm: base } });
      // The pause must exceed two intervals and stay within three. Recovery allows two.
      for (const [pause, recovery, warns] of [
         [0.125, 0.125, false],
         [0.1875, 0.125, true],
         [0.1875, 0.1875, false],
         [0.234375, 0.15625, true],
         [0.25, 0.125, false],
      ] as const) {
         const note = (time: number, color: 0 | 1, down: boolean): v3.IColorNote => ({
            b: 8 + (time * (time < 0 ? base : changed)) / 60,
            x: color === 0 ? 1 : 2,
            y: down ? 2 : 0,
            c: color,
            d: down ? NoteDirection.DOWN : NoteDirection.UP,
         });
         const pauseStart = -1 / 64;
         const otherStart = -1 / 128;
         const resumed = note(pauseStart + pause, saber, false);
         const beatmap = prepareSerializedBeatmap(
            info,
            infoBeatmap,
            {
               version: '3.0.0',
               bpmEvents: [{ b: 8, m: changed }],
               colorNotes: [
                  note(pauseStart, saber, true),
                  note(otherStart, otherSaber, true),
                  resumed,
                  note(otherStart + pause, otherSaber, false),
                  note(pauseStart + pause + recovery, saber, true),
               ],
            },
            3,
         );
         const result = runCheck(
            'speedPause',
            { info, beatmap, audioDuration: null, mapDuration: null },
            { enabled: true, maxTime: 0.078125 },
         );
         expect(
            result.map(({ code, severity, locations }) => ({ code, severity, locations })),
            `${base} → ${changed} BPM, pause ${pause}s, recovery ${recovery}s`,
         ).toEqual(
            warns
               ? [
                    {
                       code: 'speed-pause',
                       severity: 'warning',
                       locations: [{ source: 'colorNote', index: 2, beat: resumed.b }],
                    },
                 ]
               : [],
         );
      }
   }
});
