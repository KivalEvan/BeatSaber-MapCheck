import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType, type IChainLink } from '../../beatmap/container';
import { NoteDirection, lowestDifferenceMod, vectorDistance } from 'bsmap';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import {
   PrecalculateKey,
   precalculated,
   type PositionedObject,
   type PreparedChain,
   type PreparedColorNote,
} from '../../beatmap/precalculate';
import { NoteResult, appendTimedNoteResult, createNoteExecutor } from './transitionalNoteResults';
import type { IImproperChainParams } from './checks.definition.ts';

const HEAD_TOLERANCE_BEATS = 0.001;
const COMPARISON_EPSILON = 0.000001;

function matchesChainHead(note: PreparedColorNote, chain: PreparedChain): boolean {
   const dot = note.direction === NoteDirection.ANY;
   if (!dot && chain.direction !== note.direction) return false;
   if (!dot && chain.sliceCount === 1) return true;
   const noteData = precalculated(note);
   const chainData = precalculated(chain);
   const tail = chainData[PrecalculateKey.TAIL_POSITION];
   if (!(vectorDistance(noteData[PrecalculateKey.POSITION], tail) > 0.1 && chain.sliceCount > 1))
      return false;

   return dot
      ? lowestDifferenceMod(
           noteData[PrecalculateKey.ANGLE],
           chainData[PrecalculateKey.ANGLE],
           360,
        ) < 5
      : isNotePointing(note, { precalculated: { [PrecalculateKey.POSITION]: tail } }, 60);
}

function chainImproper(args: ICheckArgs, signal: AbortSignal) {
   const noteContainer = args.beatmap.noteContainer.toSorted(
      (a, b) =>
         a.data.time - b.data.time ||
         Number(b.type === ObjectContainerType.CHAIN) -
            Number(a.type === ObjectContainerType.CHAIN),
   );

   const result: PreparedChain[] = [];
   chains: for (let i = 0, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const chain = noteContainer[i];
      if (chain.type !== ObjectContainerType.CHAIN) continue;
      const data = chain.data;
      const latestHeadTime = data.time + HEAD_TOLERANCE_BEATS;
      for (let j = i; j < len; j++) {
         if (signal.aborted) return [];
         const other = noteContainer[j];
         if (
            (other.type === ObjectContainerType.COLOR || other.type === ObjectContainerType.BOMB) &&
            data.posX === other.data.posX &&
            data.posY === other.data.posY &&
            other.data.time <= latestHeadTime
         ) {
            if (other.type === ObjectContainerType.BOMB) break;
            if (data.color === other.data.color && matchesChainHead(other.data, data))
               continue chains;
         }
         if (other.data.time > latestHeadTime) break;
      }
      result.push(data);
   }
   return result;
}

function chainUnrankable(args: ICheckArgs, signal: AbortSignal) {
   const noteContainer = args.beatmap.noteContainer.toSorted(
      (a, b) =>
         a.data.time - b.data.time ||
         Number(b.type === ObjectContainerType.COLOR) -
            Number(a.type === ObjectContainerType.COLOR),
   );

   let count = 0;
   const result: PreparedChain[] = [];
   for (let i = 0; i < noteContainer.length; i++) {
      if (signal.aborted) return [];
      const object = noteContainer[i];
      if (object.type === ObjectContainerType.COLOR) {
         count++;
      }

      if (object.type === ObjectContainerType.CHAIN) {
         const links = precalculated(object.data)[PrecalculateKey.CHAIN_LINKS];
         const lastLink = links.at(-1);
         if (
            count <= 16 ||
            object.data.sliceCount < 1 ||
            links.some((link) => {
               const [x, y] = precalculated(link)[PrecalculateKey.POSITION];
               return x < -0.5 || y < -0.5 || x > 3.5 || y > 2.5;
            }) ||
            (lastLink !== undefined &&
               (object.data.tailTime - object.data.time) / noteDistance(lastLink, object.data) >
                  0.1)
         ) {
            result.push(object.data);
         }
      }
   }

   return result;
}

function firstNoteAtOrAfter(
   notes: readonly PreparedColorNote[],
   time: number,
   unit: 'beats' | 'seconds',
) {
   let low = 0;
   let high = notes.length;
   while (low < high) {
      const middle = (low + high) >>> 1;
      const noteTime =
         unit === 'seconds'
            ? precalculated(notes[middle])[PrecalculateKey.SECOND_TIME]
            : notes[middle].time;
      if (noteTime < time) low = middle + 1;
      else high = middle;
   }
   return low;
}

function findChainHeadIndex(notes: readonly PreparedColorNote[], chain: PreparedChain): number {
   const first = firstNoteAtOrAfter(notes, chain.time - HEAD_TOLERANCE_BEATS, 'beats');
   const latest = chain.time + HEAD_TOLERANCE_BEATS;
   for (let index = first; index < notes.length && notes[index].time <= latest; index++) {
      const note = notes[index];
      if (note.color === chain.color && note.posX === chain.posX && note.posY === chain.posY)
         return index;
   }
   return -1;
}

