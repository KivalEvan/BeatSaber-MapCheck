import { strFromU8 } from 'fflate';
import { Inflate, Z_BUF_ERROR, type ZStream } from 'pako';
import {
   readArchiveDirectory,
   validateArchiveLayout,
   type IArchiveEntryRange,
} from './archiveLayout.ts';
import { scanJsonStructure } from './jsonStructure.ts';
import { ARCHIVE_LIMITS, assertArchiveSize } from './resourceLimits.ts';

export interface IArchiveFile {
   text(): string;
   arrayBuffer(): ArrayBuffer;
}

export interface IArchiveOptions {
   /**
    * Enables extracted-file CRC verification and JSON value-count/nesting scans.
    * Defaults to false; byte-size, layout, path, entry-count, and expansion-ratio
    * checks remain enabled. Captured when the archive is loaded.
    */
   readonly safetyChecks?: boolean;
}

export type ArchiveResourceKind = 'audio' | 'image' | 'json' | 'other';

export interface IArchiveResource {
   readonly path: string;
   readonly kind: ArchiveResourceKind;
}

export interface IMapArchive {
   readonly paths: readonly string[];
   /** Selects resources for extraction. Throws if a path has a different selected kind. */
   extract(resources: Iterable<IArchiveResource>): void;
   /** Returns a file without changing its selected kind; unselected files use `other`. */
   file(path: string): IArchiveFile | undefined;
}

interface IExtractedArchiveEntry {
   readonly data: Uint8Array;
   readonly kind: ArchiveResourceKind;
   text?: string;
   jsonScanned?: true;
}

const UNZIP_INPUT_CHUNK_SIZE = 64 * 1024;
// Check expanded data in bounded blocks, independent of its compression ratio.
const UNZIP_OUTPUT_CHUNK_SIZE = 64 * 1024;
const AUDIO_BUFFER_MIN_SIZE = 512 * 1024;
const AUDIO_BUFFER_MAX_EXPANSION = 9 / 8;

let crcSlices: Uint32Array | undefined;

function createCrcSlices(): Uint32Array {
   const tables = new Uint32Array(8 * 256);
   for (let index = 0; index < 256; index++) {
      let crc = index;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      tables[index] = crc >>> 0;
   }
   for (let index = 256; index < tables.length; index++) {
      const crc = tables[index - 256]!;
      tables[index] = (crc >>> 8) ^ tables[crc & 255]!;
   }
   return tables;
}

function updateCrc(crc: number, chunk: Uint8Array): number {
   const tables = (crcSlices ??= createCrcSlices());
   const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
   let index = 0;
   // Slicing by eight removes the byte-by-byte dependency without changing the CRC.
   for (; index + 8 <= chunk.length; index += 8) {
      crc ^= view.getUint32(index, true);
      const next = view.getUint32(index + 4, true);
      crc =
         tables[1792 + (crc & 255)]! ^
         tables[1536 + ((crc >>> 8) & 255)]! ^
         tables[1280 + ((crc >>> 16) & 255)]! ^
         tables[1024 + (crc >>> 24)]! ^
         tables[768 + (next & 255)]! ^
         tables[512 + ((next >>> 8) & 255)]! ^
         tables[256 + ((next >>> 16) & 255)]! ^
         tables[next >>> 24]!;
   }
   for (; index < chunk.length; index++) {
      crc = (crc >>> 8) ^ tables[(crc ^ chunk[index]!) & 255]!;
   }
   return crc;
}

