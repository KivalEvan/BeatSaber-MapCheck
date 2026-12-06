import { expect, it } from 'vitest';
import { createBasicEvent, createLightColorEventBoxGroup, createBeatmap } from 'bsmap';
import { getAndCompareStringValue } from '../../utils';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';
import { createBeatmapContainer } from '../../../src/beatmap/loading';

it('Insufficient Light v3', () => {
   const [checkArgs] = getInput('insufficientLight1');
   const results = runCheck('insufficientLight', checkArgs);
   getAndCompareStringValue(0, results, 'v3 environment light should be manually checked');
});

it('BeatLeader measures basic light events against the audio length in beats', () => {
   const [template] = getInput('insufficientLight2');
   const beats = template.beatmap.timeProcessor.toBeatTime(template.audioDuration!);
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups = [];
      beatmap.lightshow.basicEvents = Array.from({ length: Math.ceil(beats) - 1 }, (_, time) =>
         createBasicEvent({ time, type: 0, value: time % 2 ? 0 : 1, floatValue: 1 }),
      );
      beatmap.lightshow.basicEvents.push(
         createBasicEvent({ time: 1, type: 12, value: 1 }),
         createBasicEvent({ time: beats + 1, type: 0, value: 1 }),
      );
   });
   expect(runCheck('insufficientLight', input, { rule: 'beatleader' })).toMatchObject([
      { code: 'low-density', severity: 'rank' },
   ]);
   const sufficient = mutateInputBeatmap(input, (beatmap) => {
      beatmap.lightshow.basicEvents.push(
         createBasicEvent({ time: beats - 0.5, type: 0, value: 0 }),
      );
   });
   expect(runCheck('insufficientLight', sufficient, { rule: 'beatleader' })).toEqual([]);
});

it('BeatLeader leaves GLS event distribution for manual review', () => {
   const [template] = getInput('insufficientLight1');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.lightshow.lightColorEventBoxGroups = [createLightColorEventBoxGroup()];
   });
   const results = runCheck('insufficientLight', input, { rule: 'beatleader' });
   expect(results).toMatchObject([{ code: 'density-manual' }]);
   expect(results[0].severity).toBe('warning');
});

it('Insufficient Light pre-v3', () => {
   const [checkArgs] = getInput('insufficientLight2');
   const results = runCheck('insufficientLight', checkArgs);
   expect(results).toMatchObject([
      {
         code: 'insufficient-light',
         severity: 'rank',
         message: [{ type: 'text', text: 'Insufficient light event' }],
      },
   ]);
});

const rotation = { name: 'GlassDesertEnvironment', light: 0, nonlight: 12, legacy: true } as const;
const environments = [
   { name: 'DaftPunkEnvironment', light: 6, nonlight: 40, legacy: false },
   { name: 'BigMirrorEnvironment', light: 4, nonlight: 12, legacy: true },
   { name: 'KaleidoscopeEnvironment', light: 8, legacy: true },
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
         for (const count of [0, 10, 11]) {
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
