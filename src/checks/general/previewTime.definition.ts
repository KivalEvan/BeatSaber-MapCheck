import { defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';

export type IPreviewTimeParams = IToggleCheckParams;

export const previewTimeDefinition = defineToggleCheck({
   id: 'previewTime',
   version: 1,
   category: 'general',
   title: 'Preview Time',
   description: 'Warn default editor preview time.',
   defaults: { enabled: true },
});
