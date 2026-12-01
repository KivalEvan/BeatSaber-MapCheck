import type { IContributorImage, IContributorImageUrl } from '../../beatmap/contributor.ts';
import type { IImageData } from '../../beatmap/image.ts';

export interface IMediaSnapshot {
   readonly audioUrl?: string;
   readonly audioDecoded: boolean;
   readonly coverUrl?: string;
   readonly cover?: { readonly width: number; readonly height: number };
   readonly duration?: number;
}

export type MediaChangeListener = (snapshot: IMediaSnapshot) => void;

export class MediaResource {
   private audioUrl: string | undefined;
   private coverUrl: string | undefined;
   private readonly contributorUrls = new Set<string>();
   private cover: { readonly width: number; readonly height: number } | undefined;
   private duration: number | undefined;
   private audioDecoded = false;
   private context: AudioContext | undefined;
   private closePromise: Promise<void> | undefined;
   private disposed = false;

   constructor(private readonly onChange?: MediaChangeListener) {}

   snapshot(): IMediaSnapshot {
      return Object.freeze({
         ...(this.audioUrl === undefined ? {} : { audioUrl: this.audioUrl }),
         audioDecoded: this.audioDecoded,
         ...(this.coverUrl === undefined ? {} : { coverUrl: this.coverUrl }),
         ...(this.cover === undefined ? {} : { cover: this.cover }),
         ...(this.duration === undefined ? {} : { duration: this.duration }),
      });
   }

   async setCover(image: IImageData | undefined, signal: AbortSignal): Promise<void> {
      if (this.disposed || image === undefined) return;
      this.revokeCoverUrl();
      this.coverUrl = this.createImageUrl(image);
      this.cover = undefined;
      this.publish();
      const dimensions = await this.decodeCover(this.coverUrl, signal);
      if (this.disposed || signal.aborted) return;
      if (dimensions === undefined) this.revokeCoverUrl();
      else this.cover = Object.freeze(dimensions);
      this.publish();
   }

   setContributors(contributors: readonly IContributorImage[]): readonly IContributorImageUrl[] {
      if (this.disposed) return [];
      this.revokeContributorUrls();
      return Object.freeze(
         contributors.map((contributor) => {
            const { _image, ...metadata } = contributor;
            const _imageUrl = _image ? this.createImageUrl(_image) : null;
            if (_imageUrl) this.contributorUrls.add(_imageUrl);
            return Object.freeze({ ...metadata, _imageUrl });
         }),
      );
   }

   async setAudio(audio: ArrayBuffer, signal: AbortSignal): Promise<number | null> {
      if (this.disposed || signal.aborted) return null;
      this.revokeAudioUrl();
      this.audioDecoded = false;
      this.audioUrl = URL.createObjectURL(new Blob([audio], { type: 'audio/ogg' }));
      this.publish();
      try {
         this.context = new AudioContext();
         // The worker transfers this buffer, and the playback Blob already owns its bytes.
         const decoded = await this.context.decodeAudioData(audio);
         if (this.disposed || signal.aborted) return null;
         this.duration = decoded.duration;
         this.audioDecoded = true;
         this.publish();
         return decoded.duration;
      } catch {
         return null;
      } finally {
         await this.closeContext();
      }
   }

   async dispose(): Promise<void> {
      if (this.disposed) return;
      this.disposed = true;
      this.revokeCoverUrl();
      this.revokeContributorUrls();
      this.revokeAudioUrl();
      await this.closeContext();
   }

   private publish(): void {
      if (!this.disposed) this.onChange?.(this.snapshot());
   }

   private revokeAudioUrl(): void {
      if (!this.audioUrl) return;
      URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = undefined;
   }

   private createImageUrl(image: IImageData): string {
      return URL.createObjectURL(new Blob([image.data], { type: image.mimeType }));
   }

   private revokeCoverUrl(): void {
      if (!this.coverUrl) return;
      URL.revokeObjectURL(this.coverUrl);
      this.coverUrl = undefined;
   }

   private revokeContributorUrls(): void {
      for (const url of this.contributorUrls) URL.revokeObjectURL(url);
      this.contributorUrls.clear();
   }

   private closeContext(): Promise<void> {
      if (!this.context) return Promise.resolve();
      if (!this.closePromise) {
         try {
            this.closePromise = this.context.close().catch(() => undefined);
         } catch {
            this.closePromise = Promise.resolve();
         }
      }
      return this.closePromise;
   }

   private decodeCover(
      source: string,
      signal: AbortSignal,
   ): Promise<{ readonly width: number; readonly height: number } | undefined> {
      return new Promise((resolve) => {
         const image = new Image();
         let settled = false;
         const settle = (
            value: { readonly width: number; readonly height: number } | undefined,
         ) => {
            if (settled) return;
            settled = true;
            signal.removeEventListener('abort', onAbort);
            image.onload = null;
            image.onerror = null;
            resolve(value);
         };
         const onAbort = (): void => settle(undefined);
         image.onload = () =>
            settle({
               width: image.naturalWidth || image.width,
               height: image.naturalHeight || image.height,
            });
         image.onerror = () => settle(undefined);
         signal.addEventListener('abort', onAbort, { once: true });
         if (signal.aborted) onAbort();
         else image.src = source;
      });
   }
}
