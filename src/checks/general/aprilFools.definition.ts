import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IAprilFoolsParams extends IJsonObject {
   readonly enabled: boolean;
}

export const aprilFoolsDefinition = defineCheck<IAprilFoolsParams>({
   id: 'aprilFools',
   version: 1,
   category: 'general',
   title: 'April Fools',
   description: 'xdd.',
   defaults: { enabled: true },
   controls: [],
});
