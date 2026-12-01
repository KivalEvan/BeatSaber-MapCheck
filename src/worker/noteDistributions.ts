import { NoteColor, NoteDirection } from 'bsmap';
import { ObjectContainerType, type IObjectContainer } from '../beatmap/container.ts';
import { PrecalculateKey, precalculated } from '../beatmap/precalculate.ts';
import type { INoteDistribution } from './protocol.ts';

const distributionTypes = {
   [ObjectContainerType.COLOR]: 'note',
   [ObjectContainerType.BOMB]: 'bomb',
   [ObjectContainerType.ARC]: 'arc',
   [ObjectContainerType.CHAIN]: 'chain',
} as const;
const distributionColors = ['red', 'blue', undefined] as const;

type NoteDistribution = {
   type: INoteDistribution['type'];
   color: INoteDistribution['color'];
   total: number;
   positions: number[][];
   outsideGrid: number;
   angles: number[];
   unknownAngles: number;
};

export function buildNoteDistributions(
   notes: readonly IObjectContainer[],
): readonly INoteDistribution[] {
   const groups: (NoteDistribution | undefined)[] = [];
   for (const { type, data } of notes) {
      const groupType = type === ObjectContainerType.LINK ? ObjectContainerType.CHAIN : type;
      const color = 'color' in data ? data.color : undefined;
      const colorIndex = color === NoteColor.RED ? 0 : color === NoteColor.BLUE ? 1 : 2;
      const groupIndex = groupType * distributionColors.length + colorIndex;
      const group = (groups[groupIndex] ??= {
         type: distributionTypes[groupType],
         color: distributionColors[colorIndex],
         total: 0,
         positions: Array.from({ length: 3 }, () => [0, 0, 0, 0]),
         outsideGrid: 0,
         angles: Array<number>(9).fill(0),
         unknownAngles: 0,
      });
      group.total++;
      const { posX, posY } = data;
      if (
         Number.isInteger(posX) &&
         Number.isInteger(posY) &&
         posX >= 0 &&
         posX < 4 &&
         posY >= 0 &&
         posY < 3
      ) {
         group.positions[posY][posX]++;
      } else {
         group.outsideGrid++;
      }
      if (type === ObjectContainerType.BOMB) continue;
      if ('direction' in data && data.direction === NoteDirection.ANY) {
         group.angles[NoteDirection.ANY]++;
         continue;
      }
      const angle = Math.round(Number(precalculated(data)[PrecalculateKey.ANGLE]) / 45);
      if (Number.isFinite(angle)) group.angles[((angle % 8) + 8) % 8]++;
      else group.unknownAngles++;
   }
   return groups.filter((group) => group !== undefined);
}
