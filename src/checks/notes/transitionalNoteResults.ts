import type { CheckId, IToggleCheckParams } from '../../types/checks/order.ts';
import type {
   ICheckArgs,
   CheckContext,
   ICheckResult,
   ICheckExecutor,
   IJsonObject,
   ILocationRef,
} from '../../types/checks/contracts.ts';
import { PrecalculateKey, precalculated } from '../../beatmap/precalculate';

export interface INoteResultTime {
   readonly kind: 'time';
   readonly code: string;
   readonly label: string;
   readonly severity?: ICheckResult['severity'];
   readonly values: readonly object[];
}

export interface INoteResultString {
   readonly kind: 'string';
   readonly code: string;
   readonly label: string;
   readonly severity?: ICheckResult['severity'];
   readonly text: string;
}

export type NoteResult = INoteResultTime | INoteResultString;

export function timedNoteResult(
   severity: INoteResultTime['severity'],
   code: string,
   label: string,
   values: readonly object[],
): INoteResultTime {
   return { severity, code, label, kind: 'time', values };
}

export function appendTimedNoteResult(
   results: NoteResult[],
   severity: INoteResultTime['severity'],
   code: string,
   label: string,
   values: readonly object[],
): void {
   if (values.length) results.push(timedNoteResult(severity, code, label, values));
}

export type TransitionalNoteRunner<P> = (
   args: ICheckArgs,
   params: P,
   signal: AbortSignal,
) => NoteResult[];

// Source objects and their grid-space analysis copies share prepared metadata.
function locationKey(value: object): object {
   return 'precalculated' in value &&
      typeof value.precalculated === 'object' &&
      value.precalculated !== null
      ? value.precalculated
      : value;
}

type LocationLookup = Map<object, { source: string; index: number }>;
const locationLookupCache = new WeakMap<object, LocationLookup>();

function toArgs(context: CheckContext): ICheckArgs {
   if (context.target !== 'difficulty')
      throw new Error('Note check requires a difficulty beatmap.');
   return {
      beatmap: context.beatmap,
      info: context.info,
      audioDuration: context.audioDuration,
      mapDuration: context.mapDuration,
   };
}

function locationLookup(context: CheckContext): LocationLookup {
   if (context.target !== 'difficulty')
      throw new Error('Note check requires a difficulty beatmap.');
   const difficulty = context.beatmap.data.difficulty;
   const noteContainer = context.beatmap.noteContainer;
   const cached = locationLookupCache.get(noteContainer);
   if (cached) return cached;
   const sources: readonly [string, readonly object[]][] = [
      ['colorNote', difficulty.colorNotes],
      ['bombNote', difficulty.bombNotes],
      ['arc', difficulty.arcs],
      ['chain', difficulty.chains],
      [
         'chainLink',
         difficulty.chains.flatMap(
            (chain) => precalculated(chain)[PrecalculateKey.CHAIN_LINKS] ?? [],
         ),
      ],
   ];
   const lookup = new Map<object, { source: string; index: number }>();
   for (const [source, values] of sources) {
      for (let index = 0; index < values.length; index++) {
         const value = locationKey(values[index]);
         if (!lookup.has(value)) lookup.set(value, { source, index });
      }
   }
   locationLookupCache.set(noteContainer, lookup);
   return lookup;
}

export function noteLocation(context: CheckContext, value: object): ILocationRef {
   return location(locationLookup(context), value);
}

function location(
   lookup: ReadonlyMap<object, { source: string; index: number }>,
   value: object,
): ILocationRef {
   const found = lookup.get(locationKey(value));
   if (found)
      return {
         ...found,
         beat: (value as { time: number }).time,
      };
   throw new Error('Note check could not identify an output object.');
}

export function runTransitionalNote<P>(
   id: string,
   context: CheckContext,
   params: P,
   signal: AbortSignal,
   runner: TransitionalNoteRunner<P>,
): ICheckResult[] {
   if (signal.aborted) return [];
   const outputs = runner(toArgs(context), params, signal);
   if (signal.aborted) return [];
   const lookup = outputs.some((output) => output.kind === 'time' && output.values.length)
      ? locationLookup(context)
      : undefined;
   return outputs.map((output) => ({
      id: `${id}.${output.code}`,
      checkId: id,
      code: output.code,
      message: [
         { type: 'text' as const, text: output.label },
         ...(output.kind === 'string' ? [{ type: 'text' as const, text: output.text }] : []),
      ],
      ...(output.severity === undefined ? {} : { severity: output.severity }),
      ...(output.kind === 'time'
         ? { locations: output.values.map((value) => location(lookup!, value)) }
         : {}),
   }));
}

export function createNoteExecutor<P extends IJsonObject>(
   id: CheckId,
   runner: TransitionalNoteRunner<P>,
): ICheckExecutor<P> {
   return {
      id,
      run(context, params, signal) {
         return runTransitionalNote(id, context, params, signal, runner);
      },
   };
}

export function createTimedNoteExecutor(
   id: CheckId,
   severity: INoteResultTime['severity'],
   code: string,
   label: string,
   find: (args: ICheckArgs, signal: AbortSignal) => readonly object[],
): ICheckExecutor<IToggleCheckParams> {
   return createNoteExecutor<IToggleCheckParams>(id, (args, _params, signal) => {
      const values = find(args, signal);
      return values.length ? [timedNoteResult(severity, code, label, values)] : [];
   });
}
