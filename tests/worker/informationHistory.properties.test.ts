import { createInfo, createInfoBeatmap } from 'bsmap';
import { serializeInfo as serializeV2Info } from 'bsmap/schema/v2';
import { serializeInfo as serializeV4Info } from 'bsmap/schema/v4';
import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { extractBeatmaps, extractInfo } from '../../src/beatmap/loading';
import { loadArchive } from '../../src/beatmap/loading/archive';
import type { IInformationRow } from '../../src/types/information';
import { createInformationRows } from '../../src/worker/information';

const selection = { characteristic: 'Standard', difficulty: 'Expert' } as const;
const parse = { sorting: false, dataCheck: false, dataError: true };

type InfoColors = Pick<
   NonNullable<Parameters<typeof createInfo>[0]>,
   'colorSchemes' | 'environmentNames'
>;

async function readRows(
   legacy: boolean,
   difficultyCustomData: Record<string, unknown> = {},
   infoCustomData: Record<string, unknown> = {},
   infoColors: InfoColors = {},
) {
   const mapInfo = createInfo({
      audio: { bpm: 120 },
      ...infoColors,
      difficulties: [
         createInfoBeatmap({
            ...selection,
            filename: 'Expert.dat',
            colorSchemeId: infoColors.colorSchemes?.length ? 0 : -1,
            customData: infoCustomData,
         }),
      ],
   });
   const info = legacy ? serializeV2Info(mapInfo) : serializeV4Info(mapInfo);
   const difficulty = legacy
      ? {
           _version: '2.0.0',
           _notes: [],
           _obstacles: [],
           _events: [],
           _customData: difficultyCustomData,
        }
      : { version: '3.0.0', customData: difficultyCustomData };
   const bytes = zipSync({
      'Info.dat': strToU8(JSON.stringify(info)),
      'Expert.dat': strToU8(JSON.stringify(difficulty)),
   });
   const archive = loadArchive(bytes.slice().buffer as ArrayBuffer);
   const parsed = await extractInfo(archive, '', parse);
   const audioInfo = null;
   const beatmaps = (
      await Promise.all(extractBeatmaps(parsed, archive, '', parse, audioInfo))
   ).filter((map) => map !== null);
   const prepared = {
      info: parsed,
      beatmaps,
      audioInfo,
      duration: null,
      nested: false,
      contributors: [],
   };
   const request = { ...selection, loadId: 'metadata', rounding: 2, duration: null };
   const rows = createInformationRows(prepared, request);
   return (name: string) => rows.find(({ id }) => id === `info__${name}`);
}

it.each([false, true])(
   'reads requirements and notices from serialized Info (legacy: %s)',
   async (legacy) => {
      const fields = ['requirements', 'suggestions', 'information', 'warnings'];
      for (let present = 0; present < 16; present++) {
         const customData = Object.fromEntries(
            fields.flatMap((name, index) =>
               present & (1 << index)
                  ? [[legacy ? `_${name}` : name, [`${name} one`, `${name} two`]]]
                  : [],
            ),
         );
         const row = await readRows(legacy, {}, customData);
         fields.forEach((name, index) => {
            expect(row(name)?.values, name).toEqual(
               present & (1 << index) ? [`${name} one`, `${name} two`] : [],
            );
         });
      }
   },
);

it.each([false, true])('projects named point definitions (legacy: %s)', async (legacy) => {
   const names = ['Pulse', 'Verse part 2', 'Outro'];
   for (const firstCount of [0, 1, 3]) {
      const points = names.map((name, index) => ({
         name,
         points: Array.from({ length: firstCount + index }, (_, i) => [i, 0]),
      }));
      const row = await readRows(
         legacy,
         legacy
            ? {
                 _pointDefinitions: points.map(({ name, points }) => ({
                    _name: name,
                    _points: points,
                 })),
              }
            : {
                 pointDefinitions: Object.fromEntries(
                    points.map(({ name, points }) => [name, points]),
                 ),
              },
      );
      expect(row('point-definitions')?.values).toEqual(
         points.map(({ name, points }) => `${name} -- ${points.length} point(s)`),
      );
   }
});

it.each([false, true])(
   'keeps valid point definitions beside malformed entries (legacy: %s)',
   async (legacy) => {
      for (const firstCount of [0, 1, 3]) {
         const valid = [firstCount, firstCount + 1, firstCount + 2].map((count, index) => ({
            name: 'Pulse ' + (index + 1),
            points: Array.from({ length: count }, (_, i) => [i, 0]),
         }));
         for (const invalid of [null, 'scalar', { length: 9 }, false]) {
            const raw = legacy
               ? {
                    _pointDefinitions: valid.flatMap(({ name, points }, index) => [
                       { _name: 'Invalid ' + index, _points: invalid },
                       { _points: points },
                       { _name: name, _points: points },
                       invalid,
                    ]),
                 }
               : {
                    pointDefinitions: Object.fromEntries(
                       valid.flatMap(({ name, points }, index) => [
                          ['Invalid ' + index, invalid],
                          [name, points],
                       ]),
                    ),
                 };
            const row = await readRows(legacy, raw);
            expect(row('point-definitions')?.values).toEqual(
               valid.map(({ name, points }) => name + ' -- ' + points.length + ' point(s)'),
            );
         }
      }
   },
);

