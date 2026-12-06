import { getLogger, loadInfo, type v2, type v4, type wrapper } from 'bsmap';
import { isRecord, loadTag } from '../../utils.ts';
import type { IBeatmapAudio } from '../container.ts';
import { INFO_FILE_NAMES, type IMapArchive } from './archive.ts';
import {
   DEFAULT_MAP_PARSE_OPTIONS,
   checkedSchemaOptions,
   type IMapParseOptions,
   type SchemaErrorReporter,
} from './schemaCheck.ts';

function infoFileAt(zip: IMapArchive, path: string) {
   for (const filename of INFO_FILE_NAMES) {
      const file = zip.file(path + filename);
      if (file) return { file, filename };
   }
   return undefined;
}

function serializedInfoVersion(serializedInfo: unknown): string | undefined {
   if (!isRecord(serializedInfo)) return undefined;
   if (typeof serializedInfo.version === 'string') return serializedInfo.version;
   if (typeof serializedInfo._version === 'string') return serializedInfo._version;
   return undefined;
}

/**
 * Loads Info data and retains its version string from the same JSON parse.
 * @param zip Archive that contains the Info file.
 * @param path Archive directory prefix, including a trailing slash when nonempty.
 * @param parseOptions Controls schema validation during loading.
 * @returns Wrapped Info and its original version, which is undefined if no version string exists.
 * @throws If the Info file is missing, contains invalid JSON, or fails configured validation.
 */
export async function extractInfoWithVersion(
   zip: IMapArchive,
   path = '',
   parseOptions: IMapParseOptions = DEFAULT_MAP_PARSE_OPTIONS,
   onSchemaError?: SchemaErrorReporter,
): Promise<{
   readonly info: wrapper.IWrapInfo;
   readonly serializedInfoVersion: string | undefined;
}> {
   const logger = getLogger();
   const infoFile = infoFileAt(zip, path);
   if (!infoFile) {
      throw new Error("Couldn't find Info.dat");
   }
   logger?.tInfo(loadTag('extractInfo'), `loading info`);
   const serializedInfo = JSON.parse(infoFile.file.text());
   const infoVersion = serializedInfoVersion(serializedInfo);
   const info = loadInfo(serializedInfo, {
      schemaCheck: checkedSchemaOptions(
         'info',
         serializedInfo,
         parseOptions,
         onSchemaError && ((message) => onSchemaError(path + infoFile.filename, message)),
      ),
   });
   return { info, serializedInfoVersion: infoVersion };
}

export async function extractInfo(
   zip: IMapArchive,
   path = '',
   parseOptions: IMapParseOptions = DEFAULT_MAP_PARSE_OPTIONS,
): Promise<wrapper.IWrapInfo> {
   return (await extractInfoWithVersion(zip, path, parseOptions)).info;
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
      logger?.tInfo(loadTag('extractBPMInfo'), 'loading', info.audio.audioDataFilename);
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
   logger?.tInfo(loadTag('extractBPMInfo'), 'loading BPMInfo.dat');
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
