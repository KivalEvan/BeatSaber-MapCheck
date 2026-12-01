import { isBlueNoteColor, isRedNoteColor } from 'bsmap';
import { ICheckArgs } from '../../types';
import { NoteResult, runTransitionalNote } from './transitionalNoteResults';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { oneSaberDefinition, type IOneSaberParams } from './oneSaber.definition';

export function runLegacy(
   args: ICheckArgs,
   params: IOneSaberParams,
   signal: AbortSignal,
): NoteResult[] {
   let notOneSaberNote;
   let whyisthisonesaber = false;
   let isOneSaber =
      args.beatmap.info.characteristic === 'OneSaber' ||
      args.beatmap.info.customData._oneSaber ||
      args.beatmap.info.customData.oneSaber;
   if (isOneSaber) {
      notOneSaberNote = args.beatmap.data.difficulty.colorNotes.filter((n) =>
         isRedNoteColor(n.color),
      );
   } else {
      const hasBlueNote =
         args.beatmap.data.difficulty.colorNotes.filter((n) => isBlueNoteColor(n.color)).length > 0;
      const hasRedNote =
         args.beatmap.data.difficulty.colorNotes.filter((n) => isRedNoteColor(n.color)).length > 0;
      whyisthisonesaber = hasBlueNote !== hasRedNote;
   }

   if (notOneSaberNote!?.length) {
      return [
         {
            severity: 'error',
            code: 'wrong-one-saber-note',
            label: 'Wrong One Saber Note',
            kind: 'time',
            values: notOneSaberNote!,
         },
      ];
   } else if (whyisthisonesaber) {
      return [
         {
            severity: 'rank',
            code: 'unintended-one-saber',
            label: 'Unintended One Saber',
            kind: 'string',
            text: 'One Saber gameplay outside of One Saber characteristic',
         },
      ];
   }
   return [];
}
export const oneSaberExecutor: ICheckExecutor<IOneSaberParams> = {
   id: oneSaberDefinition.id,
   run(context, params, signal): ICheckResult[] {
      return runTransitionalNote(oneSaberDefinition.id, context, params, signal, runLegacy);
   },
};
