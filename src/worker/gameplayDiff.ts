import type { wrapper } from 'bsmap';
import type { JsonValue } from '../types/checks/contracts.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import { ARCHIVE_LIMITS } from '../beatmap/loading/resourceLimits.ts';
import {
   GAMEPLAY_CHANGE_DETAIL_LIMIT,
   type GameplayChangeStatus,
   type GameplayObjectKind,
   type IGameplayChange,
   type IGameplayDiff,
   type IGameplayObjectSnapshot,
   type IGameplaySelection,
   type IGameplaySnapshot,
   type IGameplaySnapshotEntry,
} from '../types/gameplayDiff.ts';

type GameplayObjects = {
   note: wrapper.IWrapColorNote;
   bomb: wrapper.IWrapBombNote;
   obstacle: wrapper.IWrapObstacle;
   arc: wrapper.IWrapArc;
   chain: wrapper.IWrapChain;
   njs: wrapper.IWrapNJSEvent;
};

function canonicalJson(value: unknown, depth: number): JsonValue {
   if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
   if (typeof value === 'number') return Number.isFinite(value) ? value : null;
   if (typeof value !== 'object') return null;
   if (depth >= ARCHIVE_LIMITS.jsonNesting)
      throw new Error('Cannot compare gameplay with deeply nested object custom data.');
   if (Array.isArray(value)) return value.map((item) => canonicalJson(item, depth + 1));

   const result = Object.create(null) as Record<string, JsonValue>;
   const keys = Object.keys(value);
   if (keys.length > 1) keys.sort();
   for (const key of keys) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined && typeof item !== 'function')
         result[key] = canonicalJson(item, depth + 1);
   }
   return result;
}

const noteFields = ['color', 'customData', 'direction', 'laneRotation', 'posX', 'posY'] as const;
const sliderFields = [
   ...noteFields,
   'tailLaneRotation',
   'tailPosX',
   'tailPosY',
   'tailTime',
] as const;
const snapshotFields: {
   [K in GameplayObjectKind]: readonly (keyof GameplayObjects[K] & string)[];
} = {
   note: [...noteFields, 'angleOffset'],
   bomb: ['customData', 'laneRotation', 'posX', 'posY'],
   obstacle: ['customData', 'duration', 'height', 'laneRotation', 'posX', 'posY', 'width'],
   arc: [...sliderFields, 'lengthMultiplier', 'midAnchor', 'tailDirection', 'tailLengthMultiplier'],
   chain: [...sliderFields, 'sliceCount', 'squish'],
   njs: ['customData', 'easing', 'previous', 'value'],
};

// Preserve wrapper field access order while sorting the fixed output keys only once.
const canonicalFieldIndices = new Map(
   Object.values(snapshotFields).map((fields: readonly string[]) => [
      fields,
      [...fields].sort().map((key) => fields.indexOf(key)),
   ]),
);

function appendObjects<K extends GameplayObjectKind>(
   target: IGameplaySnapshotEntry[],
   kind: K,
   objects: readonly GameplayObjects[K][],
): void {
   const fieldKeys = snapshotFields[kind];
   const canonicalIndices = canonicalFieldIndices.get(fieldKeys)!;
   const values: unknown[] = [];
   objects.forEach((object, index) => {
      const beat = object.time;
      for (let fieldIndex = 0; fieldIndex < fieldKeys.length; fieldIndex++)
         values[fieldIndex] = object[fieldKeys[fieldIndex]];
      const fields = Object.create(null) as Record<string, JsonValue>;
      for (const fieldIndex of canonicalIndices) {
         const item = values[fieldIndex];
         if (item !== undefined && typeof item !== 'function')
            fields[fieldKeys[fieldIndex]] = canonicalJson(item, 1);
      }
      target.push({
         kind,
         index,
         beat,
         fields,
      });
   });
}

/** Creates a normalized snapshot directly from the retained bsmap collections. */
export function createGameplaySnapshot(
   loadId: string,
   selection: IGameplaySelection,
   beatmap: IBeatmapContainer,
): IGameplaySnapshot {
   const objects: IGameplaySnapshotEntry[] = [];
   const difficulty = beatmap.data.difficulty;
   appendObjects(objects, 'note', difficulty.colorNotes);
   appendObjects(objects, 'bomb', difficulty.bombNotes);
   appendObjects(objects, 'obstacle', difficulty.obstacles);
   appendObjects(objects, 'arc', difficulty.arcs);
   appendObjects(objects, 'chain', difficulty.chains);
   appendObjects(objects, 'njs', difficulty.njsEvents);
   return { loadId, selection: { ...selection }, objects };
}

