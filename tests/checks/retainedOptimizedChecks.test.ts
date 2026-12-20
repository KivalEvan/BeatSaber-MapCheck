import {
   createArc,
   createBeatmap,
   createBombNote,
   createColorNote,
   createInfo,
   createInfoBeatmap,
   createLightColorEventBox,
   createLightColorEventBoxGroup,
   createLightRotationEventBoxGroup,
   createLightTranslationEventBoxGroup,
   createObstacle,
   IndexFilterType,
   NoteDirection,
} from 'bsmap';
import { expect, it } from 'vitest';
import { createBeatmapContainer } from '../../src/beatmap/loading';
import { hammerHitExecutor } from '../../src/checks/notes/hammerHit';
import { handclapExecutor } from '../../src/checks/notes/nearbyNoteChecks.ts';
import { hitboxReverseStairExecutor } from '../../src/checks/notes/swingHitboxChecks.ts';
import { improperArcExecutor } from '../../src/checks/notes/improperArc';
import { invalidEventBoxExecutor } from '../../src/checks/events/invalidEventBox';
import { timingDifferenceExecutor } from '../../src/checks/others/timingDifference';
import { invalidObjectExecutor } from '../../src/checks/others/invalidObject';
import { PrecalculateKey, precalculated } from '../../src/beatmap/precalculate';
import type {
   CheckContext,
   ICheckExecutor,
   ICheckResult,
   IJsonObject,
} from '../../src/types/checks/contracts';
import { getInput, mutateInputBeatmap, type ICheckTestInput } from '../loader';

function syntheticInput(
   checkId: Parameters<typeof getInput>[0],
   beatmap = createBeatmap({ version: 3 }),
): ICheckTestInput {
   const [template] = getInput(checkId);
   return {
      ...template,
      beatmap: createBeatmapContainer({
         info: template.info,
         infoBeatmap: template.beatmap.info,
         beatmap,
         version: 3,
         audioInfo: null,
         schemaVersion: '3.0.0',
      }),
   };
}

function checkContext(input: ICheckTestInput): CheckContext {
   return {
      target: 'difficulty',
      beatmap: input.beatmap,
      allDifficulties: [input.beatmap],
      info: input.info,
      audioDuration: input.audioDuration,
      mapDuration: input.mapDuration,
      load: {
         nestedZip: false,
         audio: { requested: true, loaded: true, source: null },
         cover: { requested: false, loaded: false, source: null },
      },
      facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
      run: { loadId: 'test', runId: 'test', scope: 'selected' },
   };
}

function runExecutor<P extends IJsonObject & { readonly enabled: boolean }>(
   executor: ICheckExecutor<P>,
   input: ICheckTestInput,
   params: P,
   signal = new AbortController().signal,
): ICheckResult[] {
   const result = executor.run(checkContext(input), params, signal);
   if (result instanceof Promise) throw new Error('test check unexpectedly ran asynchronously');
   return result;
}

function setSecondTimes(
   input: ICheckTestInput,
   values: readonly (readonly [object, number])[],
): void {
   const difficulty = input.beatmap.data.difficulty;
   const candidates = [
      ...difficulty.colorNotes,
      ...difficulty.bombNotes,
      ...difficulty.arcs,
      ...difficulty.obstacles,
   ];
   for (const [object, secondTime] of values) {
      const source = object as { time: number; posX?: number; posY?: number };
      const target = candidates.find(
         (candidate) =>
            candidate.time === source.time &&
            ('posX' in candidate ? candidate.posX === source.posX : true) &&
            ('posY' in candidate ? candidate.posY === source.posY : true),
      );
      if (!target) throw new Error('synthetic object was not prepared');
      precalculated(target)[PrecalculateKey.SECOND_TIME] = secondTime;
   }
}

