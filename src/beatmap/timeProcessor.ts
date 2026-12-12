import type { TimeProcessor } from 'bsmap';

export interface IBpmChangeDto {
   readonly time: number;
   readonly BPM: number;
   readonly newTime: number;
}

export interface ITimeScaleDto {
   readonly time: number;
   readonly bpm: number;
   readonly scale: number;
}

export interface ITimeProcessorDto {
   readonly bpm: number;
   readonly _bpmChange: readonly IBpmChangeDto[];
   readonly _timeScale: readonly ITimeScaleDto[];
   readonly _offset: number;
}

const MILLISECONDS_PER_SECOND = 1000;

export function timeProcessorDto(time: TimeProcessor): ITimeProcessorDto {
   return {
      bpm: time.bpm,
      _bpmChange: time.change,
      // Map preparation rejects missing and nonpositive scales before publishing a chart.
      _timeScale: time.timescale as readonly ITimeScaleDto[],
      _offset: time.offset / MILLISECONDS_PER_SECOND,
   };
}

export function toRealTime(time: ITimeProcessorDto, beat: number, timescale = true): number {
   if (!timescale) return (beat / time.bpm) * 60;
   let calculatedBeat = 0;
   for (let index = time._timeScale.length - 1; index >= 0; index--) {
      const current = time._timeScale[index];
      if (beat > current.time) {
         calculatedBeat += (beat - current.time) * current.scale;
         beat = current.time;
      }
   }
   return ((beat + calculatedBeat) / time.bpm) * 60;
}

export function toBeatTime(time: ITimeProcessorDto, seconds: number, timescale = true): number {
   if (!timescale) return (seconds * time.bpm) / 60;
   let calculatedSecond = 0;
   for (let index = time._timeScale.length - 1; index >= 0; index--) {
      const current = time._timeScale[index];
      const currentSeconds = toRealTime(time, current.time);
      if (seconds > currentSeconds) {
         calculatedSecond += (seconds - currentSeconds) / current.scale;
         seconds = currentSeconds;
      }
   }
   return ((seconds + calculatedSecond) * time.bpm) / 60;
}

export function adjustTime(time: ITimeProcessorDto, beat: number): number {
   for (let index = time._bpmChange.length - 1; index >= 0; index--) {
      const current = time._bpmChange[index];
      if (beat > current.time)
         return ((beat - current.time) / time.bpm) * current.BPM + current.newTime;
   }
   if (time._offset === 0) return beat;
   return toBeatTime(time, (beat / time.bpm) * 60 - time._offset);
}
