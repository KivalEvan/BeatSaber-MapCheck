import {
   createBasicEvent,
   createBeatmap,
   createBombNote,
   createInfo,
   createInfoBeatmap,
   EventLightValue,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getInput, runCheck } from '../../loader';

it.each([60, 120, 240])('ends a fade after an explicit off event at %i BPM', (bpm) => {
   const [template] = getInput('unlitBomb');
   const toBeat = (seconds: number) => (seconds * bpm) / 60;
   const sequences = [
      [EventLightValue.BLUE_ON],
      [EventLightValue.BLUE_FADE],
      [EventLightValue.BLUE_FADE, EventLightValue.BLUE_FADE],
   ] as const;
   for (const values of sequences) {
      const chart = createBeatmap({ version: 3 });
      const info = createInfo({ audio: { bpm }, environmentNames: ['PyroEnvironment'] });
      const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
      chart.difficulty.bombNotes = [1, 2.5, 2.75].map((time) =>
         createBombNote({ time: toBeat(time) }),
      );
      chart.lightshow.basicEvents = values.map((value, index) =>
         createBasicEvent({ time: toBeat(2 + index / 16), type: 0, value, floatValue: 1 }),
      );
      chart.lightshow.basicEvents.push(
         createBasicEvent({ time: toBeat(2.125), type: 0, value: EventLightValue.OFF }),
      );
      const beatmap = createBeatmapContainer({ info, infoBeatmap, beatmap: chart, version: 3 });
      const results = runCheck('unlitBomb', { ...template, info, beatmap });
      expect(
         results.find((result) => result.code === 'unlit-bomb')?.locations,
         values.join(),
      ).toEqual([
         { source: 'bombNote', index: 0, beat: toBeat(1) },
         { source: 'bombNote', index: 2, beat: toBeat(2.75) },
      ]);
   }
});
