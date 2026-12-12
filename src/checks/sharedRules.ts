import { round } from 'bsmap/utils/math';
import type { IJsonObject } from '../types/checks/contracts.ts';

export enum DifficultyLabelRules {
   Characters = 'characters',
   BeatLeader = 'beatleader',
}

export interface IEffectiveBPMParams extends IJsonObject {
   readonly enabled: boolean;
   readonly adjustToBpm: boolean;
   scoreSaberBursts: boolean;
   ebpmThres: number;
   ebpmsThres: number;
}

export function adjustEffectiveBPMParams(
   params: IEffectiveBPMParams,
   bpm: number,
): IEffectiveBPMParams {
   return {
      ...params,
      adjustToBpm: false,
      ebpmThres: round(Math.min(450, bpm * 2 * 1.285714), 1),
      ebpmsThres: round(Math.min(350, bpm * 2), 1),
   };
}
