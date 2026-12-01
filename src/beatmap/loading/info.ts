import { getLogger, loadInfo, wrapper } from 'bsmap';
import type { IMapParseOptions } from '../../worker/protocol.ts';
import type { IMapArchive } from './archive.ts';
import { DEFAULT_MAP_PARSE_OPTIONS, checkedSchemaOptions } from './schemaCheck.ts';

function tag(name: string) {
   return ['load', name];
}

function infoFileAt(zip: IMapArchive, path: string) {
   return (
      zip.file(path + 'Info.dat') ||
      zip.file(path + 'info.dat') ||
      zip.file(path + 'Info.json') ||
      zip.file(path + 'info.json')
   );
}

function serializedInfoVersion(serializedInfo: unknown): string | undefined {
   if (
      typeof serializedInfo !== 'object' ||
      serializedInfo === null ||
      Array.isArray(serializedInfo)
   )
      return undefined;
   const info = serializedInfo as { version?: unknown; _version?: unknown };
   if (typeof info.version === 'string') return info.version;
   if (typeof info._version === 'string') return info._version;
   return undefined;
}

/**
 * Loads Info data and retains its version string from the same JSON parse.
 * @param zip Archive that contains the Info file.
 * @param path Archive directory prefix, including a trailing slash when nonempty.
 * @param parseOptions Controls schema validation during loading.
 * @returns Wrapped Info and its original version, which is undefined if no version string exists.
 * @throws If the Info file is missing, contains invalid JSON, or fails configured validation.
 */
export async function extractInfoWithVersion(
   zip: IMapArchive,
   path = '',
   parseOptions: IMapParseOptions = DEFAULT_MAP_PARSE_OPTIONS,
): Promise<{
   readonly info: wrapper.IWrapInfo;
   readonly serializedInfoVersion: string | undefined;
}> {
   const logger = getLogger();
   const infoFile = infoFileAt(zip, path);
   if (!infoFile) {
      throw new Error("Couldn't find Info.dat");
   }
   logger?.tInfo(tag('extractInfo'), `loading info`);
   const serializedInfo = JSON.parse(infoFile.text());
   const infoVersion = serializedInfoVersion(serializedInfo);
   const info = loadInfo(serializedInfo, {
      schemaCheck: checkedSchemaOptions('info', serializedInfo, parseOptions),
   });
   return { info, serializedInfoVersion: infoVersion };
}

export async function extractInfo(
   zip: IMapArchive,
   path = '',
   parseOptions: IMapParseOptions = DEFAULT_MAP_PARSE_OPTIONS,
): Promise<wrapper.IWrapInfo> {
   return (await extractInfoWithVersion(zip, path, parseOptions)).info;
}
