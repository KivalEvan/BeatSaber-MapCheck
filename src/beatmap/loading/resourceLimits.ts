const MEBIBYTE = 1024 * 1024;
const ARCHIVE_LIMIT_MB = 100;

export const ARCHIVE_LIMITS = {
   compressed: ARCHIVE_LIMIT_MB * 1_000_000,
   entries: 256,
   expanded: 256 * MEBIBYTE,
   jsonFile: 64 * MEBIBYTE,
   jsonTotal: 192 * MEBIBYTE,
   jsonValuesFile: 8_000_000,
   jsonValuesTotal: 32_000_000,
   jsonNesting: 256,
   imageFile: 32 * MEBIBYTE,
   audioFile: 64 * MEBIBYTE,
   otherFile: 64 * MEBIBYTE,
   expansionRatio: 50,
   pathLength: 1024,
} as const;

export const PREPARATION_LIMITS = {
   // Info aliases can outnumber ZIP members and each consumes an analysis context.
   difficulties: ARCHIVE_LIMITS.entries,
   // Generated links carry owned geometry and timing metadata, unlike the compact chain record.
   chainLinks: 100_000,
   // The swing analyzer allocates dense arrays with one entry per elapsed second.
   swingSeconds: 24 * 60 * 60,
} as const;

export function assertArchiveSize(size: number): void {
   if (!Number.isSafeInteger(size) || size < 0) {
      throw new Error('Map archive has an invalid size.');
   }
   if (size > ARCHIVE_LIMITS.compressed) {
      throw new Error(`Map archive exceeds the ${ARCHIVE_LIMIT_MB} MB limit.`);
   }
}
