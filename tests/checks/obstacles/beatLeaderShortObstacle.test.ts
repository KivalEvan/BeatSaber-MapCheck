import { createObstacle, type wrapper } from 'bsmap';
import { expect, it } from 'vitest';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

function wall(seconds: number, duration: number, posX = 1, width = 1) {
   return createObstacle({ time: seconds * 2, duration: duration * 2, posX, width, height: 3 });
}

function flagged(obstacles: wrapper.IWrapObstacle[]) {
   const [template] = getInput('shortObstacle');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.obstacles = obstacles;
   });
   return runCheck('shortObstacle', input, { BeatLeader: true }).flatMap(
      (result) => result.locations?.map((location) => location.index) ?? [],
   );
}

it('accepts walls above 13.8ms and requires short walls to follow a wall in every covered lane', () => {
   expect(flagged([wall(1, 0.0139)])).toEqual([]);
   expect(flagged([wall(1, 0.0138)])).toEqual([]);
   expect(flagged([wall(1, 0.013799)])).toEqual([0]);
   expect(flagged([wall(1, 0.0138), wall(1.1138, 0.01)])).toEqual([]);
   expect(flagged([wall(1, 0.0138), wall(1.2638, 0.01)])).toEqual([1]);
   expect(flagged([wall(1, 0.01)])).toEqual([0]);
   expect(flagged([wall(1, 0.02), wall(1.27, 0.01)])).toEqual([]);
   expect(flagged([wall(1, 0.02), wall(1.271, 0.01)])).toEqual([1]);
   expect(flagged([wall(1, 0.02), wall(1.1, 0.01, 2)])).toEqual([1]);
   expect(flagged([wall(1, 0.02), wall(1.1, 0.01, 1, 2)])).toEqual([1]);
});

it('allows 100ms trailing chains of short walls and preserves source indices when unsorted', () => {
   expect(flagged([wall(1, 0.02), wall(1.27, 0.01), wall(1.38, 0.01)])).toEqual([]);
   expect(flagged([wall(1, 0.02), wall(1.27, 0.01), wall(1.381, 0.01)])).toEqual([2]);
   expect(flagged([wall(2, 0.01), wall(1, 0.02), wall(1.27, 0.01)])).toEqual([0]);
});
