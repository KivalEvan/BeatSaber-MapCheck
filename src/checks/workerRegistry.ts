import type { ICheckExecutor, IJsonObject } from '../types/checks/contracts';
import { checkDefinitions } from './definitions';
import { createDefaultParameterSnapshot } from './parameters';
import { insufficientLightExecutor } from './events/insufficientLight';
import { invalidEventBoxExecutor } from './events/invalidEventBox';
import { unlitBombExecutor } from './events/unlitBomb';
import { aprilFoolsExecutor } from './general/aprilFools';
import { audioExecutor } from './general/audio';
import { coverImageExecutor } from './general/coverImage';
import { previewTimeExecutor } from './general/previewTime';
import { progressionExecutor } from './general/progression';
import { zipExecutor } from './general/zip';
import { acceptablePrecExecutor } from './notes/acceptablePrec';
import { angleOffsetExecutor } from './notes/angleOffset';
import { colorCheckExecutor } from './notes/colorCheck';
import { doubleDirectionalExecutor } from './notes/doubleDirectional';
import { effectiveBPMExecutor } from './notes/effectiveBPM';
import { excessiveDoubleExecutor } from './notes/excessiveDouble';
import { hammerHitExecutor } from './notes/hammerHit';
import { handclapExecutor } from './notes/handclap';
import { hitboxInlineExecutor } from './notes/hitboxInline';
import { hitboxPathExecutor } from './notes/hitboxPath';
import { hitboxReverseStairExecutor } from './notes/hitboxReverseStair';
import { hitboxStairExecutor } from './notes/hitboxStair';
import { improperArcExecutor } from './notes/improperArc';
import { improperChainExecutor } from './notes/improperChain';
import { improperWindowExecutor } from './notes/improperWindow';
import { inlineAngleExecutor } from './notes/inlineAngle';
import { oneSaberExecutor } from './notes/oneSaber';
import { parallelNotesExecutor } from './notes/parallelNotes';
import { parityExecutor } from './notes/parity';
import { shradoAngleExecutor } from './notes/shradoAngle';
import { slowSliderExecutor } from './notes/slowSlider';
import { speedPauseExecutor } from './notes/speedPause';
import { stackedNoteExecutor } from './notes/stackedNote';
import { varySwingExecutor } from './notes/varySwing';
import { visionBlockExecutor } from './notes/visionBlock';
import { centerObstacleExecutor } from './obstacles/centerObstacle';
import { rankableObstacleExecutor } from './obstacles/rankableObstacle';
import { shortObstacleExecutor } from './obstacles/shortObstacle';
import { zeroObstacleExecutor } from './obstacles/zeroObstacle';
import { difficultyLabelExecutor } from './others/difficultyLabel';
import { hotStartExecutor } from './others/hotStart';
import { invalidObjectExecutor } from './others/invalidObject';
import { njsExecutor } from './others/njs';
import { outroExecutor } from './others/outro';
import { outsidePlayableExecutor } from './others/outsidePlayable';
import { timingDifferenceExecutor } from './others/timingDifference';
import { vnjsExecutor } from './others/vnjs';
import type { IAnalysisCheck, IAnalysisRegistry } from './analysisService';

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

function eraseExecutorList(
   executors: readonly ICheckExecutor<never>[],
): ICheckExecutor<IJsonObject>[] {
   return executors.map((executor) => eraseExecutorParams(executor));
}

function register(
   target: IAnalysisCheck['target'],
   executors: readonly ICheckExecutor<IJsonObject>[],
): IAnalysisCheck[] {
   return executors.map((executor) => ({ id: executor.id, target, executor }));
}

const general = eraseExecutorList([
   aprilFoolsExecutor,
   zipExecutor,
   audioExecutor,
   coverImageExecutor,
   previewTimeExecutor,
   progressionExecutor,
]);

const difficulty = eraseExecutorList([
   timingDifferenceExecutor,
   invalidObjectExecutor,
   outsidePlayableExecutor,
   hotStartExecutor,
   outroExecutor,
   njsExecutor,
   vnjsExecutor,
   difficultyLabelExecutor,
   insufficientLightExecutor,
   invalidEventBoxExecutor,
   unlitBombExecutor,
   effectiveBPMExecutor,
   acceptablePrecExecutor,
   parityExecutor,
   varySwingExecutor,
   slowSliderExecutor,
   inlineAngleExecutor,
   shradoAngleExecutor,
   speedPauseExecutor,
   improperArcExecutor,
   improperChainExecutor,
   improperWindowExecutor,
   hitboxStairExecutor,
   hitboxReverseStairExecutor,
   hitboxInlineExecutor,
   hitboxPathExecutor,
   parallelNotesExecutor,
   handclapExecutor,
   hammerHitExecutor,
   angleOffsetExecutor,
   oneSaberExecutor,
   excessiveDoubleExecutor,
   colorCheckExecutor,
   stackedNoteExecutor,
   doubleDirectionalExecutor,
   visionBlockExecutor,
   shortObstacleExecutor,
   centerObstacleExecutor,
   zeroObstacleExecutor,
   rankableObstacleExecutor,
]);

const checks = Object.freeze([
   ...register('general', general),
   ...register('difficulty', difficulty),
]);
const byId = new Map(checks.map((check) => [check.id, check]));
if (byId.size !== checks.length) throw new Error('Worker check IDs must be unique.');

export const workerCheckRegistry: IAnalysisRegistry = { checks, byId };

export function createWorkerDefaultParameters() {
   return createDefaultParameterSnapshot(checkDefinitions);
}
