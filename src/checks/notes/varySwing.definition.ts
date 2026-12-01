import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IVarySwingParams extends IJsonObject {
   readonly enabled: boolean;
}

export const varySwingDefinition: ICheckDefinition<IVarySwingParams> = {
   id: 'varySwing',
   version: 1,
   category: 'note',
   title: 'Varying Swing Speed',
   description: 'Check for varying swing speed due to changes in slider distance.',
   order: { input: CheckInputOrder.NOTES_VARY_SWING, output: CheckOutputOrder.NOTES_VARY_SWING },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Varying Swing Speed',
         description: 'Check for varying swing speed due to changes in slider distance.',
      },
   ],
};
