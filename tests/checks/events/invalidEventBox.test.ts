import { it, expect } from 'vitest';
import {
   createLightColorEventBoxGroup,
   createBeatmap,
   createLightRotationEventBoxGroup,
   createLightTranslationEventBoxGroup,
   IndexFilterType,
} from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { GroupTrackDefinitions } from 'bsmap/environment';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import type { IGroupLocationRef, ILocationRef } from '../../../src/types/checks/contracts';

it('invalidEventBox', () => {
   const [checkArgs, expectOutput] = getInput('invalidEventBox');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups.push(
         createLightColorEventBoxGroup({ time: 4, id: 999, boxes: [{}] }),
      );
   });
   const results = runCheck('invalidEventBox', input);
   getAndCompareTimeResult(0, results, expectOutput.length ? expectOutput : [4]);
});

it.each(['WeaveEnvironment', 'RockMixtapeEnvironment'] as const)(
   'reports group and filter bounds in source order for %s',
   (environment) => {
      const tracks = GroupTrackDefinitions[environment];
      const [template] = getInput('invalidEventBox');
      const chart = createBeatmap({ version: 3 });
      const invalidGroups: ILocationRef[] = [];
      const invalidFilters: IGroupLocationRef[] = [];
      const trackIds = Object.keys(tracks).map(Number);
      const unknownIds = [-1, Math.max(...trackIds) + 1];
      const sources = [
         {
            name: 'lightColorEventBoxGroup',
            append: (group: Parameters<typeof createLightColorEventBoxGroup>[0]) =>
               chart.lightshow.lightColorEventBoxGroups.push(createLightColorEventBoxGroup(group)),
         },
         {
            name: 'lightRotationEventBoxGroup',
            append: (group: Parameters<typeof createLightRotationEventBoxGroup>[0]) =>
               chart.lightshow.lightRotationEventBoxGroups.push(
                  createLightRotationEventBoxGroup(group),
               ),
         },
         {
            name: 'lightTranslationEventBoxGroup',
            append: (group: Parameters<typeof createLightTranslationEventBoxGroup>[0]) =>
               chart.lightshow.lightTranslationEventBoxGroups.push(
                  createLightTranslationEventBoxGroup(group),
               ),
         },
      ] as const;
      const offsetFilter = (offset: number) => ({
         type: IndexFilterType.STEP_AND_OFFSET,
         p0: offset,
      });

      for (const [sourceIndex, source] of sources.entries()) {
         // Descending beats and multiple marks at each beat exercise original positions.
         for (const [index, groupId] of [...unknownIds, ...trackIds].entries()) {
            const beat = (sources.length - sourceIndex) * 1024 - index;
            const group = { source: source.name, index, beat };
            const track = tracks[groupId];
            if (!track) {
               source.append({ id: groupId, time: beat, boxes: [{ filter: offsetFilter(0) }] });
               invalidGroups.push(group);
               continue;
            }

            const filters = [
               offsetFilter(-1),
               offsetFilter(0),
               offsetFilter(track.count - 1),
               offsetFilter(track.count),
               offsetFilter(track.count + 1),
               { type: IndexFilterType.DIVISION, p0: track.count + 1 },
            ];
            source.append({
               id: groupId,
               time: beat,
               boxes: filters.map((filter) => ({ filter })),
            });
            for (const boxIndex of [0, 3, 4]) {
               invalidFilters.push({
                  group,
                  groupId,
                  boxIndex,
                  item: { source: 'eventBox', index: boxIndex, beat },
               });
            }
         }
      }

      const beatmap = createBeatmapContainer({
         info: template.info,
         infoBeatmap: template.beatmap.info,
         beatmap: chart,
         version: 3,
         schemaVersion: '3.0.0',
      });
      const results = runCheck('invalidEventBox', {
         ...template,
         beatmap: { ...beatmap, environment },
      });

      expect(
         results.map(({ code, severity, locations, groupLocations }) => ({
            code,
            severity,
            locations,
            groupLocations,
         })),
      ).toEqual([
         { code: 'invalid-group-id', severity: 'error', locations: invalidGroups },
         { code: 'invalid-filter', severity: 'error', groupLocations: invalidFilters },
      ]);
   },
);

const historicalTracks = [
   {
      environment: 'TheWeekndEnvironment',
      tracks: [
         [37, 6],
         [38, 6],
         [39, 0],
         [40, 2],
      ],
   },
   {
      environment: 'RockMixtapeEnvironment',
      tracks: [
         [0, 5],
         [1, 5],
         [14, 3],
         [16, 5],
         [17, 5],
         [18, 24],
         [19, 24],
         [20, 12],
         [21, 12],
         [22, 8],
         [23, 8],
         [24, 36],
         [25, 3],
         [26, 36],
         [27, 3],
         [28, 5],
         [29, 2],
         [30, 16],
         [31, 4],
         [32, 4],
         [33, 4],
         [34, 4],
         [35, 2],
         [36, 2],
         [37, 2],
      ],
   },
] as const;

it.each(historicalTracks)(
   'uses the corrected track table for $environment',
   ({ environment, tracks }) => {
      const [template] = getInput('invalidEventBox');
      const chart = createBeatmap({ version: 3 });
      chart.lightshow.lightColorEventBoxGroups = tracks.map(([id, size], index) =>
         createLightColorEventBoxGroup({
            id,
            time: index + 4,
            boxes: [Math.max(0, size - 1), size].map((p0) => ({
               filter: { type: IndexFilterType.STEP_AND_OFFSET, p0 },
            })),
         }),
      );
      const beatmap = createBeatmapContainer({
         info: template.info,
         infoBeatmap: template.beatmap.info,
         beatmap: chart,
         version: 3,
      });
      const results = runCheck('invalidEventBox', {
         ...template,
         beatmap: { ...beatmap, environment },
      });
      expect(
         results
            .find(({ code }) => code === 'invalid-group-id')
            ?.locations?.map(({ index }) => index) ?? [],
      ).toEqual(tracks.flatMap(([, size], index) => (size === 0 ? [index] : [])));
      expect(
         results
            .find(({ code }) => code === 'invalid-filter')
            ?.groupLocations?.map(({ groupId, boxIndex }) => [groupId, boxIndex]),
      ).toEqual(tracks.flatMap(([id, size]) => (size ? [[id, 1]] : [])));
   },
);
