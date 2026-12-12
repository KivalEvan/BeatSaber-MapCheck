import { ARCHIVE_LIMITS } from './resourceLimits.ts';

interface IZipEntry {
   readonly name: string;
   readonly nameBytes: Uint8Array;
   readonly flags: number;
   readonly compression: number;
   readonly crc: number;
   readonly compressedSize: number;
   readonly originalSize: number;
   readonly localOffset: number;
   readonly zip64: boolean;
}

interface IZipDirectory {
   readonly entries: readonly IZipEntry[];
   readonly offset: number;
}

export interface IArchiveEntryRange extends IZipEntry {
   readonly dataStart: number;
   readonly dataEnd: number;
}

const UINT32_MAX = 0xffffffff;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const UTF8_NAME_FLAG = 1 << 11;
const NAME_DECODE_CHUNK = 16_384;
const utf8 = new TextDecoder();

function decodeEntryName(bytes: Uint8Array, flags: number): string {
   if (flags & UTF8_NAME_FLAG) return utf8.decode(bytes);
   // Unflagged names historically map each byte directly to a code point.
   // TextDecoder('latin1') would reinterpret bytes 0x80–0x9f as Windows-1252.
   let name = '';
   // ZIP names can exceed the argument limit before path validation.
   for (let start = 0; start < bytes.length; start += NAME_DECODE_CHUNK) {
      name += String.fromCharCode(...bytes.subarray(start, start + NAME_DECODE_CHUNK));
   }
   return name;
}

function invalidMetadata(): never {
   throw new Error('Archive contains invalid file metadata.');
}

class ZipReader {
   private readonly view: DataView;

   constructor(readonly source: Uint8Array) {
      this.view = new DataView(source.buffer, source.byteOffset, source.byteLength);
   }

   end(offset: number, length: number, limit = this.source.length): number {
      if (!Number.isSafeInteger(offset) || offset < 0 || length < 0 || offset > limit - length) {
         invalidMetadata();
      }
      return offset + length;
   }

   u16(offset: number): number {
      this.end(offset, 2);
      return this.view.getUint16(offset, true);
   }

   u32(offset: number): number {
      this.end(offset, 4);
      return this.view.getUint32(offset, true);
   }

   u64(offset: number): number {
      const value = this.u32(offset) + this.u32(offset + 4) * 0x100000000;
      if (!Number.isSafeInteger(value)) invalidMetadata();
      return value;
   }

   zip64Extra(offset: number, length: number): { offset: number; end: number } | undefined {
      const end = this.end(offset, length);
      let zip64: { offset: number; end: number } | undefined;
      while (offset < end) {
         this.end(offset, 4, end);
         const fieldEnd = this.end(offset + 4, this.u16(offset + 2), end);
         if (this.u16(offset) === 1) {
            if (zip64) invalidMetadata();
            zip64 = { offset: offset + 4, end: fieldEnd };
         }
         offset = fieldEnd;
      }
      return zip64;
   }

   sizes(offset: number, length: number, values: readonly number[]): number[] {
      const extra = this.zip64Extra(offset, length);
      let cursor = extra?.offset ?? 0;
      return values.map((value, index) => {
         if (value !== UINT32_MAX) return value;
         if (!extra) invalidMetadata();
         // The fourth central-directory field is the 32-bit start disk number.
         const width = index === 3 ? 4 : 8;
         this.end(cursor, width, extra.end);
         const resolved = width === 4 ? this.u32(cursor) : this.u64(cursor);
         cursor += width;
         return resolved;
      });
   }
}

