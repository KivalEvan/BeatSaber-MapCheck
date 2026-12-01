import type { IBeatmapDto } from '../../../worker/protocol.ts';
import type { useApp } from '../../context.tsx';

export function selectedBeatmap(app: ReturnType<typeof useApp>): IBeatmapDto | undefined {
   const current = app.session();
   return current.kind === 'ready'
      ? current.map.metadata.beatmaps.find(
           (beatmap) =>
              beatmap.info.characteristic === app.selection.characteristic &&
              beatmap.info.difficulty === app.selection.difficulty,
        )
      : undefined;
}
