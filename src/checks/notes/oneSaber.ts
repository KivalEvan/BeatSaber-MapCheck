import { isBlueNoteColor, isRedNoteColor } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import { oneSaberDefinition, type IOneSaberParams } from './checks.definition.ts';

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
         timedNoteResult('error', 'wrong-one-saber-note', 'Wrong One Saber Note', notOneSaberNote!),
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
export const oneSaberExecutor = createNoteExecutor(oneSaberDefinition, runLegacy);
