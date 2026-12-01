import { TimeProcessor } from 'bsmap';

const MIN_INDEXED_TEMPO_EVENTS = 32;
const BEAT_UNITS = 2 ** 20;

function indexBefore(target: number, length: number, valueAt: (index: number) => number): number {
   let left = 0;
   let right = length;
   while (left < right) {
      const middle = left + Math.floor((right - left) / 2);
      if (valueAt(middle) < target) left = middle + 1;
      else right = middle;
   }
   return left - 1;
}

/** Index one synchronous batch using the processor’s finalized tempo timeline. */
export function indexTimingForBatch(processor: TimeProcessor): (() => void) | undefined {
   if (
      Object.getPrototypeOf(processor) !== TimeProcessor.prototype ||
      !Object.isExtensible(processor) ||
      Object.hasOwn(processor, 'toRealTime') ||
      Object.hasOwn(processor, 'toBeatTime')
   )
      return;
   const { bpm, timescale } = processor;
   if (!Number.isFinite(bpm) || bpm <= 0 || timescale.length < MIN_INDEXED_TEMPO_EVENTS) return;

   const beats: number[] = [];
   const scales: number[] = [];
   const wholeSegments: number[] = [];
   let previousBeat = -Infinity;
   for (const { time: beat, scale } of timescale) {
      if (
         !Number.isFinite(beat) ||
         beat < previousBeat ||
         scale === undefined ||
         !Number.isFinite(scale) ||
         scale <= 0
      )
         return;
      if (beat === previousBeat) {
         // A query exactly at this beat ignores the entire group. Beyond it, the last event wins.
         beats[beats.length - 1] = beat;
         scales[scales.length - 1] = scale;
      } else {
         if (beats.length) wholeSegments.push((beat - previousBeat) * scales[scales.length - 1]);
         beats.push(beat);
         scales.push(scale);
      }
      previousBeat = beat;
   }
   const beatAt = (index: number) => beats[index];

   // Positive terms on a common binary grid can be summed in any order while
   // their total fits the integer precision of a double.
   const exactPrefixes = [0];
   for (const width of wholeSegments) {
      const units = width * BEAT_UNITS;
      const total = exactPrefixes[exactPrefixes.length - 1] + units;
      if (!Number.isSafeInteger(units) || !Number.isSafeInteger(total)) break;
      exactPrefixes.push(total);
   }

   const elapsedSeconds = (beat: number, segment: number): number => {
      if (segment === -1) return ((beat + 0) / bpm) * 60;
      let elapsedBeat = 0 + (beat - beats[segment]) * scales[segment];
      const prefix = exactPrefixes[segment];
      if (prefix !== undefined) {
         const units = elapsedBeat * BEAT_UNITS;
         const total = units + prefix;
         if (Number.isSafeInteger(units) && Number.isSafeInteger(total))
            return ((beats[0] + total / BEAT_UNITS) / bpm) * 60;
      }
      // Keep the legacy addition order so floating-point rounding and comparisons are unchanged.
      for (let index = segment - 1; index >= 0; index--) elapsedBeat += wholeSegments[index];
      return ((beats[0] + elapsedBeat) / bpm) * 60;
   };

   let anchorSeconds: number[] | undefined;
   const secondsAt = (index: number): number => {
      anchorSeconds ??= [];
      return (anchorSeconds[index] ??= elapsedSeconds(beats[index], index - 1));
   };
   const { toRealTime, toBeatTime } = processor;
   Object.defineProperties(processor, {
      toRealTime: {
         configurable: true,
         writable: true,
         value(beat: number, useTimescale = true): number {
            if (!useTimescale || !Number.isFinite(beat))
               return toRealTime.call(processor, beat, useTimescale);
            return elapsedSeconds(beat, indexBefore(beat, beats.length, beatAt));
         },
      },
      toBeatTime: {
         configurable: true,
         writable: true,
         value(seconds: number, useTimescale = true): number {
            if (!useTimescale || !Number.isFinite(seconds))
               return toBeatTime.call(processor, seconds, useTimescale);
            let elapsed = 0;
            // Anchor seconds are nondecreasing because each later anchor adds a nonnegative
            // contribution before the same right-to-left sum.
            for (let index = indexBefore(seconds, beats.length, secondsAt); index >= 0; index--) {
               const anchor = secondsAt(index);
               if (seconds > anchor) {
                  elapsed += (seconds - anchor) / scales[index];
                  seconds = anchor;
               }
            }
            return ((seconds + elapsed) * bpm) / 60;
         },
      },
   });
   return () => {
      Reflect.deleteProperty(processor, 'toRealTime');
      Reflect.deleteProperty(processor, 'toBeatTime');
   };
}
