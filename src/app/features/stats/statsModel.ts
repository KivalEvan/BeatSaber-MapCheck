import { formatOverallNps, statsFields } from '../../../beatmap/statsFields.ts';
import { createContext, createMemo, useContext, type Accessor } from 'solid-js';
import type { ILoadedMap } from '../../../core/load/contracts.ts';
import type { IBeatmapDto } from '../../../worker/protocol.ts';
import type { useApp } from '../../context.tsx';
import { selectedBeatmap } from '../../selection.ts';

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

export function statsColumnLabel(key: string): string {
   return key === 'fx' ? 'FX' : key.charAt(0).toUpperCase() + key.slice(1);
}

function selected(app: ReturnType<typeof useApp>): ISelected | null {
   const session = app.session();
   return session.kind === 'ready'
      ? {
           map: session.map,
           beatmap: selectedBeatmap(session.map, app.selection) ?? null,
        }
      : null;
}

export function createStatsModel(app: ReturnType<typeof useApp>): Accessor<IStatsModel> {
   return createMemo<IStatsModel>(() => {
      const current = selected(app);
      if (!current?.beatmap) return { current, values: {} };
      // Audio decoding can replace the duration available when the worker built the table.
      const duration = current.map.metadata.duration;
      return {
         current,
         values: {
            ...current.beatmap.statsValues,
            [statsFields.overallNps]: formatOverallNps(current.beatmap.counts.notes, duration),
         },
      };
   });
}
