import { defineCheck } from '../../types/checks/order';

export const aprilFoolsDefinition = defineCheck({
   id: 'aprilFools',
   category: 'general',
   title: 'April Fools',
   description: 'xdd.',
   defaults: { enabled: true },
   controls: [],
});

export type IAprilFoolsParams = typeof aprilFoolsDefinition.defaults;
