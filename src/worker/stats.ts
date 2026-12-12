import { round } from 'bsmap';
import * as renamer from 'bsmap/extensions/renamer';
import * as swing from 'bsmap/extensions/swing';
import { eventBoxSources, type IBeatmapContainer } from '../beatmap/container.ts';
import { njsTarget } from '../beatmap/njs.ts';
import { precalculated, PrecalculateKey } from '../beatmap/precalculate.ts';
import {
   statsFields,
   boxMeasures,
   swingHands,
   formatOverallNps,
   type NoteCountRow,
} from '../beatmap/statsFields.ts';
import type { IStatsDto } from './protocol.ts';

export type { IStatsDto } from './protocol.ts';

const formatNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 }).format;

function peakNps(beatmap: IBeatmapContainer, beats: number): number {
   const notes = beatmap.orderedDifficulty.colorNotes;
   const { bpm, timescale } = beatmap.timeProcessor;
   let tempoIndex = 0;
   let tempoBeat = 0;
   let tempoSeconds = 0;
   let secondsPerBeat = 60 / bpm;
   let start = 0;
   let peak = 0;
   for (let end = 0; end < notes.length; end++) {
      const windowStartBeat = notes[end].time - beats;
      while (notes[start].time < windowStartBeat) start++;
      while (timescale[tempoIndex]?.time <= windowStartBeat) {
         const tempo = timescale[tempoIndex++];
         tempoSeconds += (tempo.time - tempoBeat) * secondsPerBeat;
         tempoBeat = tempo.time;
         secondsPerBeat = (tempo.scale! * 60) / bpm;
      }
      const windowStart = tempoSeconds + (windowStartBeat - tempoBeat) * secondsPerBeat;
      const windowEnd = precalculated(notes[end])[PrecalculateKey.SECOND_TIME];
      const duration = windowEnd - windowStart;
      if (duration > 0) peak = Math.max(peak, (end - start + 1) / duration);
   }
   return peak;
}

const extensionRows = [
   ['chroma', 'chroma'],
   ['noodle', 'noodleExtensions'],
   ['me', 'mappingExtensions'],
] as const;

function addNoteCounts(
   values: Record<string, string>,
   { notes, arcs, chains, bombs }: IBeatmapContainer['stats'],
) {
   const add = (row: NoteCountRow, count: (data: typeof notes) => number, bomb: number) => {
      values[statsFields.noteCount('note', row)] = String(count(notes));
      values[statsFields.noteCount('arc', row)] = String(count(arcs));
      values[statsFields.noteCount('chain', row)] = String(count(chains));
      values[statsFields.noteCount('bomb', row)] = String(bomb);
   };
   for (const saber of ['red', 'blue'] as const) add(saber, (data) => data[saber].total, 0);
   for (const [row, field] of extensionRows) {
      add(row, (data) => data.red[field] + data.blue[field], bombs[field]);
   }
}

function jumpSpeedRange({ njs, orderedDifficulty }: IBeatmapContainer) {
   const njsEvents = orderedDifficulty.njsEvents;
   let target = njs.value;
   const startsWithEvent = njsEvents[0]?.time <= 0;
   let minTarget = startsWithEvent ? Infinity : target;
   let maxTarget = startsWithEvent ? -Infinity : target;
   for (let index = 0; index < njsEvents.length; index++) {
      const event = njsEvents[index];
      target = njsTarget(njs.value, target, event);
      // Only the final event on a beat determines its effective speed.
      if (njsEvents[index + 1]?.time === event.time) continue;
      minTarget = Math.min(minTarget, target);
      maxTarget = Math.max(maxTarget, target);
   }
   return { minTarget, maxTarget };
}

function addEventBoxCounts(values: Record<string, string>, stats: IBeatmapContainer['stats']) {
   const allBoxes = { group: 0, box: 0, base: 0 };
   for (const [type, field] of eventBoxSources) {
      const subtotal = { group: 0, box: 0, base: 0 };
      for (const count of Object.values(stats[field])) {
         subtotal.group += count.groups;
         subtotal.box += count.boxes;
         subtotal.base += count.bases;
      }
      for (const measure of boxMeasures) {
         values[statsFields.eventBoxes(measure, type)] = String(subtotal[measure]);
         allBoxes[measure] += subtotal[measure];
      }
   }
   for (const measure of boxMeasures) {
      values[statsFields.eventBoxes(measure, 'total')] = String(allBoxes[measure]);
   }
}

function addSwingRates(
   values: Record<string, string>,
   { swingAnalysis, playableRange }: IBeatmapContainer,
) {
   const hasSpan = playableRange !== null && playableRange.last > playableRange.first;
   for (const hand of swingHands) {
      const { perSecond, median, peak, total } = swingAnalysis[hand];
      values[statsFields.swings('avg', hand)] = hasSpan ? String(round(perSecond, 2)) : 'N/A';
      values[statsFields.swings('median', hand)] = String(round(median, 2));
      values[statsFields.swings('peak', hand)] = String(round(peak, 2));
      values[statsFields.swings('total', hand)] = String(round(total, 2));
   }
}

