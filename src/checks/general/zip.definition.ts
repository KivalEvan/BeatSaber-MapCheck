import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IZipParams = IToggleCheckParams;

export const zipDefinition = defineToggleCheck({
   id: 'zip',
   category: 'general',
   title: 'Beatmap ZIP',
   description: 'Entrypoint not in root directory.',
});
