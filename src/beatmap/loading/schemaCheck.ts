import type { IMapParseOptions } from '../../worker/protocol.ts';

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
