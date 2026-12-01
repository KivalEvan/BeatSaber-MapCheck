import { NoteDirection } from 'bsmap';
import {
   ObjectContainerType,
   type IObjectContainer,
   type IObjectContainerBomb,
   type IObjectContainerColor,
} from '../../beatmap/container';
import { PrecalculateKey, precalculated, type PreparedColorNote } from '../../beatmap/precalculate';

export type HitboxObject = IObjectContainerColor | IObjectContainerBomb;
const timeTolerance = 0.01;

export function nearbyNoteMatches(
   noteContainer: readonly IObjectContainer[],
   signal: AbortSignal,
   matches: (note: PreparedColorNote, other: HitboxObject) => boolean,
): PreparedColorNote[] {
   const objects = noteContainer.filter(
      (object) =>
         object.type === ObjectContainerType.COLOR || object.type === ObjectContainerType.BOMB,
   );
   const result: PreparedColorNote[] = [];
   let lastMatchTime = -Infinity;
   for (let index = 0; index < objects.length; index++) {
      if (signal.aborted) return [];
      const object = objects[index];
      if (object.type !== ObjectContainerType.COLOR) continue;
      const note = object.data;
      const time = precalculated(note)[PrecalculateKey.SECOND_TIME];
      if (time < lastMatchTime + timeTolerance || note.direction === NoteDirection.ANY) continue;
      for (let otherIndex = index + 1; otherIndex < objects.length; otherIndex++) {
         if (signal.aborted) return [];
         const other = objects[otherIndex];
         if (precalculated(other.data)[PrecalculateKey.SECOND_TIME] > time + timeTolerance) break;
         // The cutoff applies to the next note, so keep multiple matches for this one.
         if (matches(note, other)) {
            result.push(note);
            lastMatchTime = time;
         }
      }
   }
   return result;
}
