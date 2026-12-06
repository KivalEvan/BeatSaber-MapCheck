import type { ICheckExecutor, IJsonObject } from '../types/checks/contracts';
import { checkInputOrder } from '../types/checks/order';
import type { IAnalysisCheck, IAnalysisRegistry } from './analysisService';
import { aprilFoolsExecutor } from './general/aprilFools.ts';
import { audioExecutor, coverImageExecutor, previewTimeExecutor } from './general/mediaChecks.ts';
import { mapSchemaExecutor, zipExecutor } from './general/mapFileChecks.ts';
import { progressionExecutor } from './general/progression.ts';
import { insufficientLightExecutor } from './events/insufficientLight.ts';
import { invalidEventBoxExecutor } from './events/invalidEventBox.ts';
import { unlitBombExecutor } from './events/unlitBomb.ts';
import { acceptablePrecExecutor } from './notes/acceptablePrec.ts';
import { angleOffsetExecutor } from './notes/angleOffset.ts';
import { colorCheckExecutor } from './notes/colorCheck.ts';
import { doubleDirectionalExecutor, inlineAngleExecutor } from './notes/swingAngleChecks.ts';
import { effectiveBPMExecutor } from './notes/effectiveBPM.ts';
import { excessiveDoubleExecutor } from './notes/excessiveDouble.ts';
import { hammerHitExecutor } from './notes/hammerHit.ts';
import {
   handclapExecutor,
   hitboxPathExecutor,
   parallelNotesExecutor,
} from './notes/nearbyNoteChecks.ts';
import {
   hitboxInlineExecutor,
   hitboxReverseStairExecutor,
   hitboxStairExecutor,
} from './notes/swingHitboxChecks.ts';
import { improperArcExecutor } from './notes/improperArc.ts';
import { improperChainExecutor } from './notes/improperChain.ts';
import { improperWindowExecutor } from './notes/improperWindow.ts';
import { oneSaberExecutor } from './notes/oneSaber.ts';
import { parityExecutor } from './notes/parity.ts';
import { shradoAngleExecutor } from './notes/shradoAngle.ts';
import { slowSliderExecutor, varySwingExecutor } from './notes/swingSpeedChecks.ts';
import { speedPauseExecutor } from './notes/speedPause.ts';
import { stackedNoteExecutor } from './notes/stackedNote.ts';
import { visionBlockExecutor } from './notes/visionBlock.ts';
import { centerObstacleExecutor } from './obstacles/centerObstacle.ts';
import { rankableObstacleExecutor, zeroObstacleExecutor } from './obstacles/dimensionChecks.ts';
import { shortObstacleExecutor } from './obstacles/shortObstacle.ts';
import { difficultyLabelExecutor, rankabilityExecutor } from './others/rankingEligibilityChecks.ts';
import {
   hotStartExecutor,
   mappedDurationExecutor,
   outroExecutor,
} from './others/songCoverageChecks.ts';
import { invalidObjectExecutor } from './others/invalidObject.ts';
import { njsExecutor, vnjsExecutor } from './others/jumpSpeedChecks.ts';
import { outsidePlayableExecutor } from './others/outsidePlayable.ts';
import { timingDifferenceExecutor } from './others/timingDifference.ts';
import { wallVisibilityExecutor } from './others/wallVisibility.ts';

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

const generalExecutors: readonly ICheckExecutor<never>[] = [
   aprilFoolsExecutor,
   audioExecutor,
   coverImageExecutor,
   mapSchemaExecutor,
   previewTimeExecutor,
   progressionExecutor,
   zipExecutor,
];
const difficultyExecutors: readonly ICheckExecutor<never>[] = [
   insufficientLightExecutor,
   invalidEventBoxExecutor,
   unlitBombExecutor,
   acceptablePrecExecutor,
   angleOffsetExecutor,
   colorCheckExecutor,
   doubleDirectionalExecutor,
   effectiveBPMExecutor,
   excessiveDoubleExecutor,
   hammerHitExecutor,
   handclapExecutor,
   hitboxInlineExecutor,
   hitboxPathExecutor,
   hitboxReverseStairExecutor,
   hitboxStairExecutor,
   improperArcExecutor,
   improperChainExecutor,
   improperWindowExecutor,
   inlineAngleExecutor,
   oneSaberExecutor,
   parallelNotesExecutor,
   parityExecutor,
   shradoAngleExecutor,
   slowSliderExecutor,
   speedPauseExecutor,
   stackedNoteExecutor,
   varySwingExecutor,
   visionBlockExecutor,
   centerObstacleExecutor,
   rankableObstacleExecutor,
   shortObstacleExecutor,
   zeroObstacleExecutor,
   difficultyLabelExecutor,
   hotStartExecutor,
   invalidObjectExecutor,
   mappedDurationExecutor,
   njsExecutor,
   outroExecutor,
   outsidePlayableExecutor,
   rankabilityExecutor,
   timingDifferenceExecutor,
   vnjsExecutor,
   wallVisibilityExecutor,
];
const checks = Object.freeze([
   ...register('general', generalExecutors),
   ...register('difficulty', difficultyExecutors),
]);
const byId = new Map(checks.map((check) => [check.id, check]));
if (byId.size !== checks.length) throw new Error('Worker check IDs must be unique.');

export const workerCheckRegistry: IAnalysisRegistry = { checks, byId };
