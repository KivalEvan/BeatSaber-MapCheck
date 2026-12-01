import { ARCHIVE_LIMITS, assertArchiveSize } from '../../beatmap/loading/resourceLimits.ts';

export interface IDownloadProgress {
   readonly loaded: number;
   readonly total: number;
}

function createAbortError(): DOMException {
   return new DOMException('The operation was aborted.', 'AbortError');
}

export async function downloadArchive(
   url: string,
   signal?: AbortSignal,
   onProgress?: (progress: IDownloadProgress) => void,
): Promise<ArrayBuffer> {
   return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const settle = (callback: () => void): void => {
         if (settled) return;
         settled = true;
         signal?.removeEventListener('abort', onAbort);
         callback();
      };
      const onAbort = (): void => {
         xhr.abort();
         settle(() => reject(createAbortError()));
      };

      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.timeout = 5000;
      let startTime = Date.now();
      const rejectOversizedArchive = (): void => {
         settle(() => reject(new Error('Map archive exceeds the 64 MiB limit.')));
         xhr.abort();
      };
      xhr.onprogress = (event) => {
         if (settled) return;
         if (
            event.loaded > ARCHIVE_LIMITS.compressed ||
            (event.lengthComputable && event.total > ARCHIVE_LIMITS.compressed)
         ) {
            rejectOversizedArchive();
            return;
         }
         xhr.timeout += Date.now() - startTime;
         startTime = Date.now();
         onProgress?.({ loaded: event.loaded, total: event.total });
      };
      xhr.onload = () => {
         if (xhr.status === 200) {
            try {
               assertArchiveSize(xhr.response.byteLength);
               settle(() => resolve(xhr.response));
            } catch (error) {
               settle(() => reject(error));
            }
         } else if (xhr.status === 404) settle(() => reject('Error 404: Map/link does not exist'));
         else if (xhr.status === 403) settle(() => reject('Error 403: Forbidden'));
         else settle(() => reject(`Error ${xhr.status}`));
      };
      xhr.onerror = () => settle(() => reject('Error downloading'));
      xhr.ontimeout = () => settle(() => reject('Connection timeout'));
      xhr.onabort = () => settle(() => reject(createAbortError()));
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
      else xhr.send();
   });
}
