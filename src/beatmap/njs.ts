import type { wrapper } from 'bsmap';

export function njsTarget(base: number, previous: number, event: wrapper.IWrapNJSEvent): number {
   return event.previous ? previous : base + event.value;
}