function outsideGrid(object: PositionedObject, horizontalMargin = 0, verticalMargin = 0) {
   const [x, y] = precalculated(object)[PrecalculateKey.POSITION];
   return (
      x < -horizontalMargin - COMPARISON_EPSILON ||
      x > 3 + horizontalMargin + COMPARISON_EPSILON ||
      y < -verticalMargin - COMPARISON_EPSILON ||
      y > 2 + verticalMargin + COMPARISON_EPSILON
   );
}

function exceedsDirectionLimit(
   head: PreparedColorNote,
   links: readonly IChainLink[],
   maxAngle: number,
) {
   if (!links.length) return false;
   const data = precalculated(head);
   const angle = head.direction === NoteDirection.ANY ? 0 : data[PrecalculateKey.ANGLE];
   const headDirection = {
      precalculated: {
         [PrecalculateKey.POSITION]: data[PrecalculateKey.POSITION],
         [PrecalculateKey.ANGLE]: angle,
      },
   };
   return links.some(
      (link) =>
         !isNotePointing(headDirection, link, maxAngle) ||
         lowestDifferenceMod(angle, precalculated(link)[PrecalculateKey.ANGLE] + 90, 360) >
            maxAngle,
   );
}

function hasShortRecovery(
   chain: PreparedChain,
   head: PreparedColorNote,
   handNotes: readonly PreparedColorNote[],
   multiplier: number,
) {
   const data = precalculated(chain);
   const start = data[PrecalculateKey.SECOND_TIME];
   const tail = data[PrecalculateKey.TAIL_SECOND_TIME];
   let nextIndex = firstNoteAtOrAfter(handNotes, tail, 'seconds');
   if (handNotes[nextIndex] === head) nextIndex++;
   const next = handNotes[nextIndex];
   const recoveryEnd = tail + (tail - start) * multiplier;
   return (
      next && precalculated(next)[PrecalculateKey.SECOND_TIME] < recoveryEnd - COMPARISON_EPSILON
   );
}

function checkBeatLeaderChains(
   args: ICheckArgs,
   params: IImproperChainParams,
   signal: AbortSignal,
): NoteResult[] {
   const chains = args.beatmap.data.difficulty.chains;
   if (!chains.length) return [];
   const notes = args.beatmap.orderedDifficulty.colorNotes;
   const notesByColor = new Map<number, PreparedColorNote[]>();
   for (const note of notes) {
      const handNotes = notesByColor.get(note.color);
      if (handNotes) handNotes.push(note);
      else notesByColor.set(note.color, [note]);
   }
   const incomplete: PreparedChain[] = [];
   const early: PreparedChain[] = [];
   const direction: PreparedChain[] = [];
   const outside: PreparedChain[] = [];
   const recovery: PreparedChain[] = [];
   for (const chain of chains) {
      if (signal.aborted) return [];
      const links = precalculated(chain)[PrecalculateKey.CHAIN_LINKS];
      const headIndex = findChainHeadIndex(notes, chain);
      const head = notes[headIndex];
      if (!head || chain.sliceCount < params.minSliceCount) incomplete.push(chain);
      if (head && headIndex < params.openingNoteCount) early.push(chain);
      if (
         outsideGrid(chain) ||
         links.some((link) =>
            outsideGrid(link, params.linkHorizontalMargin, params.linkVerticalMargin),
         )
      )
         outside.push(chain);
      if (
         chain.tailTime < chain.time ||
         (head && exceedsDirectionLimit(head, links, params.maxDirectionAngle))
      )
         direction.push(chain);

      // Opening position counts both hands, but recovery ends at the next note on this hand.
      if (
         head &&
         hasShortRecovery(chain, head, notesByColor.get(chain.color)!, params.recoveryMultiplier)
      )
         recovery.push(chain);
   }
   const results: NoteResult[] = [];
   for (const [code, label, values] of [
      [
         'incomplete',
         `Chain must have a head note and at least ${params.minSliceCount} slices including the head`,
         incomplete,
      ],
      ['first-sixteen', `Chain is part of the first ${params.openingNoteCount} notes`, early],
      [
         'direction',
         `Chain reverses time or exceeds the ${params.maxDirectionAngle}° head direction limit`,
         direction,
      ],
      ['outside-grid', 'Chain extends outside the allowed grid', outside],
      [
         'recovery',
         `Chain recovery is shorter than ${params.recoveryMultiplier} times its duration`,
         recovery,
      ],
   ] as const) {
      appendTimedNoteResult(results, 'rank', code, label, values);
   }
   return results;
}

function checkChains(
   args: ICheckArgs,
   params: IImproperChainParams,
   signal: AbortSignal,
): NoteResult[] {
   if (params.BeatLeader) return checkBeatLeaderChains(args, params, signal);
   if (!args.beatmap.orderedDifficulty.chains.length) return [];
   const improper = chainImproper(args, signal);
   const unrankable = params.Unrankable ? chainUnrankable(args, signal) : [];

   const results: NoteResult[] = [];
   appendTimedNoteResult(results, 'error', 'improper-chain', 'Improper chain', improper);
   appendTimedNoteResult(results, 'rank', 'unrankable-chain', 'Unrankable chain', unrankable);
   return results;
}

export const improperChainExecutor = createNoteExecutor('improperChain', checkChains);

export { checkChains as runLegacy };
