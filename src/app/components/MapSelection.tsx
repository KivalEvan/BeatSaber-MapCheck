import { createMemo, For, Show } from 'solid-js';
import tabsStyles from './Tabs.module.scss';
import mapSelectionStyles from './MapSelection.module.scss';
import { useApp } from '../context.tsx';
import { CHARACTERISTIC_LABELS, CHARACTERISTIC_ORDER, DIFFICULTY_LABELS } from '../labels.ts';

const CHARACTERISTIC_ICONS: Readonly<Record<string, string>> = {
   Standard: 'standard.png',
   NoArrows: 'no-arrows.png',
   OneSaber: 'one-saber.png',
   Legacy: 'legacy.png',
   '360Degree': '360.png',
   '90Degree': '90.png',
   Lightshow: 'lightshow.png',
   Lawless: 'lawless.png',
};

function CharacteristicIcon(props: { readonly name: string }) {
   const filename = CHARACTERISTIC_ICONS[props.name];
   if (!filename) return null;
   return (
      <img
         class={mapSelectionStyles.selection__icon}
         src={`${import.meta.env.BASE_URL}img/characteristics/${filename}`}
         alt=""
      />
   );
}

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
   const hasIcon = () => props.icon !== undefined && CHARACTERISTIC_ICONS[props.icon] !== undefined;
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
            class={`${tabsStyles.tabs__label} ${mapSelectionStyles.selection__label} unselectable ${hasIcon() ? mapSelectionStyles['selection__label--with-icon'] : ''}`}
            for={props.id}
         >
            <Show when={props.icon}>
               <CharacteristicIcon name={props.icon!} />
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
   const characteristicLabel = (characteristic: string) => {
      const custom = info()?.customData._characteristics?.find(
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
         class={mapSelectionStyles['map-context']}
         classList={{
            [mapSelectionStyles['map-context--static']]: app.activeMainTab() === 'settings',
         }}
         aria-label="Selected beatmap"
      >
         <div class={mapSelectionStyles['map-context__inner']}>
            <div class={mapSelectionStyles['selector-stack']}>
               <fieldset
                  class={`${mapSelectionStyles.selection__group} ${mapSelectionStyles['selector-row']} ${mapSelectionStyles.characteristic}`}
               >
                  <legend class="visually-hidden">Characteristic</legend>
                  <div class={mapSelectionStyles.selection__body} id="select-characteristic">
                     <Show
                        when={characteristics().length}
                        fallback={
                           <div class={mapSelectionStyles.selection__content}>
                              <span>Not loaded</span>
                           </div>
                        }
                     >
                        <For each={characteristics()}>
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
                        </For>
                     </Show>
                  </div>
               </fieldset>
               <fieldset
                  class={`${mapSelectionStyles.selection__group} ${mapSelectionStyles['selector-row']} ${mapSelectionStyles.difficulty}`}
               >
                  <legend class="visually-hidden">Difficulty</legend>
                  <div class={mapSelectionStyles.selection__body} id="select-difficulty">
                     <Show
                        when={selectedDifficulties().length}
                        fallback={
                           <div class={mapSelectionStyles.selection__content}>
                              <span>Not loaded</span>
                           </div>
                        }
                     >
                        <For each={selectedDifficulties()}>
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
                        </For>
                     </Show>
                  </div>
               </fieldset>
            </div>
         </div>
      </section>
   );
}
