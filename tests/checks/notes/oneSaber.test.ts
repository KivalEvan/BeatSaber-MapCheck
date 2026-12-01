import { createBeatmap, createInfo, createInfoBeatmap, loadDifficulty, loadInfo } from 'bsmap';
import { serializeInfo as serializeV2Info } from 'bsmap/schema/v2';
import { serializeDifficulty as serializeV3Difficulty } from 'bsmap/schema/v3';
import {
   serializeDifficulty as serializeV4Difficulty,
   serializeInfo as serializeV4Info,
} from 'bsmap/schema/v4';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../../src/beatmap/loading';
import { runCheck } from '../../loader';

const declarationCases = [
   { characteristic: 'Standard', flags: {} },
   { characteristic: 'Standard', flags: { _oneSaber: true } },
   { characteristic: 'Standard', flags: { oneSaber: true } },
   { characteristic: 'Standard', flags: { _oneSaber: false, oneSaber: false } },
   { characteristic: 'Standard', flags: { _oneSaber: true, oneSaber: false } },
   { characteristic: 'Standard', flags: { _oneSaber: false, oneSaber: true } },
   { characteristic: 'OneSaber', flags: {} },
] as const;
const colorsByChart = [[], [0], [1], [1, 0, 1, 0]] as const;
const sharedColor = { r: 0, g: 0.5, b: 1, a: 1 };

it.each([3, 4] as const)(
   'classifies declared and unintended one-saber gameplay in v%i',
   (version) => {
      for (const { characteristic, flags } of declarationCases) {
         const infoInput = createInfo({
            audio: { bpm: 120 },
            colorSchemes: [{ saberLeftColor: sharedColor, saberRightColor: sharedColor }],
            difficulties: [
               createInfoBeatmap({
                  characteristic,
                  difficulty: 'Expert',
                  njs: 10,
                  colorSchemeId: 0,
                  customData: { ...flags, _requirements: ['Chroma'] },
               }),
            ],
         });
         const info =
            version === 4
               ? loadInfo(serializeV4Info(infoInput), 4)
               : loadInfo(serializeV2Info(infoInput), 2);
         const infoBeatmap = info.difficulties[0];
         expect(infoBeatmap.characteristic).toBe(characteristic);
         expect(infoBeatmap.customData).toMatchObject({ ...flags, _requirements: ['Chroma'] });
         const declared = characteristic === 'OneSaber' || Object.values(flags).includes(true);
         for (const colors of colorsByChart) {
            const chart = createBeatmap({
               version,
               difficulty: {
                  colorNotes: colors.map((color, index) => ({ time: index + 1, color })),
               },
            });
            const beatmap = createBeatmapContainer({
               info,
               infoBeatmap,
               version,
               beatmap:
                  version === 4
                     ? loadDifficulty(serializeV4Difficulty(chart), 4)
                     : loadDifficulty(serializeV3Difficulty(chart), 3),
            });
            const input = { info, beatmap, audioDuration: null, mapDuration: null };
            const redLocations = colors.flatMap((color, index) =>
               color ? [] : [{ source: 'colorNote', index, beat: index + 1 }],
            );
            const results = runCheck('oneSaber', input);
            if (declared && redLocations.length) {
               expect(results).toMatchObject([
                  { code: 'wrong-one-saber-note', severity: 'error', locations: redLocations },
               ]);
            } else if (!declared && colors.length === 1) {
               expect(results).toMatchObject([{ code: 'unintended-one-saber', severity: 'rank' }]);
            } else {
               expect(results).toEqual([]);
            }
            const chroma = runCheck('colorCheck', input).some(
               ({ code }) => code === 'problematic-chroma-color',
            );
            expect(chroma, `${characteristic} ${JSON.stringify(flags)} ${colors}`).toBe(
               !declared && colors.length > 1,
            );
         }
      }
   },
);
