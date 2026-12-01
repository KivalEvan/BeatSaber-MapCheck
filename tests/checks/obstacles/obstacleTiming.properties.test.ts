import { createInfo, createInfoBeatmap, loadDifficulty, PosX, PosY } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
const changeBeat = 4;
const tempos = [
   { bpm: 60, nextBpm: 120 },
   { bpm: 120, nextBpm: 60 },
   { bpm: 120, nextBpm: 240 },
   { bpm: 240, nextBpm: 120 },
];

interface Wall {
   readonly start: number;
   readonly end: number;
   readonly x: number;
   readonly y?: number;
}

function chart({ bpm, nextBpm }: (typeof tempos)[number], walls: readonly Wall[]) {
   const info = createInfo({ audio: { bpm } });
   // The timestamps of the fixture are seconds relative to the BPM change.
   const beat = (seconds: number) => changeBeat + (seconds * (seconds < 0 ? bpm : nextBpm)) / 60;
   const jsonDifficulty = {
      version: '3.0.0' as const,
      bpmEvents: [{ b: changeBeat, m: nextBpm }],
      obstacles: walls.map(({ start, end, x, y = PosY.BOTTOM }) => ({
         b: beat(start),
         d: beat(end) - beat(start),
         x,
         y,
         w: 1,
         h: 3,
      })),
   };
   const beatmap = createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version: 3,
   });
   return { input: { info, beatmap, audioDuration: null, mapDuration: null }, beat };
}

function outcomes(code: string, locations: readonly { index: number; beat: number }[]) {
   return locations.length
      ? [{ code, locations: locations.map((location) => ({ source: 'obstacle', ...location })) }]
      : [];
}

it.each(tempos)('measures short walls across $bpm to $nextBpm BPM', (tempo) => {
   const minDuration = 0.0625;
   const start = -0.015625;
   for (const x of [PosX.MIDDLE_LEFT, PosX.MIDDLE_RIGHT]) {
      for (const duration of [0.046875, 0.0625, 0.078125]) {
         const { input, beat } = chart(tempo, [{ start, end: start + duration, x }]);
         const observed = runCheck('shortObstacle', input, { minDuration });
         expect(
            observed.map(({ code, locations }) => ({ code, locations })),
            `${duration}s, lane ${x}`,
         ).toEqual(
            outcomes(
               'short-duration',
               duration < minDuration ? [{ index: 0, beat: beat(start) }] : [],
            ),
         );
      }
   }
});

it.each(tempos)('measures the short top-wall exception across $bpm to $nextBpm BPM', (tempo) => {
   const minDuration = 0.0625;
   const fullEnd = 0.375;
   for (const x of [PosX.MIDDLE_LEFT, PosX.MIDDLE_RIGHT]) {
      for (const endGap of [-0.015625, 0.046875, 0.0625, 0.09375]) {
         const topEnd = fullEnd + endGap;
         const topStart = topEnd - 0.03125;
         const { input, beat } = chart(tempo, [
            { start: -0.375, end: fullEnd, x },
            { start: topStart, end: topEnd, x, y: PosY.TOP },
         ]);
         const observed = runCheck('shortObstacle', input, { minDuration });
         expect(
            observed.map(({ code, locations }) => ({ code, locations })),
            `gap ${endGap}s, lane ${x}`,
         ).toEqual(
            outcomes(
               'short-duration',
               endGap > minDuration ? [{ index: 1, beat: beat(topStart) }] : [],
            ),
         );
      }
   }
});

it.each(tempos)('uses the other wall’s end across $bpm to $nextBpm BPM', (tempo) => {
   const recovery = 0.125;
   const firstEnd = 0.375;
   for (const [first, second] of [
      [PosX.MIDDLE_LEFT, PosX.MIDDLE_RIGHT],
      [PosX.MIDDLE_RIGHT, PosX.MIDDLE_LEFT],
   ]) {
      for (const startGap of [-0.0625, 0.0625, 0.125, 0.1875]) {
         const secondStart = firstEnd + startGap;
         const { input, beat } = chart(tempo, [
            { start: -0.375, end: firstEnd, x: first },
            { start: secondStart, end: secondStart + 0.25, x: second },
         ]);
         const observed = runCheck('centerObstacle', input, { recovery });
         expect(
            observed.map(({ code, locations }) => ({ code, locations })),
            `gap ${startGap}s, lane ${second}`,
         ).toEqual(
            outcomes(
               'center-obstacle',
               startGap < recovery ? [{ index: 1, beat: beat(secondStart) }] : [],
            ),
         );
      }
   }
});
