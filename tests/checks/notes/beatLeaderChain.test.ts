import { createChain, createColorNote, NoteDirection, type wrapper } from 'bsmap';
import { expect, it } from 'vitest';
import { PrecalculateKey, precalculated } from '../../../src/beatmap/precalculate';
import { getInput, mutateInputBeatmap, runCheck } from '../../loader';

function results(
   chain: Partial<wrapper.IWrapChain> = {},
   following: wrapper.IWrapColorNote[] = [],
   includeHead = true,
   headDirection: number = NoteDirection.DOWN,
) {
   const [template] = getInput('improperChain');
   const value = createChain({
      time: 16,
      tailTime: 16.125,
      posX: 1,
      posY: 1,
      tailPosX: 1,
      tailPosY: 0,
      direction: NoteDirection.DOWN,
      color: 0,
      sliceCount: 4,
      squish: 1,
      ...chain,
   });
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.colorNotes = [
         ...Array.from({ length: 16 }, (_, time) => createColorNote({ time, color: 1 })),
         ...(includeHead
            ? [
                 createColorNote({
                    time: value.time,
                    posX: value.posX,
                    posY: value.posY,
                    color: value.color,
                    direction: headDirection,
                 }),
              ]
            : []),
         ...following,
      ];
      beatmap.difficulty.chains = [value];
      beatmap.difficulty.arcs = [];
      beatmap.difficulty.bombNotes = [];
   });
   return runCheck('improperChain', input, { BeatLeader: true, Unrankable: true });
}

it('accepts complete chains after the first 16 notes', () => {
   expect(results()).toEqual([]);
   expect(results({}, [], true, NoteDirection.ANY)).toEqual([]);
   expect(results({ sliceCount: 1 }).map((result) => result.code)).toContain('incomplete');
   expect(results({}, [], false).map((result) => result.code)).toContain('incomplete');
   expect(results({ time: 14.5, tailTime: 14.625 }).map((result) => result.code)).toContain(
      'first-sixteen',
   );
});

it('checks actual chain-link placement and head direction with the current grid allowance', () => {
   const rightward = {
      posX: 3,
      tailPosX: 4,
      tailPosY: 1,
      direction: NoteDirection.RIGHT,
   };
   expect(results(rightward, [], true, NoteDirection.RIGHT)).toEqual([]);
   expect(
      results({ ...rightward, tailPosX: 4.01 }, [], true, NoteDirection.RIGHT).map(
         (result) => result.code,
      ),
   ).toContain('outside-grid');
   expect(results({ tailPosY: 2 }).map((result) => result.code)).toContain('direction');
   expect(results({ tailTime: 15.9 }).map((result) => result.code)).toContain('direction');
});

it('requires one chain duration of recovery per hand and accepts the exact boundary', () => {
   const nextNote = (time: number, color: 0 | 1 = 0) => createColorNote({ time, color });
   expect(results({}, [nextNote(16.25)]).map((result) => result.code)).not.toContain('recovery');
   expect(results({}, [nextNote(16.249)]).map((result) => result.code)).toContain('recovery');
   expect(results({}, [nextNote(16.2, 1)]).map((result) => result.code)).not.toContain('recovery');
   expect(
      results({}, [nextNote(16.05), nextNote(16.25)]).map((result) => result.code),
   ).not.toContain('recovery');
});

it('prepares the last unsquished link at the chain tail, including a zero-length chain', () => {
   const [template] = getInput('improperChain');
   const input = mutateInputBeatmap(template, (beatmap) => {
      beatmap.difficulty.chains = [
         createChain({
            posX: 1,
            posY: 1,
            tailPosX: 1,
            tailPosY: 0,
            sliceCount: 4,
            squish: 1,
            direction: NoteDirection.DOWN,
         }),
         createChain({
            posX: 2,
            posY: 2,
            tailPosX: 2,
            tailPosY: 2,
            sliceCount: 2,
            squish: 1,
         }),
      ];
   });
   for (const chain of input.beatmap.data.difficulty.chains) {
      const tail = precalculated(chain)[PrecalculateKey.CHAIN_LINKS].at(-1)!;
      expect(precalculated(tail)[PrecalculateKey.POSITION]).toEqual(
         precalculated(chain)[PrecalculateKey.TAIL_POSITION],
      );
   }
});
