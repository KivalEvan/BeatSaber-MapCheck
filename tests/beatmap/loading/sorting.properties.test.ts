import { createBeatmap, createInfo, createInfoBeatmap } from 'bsmap';
import { serializeDifficulty as serializeV3 } from 'bsmap/schema/v3';
import {
   serializeDifficulty as serializeV4Difficulty,
   serializeLightshow as serializeV4Lightshow,
} from 'bsmap/schema/v4';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { expect, it } from 'vitest';
import { extractBeatmaps } from '../../../src/beatmap/loading';
import { loadArchive } from '../../../src/beatmap/loading/archive';

const info = createInfo({
   audio: { bpm: 120 },
   difficulties: [
      createInfoBeatmap({
         characteristic: 'Standard',
         difficulty: 'Easy',
         filename: 'Difficulty.dat',
         lightshowFilename: 'Lightshow.dat',
      }),
   ],
});

it.each([3, 4] as const)(
   'honors archive sorting for v%i gameplay and lighting',
   async (version) => {
      const authored = [5, 2, 2, 3];
      const lanes = [2, 3, 0, 1];
      const positions = authored.map((time, index) => ({ time, posX: lanes[index] }));
      const sliders = positions.map((position) => ({
         ...position,
         tailTime: position.time + 0.5,
         tailPosX: position.posX,
         sliceCount: 2,
      }));
      const timeline = [0.75, 0.25, 0.25, 0.5];
      const groups = authored.map((time, index) => ({
         time,
         id: lanes[index],
         boxes: [{ events: timeline.map((time) => ({ time })) }],
      }));
      const colorGroups = groups.map(({ time, id }) => ({
         time,
         id,
         boxes: [{ events: timeline.map((time, brightness) => ({ time, brightness })) }],
      }));
      const chart = createBeatmap({
         version,
         difficulty: {
            bpmEvents: authored.map((time, index) => ({ time, bpm: 120 + index })),
            rotationEvents:
               version === 3
                  ? authored.map((time, index) => ({ time, rotation: 15 * (index + 1) }))
                  : [],
            colorNotes: positions,
            bombNotes: positions,
            obstacles: positions.map((position) => ({ ...position, duration: 0.25 })),
            arcs: sliders,
            chains: sliders,
            njsEvents: authored.map((time, value) => ({ time, value })),
         },
         lightshow: {
            waypoints: positions,
            basicEvents: authored.map((time, type) => ({ time, type })),
            colorBoostEvents: authored.map((time, index) => ({ time, toggle: index % 2 === 0 })),
            lightColorEventBoxGroups: colorGroups,
            lightRotationEventBoxGroups: groups,
            lightTranslationEventBoxGroups: groups,
            fxEventBoxGroups: groups,
         },
      });
      const files: Zippable =
         version === 3
            ? { 'Difficulty.dat': strToU8(JSON.stringify(serializeV3(chart))) }
            : {
                 'Difficulty.dat': strToU8(JSON.stringify(serializeV4Difficulty(chart))),
                 'Lightshow.dat': strToU8(JSON.stringify(serializeV4Lightshow(chart))),
              };
      const zip = loadArchive(zipSync(files).slice().buffer as ArrayBuffer);
      const audioInfo = { bpm: [{ time: 0, bpm: 120 }], duration: 8 };

      for (const sorting of [false, true]) {
         const parse = { sorting, dataCheck: false, dataError: true };
         const [map] = await Promise.all(extractBeatmaps(info, zip, '', parse, audioInfo));
         expect(map).not.toBeNull();
         const { difficulty, lightshow } = map!.data;
         const sourceOrder = [0, 1, 2, 3];
         const beatOrder = sorting ? [1, 2, 3, 0] : sourceOrder;
         const noteOrder = sorting ? [2, 1, 3, 0] : sourceOrder;
         const expectedPositions = (order: number[]) =>
            order.map((index) => [authored[index], lanes[index]]);
         for (const notes of [
            difficulty.colorNotes,
            difficulty.bombNotes,
            difficulty.arcs,
            difficulty.chains,
         ]) {
            expect(notes.map(({ time, posX }) => [time, posX])).toEqual(
               expectedPositions(noteOrder),
            );
         }
         for (const objects of [difficulty.obstacles, lightshow.waypoints]) {
            expect(objects.map(({ time, posX }) => [time, posX])).toEqual(
               expectedPositions(beatOrder),
            );
         }
         expect(lightshow.basicEvents.map(({ time, type }) => [time, type])).toEqual(
            beatOrder.map((index) => [authored[index], index]),
         );
         expect(lightshow.colorBoostEvents.map(({ time, toggle }) => [time, toggle])).toEqual(
            beatOrder.map((index) => [authored[index], index % 2 === 0]),
         );
         if (version === 3) {
            expect(difficulty.bpmEvents.map(({ time, bpm }) => [time, bpm])).toEqual(
               beatOrder.map((index) => [authored[index], 120 + index]),
            );
            expect(difficulty.rotationEvents.map(({ time, rotation }) => [time, rotation])).toEqual(
               beatOrder.map((index) => [authored[index], 15 * (index + 1)]),
            );
         } else {
            expect(difficulty.njsEvents.map(({ time, value }) => [time, value])).toEqual(
               sourceOrder.map((index) => [authored[index], index]),
            );
         }

         for (const groups of [
            lightshow.lightColorEventBoxGroups,
            lightshow.lightRotationEventBoxGroups,
            lightshow.lightTranslationEventBoxGroups,
            lightshow.fxEventBoxGroups,
         ]) {
            expect(groups.map(({ time, id }) => [time, id])).toEqual(expectedPositions(beatOrder));
            for (const group of groups) {
               expect(group.boxes[0].events.map(({ time }) => time)).toEqual(
                  beatOrder.map((index) => timeline[index]),
               );
            }
         }
         for (const group of lightshow.lightColorEventBoxGroups) {
            expect(group.boxes[0].events.map(({ brightness }) => brightness)).toEqual(beatOrder);
         }
      }
   },
);
