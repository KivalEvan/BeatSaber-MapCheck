import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts.ts';
import type { IToggleCheckParams } from '../../types/checks/order.ts';
import { textCheckResult } from '../textCheckResult.ts';
import type { IZipParams } from './checks.definition.ts';

export const mapSchemaExecutor: ICheckExecutor<IToggleCheckParams> = {
   id: 'mapSchema',
   run(context, _params, signal) {
      if (signal.aborted || context.target !== 'general') return [];
      return (context.schemaIssues ?? []).map(({ filename, message }) =>
         textCheckResult(mapSchemaExecutor.id, filename, 'error', [filename, message]),
      );
   },
};

export const zipExecutor: ICheckExecutor<IZipParams> = {
   id: 'zip',
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted || !context.load.nestedZip) return [];
      return [
         textCheckResult(zipExecutor.id, 'nested', 'error', [
            'Beatmap in folder ZIP',
            'Info file and the rest should be in the root of zip file.',
         ]),
      ];
   },
};
