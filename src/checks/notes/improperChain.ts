import { ICheckArgs } from '../../types';
import { IChainLink, IObjectContainer, ObjectContainerType } from '../../beatmap/container';
import { NoteDirection, lowestDifferenceMod, vectorDistance } from 'bsmap';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { PrecalculateKey, precalculated, type PreparedChain } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { improperChainDefinition, type IImproperChainParams } from './improperChain.definition';

function chainTailPoint(chain: PreparedChain) {
   return {
      precalculated: {
         [PrecalculateKey.POSITION]: precalculated(chain)[PrecalculateKey.TAIL_POSITION],
      },
   };
}

function chainImproper(args: ICheckArgs, signal: AbortSignal) {
   const noteContainer = [...args.beatmap.noteContainer]
      .sort((a, b) =>
         a.type !== ObjectContainerType.CHAIN ? 1 : b.type !== ObjectContainerType.CHAIN ? -1 : 0,
      )
      .sort((a, b) => a.data.time - b.data.time);

   const result: IObjectContainer[] = [];
   for (let i = 0, potential = true, len = noteContainer.length; i < len; i++) {
      if (signal.aborted) return [];
      const chain = noteContainer[i];
      if (chain.type === ObjectContainerType.CHAIN) {
         potential = true;
         for (let j = i; j < len; j++) {
            if (signal.aborted) return [];
            const other = noteContainer[j];
            if (other.type === ObjectContainerType.COLOR) {
               if (
                  chain.data.posX === other.data.posX &&
                  chain.data.posY === other.data.posY &&
                  other.data.time <= chain.data.time + 0.001 &&
                  chain.data.color === other.data.color &&
                  ((other.data.direction !== NoteDirection.ANY &&
                     chain.data.direction === other.data.direction &&
                     (chain.data.sliceCount === 1 ||
                        (vectorDistance(
                           precalculated(other.data)[PrecalculateKey.POSITION],
                           precalculated(chain.data)[PrecalculateKey.TAIL_POSITION],
                        ) > 0.1 &&
                           chain.data.sliceCount > 1 &&
                           isNotePointing(other.data, chainTailPoint(chain.data), 60)))) ||
                     (other.data.direction === NoteDirection.ANY &&
                        vectorDistance(
                           precalculated(other.data)[PrecalculateKey.POSITION],
                           precalculated(chain.data)[PrecalculateKey.TAIL_POSITION],
                        ) > 0.1 &&
                        chain.data.sliceCount > 1 &&
                        lowestDifferenceMod(
                           precalculated(other.data)[PrecalculateKey.ANGLE],
                           precalculated(chain.data)[PrecalculateKey.ANGLE],
                           360,
                        ) < 5))
               ) {
                  potential = false;
                  break;
               }
            }
            if (other.type === ObjectContainerType.BOMB) {
               if (
                  chain.data.posX === other.data.posX &&
                  chain.data.posY === other.data.posY &&
                  other.data.time <= chain.data.time + 0.001
               ) {
                  break;
               }
            }
            if (other.data.time > chain.data.time + 0.001) {
               break;
            }
         }
         if (potential) {
            result.push(chain);
         }
      }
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
   const result = [];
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
            precalculated(object.data)[PrecalculateKey.CHAIN_LINKS].some(
               (l: IChainLink) =>
                  precalculated(l)[PrecalculateKey.POSITION][0] < 0 - 0.5 ||
                  precalculated(l)[PrecalculateKey.POSITION][1] < 0 - 0.5 ||
                  precalculated(l)[PrecalculateKey.POSITION][0] > 3 + 0.5 ||
                  precalculated(l)[PrecalculateKey.POSITION][1] > 2 + 0.5,
            ) ||
            (object.data.tailTime - object.data.time) /
               noteDistance(
                  precalculated(object.data)[PrecalculateKey.CHAIN_LINKS].at(-1)!,
                  object.data,
               ) >
               0.1
         ) {
            result.push(object);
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
   if (improper.length) {
      results.push({
         severity: 'error',
         code: 'improper-chain',
         label: 'Improper chain',
         kind: 'time',
         values: improper.map((n) => n.data),
      });
   }
   if (unrankable.length) {
      results.push({
         severity: 'rank',
         code: 'unrankable-chain',
         label: 'Unrankable chain',
         kind: 'time',
         values: unrankable.map((n) => n.data),
      });
   }
   return results;
}
export const improperChainExecutor: ICheckExecutor<IImproperChainParams> = {
   id: improperChainDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(improperChainDefinition.id, context, params, signal, runLegacy);
   },
};
