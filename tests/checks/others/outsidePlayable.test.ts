import {
   createArc,
   createChain,
   createColorNote,
   createObstacle,
   createInfo,
   createInfoBeatmap,
   type v3,
} from 'bsmap';
import { expect, it } from 'vitest';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it('outsidePlayable', () => {
   const [checkArgs, _] = getInput('outsidePlayable');
   const results = runCheck('outsidePlayable', checkArgs);
   getAndCompareTimeResult('before', results, [-1]);
   getAndCompareTimeResult('after', results, [65]);
});

it('finds objects outside the playable time when source order is retained', () => {
   const [template] = getInput('outsidePlayable');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [1, -1, 65, 2].map((time) =>
         createColorNote({ time, color: 0 }),
      );
   });
   expect(input.beatmap.data.difficulty.colorNotes.map((note) => note.time)).toEqual([
      1, -1, 65, 2,
   ]);

   const results = runCheck('outsidePlayable', input).filter((result) =>
      result.code.startsWith('colorNote-'),
   );
   expect(results).toMatchObject([
      {
         code: 'colorNote-before-start',
         locations: [{ source: 'colorNote', index: 1, beat: -1 }],
      },
      {
         code: 'colorNote-after-end',
         locations: [{ source: 'colorNote', index: 2, beat: 65, seconds: 32.5 }],
      },
   ]);
   expect(
      runCheck('outsidePlayable', { ...input, audioDuration: null }).filter((result) =>
         result.code.startsWith('colorNote-'),
      ),
   ).toEqual([results[0]]);
});

it('finds walls and slider tails ending after the song while allowing the exact boundary', () => {
   const [template] = getInput('outsidePlayable');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.obstacles = [
         createObstacle({ time: 62, duration: 2 }),
         createObstacle({ time: 62, duration: 3 }),
         createObstacle({ time: 65, duration: 1 }),
      ];
      beatmap.difficulty.arcs = [createArc({ time: 62, tailTime: 65 })];
      beatmap.difficulty.chains = [createChain({ time: 62, tailTime: 65, sliceCount: 3 })];
   });
   const results = runCheck('outsidePlayable', input).filter((result) =>
      result.code.includes('end-after-end'),
   );
   expect(results).toMatchObject([
      { code: 'obstacle-end-after-end', locations: [{ source: 'obstacle', index: 1, beat: 62 }] },
      { code: 'arc-end-after-end', locations: [{ source: 'arc', index: 0, beat: 62 }] },
      { code: 'chain-end-after-end', locations: [{ source: 'chain', index: 0, beat: 62 }] },
   ]);
});

it.each([
   [120, 60],
   [120, 240],
])('checks source locations against the elapsed audio limit at %i → %i BPM', (base, changed) => {
   const near = changed / 3840;
   const beats = [12 + near, 0, -base / 3840, 12, 12 - near];
   const duration = 480 / base + 240 / changed;
   const jsonDifficulty: v3.IDifficulty = {
      version: '3.0.0',
      bpmEvents: [{ b: 8, m: changed }],
      colorNotes: beats.map((b) => ({ b, x: 0, y: 1, c: 0, d: 0 })),
      bombNotes: beats.map((b) => ({ b, x: 1, y: 1 })),
      obstacles: beats.map((b) => ({ b, x: 2, y: 0, d: 0, w: 1, h: 2 })),
      basicBeatmapEvents: beats.map((b) => ({ b, et: 0, i: 1, f: 1 })),
      colorBoostBeatmapEvents: beats.map((b) => ({ b, o: true })),
      waypoints: beats.map((b) => ({ b, x: 0, y: 1, d: 0 })),
   };
   const info = createInfo({ audio: { bpm: base } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      njs: 10,
   });
   const beatmap = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
   const input = { info, beatmap, audioDuration: duration, mapDuration: duration };
   const sources = [
      'colorNote',
      'bombNote',
      'obstacle',
      'basicEvent',
      'colorBoostEvent',
      'waypoint',
   ];
   const expected = [
      ...sources.map((source) => ({
         code: source + '-before-start',
         locations: [{ source, index: 2, beat: beats[2] }],
      })),
      ...sources.map((source) => ({
         code: source + '-after-end',
         locations: [{ source, index: 0, beat: beats[0], seconds: duration + 1 / 64 }],
      })),
   ];
   expect(
      runCheck('outsidePlayable', input).map(({ code, locations }) => ({ code, locations })),
   ).toEqual(expected);
   const noAudio = runCheck('outsidePlayable', { ...input, audioDuration: null });
   expect(noAudio.map(({ code, locations }) => ({ code, locations }))).toEqual(
      expected.slice(0, sources.length),
   );
});