function hammerInput(malformedSecondTime?: number): {
   input: ICheckTestInput;
   current: ReturnType<typeof createColorNote>;
} {
   const current = createColorNote({
      time: 2,
      posX: 1,
      posY: 1,
      color: 0,
      direction: NoteDirection.RIGHT,
   });
   const boundaryBombs = [
      createBombNote({ time: 0.874 * 2, posX: 2, posY: 1 }),
      createBombNote({ time: 0.875 * 2, posX: 2, posY: 1 }),
      createBombNote({ time: 1.075 * 2, posX: 2, posY: 1 }),
      createBombNote({ time: 1.076 * 2, posX: 2, posY: 1 }),
   ];
   const malformedBomb = createBombNote({ time: 3, posX: 2, posY: 1 });
   const input = syntheticInput(
      'hammerHit',
      createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: [current],
            bombNotes: [
               ...boundaryBombs,
               ...(malformedSecondTime === undefined ? [] : [malformedBomb]),
            ],
         },
      }),
   );
   setSecondTimes(input, [
      [current, 1],
      ...boundaryBombs.map((bomb, index) => [bomb, [0.874, 0.875, 1.075, 1.076][index]] as const),
      ...(malformedSecondTime === undefined ? [] : [[malformedBomb, malformedSecondTime] as const]),
   ]);
   return { input, current };
}

it('hammerHit keeps finite-window boundaries, duplicate matches, and malformed fallback behavior', () => {
   const expectedLocation = { source: 'colorNote', index: 0, beat: 2 };
   for (const malformedSecondTime of [undefined, Number.NaN, 0.5]) {
      const { input } = hammerInput(malformedSecondTime);
      const results = runExecutor(hammerHitExecutor, input, { enabled: true });

      expect(results).toHaveLength(1);
      expect(results[0].code).toBe('hammer-hit');
      expect(results[0].locations).toEqual([expectedLocation, expectedLocation]);
   }
});

it('handclap preserves duplicate locations and excludes matches beyond the timing window', () => {
   const current = createColorNote({
      time: 1,
      posX: 1,
      posY: 1,
      color: 0,
      direction: NoteDirection.RIGHT,
   });
   const exactMatch = createColorNote({
      time: 1.01 * 2,
      posX: 2,
      posY: 1,
      color: 1,
      direction: NoteDirection.LEFT,
   });
   const duplicateMatch = createColorNote({
      time: 1.0101 * 2,
      posX: 2,
      posY: 1,
      color: 1,
      direction: NoteDirection.LEFT,
   });
   const outsideWindow = createColorNote({
      time: 1.0102 * 2,
      posX: 2,
      posY: 1,
      color: 1,
      direction: NoteDirection.LEFT,
   });
   const bomb = createBombNote({ time: 1.005 * 2, posX: 1, posY: 1 });
   const input = syntheticInput(
      'handclap',
      createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: [current, exactMatch, duplicateMatch, outsideWindow],
            bombNotes: [bomb],
         },
      }),
   );
   setSecondTimes(input, [
      [current, 1],
      [exactMatch, 1.01],
      [duplicateMatch, 1.01],
      [outsideWindow, 1.0101],
      [bomb, 1.005],
   ]);

   const results = runExecutor(handclapExecutor, input, { enabled: true });
   expect(results).toHaveLength(1);
   expect(results[0].code).toBe('handclap-pattern');
   expect(results[0].locations).toEqual([
      { source: 'colorNote', index: 0, beat: 1 },
      { source: 'colorNote', index: 0, beat: 1 },
   ]);
});

function reverseStairInput(
   targetSecondTime: number,
   malformedSecondTime?: number,
): {
   input: ICheckTestInput;
   target: ReturnType<typeof createColorNote>;
} {
   const bluePositions = [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
      [3, 1],
      [2, 1],
      [1, 1],
      [0, 1],
   ] as const;
   const blueTimes = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, targetSecondTime];
   const blueNotes = blueTimes.map((time, index) =>
      createColorNote({
         time: time * 2,
         posX: bluePositions[index][0],
         posY: bluePositions[index][1],
         color: 1,
         direction: NoteDirection.RIGHT,
      }),
   );
   const current = createColorNote({
      time: 2,
      posX: 0,
      posY: 0,
      color: 0,
      direction: NoteDirection.RIGHT,
   });
   const malformed = createColorNote({
      time: 3,
      posX: 3,
      posY: 2,
      color: 0,
      direction: NoteDirection.RIGHT,
   });
   const fillerBombs = Array.from({ length: 4992 }, (_, index) =>
      createBombNote({ time: 5 + index * 0.001, posX: 0, posY: 0 }),
   );
   const input = syntheticInput(
      'hitboxReverseStair',
      createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: [
               ...blueNotes,
               current,
               ...(malformedSecondTime === undefined ? [] : [malformed]),
            ],
            bombNotes: fillerBombs,
         },
      }),
   );
   setSecondTimes(input, [
      ...blueNotes.map((note, index) => [note, blueTimes[index]] as const),
      [current, 1],
      ...(malformedSecondTime === undefined ? [] : [[malformed, malformedSecondTime] as const]),
   ]);
   // The swing context uses the original positions. The optimized window uses the prepared tail
   // positions, so make only the candidate target close enough to the current red note.
   const preparedBlueNotes = input.beatmap.data.difficulty.colorNotes.slice(0, 8);
   const preparedCurrent = input.beatmap.data.difficulty.colorNotes[8];
   precalculated(preparedBlueNotes.at(-1)!)[PrecalculateKey.POSITION] = [1, 0];
   precalculated(preparedCurrent)[PrecalculateKey.POSITION] = [0, 0];
   return { input, target: preparedBlueNotes.at(-1)! };
}

