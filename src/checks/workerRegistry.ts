import type { ICheckExecutor, IJsonObject } from '../types/checks/contracts';
import { checkInputOrder } from '../types/checks/order';
import type { IAnalysisCheck, IAnalysisRegistry } from './analysisService';
import { zeroObstacleExecutor } from './obstacles/zeroObstacle';

function eraseExecutorParams<P extends IJsonObject>(
   executor: ICheckExecutor<P>,
): ICheckExecutor<IJsonObject> {
   return {
      id: executor.id,
      run(context, params, signal) {
         return executor.run(context, params as P & { readonly enabled: boolean }, signal);
      },
   };
}

function register(
   target: IAnalysisCheck['target'],
   executors: readonly ICheckExecutor<never>[],
): IAnalysisCheck[] {
   return executors
      .map((executor) => ({
         id: executor.id,
         target,
         executor: eraseExecutorParams(executor),
         ...(executor.id === zeroObstacleExecutor.id ? { reuseByPreparedData: true as const } : {}),
      }))
      .sort((left, right) => checkInputOrder(left.id) - checkInputOrder(right.id));
}

// Keep the direct call so Vitest refreshes the glob when check files change.
const generalExecutors: ICheckExecutor<never>[] = Object.values(
   import.meta.glob('./general/*.definition.ts', {
      eager: true,
      import: 'default',
      query: { checkRegistry: 'executor' },
   }),
);
const difficultyExecutors: ICheckExecutor<never>[] = Object.values(
   import.meta.glob(['./*/*.definition.ts', '!./general/*.definition.ts'], {
      eager: true,
      import: 'default',
      query: { checkRegistry: 'executor' },
   }),
);
const checks = Object.freeze([
   ...register('general', generalExecutors),
   ...register('difficulty', difficultyExecutors),
]);
const byId = new Map(checks.map((check) => [check.id, check]));
if (byId.size !== checks.length) throw new Error('Worker check IDs must be unique.');

export const workerCheckRegistry: IAnalysisRegistry = { checks, byId };
