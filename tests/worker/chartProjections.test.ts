import {
   createBeatmap,
   createBPMEvent,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   createNJSEvent,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { ARCHIVE_LIMITS } from '../../src/beatmap/loading/resourceLimits';
import { PrecalculateKey, precalculated } from '../../src/beatmap/precalculate';
import { compareGameplaySnapshots, createGameplaySnapshot } from '../../src/worker/gameplayDiff';
import { createInformationRows } from '../../src/worker/information';
import { buildStatsValues } from '../../src/worker/stats';
import type { IGameplaySnapshot } from '../../src/types/gameplayDiff.ts';

const selection = { characteristic: 'Standard', difficulty: 'Expert' } as const;
const info = createInfo({ audio: { bpm: 120 } });
const infoBeatmap = createInfoBeatmap({ ...selection, njs: 10 });

it('uses active tempo and effective NJS in Stats and keeps valid Information rows', () => {
   const beatmap = createBeatmap({ version: 4 });
   beatmap.difficulty.colorNotes = [12, 4, 9].map((time) => createColorNote({ time, color: 0 }));
   beatmap.difficulty.njsEvents = [
      createNJSEvent({ time: 0, value: 100 }),
      createNJSEvent({ time: 0, value: 3 }),
      createNJSEvent({ time: 5, previous: 1, value: -100 }),
   ];
   Object.assign(beatmap.difficulty.customData, {
      bookmarks: [null, { b: 8, n: 'Tempo shift' }, { b: '9', n: 'Invalid beat' }],
      pointDefinitions: { bad: null, valid: [[0, 1]] },
   });
   const audioInfo = { bpm: [{ time: 8, bpm: 240 }], duration: null };
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 4, audioInfo });
   expect(buildStatsValues(selected, null)).toMatchObject({
      'stats__table-nps-overall': 'N/A',
      'stats__table-nps-mapped': '0.6',
      'stats__table-nps-peak-4': '2',
      'stats__table-settings-njs-min': '13',
      'stats__table-settings-njs-max': '13',
      'stats__table-ni-ratio': 'N/A',
   });
   const rows = createInformationRows(
      { info, beatmaps: [selected], audioInfo, duration: null, nested: false, contributors: [] },
      { ...selection, loadId: 'test', rounding: 2, duration: null },
   );
   expect(rows.find((row) => row.id === 'info__bpm-changes')?.values).toEqual(['8 | 0:04 -- 240']);
   expect(rows.find((row) => row.id === 'info__bookmarks')?.values).toEqual([
      '8 | 0:04 -- Tempo shift',
   ]);
   expect(rows.find((row) => row.id === 'info__point-definitions')?.values).toEqual([
      'valid -- 1 point(s)',
   ]);
});

function tempoRows(selected: ReturnType<typeof createBeatmapContainer>, duration: number | null) {
   return createInformationRows(
      { info, beatmaps: [selected], audioInfo: null, duration, nested: false, contributors: [] },
      { ...selection, loadId: 'tempo', rounding: 2, duration },
   );
}

it('reports native V3 events and keeps custom-data BPM changes editor-only', () => {
   const beatmap = createBeatmap({ version: 3 });
   beatmap.difficulty.bpmEvents = [createBPMEvent({ time: 20, bpm: 180 })];
   beatmap.difficulty.colorNotes = [
      createColorNote({ time: 8, color: 0 }),
      createColorNote({ time: 26, color: 0 }),
   ];
   Object.assign(beatmap.difficulty.customData, {
      BPMChanges: [{ b: 4, m: 240 }, { b: 10, m: -20 }, null],
   });
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 3 });
   expect(selected.timeProcessor.timescale).toEqual([{ time: 20, bpm: 180, scale: 2 / 3 }]);
   expect(selected.timeProcessor.change).toMatchObject([{ time: 4, BPM: 240 }]);
   const [first, last] = selected.data.difficulty.colorNotes;
   expect(first.time).toBe(8);
   expect(precalculated(first)[PrecalculateKey.SECOND_TIME]).toBe(4);
   expect(precalculated(first)[PrecalculateKey.BEAT_TIME]).toBe(12);
   expect(last.time).toBe(26);
   expect(precalculated(last)[PrecalculateKey.SECOND_TIME]).toBeCloseTo(12);
   const rows = tempoRows(selected, 60);
   expect(rows.find((row) => row.id === 'info__bpm-changes')?.values).toEqual(['20 | 0:10 -- 180']);
   expect(rows.find((row) => row.id === 'info__editor-bpm-changes')?.values).toEqual([
      '4 | 0:02 -- 240',
   ]);
   expect(rows.find((row) => row.id === 'info__bpm-event-count')?.values).toEqual(['1']);
   expect(rows.find((row) => row.id === 'info__average-bpm')?.values).toEqual(['170']);
   expect(tempoRows(selected, null).find((row) => row.id === 'info__average-bpm')?.values).toEqual([
      'N/A',
   ]);
});

