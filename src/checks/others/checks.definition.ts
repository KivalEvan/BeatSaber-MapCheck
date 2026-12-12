import { controlGroup, numberControl, toggleControl } from '../../types/checks/controls';
import {
   defineCheck,
   defineCheckWithToggle,
   defineToggleCheck,
   type IToggleCheckParams,
} from '../../types/checks/order';
import type { IJsonObject } from '../../types/checks/contracts';
import { DifficultyLabelRules } from '../sharedRules.ts';

export { DifficultyLabelRules } from '../sharedRules.ts';

export const difficultyLabelDefinition = defineCheckWithToggle({
   id: 'difficultyLabel',
   category: 'other',
   title: 'Difficulty Label Check',
   description: 'Check label character limits. Display and star order require manual review.',
   defaults: {
      enabled: true,
      rules: DifficultyLabelRules.Characters as DifficultyLabelRules,
      maxCharacters: 30,
   },
   controls: [
      {
         type: 'select',
         key: 'rules',
         label: 'Label rules',
         options: [
            { label: 'Character limit', value: DifficultyLabelRules.Characters },
            { label: 'Manual review only', value: DifficultyLabelRules.BeatLeader },
         ],
      },
      numberControl('maxCharacters', 'Maximum characters', {
         min: 0,
         step: 1,
         integer: true,
         absolute: true,
         decimals: 0,
      }),
   ],
});

export type IDifficultyLabelParams = typeof difficultyLabelDefinition.defaults;

export const hotStartDefinition = defineCheck({
   id: 'hotStart',
   category: 'other',
   title: 'Hot Start',
   description: 'Check for first interactive object starting from start time.',
   defaults: { enabled: true, time: 1.5 },
   controls: [
      toggleControl('enabled', 'Hot Start (s): ', {
         description: 'Check for first interactive object starting from start time.',
      }),
      numberControl('time', '', { min: 0, step: 0.1, absolute: true, decimals: 3 }),
   ],
});

export type IHotStartParams = typeof hotStartDefinition.defaults;

export type IInvalidObjectParams = IToggleCheckParams;

export const invalidObjectDefinition = defineToggleCheck({
   id: 'invalidObject',
   category: 'other',
   title: 'Invalid Object',
   description: 'Validate beatmap object to be compatible with vanilla (ignores for modded).',
});

export const mappedDurationDefinition = defineCheck({
   id: 'mappedDuration',
   category: 'other',
   title: 'Mapped Duration',
   description: 'Check the time from the first note to the last note or chain link.',
   defaults: { enabled: false, min: 45 },
   controls: [
      toggleControl('enabled', 'Mapped duration', {
         description: 'Check the time from the first note to the last note or chain link.',
      }),
      numberControl('min', 'Minimum mapped duration (s)', {
         min: 0,
         step: 0.1,
         absolute: true,
         decimals: 3,
      }),
   ],
});

export type IMappedDurationParams = typeof mappedDurationDefinition.defaults;

export type INjsParams = IToggleCheckParams;

export const njsDefinition = defineToggleCheck({
   id: 'njs',
   category: 'other',
   title: 'NJS Check',
   description: 'Check note jump speed for suitable value.',
});

export const outroDefinition = defineCheck({
   id: 'outro',
   category: 'other',
   title: 'Quick Outro',
   description: 'Check for last interactive or light event before end.',
   defaults: { enabled: true, min: 2, max: 15, minimumInclusive: false, checkMaximum: true },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Quick Outro (s): ', {
            description: 'Check for last interactive or light event before end.',
         }),
      ),
      controlGroup(
         numberControl('min', 'Minimum Interactive Time: ', {
            min: 0,
            step: 0.1,
            absolute: true,
            decimals: 3,
         }),
      ),
      controlGroup(
         numberControl('max', 'Maximum Final Object Time: ', {
            min: 0,
            step: 0.1,
            absolute: true,
            decimals: 3,
         }),
      ),
      toggleControl('minimumInclusive', 'Allow exactly the minimum outro'),
      toggleControl('checkMaximum', 'Check maximum empty outro'),
   ],
});

export type IOutroParams = typeof outroDefinition.defaults;

export type IOutsidePlayableParams = IToggleCheckParams;

export const outsidePlayableDefinition = defineToggleCheck({
   id: 'outsidePlayable',
   category: 'other',
   title: 'Outside Playable Object',
   description: 'Look for objects starting before or ending after the song.',
});

export type RankingRuleset = 'ScoreSaber' | 'BeatLeader';

export interface IRankabilityParams extends IJsonObject {
   readonly enabled: boolean;
   readonly ruleset: RankingRuleset;
   readonly allowRequiredMods: boolean;
   readonly characteristic: string;
   readonly maxFormatVersion: number;
   readonly allowChains: boolean;
   readonly minAudioDuration: number;
   readonly minimumInclusive: boolean;
   readonly maxAudioDuration: number;
}

export const RANKABILITY_RULESET_PARAMS = {
   ScoreSaber: {
      allowRequiredMods: false,
      characteristic: 'Standard',
      maxFormatVersion: 3,
      allowChains: false,
      minAudioDuration: 20,
      minimumInclusive: false,
      maxAudioDuration: 600,
   },
   BeatLeader: {
      allowRequiredMods: false,
      characteristic: '',
      maxFormatVersion: 0,
      allowChains: true,
      minAudioDuration: 0,
      minimumInclusive: false,
      maxAudioDuration: 0,
   },
} as const;

