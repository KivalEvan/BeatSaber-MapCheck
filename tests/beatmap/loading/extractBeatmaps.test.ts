import { loadInfo } from 'bsmap';
import type { wrapper } from 'bsmap';
import * as bsmap from 'bsmap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractBeatmaps } from '../../../src/beatmap/loading/beatmap.ts';
import type { IBeatmapContainer } from '../../../src/beatmap/container.ts';
import type { IMapArchive } from '../../../src/beatmap/loading/archive.ts';
import type { IMapParseOptions } from '../../../src/beatmap/loading/schemaCheck.ts';
import { PrecalculateKey, precalculated } from '../../../src/beatmap/precalculate.ts';

vi.mock('bsmap', async (importOriginal) => {
   const actual = await importOriginal<typeof import('bsmap')>();
   return {
      ...actual,
      loadDifficulty: vi.fn(actual.loadDifficulty),
      loadLightshow: vi.fn(actual.loadLightshow),
      getLogger: vi.fn(actual.getLogger),
      validateJSON: vi.fn(actual.validateJSON),
   };
});

const STRICT_PARSE_OPTIONS: IMapParseOptions = {
   sorting: false,
   dataCheck: false,
   dataError: true,
};
const LENIENT_PARSE_OPTIONS: IMapParseOptions = {
   ...STRICT_PARSE_OPTIONS,
   dataError: false,
};
const AUDIO_INFO = {
   duration: 10,
   bpm: [{ time: 0, bpm: 120 }],
};

const SHARED_LIGHTSHOW = 'Shared.lightshow.dat';
const SHARED_RESOURCE_PATHS = { filename: 'Shared.dat', lightshowFilename: SHARED_LIGHTSHOW };

interface DifficultySpec {
   readonly difficulty: string;
   readonly filename: string;
   readonly lightshowFilename: string;
   readonly njs?: number;
   readonly njsOffset?: number;
   readonly environmentId?: number;
   readonly editorOffset?: number;
}

interface ArchiveHarness {
   readonly archive: IMapArchive;
   readonly textCalls: ReadonlyMap<string, number>;
}

function makeInfo(specs: readonly DifficultySpec[]): wrapper.IWrapInfo {
   const info = loadInfo(
      {
         _version: '2.0.0',
         _songName: 'Synthetic map',
         _songSubName: '',
         _songAuthorName: 'Map Check',
         _levelAuthorName: 'Map Check',
         _beatsPerMinute: 120,
         _songTimeOffset: 0,
         _shuffle: 0,
         _shufflePeriod: 0.5,
         _previewStartTime: 0,
         _previewDuration: 10,
         _songFilename: 'Synthetic.ogg',
         _coverImageFilename: '',
         _environmentName: 'DefaultEnvironment',
         _difficultyBeatmapSets: [
            {
               _beatmapCharacteristicName: 'Standard',
               _difficultyBeatmaps: specs.map((spec, index) => ({
                  _difficulty: spec.difficulty,
                  _difficultyRank: index + 1,
                  _beatmapFilename: spec.filename,
                  _noteJumpMovementSpeed: spec.njs ?? 10,
                  _noteJumpStartBeatOffset: spec.njsOffset ?? 0,
                  ...(spec.editorOffset === undefined
                     ? {}
                     : { _customData: { _editorOffset: spec.editorOffset } }),
               })),
            },
         ],
      },
      { schemaCheck: { enabled: false } },
   );

   info.difficulties.forEach((difficulty, index) => {
      difficulty.lightshowFilename = specs[index].lightshowFilename;
      if (specs[index].environmentId !== undefined) {
         difficulty.environmentId = specs[index].environmentId;
      }
   });
   return info;
}

function makeArchive(entries: Readonly<Record<string, string>>): ArchiveHarness {
   const textCalls = new Map<string, number>();
   const archive: IMapArchive = {
      paths: Object.keys(entries),
      extract() {},
      file(path) {
         const source = entries[path];
         if (source === undefined) return undefined;
         return {
            text() {
               textCalls.set(path, (textCalls.get(path) ?? 0) + 1);
               return source;
            },
            arrayBuffer() {
               return new TextEncoder().encode(source).buffer as ArrayBuffer;
            },
         };
      },
   };
   return { archive, textCalls };
}