function njsSequence(snapshot: IGameplaySnapshot): ReadonlyMap<IGameplaySnapshotEntry, number> {
   const sequence = new Map<IGameplaySnapshotEntry, number>();
   const beatCounts = new Map<number, number>();
   for (const entry of snapshot.objects) {
      if (entry.kind !== 'njs') continue;
      const count = beatCounts.get(entry.beat) ?? 0;
      sequence.set(entry, count);
      beatCounts.set(entry.beat, count + 1);
   }
   return sequence;
}

function identity(entry: IGameplaySnapshotEntry, ordinal: number | undefined): string {
   return JSON.stringify([entry.kind, entry.beat, ordinal, entry.fields]);
}

function beatIdentity(entry: IGameplaySnapshotEntry, ordinal: number | undefined): string {
   return JSON.stringify([entry.kind, entry.beat, ordinal]);
}

function uniqueEntriesByBeat(
   entries: readonly IGameplaySnapshotEntry[],
   sequence: ReadonlyMap<IGameplaySnapshotEntry, number>,
): ReadonlyMap<string, IGameplaySnapshotEntry | null> {
   // A null entry marks a key with several unmatched objects.
   const unique = new Map<string, IGameplaySnapshotEntry | null>();
   for (const entry of entries) {
      const key = beatIdentity(entry, sequence.get(entry));
      unique.set(key, unique.has(key) ? null : entry);
   }
   return unique;
}

function changedFields(
   before: Readonly<Record<string, JsonValue>>,
   after: Readonly<Record<string, JsonValue>>,
): string[] {
   const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
   return [...keys]
      .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      .sort();
}

function withoutKind(entry: IGameplaySnapshotEntry): IGameplayObjectSnapshot {
   return { index: entry.index, beat: entry.beat, fields: entry.fields };
}

const kindOrder: Readonly<Record<GameplayObjectKind, number>> = {
   note: 0,
   bomb: 1,
   obstacle: 2,
   arc: 3,
   chain: 4,
   njs: 5,
};

const statusOrder = { added: 0, modified: 1, removed: 2 } as const;

function compareDetailOrder(
   left: IGameplaySnapshotEntry,
   leftStatus: keyof typeof statusOrder,
   right: IGameplaySnapshotEntry,
   rightStatus: keyof typeof statusOrder,
): number {
   return (
      left.beat - right.beat ||
      kindOrder[left.kind] - kindOrder[right.kind] ||
      statusOrder[leftStatus] - statusOrder[rightStatus] ||
      left.index - right.index
   );
}

// Each retained beat represents a change, so keeping the ties at the cutoff
// lets the existing detail ordering choose the exact prefix.
function detailBeatCutoff(groups: ReadonlyMap<number, unknown>): number {
   if (groups.size < 2 * GAMEPLAY_CHANGE_DETAIL_LIMIT) return Infinity;
   const candidates: number[] = [];
   let cutoff = Infinity;
   for (const beat of groups.keys()) {
      // Nonfinite beats can make the detail comparator nontransitive.
      if (!Number.isFinite(beat)) return Infinity;
      if (beat > cutoff) continue;
      candidates.push(beat);
      if (candidates.length === 2 * GAMEPLAY_CHANGE_DETAIL_LIMIT) {
         candidates.sort((left, right) => left - right);
         candidates.length = GAMEPLAY_CHANGE_DETAIL_LIMIT;
         cutoff = candidates[GAMEPLAY_CHANGE_DETAIL_LIMIT - 1];
      }
   }
   return cutoff;
}

const BEAT_SLOT_COUNT = 8192; // Power of two for the bit mask in slotFor.
const BEAT_HASH_MULTIPLIER = 7919;

interface IChangeGroup {
   status: GameplayChangeStatus;
   objectChanges: number;
}

