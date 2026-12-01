import type { IJsonObject } from '../../types/checks/contracts.ts';
import { RANKABILITY_RULESET_PARAMS } from '../../checks/others/rankability.definition.ts';
import { VNJS_RULE_PARAMETERS, VnjsRules } from '../../checks/others/vnjs.definition.ts';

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
   rankability: { enabled: true, ruleset: 'BeatLeader', ...RANKABILITY_RULESET_PARAMS.BeatLeader },
   mappedDuration: { enabled: true },
   wallVisibility: { enabled: true },
   improperArc: { enabled: true, Disconnected: false, Intersected: false, Unrankable: false },
   improperChain: {
      enabled: true,
      Unrankable: false,
      BeatLeader: true,
      minSliceCount: 2,
      openingNoteCount: 16,
      maxDirectionAngle: 45,
      linkHorizontalMargin: 1,
      linkVerticalMargin: 0,
      recoveryMultiplier: 1,
   },
   inlineAngle: { enabled: true, maxTime: 0.15 },
   parity: { enabled: false, warningThres: 90, errorThres: 45, allowedRot: 90 },
   shradoAngle: { enabled: true, distance: 1, maxTime: 0.25 },
   slowSlider: { enabled: true, minSpeed: 0.025 },
   visionBlock: { enabled: true, specific: 'beatleader', minTime: 0.1, maxTime: 0.5 },
   centerObstacle: { enabled: true, recovery: 0.25 },
   shortObstacle: {
      enabled: true,
      minDuration: 0.015,
      BeatLeader: true,
      trailingMinDuration: 0.0138,
      longWallGrace: 0.25,
      anyWallGrace: 0.1,
   },
   difficultyLabel: { enabled: true, rules: 'beatleader' },
   insufficientLight: { enabled: true, rule: 'beatleader', minEventsPerBeat: 1 },
   unlitBomb: { enabled: true, rule: 'beatleader', minBrightness: 0.5, reactionTime: 0.25 },
   outro: { enabled: true, min: 2, max: 15, minimumInclusive: true, checkMaximum: false },
   vnjs: { enabled: true, ...VNJS_RULE_PARAMETERS[VnjsRules.BeatLeader] },
});

const SCORE_SABER: ICheckParameterInput = Object.freeze({
   ...BEAT_LEADER,
   rankability: { enabled: true, ruleset: 'ScoreSaber', ...RANKABILITY_RULESET_PARAMS.ScoreSaber },
   mappedDuration: { enabled: false },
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
   effectiveBPM: { enabled: true, ebpmThres: 450, ebpmsThres: 350, scoreSaberBursts: true },
   improperArc: { enabled: true, Disconnected: true, Intersected: true, Unrankable: true },
   improperChain: { enabled: true, Unrankable: true, BeatLeader: false },
   shradoAngle: { enabled: false, distance: 1, maxTime: 0.15 },
   visionBlock: { enabled: true, specific: 'difficulty', minTime: 0.1, maxTime: 0.5 },
   shortObstacle: { enabled: true, minDuration: 0.015, BeatLeader: false },
   rankableObstacle: { enabled: true },
   difficultyLabel: { enabled: true, rules: 'characters', maxCharacters: 30 },
   insufficientLight: { enabled: true, rule: 'general', minEvents: 11 },
   unlitBomb: { enabled: true, rule: 'general' },
   outro: { enabled: true, min: 2, max: 15, minimumInclusive: false, checkMaximum: true },
   vnjs: { enabled: true, ...VNJS_RULE_PARAMETERS[VnjsRules.ScoreSaber] },
});

export const BUILT_IN_PRESET_INPUTS: Readonly<Record<BuiltInPresetName, ICheckParameterInput>> =
   Object.freeze({
      Default: Object.freeze({}),
      Beginner: BEGINNER,
      BeatLeader: BEAT_LEADER,
      ScoreSaber: SCORE_SABER,
   });

export function parsePresetName(value: string | null): BuiltInPresetName | 'Custom' | null {
   const name = value?.trim().toLowerCase();
   if (name === 'custom') return 'Custom';
   return (
      (Object.keys(BUILT_IN_PRESET_INPUTS) as BuiltInPresetName[]).find(
         (preset) => preset.toLowerCase() === name,
      ) ?? null
   );
}

export function resolvePresetInput(
   preset: string,
   custom: ICheckParameterInput,
): ICheckParameterInput {
   if (preset === 'Custom') return custom;
   return typeof preset === 'string' && Object.hasOwn(BUILT_IN_PRESET_INPUTS, preset)
      ? BUILT_IN_PRESET_INPUTS[preset as BuiltInPresetName]
      : {};
}
