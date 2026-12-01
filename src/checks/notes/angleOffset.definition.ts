import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IAngleOffsetParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   Negative: boolean;
   Excess: boolean;
   readonly 'Ignore Snap': boolean;
}

export const angleOffsetDefinition: ICheckDefinition<IAngleOffsetParams> = {
   id: 'angleOffset',
   version: 1,
   category: 'note',
   title: 'Angle Offset',
   description: 'Check for unusual angle offset including for rankable criteria.',
   order: {
      input: CheckInputOrder.NOTES_ANGLE_OFFSET,
      output: CheckOutputOrder.NOTES_ANGLE_OFFSET,
   },
   defaults: {
      enabled: false,
      Unrankable: false,
      Negative: false,
      Excess: false,
      'Ignore Snap': false,
   },
   controls: [
      {
         type: 'group',
         label: '',
         controls: [
            {
               type: 'toggle',
               key: 'enabled',
               label: 'Angle Offset',
               description: 'Check for unusual angle offset including for rankable criteria.',
            },
            {
               type: 'group',
               label: '',
               container: 'list',
               controls: [
                  {
                     type: 'toggle',
                     key: 'Unrankable',
                     label: 'Unrankable',
                     description: 'Check for Unrankable angle offset.',
                  },
                  {
                     type: 'toggle',
                     key: 'Negative',
                     label: 'Negative',
                     description: 'Check for Negative angle offset.',
                  },
                  {
                     type: 'toggle',
                     key: 'Excess',
                     label: 'Excess',
                     description: 'Check for Excess angle offset.',
                  },
                  {
                     type: 'toggle',
                     key: 'Ignore Snap',
                     label: 'Ignore Snap',
                     description: 'Check for Ignore Snap angle offset.',
                  },
               ],
            },
         ],
      },
   ],
};
