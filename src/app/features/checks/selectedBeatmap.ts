import type { useApp } from '../../context.tsx';
import { selectedBeatmap as findSelectedBeatmap } from '../../selection.ts';

export function selectedBeatmap(app: ReturnType<typeof useApp>) {
   const current = app.session();
   return current.kind === 'ready' ? findSelectedBeatmap(current.map, app.selection) : undefined;
}
