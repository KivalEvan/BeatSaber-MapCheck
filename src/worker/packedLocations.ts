import type { IAnalysisSnapshot, ICheckResult, ILocationRef } from '../types/checks/contracts.ts';
import type { IAnalysisWorkerComplete, IPackedLocationList } from './analysisProtocol.ts';

const PACKED_COLUMNS = 4;
const MIN_PACKED_ROWS = 32;

function invalidPackedLocations(): Error {
   return new Error('Invalid packed analysis locations.');
}

// Ordinals follow general results, then each difficulty's results in order.
function mapSnapshotResults(
   snapshot: IAnalysisSnapshot,
   project: (result: ICheckResult, ordinal: number) => ICheckResult,
): IAnalysisSnapshot {
   let ordinal = 0;
   const map = (results: readonly ICheckResult[]): readonly ICheckResult[] =>
      results.map((result) => project(result, ordinal++));
   return {
      ...snapshot,
      general: map(snapshot.general),
      difficulties: snapshot.difficulties.map((difficulty) => ({
         ...difficulty,
         results: map(difficulty.results),
      })),
   };
}

/** Collects dense timed lists during the worker's snapshot copy. */
export function createTimedLocationPacker() {
   const lists: IPackedLocationList[] = [];
   return {
      lists,
      add(
         ordinal: number,
         locations: readonly ILocationRef[],
         timing: { adjustTime(beat: number): number; toRealTime(beat: number): number },
      ): boolean {
         if (locations.length < MIN_PACKED_ROWS) return false;
         const source = locations[0]?.source;
         if (typeof source !== 'string') return false;
         // A raw fallback must still decorate each location once, in its original order.
         for (let index = 0; index < locations.length; index++) {
            const location = locations[index];
            if (
               !location ||
               location.source !== source ||
               typeof location.index !== 'number' ||
               typeof location.beat !== 'number' ||
               location.seconds !== undefined ||
               location.bookmark !== undefined
            )
               return false;
         }

         const rows = new Float64Array(locations.length * PACKED_COLUMNS);
         for (let index = 0; index < locations.length; index++) {
            const location = locations[index];
            const beat = location.beat;
            const at = index * PACKED_COLUMNS;
            rows[at] = location.index;
            rows[at + 1] = beat;
            rows[at + 2] = timing.adjustTime(beat);
            rows[at + 3] = timing.toRealTime(beat);
         }
         lists.push({ ordinal, source, rows });
         return true;
      },
   };
}

/** Rebuilds a packed list as ordinary locations, in row order. */
function decodeLocationRows(source: string, rows: Float64Array<ArrayBuffer>): ILocationRef[] {
   const locations = new Array<ILocationRef>(rows.length / PACKED_COLUMNS);
   for (let index = 0; index < locations.length; index++) {
      const at = index * PACKED_COLUMNS;
      locations[index] = {
         source,
         index: rows[at],
         beat: rows[at + 1],
         adjustedBeat: rows[at + 2],
         seconds: rows[at + 3],
      };
   }
   return locations;
}

/**
 * Reads the snapshot carried by a complete message, restoring packed location
 * lists into the results they were taken from. A response without
 * `packedLocations` returns its snapshot object unchanged.
 */
export function readAnalysisSnapshot(response: IAnalysisWorkerComplete): IAnalysisSnapshot {
   const { packedLocations, snapshot } = response;
   if (packedLocations === undefined) return snapshot;
   if (!Array.isArray(packedLocations) || packedLocations.length === 0)
      throw invalidPackedLocations();
   let next = 0;
   const decoded = mapSnapshotResults(snapshot, (result, ordinal) => {
      const list: IPackedLocationList | undefined = packedLocations[next];
      if (list?.ordinal !== ordinal) return result;
      const { source, rows } = list;
      const { locations } = result;
      if (
         typeof source !== 'string' ||
         !(rows instanceof Float64Array) ||
         !(rows.buffer instanceof ArrayBuffer) ||
         rows.length === 0 ||
         rows.length % PACKED_COLUMNS !== 0 ||
         !Array.isArray(locations) ||
         locations.length !== 0
      )
         throw invalidPackedLocations();
      next++;
      return { ...result, locations: decodeLocationRows(source, rows) };
   });
   // Invalid, repeated or out-of-order ordinals leave an unconsumed list.
   if (next !== packedLocations.length) throw invalidPackedLocations();
   return decoded;
}
