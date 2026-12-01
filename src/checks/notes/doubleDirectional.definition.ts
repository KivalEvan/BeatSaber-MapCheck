import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IDoubleDirectionalParams = IToggleCheckParams;

export const doubleDirectionalDefinition = defineToggleCheck({
   id: 'doubleDirectional',
   category: 'note',
   title: 'Double-directional',
   description: 'Check double-directional note swing (this may not mean parity break).',
});
