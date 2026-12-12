import type { CheckId } from './order.ts';
import type { wrapper } from 'bsmap';
import type { IBeatmapContainer } from '../../beatmap/container';
import type { IMapSchemaIssue } from '../../beatmap/loading/schemaCheck';

export interface ICheckArgs {
   readonly audioDuration: number | null;
   readonly mapDuration: number | null;
   readonly beatmap: IBeatmapContainer;
   readonly info: wrapper.IWrapInfo;
}

export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | IJsonObject | IJsonArray;
export interface IJsonObject {
   readonly [key: string]: JsonValue;
}
export interface IJsonArray extends ReadonlyArray<JsonValue> {}

export type CheckCategory = 'note' | 'event' | 'obstacle' | 'other' | 'general';
export type CheckSeverity = 'info' | 'warning' | 'error' | 'rank';

export interface IControlOption {
   readonly label: string;
   readonly value: JsonPrimitive;
}

interface IControlSpecBase {
   readonly label: string;
   readonly description?: string;
}

export interface IToggleControlSpec extends IControlSpecBase {
   readonly type: 'toggle';
   readonly key: string;
   readonly container?: 'block';
}

export interface INumberControlSpec extends IControlSpecBase {
   readonly type: 'number';
   readonly key: string;
   readonly min?: number;
   readonly max?: number;
   readonly step?: number;
   readonly integer?: boolean;
   readonly absolute?: boolean;
   readonly decimals?: number;
   readonly breakBefore?: boolean;
   readonly clampMin?: boolean;
}

export interface ITextControlSpec extends IControlSpecBase {
   readonly type: 'text';
   readonly key: string;
   readonly parse?: 'positive-integers';
}

export interface ISelectControlSpec extends IControlSpecBase {
   readonly type: 'select';
   readonly key: string;
   readonly options: readonly IControlOption[];
}

export interface IRadioControlSpec extends IControlSpecBase {
   readonly type: 'radio';
   readonly key: string;
   readonly options: readonly IControlOption[];
   readonly group: string;
   readonly breakBefore?: boolean;
}

export interface IGroupControlSpec extends IControlSpecBase {
   readonly type: 'group';
   readonly controls: readonly ControlSpec[];
   readonly container?: 'list';
}

export interface ITempoInputControlSpec extends IControlSpecBase {
   readonly type: 'tempo';
   readonly key: string;
   readonly storedUnit: 'seconds';
   readonly beatLabel: string;
   readonly min?: number;
   readonly max?: number;
   readonly step?: number;
   readonly beatMin?: number;
   readonly beatMax?: number;
   readonly beatStep?: number;
   readonly breakBefore?: boolean;
   readonly absolute?: boolean;
   readonly decimals?: number;
   readonly maximumKey?: string;
}

export type ControlSpec =
   | IToggleControlSpec
   | INumberControlSpec
   | ITextControlSpec
   | ISelectControlSpec
   | IRadioControlSpec
   | IGroupControlSpec
   | ITempoInputControlSpec;

export interface ICheckDefinition<P extends IJsonObject> {
   readonly id: string;
   readonly version: number;
   readonly category: CheckCategory;
   readonly title: string;
   readonly description: string;
   readonly order: {
      readonly input: number;
      readonly output: number;
   };
   readonly defaults: P & { readonly enabled: boolean };
   readonly controls: readonly ControlSpec[];
}

export interface IRichTextPartText {
   readonly type: 'text';
   readonly text: string;
}

export interface IRichTextPartEmphasis {
   readonly type: 'emphasis';
   readonly text: string;
}

export interface IRichTextPartLink {
   readonly type: 'link';
   readonly text: string;
   readonly href: string;
}

export interface IRichTextPartAction {
   readonly type: 'action';
   readonly text: string;
   readonly action: string;
}

export type RichTextPart =
   IRichTextPartText | IRichTextPartEmphasis | IRichTextPartLink | IRichTextPartAction;
