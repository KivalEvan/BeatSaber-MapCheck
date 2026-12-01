import { getLogger, type IContributor, type wrapper } from 'bsmap';
import type { IBeatmapAudio, IBeatmapContainer } from '../container.ts';
import type { IContributorImage } from '../contributor.ts';
import type { IImageData } from '../image.ts';
import {
   isInfoFile,
   loadArchive,
   type ArchiveResourceKind,
   type IArchiveFile,
   type IMapArchive,
} from './archive.ts';
import { extractBeatmaps, extractBpmInfo, extractInfoWithVersion } from './index.ts';
import { PREPARATION_LIMITS } from './resourceLimits.ts';
import type { IMapParseOptions, IMapSchemaIssue, SchemaErrorReporter } from './schemaCheck.ts';

export interface IMapPreparationOptions {
   readonly load: {
      readonly audio: boolean;
      readonly cover: boolean;
      readonly contributor: boolean;
   };
   readonly parse: IMapParseOptions;
}

export interface IMapPreparationProgress {
   readonly completed: number;
   readonly total: number;
   readonly percentage: number;
   readonly status: string;
}

export interface IPreparedMap {
   info: wrapper.IWrapInfo;
   serializedInfoVersion?: string;
   beatmaps: IBeatmapContainer[];
   nested: boolean;
   contributors: IContributorImage[];
   cover?: IImageData;
   audioInfo: IBeatmapAudio | null;
   readonly duration: number | null;
   readonly warnings?: readonly string[];
   readonly schemaIssues?: readonly IMapSchemaIssue[];
}

function tag(name: string) {
   return ['worker', name];
}

const supportedImageExtensions = new Set([
   'avif',
   'bmp',
   'gif',
   'jpg',
   'jpeg',
   'png',
   'svg',
   'webp',
]);

function imageMimeType(filename: string): string {
   const extension = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
   if (!supportedImageExtensions.has(extension)) {
      return 'application/octet-stream';
   }

   const subtype = extension === 'jpg' ? 'jpeg' : extension === 'svg' ? 'svg+xml' : extension;
   return `image/${subtype}`;
}

const mediaLogSource = {
   cover: 'extractCover',
   contributor: 'extractContributors',
   audio: 'extractAudio',
} as const;

function archiveMedia(zip: IMapArchive, path: string, load: IMapPreparationOptions['load']) {
   function read<T>(
      kind: keyof typeof mediaLogSource,
      filename: string,
      logger: ReturnType<typeof getLogger>,
      convert: (file: IArchiveFile, filename: string) => T,
   ): T | undefined {
      const file = load[kind] ? zip.file(path + filename) : undefined;
      const source = mediaLogSource[kind];
      if (!file) {
         const suffix = kind === 'audio' ? 'does not exist.' : 'does not exists.';
         logger?.tError(tag(source), `${filename} ${suffix}`);
         return undefined;
      }
      try {
         return convert(file, filename);
      } catch (error) {
         logger?.tError(tag(source), error);
         return undefined;
      }
   }

   function image(file: IArchiveFile, filename: string): IImageData {
      return { data: file.arrayBuffer(), mimeType: imageMimeType(filename) };
   }

   return {
      async cover(filename: string) {
         const logger = getLogger();
         logger?.tInfo(tag('extractCover'), 'Loading cover image');
         return read('cover', filename, logger, image);
      },
      async contributors(entries: readonly IContributor[]): Promise<IContributorImage[]> {
         const logger = getLogger();
         return entries.map((contributor) => {
            logger?.tInfo(
               tag('extractContributors'),
               'Loading contributor image ' + contributor._name,
            );
            const data = read('contributor', contributor._iconPath, logger, image);
            return { ...contributor, _image: data ?? null };
         });
      },
      async audio(filename: string) {
         const logger = getLogger();
         logger?.tInfo(tag('extractAudio'), 'Loading audio');
         return read('audio', filename, logger, (file) => file.arrayBuffer());
      },
   };
}

function readContributorEntries(rawContributors: unknown, warnings: string[]): IContributor[] {
   const contributorEntries: IContributor[] = [];
   let malformedContributors = rawContributors !== undefined && !Array.isArray(rawContributors);
   if (Array.isArray(rawContributors)) {
      for (const entry of rawContributors) {
         if (entry && typeof entry._name === 'string') {
            contributorEntries.push({
               _name: entry._name,
               _role: typeof entry._role === 'string' ? entry._role : '',
               _iconPath: typeof entry._iconPath === 'string' ? entry._iconPath : '',
            });
         } else malformedContributors = true;
      }
   }
   if (malformedContributors) warnings.push('Some contributor information could not be read.');
   return contributorEntries;
}

function extractMapResources(
   zip: IMapArchive,
   path: string,
   info: wrapper.IWrapInfo,
   difficultyEntries: readonly wrapper.IWrapInfoBeatmap[],
   contributorEntries: readonly IContributor[],
   load: IMapPreparationOptions['load'],
): void {
   const selectedResources = new Map<string, ArchiveResourceKind>();
   const select = (filename: string | null | undefined, kind: ArchiveResourceKind): void => {
      if (!filename) return;
      const resourcePath = path + filename;
      const selectedKind = selectedResources.get(resourcePath);
      if (selectedKind && selectedKind !== kind) {
         throw new Error('Beatmap resource has conflicting file types.');
      }
      selectedResources.set(resourcePath, kind);
   };
   for (const difficulty of difficultyEntries) {
      select(difficulty.filename, 'json');
      select(difficulty.lightshowFilename, 'json');
   }
   select(info.audio.audioDataFilename, 'json');
   select('BPMInfo.dat', 'json');
   if (load.cover) select(info.coverImageFilename, 'image');
   if (load.contributor) {
      for (const contributor of contributorEntries) {
         select(contributor._iconPath, 'image');
      }
   }
   if (load.audio) select(info.audio.filename, 'audio');
   zip.extract(
      [...selectedResources].map(([resourcePath, kind]) => ({ path: resourcePath, kind })),
   );
}

