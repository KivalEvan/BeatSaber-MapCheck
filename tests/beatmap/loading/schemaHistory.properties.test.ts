import { createBeatmap, createInfo, createInfoBeatmap } from 'bsmap';
import { serializeInfo as serializeV2Info } from 'bsmap/schema/v2';
import {
   serializeDifficulty,
   serializeInfo as serializeV4Info,
   serializeLightshow,
} from 'bsmap/schema/v4';
import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { extractBeatmaps, extractInfo } from '../../../src/beatmap/loading';
import { loadArchive } from '../../../src/beatmap/loading/archive';

const info = createInfo({
   song: { title: 'Synthetic map' },
   audio: { bpm: 120 },
   difficulties: [
      createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Expert',
         filename: 'Difficulty.dat',
         lightshowFilename: 'Lightshow.dat',
      }),
   ],
});

const difficulty = createBeatmap({
   version: 4,
   difficulty: { colorNotes: [{ time: 2, posX: 1, posY: 1, color: 0, direction: 1 }] },
   lightshow: { basicEvents: [{ time: 3, type: 0, value: 1, floatValue: 1 }] },
});
const strict = { sorting: false, dataCheck: true, dataError: true };
const audioInfo = { duration: 8, bpm: [{ time: 0, bpm: 120 }] };

function archive(entries: Record<string, unknown>) {
   const files = Object.fromEntries(
      Object.entries(entries).map(([path, source]) => [path, strToU8(JSON.stringify(source))]),
   );
   return loadArchive(zipSync(files).slice().buffer as ArrayBuffer);
}

it.each(['Info.dat', 'Difficulty.dat', 'Lightshow.dat'] as const)(
   'applies both schema settings to %s',
   async (file) => {
      for (const dataCheck of [false, true]) {
         for (const dataError of [false, true]) {
            const options = { sorting: false, dataCheck, dataError };
            const rejectSchemaIssue = dataCheck && dataError;
            const mapInfo = serializeV4Info(info);
            const gameplay = serializeDifficulty(difficulty);
            const lights = serializeLightshow(difficulty);
            // Each archive has one schema defect while all resource links remain usable.
            const source = archive({
               'Info.dat':
                  file === 'Info.dat'
                     ? { ...mapInfo, song: { ...mapInfo.song, title: 42 } }
                     : mapInfo,
               'Difficulty.dat':
                  file === 'Difficulty.dat'
                     ? {
                          ...gameplay,
                          colorNotesData: [{ ...gameplay.colorNotesData?.[0], x: 0.5 }],
                       }
                     : gameplay,
               'Lightshow.dat':
                  file === 'Lightshow.dat'
                     ? { ...lights, basicEventsData: [{ ...lights.basicEventsData?.[0], i: 1.5 }] }
                     : lights,
            });
            const details = `Data check ${dataCheck}, Data error ${dataError}`;
            const infoResult = extractInfo(source, '', options);
            if (rejectSchemaIssue && file === 'Info.dat') {
               await expect(infoResult, details).rejects.toThrow(/title/);
               continue;
            }

            const parsed = await infoResult;
            const [mapResult] = extractBeatmaps(parsed, source, '', options, audioInfo);
            if (rejectSchemaIssue) {
               const field = file === 'Difficulty.dat' ? /colorNotesData/ : /basicEventsData/;
               await expect(mapResult, details).rejects.toThrow(field);
               continue;
            }

            const loaded = await mapResult;
            expect(
               loaded?.data.difficulty.colorNotes.map(({ time }) => time),
               details,
            ).toEqual([2]);
            expect(
               loaded?.data.lightshow.basicEvents.map(({ time }) => time),
               details,
            ).toEqual(rejectSchemaIssue && file === 'Lightshow.dat' ? [] : [3]);
         }
      }
   },
);

it.each(['2.4.0', '2.5.0', '2.6.0'])(
   'accepts optional waypoint and event keyword data in v%s archives',
   async (_version) => {
      const keywordArrays = [[], [0], [0, 2, 4], [1, 3, 5]];
      for (const _waypoints of [
         undefined,
         [],
         [{ _time: 5, _lineIndex: 1, _lineLayer: 1, _offsetDirection: 0 }],
      ]) {
         for (const _keywords of [
            undefined,
            [],
            keywordArrays.map((_specialEvents, index) => ({
               _keyword: `keyword ${index}`,
               _specialEvents,
            })),
         ]) {
            const source = archive({
               'Info.dat': serializeV2Info(info),
               'Difficulty.dat': {
                  _version,
                  _events: [{ _time: 3, _type: 0, _value: 1 }],
                  _notes: [{ _time: 2, _lineIndex: 1, _lineLayer: 1, _type: 0, _cutDirection: 1 }],
                  _obstacles: [],
                  _waypoints,
                  _specialEventsKeywordFilters: _keywords === undefined ? undefined : { _keywords },
               },
            });
            const parsed = await extractInfo(source, '', strict);
            const [map] = await Promise.all(extractBeatmaps(parsed, source, '', strict));
            expect(map?.schemaVersion).toBe(_version);
            expect(map?.data.difficulty.colorNotes.map(({ time }) => time)).toEqual([2]);
            expect(map?.data.lightshow.basicEvents.map(({ time }) => time)).toEqual([3]);
            expect(map?.data.lightshow.waypoints.map(({ time }) => time)).toEqual(
               _waypoints?.map(({ _time }) => _time) ?? [],
            );
            expect(
               map?.data.lightshow.basicEventTypesWithKeywords.list.map(({ keyword, events }) => ({
                  keyword,
                  events,
               })),
            ).toEqual(
               _keywords?.map(({ _keyword, _specialEvents }) => ({
                  keyword: _keyword,
                  events: _specialEvents,
               })) ?? [],
            );
         }
      }
   },
);

it.each(['3.0.0', '3.1.0', '3.2.0', '3.3.0'])(
   'defaults omitted v%s editor fields to zero without changing explicit values',
   async (version) => {
      const values = [undefined, 0, 1, 2] as const;
      const source = archive({
         'Info.dat': serializeV2Info(info),
         'Difficulty.dat': {
            version,
            colorNotes: values.map((a, index) => ({ b: 2 + index, x: 1, y: 1, c: 0, d: 1, a })),
            obstacles: values.map((value, index) => ({
               b: 10 + index,
               x: 1,
               y: 0,
               d: value,
               w: value,
               h: value,
            })),
            sliders: values.map((mu, index) => ({
               b: 20 + 2 * index,
               x: 1,
               y: 1,
               c: 0,
               d: 1,
               mu,
               tb: 21 + 2 * index,
               tx: 2,
               ty: 1,
               tc: 1,
               tmu: mu,
               m: 0,
            })),
         },
      });
      const parsed = await extractInfo(source, '', strict);
      const [map] = await Promise.all(extractBeatmaps(parsed, source, '', strict));
      expect(map?.schemaVersion).toBe(version);
      const gameplay = map?.data.difficulty;
      const expected = values.map((value) => value ?? 0);

      expect(gameplay?.colorNotes.map(({ angleOffset }) => angleOffset)).toEqual(expected);
      expect(
         gameplay?.obstacles.map(({ duration, width, height }) => [duration, width, height]),
      ).toEqual(expected.map((value) => [value, value, value]));
      expect(
         gameplay?.arcs.map(({ lengthMultiplier, tailLengthMultiplier }) => [
            lengthMultiplier,
            tailLengthMultiplier,
         ]),
      ).toEqual(expected.map((value) => [value, value]));
   },
);
