import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { previewTimeDefinition, type IPreviewTimeParams } from './previewTime.definition';

export const previewTimeExecutor: ICheckExecutor<IPreviewTimeParams> = {
   id: previewTimeDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const { previewStartTime, previewDuration } = context.info.audio;
      return previewStartTime === 12 && previewDuration === 10
         ? [
              {
                 id: 'previewTime.default-preview',
                 checkId: previewTimeDefinition.id,
                 code: 'default-preview',
                 severity: 'info',
                 message: [
                    { type: 'text', text: 'Default preview time' },
                    {
                       type: 'text',
                       text: "strongly recommended to set for audience's 1st impression",
                    },
                 ],
              },
           ]
         : [];
   },
};
