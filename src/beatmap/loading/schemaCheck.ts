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

export function schemaCheckOptions(options: IMapParseOptions) {
   return {
      enabled: options.dataCheck,
      throwOn: {
         missing: options.dataError,
         nullish: options.dataError,
         wrongType: options.dataError,
         notInt: options.dataError,
         notUnsigned: options.dataError,
      },
   };
}

type CheckedMapFile = 'info' | 'difficulty' | 'lightshow';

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
) {
   const configured = schemaCheckOptions(options);
   if (
      !options.dataCheck ||
      !options.dataError ||
      !json ||
      typeof json !== 'object' ||
      Array.isArray(json)
   )
      return configured;

   // Keep version and object-shape failures with the bsmap loader.
   const version = checkedVersion(type, json as Record<string, unknown>);
   if (version === undefined || !isSupportedMajorVersion(type, version)) return configured;

   // Run the same strict validator where the failure can be identified.
   // The subsequent loader still owns deserialization and any conversion errors.
   try {
      validateJSON(
         type,
         json as InferBeatmapSerial<CheckedMapFile>,
         version as InferBeatmapVersion<CheckedMapFile>,
         configured,
      );
   } catch (error) {
      if (error instanceof Error) throw new BeatmapSchemaError(error.message, { cause: error });
      throw error;
   }
   return { enabled: false };
}
