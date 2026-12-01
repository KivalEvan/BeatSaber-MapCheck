import {
   createArc,
   createBeatmap,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   NoteDirection,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { precalculated, PrecalculateKey as Key } from '../../src/beatmap/precalculate';

const directions = Object.values(NoteDirection);

function prepareDirections(
   noteDirections: readonly { direction: number; angleOffset: number }[],
   arcDirections: readonly { direction: number; tailDirection: number }[],
   mappingExtensions: boolean,
) {
   const info = createInfo({ audio: { bpm: 120 } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData: { _requirements: mappingExtensions ? ['Mapping Extensions'] : [] },
   });
   const chart = createBeatmap({ version: 3 });
   chart.difficulty.colorNotes = noteDirections.map(({ direction, angleOffset }, index) =>
      createColorNote({ time: 8 + index, direction, angleOffset }),
   );
   chart.difficulty.arcs = arcDirections.map(({ direction, tailDirection }, index) =>
      createArc({ time: 200 + index * 4, tailTime: 201 + index * 4, direction, tailDirection }),
   );
   const { data } = createBeatmapContainer({ info, infoBeatmap, beatmap: chart, version: 3 });

   return {
      notes: data.difficulty.colorNotes.map((note) => precalculated(note)[Key.ANGLE]),
      arcs: data.difficulty.arcs.map((arc) => [
         precalculated(arc)[Key.ANGLE],
         precalculated(arc)[Key.TAIL_ANGLE],
      ]),
   };
}

it('retains ordinary note and arc angles when Mapping Extensions is declared', () => {
   const noteDirections = directions.flatMap((direction) =>
      [-45, 0, 30].map((angleOffset) => ({ direction, angleOffset })),
   );
   const arcDirections = directions.flatMap((direction) =>
      directions.map((tailDirection) => ({ direction, tailDirection })),
   );

   expect(prepareDirections(noteDirections, arcDirections, true)).toEqual(
      prepareDirections(noteDirections, arcDirections, false),
   );
});

it('keeps independently encoded Mapping Extensions head and tail angles', () => {
   const angles = [0, 1, 45, 90, 180, 270, 359, 360];
   const expected = angles.flatMap((head) => angles.map((tail) => [head, tail] as const));
   const arcDirections = [1360, 2360].flatMap((headBase) =>
      expected.map(([head, tail]) => ({ direction: headBase - head, tailDirection: 1360 - tail })),
   );
   const noteDirections = [1360, 2360].flatMap((base) =>
      angles.map((angle) => ({ direction: base - angle, angleOffset: 0 })),
   );

   expect(prepareDirections(noteDirections, arcDirections, true)).toEqual({
      notes: [...angles, ...angles],
      arcs: [...expected, ...expected],
   });
});