function matchGameplayObjects(beforeSnapshot: IGameplaySnapshot, afterSnapshot: IGameplaySnapshot) {
   const beforeSequence = njsSequence(beforeSnapshot);
   const afterSequence = njsSequence(afterSnapshot);
   // Equal numeric beats always share a slot. Hash collisions only cause extra comparisons.
   const beatSlots = new Uint8Array(BEAT_SLOT_COUNT);
   const afterSlot = 1;
   const beforeSlot = 2;
   // Keep fractional beats useful and put nonfinite beats in one slot, as JSON does.
   const slotFor = (beat: number) => (beat * BEAT_HASH_MULTIPLIER) & (beatSlots.length - 1);
   let afterBeatsAreNumeric = true;
   let beforeBeatsAreNumeric = true;
   for (const { beat } of afterSnapshot.objects) {
      if (typeof beat === 'number') beatSlots[slotFor(beat)] = afterSlot;
      else afterBeatsAreNumeric = false;
   }
   const noPreviousMatch = -1;
   const matched = -2;
   // One stack per identity. Each entry points to the previous index with that identity.
   const latestByIdentity = new Map<string, number>();
   const previous = new Int32Array(beforeSnapshot.objects.length);
   beforeSnapshot.objects.forEach((entry, index) => {
      const { beat } = entry;
      if (typeof beat === 'number') {
         const slot = slotFor(beat);
         if (afterBeatsAreNumeric && (beatSlots[slot] & afterSlot) === 0) return;
         beatSlots[slot] |= beforeSlot;
      } else beforeBeatsAreNumeric = false;
      const key = identity(entry, beforeSequence.get(entry));
      previous[index] = latestByIdentity.get(key) ?? noPreviousMatch;
      latestByIdentity.set(key, index);
   });

   let unchanged = 0;
   const afterRemaining: IGameplaySnapshotEntry[] = [];
   for (const entry of afterSnapshot.objects) {
      const { beat } = entry;
      if (
         beforeBeatsAreNumeric &&
         typeof beat === 'number' &&
         (beatSlots[slotFor(beat)] & beforeSlot) === 0
      ) {
         afterRemaining.push(entry);
         continue;
      }
      const key = identity(entry, afterSequence.get(entry));
      const beforeIndex = latestByIdentity.get(key) ?? noPreviousMatch;
      if (beforeIndex === noPreviousMatch) afterRemaining.push(entry);
      else {
         latestByIdentity.set(key, previous[beforeIndex]);
         previous[beforeIndex] = matched;
         unchanged++;
      }
   }
   const beforeRemaining = beforeSnapshot.objects.filter((_, index) => previous[index] !== matched);

   // Only pair unambiguous leftovers. Multiple unmatched objects on either side
   // of the same beat remain separate additions and removals.
   const beforeByBeat = uniqueEntriesByBeat(beforeRemaining, beforeSequence);
   const afterByBeat = uniqueEntriesByBeat(afterRemaining, afterSequence);
   const modifiedAfter = new Set<IGameplaySnapshotEntry>();
   const modificationPairs = new Map<IGameplaySnapshotEntry, IGameplaySnapshotEntry>();
   for (const [key, oldEntry] of beforeByBeat) {
      const newEntry = afterByBeat.get(key);
      if (!oldEntry || !newEntry) continue;
      modifiedAfter.add(newEntry);
      modificationPairs.set(oldEntry, newEntry);
   }

   return { unchanged, beforeRemaining, afterRemaining, modificationPairs, modifiedAfter };
}

type GameplayMatches = ReturnType<typeof matchGameplayObjects>;

function groupChangesByBeat({
   beforeRemaining,
   afterRemaining,
   modificationPairs,
   modifiedAfter,
}: GameplayMatches) {
   const groups = new Map<number, IChangeGroup>();
   const recordGroupChange = (beat: number, status: GameplayChangeStatus) => {
      const group = groups.get(beat);
      if (!group) {
         groups.set(beat, { status, objectChanges: 1 });
      } else {
         if (group.status !== status) group.status = 'modified';
         group.objectChanges++;
      }
   };
   for (const entry of beforeRemaining)
      recordGroupChange(entry.beat, modificationPairs.has(entry) ? 'modified' : 'removed');
   for (const entry of afterRemaining) {
      if (!modifiedAfter.has(entry)) recordGroupChange(entry.beat, 'added');
   }
   const groupCounts = { added: 0, removed: 0, modified: 0 };
   for (const group of groups.values()) groupCounts[group.status]++;

   return { groups, groupCounts };
}

