import type { IJsonObject } from '../../types/checks/contracts.ts';

export type BuiltInPresetName = 'Default' | 'Beginner' | 'BeatLeader' | 'ScoreSaber';
export interface ICheckParameterInput {
   readonly [checkId: string]: IJsonObject;
}

const BEGINNER: ICheckParameterInput = Object.freeze({
   aprilFools: { enabled: true },
   audio: { enabled: false },
   coverImage: { enabled: true },
   previewTime: { enabled: true },
   progression: {
      enabled: false,
      ExpertPlus: false,
      Expert: false,
      Hard: false,
      Normal: false,
      Easy: false,
   },
   zip: { enabled: true },
   acceptablePrec: { enabled: true, prec: [8, 6] },
   angleOffset: {
      enabled: false,
      Unrankable: false,
      Negative: false,
      Excess: false,
      'Ignore Snap': false,
   },
   colorCheck: { enabled: true },
   doubleDirectional: { enabled: true },
   effectiveBPM: { enabled: true, ebpmThres: 450, ebpmsThres: 350 },
   excessiveDouble: { enabled: true, threshold: 0.6 },
   hammerHit: { enabled: true },
   handclap: { enabled: true },
   hitboxInline: { enabled: true },
   hitboxPath: { enabled: true },
   hitboxReverseStair: { enabled: true },
   hitboxStair: { enabled: true },
   improperArc: { enabled: true, Disconnected: true, Intersected: true, Unrankable: true },
   improperChain: { enabled: true, Unrankable: true },
   improperWindow: { enabled: true },
   inlineAngle: { enabled: true, maxTime: 0.25 },
   oneSaber: { enabled: true },
   parallelNotes: { enabled: true },
   parity: { enabled: true, warningThres: 90, errorThres: 45, allowedRot: 90 },
   shradoAngle: { enabled: true, distance: 1, maxTime: 0.4 },
   slowSlider: { enabled: true, minSpeed: 0.02 },
   speedPause: { enabled: false, maxTime: 0.075 },
   stackedNote: { enabled: true },
   varySwing: { enabled: true },
   visionBlock: { enabled: true, specific: 'time', minTime: 0.1, maxTime: 0.75 },
   centerObstacle: { enabled: true, recovery: 0.4 },
   rankableObstacle: { enabled: false },
   shortObstacle: { enabled: true, minDuration: 0.015 },
   zeroObstacle: { enabled: true },
   insufficientLight: { enabled: true },
   invalidEventBox: { enabled: true },
   unlitBomb: { enabled: true },
   difficultyLabel: { enabled: false },
   hotStart: { enabled: true, time: 1.5 },
   invalidObject: { enabled: true },
   njs: { enabled: true },
   outro: { enabled: true, min: 2, max: 15 },
   outsidePlayable: { enabled: true },
   timingDifference: { enabled: true },
   vnjs: { enabled: true },
});

const BEAT_LEADER: ICheckParameterInput = Object.freeze({
   ...BEGINNER,
   audio: { enabled: true },
   improperArc: { enabled: true, Disconnected: false, Intersected: false, Unrankable: false },
   inlineAngle: { enabled: true, maxTime: 0.15 },
   parity: { enabled: false, warningThres: 90, errorThres: 45, allowedRot: 90 },
   shradoAngle: { enabled: true, distance: 1, maxTime: 0.25 },
   slowSlider: { enabled: true, minSpeed: 0.025 },
   visionBlock: { enabled: true, specific: 'difficulty', minTime: 0.1, maxTime: 0.5 },
   centerObstacle: { enabled: true, recovery: 0.25 },
   difficultyLabel: { enabled: true },
   outro: { enabled: false, min: 2, max: 15 },
});

const SCORE_SABER: ICheckParameterInput = Object.freeze({
   ...BEAT_LEADER,
   progression: {
      enabled: true,
      ExpertPlus: true,
      Expert: true,
      Hard: true,
      Normal: true,
      Easy: true,
   },
   angleOffset: {
      enabled: true,
      Unrankable: true,
      Negative: false,
      Excess: false,
      'Ignore Snap': true,
   },
   improperArc: { enabled: true, Disconnected: true, Intersected: true, Unrankable: true },
   shradoAngle: { enabled: false, distance: 1, maxTime: 0.15 },
   rankableObstacle: { enabled: true },
   outro: { enabled: true, min: 2, max: 15 },
   vnjs: { enabled: false },
});

export const BUILT_IN_PRESET_INPUTS: Readonly<Record<BuiltInPresetName, ICheckParameterInput>> =
   Object.freeze({
      Default: Object.freeze({}),
      Beginner: BEGINNER,
      BeatLeader: BEAT_LEADER,
      ScoreSaber: SCORE_SABER,
   });

export function resolvePresetInput(
   preset: string,
   custom: ICheckParameterInput,
): ICheckParameterInput {
   if (preset === 'Custom') return custom;
   if (
      preset === 'Default' ||
      preset === 'Beginner' ||
      preset === 'BeatLeader' ||
      preset === 'ScoreSaber'
   )
      return BUILT_IN_PRESET_INPUTS[preset];
   return {};
}
