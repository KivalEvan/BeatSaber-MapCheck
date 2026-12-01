import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IStackedNoteParams = IToggleCheckParams;

export const stackedNoteDefinition = defineToggleCheck({
   id: 'stackedNote',
   category: 'note',
   title: 'Stacked Note',
   description: 'Look for stacked note.',
});
