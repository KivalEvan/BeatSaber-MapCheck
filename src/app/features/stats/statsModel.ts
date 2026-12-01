import { createContext, createMemo, useContext, type Accessor } from 'solid-js';
import type { ILoadedMap } from '../../../core/load/contracts.ts';
import type { IBeatmapDto } from '../../../worker/protocol.ts';
import type { useApp } from '../../context.tsx';

interface ISelected {
   readonly map: ILoadedMap;
   readonly beatmap: IBeatmapDto | null;
}

export interface IStatsModel {
   readonly current: ISelected | null;
   readonly values: Readonly<Record<string, string>>;
}

export const StatsModelContext = createContext<Accessor<IStatsModel>>();

export function useStatsModel(): Accessor<IStatsModel> {
   const model = useContext(StatsModelContext);
   if (!model) throw new Error('Stats components must be rendered below StatsPanel.');
   return model;
}

function selected(app: ReturnType<typeof useApp>): ISelected | null {
   const session = app.session();
   return session.kind === 'ready'
      ? {
           map: session.map,
           beatmap:
              session.map.metadata.beatmaps.find(
                 (item) =>
                    item.info.characteristic === app.selection.characteristic &&
                    item.info.difficulty === app.selection.difficulty,
              ) ?? null,
        }
      : null;
}

export function createStatsModel(app: ReturnType<typeof useApp>): Accessor<IStatsModel> {
   return createMemo<IStatsModel>(() => {
      const current = selected(app);
      if (!current?.beatmap) return { current, values: {} };
      const duration = current.map.metadata.duration;
      const nps = duration === null ? null : current.beatmap.counts.notes / duration;
      return {
         current,
         values: {
            ...current.beatmap.statsValues,
            'stats__table-nps-overall': nps === null ? 'N/A' : String(Math.round(nps * 100) / 100),
         },
      };
   });
}
