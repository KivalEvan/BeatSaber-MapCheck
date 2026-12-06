import { round } from 'bsmap';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { toBeatTime, toRealTime } from '../../../beatmap/timeProcessor.ts';
import { getErrorMessage } from '../../../utils.ts';
import type {
   ICheckDefinition,
   INumberControlSpec,
   ControlSpec,
   IJsonObject,
   JsonValue,
} from '../../../types/checks/contracts.ts';
import { useApp } from '../../context.tsx';
import { selectedBeatmapInSession } from '../../selection.ts';
import checkControlsStyles from './CheckControls.module.scss';
import inputStyles from '../../components/Input.module.scss';

export function controlPartClass(type: ControlSpec['type']): string {
   return `${checkControlsStyles['checks__control-part']} ${checkControlsStyles[`checks__control-part--${type}`] ?? ''}`;
}

export function checkControlId(checkId: string, type: ControlSpec['type'], key: string): string {
   return `checks__control-${checkId}-${type}-${key}`;
}

export function CheckControl({
   definition,
   control,
}: {
   definition: ICheckDefinition<IJsonObject>;
   control: ControlSpec;
}) {
   const app = useApp();
   const key = 'key' in control ? control.key : '';
   const id = (suffix: string) => checkControlId(definition.id, control.type, suffix);
   const setValue = (next: JsonValue) => app.updateCheckParameter(definition.id, key, next);
   const [fieldError, setFieldError] = createSignal<{ id: string; message: string }>();
   const commitNumber = (input: HTMLInputElement, next: number) => {
      try {
         setValue(next);
         setFieldError(undefined);
      } catch (error) {
         setFieldError({
            id: input.id,
            message: getErrorMessage(error),
         });
      }
   };
   const invalid = (inputId: string) => fieldError()?.id === inputId;
   const clearFieldError = (event: InputEvent & { currentTarget: HTMLInputElement }) => {
      if (invalid(event.currentTarget.id)) setFieldError(undefined);
   };
   const numberError = (inputId: string) => (
      <Show when={invalid(inputId) && fieldError()}>
         {(error) => (
            <span
               id={`${inputId}-error`}
               class={checkControlsStyles['checks__field-error']}
               role="alert"
            >
               {error().message}
            </span>
         )}
      </Show>
   );
   const value = createMemo(() => app.checkParameters()[definition.id]?.[key] ?? null);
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
               aria-invalid={invalid(inputId) || undefined}
               aria-describedby={invalid(inputId) ? inputId + '-error' : undefined}
               min={field.limits.min}
               max={field.limits.max}
               step={field.limits.step}
               value={field.value()}
               disabled={field.disabled?.()}
               onInput={clearFieldError}
               onChange={(event) => field.change(event.currentTarget)}
            />
            {numberError(inputId)}
         </>
      );
   };

   switch (control.type) {
      case 'toggle': {
         const enable = control.key === 'enabled';
         const toggle = (
            <label
               class={checkControlsStyles.checks__toggle}
               for={id(control.key)}
               title={control.description}
            >
               <Show when={!enable}>
                  <span class={labelClass(control.label)}>{control.label}</span>
               </Show>
               <input
                  id={id(control.key)}
                  type="checkbox"
                  aria-label={enable ? undefined : accessibleName(control.label, control.key)}
                  aria-labelledby={enable ? `checks__control-title-${definition.id}` : undefined}
                  checked={value() === true}
                  onChange={(event) => setValue(event.currentTarget.checked)}
               />
               <i aria-hidden="true" />
            </label>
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
                     commitNumber(input, next);
                  },
               })}
            </>
         );
      case 'text':
         return (
            <>
               <label class={labelClass(control.label)} for={id(control.key)}>
                  {control.label}
               </label>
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
                     setValue(next);
                  }}
               />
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
                     if (option) setValue(option.value);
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
                              onChange={() => setValue(option.value)}
                           />
                           <label for={optionId}>{option.label}</label>
                        </>
                     );
                  }}
               </For>
            </>
         );
      case 'tempo': {
         const beatmap = () => selectedBeatmapInSession(app.session(), app.selection);
         const reciprocal = definition.id === 'slowSlider' || definition.id === 'speedPause';
         const seconds = () => value() as number;
         const beatValue = () => {
            const current = beatmap();
            if (!current) return 0;
            const beats = toBeatTime(current.timeProcessor, seconds(), false);
            return round(reciprocal ? 1 / beats : beats, 2);
         };
         const updateSeconds = (input: HTMLInputElement, next: number) => {
            if (!Number.isFinite(next)) return;
            const secondsValue = (control.absolute === false ? next : Math.abs(next)) / 1000;
            commitNumber(input, secondsValue);
         };
         return (
            <div class={checkControlsStyles['checks__tempo-pair']}>
               {numberField({
                  suffix: control.key + '-ms',
                  label: control.label,
                  limits: control,
                  unit: 'milliseconds',
                  value: () => round(seconds() * 1000, control.decimals ?? 1),
                  change: (input) => updateSeconds(input, Number.parseFloat(input.value)),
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
                     if (!current || !Number.isFinite(beats) || beats <= 0) return;
                     const next = toRealTime(
                        current.timeProcessor,
                        reciprocal ? 1 / beats : beats,
                        false,
                     );
                     updateSeconds(input, next * 1000);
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
                  <Dynamic component={list ? 'li' : 'div'} class={controlPartClass(child.type)}>
                     <CheckControl definition={definition} control={child} />
                  </Dynamic>
               )}
            </For>
         );
         return list ? <ul class={checkControlsStyles['checks__control-list']}>{parts}</ul> : parts;
      }
   }
}