export type RichTextDto = readonly RichTextPart[];

export interface ILocationRef {
   readonly source: string;
   readonly index: number;
   readonly beat: number;
   readonly adjustedBeat?: number;
   readonly seconds?: number;
   readonly bookmark?: boolean;
}

export interface IGroupLocationRef {
   readonly group: ILocationRef;
   readonly groupId: number;
   readonly boxIndex: number;
   readonly item: ILocationRef;
}

export interface ICheckResult {
   readonly id: string;
   readonly checkId: string;
   readonly code: string;
   readonly severity?: CheckSeverity;
   readonly message: RichTextDto;
   readonly numbers?: readonly number[];
   readonly locations?: readonly ILocationRef[];
   readonly groupLocations?: readonly IGroupLocationRef[];
}

export interface ICheckResourceFacts {
   readonly requested: boolean;
   readonly loaded: boolean;
   readonly source: string | null;
}

export interface ICheckCoverResourceFacts extends ICheckResourceFacts {
   readonly decoded?: {
      readonly width: number;
      readonly height: number;
   };
}

export interface ICheckLoadFacts {
   readonly nestedZip: boolean;
   readonly audio: ICheckResourceFacts;
   readonly cover: ICheckCoverResourceFacts;
}

export interface ICheckRunMetadata {
   readonly loadId: string;
   readonly runId: string;
   readonly scope: 'initial' | 'selected' | 'all' | 'general';
}

export interface ICheckDeterministicFacts {
   readonly date: {
      readonly day: number;
      readonly month: number;
   };
   readonly aprilFooled: number;
}

interface ICheckContextBase {
   readonly allDifficulties: readonly IBeatmapContainer[];
   readonly info: wrapper.IWrapInfo;
   readonly audioDuration: number | null;
   readonly mapDuration: number | null;
   readonly load: ICheckLoadFacts;
   readonly facts: ICheckDeterministicFacts;
   readonly run: ICheckRunMetadata;
}

export interface IGeneralCheckContext extends ICheckContextBase {
   readonly target: 'general';
   readonly beatmap: null;
   readonly schemaIssues?: readonly IMapSchemaIssue[];
}

export interface IDifficultyCheckContext extends ICheckContextBase {
   readonly target: 'difficulty';
   readonly beatmap: IBeatmapContainer;
}

export type CheckContext = IGeneralCheckContext | IDifficultyCheckContext;

export interface ICheckExecutor<P extends IJsonObject, Id extends string = CheckId> {
   readonly id: Id;
   run(
      context: CheckContext,
      params: P & { readonly enabled: boolean },
      signal: AbortSignal,
   ): ICheckResult[] | Promise<ICheckResult[]>;
}

export interface ICheckParameterSnapshot {
   readonly [checkId: string]: IJsonObject & { readonly enabled: boolean };
}

export interface IAnalysisFailure {
   readonly checkId: string;
   readonly contextIndex: number;
   readonly target: CheckContext['target'];
   readonly name: string;
   readonly message: string;
}

export interface IAnalysisProgress {
   readonly loadId: string;
   readonly runId: string;
   readonly scope: ICheckRunMetadata['scope'];
   readonly completed: number;
   readonly total: number;
   readonly checkId: string;
   readonly contextIndex: number;
   readonly target: CheckContext['target'];
   readonly status: 'completed' | 'failed';
}

export interface IDifficultyAnalysisSnapshot {
   readonly characteristic: string;
   readonly difficulty: string;
   readonly results: readonly ICheckResult[];
}

export interface IAnalysisSnapshot {
   readonly loadId: string;
   readonly runId: string;
   readonly scope: ICheckRunMetadata['scope'];
   readonly general: readonly ICheckResult[];
   readonly difficulties: readonly IDifficultyAnalysisSnapshot[];
   readonly failures: readonly IAnalysisFailure[];
}
