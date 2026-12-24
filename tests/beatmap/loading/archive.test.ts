import { Zip, ZipDeflate, ZipPassThrough, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { loadArchive } from '../../../src/beatmap/loading/archive.ts';
import { scanJsonStructure } from '../../../src/beatmap/loading/jsonStructure.ts';
import { ARCHIVE_LIMITS } from '../../../src/beatmap/loading/resourceLimits.ts';

const MEBIBYTE = 1024 * 1024;
const CENTRAL_FILE_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;

function readUint16(data: Uint8Array, offset: number): number {
   return data[offset]! | (data[offset + 1]! << 8);
}

function readUint32(data: Uint8Array, offset: number): number {
   return (
      (data[offset]! |
         (data[offset + 1]! << 8) |
         (data[offset + 2]! << 16) |
         (data[offset + 3]! << 24)) >>>
      0
   );
}

function writeUint32(data: Uint8Array, offset: number, value: number): void {
   data[offset] = value & 0xff;
   data[offset + 1] = (value >>> 8) & 0xff;
   data[offset + 2] = (value >>> 16) & 0xff;
   data[offset + 3] = (value >>> 24) & 0xff;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
   return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function zipEntries(entries: ReadonlyArray<readonly [string, Uint8Array]>): Uint8Array {
   return zipSync(Object.fromEntries(entries), { level: 0, mtime: new Date(1980, 0, 1, 12) });
}

function locateCentralEntry(
   data: Uint8Array,
   name: string,
): {
   readonly centralOffset: number;
   readonly localOffset: number;
   readonly compressedSize: number;
} {
   let endOfCentralDirectory = -1;
   for (let offset = data.length - 22; offset >= 0; offset--) {
      if (readUint32(data, offset) === END_OF_CENTRAL_DIRECTORY_SIGNATURE) {
         endOfCentralDirectory = offset;
         break;
      }
   }
   if (endOfCentralDirectory < 0) throw new Error('Test archive has no end of central directory.');

   const decoder = new TextDecoder();
   let offset = readUint32(data, endOfCentralDirectory + 16);
   const count = readUint16(data, endOfCentralDirectory + 10);
   for (let index = 0; index < count; index++) {
      if (readUint32(data, offset) !== CENTRAL_FILE_SIGNATURE) {
         throw new Error('Test archive has an invalid central directory.');
      }
      const nameLength = readUint16(data, offset + 28);
      const extraLength = readUint16(data, offset + 30);
      const commentLength = readUint16(data, offset + 32);
      const entryName = decoder.decode(data.subarray(offset + 46, offset + 46 + nameLength));
      if (entryName === name) {
         return {
            centralOffset: offset,
            localOffset: readUint32(data, offset + 42),
            compressedSize: readUint32(data, offset + 20),
         };
      }
      offset += 46 + nameLength + extraLength + commentLength;
   }
   throw new Error(`Test archive is missing ${name}.`);
}

function patchCentralMetadata(
   data: Uint8Array,
   name: string,
   metadata: { readonly compressedSize?: number; readonly originalSize?: number },
): void {
   const entry = locateCentralEntry(data, name);
   if (metadata.compressedSize !== undefined) {
      writeUint32(data, entry.centralOffset + 20, metadata.compressedSize);
   }
   if (metadata.originalSize !== undefined) {
      writeUint32(data, entry.centralOffset + 24, metadata.originalSize);
   }
}

function renameCentralEntry(data: Uint8Array, from: string, to: string): void {
   const entry = locateCentralEntry(data, from);
   const fromBytes = strToU8(from);
   const toBytes = strToU8(to);
   if (fromBytes.length !== toBytes.length)
      throw new Error('Test entry names must have equal lengths.');
   data.set(toBytes, entry.centralOffset + 46);
}

function dataDescriptorArchive(
   name: string,
   data: Uint8Array,
   compression: 'stored' | 'deflated' = 'stored',
): Uint8Array {
   const chunks: Uint8Array[] = [];
   const zip = new Zip((error, chunk) => {
      if (error) throw error;
      if (chunk) chunks.push(chunk);
   });
   const file =
      compression === 'deflated' ? new ZipDeflate(name, { level: 9 }) : new ZipPassThrough(name);
   zip.add(file);
   file.push(data, true);
   zip.end();

   const output = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.byteLength, 0));
   let offset = 0;
   for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
   }
   // fflate 0.8.4 writes a descriptor but omits its flag in the central directory.
   const { centralOffset } = locateCentralEntry(output, name);
   output[centralOffset + 8] |= 0x08;
   return output;
}

