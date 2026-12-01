import type { wrapper } from 'bsmap';
import type { IBeatmapContainer } from '../../beatmap/container';

export interface ICheckArgs {
   readonly audioDuration: number | null;
   readonly mapDuration: number | null;
   readonly beatmap: IBeatmapContainer;
   readonly info: wrapper.IWrapInfo;
}
