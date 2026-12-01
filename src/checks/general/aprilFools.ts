import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { aprilFoolsDefinition, type IAprilFoolsParams } from './aprilFools.definition';

export const aprilFoolsExecutor: ICheckExecutor<IAprilFoolsParams> = {
   id: aprilFoolsDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const { day, month } = context.facts.date;
      if (context.facts.aprilFooled === 2 || day !== 1 || month !== 3) return [];
      return [
         {
            id: 'aprilFools.agentic-am',
            checkId: aprilFoolsDefinition.id,
            code: 'agentic-am',
            message: [
               { type: 'emphasis', text: ' ⚠️ Agentic AM usage spotted:' },
               {
                  type: 'text',
                  text: ' the beatmap may have used automated mapping or vibe mapped check and may fall under violation, click ',
               },
               {
                  type: 'action',
                  text: 'this link for more info.',
                  action: 'april-fools-info',
               },
            ],
         },
      ];
   },
};