export const rankabilityDefinition = defineCheck<IRankabilityParams>({
   id: 'rankability',
   version: 2,
   category: 'other',
   title: 'Ranking Eligibility',
   description:
      'Check required mods, game mode, file format, chains and audio duration against configured limits.',
   defaults: {
      enabled: false,
      ruleset: 'ScoreSaber',
      ...RANKABILITY_RULESET_PARAMS.ScoreSaber,
   },
   controls: [
      toggleControl('enabled', 'Ranking eligibility'),
      toggleControl('allowRequiredMods', 'Allow required mods'),
      {
         type: 'text',
         key: 'characteristic',
         label: 'Game mode (blank = any)',
      },
      numberControl('maxFormatVersion', 'Max format version (0 = any)', {
         min: 0,
         step: 1,
         integer: true,
         absolute: true,
         breakBefore: true,
      }),
      toggleControl('allowChains', 'Allow chains'),
      numberControl('minAudioDuration', 'Min audio length (s; 0 = off)', {
         min: 0,
         step: 0.1,
         absolute: true,
         decimals: 3,
         breakBefore: true,
      }),
      toggleControl('minimumInclusive', 'Allow exact minimum length'),
      numberControl('maxAudioDuration', 'Max audio length (s; 0 = off)', {
         min: 0,
         step: 0.1,
         absolute: true,
         decimals: 3,
         breakBefore: true,
      }),
   ],
});

export type ITimingDifferenceParams = IToggleCheckParams;

export const timingDifferenceDefinition = defineToggleCheck({
   id: 'timingDifference',
   category: 'other',
   title: 'Timing Difference',
   description: 'Check for timing difference between current and above difficulty.',
   enabled: false,
});

export interface IVnjsParams extends IJsonObject {
   readonly enabled: boolean;
   readonly rules: VnjsRules;
   readonly requireConstant: boolean;
   readonly checkMinimum: boolean;
   readonly minNjs: number;
   readonly checkEasing: boolean;
   readonly checkBaseRange: boolean;
   readonly reviewGameplay: boolean;
}

export enum VnjsRules {
   None = 'none',
   ScoreSaber = 'scoresaber',
   BeatLeader = 'beatleader',
}

type VnjsRuleParameters = Pick<
   IVnjsParams,
   | 'rules'
   | 'requireConstant'
   | 'checkMinimum'
   | 'minNjs'
   | 'checkEasing'
   | 'checkBaseRange'
   | 'reviewGameplay'
>;

export const VNJS_RULE_PARAMETERS: Readonly<Record<VnjsRules, VnjsRuleParameters>> = {
   [VnjsRules.None]: {
      rules: VnjsRules.None,
      requireConstant: false,
      checkMinimum: false,
      minNjs: 1,
      checkEasing: false,
      checkBaseRange: false,
      reviewGameplay: false,
   },
   [VnjsRules.ScoreSaber]: {
      rules: VnjsRules.ScoreSaber,
      requireConstant: true,
      checkMinimum: false,
      minNjs: 1,
      checkEasing: false,
      checkBaseRange: false,
      reviewGameplay: false,
   },
   [VnjsRules.BeatLeader]: {
      rules: VnjsRules.BeatLeader,
      requireConstant: false,
      checkMinimum: true,
      minNjs: 1,
      checkEasing: true,
      checkBaseRange: true,
      reviewGameplay: true,
   },
};

export const vnjsDefinition = defineCheckWithToggle<IVnjsParams>({
   id: 'vnjs',
   version: 2,
   category: 'other',
   title: 'Variable NJS',
   description: 'Look for appropriate variable NJS by change speed and relative NJS from base.',
   defaults: {
      enabled: true,
      ...VNJS_RULE_PARAMETERS[VnjsRules.None],
   },
   controls: [
      toggleControl('requireConstant', 'Require constant NJS'),
      toggleControl('checkMinimum', 'Check minimum NJS'),
      numberControl('minNjs', 'Minimum NJS', { min: 0, step: 0.1, absolute: true, decimals: 2 }),
      toggleControl('checkEasing', 'Check unsupported easing'),
      toggleControl('checkBaseRange', 'Base NJS within speed range'),
      toggleControl('reviewGameplay', 'Remind to review in game'),
   ],
});

export const wallVisibilityDefinition = defineCheck({
   id: 'wallVisibility',
   category: 'other',
   title: 'Wall Visibility',
   description:
      'Find objects within standard walls at hit time. Player viewpoint and bomb visibility need in-game review.',
   defaults: { enabled: false },
   controls: [toggleControl('enabled', 'Wall visibility')],
});

export type IWallVisibilityParams = typeof wallVisibilityDefinition.defaults;

export default [
   difficultyLabelDefinition,
   hotStartDefinition,
   invalidObjectDefinition,
   mappedDurationDefinition,
   njsDefinition,
   outroDefinition,
   outsidePlayableDefinition,
   rankabilityDefinition,
   timingDifferenceDefinition,
   vnjsDefinition,
   wallVisibilityDefinition,
];
