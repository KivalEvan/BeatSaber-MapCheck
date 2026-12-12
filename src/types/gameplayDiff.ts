import type { JsonValue } from './checks/contracts.ts';

/** Maximum number of object changes sent to the page. Counts cover the full comparison. */
export const GAMEPLAY_CHANGE_DETAIL_LIMIT = 1_000;

/** Identifies one difficulty in a loaded map. */
export interface IGameplaySelection {
   readonly characteristic: string;
   readonly difficulty: string;
}

/** Requests a transportable gameplay snapshot from the currently loaded map. */
export interface IGameplaySnapshotRequest {
   /** The load identifier must match the map retained by the worker. */
   readonly loadId: string;
   readonly selection: IGameplaySelection;
}

/** `njs` snapshots expose `value` (base-NJS offset), `previous`, `easing`, and `customData`. */
export type GameplayObjectKind = 'note' | 'bomb' | 'obstacle' | 'arc' | 'chain' | 'njs';
export type GameplayChangeStatus = 'added' | 'removed' | 'modified';

/** A normalized gameplay object. `index` is its index in the source kind's collection. */
export interface IGameplayObjectSnapshot {
   readonly index: number;
   /** Unadjusted JSON beat, without audio alignment or a timing offset. */
   readonly beat: number;
   readonly fields: Readonly<Record<string, JsonValue>>;
}

export interface IGameplaySnapshotEntry extends IGameplayObjectSnapshot {
   readonly kind: GameplayObjectKind;
}

/** A structured-clone-safe snapshot containing only gameplay objects used by the diff. */
export interface IGameplaySnapshot {
   readonly loadId: string;
   readonly selection: IGameplaySelection;
   readonly objects: readonly IGameplaySnapshotEntry[];
}

/** Compares a loaded baseline with another loaded selection or a supplied snapshot. */
export interface IGameplayDiffRequest {
   /** The load identifier must match the baseline map retained by the worker. */
   readonly loadId: string;
   readonly baseline: IGameplaySelection;
   readonly target:
      | { readonly kind: 'selection'; readonly selection: IGameplaySelection }
      | { readonly kind: 'snapshot'; readonly snapshot: IGameplaySnapshot };
}

export interface IGameplayChange {
   readonly kind: GameplayObjectKind;
   readonly status: GameplayChangeStatus;
   readonly beat: number;
   readonly before?: IGameplayObjectSnapshot;
   readonly after?: IGameplayObjectSnapshot;
   /** Sorted top-level field names; empty for additions and removals. */
   readonly changedFields: readonly string[];
}

export interface IGameplayDiffCounts {
   readonly added: number;
   readonly removed: number;
   readonly modified: number;
   readonly unchanged: number;
}

/** Counts changed beat groups. Each changed beat contributes to exactly one status. */
export interface IGameplayGroupCounts {
   readonly added: number;
   readonly removed: number;
   readonly modified: number;
}

/**
 * Metadata for a changed beat represented in `IGameplayDiff.changes`.
 * A group is modified when its full, untruncated data has changes on both sides, regardless of
 * object kind or whether individual objects could be paired.
 */
export interface IGameplayTimeGroup {
   /** Unadjusted JSON beat shared by the group's object changes. */
   readonly beat: number;
   readonly status: GameplayChangeStatus;
   /** Number of this beat's object-level change records withheld by the 1,000-record cap. */
   readonly omittedChanges: number;
}

/**
 * Gameplay comparison result. `changes` contains at most the first 1,000 records in
 * deterministic beat, kind, status, and source-index order.
 */
export interface IGameplayDiff {
   readonly counts: IGameplayDiffCounts;
   /** Full changed-beat counts; these are not limited by the object-detail cap. */
   readonly groupCounts: IGameplayGroupCounts;
   readonly beforeCount: number;
   readonly afterCount: number;
   readonly changes: readonly IGameplayChange[];
   /** Sorted metadata for every beat represented by the returned object-level changes. */
   readonly timeGroups: readonly IGameplayTimeGroup[];
   /** Number of added, removed, or modified records excluded by the detail cap. */
   readonly omittedChanges: number;
}