it('keeps legacy V2 editor stretching out of gameplay tempo statistics', () => {
   const beatmap = createBeatmap({ version: 2 });
   beatmap.difficulty.colorNotes = [createColorNote({ time: 8, color: 0 })];
   Object.assign(beatmap.difficulty.customData, {
      _BPMChanges: [{ _time: 4, _BPM: 240, _beatsPerBar: 4, _metronomeOffset: 0 }],
   });
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 2 });
   expect(selected.timeProcessor.timescale).toEqual([]);
   const [note] = selected.data.difficulty.colorNotes;
   expect(note.time).toBe(8);
   expect(precalculated(note)[PrecalculateKey.SECOND_TIME]).toBe(4);
   expect(precalculated(note)[PrecalculateKey.BEAT_TIME]).toBe(12);
   const rows = tempoRows(selected, 60);
   expect(rows.find((row) => row.id === 'info__bpm-changes')?.values).toEqual([]);
   expect(rows.find((row) => row.id === 'info__editor-bpm-changes')?.values).toEqual([
      '4 | 0:02 -- 240',
   ]);
   expect(rows.find((row) => row.id === 'info__bpm-event-count')?.values).toEqual(['0']);
   expect(rows.find((row) => row.id === 'info__average-bpm')?.values).toEqual(['120']);
});

it('counts V4 audio regions including the initial region and weights by elapsed time', () => {
   const beatmap = createBeatmap({ version: 4 });
   const audioInfo = {
      bpm: [
         { time: 0, bpm: 60 },
         { time: 30, bpm: 180 },
      ],
      duration: 60,
   };
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 4, audioInfo });
   const rows = tempoRows(selected, 60);
   expect(rows.find((row) => row.id === 'info__bpm-event-count')).toMatchObject({
      label: 'Audio BPM Region Count',
      values: ['2'],
   });
   expect(rows.find((row) => row.id === 'info__bpm-changes')?.values).toEqual([
      '0 | 0:00 -- 60',
      '30 | 0:30 -- 180',
   ]);
   expect(rows.find((row) => row.id === 'info__average-bpm')?.values).toEqual(['120']);
});

it('counts same-beat native events but averages only effective elapsed tempo', () => {
   const beatmap = createBeatmap({ version: 3 });
   beatmap.difficulty.bpmEvents = [180, 120].map((bpm) => createBPMEvent({ time: 20, bpm }));
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 3 });
   const rows = tempoRows(selected, 60);
   expect(rows.find((row) => row.id === 'info__bpm-event-count')?.values).toEqual(['2']);
   expect(rows.find((row) => row.id === 'info__average-bpm')?.values).toEqual(['120']);
});

it('compares same-beat NJS in source order and simultaneous notes as a multiset', () => {
   const beatmap = createBeatmap({ version: 4 });
   beatmap.difficulty.colorNotes = [
      createColorNote({ time: 4, posX: 0 }),
      createColorNote({ time: 4, posX: 3 }),
   ];
   beatmap.difficulty.njsEvents = [
      createNJSEvent({ time: 4, value: 2 }),
      createNJSEvent({ time: 4, value: 4 }),
   ];
   const snapshot = () =>
      createGameplaySnapshot(
         'test',
         selection,
         createBeatmapContainer({ info, infoBeatmap, beatmap, version: 4 }),
      );
   const before = snapshot();
   beatmap.difficulty.colorNotes.reverse();
   beatmap.difficulty.njsEvents.reverse();
   const result = compareGameplaySnapshots(before, snapshot());
   expect(result.counts).toEqual({ added: 0, removed: 0, modified: 2, unchanged: 2 });
   expect(result.changes).toEqual([
      expect.objectContaining({ kind: 'njs', changedFields: ['value'] }),
      expect.objectContaining({ kind: 'njs', changedFields: ['value'] }),
   ]);
});

it('bounds recursive custom data processing at the gameplay snapshot boundary', () => {
   const beatmap = createBeatmap({ version: 4 });
   const note = createColorNote({ time: 4 });
   let nested: unknown = null;
   for (let depth = 0; depth < ARCHIVE_LIMITS.jsonNesting; depth++) nested = [nested];
   Object.assign(note.customData, { nested });
   beatmap.difficulty.colorNotes = [note];
   const selected = createBeatmapContainer({ info, infoBeatmap, beatmap, version: 4 });
   expect(() => createGameplaySnapshot('test', selection, selected)).toThrow(
      'Cannot compare gameplay with deeply nested object custom data.',
   );
});

it('consumes duplicate matches from the end of the source collection', () => {
   const before: IGameplaySnapshot = {
      loadId: 'before',
      selection: { characteristic: 'Standard', difficulty: 'Expert' },
      objects: [
         { kind: 'note', index: 0, beat: 4, fields: { posX: 1 } },
         { kind: 'note', index: 1, beat: 4, fields: { posX: 1 } },
      ],
   };
   const after: IGameplaySnapshot = {
      ...before,
      loadId: 'after',
      objects: [
         { kind: 'note', index: 0, beat: 4, fields: { posX: 1 } },
         { kind: 'note', index: 1, beat: 4, fields: { posX: 2 } },
      ],
   };

   const result = compareGameplaySnapshots(before, after);
   expect(result.counts).toEqual({ unchanged: 1, added: 0, removed: 0, modified: 1 });
   expect(result.changes).toEqual([
      {
         kind: 'note',
         status: 'modified',
         beat: 4,
         before: { index: 0, beat: 4, fields: { posX: 1 } },
         after: { index: 1, beat: 4, fields: { posX: 2 } },
         changedFields: ['posX'],
      },
   ]);
});
