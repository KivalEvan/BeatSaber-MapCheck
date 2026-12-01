import { IBeatmapAudio } from '../container';
import { getLogger, v2, v4, wrapper } from 'bsmap';
import type { IMapArchive } from './archive.ts';

function tag(name: string) {
   return ['load', name];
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
         return {
            duration: bpmInfo.songSampleCount / bpmInfo.songFrequency,
            bpm: bpmInfo.bpmData.map((r) => ({
               time: r.sb,
               bpm: ((r.eb - r.sb) / ((r.ei - r.si) / bpmInfo.songFrequency)) * 60,
            })),
         };
      }
   }
   const bpmFile = zip.file(path + 'BPMInfo.dat');
   logger?.tInfo(tag('extractBPMInfo'), 'loading BPMInfo.dat');
   if (bpmFile) {
      const bpmInfo = JSON.parse(bpmFile.text()) as v2.IBPMInfo;
      return {
         duration: bpmInfo._songSampleCount / bpmInfo._songFrequency,
         bpm: bpmInfo._regions.map((r) => ({
            time: r._startBeat,
            bpm:
               ((r._endBeat - r._startBeat) /
                  ((r._endSampleIndex - r._startSampleIndex) / bpmInfo._songFrequency)) *
               60,
         })),
      };
   }
   return null;
}
