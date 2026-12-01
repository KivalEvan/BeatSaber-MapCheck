import type { wrapper } from 'bsmap';
import type { JsonValue } from '../types/checks/contracts.ts';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type {
   GameplayChangeStatus,
   GameplayObjectKind,
   IGameplayChange,
   IGameplayDiff,
   IGameplayObjectSnapshot,
   IGameplaySelection,
   IGameplaySnapshot,
   IGameplaySnapshotEntry,
} from '../types/gameplayDiff.ts';

const CHANGE_DETAIL_LIMIT = 1_000;

type GameplayObject =
   | wrapper.IWrapColorNote
   | wrapper.IWrapBombNote
   | wrapper.IWrapObstacle
   | wrapper.IWrapArc
   | wrapper.IWrapChain
   | wrapper.IWrapNJSEvent;

interface IUnmatchedEntry {
   readonly entry: IGameplaySnapshotEntry;
   matched: boolean;
}

function canonicalJson(value: unknown): JsonValue {
   if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
   if (typeof value === 'number') return Number.isFinite(value) ? value : null;
   if (Array.isArray(value))
      return value.map((item) => (item === undefined ? null : canonicalJson(item)));
   if (typeof value !== 'object') return null;

   const result = Object.create(null) as Record<string, JsonValue>;
   for (const key of Object.keys(value).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined && typeof item !== 'function') result[key] = canonicalJson(item);
   }
   return result;
}

function canonicalFields(fields: Record<string, unknown>): Readonly<Record<string, JsonValue>> {
   return canonicalJson(fields) as Readonly<Record<string, JsonValue>>;
}

function commonNoteFields(note: wrapper.IWrapBaseNote): Record<string, unknown> {
   return {
      color: note.color,
      customData: note.customData,
      direction: note.direction,
      laneRotation: note.laneRotation,
      posX: note.posX,
      posY: note.posY,
   };
}

function commonSliderFields(slider: wrapper.IWrapBaseSlider): Record<string, unknown> {
   return {
      ...commonNoteFields(slider),
      tailLaneRotation: slider.tailLaneRotation,
      tailPosX: slider.tailPosX,
      tailPosY: slider.tailPosY,
      tailTime: slider.tailTime,
   };
}

function objectFields(kind: GameplayObjectKind, object: GameplayObject): Record<string, unknown> {
   switch (kind) {
      case 'note': {
         const note = object as wrapper.IWrapColorNote;
         return { ...commonNoteFields(note), angleOffset: note.angleOffset };
      }
      case 'bomb': {
         const bomb = object as wrapper.IWrapBombNote;
         return {
            customData: bomb.customData,
            laneRotation: bomb.laneRotation,
            posX: bomb.posX,
            posY: bomb.posY,
         };
      }
      case 'obstacle': {
         const obstacle = object as wrapper.IWrapObstacle;
         return {
            customData: obstacle.customData,
            duration: obstacle.duration,
            height: obstacle.height,
            laneRotation: obstacle.laneRotation,
            posX: obstacle.posX,
            posY: obstacle.posY,
            width: obstacle.width,
         };
      }
      case 'arc': {
         const arc = object as wrapper.IWrapArc;
         return {
            ...commonSliderFields(arc),
            lengthMultiplier: arc.lengthMultiplier,
            midAnchor: arc.midAnchor,
            tailDirection: arc.tailDirection,
            tailLengthMultiplier: arc.tailLengthMultiplier,
         };
      }
      case 'chain': {
         const chain = object as wrapper.IWrapChain;
         return {
            ...commonSliderFields(chain),
            sliceCount: chain.sliceCount,
            squish: chain.squish,
         };
      }
      case 'njs': {
         const event = object as wrapper.IWrapNJSEvent;
         return {
            customData: event.customData,
            easing: event.easing,
            previous: event.previous,
            value: event.value,
         };
      }
   }
}