it.each([false, true])('shows authored Chroma geometry types (legacy: %s)', async (legacy) => {
   const types = ['Cube', 'Sphere', 'Cylinder'];
   for (const firstType of types) {
      const shapes = [firstType, ...types.filter((type) => type !== firstType)];
      const entries = shapes.map((type) => ({
         geometry: { type, material: 'test' },
      }));
      const row = await readRows(
         legacy,
         legacy
            ? {
                 _environment: entries.map(({ geometry }) => ({
                    _geometry: { _type: geometry.type, _material: geometry.material },
                 })),
              }
            : { environment: entries },
      );
      expect(row('environment-enhancement')?.values).toEqual(
         shapes.map((type) => `Geometry [] -> ${type}`),
      );
   }
});

it.each([false, true])(
   'appends a custom-event track only when authored (legacy: %s)',
   async (legacy) => {
      for (const type of ['AnimateTrack', 'CustomEvent']) {
         const events = ['', 'Solo', 'Left hand'].map((track, index) => {
            const data = track ? (legacy ? { _track: track } : { track }) : {};
            return legacy
               ? { _time: 2 + index * 2, _type: type, _data: data }
               : { b: 2 + index * 2, t: type, d: data };
         });
         const row = await readRows(
            legacy,
            legacy ? { _customEvents: events } : { customEvents: events },
         );
         expect(row('custom-events')?.values).toEqual([
            `2 | 0:01 -- ${type} -> []`,
            `4 | 0:02 -- ${type} -> [](Solo)`,
            `6 | 0:03 -- ${type} -> [](Left hand)`,
         ]);
      }
   },
);

it.each([false, true])(
   'keeps valid environment and custom events beside malformed entries (legacy: %s)',
   async (legacy) => {
      const environments = legacy
         ? [
              { _id: 'Glow', _lookupMethod: 'Exact', _track: 'Stage' },
              { _geometry: { _type: 'Sphere', _material: 'test' } },
           ]
         : [
              { id: 'Glow', lookupMethod: 'Exact', track: 'Stage' },
              { geometry: { type: 'Sphere', material: 'test' } },
           ];
      const event = (beat: unknown, type: unknown, data: unknown) =>
         legacy ? { _time: beat, _type: type, _data: data } : { b: beat, t: type, d: data };
      const events = [event(2, 'AnimateTrack', {}), event(4, 'CustomEvent', {})];
      const malformed = [null, 0, 'scalar', []];
      const invalidEnvironments = [
         ...malformed,
         legacy ? { _id: 42 } : { id: 42 },
         legacy ? { _geometry: [] } : { geometry: [] },
      ];
      const invalidEvents = [
         ...malformed,
         event('2', 'WrongBeat', {}),
         event(2, null, {}),
         event(2, 'WrongData', []),
         event(2, 'MissingData', null),
      ];
      const withNeighbor = (entries: unknown[], neighbor: unknown, index: number) => [
         ...entries.slice(0, index),
         neighbor,
         ...entries.slice(index),
      ];
      for (let invalid = 0; invalid < invalidEvents.length; invalid++) {
         for (let index = 0; index <= events.length; index++) {
            const withEnvironments = withNeighbor(
               environments,
               invalidEnvironments[invalid % invalidEnvironments.length],
               index,
            );
            const withEvents = withNeighbor(events, invalidEvents[invalid], index);
            const row = await readRows(legacy, {
               [legacy ? '_environment' : 'environment']: withEnvironments,
               [legacy ? '_customEvents' : 'customEvents']: withEvents,
            });
            expect(row('environment-enhancement')?.values).toEqual([
               `Exact [${legacy ? '_track' : 'T'}](Stage) -> Glow`,
               'Geometry [] -> Sphere',
            ]);
            expect(row('custom-events')?.values).toEqual([
               '2 | 0:01 -- AnimateTrack -> []',
               '4 | 0:02 -- CustomEvent -> []',
            ]);
         }
      }
   },
);

type ColorChannel = readonly [customKey: string, schemeKey: string, label: string];

const whiteChannels = [
   ['_envColorWhite', 'environmentWColor', 'White Environment Color'],
   ['_envColorWhiteBoost', 'environmentWColorBoost', 'White Environment Boost Color'],
] as const;
const obstacleChannel = ['_obstacleColor', 'obstaclesColor', 'Obstacle Color'] as const;
const baseChannels = [
   ['_colorLeft', 'saberLeftColor', 'Left Note Color'],
   ['_colorRight', 'saberRightColor', 'Right Note Color'],
   ['_envColorLeft', 'environment0Color', 'Left Environment Color'],
   ['_envColorRight', 'environment1Color', 'Right Environment Color'],
   ['_envColorLeftBoost', 'environment0ColorBoost', 'Left Environment Boost Color'],
   ['_envColorRightBoost', 'environment1ColorBoost', 'Right Environment Boost Color'],
   obstacleChannel,
] as const;