it('hitboxReverseStair uses the finite large-window path and keeps its strict time boundary', () => {
   const { input, target } = reverseStairInput(0.95);
   const results = runExecutor(hitboxReverseStairExecutor, input, { enabled: true });

   expect(results).toHaveLength(1);
   expect(results[0].code).toBe('hitbox-reverse-staircase');
   expect(results[0].locations).toEqual([{ source: 'colorNote', index: 7, beat: target.time }]);

   const boundary = reverseStairInput(0.99);
   expect(runExecutor(hitboxReverseStairExecutor, boundary.input, { enabled: true })).toEqual([]);
});

it.each([Number.NaN, 0.5])(
   'hitboxReverseStair falls back for malformed second times (%s)',
   (malformedSecondTime) => {
      const { input, target } = reverseStairInput(0.95, malformedSecondTime);
      const results = runExecutor(hitboxReverseStairExecutor, input, { enabled: true });

      expect(results).toHaveLength(1);
      expect(results[0].locations).toEqual([{ source: 'colorNote', index: 7, beat: target.time }]);
   },
);

it('improperArc returns ordered findings with original arc indices', () => {
   const lateArc = createArc({
      time: 2,
      posX: 0,
      posY: 1,
      color: 0,
      direction: NoteDirection.RIGHT,
      tailTime: 3,
      tailPosX: 2,
      tailPosY: 2,
      tailDirection: NoteDirection.DOWN,
   });
   const earlyArc = createArc({
      time: 1,
      posX: 0,
      posY: 0,
      color: 0,
      direction: NoteDirection.RIGHT,
      tailTime: 2,
      tailPosX: 2,
      tailPosY: 1,
      tailDirection: NoteDirection.DOWN,
   });
   const earlyTail = createColorNote({
      time: 2.1,
      posX: 2,
      posY: 0,
      color: 1,
      direction: NoteDirection.LEFT,
   });
   const lateTail = createColorNote({
      time: 3.1,
      posX: 2,
      posY: 1,
      color: 1,
      direction: NoteDirection.LEFT,
   });
   const input = syntheticInput(
      'improperArc',
      createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: [earlyTail, lateTail],
            arcs: [lateArc, earlyArc],
         },
      }),
   );
   const params = { enabled: true, Unrankable: false, Disconnected: false, Intersected: false };
   const results = runExecutor(improperArcExecutor, input, params);
   expect(results).toMatchObject([
      {
         code: 'improper-arc',
         locations: [
            { source: 'arc', index: 1, beat: earlyArc.time },
            { source: 'arc', index: 0, beat: lateArc.time },
         ],
      },
   ]);
});

function eventBoxInput(): ICheckTestInput {
   const input = syntheticInput('invalidEventBox', createBeatmap({ version: 3 }));
   (input.beatmap as { environment: string }).environment = 'WeaveEnvironment';
   return input;
}

