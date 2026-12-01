import { loadDifficulty, type v2, type v3 } from 'bsmap';
import { createBeatmapContainer } from '../src/beatmap/loading';

type ContainerParams = Parameters<typeof createBeatmapContainer>[0];

export function prepareSerializedBeatmap(
   info: ContainerParams['info'],
   infoBeatmap: ContainerParams['infoBeatmap'],
   jsonDifficulty: v2.IDifficulty | v3.IDifficulty,
   version: 2 | 3,
) {
   return createBeatmapContainer({
      info,
      infoBeatmap,
      beatmap: loadDifficulty(jsonDifficulty, version, { schemaCheck: { enabled: false } }),
      jsonDifficulty,
      version,
   });
}
