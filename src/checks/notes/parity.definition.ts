import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IParityParams extends IJsonObject {
   readonly enabled: boolean;
   warningThres: number;
   errorThres: number;
   allowedRot: number;
}

export const parityDefinition: ICheckDefinition<IParityParams> = {
   id: 'parity',
   version: 1,
   category: 'note',
   title: 'Parity Check',
   description: 'Perform parity check.',
   order: { input: CheckInputOrder.NOTES_PARITY, output: CheckOutputOrder.NOTES_PARITY },
   defaults: { enabled: true, warningThres: 90, errorThres: 45, allowedRot: 90 },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'toggle',
               key: 'enabled',
               label: 'Parity Check',
               description: 'Perform parity check.',
            },
         ],
      },
   ],
};
