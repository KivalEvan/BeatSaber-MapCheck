import type { ICheckExecutor, IJsonObject } from '../types/checks/contracts';
import { checkInputOrder } from '../types/checks/order';
import type { IAnalysisCheck, IAnalysisRegistry } from './analysisService';
import * as general from './generalExecutors';
import * as difficulty from './difficultyExecutors';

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
      }))
      .sort((left, right) => checkInputOrder(left.id) - checkInputOrder(right.id));
}

const checks = Object.freeze([
   ...register('general', Object.values(general)),
   ...register('difficulty', Object.values(difficulty)),
]);
const byId = new Map(checks.map((check) => [check.id, check]));
if (byId.size !== checks.length) throw new Error('Worker check IDs must be unique.');

export const workerCheckRegistry: IAnalysisRegistry = { checks, byId };
