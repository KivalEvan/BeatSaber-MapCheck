import { ICheckArgs } from '../../types';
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
import { improperChainDefinition, type IImproperChainParams } from './improperChain.definition';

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
   const noteContainer = [...args.beatmap.noteContainer]
      .sort((a, b) =>
         a.type !== ObjectContainerType.CHAIN ? 1 : b.type !== ObjectContainerType.CHAIN ? -1 : 0,
      )
      .sort((a, b) => a.data.time - b.data.time);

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
   const noteContainer = [...args.beatmap.noteContainer]
      .sort((a, b) =>
         a.type !== ObjectContainerType.COLOR ? 1 : b.type !== ObjectContainerType.COLOR ? -1 : 0,
      )
      .sort((a, b) => a.data.time - b.data.time);

   let count = 0;
   const result: PreparedChain[] = [];
   for (let i = 0; i < noteContainer.length; i++) {
      if (signal.aborted) return [];
      const object = noteContainer[i];
      if (object.type === ObjectContainerType.COLOR) {
         count++;
      }

      if (object.type === ObjectContainerType.CHAIN) {
         if (
            count <= 16 ||
            object.data.sliceCount < 1 ||
            precalculated(object.data)[PrecalculateKey.CHAIN_LINKS].some((link) => {
               const [x, y] = precalculated(link)[PrecalculateKey.POSITION];
               return x < -0.5 || y < -0.5 || x > 3.5 || y > 2.5;
            }) ||
            (object.data.tailTime - object.data.time) /
               noteDistance(
                  precalculated(object.data)[PrecalculateKey.CHAIN_LINKS].at(-1)!,
                  object.data,
               ) >
               0.1
         ) {
            result.push(object.data);
         }
      }
   }

   return result;
}

export function runLegacy(
   args: ICheckArgs,
   params: IImproperChainParams,
   signal: AbortSignal,
): NoteResult[] {
   const improper = chainImproper(args, signal);
   const unrankable = params.Unrankable ? chainUnrankable(args, signal) : [];

   const results: NoteResult[] = [];
   appendTimedNoteResult(results, 'error', 'improper-chain', 'Improper chain', improper);
   appendTimedNoteResult(results, 'rank', 'unrankable-chain', 'Unrankable chain', unrankable);
   return results;
}
export const improperChainExecutor = createNoteExecutor(improperChainDefinition, runLegacy);
