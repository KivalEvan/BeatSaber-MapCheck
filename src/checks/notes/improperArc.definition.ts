import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';
import { controlGroup, controlList } from '../groupedControls';

export interface IImproperArcParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   readonly Disconnected: boolean;
   readonly Intersected: boolean;
}

export const improperArcDefinition = defineCheck<IImproperArcParams>({
   id: 'improperArc',
   category: 'note',
   title: 'Improper Arc',
   description: 'Check for correct use of arc.',
   defaults: { enabled: true, Unrankable: false, Disconnected: true, Intersected: true },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Improper Arc', {
            description: 'Check for correct use of arc.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check for Unrankable angle offset.',
            }),
            toggleControl('Disconnected', 'Disconnected', {
               description: 'Check for Disconnected angle offset.',
            }),
            toggleControl('Intersected', 'Intersected', {
               description: 'Check for Intersected angle offset.',
            }),
         ),
      ),
   ],
});
