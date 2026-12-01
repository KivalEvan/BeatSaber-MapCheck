import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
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
               const beatmap = createBeatmapContainer({
                  info,
                  infoBeatmap,
                  beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
                  jsonDifficulty,
                  version: 3,
               });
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