function appendObjects(
   target: IGameplaySnapshotEntry[],
   kind: GameplayObjectKind,
   objects: readonly GameplayObject[],
): void {
   objects.forEach((object, index) => {
      target.push({
         kind,
         index,
         beat: object.time,
         fields: canonicalFields(objectFields(kind, object)),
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

function identity(entry: IGameplaySnapshotEntry): string {
   return JSON.stringify([entry.kind, entry.beat, entry.fields]);
}

function beatIdentity(entry: IGameplaySnapshotEntry): string {
   return JSON.stringify([entry.kind, entry.beat]);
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

/**
 * Compares normalized gameplay snapshots. Exact duplicates are consumed as a multiset before
 * unambiguous same-kind, same-beat pairs are classified as modifications. Detail records are
 * capped after deterministic chronological ordering; counts always cover the complete diff.
 */
export function compareGameplaySnapshots(
   beforeSnapshot: IGameplaySnapshot,
   afterSnapshot: IGameplaySnapshot,
): IGameplayDiff {
   const before = beforeSnapshot.objects.map<IUnmatchedEntry>((entry) => ({
      entry,
      matched: false,
   }));
   const exact = new Map<string, number[]>();
   before.forEach(({ entry }, index) => {
      const key = identity(entry);
      const indexes = exact.get(key);
      if (indexes) indexes.push(index);
      else exact.set(key, [index]);
   });

   let unchanged = 0;
   const afterRemaining: IGameplaySnapshotEntry[] = [];
   for (const entry of afterSnapshot.objects) {
      const indexes = exact.get(identity(entry));
      const beforeIndex = indexes?.pop();
      if (beforeIndex === undefined) afterRemaining.push(entry);
      else {
         before[beforeIndex].matched = true;
         unchanged++;
      }
   }
   const beforeRemaining = before.filter(({ matched }) => !matched).map(({ entry }) => entry);

   const beforeByBeat = new Map<string, IGameplaySnapshotEntry[]>();
   const afterByBeat = new Map<string, IGameplaySnapshotEntry[]>();
   for (const entry of beforeRemaining) {
      const key = beatIdentity(entry);
      const entries = beforeByBeat.get(key);
      if (entries) entries.push(entry);
      else beforeByBeat.set(key, [entry]);
   }
   for (const entry of afterRemaining) {
      const key = beatIdentity(entry);
      const entries = afterByBeat.get(key);
      if (entries) entries.push(entry);
      else afterByBeat.set(key, [entry]);
   }

   const modifiedBefore = new Set<IGameplaySnapshotEntry>();
   const modifiedAfter = new Set<IGameplaySnapshotEntry>();
   const modificationPairs = new Map<IGameplaySnapshotEntry, IGameplaySnapshotEntry>();
   for (const [key, beforeEntries] of beforeByBeat) {
      const afterEntries = afterByBeat.get(key);
      if (beforeEntries.length !== 1 || afterEntries?.length !== 1) continue;
      const oldEntry = beforeEntries[0];
      const newEntry = afterEntries[0];
      modifiedBefore.add(oldEntry);
      modifiedAfter.add(newEntry);
      modificationPairs.set(oldEntry, newEntry);
   }

   const modified = modificationPairs.size;
   const removed = beforeRemaining.length - modified;
   const added = afterRemaining.length - modified;
   const totalChanges = added + removed + modified;

   const groups = new Map<number, { before: boolean; after: boolean; objectChanges: number }>();
   const groupFor = (beat: number) => {
      let group = groups.get(beat);
      if (!group) {
         group = { before: false, after: false, objectChanges: 0 };
         groups.set(beat, group);
      }
      return group;
   };
   for (const entry of beforeRemaining) {
      const group = groupFor(entry.beat);
      group.before = true;
      group.objectChanges++;
      if (modifiedBefore.has(entry)) group.after = true;
   }
   for (const entry of afterRemaining) {
      if (modifiedAfter.has(entry)) continue;
      const group = groupFor(entry.beat);
      group.after = true;
      group.objectChanges++;
   }
   const groupStatus = new Map<number, GameplayChangeStatus>();
   const groupCounts = { added: 0, removed: 0, modified: 0 };
   for (const [beat, group] of groups) {
      const status: GameplayChangeStatus = group.before
         ? group.after
            ? 'modified'
            : 'removed'
         : 'added';
      groupStatus.set(beat, status);
      groupCounts[status]++;
   }

   beforeRemaining.sort((left, right) =>
      compareDetailOrder(
         left,
         modifiedBefore.has(left) ? 'modified' : 'removed',
         right,
         modifiedBefore.has(right) ? 'modified' : 'removed',
      ),
   );
   afterRemaining.sort((left, right) => compareDetailOrder(left, 'added', right, 'added'));

   const changes: IGameplayChange[] = [];
   let beforeIndex = 0;
   let afterIndex = 0;
   const nextAddition = (): IGameplaySnapshotEntry | undefined => {
      while (modifiedAfter.has(afterRemaining[afterIndex])) afterIndex++;
      return afterRemaining[afterIndex];
   };
   while (changes.length < CHANGE_DETAIL_LIMIT) {
      const oldEntry = beforeRemaining[beforeIndex];
      const newEntry = nextAddition();
      if (!oldEntry && !newEntry) break;
      const oldStatus = oldEntry && modifiedBefore.has(oldEntry) ? 'modified' : 'removed';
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
   const displayedByBeat = new Map<number, number>();
   for (const change of changes)
      displayedByBeat.set(change.beat, (displayedByBeat.get(change.beat) ?? 0) + 1);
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
      timeGroups: [...new Set(changes.map((change) => change.beat))]
         .sort((left, right) => left - right)
         .map((beat) => {
            const group = groups.get(beat)!;
            return {
               beat,
               status: groupStatus.get(beat)!,
               omittedChanges: group.objectChanges - displayedByBeat.get(beat)!,
            };
         }),
      omittedChanges: Math.max(0, totalChanges - changes.length),
   };
}
