import type { ColorArray, Vector2, Vector3, wrapper } from 'bsmap';
import type { IChainLink } from './container';

export const enum PrecalculateKey {
   SECOND_TIME = '__mc_st',
   BEAT_TIME = '__mc_bt',
   DURATION_SECOND_TIME = '__mc_dst',
   DURATION_BEAT_TIME = '__mc_dbt',
   TAIL_SECOND_TIME = '__mc_tst',
   TAIL_BEAT_TIME = '__mc_tbt',
   POSITION = '__mc_p',
   TAIL_POSITION = '__mc_tp',
   ANGLE = '__mc_a',
   TAIL_ANGLE = '__mc_ta',
   SNAPPED = '__mc_s',
   COLOR = '__mc_color',
   BEZIER_PATH = '__mc_bp',
   HEAD_NOTES = '__mc_hn',
   TAIL_NOTES = '__mc_tn',
   CHAIN_LINKS = '__mc_cl',
}

/**
 * Field vocabulary for mutable construction drafts, not a prepared read contract.
 */
interface IPrecalculatedFields {
   [PrecalculateKey.SECOND_TIME]: number;
   [PrecalculateKey.BEAT_TIME]: number;
   [PrecalculateKey.DURATION_SECOND_TIME]: number;
   [PrecalculateKey.DURATION_BEAT_TIME]: number;
   [PrecalculateKey.TAIL_SECOND_TIME]: number;
   [PrecalculateKey.TAIL_BEAT_TIME]: number;
   [PrecalculateKey.POSITION]: Vector2;
   [PrecalculateKey.TAIL_POSITION]: Vector2;
   [PrecalculateKey.ANGLE]: number;
   [PrecalculateKey.TAIL_ANGLE]: number;
   [PrecalculateKey.SNAPPED]: boolean;
   [PrecalculateKey.COLOR]: ColorArray;
   [PrecalculateKey.BEZIER_PATH]: Vector3[];
   [PrecalculateKey.HEAD_NOTES]: PreparedColorNote[];
   [PrecalculateKey.TAIL_NOTES]: PreparedColorNote[];
   [PrecalculateKey.CHAIN_LINKS]: IChainLink[];
}

/** Stored metadata during construction; each field is absent until its preparation step runs. */
export type IPrecalculatedDraft = Partial<IPrecalculatedFields>;

type Fields<K extends keyof IPrecalculatedFields> = Pick<IPrecalculatedFields, K>;
export type TimeData = Fields<PrecalculateKey.SECOND_TIME | PrecalculateKey.BEAT_TIME>;
export type PositionData = Fields<PrecalculateKey.POSITION>;
export type DirectedData = PositionData & Fields<PrecalculateKey.ANGLE>;
type NoteData = TimeData & DirectedData & Fields<PrecalculateKey.COLOR | PrecalculateKey.SNAPPED>;
type SliderData = NoteData &
   Fields<
      | PrecalculateKey.TAIL_POSITION
      | PrecalculateKey.TAIL_SECOND_TIME
      | PrecalculateKey.TAIL_BEAT_TIME
   >;
export type ObstacleTimeData = Fields<
   PrecalculateKey.SECOND_TIME | PrecalculateKey.DURATION_SECOND_TIME
>;
export interface PrecalculatedByKind {
   event: TimeData;
   bomb: TimeData & PositionData;
   note: NoteData;
   obstacle: TimeData &
      PositionData &
      Fields<PrecalculateKey.DURATION_SECOND_TIME | PrecalculateKey.DURATION_BEAT_TIME>;
   arc: SliderData &
      Fields<
         | PrecalculateKey.TAIL_ANGLE
         | PrecalculateKey.HEAD_NOTES
         | PrecalculateKey.TAIL_NOTES
         | PrecalculateKey.BEZIER_PATH
      >;
   chain: SliderData & Fields<PrecalculateKey.CHAIN_LINKS>;
   link: TimeData & DirectedData;
}
/** Wrapper-owned, enumerable metadata. The explicit kind survives structured clone. */
export type Prepared<T, K extends keyof PrecalculatedByKind> = T & {
   precalculated: PrecalculatedByKind[K] & { readonly kind: K };
};
export type PreparedColorNote = Prepared<wrapper.IWrapColorNote, 'note'>;
export type PreparedBombNote = Prepared<wrapper.IWrapBombNote, 'bomb'>;
export type PreparedArc = Prepared<wrapper.IWrapArc, 'arc'>;
export type PreparedChain = Prepared<wrapper.IWrapChain, 'chain'>;
export type PreparedObstacle = Prepared<wrapper.IWrapObstacle, 'obstacle'>;
export type TimedObject = wrapper.IWrapBaseObject & { precalculated: TimeData };
export type PositionedObject = { precalculated: PositionData };
export type DirectedObject = { precalculated: DirectedData };
type EventGroup<T extends wrapper.IWrapEventBoxGroup> = Prepared<
   Omit<T, 'boxes'> & {
      boxes: (Omit<T['boxes'][number], 'events'> & {
         events: Prepared<T['boxes'][number]['events'][number], 'event'>[];
      })[];
   },
   'event'
