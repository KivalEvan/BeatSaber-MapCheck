import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import tabsStyles from './Tabs.module.scss';
import mapSelectionStyles from './MapSelection.module.scss';
import { useApp } from '../context.tsx';
import {
   CHARACTERISTIC_ICONS,
   CHARACTERISTIC_LABELS,
   CHARACTERISTIC_ORDER,
   DIFFICULTY_LABELS,
} from '../labels.ts';

interface ISelectionOptionProps {
   readonly checked: boolean;
   readonly id: string;
   readonly label: string;
   readonly name: string;
   readonly value: string;
   readonly icon?: string;
   readonly onChange: () => void;
}

function SelectionOption(props: ISelectionOptionProps) {
   const lines = createMemo(() => props.label.split('\n'));
   const filename = () => (props.icon === undefined ? undefined : CHARACTERISTIC_ICONS[props.icon]);
   return (
      <div class={mapSelectionStyles.selection__option}>
         <input
            class={`${tabsStyles.tabs__radio} ${mapSelectionStyles.selection__radio}`}
            id={props.id}
            type="radio"
            name={props.name}
            value={props.value}
            checked={props.checked}
            onChange={props.onChange}
         />
         <label
            class={`${tabsStyles.tabs__label} ${mapSelectionStyles.selection__label} unselectable`}
            for={props.id}
         >
            <Show when={filename()}>
               {(file) => (
                  <img
                     class={mapSelectionStyles.selection__icon}
                     src={`${import.meta.env.BASE_URL}img/characteristics/${file()}`}
                     alt=""
                  />
               )}
            </Show>
            <span class={mapSelectionStyles['selection__label-text']}>
               <For each={lines()}>
                  {(line, index) => (
                     <span
                        class={`${mapSelectionStyles['selection__label-line']} ${index() === 0 ? mapSelectionStyles['selection__label-primary'] : mapSelectionStyles['selection__label-secondary']}`}
                     >
                        {line}
                     </span>
                  )}
               </For>
            </span>
         </label>
      </div>
   );
}

function SelectionGroup<T>(props: {
   readonly kind: 'characteristic' | 'difficulty';
   readonly legend: string;
   readonly options: readonly T[];
   readonly children: (option: T) => JSX.Element;
}) {
   return (
      <fieldset
         class={`${mapSelectionStyles.selection__group} ${mapSelectionStyles['selector-row']} ${mapSelectionStyles[props.kind]}`}
      >
         <legend class="visually-hidden">{props.legend}</legend>
         <div class={mapSelectionStyles.selection__body} id={`select-${props.kind}`}>
            <For
               each={props.options}
               fallback={
                  <div class={mapSelectionStyles.selection__content}>
                     <span aria-hidden="true">{props.legend}</span>
                     <span class="visually-hidden">Not loaded</span>
                  </div>
               }
            >
               {props.children}
            </For>
         </div>
      </fieldset>
   );
}

export function MapSelection() {
   const app = useApp();
   const info = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready' ? session.map.metadata.info : null;
   });
   const difficulties = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready'
         ? session.map.metadata.info.difficulties.toSorted(
              (a, b) =>
                 (CHARACTERISTIC_ORDER[a.characteristic] ?? Number.MAX_SAFE_INTEGER) -
                 (CHARACTERISTIC_ORDER[b.characteristic] ?? Number.MAX_SAFE_INTEGER),
           )
         : [];
   });
   const characteristics = createMemo(() => [
      ...new Set(difficulties().map((difficulty) => difficulty.characteristic)),
   ]);
   const customCharacteristics = createMemo(() => {
      const entries = info()?.customData._characteristics;
      return Array.isArray(entries)
         ? entries.filter(
              (entry) =>
                 typeof entry?.characteristic === 'string' && typeof entry.label === 'string',
           )
         : [];
   });
   const characteristicLabel = (characteristic: string) => {
      const custom = customCharacteristics().find(
         (entry) => entry.characteristic === characteristic,
      );
      const name = CHARACTERISTIC_LABELS[characteristic] ?? characteristic;
      return custom ? `${custom.label}\n(${name})` : name;
   };
   const selectedDifficulties = createMemo(() =>
      difficulties().filter((entry) => entry.characteristic === app.selection.characteristic),
   );
   return (
      <section
         class={[
            mapSelectionStyles['map-context'],
            {
               [mapSelectionStyles['map-context--static']]: app.activeMainTab() === 'settings',
            },
         ]}
         aria-label="Selected beatmap"
      >
         <div class={mapSelectionStyles['map-context__inner']}>
            <div class={mapSelectionStyles['selector-stack']}>
               <SelectionGroup
                  kind="characteristic"
                  legend="Characteristic"
                  options={characteristics()}
               >
                  {(characteristic) => (
                     <SelectionOption
                        id={`select-${characteristic}`}
                        name="select-characteristic"
                        value={characteristic}
                        label={characteristicLabel(characteristic)}
                        icon={characteristic}
                        checked={app.selection.characteristic === characteristic}
                        onChange={() =>
                           app.setSelection({
                              characteristic,
                              difficulty: app.selection.difficulty,
                           })
                        }
                     />
                  )}
               </SelectionGroup>
               <SelectionGroup
                  kind="difficulty"
                  legend="Difficulty"
                  options={selectedDifficulties()}
               >
                  {(difficulty) => {
                     const defaultLabel =
                        DIFFICULTY_LABELS[difficulty.difficulty] ?? difficulty.difficulty;
                     const label = difficulty.customData._difficultyLabel
                        ? `${difficulty.customData._difficultyLabel}\n(${defaultLabel})`
                        : defaultLabel;
                     return (
                        <SelectionOption
                           id={`select-${difficulty.difficulty}`}
                           name="select-difficulty"
                           value={difficulty.difficulty}
                           label={label}
                           checked={app.selection.difficulty === difficulty.difficulty}
                           onChange={() =>
                              app.setSelection({
                                 characteristic: app.selection.characteristic,
                                 difficulty: difficulty.difficulty,
                              })
                           }
                        />
                     );
                  }}
               </SelectionGroup>
            </div>
         </div>
      </section>
   );
}
