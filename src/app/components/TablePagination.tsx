import { Dynamic } from 'solid-js/web';
import buttonsStyles from './Buttons.module.scss';

interface ITablePaginationProps {
   readonly page: number;
   readonly pages: number;
   readonly onPage: (page: number) => void;
   readonly class: string;
   readonly label?: string;
   readonly rowLabel?: string;
   readonly buttonClass?: string;
   readonly pageClass?: string;
   readonly scrollTarget?: () => HTMLElement | undefined;
}

export function TablePagination(props: ITablePaginationProps) {
   const buttonClass = () =>
      `${props.buttonClass ?? ''} ${buttonsStyles['action-button']} ${buttonsStyles['action-button--compact']}`.trim();
   const rowPager = () => props.rowLabel !== undefined;
   const changePage = (step: number, button: HTMLButtonElement) => {
      const hadFocus = document.activeElement === button;
      props.onPage(props.page + step);
      queueMicrotask(() => {
         props.scrollTarget?.()?.scrollIntoView({ block: 'start', behavior: 'instant' });
         if (hadFocus && button.disabled)
            button.parentElement
               ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
               ?.focus({ preventScroll: true });
      });
   };
   return (
      <Dynamic
         component={props.label === undefined ? 'div' : 'nav'}
         class={props.class}
         aria-label={props.label}
      >
         <button
            type="button"
            class={buttonClass()}
            aria-label={rowPager() ? `Previous page of ${props.rowLabel}` : undefined}
            disabled={props.page === 0}
            onClick={(event) => changePage(-1, event.currentTarget)}
         >
            Previous
         </button>
         <span
            class={props.pageClass}
            role={rowPager() ? undefined : 'status'}
            aria-live={rowPager() ? 'polite' : undefined}
            aria-atomic={rowPager() ? 'true' : undefined}
         >
            {props.page + 1} / {props.pages}
         </span>
         <button
            type="button"
            class={buttonClass()}
            aria-label={rowPager() ? `Next page of ${props.rowLabel}` : undefined}
            disabled={props.page >= props.pages - 1}
            onClick={(event) => changePage(1, event.currentTarget)}
         >
            Next
         </button>
      </Dynamic>
   );
}
