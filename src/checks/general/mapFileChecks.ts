import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts.ts';
import type { IToggleCheckParams } from '../../types/checks/order.ts';
import { textCheckResult } from '../textCheckResult.ts';
import { mapSchemaDefinition, type IZipParams, zipDefinition } from './checks.definition.ts';

export const mapSchemaExecutor: ICheckExecutor<IToggleCheckParams> = {
   id: mapSchemaDefinition.id,
   run(context, _params, signal) {
      if (signal.aborted || context.target !== 'general') return [];
      return (context.schemaIssues ?? []).map(({ filename, message }) =>
         textCheckResult(mapSchemaDefinition.id, filename, 'error', [filename, message]),
      );
   },
};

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