function color(byte: number) {
   return { r: byte / 255, g: 0, b: 0, a: 1 };
}

function hex(byte: number) {
   return `#${byte.toString(16).padStart(2, '0')}0000ff`;
}

function palette(channels: readonly ColorChannel[], first: number, official = false) {
   return {
      fields: Object.fromEntries(
         channels.map(([customKey, schemeKey], index) => [
            official ? schemeKey : customKey,
            color(first + index),
         ]),
      ),
      captions: channels.map(([, , label], index) => `${hex(first + index)} -- ${label}`),
   };
}

function expectPalette(row: IInformationRow | undefined, captions: readonly string[]) {
   expect(row?.values.toSorted()).toEqual(captions.toSorted());
   expect(row?.colors).toEqual(row?.values.map((caption) => caption.slice(0, 9)));
}

it.each([false, true])(
   'labels official and custom color keys in Info (legacy: %s)',
   async (legacy) => {
      const custom = palette([...baseChannels, ...whiteChannels], 0x50);
      for (let whiteMask = 0; whiteMask < 4; whiteMask++) {
         const white = whiteChannels.filter((_, index) => whiteMask & (1 << index));
         const official = palette([...baseChannels, ...white], 0x90, true);
         const row = await readRows(legacy, {}, custom.fields, {
            colorSchemes: [{ name: 'Official test scheme', ...official.fields }],
         });
         expectPalette(row('color-scheme'), official.captions);
         expectPalette(row('custom-color'), custom.captions);
      }
   },
);

it.each([false, true])(
   'keeps authored white and boost-white independent (legacy: %s)',
   async (legacy) => {
      const channels = [...whiteChannels, obstacleChannel];
      for (let mask = 0; mask < 8; mask++) {
         const included = channels.filter((_, index) => mask & (1 << index));
         const authored = palette(included, 0x70);
         const row = await readRows(legacy, {}, authored.fields, {
            environmentNames: ['DefaultEnvironment'],
         });
         expectPalette(row('custom-color'), authored.captions);
         expectPalette(row('color-scheme'), []);
      }
   },
);

it.each([false, true])('retains base and boost color inheritance (legacy: %s)', async (legacy) => {
   for (const [environment, boostDefaults] of [
      ['DefaultEnvironment', undefined],
      ['BTSEnvironment', ['#e68affff', '#59ceffff']],
   ] as const) {
      const notes = palette(baseChannels.slice(0, 2), 0x10);
      const lights = baseChannels.slice(2, 4);
      const boosts = baseChannels.slice(4, 6);
      const cases = [
         { notePalette: palette([], 0x10), lightMask: 3 },
         ...[0, 1, 2, 3].map((lightMask) => ({ notePalette: notes, lightMask })),
      ];
      for (const { notePalette, lightMask } of cases) {
         const authoredLights = Object.fromEntries(
            lights.flatMap(([key], index) =>
               lightMask & (1 << index) ? [[key, color(index === 0 ? 0x20 : 0x60)]] : [],
            ),
         );
         const base = [hex(lightMask & 1 ? 0x20 : 0x10), hex(lightMask & 2 ? 0x60 : 0x11)];
         const inheritedBoost = boostDefaults ?? base;
         for (const [authoredSide, [key]] of boosts.entries()) {
            const row = await readRows(
               legacy,
               {},
               { ...notePalette.fields, ...authoredLights, [key]: color(0xa0) },
               { environmentNames: [environment] },
            );
            expectPalette(row('custom-color'), [
               ...notePalette.captions,
               ...lights.map(([, , label], side) => `${base[side]} -- ${label}`),
               ...boosts.map(
                  ([, , label], side) =>
                     `${side === authoredSide ? hex(0xa0) : inheritedBoost[side]} -- ${label}`,
               ),
            ]);
         }
      }
   }
   for (const side of [0, 1]) {
      const key = side === 0 ? '_colorLeft' : '_colorRight';
      const row = await readRows(
         legacy,
         {},
         { [key]: color(0x40) },
         {
            environmentNames: ['DefaultEnvironment'],
         },
      );
      const left = side === 0 ? hex(0x40) : '#c81414ff';
      const right = side === 1 ? hex(0x40) : '#288ed2ff';
      expectPalette(row('custom-color'), [
         `${left} -- Left Note Color`,
         `${right} -- Right Note Color`,
         `${left} -- Left Environment Color`,
         `${right} -- Right Environment Color`,
      ]);
   }
});
