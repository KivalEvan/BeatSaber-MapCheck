import type { EnvironmentName, NoteJumpSpeed, TimeProcessor, wrapper } from 'bsmap';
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

export interface IObjectContainerArc extends IObjectContainerBase {
   readonly type: ObjectContainerType.ARC;
   readonly data: PreparedArc;
}

export interface IObjectContainerBomb extends IObjectContainerBase {
   readonly type: ObjectContainerType.BOMB;
   readonly data: PreparedBombNote;
}

export interface IObjectContainerColor extends IObjectContainerBase {
   readonly type: ObjectContainerType.COLOR;
   readonly data: PreparedColorNote;
}

export interface IObjectContainerChain extends IObjectContainerBase {
   readonly type: ObjectContainerType.CHAIN;
   readonly data: PreparedChain;
}

export interface IObjectContainerLink extends IObjectContainerBase {
   readonly type: ObjectContainerType.LINK;
   readonly data: IChainLink;
}

export type IObjectContainer =
   | IObjectContainerColor
   | IObjectContainerBomb
   | IObjectContainerArc
   | IObjectContainerChain
   | IObjectContainerLink;

export interface IBeatmapAudio {
   readonly duration: number;
   readonly bpm: { time: number; bpm: number }[];
}

export type IChainLink = Prepared<wrapper.IWrapBaseNote & { chain: PreparedChain }, 'link'>;

interface IBeatmapContainerBase {
   readonly schemaVersion: string;
   readonly info: wrapper.IWrapInfoBeatmap;
   readonly environment: EnvironmentName;
   readonly timeProcessor: TimeProcessor;
   readonly njs: NoteJumpSpeed;
   readonly data: PreparedBeatmap;
   readonly swingAnalysis: swing.ISwingAnalysis<PreparedColorNote | PreparedChain>;
   readonly noteContainer: IObjectContainer[];
   readonly score: number;
   readonly stats: {
      readonly basicEvents: stats.ICountEvent;
      readonly lightColorEventBoxGroups: stats.ICountEventBoxGroup;
      readonly lightRotationEventBoxGroups: stats.ICountEventBoxGroup;
      readonly lightTranslationEventBoxGroups: stats.ICountEventBoxGroup;
      readonly fxEventBoxGroups: stats.ICountEventBoxGroup;
      readonly notes: stats.ICountNote;
      readonly bombs: stats.ICountStatsNote;
      readonly arcs: stats.ICountNote;
      readonly chains: stats.ICountNote;
      readonly obstacles: stats.IObstacleCount;
   };
}

interface IBeatmapContainerV1 extends IBeatmapContainerBase {
   readonly rawVersion: 1;
}

interface IBeatmapContainerV2 extends IBeatmapContainerBase {
   readonly rawVersion: 2;
}

interface IBeatmapContainerV3 extends IBeatmapContainerBase {
   readonly rawVersion: 3;
}

interface IBeatmapContainerV4 extends IBeatmapContainerBase {
   readonly rawVersion: 4;
}

export type IBeatmapContainer =
   IBeatmapContainerV1 | IBeatmapContainerV2 | IBeatmapContainerV3 | IBeatmapContainerV4;
