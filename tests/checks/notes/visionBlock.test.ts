import { expect, it } from 'vitest';
import { createColorNote, createInfo, createInfoBeatmap, NoteDirection, type v3 } from 'bsmap';
import { getAndCompareTimeResult } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { prepareSerializedBeatmap } from '../../prepareSerializedBeatmap';

it('visionBlock', () => {
   const [checkArgs, expectOutput] = getInput('visionBlock');
   const input = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.difficulty.colorNotes.push(
         createColorNote({ time: 1, posX: 1, posY: 1, color: 0, direction: 0 }),
         createColorNote({ time: 1.5, posX: 0, posY: 1, color: 0, direction: 0 }),
      );
   });
   const results = runCheck('visionBlock', input);
   getAndCompareTimeResult(0, results, expectOutput.length ? expectOutput : [1.5]);
   expect(results.some((result) => result.code === 'beatleader-review')).toBe(false);
});

it('keeps BeatLeader candidates advisory and returns no result without candidates', () => {
   const [checkArgs] = getInput('visionBlock');
   const empty = mutateInputBeatmap(checkArgs, (beatmap) => {
      beatmap.difficulty.colorNotes = [];
      beatmap.difficulty.bombNotes = [];
      beatmap.difficulty.chains = [];
      beatmap.difficulty.arcs = [];
   });
   expect(runCheck('visionBlock', empty, { specific: 'beatleader' })).toEqual([]);

   const withCandidate = mutateInputBeatmap(empty, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         createColorNote({ time: 1, posX: 1, posY: 1, color: 0, direction: 0 }),
         createColorNote({ time: 1.5, posX: 0, posY: 1, color: 0, direction: 0 }),
      ];
   });
   const results = runCheck('visionBlock', withCandidate, { specific: 'beatleader' });
   const candidate = results.find((result) => result.code === 'vision-block');
   expect(candidate?.severity).toBe('warning');
   expect(candidate?.message[0].text).toBe('Potential vision block (heuristic)');
   expect(candidate?.locations?.map((location) => location.beat)).toEqual([1.5]);
});

const tempoCases = [
   [60, 240],
   [120, 480],
   [120, 120],
   [240, 60],
   [480, 120],
] as const;
const changeBeat = 6;
const minTime = 1 / 8;
const maxTime = 1 / 4;
const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });

function expectWindow(
   outerX: 0 | 3,
   baseBpm: number,
   changedBpm: number,
   delay: number,
   warns: boolean,
   earlierDelay?: number,
): void {
   const info = createInfo({ audio: { bpm: baseBpm } });
   const centerTime = -1 / 64;
   const color = outerX === 0 ? 0 : 1;
   const note = (seconds: number, x: number, y: number): v3.IColorNote => ({
      b: changeBeat + (seconds * (seconds < 0 ? baseBpm : changedBpm)) / 60,
      x,
      y,
      c: color,
      d: NoteDirection.DOWN,
   });
   const center = note(centerTime, outerX === 0 ? 1 : 2, 1);
   const target = note(centerTime + delay, outerX, 0);
   const colorNotes = [center];
   if (earlierDelay !== undefined) colorNotes.push(note(centerTime + earlierDelay, outerX, 0));
   colorNotes.push(target);
   const beatmap = prepareSerializedBeatmap(
      info,
      infoBeatmap,
      { version: '3.0.0', bpmEvents: [{ b: changeBeat, m: changedBpm }], colorNotes },
      3,
   );
   const results = runCheck(
      'visionBlock',
      { info, beatmap, audioDuration: null, mapDuration: null },
      { specific: 'time', enabled: true, minTime, maxTime },
   );
   expect(
      results.map(({ code, severity, locations }) => ({ code, severity, locations })),
      `${baseBpm} → ${changedBpm} BPM, target ${delay}s, earlier note ${earlierDelay}s`,
   ).toEqual(
      warns
         ? [
              {
                 code: 'vision-block',
                 severity: 'warning',
                 locations: [{ source: 'colorNote', index: colorNotes.length - 1, beat: target.b }],
              },
           ]
         : [],
   );
}

it.each([0, 3] as const)('uses elapsed seconds at both window edges (column %s)', (outerX) => {
   for (const [base, changed] of tempoCases) {
      for (const [delay, warns] of [
         [7 / 64, false],
         [minTime, true],
         [3 / 16, true],
         [maxTime, true],
         [17 / 64, false],
      ] as const)
         expectWindow(outerX, base, changed, delay, warns);
   }
});

it.each([0, 3] as const)('keeps a blocker after a note before the window (column %s)', (outerX) => {
   for (const [base, changed] of tempoCases) {
      for (const delay of [minTime, 3 / 16, maxTime]) {
         // At 4× tempo the earlier note has passed the old beat-based maximum.
         expectWindow(outerX, base, changed, delay, true, 3 / 32);
      }
   }
});
