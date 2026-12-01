import { NoteDirection, wrapper } from 'bsmap';
import { ICheckArgs } from '../../types';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { angleOffsetDefinition, type IAngleOffsetParams } from './angleOffset.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IAngleOffsetParams,
   signal: AbortSignal,
): NoteResult[] {
   const results: NoteResult[] = [];
   const directionalAngles: wrapper.IWrapColorNote[] = [];
   const negativeAngles: wrapper.IWrapColorNote[] = [];
   const excessAngles: wrapper.IWrapColorNote[] = [];
   if (!params.Unrankable && !params.Negative && !params.Excess) return results;

   for (const n of args.beatmap.data.difficulty.colorNotes) {
      const ignoreSnap = params['Ignore Snap'] || !precalculated(n)[PrecalculateKey.SNAPPED];
      if (
         params.Unrankable &&
         ((ignoreSnap && n.direction !== NoteDirection.ANY && n.angleOffset !== 0) ||
            (n.direction === NoteDirection.ANY &&
               (n.angleOffset % 45 !== 0 || Math.abs(n.angleOffset) > 45)))
      ) {
         directionalAngles.push(n);
      }
      if (params.Negative && ignoreSnap && n.angleOffset < 0) negativeAngles.push(n);
      if (
         params.Excess &&
         ((ignoreSnap && n.direction !== NoteDirection.ANY && Math.abs(n.angleOffset) >= 45) ||
            (ignoreSnap && n.direction === NoteDirection.ANY && Math.abs(n.angleOffset) >= 90))
      ) {
         excessAngles.push(n);
      }
   }

   if (params.Unrankable && directionalAngles.length) {
      results.push({
         severity: 'rank',
         code: 'unrankable-angle-offset',
         label: 'Unrankable angle offset',
         kind: 'time',
         values: directionalAngles,
      });
   }
   if (params.Negative && negativeAngles.length) {
      results.push({
         severity: 'info',
         code: 'negative-angle-offset',
         label: 'Negative angle offset',
         kind: 'time',
         values: negativeAngles,
      });
   }
   if (params.Excess && excessAngles.length) {
      results.push({
         severity: 'info',
         code: 'excess-angle-offset',
         label: 'Excess angle offset',
         kind: 'time',
         values: excessAngles,
      });
   }

   return results;
}
export const angleOffsetExecutor: ICheckExecutor<IAngleOffsetParams> = {
   id: angleOffsetDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(angleOffsetDefinition.id, context, params, signal, runLegacy);
   },
};
