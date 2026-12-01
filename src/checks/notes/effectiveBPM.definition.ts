import type { ICheckDefinition, IJsonObject } from '../../types/checks/contracts';
import { CheckInputOrder, CheckOutputOrder } from '../../types/checks/order';

export interface IEffectiveBPMParams extends IJsonObject {
   readonly enabled: boolean;
   readonly adjustToBpm: boolean;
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

export const effectiveBPMDefinition: ICheckDefinition<IEffectiveBPMParams> = {
   id: 'effectiveBPM',
   version: 1,
   category: 'note',
   title: 'Effective BPM',
   description:
      'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
   order: {
      input: CheckInputOrder.NOTES_EFFECTIVE_BPM,
      output: CheckOutputOrder.NOTES_EFFECTIVE_BPM,
   },
   defaults: { enabled: true, adjustToBpm: true, ebpmThres: 450, ebpmsThres: 350 },
   controls: [
      {
         type: 'toggle',
         key: 'enabled',
         label: 'Effective BPM threshold',
         description:
            'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
      },
      {
         type: 'number',
         key: 'ebpmThres',
         label: 'threshold:',
         min: 0,
         absolute: true,
         decimals: 1,
      },
      {
         type: 'number',
         key: 'ebpmsThres',
         label: ' (swing): ',
         min: 0,
         absolute: true,
         decimals: 1,
      },
   ],
};
