import { requestMapJson } from './downloadArchive.ts';

function mapVersions(response: unknown): readonly unknown[] {
   if (
      response &&
      typeof response === 'object' &&
      'versions' in response &&
      Array.isArray(response.versions)
   ) {
      return response.versions;
   }
   throw new Error('BeatSaver returned an invalid map response.');
}

function downloadUrl(version: unknown): string {
   if (
      version &&
      typeof version === 'object' &&
      'downloadURL' in version &&
      typeof version.downloadURL === 'string' &&
      version.downloadURL.trim()
   ) {
      return version.downloadURL;
   }
   throw new Error('could not find map download link');
}

export function isBeatSaverHash(input: string): boolean {
   return /^[0-9a-f]{40}$/i.test(input);
}

export async function fetchMapFromId(id: string, signal?: AbortSignal): Promise<string> {
   const response = await requestMapJson(
      `https://api.beatsaver.com/maps/id/${id}`,
      signal,
   );
   return downloadUrl(mapVersions(response).at(-1));
}

export async function fetchMapFromHash(hash: string, signal?: AbortSignal): Promise<string> {
   const normalized = hash.trim().toLowerCase();
   if (!isBeatSaverHash(normalized)) throw new Error('invalid hash');
   const response = await requestMapJson(
      `https://api.beatsaver.com/maps/hash/${normalized}`,
      signal,
   );
   const version = mapVersions(response).find(
      (value) =>
         value &&
         typeof value === 'object' &&
         'hash' in value &&
         typeof value.hash === 'string' &&
         value.hash.toLowerCase() === normalized,
   );
   return downloadUrl(version);
}
