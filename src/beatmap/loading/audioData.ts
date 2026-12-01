import { IBeatmapAudio } from '../container';
import { getLogger, v2, v4, wrapper } from 'bsmap';
import type { IMapArchive } from './archive.ts';

function tag(name: string) {
   return ['load', name];
}

function timingFromRegions<T>(
   frequency: number,
   sampleCount: number,
   regions: readonly T[],
   coordinates: (region: T) => readonly [number, number, number, number],
): IBeatmapAudio {
   if (!Number.isFinite(frequency) || frequency <= 0 || !Array.isArray(regions)) {
      throw new Error('BPM audio timing requires a positive sample rate and a region list.');
   }
   let previousBeat = -Infinity;
   let previousSample = -Infinity;
   const bpm = regions.map((region) => {
      const [startBeat, endBeat, startSample, endSample] = coordinates(region);
      const beatSpan = endBeat - startBeat;
      const sampleSpan = endSample - startSample;
      const bpm = (beatSpan / (sampleSpan / frequency)) * 60;
      if (
         !Number.isFinite(bpm) ||
         bpm <= 0 ||
         beatSpan <= 0 ||
         sampleSpan <= 0 ||
         !Number.isFinite(startBeat) ||
         !Number.isFinite(endBeat) ||
         !Number.isFinite(startSample) ||
         !Number.isFinite(endSample) ||
         startBeat <= previousBeat ||
         startSample <= previousSample
      ) {
         throw new Error('BPM audio timing has an invalid or out-of-order region.');
      }
      previousBeat = startBeat;
      previousSample = startSample;
      return { time: startBeat, bpm };
   });
   const duration = Number.isFinite(sampleCount) ? sampleCount / frequency : NaN;
   return { duration: Number.isFinite(duration) && duration > 0 ? duration : null, bpm };
}

export async function extractBpmInfo(
   info: wrapper.IWrapInfo,
   zip: IMapArchive,
   path = '',
): Promise<IBeatmapAudio | null> {
   const logger = getLogger();
   if (info.version === 4) {
      const audioFile = zip.file(path + info.audio.audioDataFilename);
      logger?.tInfo(tag('extractBPMInfo'), 'loading', info.audio.audioDataFilename);
      if (audioFile) {
         const bpmInfo = JSON.parse(audioFile.text()) as v4.IAudio;
         return timingFromRegions(
            bpmInfo.songFrequency,
            bpmInfo.songSampleCount,
            bpmInfo.bpmData,
            (r) => [r.sb, r.eb, r.si, r.ei],
         );
      }
   }
   const bpmFile = zip.file(path + 'BPMInfo.dat');
   logger?.tInfo(tag('extractBPMInfo'), 'loading BPMInfo.dat');
   if (bpmFile) {
      const bpmInfo = JSON.parse(bpmFile.text()) as v2.IBPMInfo;
      return timingFromRegions(
         bpmInfo._songFrequency,
         bpmInfo._songSampleCount,
         bpmInfo._regions,
         (r) => [r._startBeat, r._endBeat, r._startSampleIndex, r._endSampleIndex],
      );
   }
   return null;
}
