import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IEffectiveBPMParams extends IJsonObject {
   readonly enabled: boolean;
   readonly adjustToBpm: boolean;
   scoreSaberBursts: boolean;
   ebpmThres: number;
   ebpmsThres: number;
}

function roundToTenth(value: number): number {
   return Math.round(value * 10) / 10;
}

export function adjustEffectiveBPMParams(
   params: IEffectiveBPMParams,
   bpm: number,
): IEffectiveBPMParams {
   return {
      ...params,
      adjustToBpm: false,
      ebpmThres: roundToTenth(Math.min(450, bpm * 2 * 1.285714)),
      ebpmsThres: roundToTenth(Math.min(350, bpm * 2)),
   };
}

export const effectiveBPMDefinition = defineCheck<IEffectiveBPMParams>({
   id: 'effectiveBPM',
   version: 2,
   category: 'note',
   title: 'Effective BPM',
   description:
      'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
   defaults: {
      enabled: true,
      adjustToBpm: true,
      scoreSaberBursts: false,
      ebpmThres: 450,
      ebpmsThres: 350,
   },
   controls: [
      toggleControl('enabled', 'Effective BPM threshold', {
         description:
            'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
      }),
      toggleControl('scoreSaberBursts', 'ScoreSaber burst review', {
         description:
            'Highlight swing gaps above 350 EBPM for review against ScoreSaber burst length, recovery and pattern limits. Swing grouping and burst boundaries need manual review.',
      }),
      numberControl('ebpmThres', 'threshold:', { min: 0, absolute: true, decimals: 1 }),
      numberControl('ebpmsThres', ' (swing): ', { min: 0, absolute: true, decimals: 1 }),
   ],
});
