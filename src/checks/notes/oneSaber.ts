import { isBlueNoteColor, isRedNoteColor } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import { NoteResult, createNoteExecutor, timedNoteResult } from './transitionalNoteResults';
import type { IOneSaberParams } from './checks.definition.ts';

export function isOneSaber({ characteristic, customData }: ICheckArgs['beatmap']['info']): boolean {
   return characteristic === 'OneSaber' || !!customData._oneSaber || !!customData.oneSaber;
}

function checkOneSaber(
   { beatmap }: ICheckArgs,
   _params: IOneSaberParams,
   _signal: AbortSignal,
): NoteResult[] {
   const { colorNotes } = beatmap.data.difficulty;
   if (isOneSaber(beatmap.info)) {
      const redNotes = colorNotes.filter((note) => isRedNoteColor(note.color));
      return redNotes.length
         ? [timedNoteResult('error', 'wrong-one-saber-note', 'Wrong One Saber Note', redNotes)]
         : [];
   }

   const hasBlue = colorNotes.some((note) => isBlueNoteColor(note.color));
   const hasRed = colorNotes.some((note) => isRedNoteColor(note.color));
   if (hasBlue === hasRed) return [];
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

export const oneSaberExecutor = createNoteExecutor('oneSaber', checkOneSaber);

export { checkOneSaber as runLegacy };
