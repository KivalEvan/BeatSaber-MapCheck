import type { ColorArray, EnvironmentName, NoteJumpSpeed, TimeProcessor, wrapper } from 'bsmap';
import type * as stats from 'bsmap/extensions/stats';
import type * as swing from 'bsmap/extensions/swing';
import type {
   Prepared,
   PreparedArc,
   PreparedBombNote,
   PreparedColorNote,
   PreparedChain,
   PreparedBeatmap,
} from './precalculate';

export const enum ObjectContainerType {
   OBJECT = -1,
   COLOR,
   BOMB,
   ARC,
   CHAIN,
   LINK,
}

export interface IObjectContainerBase {
   readonly type: ObjectContainerType;
   readonly data: wrapper.IWrapBaseObject;
}

interface TypedObjectContainer<
   Type extends ObjectContainerType,
   Data extends wrapper.IWrapBaseObject,
> extends IObjectContainerBase {
   readonly type: Type;
   readonly data: Data;
}

export type IObjectContainerArc = TypedObjectContainer<ObjectContainerType.ARC, PreparedArc>;
export type IObjectContainerBomb = TypedObjectContainer<ObjectContainerType.BOMB, PreparedBombNote>;
export type IObjectContainerColor = TypedObjectContainer<
   ObjectContainerType.COLOR,
   PreparedColorNote
>;
export type IObjectContainerChain = TypedObjectContainer<ObjectContainerType.CHAIN, PreparedChain>;
export type IObjectContainerLink = TypedObjectContainer<ObjectContainerType.LINK, IChainLink>;

export type IObjectContainer =
   | IObjectContainerColor
   | IObjectContainerBomb
   | IObjectContainerArc
   | IObjectContainerChain
   | IObjectContainerLink;

export interface IBeatmapAudio {
   readonly duration: number | null;
   readonly bpm: { time: number; bpm: number }[];
}

export type IChainLink = Prepared<wrapper.IWrapBaseNote & { chain: PreparedChain }, 'link'>;

export const eventBoxSources = [
   ['color', 'lightColorEventBoxGroups'],
   ['rotate', 'lightRotationEventBoxGroups'],
   ['translate', 'lightTranslationEventBoxGroups'],
   ['fx', 'fxEventBoxGroups'],
] as const;

export type EventBoxCollection = (typeof eventBoxSources)[number][1];

interface IBeatmapContainerBase {
   readonly schemaVersion: string;
   readonly info: wrapper.IWrapInfoBeatmap;
   readonly environment: EnvironmentName;
   readonly originalEnvironment: string;
   readonly requirements: readonly string[] | null;
   readonly saberColors: readonly [ColorArray, ColorArray];
   readonly timeProcessor: TimeProcessor;
   readonly njs: NoteJumpSpeed;
   readonly data: PreparedBeatmap;
   readonly orderedDifficulty: PreparedBeatmap['difficulty'];
   readonly playableRange: { readonly first: number; readonly last: number } | null;
   readonly swingAnalysis: swing.ISwingAnalysis<PreparedColorNote | PreparedChain>;
   readonly noteContainer: IObjectContainer[];
   readonly score: number;
   readonly stats: {
      readonly basicEvents: stats.ICountEvent;
      readonly notes: stats.ICountNote;
      readonly bombs: stats.ICountStatsNote;
      readonly arcs: stats.ICountNote;
      readonly chains: stats.ICountNote;
      readonly obstacles: stats.IObstacleCount;
   } & Readonly<Record<EventBoxCollection, stats.ICountEventBoxGroup>>;
}

type BeatmapVersion = 1 | 2 | 3 | 4;

export type IBeatmapContainer = {
   [Version in BeatmapVersion]: IBeatmapContainerBase & { readonly rawVersion: Version };
}[BeatmapVersion];
