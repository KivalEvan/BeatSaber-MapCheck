import type { ICheckDefinition, IJsonObject } from '../types/checks/contracts';
import { aprilFoolsDefinition } from './general/aprilFools.definition';
import { zipDefinition } from './general/zip.definition';
import { audioDefinition } from './general/audio.definition';
import { coverImageDefinition } from './general/coverImage.definition';
import { previewTimeDefinition } from './general/previewTime.definition';
import { progressionDefinition } from './general/progression.definition';
import { timingDifferenceDefinition } from './others/timingDifference.definition';
import { invalidObjectDefinition } from './others/invalidObject.definition';
import { outsidePlayableDefinition } from './others/outsidePlayable.definition';
import { hotStartDefinition } from './others/hotStart.definition';
import { outroDefinition } from './others/outro.definition';
import { njsDefinition } from './others/njs.definition';
import { vnjsDefinition } from './others/vnjs.definition';
import { difficultyLabelDefinition } from './others/difficultyLabel.definition';
import { insufficientLightDefinition } from './events/insufficientLight.definition';
import { invalidEventBoxDefinition } from './events/invalidEventBox.definition';
import { unlitBombDefinition } from './events/unlitBomb.definition';
import { oneSaberDefinition } from './notes/oneSaber.definition';
import { excessiveDoubleDefinition } from './notes/excessiveDouble.definition';
import { colorCheckDefinition } from './notes/colorCheck.definition';
import { effectiveBPMDefinition } from './notes/effectiveBPM.definition';
import { acceptablePrecDefinition } from './notes/acceptablePrec.definition';
import { parityDefinition } from './notes/parity.definition';
import { varySwingDefinition } from './notes/varySwing.definition';
import { slowSliderDefinition } from './notes/slowSlider.definition';
import { inlineAngleDefinition } from './notes/inlineAngle.definition';
import { shradoAngleDefinition } from './notes/shradoAngle.definition';
import { speedPauseDefinition } from './notes/speedPause.definition';
import { improperArcDefinition } from './notes/improperArc.definition';
import { improperChainDefinition } from './notes/improperChain.definition';
import { improperWindowDefinition } from './notes/improperWindow.definition';
import { hitboxStairDefinition } from './notes/hitboxStair.definition';
import { hitboxReverseStairDefinition } from './notes/hitboxReverseStair.definition';
import { hitboxInlineDefinition } from './notes/hitboxInline.definition';
import { hitboxPathDefinition } from './notes/hitboxPath.definition';
import { parallelNotesDefinition } from './notes/parallelNotes.definition';
import { handclapDefinition } from './notes/handclap.definition';
import { hammerHitDefinition } from './notes/hammerHit.definition';
import { angleOffsetDefinition } from './notes/angleOffset.definition';
import { stackedNoteDefinition } from './notes/stackedNote.definition';
import { doubleDirectionalDefinition } from './notes/doubleDirectional.definition';
import { visionBlockDefinition } from './notes/visionBlock.definition';
import { shortObstacleDefinition } from './obstacles/shortObstacle.definition';
import { centerObstacleDefinition } from './obstacles/centerObstacle.definition';
import { zeroObstacleDefinition } from './obstacles/zeroObstacle.definition';
import { rankableObstacleDefinition } from './obstacles/rankableObstacle.definition';

export const EXPECTED_CHECK_IDS = Object.freeze([
   'aprilFools',
   'zip',
   'audio',
   'coverImage',
   'previewTime',
   'progression',
   'timingDifference',
   'invalidObject',
   'outsidePlayable',
   'hotStart',
   'outro',
   'njs',
   'vnjs',
   'difficultyLabel',
   'insufficientLight',
   'invalidEventBox',
   'unlitBomb',
   'oneSaber',
   'excessiveDouble',
   'colorCheck',
   'effectiveBPM',
   'acceptablePrec',
   'parity',
   'varySwing',
   'slowSlider',
   'inlineAngle',
   'shradoAngle',
   'speedPause',
   'improperArc',
   'improperChain',
   'improperWindow',
   'hitboxStair',
   'hitboxReverseStair',
   'hitboxInline',
   'hitboxPath',
   'parallelNotes',
   'handclap',
   'hammerHit',
   'angleOffset',
   'stackedNote',
   'doubleDirectional',
   'visionBlock',
   'shortObstacle',
   'centerObstacle',
   'zeroObstacle',
   'rankableObstacle',
] as const);

