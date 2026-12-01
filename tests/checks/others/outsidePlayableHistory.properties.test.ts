import { createInfo, createInfoBeatmap, loadDifficulty, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

it.each([
   [60, 120],
   [120, 60],
   [120, 240],
   [240, 120],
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
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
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
   expect(noAudio.some(({ code }) => code.endsWith('-after-end'))).toBe(false);
});
