import { toggleControl } from '../../types/checks/controls';
import type { IJsonObject } from '../../types/checks/contracts';
import { defineCheck } from '../../types/checks/order';

export interface IWallVisibilityParams extends IJsonObject {
   readonly enabled: boolean;
}

export const wallVisibilityDefinition = defineCheck<IWallVisibilityParams>({
   id: 'wallVisibility',
   category: 'other',
   title: 'Wall Visibility',
   description:
      'Find objects within standard walls at hit time. Player viewpoint and bomb visibility need in-game review.',
   defaults: { enabled: false },
   controls: [toggleControl('enabled', 'Wall visibility')],
});
