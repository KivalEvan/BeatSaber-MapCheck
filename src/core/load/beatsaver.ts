import { IMapDetail } from './beatsaverTypes';

function createAbortError(): DOMException {
   return new DOMException('The operation was aborted.', 'AbortError');
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
   return new Promise(function (resolve, reject) {
      const xhr = new XMLHttpRequest();
      let settled = false;

      const settle = (callback: () => void): void => {
         if (settled) {
            return;
         }
         settled = true;
         signal?.removeEventListener('abort', onAbort);
         callback();
      };
      const resolveOnce = (value: T): void => settle(() => resolve(value));
      const rejectOnce = (reason: unknown): void => settle(() => reject(reason));
      const onAbort = (): void => {
         xhr.abort();
         rejectOnce(createAbortError());
      };

      xhr.open('GET', url, true);
      xhr.responseType = 'json';
      xhr.timeout = 5000;

      const startTime = Date.now();
      xhr.onprogress = () => {
         xhr.timeout = 5000 + Date.now() - startTime;
      };

      xhr.onload = () => {
         if (xhr.status === 200) {
            resolveOnce(xhr.response);
         } else if (xhr.status === 404) {
            rejectOnce('Error 404: Map does not exist');
         } else if (xhr.status === 403) {
            rejectOnce('Error 403: Forbidden');
         } else {
            rejectOnce(`Error ${xhr.status}`);
         }
      };

      xhr.onerror = () => {
         rejectOnce('Error downloading');
      };

      xhr.ontimeout = () => {
         rejectOnce('Connection timeout');
      };

      xhr.onabort = () => {
         rejectOnce(createAbortError());
      };

      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) {
         onAbort();
         return;
      }
      xhr.send();
   });
}

export async function fetchMapFromId(id: string, signal?: AbortSignal): Promise<string> {
   const url = `https://api.beatsaver.com/maps/id/${id}`;
   const json = await fetchJson<IMapDetail>(url, signal);
   if (json?.versions.length) {
      return json.versions[json.versions.length - 1].downloadURL;
   }
   throw new Error('could not find map download link');
}

export async function fetchMapFromHash(hash: string, signal?: AbortSignal): Promise<string> {
   const url = `https://api.beatsaver.com/maps/hash/${hash}`;
   const json = await fetchJson<IMapDetail>(url, signal);
   if (json?.versions.length) {
      return json.versions[json.versions.length - 1].downloadURL;
   }
   throw new Error('could not find map download link');
}