function assertInflateBoundary(inflate: Inflate, remaining: number, final: boolean): void {
   if ((inflate.ended && (!final || remaining !== 0)) || (final && !inflate.ended)) {
      throw new Error('Archive contains invalid compressed data boundaries.');
   }
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
   return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function isSafePath(name: string): boolean {
   return (
      name.length > 0 &&
      name.length <= ARCHIVE_LIMITS.pathLength &&
      !name.includes('\0') &&
      !name.includes('\\') &&
      !name.startsWith('/') &&
      !/^[a-z]:\//i.test(name) &&
      !name
         .split('/')
         .some((segment) => ['.', '..', '__proto__', 'prototype', 'constructor'].includes(segment))
   );
}

function assertResourceSize(kind: ArchiveResourceKind, size: number): void {
   if (kind === 'json' && size > ARCHIVE_LIMITS.jsonFile) {
      throw new Error('JSON/DAT file exceeds the 64 MiB limit.');
   }
   if (kind === 'image' && size > ARCHIVE_LIMITS.imageFile) {
      throw new Error('Image file exceeds the 32 MiB limit.');
   }
   if (kind === 'audio' && size > ARCHIVE_LIMITS.audioFile) {
      throw new Error('Audio file exceeds the 64 MiB limit.');
   }
   if (kind === 'other' && size > ARCHIVE_LIMITS.otherFile) {
      throw new Error('Selected file exceeds the 64 MiB limit.');
   }
}

function addSize(total: number, size: number, limit: number, message: string): number {
   if (!Number.isSafeInteger(size) || size < 0 || total > limit - size) {
      throw new Error(message);
   }
   return total + size;
}

function addExpandedSize(total: number, size: number): number {
   return addSize(
      total,
      size,
      ARCHIVE_LIMITS.expanded,
      'Archive exceeds the 256 MiB expanded-size limit.',
   );
}

function addJsonSize(total: number, size: number): number {
   return addSize(
      total,
      size,
      ARCHIVE_LIMITS.jsonTotal,
      'JSON/DAT files exceed the 192 MiB total limit.',
   );
}

function toError(error: unknown, message: string): Error {
   return error instanceof Error ? error : new Error(message);
}

export const INFO_FILE_NAMES = ['Info.dat', 'info.dat', 'Info.json', 'info.json'] as const;

export function isInfoFile(path: string): boolean {
   const segments = path.split('/');
   return segments.length <= 2 && INFO_FILE_NAMES.some((filename) => filename === segments.at(-1));
}

/** Loads an archive with optional CRC and JSON structure checks, disabled by default. */
export function loadArchive(data: ArrayBuffer, options: IArchiveOptions = {}): IMapArchive {
   const safetyChecks = options.safetyChecks ?? false;
   assertArchiveSize(data.byteLength);
   const source = new Uint8Array(data);
   const directory = readArchiveDirectory(source);
   const metadata = new Map<string, (typeof directory.entries)[number]>();
   let ranges: ReadonlyMap<string, IArchiveEntryRange> | undefined;
   let declaredCompressedSize = 0;
   let declaredExpandedSize = 0;

   for (const entry of directory.entries) {
      if (!isSafePath(entry.name)) {
         throw new Error('Archive contains an unsafe file name.');
      }
      if (
         !Number.isSafeInteger(entry.compressedSize) ||
         !Number.isSafeInteger(entry.originalSize) ||
         entry.compressedSize < 0 ||
         entry.originalSize < 0
      ) {
         throw new Error('Archive contains invalid file metadata.');
      }
      if (metadata.has(entry.name)) {
         throw new Error('Archive contains duplicate file names.');
      }
      if (metadata.size >= ARCHIVE_LIMITS.entries) {
         throw new Error('Archive exceeds the 256 entry limit.');
      }

      declaredCompressedSize = addSize(
         declaredCompressedSize,
         entry.compressedSize,
         source.byteLength,
         'Archive contains invalid file metadata.',
      );
      declaredExpandedSize = addExpandedSize(declaredExpandedSize, entry.originalSize);
      if (
         entry.originalSize > entry.compressedSize * ARCHIVE_LIMITS.expansionRatio ||
         (declaredCompressedSize === 0
            ? declaredExpandedSize > 0
            : declaredExpandedSize > declaredCompressedSize * ARCHIVE_LIMITS.expansionRatio)
      ) {
         throw new Error('Archive exceeds the 50x expansion-ratio limit.');
      }

      metadata.set(entry.name, entry);
   }

   const paths = [...metadata.keys()];
   const entries = new Map<string, IExtractedArchiveEntry>();
   let extractedSize = 0;
   let extractedJsonSize = 0;
   let scannedJsonValueCount = 0;

   const assertSelectedMetadata = (requested: ReadonlyMap<string, ArchiveResourceKind>): void => {
      let selectedSize = extractedSize;
      let selectedJsonSize = extractedJsonSize;
      for (const [path, kind] of requested) {
         const entry = metadata.get(path);
         if (!entry || entries.has(path)) continue;
         assertResourceSize(kind, entry.originalSize);
         selectedSize = addExpandedSize(selectedSize, entry.originalSize);
         if (kind === 'json') {
            selectedJsonSize = addJsonSize(selectedJsonSize, entry.originalSize);
         }
      }
   };

   const extract = (resources: Iterable<IArchiveResource>): void => {
      const requested = new Map<string, ArchiveResourceKind>();
      for (const resource of resources) {
         if (!metadata.has(resource.path)) continue;
         const cached = entries.get(resource.path);
         const existingKind = cached?.kind ?? requested.get(resource.path);
         if (existingKind && existingKind !== resource.kind) {
            throw new Error('Archive resource has conflicting kinds.');
         }
         if (cached) continue;
         requested.set(resource.path, resource.kind);
      }
      if (!requested.size) return;
      assertSelectedMetadata(requested);
      ranges ??= validateArchiveLayout(source, directory, isSafePath);

      const staged = new Map<string, IExtractedArchiveEntry>();
      let actualSize = extractedSize;
      let actualJsonSize = extractedJsonSize;
      try {
         for (const [path, kind] of requested) {
            const entry = ranges.get(path)!;
            // Large audio normally expands little. Its prechecked length is close to the
            // actual compressed bytes, so avoid retaining another full set of output blocks.
            const audioBuffer =
               kind === 'audio' &&
               entry.compression === 8 &&
               entry.originalSize >= AUDIO_BUFFER_MIN_SIZE &&
               entry.originalSize <= entry.compressedSize * AUDIO_BUFFER_MAX_EXPANSION
                  ? new Uint8Array(entry.originalSize)
                  : undefined;
            const chunks: Uint8Array[] = [];
            let entrySize = 0;
            let crc = -1;
            const ondata = (chunk: Uint8Array): void => {
               entrySize = addExpandedSize(entrySize, chunk.byteLength);
               assertResourceSize(kind, entrySize);
               actualSize = addExpandedSize(actualSize, chunk.byteLength);
               if (kind === 'json') {
                  actualJsonSize = addJsonSize(actualJsonSize, chunk.byteLength);
               }
               if (entrySize > entry.compressedSize * ARCHIVE_LIMITS.expansionRatio) {
                  throw new Error('Archive entry exceeds the 50x expansion-ratio limit.');
               }
               if (actualSize > source.byteLength * ARCHIVE_LIMITS.expansionRatio) {
                  throw new Error('Archive exceeds the 50x expansion-ratio limit.');
               }
               if (safetyChecks) crc = updateCrc(crc, chunk);
               if (!audioBuffer) chunks.push(chunk);
               else if (entrySize <= audioBuffer.length) {
                  audioBuffer.set(chunk, entrySize - chunk.byteLength);
               }
            };
            if (entry.compression !== 0 && entry.compression !== 8) {
               throw new Error(`Unknown archive compression type ${entry.compression}.`);
            }
            let stream: ZStream | undefined;
            const inflate =
               entry.compression === 8
                  ? new Inflate({ raw: true, chunkSize: UNZIP_OUTPUT_CHUNK_SIZE })
                  : undefined;
            if (inflate) {
               inflate.onData = ondata;
               inflate.onStart = (state) => {
                  stream = state;
               };
            }
            // Declared budgets already cover a stored entry whose byte counts agree.
            // Keep bounded accounting for mismatched lengths and inflated output.
            const inputSize =
               !inflate && entry.compressedSize === entry.originalSize
                  ? entry.originalSize
                  : UNZIP_INPUT_CHUNK_SIZE;
            let offset = entry.dataStart;
            do {
               const end = Math.min(offset + inputSize, entry.dataEnd);
               const final = end === entry.dataEnd;
               const chunk = source.subarray(offset, end);
               if (inflate) {
                  if (!inflate.push(chunk, final)) {
                     throw new Error(
                        inflate.err === Z_BUF_ERROR
                           ? 'unexpected EOF'
                           : inflate.msg || 'Archive extraction failed.',
                     );
                  }
                  assertInflateBoundary(inflate, stream!.avail_in, final);
               } else {
                  ondata(chunk);
               }
               offset = end;
            } while (offset < entry.dataEnd);
            if (
               entrySize !== entry.originalSize ||
               (safetyChecks && (crc ^ -1) >>> 0 !== entry.crc)
            ) {
               throw new Error('Archive contains invalid file metadata.');
            }
            const output = audioBuffer ?? new Uint8Array(entrySize);
            let outputOffset = 0;
            for (const current of chunks) {
               output.set(current, outputOffset);
               outputOffset += current.byteLength;
            }
            staged.set(path, { data: output, kind });
         }
      } catch (streamError) {
         throw toError(streamError, 'Archive extraction failed.');
      }
      for (const [path, entry] of staged) {
         entries.set(path, entry);
      }
      extractedSize = actualSize;
      extractedJsonSize = actualJsonSize;
   };

   extract(paths.filter(isInfoFile).map((path) => ({ path, kind: 'json' })));
   return {
      paths,
      extract,
      file(path) {
         if (!entries.has(path)) {
            extract([{ path, kind: isInfoFile(path) ? 'json' : 'other' }]);
         }
         const entry = entries.get(path);
         if (!entry) return undefined;
         return {
            text: () => {
               const text = entry.text ?? strFromU8(entry.data);
               if (safetyChecks && entry.kind === 'json' && !entry.jsonScanned) {
                  const structure = scanJsonStructure(text, {
                     fileValueLimit: ARCHIVE_LIMITS.jsonValuesFile,
                     totalValueLimit: ARCHIVE_LIMITS.jsonValuesTotal,
                     previousValueCount: scannedJsonValueCount,
                     nestingLimit: ARCHIVE_LIMITS.jsonNesting,
                  });
                  scannedJsonValueCount += structure.valueCount;
                  entry.jsonScanned = true;
               }
               entry.text ??= text;
               return text;
            },
            arrayBuffer: () => toArrayBuffer(entry.data),
         };
      },
   };
}
