import { For, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { IBeatmapDto } from '../../../worker/protocol.ts';
import { toBeatTime, toRealTime } from '../../../beatmap/timeProcessor.ts';
import type {
   ICheckDefinition,
   INumberControlSpec,
   ControlSpec,
   IJsonObject,
   JsonValue,
} from '../../../types/checks/contracts.ts';
import { useApp } from '../../context.tsx';
import { selectedBeatmap } from './selectedBeatmap.ts';
import checkControlsStyles from './CheckControls.module.scss';
import inputStyles from '../../components/Input.module.scss';

function round(value: number, decimals: number): number {
   const factor = 10 ** decimals;
   return Math.round(value * factor) / factor;
}

function readParam(app: ReturnType<typeof useApp>, checkId: string, key: string): JsonValue {
   return app.checkParameters()[checkId]?.[key] ?? null;
}

function tempoToBeat(checkId: string, seconds: number, beatmap: IBeatmapDto): number {
   const timeProcessor = beatmap.timeProcessor;
   if (checkId === 'slowSlider' || checkId === 'speedPause')
      return 1 / toBeatTime(timeProcessor, seconds, false);
   return toBeatTime(timeProcessor, seconds, false);
}

function tempoToSeconds(checkId: string, beats: number, beatmap: IBeatmapDto): number {
   const timeProcessor = beatmap.timeProcessor;
   return checkId === 'slowSlider' || checkId === 'speedPause'
      ? toRealTime(timeProcessor, 1 / beats, false)
      : toRealTime(timeProcessor, beats, false);
}

export function CheckControl({
   definition,
   control,
}: {
   definition: ICheckDefinition<IJsonObject>;
   control: ControlSpec;
}) {
   const app = useApp();
   const id = (suffix: string = control.type) =>
      `checks__control-${definition.id}-${control.type}-${suffix}`;
   const setValue = (key: string, value: JsonValue) =>
      app.updateCheckParameter(definition.id, key, value);
   const value = () => readParam(app, definition.id, 'key' in control ? control.key : '');
   const accessibleName = (label: string, key: string, unit?: string) =>
      `${definition.title}: ${label.trim().replace(/:$/, '') || key}${unit ? ` (${unit})` : ''}`;
   const labelClass = (label: string) =>
      label.replace(/\W/g, '').toLowerCase() === definition.title.replace(/\W/g, '').toLowerCase()
         ? 'visually-hidden'
         : undefined;

   const numberField = (field: {
      suffix: string;
      label: string;
      limits: Pick<INumberControlSpec, 'min' | 'max' | 'step'>;
      value: () => number;
      change: (input: HTMLInputElement) => void;
      unit?: 'milliseconds' | 'beats';
      disabled?: () => boolean;
   }) => {
      const inputId = id(field.suffix);
      const key = 'key' in control ? control.key : '';
      return (
         <>
            <label
               class={field.unit === 'beats' ? undefined : labelClass(field.label)}
               for={inputId}
            >
               {field.label}
            </label>
            <input
               class={inputStyles['input--small']}
               id={inputId}
               type="number"
               aria-label={accessibleName(field.label, key, field.unit)}
               min={field.limits.min}
               max={field.limits.max}
               step={field.limits.step}
               value={field.value()}
               disabled={field.disabled?.()}
               onChange={(event) => field.change(event.currentTarget)}
            />
         </>
      );
   };

   switch (control.type) {
      case 'toggle': {
         const toggle = (
            <>
               <input
                  id={id(control.key)}
                  type="checkbox"
                  aria-label={
                     control.key === 'enabled'
                        ? undefined
                        : accessibleName(control.label, control.key)
                  }
                  aria-labelledby={
                     control.key === 'enabled'
                        ? `checks__control-title-${definition.id}`
                        : undefined
                  }
                  checked={value() === true}
                  onChange={(event) => setValue(control.key, event.currentTarget.checked)}
               />
               <label
                  class={control.key === 'enabled' ? 'visually-hidden' : labelClass(control.label)}
                  for={id(control.key)}
                  title={control.description ?? ''}
               >
                  {' ' + control.label}
               </label>
            </>
         );
         return control.container === 'block' ? <div>{toggle}</div> : toggle;
      }
      case 'number':
         return (
            <>
               <Show when={control.breakBefore}>
                  <br />
               </Show>
               {numberField({
                  suffix: control.key,
                  label: control.label,
                  limits: control,
                  value: () => value() as number,
                  change: (input) => {
                     const parsed = control.integer
                        ? Number.parseInt(input.value, 10)
                        : Number.parseFloat(input.value);
                     if (!Number.isFinite(parsed)) return;
                     const normalized = control.absolute ? Math.abs(parsed) : parsed;
                     const rounded =
                        control.decimals === undefined
                           ? normalized
                           : round(normalized, control.decimals);
                     const next =
                        control.clampMin && control.min !== undefined
                           ? Math.max(rounded, control.min)
                           : rounded;
                     setValue(control.key, next);
                  },
               })}
            </>
         );
      case 'text':
         return (
            <>
               <input
                  class={inputStyles['input--small']}
                  id={id(control.key)}
                  type="text"
                  aria-label={accessibleName(control.label, control.key)}
                  value={
                     Array.isArray(value())
                        ? (value() as number[]).join(' ')
                        : String(value() ?? '')
                  }
                  onChange={(event) => {
                     const next =
                        control.parse === 'positive-integers'
                           ? event.currentTarget.value
                                .trim()
                                .split(/\s+/)
                                .map((item) => Number.parseInt(item, 10))
                                .filter((item) => Number.isInteger(item) && item > 0)
                           : event.currentTarget.value;
                     setValue(control.key, next);
                  }}
               />
               <label class={labelClass(control.label)} for={id(control.key)}>
                  {control.label}
               </label>
            </>
         );
      case 'select':
         return (
            <div>
               <label class={labelClass(control.label)} for={id(control.key)}>
                  {control.label}
               </label>
               <select
                  class={checkControlsStyles['input-toggle']}
                  id={id(control.key)}
                  value={String(value())}
                  aria-label={accessibleName(control.label, control.key)}
                  onChange={(event) => {
                     const option = control.options.find(
                        (candidate) => String(candidate.value) === event.currentTarget.value,
                     );
                     if (option) setValue(control.key, option.value);
                  }}
               >
                  <For each={control.options}>
                     {(option) => <option value={String(option.value)}>{option.label}</option>}
                  </For>
               </select>
            </div>
         );
      case 'radio':
         return (
            <>
               <Show when={control.breakBefore}>
                  <br />
               </Show>
               <For each={control.options}>
                  {(option, index) => {
                     const optionId = id(`${control.key}-${index()}`);
                     return (
                        <>
                           <input
                              id={optionId}
                              name={`checks__${definition.id}-${control.group}`}
                              type="radio"
                              aria-label={accessibleName(option.label, control.key)}
                              value={String(option.value)}
                              checked={value() === option.value}
                              onChange={() => setValue(control.key, option.value)}
                           />
                           <label for={optionId}>{option.label}</label>
                        </>
                     );
                  }}
               </For>
            </>
         );
      case 'tempo': {
         const beatmap = () => selectedBeatmap(app);
         const seconds = () => value() as number;
         const beatValue = () => {
            const current = beatmap();
            return current ? round(tempoToBeat(definition.id, seconds(), current), 2) : 0;
         };
         const updateSeconds = (next: number) => {
            if (!Number.isFinite(next)) return;
            const secondsValue = (control.absolute === false ? next : Math.abs(next)) / 1000;
            setValue(control.key, secondsValue);
            if (control.maximumKey) {
               const maximum = readParam(app, definition.id, control.maximumKey);
               if (typeof maximum === 'number' && secondsValue > maximum)
                  setValue(control.maximumKey, secondsValue);
            }
         };
         return (
            <div class={checkControlsStyles['checks__tempo-pair']}>
               {numberField({
                  suffix: control.key + '-ms',
                  label: control.label,
                  limits: control,
                  unit: 'milliseconds',
                  value: () => round(seconds() * 1000, control.decimals ?? 1),
                  change: (input) => updateSeconds(Number.parseFloat(input.value)),
               })}
               {numberField({
                  suffix: control.key + '-beat',
                  label: control.beatLabel,
                  limits: { min: control.beatMin, max: control.beatMax, step: control.beatStep },
                  unit: 'beats',
                  value: beatValue,
                  disabled: () => !beatmap(),
                  change: (input) => {
                     const current = beatmap();
                     const beats = Math.abs(Number.parseFloat(input.value));
                     if (current && Number.isFinite(beats) && beats > 0)
                        updateSeconds(tempoToSeconds(definition.id, beats, current) * 1000);
                  },
               })}
            </div>
         );
      }
      case 'group': {
         const list = control.container === 'list';
         const parts = (
            <For each={control.controls}>
               {(child) => (
                  <Dynamic
                     component={list ? 'li' : 'div'}
                     class={`${checkControlsStyles['checks__control-part']} ${checkControlsStyles[`checks__control-part--${child.type}`] ?? ''}`}
                  >
                     <CheckControl definition={definition} control={child} />
                  </Dynamic>
               )}
            </For>
         );
         return list ? <ul class={checkControlsStyles['checks__control-list']}>{parts}</ul> : parts;
      }
   }
}
