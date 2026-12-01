import { fetchMapFromHash, fetchMapFromId } from './beatsaver.ts';
import { assertArchiveSize } from '../../beatmap/loading/resourceLimits.ts';
import { sanitizeBeatSaverId, sanitizeUrl } from '../../utils/web.ts';
import type { MapSource } from './contracts.ts';
import { downloadArchive, type IDownloadProgress } from './downloadArchive.ts';

export interface IResolvedMapSource {
   readonly archive: ArrayBuffer;
   readonly mapLink?: string;
   readonly mapId?: string;
}

export type MapSourceResolver = (
   source: MapSource,
   signal: AbortSignal,
   onProgress: (progress: IDownloadProgress) => void,
) => Promise<IResolvedMapSource>;

function validateHash(input: string): string {
   const hash = input.trim();
   if (!/^[0-9a-f]+$/i.test(hash)) throw new Error('invalid hash');
   return hash;
}

export const resolveMapSource: MapSourceResolver = async (source, signal, onProgress) => {
   switch (source.kind) {
      case 'arrayBuffer':
         assertArchiveSize(source.archive.byteLength);
         return { archive: source.archive };
      case 'file':
         if (signal.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
         if (!source.file.name.endsWith('.zip') && !source.file.name.endsWith('.bsl')) {
            throw new Error('Unsupported file format, please enter zip file');
         }
         assertArchiveSize(source.file.size);
         return { archive: await source.file.arrayBuffer() };
      case 'id': {
         const id = sanitizeBeatSaverId(source.id);
         const url = sanitizeUrl(await fetchMapFromId(id, signal));
         return {
            archive: await downloadArchive(url, signal, onProgress),
            mapLink: `https://beatsaver.com/maps/${id}`,
            mapId: id,
         };
      }
      case 'hash': {
         const url = sanitizeUrl(await fetchMapFromHash(validateHash(source.hash), signal));
         return { archive: await downloadArchive(url, signal, onProgress) };
      }
      case 'url': {
         const url = sanitizeUrl(source.url);
         const id = url.match(
            /^(https?:\/\/)?(www\.)?beatsaver\.com\/maps\/([0-9a-f]{1,6})(?=[/?#]|$)/i,
         )?.[3];
         if (id) return resolveMapSource({ kind: 'id', id }, signal, onProgress);
         return {
            archive: await downloadArchive(`https://cors.bsmg.dev/${url}`, signal, onProgress),
            mapLink: url,
         };
      }
   }
};
