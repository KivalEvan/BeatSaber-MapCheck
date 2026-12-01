import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { previewTimeDefinition, type IPreviewTimeParams } from './previewTime.definition';
import { textCheckResult } from '../textCheckResult';

export const previewTimeExecutor: ICheckExecutor<IPreviewTimeParams> = {
   id: previewTimeDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const { previewStartTime, previewDuration } = context.info.audio;
      return previewStartTime === 12 && previewDuration === 10
         ? [
              textCheckResult(previewTimeDefinition.id, 'default-preview', 'info', [
                 'Default preview time',
                 "strongly recommended to set for audience's 1st impression",
              ]),
           ]
         : [];
   },
};