it('invalidEventBox keeps dense fast-path locations and group-filter order', () => {
   const input = mutateInputBeatmap(eventBoxInput(), (beatmap) => {
      const lightshow = beatmap.lightshow;
      lightshow.lightColorEventBoxGroups.push(
         createLightColorEventBoxGroup({ time: 4, id: 999, boxes: [{}] }),
         createLightColorEventBoxGroup({
            time: 5,
            id: 0,
            boxes: [
               createLightColorEventBox({
                  filter: { type: IndexFilterType.STEP_AND_OFFSET, p0: 9 },
               }),
            ],
         }),
      );
      lightshow.lightRotationEventBoxGroups.push(
         createLightRotationEventBoxGroup({ time: 2, id: 999, boxes: [{}] }),
      );
      lightshow.lightTranslationEventBoxGroups.push(
         createLightTranslationEventBoxGroup({ time: 3, id: 999, boxes: [{}] }),
      );
   });
   (input.beatmap as { environment: string }).environment = 'WeaveEnvironment';

   const results = runExecutor(invalidEventBoxExecutor, input, { enabled: true });
   expect(results.map((result) => result.code)).toEqual(['invalid-group-id', 'invalid-filter']);
   expect(results[0].locations).toEqual([
      { source: 'lightColorEventBoxGroup', index: 0, beat: 4 },
      { source: 'lightRotationEventBoxGroup', index: 0, beat: 2 },
      { source: 'lightTranslationEventBoxGroup', index: 0, beat: 3 },
   ]);
   expect(results[1].groupLocations).toEqual([
      {
         group: { source: 'lightColorEventBoxGroup', index: 1, beat: 5 },
         groupId: 0,
         boxIndex: 0,
         item: { source: 'eventBox', index: 0, beat: 5 },
      },
   ]);

   const controller = new AbortController();
   controller.abort();
   expect(
      runExecutor(invalidEventBoxExecutor, input, { enabled: true }, controller.signal),
   ).toEqual([]);
});

it('invalidObject applies static predicates in output order and aborts cleanly', () => {
   const invalidNotes = [
      createColorNote({ time: 4, posX: -1, posY: 1, color: 0, direction: NoteDirection.UP }),
      createColorNote({ time: 1, posX: 4, posY: 1, color: 0, direction: NoteDirection.UP }),
   ];
   const invalidBomb = createBombNote({ time: 2, posX: 4, posY: 1 });
   const invalidArc = createArc({
      time: 3,
      posX: 1,
      posY: 1,
      color: 0,
      direction: NoteDirection.RIGHT,
      tailTime: 2,
      tailPosX: 2,
      tailPosY: 1,
      tailDirection: NoteDirection.LEFT,
   });
   const invalidObstacle = createObstacle({
      time: 5,
      posX: 1,
      posY: 1,
      width: 1,
      height: 0,
      duration: 1,
   });
   const input = syntheticInput(
      'invalidObjectNoteBomb',
      createBeatmap({
         version: 3,
         difficulty: {
            colorNotes: invalidNotes,
            bombNotes: [invalidBomb],
            arcs: [invalidArc],
            obstacles: [invalidObstacle],
         },
      }),
   );

   const results = runExecutor(invalidObjectExecutor, input, { enabled: true });

   expect(results.map((result) => result.code)).toEqual(['note', 'bomb', 'arc', 'obstacle']);
   expect(results[0].locations).toEqual([
      { source: 'colorNote', index: 0, beat: 4 },
      { source: 'colorNote', index: 1, beat: 1 },
   ]);
   expect(results.slice(1).map((result) => result.locations)).toEqual([
      [{ source: 'bombNote', index: 0, beat: 2 }],
      [{ source: 'arc', index: 0, beat: 3 }],
      [{ source: 'obstacle', index: 0, beat: 5 }],
   ]);

   const controller = new AbortController();
   controller.abort();
   expect(runExecutor(invalidObjectExecutor, input, { enabled: true }, controller.signal)).toEqual(
      [],
   );
});

it('keeps the source index of a repositioned swing across difficulties', async () => {
   const lower = createInfoBeatmap({
      difficulty: 'Expert',
      customData: { _requirements: ['Noodle Extensions'] },
   });
   const higher = createInfoBeatmap({ difficulty: 'ExpertPlus' });
   const info = createInfo({ audio: { bpm: 120 }, difficulties: [lower, higher] });
   const prepare = (entry: typeof lower, notes: ReturnType<typeof createColorNote>[]) =>
      createBeatmapContainer({
         info,
         infoBeatmap: entry,
         version: 3,
         beatmap: createBeatmap({ version: 3, difficulty: { colorNotes: notes } }),
      });
   const common = createColorNote({ time: 1 });
   const beatmap = prepare(lower, [
      common,
      createColorNote({ time: 2, posX: 0, customData: { coordinates: [0, 1] } }),
   ]);
   const above = prepare(higher, [createColorNote({ time: 1 })]);
   const context = checkContext({ info, beatmap, audioDuration: null, mapDuration: null });
   const results = await timingDifferenceExecutor.run(
      { ...context, allDifficulties: [beatmap, above] },
      { enabled: true },
      new AbortController().signal,
   );
   expect(results).toMatchObject([{ locations: [{ source: 'colorNote', index: 1, beat: 2 }] }]);
});
