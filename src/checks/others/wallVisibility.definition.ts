import { toggleControl } from '../../types/checks/controls';
import { defineCheck } from '../../types/checks/order';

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
