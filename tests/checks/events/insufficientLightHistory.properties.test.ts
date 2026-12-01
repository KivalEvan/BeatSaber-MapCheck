import { createBasicEvent, createBeatmap } from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { getInput, runCheck } from '../../loader';

const rotation = { name: 'GlassDesertEnvironment', light: 0, nonlight: 12, legacy: true } as const;
const environments = [
   { name: 'DefaultEnvironment', light: 0, nonlight: 12, legacy: true },
   { name: 'DaftPunkEnvironment', light: 6, nonlight: 40, legacy: false },
   { name: 'BigMirrorEnvironment', light: 4, nonlight: 12, legacy: true },
   { name: 'TheWeekndEnvironment', light: 6, legacy: false },
   { name: 'KaleidoscopeEnvironment', light: 8, legacy: true },
   { name: 'RockMixtapeEnvironment', light: 6, legacy: false },
] as const;

it.each(environments)(
   'reports low light for the selected $name or rotation environment',
   (normal) => {
      const [template] = getInput('insufficientLight1');
      const info = {
         ...template.info,
         environmentNames: [],
         environmentBase: { normal: normal.name, allDirections: rotation.name },
      };
      for (const characteristic of ['Standard', '90Degree', '360Degree'] as const) {
         const track = characteristic === 'Standard' ? normal : rotation;
         for (const count of [0, 10, 11, 12]) {
            const chart = createBeatmap({ version: 3 });
            chart.lightshow.basicEvents = Array.from({ length: count }, (_, time) =>
               createBasicEvent({ time, type: track.light, value: 1 }),
            );
            chart.lightshow.basicEvents.push(
               createBasicEvent({ time: 20, type: track.light, value: 0 }),
            );
            if ('nonlight' in track) {
               chart.lightshow.basicEvents.push(
                  createBasicEvent({ time: 21, type: track.nonlight, value: 1 }),
               );
            }
            const beatmap = createBeatmapContainer({
               info,
               infoBeatmap: { ...template.beatmap.info, characteristic, environmentId: -1 },
               beatmap: chart,
               version: 3,
            });
            expect(beatmap.environment).toBe(track.name);
            const results = runCheck('insufficientLight', { ...template, info, beatmap });
            if (count >= 11) {
               expect(results).toEqual([]);
            } else {
               const texts = track.legacy
                  ? ['Insufficient light event']
                  : ['Unknown light event', 'v3 environment light should be manually checked'];
               expect(results).toMatchObject([
                  {
                     code: track.legacy ? 'insufficient-light' : 'unknown-light',
                     severity: 'rank',
                     message: texts.map((text) => ({ type: 'text', text })),
                  },
               ]);
            }
         }
      }
   },
);
