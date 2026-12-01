import {
   createArc,
   createBeatmap,
   createBombNote,
   createChain,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   createLightColorEventBoxGroup,
} from 'bsmap';
import { expect, expectTypeOf, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading/beatmap';
import { PREPARATION_LIMITS } from '../../src/beatmap/loading/resourceLimits';
import { ObjectContainerType } from '../../src/beatmap/container';
import {
   PrecalculateKey as Key,
   finishPrecalculated,
   draftPrecalculated,
   precalculated,
   resetPrecalculated,
   type PreparedArc,
   type PreparedBombNote,
   type PreparedChain,
} from '../../src/beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../src/beatmap/objects';

function metadataFixture() {
   const object = {};
   Object.assign(resetPrecalculated(object), {
      [Key.SECOND_TIME]: NaN,
      [Key.BEAT_TIME]: Infinity,
      [Key.POSITION]: [0, 0],
      [Key.ANGLE]: 0,
      [Key.SNAPPED]: false,
      [Key.COLOR]: [1, 0, 0],
      [Key.TAIL_POSITION]: [1, 1],
      [Key.TAIL_SECOND_TIME]: 2,
      [Key.TAIL_BEAT_TIME]: 4,
      [Key.TAIL_ANGLE]: 0,
      [Key.HEAD_NOTES]: [],
      [Key.TAIL_NOTES]: [],
      [Key.CHAIN_LINKS]: [],
      [Key.BEZIER_PATH]: [[0, NaN, Infinity]],
   });
   return object;
}

it('rejects sparse and malformed numeric arrays without rejecting NaN or Infinity', () => {
   expect(() => finishPrecalculated(metadataFixture(), 'arc')).not.toThrow();
   const malformed: readonly [Key, unknown][] = [
      [Key.POSITION, Array(2)],
      [Key.TAIL_POSITION, [0, 'bad']],
      [Key.COLOR, Array(3)],
      [Key.BEZIER_PATH, ['bad']],
      [Key.BEZIER_PATH, Array(1)],
      [Key.BEZIER_PATH, [Array(3)]],
      [Key.BEZIER_PATH, [[0, 1]]],
   ];
   for (const [key, value] of malformed) {
      const object = metadataFixture();
      Object.assign(draftPrecalculated(object), { [key]: value });
      expect(() => finishPrecalculated(object, 'arc')).toThrow(`Incomplete arc metadata: ${key}`);
   }
});

it('requires dense references with owned prepared metadata of the expected kind', () => {
   const note = metadataFixture();
   finishPrecalculated(note, 'note');
   const link = metadataFixture();
   finishPrecalculated(link, 'link');
   const malformed = [
      [null],
      Array(1),
      [createColorNote()],
      [Object.create(note)],
      [{ precalculated: Object.create(precalculated(note)) }],
   ];
   for (const key of [Key.HEAD_NOTES, Key.TAIL_NOTES, Key.CHAIN_LINKS]) {
      const kind = key === Key.CHAIN_LINKS ? 'chain' : 'arc';
      const wrongKind = key === Key.CHAIN_LINKS ? note : link;
      for (const value of [...malformed, [wrongKind]]) {
         const object = metadataFixture();
         Object.assign(draftPrecalculated(object), { [key]: value });
         expect(() => finishPrecalculated(object, kind)).toThrow(
            `Incomplete ${kind} metadata: ${key}`,
         );
      }
   }
   const arc = metadataFixture();
   Object.assign(draftPrecalculated(arc), { [Key.HEAD_NOTES]: [note], [Key.TAIL_NOTES]: [note] });
   expect(() => finishPrecalculated(arc, 'arc')).not.toThrow();
   const chain = metadataFixture();
   Object.assign(draftPrecalculated(chain), { [Key.CHAIN_LINKS]: [link] });
   expect(() => finishPrecalculated(chain, 'chain')).not.toThrow();
});

it('requires preparation and exposes only fields belonging to the prepared kind', () => {
   const bomb = createBombNote();
   expect(() => finishPrecalculated(bomb, 'bomb')).toThrow('Missing precalculated metadata');
   const draft = resetPrecalculated(bomb);
   draft[Key.SECOND_TIME] = 1;
   draft[Key.BEAT_TIME] = 2;
   expect(() => finishPrecalculated(bomb, 'bomb')).toThrow(
      `Incomplete bomb metadata: ${Key.POSITION}`,
   );
   expectTypeOf(draft[Key.POSITION]).toEqualTypeOf<[number, number] | undefined>();
   if (false) {
      // @ts-expect-error Raw wrappers have no prepared metadata.
      precalculated(bomb);
      // @ts-expect-error A construction draft cannot be used as prepared geometry.
      noteDistance({ precalculated: draft }, { precalculated: draft });
   }
   draft[Key.POSITION] = [1, 2];
   finishPrecalculated(bomb, 'bomb');
   expectTypeOf(bomb).toExtend<PreparedBombNote>();
   expectTypeOf(precalculated(bomb)[Key.SECOND_TIME]).toEqualTypeOf<number>();
   expect(precalculated(bomb).kind).toBe('bomb');
   if (false) {
      // @ts-expect-error Bombs have no direction angle.
      precalculated(bomb)[Key.ANGLE];
      // @ts-expect-error Bombs have no slider tail.
      precalculated(bomb)[Key.TAIL_POSITION];
      // @ts-expect-error A chain does not provide an arc path.
      (null! as PreparedChain).precalculated[Key.BEZIER_PATH];
      // @ts-expect-error An arc does not provide chain links.
      (null! as PreparedArc).precalculated[Key.CHAIN_LINKS];
   }
});

it('rejects inherited metadata and replaces it with a fresh own enumerable draft', () => {
   const inherited = { [Key.SECOND_TIME]: 99, [Key.BEAT_TIME]: 99 };
   const object = Object.create({ precalculated: inherited });
   expect(() => finishPrecalculated(object, 'event')).toThrow('Missing precalculated metadata');
   const draft = resetPrecalculated(object);
   expect(draft).not.toBe(inherited);
   expect(Object.getOwnPropertyDescriptor(object, 'precalculated')?.enumerable).toBe(true);
   Object.setPrototypeOf(draft, inherited);
   expect(() => finishPrecalculated(object, 'event')).toThrow('Incomplete event metadata');
   draft[Key.SECOND_TIME] = 1;
   draft[Key.BEAT_TIME] = 2;
   finishPrecalculated(object, 'event');
   expect(inherited).toEqual({ [Key.SECOND_TIME]: 99, [Key.BEAT_TIME]: 99 });
});

it('preserves prepared kinds, source ownership, arc references and chain-link units through structured clone', () => {
   const info = createInfo({ audio: { bpm: 120 } });
   const entry = createInfoBeatmap({
      characteristic: 'Standard',
      difficulty: 'Expert',
      customData: {
         _requirements: ['Noodle Extensions'],
         _colorLeft: { r: 0.1, g: 0.2, b: 0.3 },
      },
   });
   const map = createBeatmap({ version: 3 });
   const head = createColorNote({ time: 2, color: 0, direction: 0 });
   const tail = createColorNote({ time: 6, color: 0, direction: 0 });
   const customData: typeof head.customData = {
      coordinates: [1, 1],
      [Key.SECOND_TIME]: -999,
      retained: { value: 'input' },
   };
   head.customData = customData;
   tail.customData = { coordinates: [2, 1] };
   Object.assign(head, { precalculated: { [Key.POSITION]: [-999, -999] } });
   map.difficulty.colorNotes = [head, tail];
   map.difficulty.arcs = [
      createArc({
         time: 2,
         tailTime: 6,
         color: 0,
         customData: { coordinates: [1, 1], tailCoordinates: [2, 1] },
      }),
   ];
   map.difficulty.chains = [
      createChain({ time: 2, tailTime: 6, sliceCount: 3, color: 0, posX: 1, tailPosX: 2 }),
   ];
   map.lightshow.lightColorEventBoxGroups = [
      createLightColorEventBoxGroup({ time: 4, boxes: [{ events: [{ time: 1 }] }] }),
   ];
   const originalBox = map.lightshow.lightColorEventBoxGroups[0].boxes[0];
   const container = createBeatmapContainer({
      info,
      infoBeatmap: entry,
      beatmap: map,
      jsonDifficulty: null,
      version: 3,
   });
   const preparedHead = container.data.difficulty.colorNotes[0];
   expect(preparedHead).toBe(head);
   expect(preparedHead.customData).toBe(customData);
   expect(customData).toEqual({
      coordinates: [1, 1],
      [Key.SECOND_TIME]: -999,
      retained: { value: 'input' },
   });
   expect(precalculated(preparedHead)[Key.POSITION]).toEqual([1, 1]);
   expect(precalculated(preparedHead)[Key.COLOR]).toEqual([0.1, 0.2, 0.3]);
   expect(precalculated(preparedHead)[Key.SNAPPED]).toBe(false);
   expect(container.data.lightshow.lightColorEventBoxGroups[0].boxes[0]).toBe(originalBox);
   const event = container.data.lightshow.lightColorEventBoxGroups[0].boxes[0].events[0];
   expect(precalculated(event)[Key.SECOND_TIME]).toBe(2.5);
   expect(precalculated(event)[Key.BEAT_TIME]).toBe(5);
   const dto = structuredClone({ noteContainer: container.noteContainer });
   const arc = dto.noteContainer.find((n) => n.type === ObjectContainerType.ARC)!;
   const chain = dto.noteContainer.find((n) => n.type === ObjectContainerType.CHAIN)!;
   const clonedHead = dto.noteContainer.find((n) => n.type === ObjectContainerType.COLOR)!;
   expect(precalculated(arc.data).kind).toBe('arc');
   expect(precalculated(arc.data)[Key.HEAD_NOTES][0]).toBe(clonedHead.data);
   expect(precalculated(arc.data)[Key.TAIL_NOTES]).toHaveLength(1);
   expect(precalculated(arc.data)[Key.BEZIER_PATH].length).toBeGreaterThan(0);
   const links = precalculated(chain.data)[Key.CHAIN_LINKS];
   expect(links.map((link) => precalculated(link)[Key.SECOND_TIME])).toEqual([2, 3]);
   expect(links.map((link) => precalculated(link)[Key.BEAT_TIME])).toEqual([4, 6]);
   expect(links[0].chain).toBe(chain.data);
   expect(dto.noteContainer.find((n) => n.type === ObjectContainerType.LINK)?.data).toBe(links[0]);
   expect(precalculated(links[0]).kind).toBe('link');
   expect(Object.hasOwn(links[0], 'precalculated')).toBe(true);
   expect(links[0].customData).toEqual({});
});

it('accepts narrow synthetic geometry without claiming full preparation', () => {
   const point = { precalculated: { [Key.POSITION]: [0, 1] as [number, number] } };
   const directed = {
      precalculated: { [Key.POSITION]: [0, 0] as [number, number], [Key.ANGLE]: 180 },
   };
   expect(noteDistance(point, directed)).toBe(1);
   expect(isNotePointing(directed, point, 1)).toBe(true);
   if (false) {
      // @ts-expect-error Geometry alone does not provide time.
      precalculated(point)[Key.SECOND_TIME];
   }
});

it('associates arc endpoints without changing unsorted note order or identity', () => {
   const head = createColorNote({ time: 1, posX: 0, posY: 0, color: 0 });
   const duplicateHead = createColorNote({ time: 1, posX: 0, posY: 0, color: 0 });
   const otherPosition = createColorNote({ time: 1, posX: 3, posY: 2, color: 0 });
   const tail = createColorNote({ time: 2, posX: 1, posY: 1, color: 0 });
   const late = createColorNote({ time: 10, posX: 3, posY: 2, color: 1 });
   const otherSaber = createColorNote({ time: 1, posX: 0, posY: 0, color: 1 });
   const notes = [late, head, otherPosition, tail, duplicateHead, otherSaber];
   const arc = createArc({
      time: 1,
      tailTime: 2,
      posX: 0,
      posY: 0,
      tailPosX: 1,
      tailPosY: 1,
      color: 0,
   });
   const map = createBeatmap({ version: 3 });
   map.difficulty.colorNotes = notes;
   map.difficulty.arcs = [arc];
   const container = createBeatmapContainer({
      info: createInfo({ audio: { bpm: 120 } }),
      infoBeatmap: createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' }),
      beatmap: map,
      version: 3,
   });
   const prepared = container.data.difficulty;
   prepared.colorNotes.forEach((note, index) => expect(note).toBe(notes[index]));
   expect(prepared.arcs[0]).toBe(arc);
   const endpoints = precalculated(prepared.arcs[0]);
   expect(endpoints[Key.HEAD_NOTES]).toHaveLength(2);
   expect(endpoints[Key.HEAD_NOTES][0]).toBe(head);
   expect(endpoints[Key.HEAD_NOTES][1]).toBe(duplicateHead);
   expect(endpoints[Key.TAIL_NOTES]).toHaveLength(1);
   expect(endpoints[Key.TAIL_NOTES][0]).toBe(tail);
});

it('provides ordered, supported notes to swing analysis without changing source order or identity', () => {
   const map = createBeatmap({ version: 3 });
   const late = createColorNote({ time: 6, color: 1 });
   const invalid = createColorNote({ time: 3, color: -1 });
   const early = createColorNote({ time: 2, color: 1 });
   map.difficulty.colorNotes = [late, invalid, early];
   const container = createBeatmapContainer({
      info: createInfo({ audio: { bpm: 120 } }),
      infoBeatmap: createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' }),
      beatmap: map,
      version: 3,
   });
   expect(container.data.difficulty.colorNotes).toEqual([late, invalid, early]);
   expect(container.orderedDifficulty.colorNotes[0]).toBe(early);
   expect(container.orderedDifficulty.colorNotes[1]).toBe(late);
   expect(container.swingAnalysis.container.flatMap((swing) => swing.data)).toEqual([early, late]);
   expect(container.playableRange).toEqual({ first: 1, last: 3 });
});

it('bounds generated chain links and dense swing bins before allocating them', () => {
   const info = createInfo({ audio: { bpm: 120 } });
   const infoBeatmap = createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' });
   const excessiveChain = createBeatmap({ version: 3 });
   excessiveChain.difficulty.chains = [
      createChain({
         time: 1,
         tailTime: 2,
         sliceCount: PREPARATION_LIMITS.chainLinks + 2,
         color: 0,
      }),
   ];
   expect(() =>
      createBeatmapContainer({ info, infoBeatmap, beatmap: excessiveChain, version: 3 }),
   ).toThrow('Chain expansion exceeds');
   const excessiveTime = createBeatmap({ version: 3 });
   excessiveTime.difficulty.colorNotes = [
      createColorNote({ time: PREPARATION_LIMITS.swingSeconds * 2, color: 0 }),
   ];
   expect(() =>
      createBeatmapContainer({ info, infoBeatmap, beatmap: excessiveTime, version: 3 }),
   ).toThrow('Swing analysis exceeds');
});

it('associates earlier arc endpoints after preparing a later arc without reordering arcs', () => {
   const notes = [1, 2, 5, 6].map((time) => createColorNote({ time, posX: 1, posY: 1, color: 0 }));
   const arcs = [5, 1].map((time) =>
      createArc({
         time,
         tailTime: time + 1,
         posX: 1,
         posY: 1,
         tailPosX: 1,
         tailPosY: 1,
         color: 0,
      }),
   );
   const map = createBeatmap({ version: 3 });
   map.difficulty.colorNotes = notes;
   map.difficulty.arcs = arcs;
   const container = createBeatmapContainer({
      info: createInfo({ audio: { bpm: 120 } }),
      infoBeatmap: createInfoBeatmap({ characteristic: 'Standard', difficulty: 'Expert' }),
      beatmap: map,
      version: 3,
   });
   const prepared = container.data.difficulty;
   prepared.colorNotes.forEach((note, index) => expect(note).toBe(notes[index]));
   prepared.arcs.forEach((arc, index) => {
      expect(arc).toBe(arcs[index]);
      const endpoints = precalculated(arc);
      expect(endpoints[Key.HEAD_NOTES]).toHaveLength(1);
      expect(endpoints[Key.TAIL_NOTES]).toHaveLength(1);
      const noteIndex = index === 0 ? 2 : 0;
      expect(endpoints[Key.HEAD_NOTES][0]).toBe(notes[noteIndex]);
      expect(endpoints[Key.TAIL_NOTES][0]).toBe(notes[noteIndex + 1]);
   });
});