/** Reads only central metadata. Local records are checked before any selected extraction. */
export function readArchiveDirectory(source: Uint8Array): IZipDirectory {
   const reader = new ZipReader(source);
   let end = source.length - 22;
   const minimum = Math.max(0, end - 0xffff);
   for (; end >= minimum; end--) {
      if (reader.u32(end) === 0x06054b50 && end + 22 + reader.u16(end + 20) === source.length) {
         break;
      }
   }
   if (end < minimum) invalidMetadata();
   if (reader.u16(end + 4) !== 0 || reader.u16(end + 6) !== 0) invalidMetadata();
   let count = reader.u16(end + 10);
   let size = reader.u32(end + 12);
   let offset = reader.u32(end + 16);
   let directoryEnd = end;
   if (reader.u16(end + 8) !== count) invalidMetadata();

   if (end >= 20 && reader.u32(end - 20) === 0x07064b50) {
      const locator = end - 20;
      if (reader.u32(locator + 4) !== 0 || reader.u32(locator + 16) !== 1) invalidMetadata();
      const zip64End = reader.u64(locator + 8);
      reader.end(zip64End, 56, locator);
      if (reader.u32(zip64End) !== 0x06064b50) invalidMetadata();
      const recordSize = reader.u64(zip64End + 4);
      if (recordSize < 44 || reader.end(zip64End + 12, recordSize, locator) !== locator) {
         invalidMetadata();
      }
      if (reader.u32(zip64End + 16) !== 0 || reader.u32(zip64End + 20) !== 0) invalidMetadata();
      const zip64Count = reader.u64(zip64End + 32);
      const zip64Size = reader.u64(zip64End + 40);
      const zip64Offset = reader.u64(zip64End + 48);
      if (
         reader.u64(zip64End + 24) !== zip64Count ||
         (count !== 0xffff && count !== zip64Count) ||
         (size !== UINT32_MAX && size !== zip64Size) ||
         (offset !== UINT32_MAX && offset !== zip64Offset)
      ) {
         invalidMetadata();
      }
      count = zip64Count;
      size = zip64Size;
      offset = zip64Offset;
      directoryEnd = zip64End;
   }
   if (count > ARCHIVE_LIMITS.entries) throw new Error('Archive exceeds the 256 entry limit.');
   if (reader.end(offset, size, directoryEnd) !== directoryEnd) invalidMetadata();

   const entries: IZipEntry[] = [];
   let cursor = offset;
   for (let index = 0; index < count; index++) {
      reader.end(cursor, 46, directoryEnd);
      if (reader.u32(cursor) !== 0x02014b50) invalidMetadata();
      const flags = reader.u16(cursor + 8);
      const nameLength = reader.u16(cursor + 28);
      const extraLength = reader.u16(cursor + 30);
      const nameEnd = reader.end(cursor + 46, nameLength, directoryEnd);
      const extraEnd = reader.end(nameEnd, extraLength, directoryEnd);
      const next = reader.end(extraEnd, reader.u16(cursor + 32), directoryEnd);
      const startDisk = reader.u16(cursor + 34);
      const original32 = reader.u32(cursor + 24);
      const compressed32 = reader.u32(cursor + 20);
      const [originalSize, compressedSize, localOffset, disk] = reader.sizes(nameEnd, extraLength, [
         original32,
         compressed32,
         reader.u32(cursor + 42),
         startDisk === 0xffff ? UINT32_MAX : startDisk,
      ]);
      if (disk !== 0 || flags & (1 | 64 | 8192)) invalidMetadata();
      const nameBytes = source.subarray(cursor + 46, nameEnd);
      entries.push({
         name: decodeEntryName(nameBytes, flags),
         nameBytes,
         flags,
         compression: reader.u16(cursor + 10),
         crc: reader.u32(cursor + 16),
         originalSize: originalSize!,
         compressedSize: compressedSize!,
         localOffset: localOffset!,
         zip64: original32 === UINT32_MAX || compressed32 === UINT32_MAX,
      });
      cursor = next;
   }
   // An optional central-directory digital signature is not entry payload.
   if (cursor < directoryEnd) {
      reader.end(cursor, 6, directoryEnd);
      if (reader.u32(cursor) !== 0x05054b50) invalidMetadata();
      cursor = reader.end(cursor + 6, reader.u16(cursor + 4), directoryEnd);
   }
   if (cursor !== directoryEnd) invalidMetadata();
   return { entries, offset };
}

