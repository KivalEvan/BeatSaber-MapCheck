import { BEATMAP_SCHEMA_ERROR } from '../beatmap/loading/schemaError.ts';
import type { IAppError } from '../core/load/contracts.ts';

export function loadErrorMessage(error: IAppError, target: 'file' | 'map'): string {
   const { message } = error;
   const sentence = /[.!?]$/.test(message) ? message : `${message}.`;
   if (error.code === BEATMAP_SCHEMA_ERROR) return sentence;
   if (/^invalid url$/i.test(message))
      return 'Invalid URL. Enter a BeatSaver URL, map ID, hash, or !bsr command.';
   if (/unsupported file format/i.test(message))
      return 'Unsupported file format. Choose a ZIP or BSL file.';
   const retry =
      target === 'file' ? 'Choose another ZIP or BSL file.' : 'Check the map source and try again.';
   return `${sentence} ${retry}`;
}
