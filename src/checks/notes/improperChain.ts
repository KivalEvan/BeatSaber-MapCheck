import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { ObjectContainerType } from '../../beatmap/container';
import { NoteDirection, lowestDifferenceMod, vectorDistance } from 'bsmap';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import {
   PrecalculateKey,
   precalculated,
   type PreparedChain,
   type PreparedColorNote,
} from '../../beatmap/precalculate';
import { NoteResult, appendTimedNoteResult, createNoteExecutor } from './transitionalNoteResults';
import { improperChainDefinition, type IImproperChainParams } from './checks.definition.ts';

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
      const latestHeadTime = data.time + 0.001;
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

function firstNoteAtOrAfter(notes: readonly PreparedColorNote[], time: number, seconds = false) {
   let low = 0;
   let high = notes.length;
   while (low < high) {
      const middle = (low + high) >>> 1;
      const noteTime = seconds
         ? precalculated(notes[middle])[PrecalculateKey.SECOND_TIME]
         : notes[middle].time;
      if (noteTime < time) low = middle + 1;
      else high = middle;
   }
   return low;
}

function detailedChains(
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
      const data = precalculated(chain);
      const links = data[PrecalculateKey.CHAIN_LINKS];
      let headIndex = -1;
      for (
         let index = firstNoteAtOrAfter(notes, chain.time - 0.001);
         index < notes.length && notes[index].time <= chain.time + 0.001;
         index++
      ) {
         const note = notes[index];
         if (note.color === chain.color && note.posX === chain.posX && note.posY === chain.posY) {
            headIndex = index;
            break;
         }
      }
      const head = notes[headIndex];
      if (!head || chain.sliceCount < params.minSliceCount) incomplete.push(chain);
      if (head) {
         if (headIndex < params.openingNoteCount) early.push(chain);
      }
      const headPosition = data[PrecalculateKey.POSITION];
      if (
         headPosition[0] < -0.000001 ||
         headPosition[0] > 3.000001 ||
         headPosition[1] < -0.000001 ||
         headPosition[1] > 2.000001 ||
         links.some((link) => {
            const [x, y] = precalculated(link)[PrecalculateKey.POSITION];
            return (
               x < -params.linkHorizontalMargin - 0.000001 ||
               x > 3 + params.linkHorizontalMargin + 0.000001 ||
               y < -params.linkVerticalMargin - 0.000001 ||
               y > 2 + params.linkVerticalMargin + 0.000001
            );
         })
      )
         outside.push(chain);

      if (chain.tailTime < chain.time) direction.push(chain);
      else if (head && links.length) {
         const angle =
            head.direction === NoteDirection.ANY ? 0 : precalculated(head)[PrecalculateKey.ANGLE];
         const headDirection = {
            precalculated: {
               [PrecalculateKey.POSITION]: precalculated(head)[PrecalculateKey.POSITION],
               [PrecalculateKey.ANGLE]: angle,
            },
         };
         if (
            links.some(
               (link) =>
                  !isNotePointing(headDirection, link, params.maxDirectionAngle) ||
                  lowestDifferenceMod(angle, precalculated(link)[PrecalculateKey.ANGLE] + 90, 360) >
                     params.maxDirectionAngle,
            )
         )
            direction.push(chain);
      }
      if (!head) continue;
      const start = data[PrecalculateKey.SECOND_TIME];
      const tail = data[PrecalculateKey.TAIL_SECOND_TIME];
      const handNotes = notesByColor.get(chain.color)!;
      let nextIndex = firstNoteAtOrAfter(handNotes, tail, true);
      if (handNotes[nextIndex] === head) nextIndex++;
      const nextNote = handNotes[nextIndex];
      if (
         nextNote &&
         precalculated(nextNote)[PrecalculateKey.SECOND_TIME] <
            tail + (tail - start) * params.recoveryMultiplier - 0.000001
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
      if (values.length) results.push({ code, label, values, kind: 'time', severity: 'rank' });
   }
   return results;
}

export function runLegacy(
   args: ICheckArgs,
   params: IImproperChainParams,
   signal: AbortSignal,
): NoteResult[] {
   if (params.BeatLeader) return detailedChains(args, params, signal);
   if (!args.beatmap.orderedDifficulty.chains.length) return [];
   const improper = chainImproper(args, signal);
   const unrankable = params.Unrankable ? chainUnrankable(args, signal) : [];

   const results: NoteResult[] = [];
   appendTimedNoteResult(results, 'error', 'improper-chain', 'Improper chain', improper);
   appendTimedNoteResult(results, 'rank', 'unrankable-chain', 'Unrankable chain', unrankable);
   return results;
}
export const improperChainExecutor = createNoteExecutor(improperChainDefinition, runLegacy);