function descriptorEnd(
   reader: ZipReader,
   offset: number,
   limit: number,
   entry: IZipEntry,
   zip64: boolean,
): number {
   const width = zip64 ? 8 : 4;
   let excessiveRatio = false;
   // A signature is optional; the CRC itself can also equal the signature.
   for (const signed of [true, false]) {
      const start = offset + (signed ? 4 : 0);
      const end = start + 4 + 2 * width;
      if (end > limit || (signed && reader.u32(offset) !== DESCRIPTOR_SIGNATURE)) continue;
      const crc = reader.u32(start);
      if (crc !== entry.crc) continue;
      const compressed = zip64 ? reader.u64(start + 4) : reader.u32(start + 4);
      const original = zip64 ? reader.u64(start + 4 + width) : reader.u32(start + 4 + width);
      if (compressed !== entry.compressedSize) continue;
      if (original === entry.originalSize) return end;
      excessiveRatio ||= original > compressed * ARCHIVE_LIMITS.expansionRatio;
   }
   if (excessiveRatio) throw new Error('Archive entry exceeds the 50x expansion-ratio limit.');
   return invalidMetadata();
}

/**
 * Walks local records without searching payload bytes for signatures. Every local record
 * must have exactly one central entry, with no inter-entry gaps, overlaps, or unlisted records.
 */
export function validateArchiveLayout(
   source: Uint8Array,
   directory: IZipDirectory,
   isSafePath: (name: string) => boolean,
): ReadonlyMap<string, IArchiveEntryRange> {
   const reader = new ZipReader(source);
   const byOffset = new Map<number, IZipEntry>();
   const names = new Set<string>();
   let firstLocalOffset = directory.offset;
   for (const entry of directory.entries) {
      if (entry.localOffset >= directory.offset || byOffset.has(entry.localOffset))
         invalidMetadata();
      byOffset.set(entry.localOffset, entry);
      names.add(entry.name);
      firstLocalOffset = Math.min(firstLocalOffset, entry.localOffset);
   }
   const ranges = new Map<string, IArchiveEntryRange>();
   let cursor = 0;
   // Preserve prepended self-extractor data. Only this non-payload prefix is searched;
   // a local header here must still be checked rather than hiding an unlisted duplicate.
   while (cursor < firstLocalOffset && reader.u32(cursor) !== 0x04034b50) cursor++;
   while (cursor < directory.offset) {
      reader.end(cursor, 30, directory.offset);
      if (reader.u32(cursor) !== 0x04034b50) invalidMetadata();
      const flags = reader.u16(cursor + 6);
      const nameEnd = reader.end(cursor + 30, reader.u16(cursor + 26), directory.offset);
      const extraLength = reader.u16(cursor + 28);
      const dataStart = reader.end(nameEnd, extraLength, directory.offset);
      const nameBytes = source.subarray(cursor + 30, nameEnd);
      const name = decodeEntryName(nameBytes, flags);
      if (!isSafePath(name)) throw new Error('Archive contains an unsafe file name.');
      const entry = byOffset.get(cursor);
      if (ranges.has(name) || (!entry && names.has(name))) {
         throw new Error('Archive contains duplicate file names.');
      }
      if (
         !entry ||
         entry.name !== name ||
         entry.nameBytes.length !== nameBytes.length ||
         entry.nameBytes.some((byte, index) => byte !== nameBytes[index]) ||
         flags !== entry.flags ||
         reader.u16(cursor + 8) !== entry.compression
      ) {
         invalidMetadata();
      }
      const original32 = reader.u32(cursor + 22);
      const compressed32 = reader.u32(cursor + 18);
      const [original, compressed] = reader.sizes(nameEnd, extraLength, [original32, compressed32]);
      const crc = reader.u32(cursor + 14);
      const descriptor = !!(flags & 8);
      if (
         (crc !== entry.crc && !(descriptor && crc === 0)) ||
         (original !== entry.originalSize && !(descriptor && original === 0)) ||
         (compressed !== entry.compressedSize && !(descriptor && compressed === 0))
      ) {
         invalidMetadata();
      }
      const dataEnd = reader.end(dataStart, entry.compressedSize, directory.offset);
      cursor = descriptor
         ? descriptorEnd(
              reader,
              dataEnd,
              directory.offset,
              entry,
              entry.zip64 || original32 === UINT32_MAX || compressed32 === UINT32_MAX,
           )
         : dataEnd;
      ranges.set(name, { ...entry, dataStart, dataEnd });
   }
   // Each range uses one distinct listed offset. The count also rejects a swallowed header.
   if (cursor !== directory.offset || ranges.size !== directory.entries.length) invalidMetadata();
   return ranges;
}