function withJsonStructureLimits(
   limits: {
      readonly file: number;
      readonly total: number;
      readonly nesting: number;
   },
   run: () => void,
): void {
   const mutableLimits = ARCHIVE_LIMITS as {
      jsonValuesFile: number;
      jsonValuesTotal: number;
      jsonNesting: number;
   };
   const original = {
      file: mutableLimits.jsonValuesFile,
      total: mutableLimits.jsonValuesTotal,
      nesting: mutableLimits.jsonNesting,
   };
   try {
      mutableLimits.jsonValuesFile = limits.file;
      mutableLimits.jsonValuesTotal = limits.total;
      mutableLimits.jsonNesting = limits.nesting;
      run();
   } finally {
      mutableLimits.jsonValuesFile = original.file;
      mutableLimits.jsonValuesTotal = original.total;
      mutableLimits.jsonNesting = original.nesting;
   }
}

describe('loadArchive', () => {
   it('extracts typed resources and supports repeated access', () => {
      const audio = Uint8Array.from([0, 1, 2, 3]);
      const archive = loadArchive(
         toArrayBuffer(
            zipEntries([
               ['Info.dat', strToU8('{}')],
               ['song.ogg', audio],
               ['cover.png', Uint8Array.from([4, 5])],
               ['custom.dat', strToU8('{"ok":true}')],
            ]),
         ),
      );

      archive.extract([
         { path: 'song.ogg', kind: 'audio' },
         { path: 'cover.png', kind: 'image' },
         { path: 'custom.dat', kind: 'json' },
      ]);
      archive.extract([{ path: 'song.ogg', kind: 'audio' }]);

      const first = archive.file('song.ogg')?.arrayBuffer();
      const second = archive.file('song.ogg')?.arrayBuffer();
      expect(first).toBeDefined();
      expect(second).toBeDefined();
      expect(second).not.toBe(first);
      expect(new Uint8Array(second!)).toEqual(audio);
      expect(archive.file('Info.dat')?.text()).toBe('{}');
      expect(archive.file('custom.dat')?.text()).toBe('{"ok":true}');
   });

   it('counts values without treating escaped string punctuation as structure', () => {
      expect(
         scanJsonStructure('{"text":"\\\"[]{}\\\\,:","items":[false]}', {
            fileValueLimit: 4,
            totalValueLimit: 4,
            previousValueCount: 0,
            nestingLimit: 2,
         }),
      ).toEqual({ valueCount: 4, maximumNesting: 2 });
   });

   it.each([
      ['stored', (name, data) => zipEntries([[name, data]])],
      ['deflated', (name, data) => zipSync({ [name]: data }, { level: 6 })],
      ['stored with descriptor', dataDescriptorArchive],
      ['deflated with descriptor', (name, data) => dataDescriptorArchive(name, data, 'deflated')],
   ] satisfies [string, (name: string, data: Uint8Array) => Uint8Array][])(
      'keeps valid %s JSON and scans values only when requested',
      (_format, makeArchive) => {
         const path = 'custom.dat';
         withJsonStructureLimits({ file: 4, total: 10, nesting: 10 }, () => {
            for (const length of [3, 4]) {
               const text = JSON.stringify(Array.from({ length }, (_, index) => index));
               const bytes = makeArchive(path, strToU8(text));
               for (const safetyChecks of [false, true]) {
                  const archive = loadArchive(toArrayBuffer(bytes), { safetyChecks });
                  archive.extract([{ path, kind: 'json' }]);
                  const read = () => archive.file(path)?.text();
                  if (safetyChecks && length === 4)
                     expect(read).toThrow('JSON/DAT file exceeds the 4 value limit.');
                  else expect(read()).toBe(text);
               }
            }
         });
      },
   );

   it('detects a stored payload checksum error when safety checks are enabled', () => {
      const text = '{"n":2,"text":"é"}';
      const path = 'custom.dat';
      const bytes = zipEntries([[path, strToU8(text)]]);
      const { localOffset } = locateCentralEntry(bytes, path);
      const dataOffset =
         localOffset +
         30 +
         readUint16(bytes, localOffset + 26) +
         readUint16(bytes, localOffset + 28);
      const digit = text.search(/[02]/);
      const original = loadArchive(toArrayBuffer(bytes), { safetyChecks: true });
      expect(original.file(path)?.text()).toBe(text);
      bytes[dataOffset + digit] ^= 1;
      const changed = text.slice(0, digit) + (Number(text[digit]) + 1) + text.slice(digit + 1);

      const strict = loadArchive(toArrayBuffer(bytes), { safetyChecks: true });
      expect(() => strict.file(path)).toThrow('Archive contains invalid file metadata.');
      const permissive = loadArchive(toArrayBuffer(bytes), { safetyChecks: false });
      expect(permissive.file(path)?.text()).toBe(changed);
   });

   it('counts each semantic JSON path once across repeated text access', () => {
      withJsonStructureLimits({ file: 10, total: 7, nesting: 10 }, () => {
         const archive = loadArchive(
            toArrayBuffer(
               zipEntries([
                  ['first.dat', strToU8('[0,1,2]')],
                  ['second.dat', strToU8('[3,4,5]')],
               ]),
            ),
            { safetyChecks: true },
         );
         archive.extract([
            { path: 'first.dat', kind: 'json' },
            { path: 'second.dat', kind: 'json' },
         ]);

         expect(archive.file('first.dat')?.text()).toBe('[0,1,2]');
         expect(archive.file('first.dat')?.text()).toBe('[0,1,2]');
         expect(() => archive.file('second.dat')?.text()).toThrow(
            'JSON/DAT files exceed the 7 total value limit.',
         );
      });
   });

   it('rejects semantic JSON that exceeds the nesting limit', () => {
      withJsonStructureLimits({ file: 10, total: 10, nesting: 3 }, () => {
         const archive = loadArchive(
            toArrayBuffer(zipEntries([['nested.dat', strToU8('[[[[]]]]')]])),
            { safetyChecks: true },
         );
         archive.extract([{ path: 'nested.dat', kind: 'json' }]);

         expect(() => archive.file('nested.dat')?.text()).toThrow(
            'JSON/DAT file exceeds the nesting limit.',
         );
      });
   });

   it.each([
      '../evil.dat',
      'safe/../evil.dat',
      'safe/__proto__/evil.dat',
      'safe/constructor/evil.dat',
   ])('rejects unsafe path %s', (path) => {
      expect(() => loadArchive(toArrayBuffer(zipEntries([[path, strToU8('x')]])))).toThrow(
         'Archive contains an unsafe file name.',
      );
   });

   it('rejects duplicate names in the central directory', () => {
      const archive = zipEntries([
         ['first.dat', strToU8('a')],
         ['other.dat', strToU8('b')],
      ]);
      renameCentralEntry(archive, 'other.dat', 'first.dat');

      expect(() => loadArchive(toArrayBuffer(archive))).toThrow(
         'Archive contains duplicate file names.',
      );
   });

   it.each(['first.dat', 'extra.dat'])(
      'rejects duplicate local names with a unique central directory when selecting %s',
      (path) => {
         const archive = zipEntries([
            ['first.dat', strToU8('a')],
            ['other.dat', strToU8('b')],
            ['extra.dat', strToU8('c')],
         ]);
         const { localOffset } = locateCentralEntry(archive, 'other.dat');
         // Change only the local header; the central directory remains unique.
         archive.set(strToU8('first.dat'), localOffset + 30);
         const loaded = loadArchive(toArrayBuffer(archive));
         expect(loaded.paths).toEqual(['first.dat', 'other.dat', 'extra.dat']);

         expect(() => loaded.extract([{ path, kind: 'other' }])).toThrow(
            'Archive contains duplicate file names.',
         );
      },
   );

   it('rejects archives with more than 256 entries', () => {
      const entries = Array.from(
         { length: ARCHIVE_LIMITS.entries + 1 },
         (_, index) => [`file-${index}.dat`, Uint8Array.of(index & 0xff)] as const,
      );

      expect(() => loadArchive(toArrayBuffer(zipEntries(entries)))).toThrow(
         'Archive exceeds the 256 entry limit.',
      );
   });

   it.each([
      ['deflated', (name, data) => zipSync({ [name]: data }, { level: 9 })],
      ['deflated with descriptor', (name, data) => dataDescriptorArchive(name, data, 'deflated')],
   ] satisfies [string, (name: string, data: Uint8Array) => Uint8Array][])(
      'accepts valid highly compressible %s JSON',
      (_format, makeArchive) => {
         const path = 'Expert.dat';
         const text = JSON.stringify({ notes: Array(16000).fill({ b: 4, c: 0, x: 1, y: 1 }) });
         const data = strToU8(text);
         const archive = makeArchive(path, data);
         expect(data.length / locateCentralEntry(archive, path).compressedSize).toBeGreaterThan(50);
         expect(data.length / archive.length).toBeGreaterThan(50);
         for (const safetyChecks of [false, true]) {
            const loaded = loadArchive(toArrayBuffer(archive), { safetyChecks });
            loaded.extract([{ path, kind: 'json' }]);
            expect(loaded.file(path)?.text()).toBe(text);
         }
      },
   );

   it('rejects a forged uncompressed size that disagrees with the local header', () => {
      const name = 'custom.dat';
      const archive = zipEntries([[name, strToU8('{}')]]);
      patchCentralMetadata(archive, name, { originalSize: 100 });
      const loaded = loadArchive(toArrayBuffer(archive));
      expect(() => loaded.extract([{ path: name, kind: 'json' }])).toThrow(
         'Archive contains invalid file metadata.',
      );
   });

   it('rejects forged expansion metadata in a data-descriptor archive', () => {
      const name = 'custom.dat';
      const archive = dataDescriptorArchive(name, strToU8('{}'));
      patchCentralMetadata(archive, name, { originalSize: 100 });
      const loaded = loadArchive(toArrayBuffer(archive));
      expect(() => loaded.extract([{ path: name, kind: 'json' }])).toThrow(
         'Archive contains invalid file metadata.',
      );
   });

   it.each([1, MEBIBYTE + 1])('rejects a consistently forged deflated size of %i', (size) => {
      const name = 'custom.dat';
      const archive = zipSync({ [name]: new Uint8Array(MEBIBYTE) }, { level: 9 });
      const { localOffset } = locateCentralEntry(archive, name);
      patchCentralMetadata(archive, name, { originalSize: size });
      writeUint32(archive, localOffset + 22, size);
      for (const safetyChecks of [false, true]) {
         const loaded = loadArchive(toArrayBuffer(archive), { safetyChecks });
         expect(() => loaded.extract([{ path: name, kind: 'json' }])).toThrow(
            'Archive contains invalid file metadata.',
         );
      }
   });

   it('rejects actual expansion beyond a consistently forged descriptor size', () => {
      const name = 'custom.dat';
      const archive = dataDescriptorArchive(name, new Uint8Array(MEBIBYTE), 'deflated');
      const { localOffset, compressedSize } = locateCentralEntry(archive, name);
      const descriptor =
         localOffset +
         30 +
         readUint16(archive, localOffset + 26) +
         readUint16(archive, localOffset + 28) +
         compressedSize;
      expect(readUint32(archive, descriptor)).toBe(0x08074b50);
      patchCentralMetadata(archive, name, { originalSize: 1 });
      writeUint32(archive, descriptor + 12, 1);
      writeUint32(archive, localOffset + 22, 1);
      for (const safetyChecks of [false, true]) {
         const loaded = loadArchive(toArrayBuffer(archive), { safetyChecks });
         expect(() => loaded.extract([{ path: name, kind: 'json' }])).toThrow(
            'Archive contains invalid file metadata.',
         );
      }
   });

   it('rejects aggregate declared expansion beyond the archive limit', () => {
      const archive = zipEntries([
         ['first.dat', strToU8('{}')],
         ['second.dat', strToU8('{}')],
      ]);
      patchCentralMetadata(archive, 'first.dat', { originalSize: ARCHIVE_LIMITS.expanded });
      expect(() => loadArchive(toArrayBuffer(archive))).toThrow(
         'Archive exceeds the 256 MiB expanded-size limit.',
      );
   });

   it('rejects selected JSON expansion beyond the aggregate JSON limit', () => {
      const paths = ['first.dat', 'second.dat', 'third.dat', 'fourth.dat'];
      const archive = zipEntries(paths.map((path) => [path, strToU8('{}')]));
      for (const path of paths)
         patchCentralMetadata(archive, path, { originalSize: ARCHIVE_LIMITS.jsonFile });
      const loaded = loadArchive(toArrayBuffer(archive));
      expect(() => loaded.extract(paths.map((path) => ({ path, kind: 'json' })))).toThrow(
         'JSON/DAT files exceed the 192 MiB total limit.',
      );
   });

   it.each([
      {
         kind: 'image' as const,
         path: 'cover.png',
         compressedSize: MEBIBYTE,
         originalSize: ARCHIVE_LIMITS.imageFile + 1,
         message: 'Image file exceeds the 32 MiB limit.',
      },
      {
         kind: 'audio' as const,
         path: 'song.ogg',
         compressedSize: 2 * MEBIBYTE,
         originalSize: ARCHIVE_LIMITS.audioFile + 1,
         message: 'Audio file exceeds the 64 MiB limit.',
      },
      {
         kind: 'json' as const,
         path: 'custom.dat',
         compressedSize: 2 * MEBIBYTE,
         originalSize: ARCHIVE_LIMITS.jsonFile + 1,
         message: 'JSON/DAT file exceeds the 64 MiB limit.',
      },
   ])(
      'enforces the declared $kind resource cap',
      ({ kind, path, compressedSize, originalSize, message }) => {
         const archive = zipEntries([[path, new Uint8Array(compressedSize)]]);
         patchCentralMetadata(archive, path, { originalSize });
         const loaded = loadArchive(toArrayBuffer(archive));

         expect(() => loaded.extract([{ path, kind }])).toThrow(message);
      },
   );
});
