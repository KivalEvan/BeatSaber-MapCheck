import { For, Show } from 'solid-js';
import panelStatusStyles from './PanelStatus.module.scss';

export function LoadWarnings(props: { readonly warnings?: readonly string[] | undefined }) {
   return (
      <Show when={props.warnings?.length}>
         {(count) => (
            <details class={panelStatusStyles['panel-status']}>
               <summary>
                  <span role="status">
                     {count()} map {count() === 1 ? 'warning' : 'warnings'}
                  </span>
               </summary>
               <ul>
                  <For each={props.warnings}>{(warning) => <li>{warning}</li>}</For>
               </ul>
            </details>
         )}
      </Show>
   );
}
