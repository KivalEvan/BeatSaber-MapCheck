import { numberControl, toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IMappedDurationParams extends IJsonObject {
   readonly enabled: boolean;
   min: number;
}

export const mappedDurationDefinition = defineCheck<IMappedDurationParams>({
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