>;
export type PreparedEventBoxGroup<
   T extends wrapper.IWrapEventBoxGroup = wrapper.IWrapEventBoxGroup,
> = EventGroup<T>;
export type PreparedBeatmap = Omit<wrapper.IWrapBeatmap, 'difficulty' | 'lightshow'> & {
   difficulty: Omit<
      wrapper.IWrapDifficulty,
      | 'colorNotes'
      | 'bombNotes'
      | 'arcs'
      | 'chains'
      | 'obstacles'
      | 'bpmEvents'
      | 'njsEvents'
      | 'rotationEvents'
   > & {
      colorNotes: PreparedColorNote[];
      bombNotes: PreparedBombNote[];
      arcs: PreparedArc[];
      chains: PreparedChain[];
      obstacles: PreparedObstacle[];
      bpmEvents: Prepared<wrapper.IWrapBPMEvent, 'event'>[];
      njsEvents: Prepared<wrapper.IWrapNJSEvent, 'event'>[];
      rotationEvents: Prepared<wrapper.IWrapRotationEvent, 'event'>[];
   };
   lightshow: Omit<
      wrapper.IWrapLightshow,
      | 'waypoints'
      | 'basicEvents'
      | 'colorBoostEvents'
      | 'lightColorEventBoxGroups'
      | 'lightRotationEventBoxGroups'
      | 'lightTranslationEventBoxGroups'
      | 'fxEventBoxGroups'
   > & {
      waypoints: Prepared<wrapper.IWrapWaypoint, 'event'>[];
      basicEvents: Prepared<wrapper.IWrapBasicEvent, 'event'>[];
      colorBoostEvents: Prepared<wrapper.IWrapColorBoostEvent, 'event'>[];
      lightColorEventBoxGroups: EventGroup<wrapper.IWrapLightColorEventBoxGroup>[];
      lightRotationEventBoxGroups: EventGroup<wrapper.IWrapLightRotationEventBoxGroup>[];
      lightTranslationEventBoxGroups: EventGroup<wrapper.IWrapLightTranslationEventBoxGroup>[];
      fxEventBoxGroups: EventGroup<wrapper.IWrapFxEventBoxGroup>[];
   };
};

/**
 * Reads only metadata guaranteed by the object's preparation or geometry contract.
 * Preparation validates ownership and completeness once, before publishing the object.
 */
export function precalculated<T extends { precalculated: object }>(object: T): T['precalculated'] {
   return object.precalculated;
}

/** Returns an owned construction draft. Throws if owned metadata is missing or malformed. */
export function draftPrecalculated(object: object): IPrecalculatedDraft {
   if (
      !Object.hasOwn(object, 'precalculated') ||
      !('precalculated' in object) ||
      object.precalculated === null ||
      typeof object.precalculated !== 'object' ||
      Array.isArray(object.precalculated)
   ) {
      throw new Error('Missing precalculated metadata.');
   }
   return object.precalculated as IPrecalculatedDraft;
}

/**
 * Replaces metadata with a fresh empty draft, without trusting source-provided cache-like fields.
 * Stores and returns the same draft on the wrapper.
 */
export function resetPrecalculated(object: object): IPrecalculatedDraft {
   const data: IPrecalculatedDraft = {};
   Object.defineProperty(object, 'precalculated', {
      value: data,
      enumerable: true,
      writable: true,
      configurable: true,
   });
   return data;
}

