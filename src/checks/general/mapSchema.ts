import type { ICheckExecutor } from '../../types/checks/contracts';
import type { IToggleCheckParams } from '../../types/checks/order';
import { textCheckResult } from '../textCheckResult';
import { mapSchemaDefinition } from './mapSchema.definition';

export const mapSchemaExecutor: ICheckExecutor<IToggleCheckParams> = {
   id: mapSchemaDefinition.id,
   run(context, _params, signal) {
      if (signal.aborted || context.target !== 'general') return [];
      return (context.schemaIssues ?? []).map(({ filename, message }) =>
         textCheckResult(mapSchemaDefinition.id, filename, 'error', [filename, message]),
      );
   },
};