function difficultyJson(beat: number): string {
   return JSON.stringify({
      version: '4.0.0',
      colorNotes: [{ b: beat, i: 0 }],
      colorNotesData: [{ c: 0, x: 0, y: 0, d: 1 }],
      customData: {},
   });
}

function lightshowJson(beat = 2): string {
   return JSON.stringify({
      version: '4.0.0',
      basicEvents: [{ b: beat, i: 0 }],
      basicEventsData: [{ t: 0, i: 1, f: 1 }],
      customData: {},
   });
}

function lightshowWithBoxGroupJson(beat = 2): string {
   return JSON.stringify({
      version: '4.0.0',
      basicEvents: [{ b: beat, i: 0 }],
      basicEventsData: [{ t: 0, i: 1, f: 1 }],
      eventBoxGroups: [
         {
            t: 1,
            g: 0,
            e: [{ e: 0, f: 0, l: [{ b: beat + 2, i: 0 }] }],
         },
      ],
      indexFilters: [{ c: 0, n: 0, t: 1, p: 0 }],
      lightColorEventBoxes: [{ w: 1, d: 0, s: 0, t: 1, e: [{ l: 0, i: 0, f: 0 }] }],
      lightColorEvents: [{ t: 0, i: 1, f: 50000 }],
      customData: {},
   });
}

/**
 * bsmap declares the box `easing` as a scalar but retains the raw serialized
 * array from the v4 lightshow JSON at runtime; this reads that leaked graph.
 */
function boxEasingLeaves(box: unknown): Record<string, unknown>[] {
   return (box as { easing: Record<string, unknown>[] }).easing;
}

function makeSharedLightshowFixture(lightshow: string, easyEditorOffset?: number) {
   const easy = { difficulty: 'Easy', filename: 'Easy.dat', lightshowFilename: SHARED_LIGHTSHOW };
   const normal = {
      difficulty: 'Normal',
      filename: 'Normal.dat',
      lightshowFilename: SHARED_LIGHTSHOW,
   };
   return {
      info: makeInfo([{ ...easy, editorOffset: easyEditorOffset }, normal]),
      ...makeArchive({
         [easy.filename]: difficultyJson(1),
         [normal.filename]: difficultyJson(2),
         [SHARED_LIGHTSHOW]: lightshow,
      }),
   };
}

function countFor(calls: ReadonlyMap<string, number>, path: string): number {
   return calls.get(path) ?? 0;
}

async function resetBsmapLoaderMocks(): Promise<void> {
   const actual = await vi.importActual<typeof import('bsmap')>('bsmap');
   vi.mocked(bsmap.loadDifficulty).mockImplementation(actual.loadDifficulty);
   vi.mocked(bsmap.loadLightshow).mockImplementation(actual.loadLightshow);
}

beforeEach(resetBsmapLoaderMocks);

afterEach(async () => {
   await resetBsmapLoaderMocks();
   vi.clearAllMocks();
   vi.restoreAllMocks();
});

function loadMaps(info: wrapper.IWrapInfo, archive: IMapArchive, parse = STRICT_PARSE_OPTIONS) {
   return extractBeatmaps(info, archive, { parse, audioInfo: AUDIO_INFO });
}

function observeEntries(info: wrapper.IWrapInfo, archive: IMapArchive) {
   type Outcome = PromiseSettledResult<IBeatmapContainer | null>;
   const entries: Outcome[] = [];
   let pending = info.difficulties.length;
   let resolve!: (outcomes: Outcome[]) => void;
   const settled = new Promise<Outcome[]>((complete) => (resolve = complete));
   const batch = extractBeatmaps(info, archive, {
      parse: STRICT_PARSE_OPTIONS,
      audioInfo: AUDIO_INFO,
      onEntrySettled(index, outcome) {
         entries[index] = outcome;
         if (--pending === 0) resolve(entries);
      },
   });
   return { batch, settled };
}

