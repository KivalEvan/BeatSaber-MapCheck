import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheckWithToggle } from '../../types/checks/order';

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
