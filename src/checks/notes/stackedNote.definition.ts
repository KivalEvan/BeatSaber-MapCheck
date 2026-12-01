import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IStackedNoteParams = IToggleCheckParams;

export const stackedNoteDefinition = defineToggleCheck({
   id: 'stackedNote',
   version: 1,
   category: 'note',
   title: 'Stacked Note',
   description: 'Look for stacked note.',
   defaults: { enabled: true },
});