async function extractedEntries(info: wrapper.IWrapInfo, archive: IMapArchive) {
   const { batch, settled } = observeEntries(info, archive);
   await batch;
   return (await settled).map((entry) => {
      if (entry.status === 'rejected') throw entry.reason;
      return entry.value;
   });
}

describe('extractBeatmaps shared resources', () => {
   it('keeps repeated aliases in Info order while sharing one prepared resource', async () => {
      const info = makeInfo([
         { difficulty: 'Easy', ...SHARED_RESOURCE_PATHS },
         { difficulty: 'Easy', ...SHARED_RESOURCE_PATHS },
      ]);
      // Unused Info metadata must not prevent equivalent preparation sharing.
      info.difficulties[1].authors.mappers = ['Alias author'];
      info.difficulties[1].customData._requirements = [];
      info.difficulties[1].customData._editorOffset = 0;
      const { archive, textCalls } = makeArchive({
         'Shared.dat': difficultyJson(1),
         'Shared.lightshow.dat': lightshowJson(),
      });
      const loadDifficulty = vi.mocked(bsmap.loadDifficulty);
      const loadLightshow = vi.mocked(bsmap.loadLightshow);
      const maps = await extractedEntries(info, archive);

      expect(maps).toHaveLength(2);
      expect(maps[0]).not.toBeNull();
      expect(maps[1]).not.toBeNull();
      expect(maps[0]).not.toBe(maps[1]);
      expect(maps[0]!.info).toBe(info.difficulties[0]);
      expect(maps[1]!.info).toBe(info.difficulties[1]);
      expect(maps[0]!.data).toBe(maps[1]!.data);
      expect(maps[0]!.data.lightshow).toBe(maps[1]!.data.lightshow);
      expect(maps[0]!.noteContainer).toBe(maps[1]!.noteContainer);
      expect(countFor(textCalls, 'Shared.dat')).toBe(1);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
      expect(loadDifficulty).toHaveBeenCalledOnce();
      expect(loadLightshow).toHaveBeenCalledOnce();
   });

   it('prepares aliases with their own NJS, timing and context', async () => {
      const info = makeInfo([
         {
            difficulty: 'Easy',
            ...SHARED_RESOURCE_PATHS,
            njs: 12,
            njsOffset: 1.5,
            editorOffset: 2,
         },
         {
            difficulty: 'Normal',
            ...SHARED_RESOURCE_PATHS,
            njs: 18,
            njsOffset: 4,
            environmentId: 1,
            editorOffset: 5,
         },
      ]);
      const { archive, textCalls } = makeArchive({
         'Shared.dat': difficultyJson(1),
         'Shared.lightshow.dat': lightshowJson(2),
      });
      const loadDifficulty = vi.mocked(bsmap.loadDifficulty);
      const loadLightshow = vi.mocked(bsmap.loadLightshow);
      const maps = await loadMaps(info, archive);
      const canonical = maps[0]!;
      const alias = maps[1]!;

      // `.info` stays alias-specific even though the files are shared
      expect(canonical.info).toBe(info.difficulties[0]);
      expect(alias.info).toBe(info.difficulties[1]);
      expect(alias.info.njs).toBe(18);
      expect(alias.info.njsOffset).toBe(4);
      expect(alias.info.customData._editorOffset).toBe(5);

      expect(canonical.njs.value).toBe(12);
      expect(canonical.njs.offset).toBe(1.5);
      expect(canonical.njs.bpm).toBe(AUDIO_INFO.bpm[0]!.bpm);
      expect(alias.njs.value).toBe(18);
      expect(alias.njs.offset).toBe(4);

      const referenceProcessor = bsmap.TimeProcessor.create(AUDIO_INFO.bpm[0]!.bpm, [], 2);
      expect(canonical.timeProcessor.offset).toBe(2);
      expect(alias.timeProcessor.offset).toBe(5);
      const note = canonical.data.difficulty.colorNotes[0];
      expect(precalculated(note)[PrecalculateKey.BEAT_TIME]).toBe(
         referenceProcessor.adjustTime(note.time),
      );
      const aliasNote = alias.data.difficulty.colorNotes[0];
      expect(precalculated(aliasNote)[PrecalculateKey.BEAT_TIME]).toBe(
         bsmap.TimeProcessor.create(120, [], 5).adjustTime(aliasNote.time),
      );
      expect(alias.noteContainer).not.toBe(canonical.noteContainer);
      expect(alias.swingAnalysis).not.toBe(canonical.swingAnalysis);
      expect(alias.swingAnalysis.difficulty).toBe('Normal');
      expect(alias.environment).toBe(canonical.environment);
      expect(alias.data).not.toBe(canonical.data);
      expect(aliasNote).not.toBe(note);
      expect(precalculated(aliasNote)).not.toBe(precalculated(note));

      // Serialized resources are read once; divergent preparation owns wrappers.
      expect(loadDifficulty).toHaveBeenCalledTimes(2);
      expect(loadLightshow).toHaveBeenCalledTimes(2);
      expect(countFor(textCalls, 'Shared.dat')).toBe(1);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
   });

   it.each<{ name: string; change: (info: wrapper.IWrapInfo) => void }>([
      {
         name: 'NJS',
         change: (info) => {
            info.difficulties[1].njs = 18;
         },
      },
      {
         name: 'NJS offset',
         change: (info) => {
            info.difficulties[1].njsOffset = 3;
         },
      },
      {
         name: 'editor offset',
         change: (info) => {
            info.difficulties[1].customData._editorOffset = 2;
         },
      },
      {
         name: 'left color',
         change: (info) => {
            info.difficulties[1].customData._colorLeft = { r: 0, g: 1, b: 0 };
         },
      },
      {
         name: 'right color',
         change: (info) => {
            info.difficulties[1].customData._colorRight = { r: 1, g: 1, b: 0 };
         },
      },
      {
         name: 'color scheme',
         change: (info) => {
            const color = { r: 0, g: 1, b: 0, a: 1 };
            info.colorSchemes.push({
               name: 'Alias colors',
               overrideNotes: true,
               overrideLights: false,
               saberLeftColor: color,
               saberRightColor: color,
               environment0Color: color,
               environment1Color: color,
               obstaclesColor: color,
               environment0ColorBoost: color,
               environment1ColorBoost: color,
            });
            info.difficulties[1].colorSchemeId = info.colorSchemes.length - 1;
         },
      },
      {
         name: 'environment',
         change: (info) => {
            info.environmentNames = ['DefaultEnvironment', 'OriginsEnvironment'];
            info.difficulties[1].environmentId = info.environmentNames.length - 1;
         },
      },
      {
         name: 'characteristic',
         change: (info) => {
            info.difficulties[1].characteristic = 'OneSaber';
         },
      },
      {
         name: 'difficulty',
         change: (info) => {
            info.difficulties[1].difficulty = 'Expert';
         },
      },
      {
         name: 'requirements',
         change: (info) => {
            info.difficulties[1].customData._requirements = ['Mapping Extensions'];
         },
      },
   ])('isolates preparation when only $name differs', async ({ change }) => {
      const spec = { difficulty: 'Easy', ...SHARED_RESOURCE_PATHS };
      const info = makeInfo([spec, spec, spec]);
      change(info);
      const raw = JSON.parse(difficultyJson(4));
      raw.colorNotes.push({ b: 5, i: 1 });
      raw.colorNotesData[0].x = 1000;
      raw.colorNotesData[0].customData = {
         retained: ['original'],
         __mc_color: 'authored color metadata',
         __mc_st: -123,
      };
      raw.colorNotesData.push({ c: 1, x: 1, y: 0, d: 1 });
      const entries = {
         'Shared.dat': JSON.stringify(raw),
         'Shared.lightshow.dat': lightshowWithBoxGroupJson(),
      };
      const { archive, textCalls } = makeArchive(entries);
      const [canonical, alias, repeated] = (await extractedEntries(info, archive)).map(
         (map) => map!,
      );
      const [standalone] = await loadMaps(
         { ...info, difficulties: [info.difficulties[1]] },
         makeArchive(entries).archive,
      );

      expect(repeated.data).toBe(canonical.data);
      expect(alias.data).not.toBe(canonical.data);
      expect(alias.njs).toEqual(standalone!.njs);
      expect(alias.environment).toBe(standalone!.environment);
      expect(alias.timeProcessor.offset).toBe(standalone!.timeProcessor.offset);
      expect(alias.swingAnalysis).toEqual(standalone!.swingAnalysis);
      for (let i = 0; i < alias.data.difficulty.colorNotes.length; i++) {
         expect(precalculated(alias.data.difficulty.colorNotes[i])).toEqual(
            precalculated(standalone!.data.difficulty.colorNotes[i]),
         );
         expect(precalculated(alias.data.difficulty.colorNotes[i])).not.toBe(
            precalculated(canonical.data.difficulty.colorNotes[i]),
         );
      }
      expect(alias.data.difficulty.colorNotes[0].customData).toEqual(
         raw.colorNotesData[0].customData,
      );
      expect(alias.data.difficulty.colorNotes[0].customData).toBe(
         canonical.data.difficulty.colorNotes[0].customData,
      );
      expect(alias.data.lightshow).not.toBe(canonical.data.lightshow);
      const leaves = (map: typeof canonical) =>
         boxEasingLeaves(map.data.lightshow.lightColorEventBoxGroups[0].boxes[0]);
      expect(leaves(alias)).not.toBe(leaves(canonical));
      expect(leaves(alias)).toEqual(leaves(standalone!));
      leaves(alias)[0].probe = 'changed alias';
      expect(leaves(canonical)[0].probe).toBeUndefined();
      expect(leaves(repeated)[0].probe).toBeUndefined();

      const canonicalNote = canonical.data.difficulty.colorNotes[0];
      const seconds = precalculated(canonicalNote)[PrecalculateKey.SECOND_TIME];
      precalculated(alias.data.difficulty.colorNotes[0])[PrecalculateKey.SECOND_TIME] = -456;
      expect(precalculated(canonicalNote)[PrecalculateKey.SECOND_TIME]).toBe(seconds);
      expect(
         precalculated(repeated.data.difficulty.colorNotes[0])[PrecalculateKey.SECOND_TIME],
      ).toBe(seconds);
      expect(canonicalNote.customData).toEqual(raw.colorNotesData[0].customData);
      expect(countFor(textCalls, 'Shared.dat')).toBe(1);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
      expect(
         vi
            .mocked(bsmap.loadDifficulty)
            .mock.calls.every(
               ([, options]) =>
                  typeof options === 'object' && options.customDataOwnership === 'transfer',
            ),
      ).toBe(true);
   });

   it('loads independent v4 difficulty and lightshow wrappers for one shared lightshow file', async () => {
      const { info, archive, textCalls } = makeSharedLightshowFixture(
         lightshowWithBoxGroupJson(3),
         1,
      );
      const loadLightshow = vi.mocked(bsmap.loadLightshow);
      const maps = await loadMaps(info, archive);
      const easy = maps[0]!;
      const normal = maps[1]!;
      const easyEvent = easy.data.lightshow.basicEvents[0];
      const normalEvent = normal.data.lightshow.basicEvents[0];
      const easyLeaves = boxEasingLeaves(easy.data.lightshow.lightColorEventBoxGroups[0].boxes[0]);
      const normalLeaves = boxEasingLeaves(
         normal.data.lightshow.lightColorEventBoxGroups[0].boxes[0],
      );

      expect(easy.data).not.toBe(normal.data);
      expect(easy.data.lightshow).not.toBe(normal.data.lightshow);
      expect(easy.noteContainer).not.toBe(normal.noteContainer);
      expect(easy.timeProcessor).not.toBe(normal.timeProcessor);
      expect(easyEvent.customData).not.toBe(normalEvent.customData);
      // raw serialized leaves retained on the box must be owned per resource
      expect(easyLeaves).not.toBe(normalLeaves);
      expect(easyLeaves[0]).not.toBe(normalLeaves[0]);

      // calculated timing is written per resource from its own time processor
      expect(precalculated(easyEvent)[PrecalculateKey.SECOND_TIME]).toBe(
         easy.timeProcessor.toRealTime(3),
      );
      expect(precalculated(normalEvent)[PrecalculateKey.SECOND_TIME]).toBe(
         normal.timeProcessor.toRealTime(3),
      );
      expect(precalculated(easyEvent)[PrecalculateKey.BEAT_TIME]).toBe(
         easy.timeProcessor.adjustTime(3),
      );
      expect(precalculated(normalEvent)[PrecalculateKey.BEAT_TIME]).toBe(
         normal.timeProcessor.adjustTime(3),
      );
      expect(precalculated(easyEvent)[PrecalculateKey.BEAT_TIME]).not.toBe(
         precalculated(normalEvent)[PrecalculateKey.BEAT_TIME],
      );

      // mutating one resource never reaches the other
      precalculated(easyEvent)[PrecalculateKey.SECOND_TIME] = -1;
      easyLeaves[0]['__mc_probe'] = 'easy';
      expect(precalculated(normalEvent)[PrecalculateKey.SECOND_TIME]).not.toBe(-1);
      expect(normalLeaves[0]['__mc_probe']).toBeUndefined();

      expect(countFor(textCalls, 'Easy.dat')).toBe(1);
      expect(countFor(textCalls, 'Normal.dat')).toBe(1);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
      expect(loadLightshow).toHaveBeenCalledTimes(2);
   });

   it('does not share resources between different lightshow paths', async () => {
      const info = makeInfo([
         { difficulty: 'Easy', filename: 'Easy.dat', lightshowFilename: 'Easy.lightshow.dat' },
         {
            difficulty: 'Normal',
            filename: 'Normal.dat',
            lightshowFilename: 'Normal.lightshow.dat',
         },
      ]);
      const { archive, textCalls } = makeArchive({
         'Easy.dat': difficultyJson(1),
         'Normal.dat': difficultyJson(1),
         'Easy.lightshow.dat': lightshowJson(2),
         'Normal.lightshow.dat': lightshowJson(3),
      });
      const loadLightshow = vi.mocked(bsmap.loadLightshow);
      const maps = await loadMaps(info, archive);

      expect(maps[0]!.data.lightshow).not.toBe(maps[1]!.data.lightshow);
      expect(maps[0]!.data.lightshow.basicEvents[0]).not.toBe(
         maps[1]!.data.lightshow.basicEvents[0],
      );
      expect(countFor(textCalls, 'Easy.lightshow.dat')).toBe(1);
      expect(countFor(textCalls, 'Normal.lightshow.dat')).toBe(1);
      expect(loadLightshow).toHaveBeenCalledTimes(2);
   });

   it('clones parsed lightshow leaves so own __proto__ keys stay data properties', async () => {
      const { info, archive, textCalls } = makeSharedLightshowFixture(
         // quoted '__proto__' key parses to an own data property via JSON.parse;
         // the raw box easing leaves are retained by bsmap, exposing the clone.
         JSON.stringify({
            version: '4.0.0',
            eventBoxGroups: [
               {
                  t: 1,
                  g: 0,
                  e: [{ e: 0, f: 0, l: [{ b: 5, i: 0 }] }],
               },
            ],
            indexFilters: [{ c: 0, n: 0, t: 1, p: 0 }],
            lightColorEventBoxes: [
               {
                  w: 1,
                  d: 0,
                  s: 0,
                  t: 1,
                  e: [{ l: 0, i: 0, f: 0, ['__proto__']: { sentinel: true } }],
               },
            ],
            lightColorEvents: [{ t: 0, i: 1, f: 50000 }],
            customData: {},
         }),
      );
      const maps = await loadMaps(info, archive);
      const easy = maps[0]!;
      const normal = maps[1]!;
      const easyLeaf = boxEasingLeaves(easy.data.lightshow.lightColorEventBoxGroups[0].boxes[0])[0];
      const normalLeaf = boxEasingLeaves(
         normal.data.lightshow.lightColorEventBoxGroups[0].boxes[0],
      )[0];

      expect(easyLeaf).not.toBe(normalLeaf);
      for (const leaf of [easyLeaf, normalLeaf]) {
         expect(Object.hasOwn(leaf, '__proto__')).toBe(true);
         const descriptor = Object.getOwnPropertyDescriptor(leaf, '__proto__');
         expect(descriptor?.writable).toBe(true);
         expect(descriptor?.enumerable).toBe(true);
         expect((descriptor?.value as { sentinel?: boolean }).sentinel).toBe(true);
         expect(Object.getPrototypeOf(leaf)).toBe(Object.prototype);
      }
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
   });

   it.each([
      { dataError: true, logging: false },
      { dataError: false, logging: false },
      { dataError: true, logging: true },
      { dataError: false, logging: true },
   ])(
      'loads independent shared lightshows with dataError=$dataError and logging=$logging',
      async ({ dataError, logging }) => {
         if (logging) {
            const logger = new bsmap.Logger();
            vi.spyOn(logger, 'log').mockImplementation(() => {});
            vi.mocked(bsmap.getLogger).mockReturnValue(logger);
         }
         const chart = bsmap.createBeatmap({
            version: 4,
            lightshow: { basicEvents: [{ time: 3, type: 0, value: 1, floatValue: 1 }] },
         });
         const saveOptions = { optimize: { enabled: false } };
         const rawDifficulty = JSON.stringify(bsmap.saveDifficulty(chart, 4, saveOptions));
         const rawLightshow = JSON.stringify(bsmap.saveLightshow(chart, 4, saveOptions));
         const filenames = ['Easy.dat', 'Normal.dat'];
         const info = makeInfo(
            filenames.map((filename) => ({
               filename,
               difficulty: filename.slice(0, -4),
               lightshowFilename: SHARED_LIGHTSHOW,
            })),
         );
         const { archive } = makeArchive({
            'Easy.dat': rawDifficulty,
            'Normal.dat': rawDifficulty,
            [SHARED_LIGHTSHOW]: rawLightshow,
         });
         try {
            const maps = await loadMaps(info, archive, {
               sorting: true,
               dataCheck: true,
               dataError,
            });
            const [easy, normal] = maps.map((map) => map.data.lightshow.basicEvents[0]);
            expect(easy.time).toBe(3);
            expect(easy).toEqual(normal);
            expect(easy).not.toBe(normal);

            if (dataError) {
               const validations = vi.mocked(bsmap.validateJSON).mock.calls;
               expect(validations.filter(([kind]) => kind === 'lightshow')).toHaveLength(
                  logging ? 2 : 1,
               );
            } else {
               expect(
                  vi
                     .mocked(bsmap.loadLightshow)
                     .mock.calls.map(([, options]) =>
                        typeof options === 'object' ? options.schemaCheck?.enabled : undefined,
                     ),
               ).toEqual([true, logging]);
            }
         } finally {
            vi.mocked(bsmap.getLogger).mockReset();
         }
      },
   );

   it('reports and validates each shared file once while retaining both difficulties', async () => {
      const info = makeInfo([
         { difficulty: 'Easy', ...SHARED_RESOURCE_PATHS },
         { difficulty: 'Normal', ...SHARED_RESOURCE_PATHS },
      ]);
      const gameplay = JSON.parse(difficultyJson(2));
      gameplay.colorNotesData[0].x = 0.5;
      const lighting = JSON.parse(lightshowJson(3));
      lighting.basicEventsData[0].i = 1.5;
      const { archive } = makeArchive({
         [SHARED_RESOURCE_PATHS.filename]: JSON.stringify(gameplay),
         [SHARED_LIGHTSHOW]: JSON.stringify(lighting),
      });
      const onSchemaError = vi.fn();
      const maps = await extractBeatmaps(info, archive, {
         parse: { ...STRICT_PARSE_OPTIONS, dataCheck: true },
         audioInfo: AUDIO_INFO,
         onSchemaError,
      });

      expect(maps.map((map) => map.data.difficulty.colorNotes[0].posX)).toEqual([0.5, 0.5]);
      const lights = maps.map((map) => map.data.lightshow.basicEvents[0]);
      expect(lights.map(({ value }) => value)).toEqual([1.5, 1.5]);
      expect(lights[0]).not.toBe(lights[1]);
      expect(onSchemaError.mock.calls).toEqual([
         [SHARED_RESOURCE_PATHS.filename, expect.stringContaining('colorNotesData[0].x')],
         [SHARED_LIGHTSHOW, expect.stringContaining('basicEventsData[0].i')],
      ]);
      expect(vi.mocked(bsmap.validateJSON).mock.calls.map(([kind]) => kind)).toEqual([
         'difficulty',
         'lightshow',
      ]);
   });

   it('suppresses a shared lightshow parse error when dataError is false', async () => {
      const { info, archive, textCalls } = makeSharedLightshowFixture('{not json');

      const maps = await loadMaps(info, archive, LENIENT_PARSE_OPTIONS);

      expect(maps.every((map) => map !== null)).toBe(true);
      expect(maps[0]!.data.lightshow.basicEvents).toHaveLength(0);
      expect(maps[1]!.data.lightshow.basicEvents).toHaveLength(0);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
   });

   it('rejects aliases when a shared lightshow parse error is dataError-fatal', async () => {
      const { info, archive, textCalls } = makeSharedLightshowFixture('{not json');

      const { batch, settled } = observeEntries(info, archive);
      await expect(batch).rejects.toThrow('Standard Easy');
      const results = await settled;

      expect(results.every((result) => result.status === 'rejected')).toBe(true);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(1);
   });

   it('suppresses lightshow loader errors without dataError and rejects with dataError', async () => {
      const { info, archive } = makeSharedLightshowFixture(lightshowJson());
      const loadLightshow = vi.mocked(bsmap.loadLightshow);
      loadLightshow.mockImplementation(() => {
         throw new Error('synthetic lightshow load failure');
      });

      const suppressed = await loadMaps(info, archive, LENIENT_PARSE_OPTIONS);
      expect(suppressed.every((map) => map !== null)).toBe(true);
      expect(suppressed[0]!.data.lightshow.basicEvents).toHaveLength(0);
      expect(suppressed[1]!.data.lightshow.basicEvents).toHaveLength(0);

      await expect(
         extractBeatmaps(info, archive, { parse: STRICT_PARSE_OPTIONS, audioInfo: AUDIO_INFO }),
      ).rejects.toThrow('synthetic lightshow load failure');
   });

   it('rejects every alias when the canonical difficulty resource cannot be parsed', async () => {
      const info = makeInfo([
         { difficulty: 'Easy', ...SHARED_RESOURCE_PATHS },
         { difficulty: 'Normal', ...SHARED_RESOURCE_PATHS },
      ]);
      const { archive, textCalls } = makeArchive({
         'Shared.dat': '{not json',
         'Shared.lightshow.dat': lightshowJson(),
      });

      const { batch, settled } = observeEntries(info, archive);
      await expect(batch).rejects.toThrow('Standard Easy');
      const results = await settled;

      expect(results).toHaveLength(2);
      expect(results[0].status).toBe('rejected');
      expect(results[1].status).toBe('rejected');
      expect((results[0] as PromiseRejectedResult).reason.message).toContain('Standard Easy');
      expect((results[1] as PromiseRejectedResult).reason.message).toContain('Standard Normal');
      expect(countFor(textCalls, 'Shared.dat')).toBe(1);
      expect(countFor(textCalls, 'Shared.lightshow.dat')).toBe(0);
   });
});
