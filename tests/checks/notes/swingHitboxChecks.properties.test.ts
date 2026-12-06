import { createInfo, createInfoBeatmap, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';
import { runCheck } from '../../loader';

const selection = { characteristic: 'Standard', difficulty: 'Expert' } as const;
const infoBeatmap = createInfoBeatmap({ ...selection, njs: 10 });

const cases = [
   {
      check: 'hitboxInline',
      code: 'hitbox-inline',
      earlierX: 0,
      resultIndex: 1,
      gaps: [
         [0.09, true],
         [0.125, true],
         [0.15, false],
         [0.18, false],
      ],
   },
   {
      check: 'hitboxReverseStair',
      code: 'hitbox-reverse-staircase',
      earlierX: 1,
      resultIndex: 0,
      gaps: [
         [0.009, false],
         [0.011, true],
         [0.095, true],
         [0.12, false],
      ],
   },
] as const;

it.each(cases)('$check uses elapsed seconds across a tempo change', (testCase) => {
   for (const bpm of [60, 120]) {
      const info = createInfo({ audio: { bpm } });
      for (const nextBpm of [bpm / 2, bpm * 2]) {
         for (const [seconds, expected] of testCase.gaps) {
            const changeBeat = 4;
            // Half the elapsed gap is on each side of the change.
            const earlierBeat = changeBeat - (seconds * bpm) / 120;
            const laterBeat = changeBeat + (seconds * nextBpm) / 120;
            for (const mirrored of [false, true]) {
               const lane = (x: number) => (mirrored ? 3 - x : x);
               const jsonDifficulty = {
                  version: '3.0.0' as const,
                  bpmEvents: [{ b: changeBeat, m: nextBpm }],
                  colorNotes: [
                     {
                        b: earlierBeat,
                        x: lane(testCase.earlierX),
                        y: 0,
                        c: 1 as const,
                        d: NoteDirection.UP,
                     },
                     {
                        b: laterBeat,
                        x: lane(0),
                        y: 0,
                        c: 0 as const,
                        d: mirrored ? NoteDirection.LEFT : NoteDirection.RIGHT,
                     },
                  ],
               };
               const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
               const results = runCheck(testCase.check, {
                  beatmap,
                  info,
                  audioDuration: null,
                  mapDuration: null,
               });
               expect(
                  results.map(({ code, locations }) => ({ code, locations })),
                  `${seconds}s at ${bpm} → ${nextBpm} BPM, mirrored: ${mirrored}`,
               ).toEqual(
                  expected
                     ? [
                          {
                             code: testCase.code,
                             locations: [
                                {
                                   source: 'colorNote',
                                   index: testCase.resultIndex,
                                   beat: testCase.resultIndex === 0 ? earlierBeat : laterBeat,
                                },
                             ],
                          },
                       ]
                     : [],
               );
            }
         }
      }
   }
});

const staircaseCases = [
   {
      cutoff: '150 ms overlap',
      blockerTime: -1 / 64,
      swingGap: 1,
      tempos: [
         [60, 240],
         [120, 480],
         [120, 120],
         [240, 60],
         [480, 120],
      ],
      overlaps: [
         [7 / 64, true],
         [9 / 64, true],
         [10 / 64, false],
         [13 / 64, false],
      ],
   },
   {
      cutoff: 'previous swing interval',
      blockerTime: 2 / 64,
      swingGap: 1 / 8,
      tempos: [
         [60, 75],
         [120, 150],
         [120, 120],
         [75, 60],
         [150, 120],
      ],
      overlaps: [
         [7 / 64, true],
         [8 / 64, false],
         [9 / 64, false],
      ],
   },
] as const;

it.each(staircaseCases)(
   'measures the $cutoff in elapsed seconds',
   ({ blockerTime, swingGap, tempos, overlaps }) => {
      const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
      const changeBeat = 16;
      for (const [base, changed] of tempos) {
         const info = createInfo({ audio: { bpm: base } });
         const beat = (seconds: number) =>
            changeBeat + (seconds * (seconds < 0 ? base : changed)) / 60;
         for (const saber of [0, 1] as const) {
            const other = saber === 0 ? 1 : 0;
            const lane = (x: number) => (saber === 0 ? x : 3 - x);
            const direction = saber === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT;
            for (const [delay, warns] of overlaps) {
               // Use exact equality on the fixed-tempo control and bracket the cutoff across a tempo change.
               const overlap = delay === swingGap && base !== changed ? delay + 1 / 512 : delay;
               const targetBeat = beat(blockerTime + overlap);
               const colorNotes: v3.IColorNote[] = [
                  { b: beat(-1.25), x: lane(3), y: 2, c: other, d: NoteDirection.UP },
                  { b: beat(blockerTime - swingGap), x: lane(0), y: 2, c: saber, d: direction },
                  { b: beat(blockerTime), x: lane(1), y: 0, c: saber, d: direction },
                  { b: targetBeat, x: lane(2), y: 0, c: other, d: NoteDirection.UP },
               ];
               const beatmap = prepareSerializedBeatmap(
                  info,
                  infoBeatmap,
                  { version: '3.0.0', bpmEvents: [{ b: changeBeat, m: changed }], colorNotes },
                  3,
               );
               const results = runCheck('hitboxStair', {
                  info,
                  beatmap,
                  audioDuration: null,
                  mapDuration: null,
               });
               expect(
                  results.map(({ code, severity, locations }) => ({ code, severity, locations })),
                  `${base} → ${changed} BPM, saber ${saber}, overlap ${overlap}s`,
               ).toEqual(
                  warns
                     ? [
                          {
                             code: 'hitbox-staircase',
                             severity: 'rank',
                             locations: [{ source: 'colorNote', index: 3, beat: targetBeat }],
                          },
                       ]
                     : [],
               );
            }
         }
      }
   },
);
