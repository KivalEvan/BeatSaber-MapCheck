import { createInfo, createInfoBeatmap, NoteDirection, type DifficultyName, type v3 } from 'bsmap';
import { expect, it } from 'vitest';
import { prepareSerializedBeatmap } from '../prepareSerializedBeatmap';
import { progressionDefinition } from '../../src/checks/general/progression.definition';
import { progressionExecutor } from '../../src/checks/general/progression';
import { buildStatsValues } from '../../src/worker/stats';

function prepare(
   bpm: number,
   contents: Omit<v3.IDifficulty, 'version'>,
   duration: number | null,
   difficulty: DifficultyName = 'Expert',
) {
   const info = createInfo({ audio: { bpm } });
   const infoBeatmap = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty,
      njs: 10,
   });
   const jsonDifficulty = { ...contents, version: '3.0.0' as const };
   const chart = prepareSerializedBeatmap(info, infoBeatmap, jsonDifficulty, 3);
   const prepared = { info, beatmaps: [chart], nested: false, contributors: [], audioInfo: null };
   return { chart, stats: buildStatsValues(prepared, chart, duration ?? 0) };
}

it.each([60, 120, 240])('takes the numeric median of ten-second sections at %s BPM', (bpm) => {
   for (const [rates, median] of [
      [[2, 10, 3], 3],
      [[10, 12, 2], 10],
      [[3, 2, 10], 3],
   ] as const) {
      for (const color of [0, 1] as const) {
         const colorNotes: v3.IColorNote[] = [];
         for (const [section, rate] of rates.entries()) {
            for (let swing = 0; swing < rate * 10; swing++) {
               colorNotes.push({
                  b: ((section * 10 + (swing + 0.5) / rate) * bpm) / 60,
                  x: color,
                  y: 1,
                  c: color,
                  d: swing % 2 === 0 ? NoteDirection.UP : NoteDirection.DOWN,
               });
            }
         }
         const { stats } = prepare(bpm, { colorNotes }, 30);
         const hand = color === 0 ? 'red' : 'blue';
         const absent = color === 0 ? 'blue' : 'red';
         const total = rates.reduce<number>((sum, rate) => sum + rate, 0) * 10;
         expect(stats['stats__table-sps-median-total']).toBe(String(median));
         expect(stats[`stats__table-sps-median-${hand}`]).toBe(String(median));
         expect(stats[`stats__table-sps-median-${absent}`]).toBe('0');
         expect(stats['stats__table-sps-peak-total']).toBe(String(Math.max(...rates)));
         expect(stats['stats__table-sps-total-total']).toBe(String(total));
      }
   }
});

it.each([60, 120, 240])(
   'reports finite zero swing summaries on no-swing charts at %s BPM',
   (bpm) => {
      for (const [bombNotes, duration] of [
         [[], null],
         [[], 5],
         [[{ b: 0, x: 0, y: 0 }], 5],
         [
            [
               { b: 0, x: 0, y: 0 },
               { b: 2, x: 1, y: 1 },
            ],
            5,
         ],
      ] as const) {
         const { chart, stats } = prepare(bpm, { bombNotes: [...bombNotes] }, duration);
         for (const hand of ['total', 'red', 'blue'] as const) {
            expect(chart.swingAnalysis[hand]).toEqual({
               total: 0,
               perSecond: 0,
               peak: 0,
               median: 0,
            });
            for (const summary of ['median', 'peak', 'total']) {
               expect(stats[`stats__table-sps-${summary}-${hand}`]).toBe('0');
            }
         }
      }
   },
);

it.each([60, 120, 240])(
   'orders difficulty progression by numeric swing rate at %s BPM',
   async (bpm) => {
      const info = createInfo({ audio: { bpm } });
      const charts = (
         [
            ['Hard', 2],
            ['ExpertPlus', 10],
            ['Expert', 3],
         ] as const
      ).map(([difficulty, rate]) => {
         const colorNotes: v3.IColorNote[] = Array.from({ length: 60 }, (_, index) => ({
            b: (((index * 60) / (59 * rate)) * bpm) / 60,
            x: 0,
            y: 0,
            c: 0,
            d: index % 2 === 0 ? NoteDirection.UP : NoteDirection.DOWN,
         }));
         const { chart } = prepare(bpm, { colorNotes }, 90, difficulty);
         expect(chart.swingAnalysis.total.perSecond).toBeCloseTo(rate, 12);
         return chart;
      });
      const params = { ...progressionDefinition.defaults, songDuration: 90 };
      for (const [a, b, c] of [
         [0, 1, 2],
         [0, 2, 1],
         [1, 0, 2],
         [1, 2, 0],
         [2, 0, 1],
         [2, 1, 0],
      ]) {
         const results = await progressionExecutor.run(
            {
               target: 'general',
               beatmap: null,
               allDifficulties: [charts[a], charts[b], charts[c]],
               info,
               audioDuration: 90,
               mapDuration: 90,
               load: {
                  nestedZip: false,
                  audio: { requested: true, loaded: true, source: null },
                  cover: { requested: false, loaded: false, source: null },
               },
               facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
               run: { loadId: 'test', runId: 'test', scope: 'general' },
            },
            params,
            new AbortController().signal,
         );
         const drops = results.filter(({ code }) => code === 'maximum-drop');
         expect(drops).toHaveLength(1);
         const detail = drops[0].message[1];
         expect(detail.type === 'text' ? detail.text : '').toMatch(/\b3\b.*\b10\b/);
      }
   },
);

it.each([60, 120, 240])('keeps an instantaneous swing summary finite at %s BPM', (bpm) => {
   for (const color of [0, 1] as const) {
      for (const beat of [0, 8]) {
         const { chart, stats } = prepare(
            bpm,
            { colorNotes: [{ b: beat, x: 0, y: 1, c: color, d: NoteDirection.UP }] },
            30,
         );
         expect(chart.swingAnalysis.total.total).toBe(1);
         for (const hand of ['total', 'red', 'blue'] as const) {
            expect(chart.swingAnalysis[hand].perSecond, `${hand} at beat ${beat}`).toBe(0);
            expect(stats[`stats__table-sps-avg-${hand}`]).toBe('0');
         }
      }
   }
});

it.each([60, 120, 240])('keeps swing counts independent by hand at %s BPM', (bpm) => {
   for (const start of [1, 3, 12]) {
      for (const hand of [0, 1] as const) {
         const other = hand === 0 ? 1 : 0;
         const note = (seconds: number, color: 0 | 1) =>
            ({
               b: (seconds * bpm) / 60,
               x: color + 1,
               y: 1,
               c: color,
               d: NoteDirection.UP,
            }) satisfies v3.IColorNote;
         for (const [gap, expected] of [
            [0.025, 1],
            [0.3, 2],
         ] as const) {
            for (const otherTime of [null, start - 0.4, start + gap - 0.0125]) {
               const colorNotes = [note(start, hand), note(start + gap, hand)];
               if (otherTime !== null) colorNotes.push(note(otherTime, other));
               colorNotes.sort((a, b) => a.b - b.b);
               const { stats } = prepare(bpm, { colorNotes }, 16);
               const own = hand === 0 ? 'red' : 'blue';
               const opposite = hand === 0 ? 'blue' : 'red';
               const expectedOpposite = Number(otherTime !== null);
               expect(stats['stats__table-sps-total-' + own]).toBe(String(expected));
               expect(stats['stats__table-sps-total-' + opposite]).toBe(String(expectedOpposite));
               expect(stats['stats__table-sps-total-total']).toBe(
                  String(expected + expectedOpposite),
               );
            }
         }
      }
   }
});
