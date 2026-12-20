import type { JSX } from '@solidjs/web';
import type { ParentProps } from 'solid-js';
import panelStyles from '../../components/Panel.module.scss';
import settingsPanelStyles from './SettingsPanel.module.scss';

interface ISettingsCheckProps {
   readonly id: string;
   readonly label: string;
   readonly type: 'checkbox' | 'radio';
   readonly checked?: boolean;
   readonly disabled?: boolean;
   readonly name?: string;
   readonly descriptionId?: string;
   readonly onChange?: JSX.EventHandlerUnion<HTMLInputElement, Event>;
}

export function SettingsCheck(props: ISettingsCheckProps) {
   return (
      <label class={settingsPanelStyles['settings__check']} for={props.id}>
         <span>{props.label}</span>
         <input
            id={props.id}
            type={props.type}
            name={props.name}
            checked={props.checked}
            disabled={props.disabled}
            aria-describedby={props.descriptionId}
            onChange={props.onChange}
         />
         {props.type === 'checkbox' && <i aria-hidden="true" />}
      </label>
   );
}

export function SettingsSection(
   props: ParentProps<{ id: string; heading: string; role?: 'radiogroup'; class?: string }>,
) {
   return (
      <section
         class={`${panelStyles.panel} ${panelStyles['panel-card']} ${settingsPanelStyles['settings__section']}${props.class ? ` ${props.class}` : ''}`}
         role={props.role}
         aria-labelledby={props.id}
      >
         <h3 class={panelStyles['panel-heading']} id={props.id}>
            {props.heading}
         </h3>
         {props.children}
      </section>
   );
}
