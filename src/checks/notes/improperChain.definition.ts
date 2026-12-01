import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';
import { controlGroup, controlList } from '../groupedControls';

export interface IImproperChainParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   BeatLeader: boolean;
   minSliceCount: number;
   openingNoteCount: number;
   maxDirectionAngle: number;
   linkHorizontalMargin: number;
   linkVerticalMargin: number;
   recoveryMultiplier: number;
}

export const improperChainDefinition = defineCheck<IImproperChainParams>({
   id: 'improperChain',
   version: 2,
   category: 'note',
   title: 'Improper Chain',
   description: 'Check for correct use of chain.',
   defaults: {
      enabled: true,
      Unrankable: false,
      BeatLeader: false,
      minSliceCount: 2,
      openingNoteCount: 16,
      maxDirectionAngle: 45,
      linkHorizontalMargin: 1,
      linkVerticalMargin: 0,
      recoveryMultiplier: 1,
   },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Improper Chain', {
            description: 'Check for correct use of chain.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check legacy chain restrictions.',
            }),
            toggleControl('BeatLeader', 'Detailed chain limits', {
               description: 'Check chain heads, direction, placement, and recovery time.',
            }),
         ),
         numberControl('minSliceCount', 'Min slices (including head)', {
            min: 1,
            integer: true,
         }),
         numberControl('openingNoteCount', 'Opening notes without chains', {
            min: 0,
            integer: true,
         }),
         numberControl('maxDirectionAngle', 'Max link angle from head (°)', {
            min: 0,
            max: 180,
            decimals: 1,
         }),
         numberControl('linkHorizontalMargin', 'Horizontal link margin (cells)', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
         numberControl('linkVerticalMargin', 'Vertical link margin (cells)', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
         numberControl('recoveryMultiplier', 'Recovery / chain duration', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
      ),
   ],
});
