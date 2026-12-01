import { createEffect, createSignal, For, Show } from 'solid-js';
import type { IInformationRow } from '../../../types/information.ts';
import buttonsStyles from '../../components/Buttons.module.scss';
import informationPanelStyles from './InformationPanel.module.scss';

interface IRowDisplayProps {
   readonly row: IInformationRow;
   readonly count: number;
}

interface IInformationTableProps {
   readonly rows: readonly IInformationRow[];
   readonly count: number;
}

function RowDisplay(props: IRowDisplayProps) {
   const [page, setPage] = createSignal(0);
   createEffect(() => {
      props.row.values;
      props.count;
      props.row.paginate;
      setPage(0);
   });
   const count = () =>
      props.row.paginate === true ? props.count : Math.max(1, props.row.values.length);
   const pages = () => Math.max(1, Math.ceil(props.row.values.length / count()));
   const visible = () => props.row.values.slice(page() * count(), (page() + 1) * count());
   const changePage = (nextPage: number, button: HTMLButtonElement) => {
      const hadFocus = document.activeElement === button;
      setPage(nextPage);
      queueMicrotask(() => {
         if (hadFocus && button.disabled)
            button.parentElement
               ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
               ?.focus({ preventScroll: true });
      });
   };
   return (
      <Show when={props.row.values.length}>
         <tr class={informationPanelStyles['info__table-row']}>
            <th class={informationPanelStyles['info__table-header']} scope="row">
               <span class={informationPanelStyles['info__table-header-label']}>
                  {props.row.label}
               </span>
               <Show when={props.row.paginate === true}>
                  <span class={informationPanelStyles['info__table-paginate-total']}>
                     {props.row.values.length} element(s)
                  </span>
               </Show>
            </th>
            <td class={informationPanelStyles['info__table-element']}>
               <Show when={props.row.paginate === true}>
                  <div class={informationPanelStyles['info__table-paginate-controls']}>
                     <button
                        type="button"
                        class={`${informationPanelStyles['info__table-paginate-button']} ${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`}
                        aria-label={`Previous page of ${props.row.label}`}
                        disabled={page() === 0}
                        onClick={(event) => changePage(page() - 1, event.currentTarget)}
                     >
                        Previous
                     </button>
                     <span
                        class={informationPanelStyles['info__table-paginate-page']}
                        aria-live="polite"
                        aria-atomic="true"
                     >
                        {page() + 1} / {pages()}
                     </span>
                     <button
                        type="button"
                        class={`${informationPanelStyles['info__table-paginate-button']} ${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`}
                        aria-label={`Next page of ${props.row.label}`}
                        disabled={page() >= pages() - 1}
                        onClick={(event) => changePage(page() + 1, event.currentTarget)}
                     >
                        Next
                     </button>
                  </div>
               </Show>
               <div class={informationPanelStyles['info__table-content']}>
                  <For each={visible()}>
                     {(item, index) =>
                        props.row.colors ? (
                           <div class={informationPanelStyles['info__color']}>
                              <div
                                 class={informationPanelStyles['info__color-dot']}
                                 style={{
                                    'background-color':
                                       props.row.colors![page() * count() + index()] ?? '#333333ff',
                                 }}
                              />
                              <div class={informationPanelStyles['info__color-text']}>{item}</div>
                           </div>
                        ) : (
                           <div>{item}</div>
                        )
                     }
                  </For>
               </div>
            </td>
         </tr>
      </Show>
   );
}

export function InformationTable(props: IInformationTableProps) {
   return (
      <div class={informationPanelStyles['info__table-wrap']}>
         <table class={informationPanelStyles['info__table']}>
            <caption class="visually-hidden">Selected difficulty information</caption>
            <tbody>
               <For each={props.rows}>{(row) => <RowDisplay row={row} count={props.count} />}</For>
            </tbody>
         </table>
      </div>
   );
}