function collectChangeDetails(
   { beforeRemaining, afterRemaining, modificationPairs, modifiedAfter }: GameplayMatches,
   cutoff: number,
): IGameplayChange[] {
   const beforeDetails = Number.isFinite(cutoff)
      ? beforeRemaining.filter((entry) => entry.beat <= cutoff)
      : beforeRemaining;
   const afterDetails = Number.isFinite(cutoff)
      ? afterRemaining.filter((entry) => entry.beat <= cutoff)
      : afterRemaining;

   beforeDetails.sort((left, right) =>
      compareDetailOrder(
         left,
         modificationPairs.has(left) ? 'modified' : 'removed',
         right,
         modificationPairs.has(right) ? 'modified' : 'removed',
      ),
   );
   afterDetails.sort((left, right) => compareDetailOrder(left, 'added', right, 'added'));

   const changes: IGameplayChange[] = [];
   let beforeIndex = 0;
   let afterIndex = 0;
   const nextAddition = (): IGameplaySnapshotEntry | undefined => {
      while (modifiedAfter.has(afterDetails[afterIndex])) afterIndex++;
      return afterDetails[afterIndex];
   };
   while (changes.length < GAMEPLAY_CHANGE_DETAIL_LIMIT) {
      const oldEntry = beforeDetails[beforeIndex];
      const newEntry = nextAddition();
      const oldStatus = oldEntry && modificationPairs.has(oldEntry) ? 'modified' : 'removed';
      if (
         newEntry &&
         (!oldEntry || compareDetailOrder(newEntry, 'added', oldEntry, oldStatus) < 0)
      ) {
         changes.push({
            kind: newEntry.kind,
            status: 'added',
            beat: newEntry.beat,
            after: withoutKind(newEntry),
            changedFields: [],
         });
         afterIndex++;
         continue;
      }
      if (!oldEntry) break;
      const modifiedEntry = modificationPairs.get(oldEntry);
      changes.push(
         modifiedEntry
            ? {
                 kind: oldEntry.kind,
                 status: 'modified',
                 beat: oldEntry.beat,
                 before: withoutKind(oldEntry),
                 after: withoutKind(modifiedEntry),
                 changedFields: changedFields(oldEntry.fields, modifiedEntry.fields),
              }
            : {
                 kind: oldEntry.kind,
                 status: 'removed',
                 beat: oldEntry.beat,
                 before: withoutKind(oldEntry),
                 changedFields: [],
              },
      );
      beforeIndex++;
   }
   return changes;
}

function displayedTimeGroups(
   changes: readonly IGameplayChange[],
   groups: ReadonlyMap<number, IChangeGroup>,
): IGameplayDiff['timeGroups'] {
   const displayedByBeat = new Map<number, number>();
   for (const change of changes)
      displayedByBeat.set(change.beat, (displayedByBeat.get(change.beat) ?? 0) + 1);
   return [...displayedByBeat]
      .sort(([left], [right]) => left - right)
      .map(([beat, displayed]) => {
         const group = groups.get(beat)!;
         return { beat, status: group.status, omittedChanges: group.objectChanges - displayed };
      });
}

/**
 * Compares normalized gameplay snapshots. Exact duplicates are consumed as a multiset before
 * unambiguous same-kind, same-beat pairs are classified as modifications. Same-beat NJS writes
 * are matched by sequence position because later writes can change the effective target.
 * Only the chronologically first changes are displayed. Counts cover the entire diff.
 */
export function compareGameplaySnapshots(
   beforeSnapshot: IGameplaySnapshot,
   afterSnapshot: IGameplaySnapshot,
): IGameplayDiff {
   const matches = matchGameplayObjects(beforeSnapshot, afterSnapshot);
   const { unchanged, beforeRemaining, afterRemaining, modificationPairs } = matches;
   const modified = modificationPairs.size;
   const removed = beforeRemaining.length - modified;
   const added = afterRemaining.length - modified;
   const totalChanges = added + removed + modified;

   const { groups, groupCounts } = groupChangesByBeat(matches);
   const changes = collectChangeDetails(matches, detailBeatCutoff(groups));
   return {
      counts: {
         added,
         removed,
         modified,
         unchanged,
      },
      beforeCount: beforeSnapshot.objects.length,
      afterCount: afterSnapshot.objects.length,
      changes,
      groupCounts,
      timeGroups: displayedTimeGroups(changes, groups),
      omittedChanges: Math.max(0, totalChanges - changes.length),
   };
}
