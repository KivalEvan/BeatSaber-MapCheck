import {
   implicitVersion,
   isSupportedMajorVersion,
   parseMajorVersion,
   retrieveVersion,
   validateJSON,
   type InferBeatmapSerial,
   type InferBeatmapVersion,
} from 'bsmap';
import { BeatmapSchemaError } from './schemaError.ts';

export interface IMapParseOptions {
   readonly sorting: boolean;
   readonly dataCheck: boolean;
   readonly dataError: boolean;
   /** Enables ZIP CRC verification and JSON value/nesting scans. Defaults to false. */
   readonly archiveSafetyChecks?: boolean;
}

export const DEFAULT_MAP_PARSE_OPTIONS: Readonly<IMapParseOptions> = Object.freeze({
   sorting: true,
   dataCheck: true,
   dataError: true,
   archiveSafetyChecks: false,
});

export function schemaCheckOptions(options: IMapParseOptions, strict = options.dataError) {
   return {
      enabled: options.dataCheck,
      throwOn: {
         missing: strict,
         nullish: strict,
         wrongType: strict,
         notInt: strict,
         notUnsigned: strict,
      },
   };
}

type CheckedMapFile = 'info' | 'difficulty' | 'lightshow';

export interface IMapSchemaIssue {
   readonly filename: string;
   readonly message: string;
}

export type SchemaErrorReporter = (filename: string, message: string) => void;

function checkedVersion(type: CheckedMapFile, json: Record<string, unknown>) {
   const rawVersion = retrieveVersion(json);
   if (typeof rawVersion === 'string') return parseMajorVersion(rawVersion);
   if (
      rawVersion !== undefined ||
      Object.hasOwn(json, '_version') ||
      Object.hasOwn(json, 'version')
   )
      return undefined;
   if (
      type === 'info' &&
      Object.hasOwn(json, 'songName') &&
      Object.hasOwn(json, 'difficultyLevels')
   )
      return 1;
   return Number(implicitVersion(type).at(0));
}

export function checkedSchemaOptions(
   type: CheckedMapFile,
   json: unknown,
   options: IMapParseOptions,
   reportError?: (message: string) => void,
) {
   const strict = options.dataError || reportError !== undefined;
   const configured = schemaCheckOptions(options, strict);
   if (!options.dataCheck || !strict || !json || typeof json !== 'object' || Array.isArray(json))
      return configured;

   // Keep version and object-shape failures with the bsmap loader.
   const version = checkedVersion(type, json as Record<string, unknown>);
   if (version === undefined || !isSupportedMajorVersion(type, version)) return configured;

   // Check once so the loader can deserialize the same data even after a schema finding.
   try {
      validateJSON(
         type,
         json as InferBeatmapSerial<CheckedMapFile>,
         version as InferBeatmapVersion<CheckedMapFile>,
         configured,
      );
   } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (!reportError) throw new BeatmapSchemaError(error.message, { cause: error });
      reportError(error.message);
   }
   return { enabled: false };
}
