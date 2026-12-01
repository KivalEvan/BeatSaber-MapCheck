import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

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
