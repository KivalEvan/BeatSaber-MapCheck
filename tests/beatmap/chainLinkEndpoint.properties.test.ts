import { createInfo, createInfoBeatmap, loadDifficulty, NoteDirection, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { PrecalculateKey, precalculated } from '../../src/beatmap/precalculate';
import { runCheck } from '../loader';

it.each([0, 1] as const)(
   'preserves chain geometry and fractional link times (saber %s)',
   (color) => {
      const mirror = (x: number) => (color === 0 ? x : 3 - x);
      const direction = color === 0 ? NoteDirection.RIGHT : NoteDirection.LEFT;
      const bpm = 120;
      const info = createInfo({ audio: { bpm } });
      const infoBeatmap = createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Expert',
         njs: 10,
      });
      for (const [tailX, tailY] of [
         [3, 1],
         [3, 2],
         [1, 1],
      ] as const) {
         for (const squish of [1, 0.5, 1.25, 0]) {
            const chain = {
               b: 24,
               tb: 24.0625,
               x: mirror(1),
               y: 1,
               tx: mirror(tailX),
               ty: tailY,
               d: direction,
               c: color,
               sc: 5,
               s: squish,
            };
            const jsonDifficulty: v3.IDifficulty = {
               version: '3.0.0',
               colorNotes: [
                  ...Array.from({ length: 17 }, (_, index) => ({
                     b: index + 1,
                     x: 1,
                     y: 1,
                     c: color,
                     d: NoteDirection.DOWN,
                  })),
                  { b: chain.b, x: chain.x, y: chain.y, c: color, d: direction },
               ],
               burstSliders: [chain],
            };
            const beatmap = createBeatmapContainer({
               info,
               infoBeatmap,
               jsonDifficulty,
               version: 3,
               beatmap: loadDifficulty(jsonDifficulty, 3, { schemaCheck: { enabled: false } }),
            });
            const prepared = beatmap.data.difficulty.chains[0]!;
            const links = precalculated(prepared)[PrecalculateKey.CHAIN_LINKS];
            expect(links).toHaveLength(4);
            const controlX = 1 + Math.hypot(tailX - 1, tailY - 1) * 0.5;
            const interpolate = (a: number, b: number, t: number) => a * (1 - t) + b * t;
            for (const [index, link] of links.entries()) {
               const fraction = (index + 1) / 4;
               const t = fraction * squish;
               const expectedX = mirror(
                  interpolate(interpolate(1, controlX, t), interpolate(controlX, tailX, t), t),
               );
               const expectedY = interpolate(1, interpolate(1, tailY, t), t);
               expect(link.posX, `link ${index}, squish ${squish}`).toBeCloseTo(expectedX, 12);
               expect(link.posY).toBeCloseTo(expectedY, 12);
               if (tailX !== 1 || tailY !== 1) {
                  const tangentX = interpolate(controlX, tailX, t) - interpolate(1, controlX, t);
                  const tangentY = interpolate(1, tailY, t) - 1;
                  const expectedAngle = Math.atan2(tangentY, color === 0 ? tangentX : -tangentX);
                  const actualAngle = (precalculated(link)[PrecalculateKey.ANGLE] * Math.PI) / 180;
                  expect(Math.sin(actualAngle - expectedAngle)).toBeCloseTo(0, 12);
                  expect(Math.cos(actualAngle - expectedAngle)).toBeCloseTo(1, 12);
               }
               expect(link.time).toBe(chain.b + fraction * (chain.tb - chain.b));
               const seconds = precalculated(link)[PrecalculateKey.SECOND_TIME];
               expect(seconds).toBe((link.time * 60) / bpm);
               expect(beatmap.timeProcessor.toBeatTime(seconds)).toBeCloseTo(link.time, 12);
            }
            if (squish === 1) {
               expect(precalculated(links[3]!)[PrecalculateKey.POSITION]).toEqual([
                  chain.tx,
                  chain.ty,
               ]);
               if (tailX === 3 && tailY === 1) {
                  expect(
                     runCheck(
                        'improperChain',
                        {
                           beatmap,
                           info,
                           audioDuration: null,
                           mapDuration: null,
                        },
                        { Unrankable: true },
                     ),
                  ).toEqual([]);
               }
            }
         }
      }
   },
);
