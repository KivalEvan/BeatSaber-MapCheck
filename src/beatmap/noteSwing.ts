import { isInline, NoteDirection, type TimeProcessor, type wrapper } from 'bsmap';
import { checkDirection } from 'bsmap/extensions/placement';

const swingGapSeconds = 0.07;
const directionalGapSeconds = 0.005;

/* bsmap’s 80 ms window condition already implies its unconditional 70 ms swing rule. */
export function nextNoteSwing(
   current: wrapper.IWrapColorNote,
   previous: wrapper.IWrapColorNote,
   timeProcessor: TimeProcessor,
   context: readonly wrapper.IWrapColorNote[],
): boolean {
   const previousTime = timeProcessor.toRealTime(previous.time);
   const currentTime = timeProcessor.toRealTime(current.time);
   if (currentTime - previousTime > swingGapSeconds) return true;

   if (
      previousTime + directionalGapSeconds < currentTime &&
      current.direction !== NoteDirection.ANY
   ) {
      for (const note of context) {
         if (note.direction !== NoteDirection.ANY && checkDirection(current, note, 90, false))
            return true;
      }
   }
   for (const note of context) {
      if (isInline(current, note)) return true;
   }
   return false;
}
