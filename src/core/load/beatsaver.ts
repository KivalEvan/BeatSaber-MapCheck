import { requestMapJson } from './downloadArchive.ts';

interface IBeatSaverMap {
   readonly versions: readonly { readonly downloadURL: string }[];
}

export async function fetchMapFromId(id: string, signal?: AbortSignal): Promise<string> {
   const url = `https://api.beatsaver.com/maps/id/${id}`;
   const json = await requestMapJson<IBeatSaverMap>(url, signal);
   if (json?.versions.length) {
      return json.versions[json.versions.length - 1].downloadURL;
   }
   throw new Error('could not find map download link');
}

export async function fetchMapFromHash(hash: string, signal?: AbortSignal): Promise<string> {
   const url = `https://api.beatsaver.com/maps/hash/${hash}`;
   const json = await requestMapJson<IBeatSaverMap>(url, signal);
   if (json?.versions.length) {
      return json.versions[json.versions.length - 1].downloadURL;
   }
   throw new Error('could not find map download link');
}