function buildStatsTable(beatmap: IBeatmapContainer, duration: number | null) {
   const { njs, playableRange, swingAnalysis } = beatmap;
   const { notes, arcs, obstacles } = beatmap.stats;
   const { minTarget, maxTarget } = jumpSpeedRange(beatmap);
   const noteCount = notes.red.total + notes.blue.total;
   const minSpeed = round(swing.getMinSliderSpeed(swingAnalysis.container) * 1000, 1);
   const maxSpeed = round(swing.getMaxSliderSpeed(swingAnalysis.container) * 1000, 1);
   const statsValues: Record<string, string> = {
      [statsFields.version]: beatmap.schemaVersion === 'Unknown' ? 'N/A' : beatmap.schemaVersion,
      [statsFields.njs]: String(round(njs.value, 3)),
      [statsFields.minNjs]: Number.isFinite(minTarget) ? String(round(minTarget, 3)) : 'N/A',
      [statsFields.maxNjs]: Number.isFinite(maxTarget) ? String(round(maxTarget, 3)) : 'N/A',
      [statsFields.spawnDistanceModifier]: String(round(njs.offset, 3)),
      [statsFields.halfJumpDuration]: String(round(njs.hjd, 3)),
      [statsFields.jumpDistance]: String(round(njs.jd, 3)),
      [statsFields.reactionTime]: `${round(njs.reactionTime * 1000)}ms`,
      [statsFields.overallNps]: formatOverallNps(noteCount, duration),
      [statsFields.mappedNps]:
         playableRange && playableRange.last > 0
            ? String(round(noteCount / playableRange.last, 2))
            : 'N/A',
      [statsFields.peakNps(16)]: String(round(peakNps(beatmap, 16), 2)),
      [statsFields.peakNps(8)]: String(round(peakNps(beatmap, 8), 2)),
      [statsFields.peakNps(4)]: String(round(peakNps(beatmap, 4), 2)),
      [statsFields.noteRatio]: notes.blue.total
         ? String(round(notes.red.total / notes.blue.total, 2))
         : 'N/A',
      [statsFields.maxScore]: formatNumber(beatmap.score),
      [statsFields.effectiveBpm]: String(
         round(swing.getMaxEffectiveBpm(swingAnalysis.container), 2),
      ),
      [statsFields.swingBpm]: String(
         round(swing.getMaxEffectiveBpmSwing(swingAnalysis.container), 2),
      ),
      [statsFields.minSliderSpeed]: `${minSpeed}ms`,
      [statsFields.maxSliderSpeed]: `${maxSpeed}ms`,
      [statsFields.arcCount]: String(arcs.red.total + arcs.blue.total),
      [statsFields.obstacles('interactive')]: String(obstacles.interactive),
      [statsFields.obstacles('chroma')]: String(obstacles.chroma),
      [statsFields.obstacles('noodle')]: String(obstacles.noodleExtensions),
      [statsFields.obstacles('me')]: String(obstacles.mappingExtensions),
   };
   addSwingRates(statsValues, beatmap);
   addNoteCounts(statsValues, beatmap.stats);
   addEventBoxCounts(statsValues, beatmap.stats);
   return { statsValues, hasSliderSpeed: minSpeed !== 0 || maxSpeed !== 0 };
}

export function buildStatsValues(
   beatmap: IBeatmapContainer,
   duration: number | null,
): Record<string, string> {
   return buildStatsTable(beatmap, duration).statsValues;
}

export function buildStatsDto(beatmap: IBeatmapContainer, duration: number | null): IStatsDto {
   const eventNames = Object.fromEntries(
      Object.keys(beatmap.stats.basicEvents).map((id) => [
         id,
         renamer.eventTypeRename(Number(id), beatmap.environment),
      ]),
   );
   const groupIds = new Set(
      eventBoxSources.flatMap(([, field]) => Object.keys(beatmap.stats[field])),
   );
   const eventGroupNames = Object.fromEntries(
      [...groupIds].map((id) => [id, renamer.eventGroupRename(Number(id), beatmap.environment)]),
   );
   const { notes, arcs, chains, bombs } = beatmap.stats;
   const extensionCounts = [
      notes.red,
      notes.blue,
      arcs.red,
      arcs.blue,
      chains.red,
      chains.blue,
      bombs,
   ];
   const extensionCount = (key: 'chroma' | 'noodleExtensions' | 'mappingExtensions') =>
      extensionCounts.some((count) => count[key] > 0);
   return {
      ...buildStatsTable(beatmap, duration),
      counts: {
         notes: beatmap.stats.notes.red.total + beatmap.stats.notes.blue.total,
         bombs: beatmap.stats.bombs.total,
         chains: beatmap.stats.chains.red.total + beatmap.stats.chains.blue.total,
         obstacles: beatmap.stats.obstacles.total,
         njsEvents: beatmap.orderedDifficulty.njsEvents.length,
      },
      eventNames,
      eventGroupNames,
      statsExtensions: {
         chroma: extensionCount('chroma'),
         noodle: extensionCount('noodleExtensions'),
         mapping: extensionCount('mappingExtensions'),
         obstacleChroma: beatmap.stats.obstacles.chroma > 0,
         obstacleNoodle: beatmap.stats.obstacles.noodleExtensions > 0,
         obstacleMapping: beatmap.stats.obstacles.mappingExtensions > 0,
      },
   };
}
