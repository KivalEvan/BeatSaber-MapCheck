import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IZipParams = IToggleCheckParams;

export const zipDefinition = defineToggleCheck({
   id: 'zip',
   version: 1,
   category: 'general',
   title: 'Beatmap ZIP',
   description: 'Entrypoint not in root directory.',
   defaults: { enabled: true },
});
