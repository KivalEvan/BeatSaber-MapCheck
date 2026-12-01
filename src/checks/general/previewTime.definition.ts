import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IPreviewTimeParams extends IJsonObject {
   readonly enabled: boolean;
}

export const previewTimeDefinition: ICheckDefinition<IPreviewTimeParams> = {
   id: 'previewTime',
   version: 1,
   category: 'general',
   title: 'Preview Time',
   description: 'Warn default editor preview time.',
   order: {
      input: CheckInputOrder.GENERAL_PREVIEW_TIME,
      output: CheckOutputOrder.GENERAL_PREVIEW_TIME,
   },
   defaults: { enabled: true },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Preview Time',
         description: 'Warn default editor preview time.',
      },
   ],
};
