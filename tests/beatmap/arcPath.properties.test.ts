import {
   createArc,
   createBeatmap,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   NoteDirection,
   SliderMidAnchorMode,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { precalculated, PrecalculateKey } from '../../src/beatmap/precalculate';

it.each(Object.values(SliderMidAnchorMode))(
   'samples the full arc path for mid-anchor mode %i',
   (midAnchor) => {
      const info = createInfo({ audio: { bpm: 120 } });
      const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
      const chart = createBeatmap({ version: 3 });
      for (const posX of [0, 1, 2, 3]) {
         for (const duration of [1, 2, 8]) {
            for (const attached of [false, true]) {
               const time = 4 + 12 * chart.difficulty.arcs.length;
               const arc = createArc({
                  direction: NoteDirection.DOWN,
                  tailDirection: NoteDirection.UP,
                  posX,
                  tailPosX: posX,
                  posY: 2,
                  tailPosY: 1,
                  time,
                  tailTime: time + duration,
                  midAnchor,
               });
               chart.difficulty.arcs.push(arc);
               if (attached) {
                  chart.difficulty.colorNotes.push(
                     createColorNote({ time, posX, posY: arc.posY, direction: arc.direction }),
                     createColorNote({
                        time: arc.tailTime,
                        posX,
                        posY: arc.tailPosY,
                        direction: arc.tailDirection,
                     }),
                  );
               }
            }
         }
      }
      const prepared = createBeatmapContainer({ info, infoBeatmap, beatmap: chart, version: 3 });
      for (const arc of prepared.data.difficulty.arcs) {
         const sampled = precalculated(arc)[PrecalculateKey.BEZIER_PATH];
         expect(sampled).toHaveLength(16);
         expect(
            Array.from(sampled).every(
               (point) => Array.isArray(point) && point.every(Number.isFinite),
            ),
         ).toBe(true);

         const data = precalculated(arc);
         const start = data[PrecalculateKey.POSITION];
         const end = data[PrecalculateKey.TAIL_POSITION];
         const pathOffset = 0.1125;
         const startOffset = data[PrecalculateKey.HEAD_NOTES].length ? pathOffset : pathOffset / 10;
         const endOffset = data[PrecalculateKey.TAIL_NOTES].length ? pathOffset : pathOffset / 10;
         const last = sampled[15];
         expect(sampled[0][0]).toBeCloseTo(start[0], 10);
         expect(sampled[0][1]).toBeCloseTo(start[1] - startOffset, 10);
         expect(sampled[0][2]).toBeCloseTo(arc.time / 2 + pathOffset, 10);
         expect(last[0]).toBeCloseTo(end[0], 10);
         expect(last[1]).toBeCloseTo(end[1] - endOffset, 10);
         expect(last[2]).toBeCloseTo(arc.tailTime / 2 + pathOffset, 10);
      }
   },
);
