import { calculateScore, ScoreType, ScoreValue } from 'bsmap';
import type { PreparedBeatmap } from './precalculate';
import { SaberPositionIndex } from './saberPositionIndex';

const DOUBLE_MULTIPLIER_START = 1;
const QUADRUPLE_MULTIPLIER_START = 5;
const MAX_MULTIPLIER_START = 13;
const MAX_ARRAY_LENGTH = 2 ** 32 - 1;

function multiplierAt(index: number): number {
   if (index < DOUBLE_MULTIPLIER_START) return 1;
   if (index < QUADRUPLE_MULTIPLIER_START) return 2;
   if (index < MAX_MULTIPLIER_START) return 4;
   return 8;
}

function sumOfMultipliers(count: number): number {
   return (
      count +
      Math.max(0, count - DOUBLE_MULTIPLIER_START) +
      2 * Math.max(0, count - QUADRUPLE_MULTIPLIER_START) +
      4 * Math.max(0, count - MAX_MULTIPLIER_START)
   );
}

export function calculatePreparedScore(beatmap: PreparedBeatmap): number {
   const { colorNotes, chains, arcs } = beatmap.difficulty;
   const normal = ScoreValue[ScoreType.NORMAL];
   const chainHead = ScoreValue[ScoreType.CHAIN_HEAD];
   // Keep the installed calculator's behavior for unsupported chain lengths or score rules.
   if (
      normal !== 115 ||
      chainHead !== 85 ||
      ScoreValue[ScoreType.ARC_HEAD] !== normal ||
      chains.some(
         ({ sliceCount }) =>
            sliceCount > 1 && (!Number.isInteger(sliceCount) || sliceCount - 1 > MAX_ARRAY_LENGTH),
      )
   )
      return calculateScore(beatmap);

   let score = normal * sumOfMultipliers(colorNotes.length);
   if (!chains.length || !colorNotes.length) return score;

   // bsmap 3.1 scores color notes only. Its sparse chain-link arrays add no score elements.
   // Arc attachment takes priority over chain heads and uses raw tail coordinates at both beats.
   const chainHeads = new Map<number, SaberPositionIndex<true>>();
   for (const { time, color, posX, posY } of chains) {
      let heads = chainHeads.get(time);
      if (!heads) chainHeads.set(time, (heads = new SaberPositionIndex()));
      heads.set(color, posX, posY, true);
   }
   for (const { time, tailTime, color, tailPosX, tailPosY } of arcs) {
      chainHeads.get(time)?.delete(color, tailPosX, tailPosY);
      chainHeads.get(tailTime)?.delete(color, tailPosX, tailPosY);
   }
   // Ties keep input order because their multiplier can change inside a single beat.
   const sorted = colorNotes.every(
      ({ time }, i) => typeof time === 'number' && (i === 0 || time >= colorNotes[i - 1].time),
   )
      ? colorNotes
      : colorNotes.toSorted((a, b) => a.time - b.time);
   for (let index = 0; index < sorted.length; index++) {
      const { time, color, posX, posY } = sorted[index];
      if (chainHeads.get(time)?.get(color, posX, posY))
         score -= (normal - chainHead) * multiplierAt(index);
   }
   return score;
}
