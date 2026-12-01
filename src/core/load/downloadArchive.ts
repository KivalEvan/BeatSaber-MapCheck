import { ARCHIVE_LIMITS, assertArchiveSize } from '../../beatmap/loading/resourceLimits.ts';

export interface IDownloadProgress {
   readonly loaded: number;
   readonly total: number;
}

const REQUEST_TIMEOUT_MS = 5_000;

function requestMapData<T>(
   url: string,
   responseType: 'arraybuffer' | 'json',
   signal?: AbortSignal,
   onProgress?: (progress: IDownloadProgress) => void,
): Promise<T> {
   const archive = responseType === 'arraybuffer';
   return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const settle = (complete: () => void): void => {
         if (settled) return;
         settled = true;
         signal?.removeEventListener('abort', abort);
         complete();
      };
      const fail = (reason: unknown) => settle(() => reject(reason));
      const abortError = () => fail(new DOMException('The operation was aborted.', 'AbortError'));
      const abort = (): void => {
         xhr.abort();
         abortError();
      };

      xhr.open('GET', url, true);
      xhr.responseType = responseType;
      xhr.timeout = REQUEST_TIMEOUT_MS;
      let lastProgressAt = Date.now();
      xhr.onprogress = (event) => {
         if (settled) return;
         if (
            archive &&
            (event.loaded > ARCHIVE_LIMITS.compressed ||
               (event.lengthComputable && event.total > ARCHIVE_LIMITS.compressed))
         ) {
            fail(new Error('Map archive exceeds the 64 MiB limit.'));
            xhr.abort();
            return;
         }
         if (archive) {
            xhr.timeout += Date.now() - lastProgressAt;
            lastProgressAt = Date.now();
         } else {
            xhr.timeout = REQUEST_TIMEOUT_MS + Date.now() - lastProgressAt;
         }
         onProgress?.({ loaded: event.loaded, total: event.total });
      };
      xhr.onload = () => {
         if (xhr.status === 200) {
            try {
               if (archive) assertArchiveSize(xhr.response.byteLength);
               settle(() => resolve(xhr.response));
            } catch (error) {
               fail(error);
            }
         } else if (xhr.status === 404) {
            fail(archive ? 'Error 404: Map/link does not exist' : 'Error 404: Map does not exist');
         } else if (xhr.status === 403) fail('Error 403: Forbidden');
         else fail(`Error ${xhr.status}`);
      };
      xhr.onerror = () => fail('Error downloading');
      xhr.ontimeout = () => fail('Connection timeout');
      xhr.onabort = abortError;
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
      else xhr.send();
   });
}

export async function requestMapJson<T = unknown>(url: string, signal?: AbortSignal): Promise<T> {
   return requestMapData(url, 'json', signal);
}

export async function downloadArchive(
   url: string,
   signal?: AbortSignal,
   onProgress?: (progress: IDownloadProgress) => void,
): Promise<ArrayBuffer> {
   return requestMapData(url, 'arraybuffer', signal, onProgress);
}
