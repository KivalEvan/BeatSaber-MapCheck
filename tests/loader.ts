import { getAndCompareTimeResult } from './utils';
import {
   CharacteristicName,
   DifficultyName,
   external,
   LooseAutocomplete,
   readFromInfoSync,
   readInfoFileSync,
   type wrapper,
} from 'bsmap';
import { createBeatmapContainer } from '../src/beatmap/loading';
import { readdirSync, readFileSync } from 'fs';
import { checkDefinitions } from '../src/checks/definitions';
import { workerCheckRegistry } from '../src/checks/workerRegistry';
import type { ICheckResult, JsonValue } from '../src/types/checks/contracts';
import type { IBeatmapContainer } from '../src/beatmap/container';

const cachedInfo = readInfoFileSync('./tests/resources/Test Track/Info.dat');
const cachedBeatmaps = readFromInfoSync(cachedInfo, {
   directory: './tests/resources/Test Track/',
});
const cachedBookmarks: Record<string, number[][]> = {};

for (const file of readdirSync('./tests/resources/Test Track/Bookmarks', {
   withFileTypes: true,
}).filter((f) => f.isFile())) {
   const data = JSON.parse(
      readFileSync(`./tests/resources/Test Track/Bookmarks/${file.name}`, 'utf-8'),
   ) as external.IBookmarkSet;
   cachedBookmarks[data.characteristic + data.difficulty] = [];

   data.bookmarks
      .sort((a, b) => a.beat - b.beat)
      .forEach((b) => {
         const label = b.label.split('-')[0];
         for (const k of label) {
            if (k === ' ') break;
            if (k.match(/[1-9]/)) {
               cachedBookmarks[data.characteristic + data.difficulty][parseInt(k) - 1] ||= [];
               cachedBookmarks[data.characteristic + data.difficulty][parseInt(k) - 1].push(b.beat);
            }
         }
      });
}

const map: {
   [k in LooseAutocomplete<(typeof checkDefinitions)[number]['id']>]?: [
      CharacteristicName,
      DifficultyName,
   ];
} = {
   handclap: ['Standard', 'ExpertPlus'],
   hitboxInline: ['Standard', 'Expert'],
   hitboxPath: ['Standard', 'Hard'],
   hitboxStair: ['Standard', 'Normal'],
   hitboxReverseStair: ['Standard', 'Easy'],

   acceptablePrec: ['OneSaber', 'ExpertPlus'],
   doubleDirectional: ['OneSaber', 'Expert'],
   parity: ['OneSaber', 'Hard'],
   excessiveDouble: ['OneSaber', 'Normal'],
   parallelNotes: ['OneSaber', 'Easy'],

   improperArc: ['NoArrows', 'ExpertPlus'],
   improperChain: ['NoArrows', 'Expert'],
   improperWindow: ['NoArrows', 'Hard'],
   angleOffset: ['NoArrows', 'Normal'],
   hammerHit: ['NoArrows', 'Easy'],

   effectiveBPM: ['360Degree', 'ExpertPlus'],
   speedPause: ['360Degree', 'Expert'],
   slowSlider: ['360Degree', 'Hard'],
   varySwing: ['360Degree', 'Normal'],
   stackedNote: ['360Degree', 'Easy'],

   visionBlock: ['90Degree', 'ExpertPlus'],
   centerObstacle: ['90Degree', 'Expert'],
   rankableObstacle: ['90Degree', 'Hard'],
   shortObstacle: ['90Degree', 'Normal'],
   zeroObstacle: ['90Degree', 'Easy'],

   insufficientLight2: ['Legacy', 'ExpertPlus'],
   insufficientLight1: ['Legacy', 'Expert'],
   invalidEventBox: ['Legacy', 'Hard'],
   unlitBomb: ['Legacy', 'Normal'],
   vnjs: ['Legacy', 'Easy'],

   invalidObjectNoteBomb: ['Lightshow', 'ExpertPlus'],
   invalidObjectChainArc: ['Lightshow', 'Expert'],
   invalidObjectObstacle: ['Lightshow', 'Hard'],
   invalidObjectEvent: ['Lightshow', 'Normal'],
   invalidObjectGls: ['Lightshow', 'Easy'],

   hotStart: ['Lawless', 'ExpertPlus'],
   outro1: ['Lawless', 'Expert'],
   outro2: ['Lawless', 'Hard'],
   outsidePlayable: ['Lawless', 'Normal'],
   inlineAngle: ['Lawless', 'Easy'],
};

export interface ICheckTestInput {
   readonly audioDuration: number | null;
   readonly mapDuration: number | null;
   readonly beatmap: IBeatmapContainer;
   readonly info: typeof cachedInfo;
}

export function expectTestTrackLocations(checkId: Parameters<typeof getInput>[0]): void {
   const [input, expected] = getInput(checkId);
   getAndCompareTimeResult(0, runCheck(checkId, input), expected);
}

export function getInput(
   checkName: LooseAutocomplete<(typeof checkDefinitions)[number]['id']>,
): [input: ICheckTestInput, expect: number[][]] {
   const result = cachedBeatmaps.find(
      (b) =>
         b.info.characteristic === map[checkName]![0] && b.info.difficulty === map[checkName]![1],
   );
   if (!result) throw new Error('could not find map');

   return [
      {
         audioDuration: 32,
         mapDuration: 32,
         beatmap: createBeatmapContainer({
            info: cachedInfo,
            infoBeatmap: result.info,
            beatmap: result.beatmap,
            version: result.beatmap.version,
         }),
         info: cachedInfo,
      },
      cachedBookmarks[map[checkName]![0] + map[checkName]![1]] ?? [],
   ];
}

export function mutateInputBeatmap(
   input: ICheckTestInput,
   mutate: (beatmap: wrapper.IWrapBeatmap) => void,
): ICheckTestInput {
   const beatmap: wrapper.IWrapBeatmap = structuredClone(input.beatmap.data);
   mutate(beatmap);
   return {
      ...input,
      beatmap: createBeatmapContainer({
         info: input.info,
         infoBeatmap: input.beatmap.info,
         beatmap,
         jsonDifficulty: null,
         version: input.beatmap.rawVersion,
         schemaVersion: input.beatmap.schemaVersion,
      }),
   };
}

export function runCheck(
   checkId: string,
   input: ICheckTestInput,
   parameters: Readonly<Record<string, JsonValue>> = {},
): ICheckResult[] {
   const check = workerCheckRegistry.byId.get(checkId);
   const definition = checkDefinitions.find((entry) => entry.id === checkId);
   if (!check || !definition) throw new Error(`Unknown check "${checkId}".`);
   const results = check.executor.run(
      {
         target: 'difficulty',
         beatmap: input.beatmap,
         allDifficulties: [input.beatmap],
         info: input.info,
         audioDuration: input.audioDuration,
         mapDuration: input.mapDuration,
         load: {
            nestedZip: false,
            audio: { requested: true, loaded: true, source: null },
            cover: { requested: false, loaded: false, source: null },
         },
         facts: { date: { day: 0, month: 0 }, aprilFooled: 0 },
         run: { loadId: 'test', runId: 'test', scope: 'selected' },
      },
      { ...definition.defaults, ...parameters },
      new AbortController().signal,
   );
   if (results instanceof Promise) throw new Error(`Check "${checkId}" ran asynchronously.`);
   return results;
}
