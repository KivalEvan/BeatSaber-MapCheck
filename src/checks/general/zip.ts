import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { type IZipParams, zipDefinition } from './zip.definition';

export const zipExecutor: ICheckExecutor<IZipParams> = {
   id: zipDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted || !context.load.nestedZip) return [];
      return [
         {
            id: 'zip.nested',
            checkId: zipDefinition.id,
            code: 'nested',
            severity: 'error',
            message: [
               { type: 'text', text: 'Beatmap in folder ZIP' },
               { type: 'text', text: 'Info file and the rest should be in the root of zip file.' },
            ],
         },
      ];
   },
};
