import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { type IZipParams, zipDefinition } from './zip.definition';
import { textCheckResult } from '../textCheckResult';

export const zipExecutor: ICheckExecutor<IZipParams> = {
   id: zipDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted || !context.load.nestedZip) return [];
      return [
         textCheckResult(zipDefinition.id, 'nested', 'error', [
            'Beatmap in folder ZIP',
            'Info file and the rest should be in the root of zip file.',
         ]),
      ];
   },
};
