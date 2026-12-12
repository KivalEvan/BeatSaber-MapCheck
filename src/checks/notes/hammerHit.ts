import { NoteDirection } from 'bsmap';
import type { ICheckArgs } from '../../types/checks/contracts.ts';
import {
   type IObjectContainer,
   type IObjectContainerBomb,
   ObjectContainerType,
} from '../../beatmap/container';
import {
   PrecalculateKey,
   precalculated,
   type PreparedBombNote,
   type PreparedColorNote,
} from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { createTimedNoteExecutor } from './transitionalNoteResults';

const BOMB_BEFORE_SECONDS = 0.125;
const BOMB_AFTER_SECONDS = 0.075;
const MATCH_GAP_SECONDS = 0.01;
const MAX_BOMB_DISTANCE = 2;
const PATH_ANGLE = 15;
const ANGLE_EPSILON = 0.001;

function hammerCandidates(objects: readonly IObjectContainer[]) {
   const bombs: IObjectContainerBomb[] = [];
   let previousTime = -Infinity;
   for (const object of objects) {
      if (object.type !== ObjectContainerType.BOMB && object.type !== ObjectContainerType.COLOR)
         continue;
      const time = precalculated(object.data)[PrecalculateKey.SECOND_TIME];
      if (!Number.isFinite(time) || time < previousTime) {
         // Unordered times require the original mixed scan, including its note cutoffs.
         const notes = objects.filter(
            ({ type }) => type === ObjectContainerType.COLOR || type === ObjectContainerType.BOMB,
         );
         return { notes, candidates: notes, ordered: false };
      }
      previousTime = time;
      if (object.type === ObjectContainerType.BOMB) bombs.push(object);
   }
   return { notes: objects, candidates: bombs, ordered: true };
}

function inSwingPath(note: PreparedColorNote, bomb: PreparedBombNote) {
   return (
      note.direction !== NoteDirection.ANY &&
      noteDistance(note, bomb) <= MAX_BOMB_DISTANCE &&
      (isNotePointing(note, bomb, PATH_ANGLE) ||
         !isNotePointing(note, bomb, 180 - PATH_ANGLE - ANGLE_EPSILON))
   );
}

function checkHammerHits(args: ICheckArgs, signal: AbortSignal) {
   if (signal.aborted) return [];
   const { notes, candidates, ordered } = hammerCandidates(args.beatmap.noteContainer);
   const result: PreparedColorNote[] = [];
   let lastMatchTime = -Infinity;
   let start = 0;
   for (const current of notes) {
      if (signal.aborted) return [];
      if (current.type !== ObjectContainerType.COLOR) continue;
      const note = current.data;
      const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
      if (time < lastMatchTime + MATCH_GAP_SECONDS) continue;

      for (let index = start; index < candidates.length; index++) {
         if (signal.aborted) return [];
         const target = candidates[index];
         const targetTime = precalculated(target.data)[PrecalculateKey.SECOND_TIME];
         if (targetTime + BOMB_BEFORE_SECONDS < time) {
            // The fallback revisits the last rejected candidate on the next note.
            start = ordered ? index + 1 : index;
            continue;
         }
         if (targetTime > time + BOMB_AFTER_SECONDS) break;
         if (target.type !== ObjectContainerType.BOMB || !inSwingPath(note, target.data)) continue;
         // Suppress nearby starting notes, but retain each matching bomb for this one.
         result.push(note);
         lastMatchTime = time;
      }
   }
   return result;
}

export const hammerHitExecutor = createTimedNoteExecutor(
   'hammerHit',
   'error',
   'hammer-hit',
   'Hammer hit',
   checkHammerHits,
);
