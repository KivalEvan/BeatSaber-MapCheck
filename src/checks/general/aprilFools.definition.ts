import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IAprilFoolsParams extends IJsonObject {
   readonly enabled: boolean;
}

export const aprilFoolsDefinition: ICheckDefinition<IAprilFoolsParams> = {
   id: 'aprilFools',
   version: 1,
   category: 'general',
   title: 'April Fools',
   description: 'xdd.',
   order: { input: CheckInputOrder.APRIL_FOOLS, output: CheckOutputOrder.APRIL_FOOLS },
   defaults: { enabled: true },
   controls: [],
};