export const EXPECTED_CHECK_COUNT = EXPECTED_CHECK_IDS.length;

function validateOrder(order: number, type: 'input' | 'output', checkId: string): void {
   if (!Number.isInteger(order) || order < 0)
      throw new Error(`Check "${checkId}" has invalid ${type} order metadata.`);
}

function createDefinitions(
   definitions: readonly ICheckDefinition<IJsonObject>[],
): readonly ICheckDefinition<IJsonObject>[] {
   const byId = new Set<string>();
   const inputOrders = new Set<number>();
   const outputOrders = new Set<number>();
   for (const definition of definitions) {
      if (!definition.id) throw new Error('A check definition is missing a stable ID.');
      if (byId.has(definition.id)) throw new Error(`Duplicate check ID "${definition.id}".`);
      validateOrder(definition.order.input, 'input', definition.id);
      validateOrder(definition.order.output, 'output', definition.id);
      if (inputOrders.has(definition.order.input))
         throw new Error(`Duplicate input order for check "${definition.id}".`);
      if (outputOrders.has(definition.order.output))
         throw new Error(`Duplicate output order for check "${definition.id}".`);
      byId.add(definition.id);
      inputOrders.add(definition.order.input);
      outputOrders.add(definition.order.output);
   }

   const ordered = [...definitions].sort((a, b) => a.order.output - b.order.output);
   if (ordered.length !== EXPECTED_CHECK_COUNT)
      throw new Error(`Expected ${EXPECTED_CHECK_COUNT} checks, received ${ordered.length}.`);
   for (const [index, expectedId] of EXPECTED_CHECK_IDS.entries()) {
      if (ordered[index].id !== expectedId)
         throw new Error(`Check order does not match the expected ID "${expectedId}".`);
   }
   return Object.freeze(ordered);
}

export const checkDefinitions = createDefinitions([
   aprilFoolsDefinition,
   zipDefinition,
   audioDefinition,
   coverImageDefinition,
   previewTimeDefinition,
   progressionDefinition,
   timingDifferenceDefinition,
   invalidObjectDefinition,
   outsidePlayableDefinition,
   hotStartDefinition,
   outroDefinition,
   njsDefinition,
   vnjsDefinition,
   difficultyLabelDefinition,
   insufficientLightDefinition,
   invalidEventBoxDefinition,
   unlitBombDefinition,
   oneSaberDefinition,
   excessiveDoubleDefinition,
   colorCheckDefinition,
   effectiveBPMDefinition,
   acceptablePrecDefinition,
   parityDefinition,
   varySwingDefinition,
   slowSliderDefinition,
   inlineAngleDefinition,
   shradoAngleDefinition,
   speedPauseDefinition,
   improperArcDefinition,
   improperChainDefinition,
   improperWindowDefinition,
   hitboxStairDefinition,
   hitboxReverseStairDefinition,
   hitboxInlineDefinition,
   hitboxPathDefinition,
   parallelNotesDefinition,
   handclapDefinition,
   hammerHitDefinition,
   angleOffsetDefinition,
   stackedNoteDefinition,
   doubleDirectionalDefinition,
   visionBlockDefinition,
   shortObstacleDefinition,
   centerObstacleDefinition,
   zeroObstacleDefinition,
   rankableObstacleDefinition,
] as readonly ICheckDefinition<IJsonObject>[]);