/** Reports audio during preparation so callers can start decoding before the map is ready. */
export async function prepareMapArchive(
   archive: ArrayBuffer,
   { load, parse }: IMapPreparationOptions,
   {
      onProgress,
      onAudio,
   }: {
      onProgress(progress: IMapPreparationProgress): void;
      onAudio(audio: ArrayBuffer): void;
   },
): Promise<IPreparedMap> {
   const logger = getLogger();
   onProgress({ completed: 0, total: 1, percentage: 0, status: 'Extracting zip' });
   const zip = loadArchive(archive, { safetyChecks: parse.archiveSafetyChecks });

   const roots = new Set(
      zip.paths.filter(isInfoFile).map((entry) => entry.slice(0, entry.lastIndexOf('/') + 1)),
   );
   const path = roots.has('') ? '' : roots.values().next().value;
   if (path === undefined) {
      throw new Error("Couldn't find Info.dat");
   }
   const nested = Boolean(path);
   const warnings: string[] = [];
   const schemaIssues = new Map<string, IMapSchemaIssue>();
   const onSchemaError: SchemaErrorReporter = (filename, message) => {
      if (!schemaIssues.has(filename)) schemaIssues.set(filename, { filename, message });
   };
   if (roots.size > 1)
      warnings.push(`Multiple map folders found. Loaded ${path || 'the archive root'}.`);

   onProgress({ completed: 0, total: 1, percentage: 5, status: 'Parsing map info...' });
   logger?.tInfo(tag('prepareMap'), 'Parsing map info');
   const { info, serializedInfoVersion } = await extractInfoWithVersion(
      zip,
      path,
      parse,
      onSchemaError,
   );
   const difficultyEntries = info.difficulties.slice(0, PREPARATION_LIMITS.difficulties);
   if (difficultyEntries.length !== info.difficulties.length) {
      const message = `Only the first ${PREPARATION_LIMITS.difficulties} difficulty entries fit the preparation budget.`;
      if (parse.dataError) throw new Error(message);
      warnings.push(message);
   }
   const contributorEntries = readContributorEntries(info.customData._contributors, warnings);
   extractMapResources(zip, path, info, difficultyEntries, contributorEntries, load);

   const mapCount = difficultyEntries.length;
   const total = mapCount + 5;
   let completed = 0;
   const pending = new Set(['map', 'cover image', 'contributors image', 'audio', 'audio/BPM data']);
   const reportItem = (name: string, amount = 1, complete = true): void => {
      completed += amount;
      if (complete) {
         pending.delete(name);
      }
      const percentage = 15 + (completed / total) * 65;
      onProgress({
         completed,
         total,
         percentage: Math.min(80, Math.max(15, percentage)),
         status: `Loading ${[...pending].join(', ')}... [${completed}/${total}]`,
      });
   };
   onProgress({ completed: 0, total, percentage: 10, status: 'Parsing map info...' });

   const audioInfoPromise = extractBpmInfo(info, zip, path)
      .catch((error): null => {
         logger?.tError(tag('extractBPMInfo'), error);
         warnings.push(error instanceof Error ? error.message : String(error));
         return null;
      })
      .finally(() => reportItem('audio/BPM data'));

   if (mapCount === 0) {
      pending.delete('map');
   }
   const media = archiveMedia(zip, path, load);
   const coverPromise = media
      .cover(info.coverImageFilename)
      .finally(() => reportItem('cover image'));
   const contributorsPromise = media
      .contributors(contributorEntries)
      .finally(() => reportItem('contributors image'));
   const audioTask = media
      .audio(info.audio.filename)
      .then((audio) => {
         if (audio) onAudio(audio);
      })
      .finally(() => reportItem('audio', 2));

   let mapsCompleted = 0;
   const beatmapsPromise = extractBeatmaps({ ...info, difficulties: difficultyEntries }, zip, {
      path,
      parse,
      audioInfo: audioInfoPromise,
      onWarning: (message) => warnings.push(message),
      onSchemaError,
      onEntrySettled: () => {
         mapsCompleted++;
         reportItem('map', 1, mapsCompleted === mapCount);
      },
   });

   const [audioInfo, cover, contributors, , beatmaps] = await Promise.all([
      audioInfoPromise,
      coverPromise,
      contributorsPromise,
      audioTask,
      beatmapsPromise,
   ] as const);
   if (!beatmaps.length) {
      throw new Error(
         warnings.length ? `No usable difficulties. ${warnings.at(-1)}` : 'No usable difficulties.',
      );
   }
   const infoDuration = info.audio.duration;
   const duration =
      audioInfo?.duration ??
      (Number.isFinite(infoDuration) && infoDuration > 0 ? infoDuration : null);
   return {
      info,
      serializedInfoVersion,
      beatmaps,
      nested,
      contributors,
      ...(cover === undefined ? {} : { cover }),
      audioInfo,
      duration,
      ...(warnings.length ? { warnings } : {}),
      ...(schemaIssues.size ? { schemaIssues: [...schemaIssues.values()] } : {}),
   };
}
