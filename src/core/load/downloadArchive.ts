import { assertArchiveSize } from '../../beatmap/loading/resourceLimits.ts';
import { createAbortError } from '../../utils.ts';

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
      const rejectAsAborted = () => fail(createAbortError());
      const abort = (): void => {
         xhr.abort();
         rejectAsAborted();
      };

      xhr.open('GET', url, true);
      xhr.responseType = responseType;
      xhr.timeout = REQUEST_TIMEOUT_MS;
      let lastProgressAt = Date.now();
      xhr.onprogress = (event) => {
         if (settled) return;
         if (archive) {
            const size = event.lengthComputable
               ? Math.max(event.loaded, event.total)
               : event.loaded;
            try {
               assertArchiveSize(size);
            } catch (error) {
               fail(error);
               xhr.abort();
               return;
            }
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
      xhr.onabort = rejectAsAborted;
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