const time = [PrecalculateKey.SECOND_TIME, PrecalculateKey.BEAT_TIME] as const;
const position = [PrecalculateKey.POSITION] as const;
const note = [
   ...time,
   ...position,
   PrecalculateKey.ANGLE,
   PrecalculateKey.COLOR,
   PrecalculateKey.SNAPPED,
] as const;
const slider = [
   ...note,
   PrecalculateKey.TAIL_POSITION,
   PrecalculateKey.TAIL_SECOND_TIME,
   PrecalculateKey.TAIL_BEAT_TIME,
] as const;
const requiredFieldLists = {
   event: time,
   bomb: [...time, ...position],
   note,
   obstacle: [
      ...time,
      ...position,
      PrecalculateKey.DURATION_SECOND_TIME,
      PrecalculateKey.DURATION_BEAT_TIME,
   ],
   arc: [
      ...slider,
      PrecalculateKey.TAIL_ANGLE,
      PrecalculateKey.HEAD_NOTES,
      PrecalculateKey.TAIL_NOTES,
      PrecalculateKey.BEZIER_PATH,
   ],
   chain: [...slider, PrecalculateKey.CHAIN_LINKS],
   link: [...time, ...position, PrecalculateKey.ANGLE],
} as const satisfies {
   [K in keyof PrecalculatedByKind]: readonly (keyof PrecalculatedByKind[K])[];
};

// Each list permits only its kind's keys above and must include every required key below.
// Adding a required metadata field without its validator entry makes that list unassignable.
const requiredFields: {
   [K in keyof PrecalculatedByKind]: Exclude<
      keyof PrecalculatedByKind[K],
      (typeof requiredFieldLists)[K][number]
   > extends never
      ? (typeof requiredFieldLists)[K]
      : never;
} = requiredFieldLists;

function isNumericVector(value: unknown, size: number): boolean {
   if (!Array.isArray(value) || value.length !== size) return false;
   for (let i = 0; i < size; i++) {
      if (!Object.hasOwn(value, i) || typeof value[i] !== 'number') return false;
   }
   return true;
}

function isDenseArrayOf(value: unknown, validItem: (item: unknown) => boolean): boolean {
   if (!Array.isArray(value)) return false;
   for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i) || !validItem(value[i])) return false;
   }
   return true;
}

function hasPreparedKind(value: unknown, kind: 'note' | 'link'): boolean {
   if (
      value === null ||
      typeof value !== 'object' ||
      !Object.hasOwn(value, 'precalculated') ||
      !('precalculated' in value)
   )
      return false;
   const data = value.precalculated;
   // References were finalized at their own boundary. Do not revisit their graph or cycles.
   return (
      data !== null &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      Object.hasOwn(data, 'kind') &&
      'kind' in data &&
      data.kind === kind
   );
}

function isValidField(key: keyof IPrecalculatedFields, value: unknown): boolean {
   switch (key) {
      case PrecalculateKey.SNAPPED:
         return typeof value === 'boolean';
      case PrecalculateKey.POSITION:
      case PrecalculateKey.TAIL_POSITION:
         return isNumericVector(value, 2);
      case PrecalculateKey.COLOR:
         return isNumericVector(value, 3) || isNumericVector(value, 4);
      case PrecalculateKey.BEZIER_PATH:
         return isDenseArrayOf(value, (point) => isNumericVector(point, 3));
      case PrecalculateKey.HEAD_NOTES:
      case PrecalculateKey.TAIL_NOTES:
         return isDenseArrayOf(value, (note) => hasPreparedKind(note, 'note'));
      case PrecalculateKey.CHAIN_LINKS:
         return isDenseArrayOf(value, (link) => hasPreparedKind(link, 'link'));
      default:
         return typeof value === 'number';
   }
}

/**
 * Validates an owned draft's required fields, then marks its explicit object kind.
 * Call once at a preparation boundary, never for individual reads. Does not alter customData.
 * Numeric NaN/Infinity are retained for invalid-object checks; this validates completeness,
 * not chart validity. Throws for missing or wrongly shaped metadata.
 */
export function finishPrecalculated<T extends object, K extends keyof PrecalculatedByKind>(
   object: T,
   kind: K,
): asserts object is Prepared<T, K> {
   const data = draftPrecalculated(object);
   for (const key of requiredFields[kind]) {
      if (!Object.hasOwn(data, key) || !isValidField(key, data[key]))
         throw new Error(`Incomplete ${kind} metadata: ${key}.`);
   }
   Object.assign(data, { kind });
}
