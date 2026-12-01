import type { ControlSpec, IGroupControlSpec } from '../types/checks/contracts';

export function controlGroup(...controls: ControlSpec[]): IGroupControlSpec {
   return { type: 'group', label: '', controls };
}

export function controlList(...controls: ControlSpec[]): IGroupControlSpec {
   return { type: 'group', label: '', container: 'list', controls };
}
