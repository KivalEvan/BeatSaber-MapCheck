import type {
   ControlSpec,
   IGroupControlSpec,
   INumberControlSpec,
   ITempoInputControlSpec,
   IToggleControlSpec,
} from './contracts';

export function toggleControl(
   key: string,
   label: string,
   options: Omit<IToggleControlSpec, 'type' | 'key' | 'label'> = {},
): IToggleControlSpec {
   return { type: 'toggle', key, label, ...options };
}

export function numberControl(
   key: string,
   label: string,
   options: Omit<INumberControlSpec, 'type' | 'key' | 'label'> = {},
): INumberControlSpec {
   return { type: 'number', key, label, ...options };
}

export function tempoControl(
   key: string,
   label: string,
   beatLabel: string,
   options: Omit<
      ITempoInputControlSpec,
      'type' | 'key' | 'label' | 'beatLabel' | 'storedUnit' | 'min' | 'beatMin'
   > = {},
): ITempoInputControlSpec {
   return {
      type: 'tempo',
      key,
      label,
      beatLabel,
      storedUnit: 'seconds',
      min: 0,
      beatMin: 0,
      ...options,
   };
}

export function controlGroup(...controls: ControlSpec[]): IGroupControlSpec {
   return { type: 'group', label: '', controls };
}

export function controlList(...controls: ControlSpec[]): IGroupControlSpec {
   return { type: 'group', label: '', container: 'list', controls };
}
