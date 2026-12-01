import { round } from 'bsmap';
import * as renamer from 'bsmap/extensions/renamer';
import * as swing from 'bsmap/extensions/swing';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import { eventBoxSources } from '../beatmap/eventBoxGroups.ts';
import { njsTarget } from '../beatmap/njs.ts';
import { precalculated, PrecalculateKey } from '../beatmap/precalculate.ts';
import type { IBeatmapCounts, IStatsExtensionsDto } from './protocol.ts';

const formatNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 }).format;

const eventBoxMeasures = ['group', 'box', 'base'] as const;

export interface IStatsDto {
   readonly statsValues: Record<string, string>;
   readonly counts: IBeatmapCounts;
   readonly eventNames: Record<string, string | undefined>;
   readonly eventGroupNames: Record<string, string | undefined>;
   readonly statsExtensions: IStatsExtensionsDto;
}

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

const countColumns = ['', '-arc', '-chain'] as const;
const extensionRows = [
   ['chroma', 'chroma'],
   ['noodle', 'noodleExtensions'],
   ['me', 'mappingExtensions'],
] as const;

function noteCountValues({ notes, arcs, chains, bombs }: IBeatmapContainer['stats']) {
   const counts = [notes, arcs, chains];
   const values: Record<string, string> = {};
   const add = (row: string, count: (data: typeof notes) => number, bomb: number) => {
      for (const [col, suffix] of countColumns.entries()) {
         values[`stats__table-nc${suffix}-${row}`] = String(count(counts[col]));
      }
      values[`stats__table-nc-bomb-${row}`] = String(bomb);
   };
   for (const saber of ['red', 'blue'] as const) add(saber, (data) => data[saber].total, 0);
   for (const [row, field] of extensionRows) {
      add(row, (data) => data.red[field] + data.blue[field], bombs[field]);
   }
   return values;
}

export function buildStatsValues(
   beatmap: IBeatmapContainer,
   duration: number | null,
): Record<string, string> {
   const note = beatmap.stats.notes,
      arc = beatmap.stats.arcs;
   const sps = beatmap.swingAnalysis;
   const { njs, playableRange } = beatmap;
   const njsEvents = beatmap.orderedDifficulty.njsEvents;
   let target = njs.value;
   let minTarget = njsEvents.length && njsEvents[0].time <= 0 ? Infinity : target;
   let maxTarget = njsEvents.length && njsEvents[0].time <= 0 ? -Infinity : target;
   for (let index = 0; index < njsEvents.length; index++) {
      const event = njsEvents[index];
      target = njsTarget(njs.value, target, event);
      if (njsEvents[index + 1]?.time === event.time) continue;
      minTarget = Math.min(minTarget, target);
      maxTarget = Math.max(maxTarget, target);
   }
   const noteCount = note.red.total + note.blue.total;
   const hasSpan = playableRange !== null && playableRange.last > playableRange.first;
   const formatSps = (value: number) => (hasSpan ? String(round(value, 2)) : 'N/A');
   const values: Record<string, string> = {
      'stats__table-settings-version':
         beatmap.schemaVersion === 'Unknown' ? 'N/A' : beatmap.schemaVersion,
      'stats__table-settings-njs': String(round(njs.value, 3)),
      'stats__table-nps-overall':
         duration === null ? 'N/A' : String(round(noteCount / duration, 2)),
      'stats__table-nps-mapped':
         playableRange && playableRange.last > 0
            ? String(round(noteCount / playableRange.last, 2))
            : 'N/A',
      'stats__table-nps-peak-16': String(round(peakNps(beatmap, 16), 2)),
      'stats__table-nps-peak-8': String(round(peakNps(beatmap, 8), 2)),
      'stats__table-nps-peak-4': String(round(peakNps(beatmap, 4), 2)),
      'stats__table-sps-avg-total': formatSps(sps.total.perSecond),
      'stats__table-sps-avg-red': formatSps(sps.red.perSecond),
      'stats__table-sps-avg-blue': formatSps(sps.blue.perSecond),
      'stats__table-sps-median-total': String(round(sps.total.median, 2)),
      'stats__table-sps-median-red': String(round(sps.red.median, 2)),
      'stats__table-sps-median-blue': String(round(sps.blue.median, 2)),
      'stats__table-sps-peak-total': String(round(sps.total.peak, 2)),
      'stats__table-sps-peak-red': String(round(sps.red.peak, 2)),
      'stats__table-sps-peak-blue': String(round(sps.blue.peak, 2)),
      'stats__table-sps-total-total': String(round(sps.total.total, 2)),
      'stats__table-sps-total-red': String(round(sps.red.total, 2)),
      'stats__table-sps-total-blue': String(round(sps.blue.total, 2)),
      'stats__table-ni-ratio': note.blue.total
         ? String(round(note.red.total / note.blue.total, 2))
         : 'N/A',
      'stats__table-ni-maxscore': formatNumber(beatmap.score),
      'stats__table-ni-ebpm': String(round(swing.getMaxEffectiveBpm(sps.container), 2)),
      'stats__table-ni-ebpm-swing': String(round(swing.getMaxEffectiveBpmSwing(sps.container), 2)),
      'stats__table-ni-minspeed': `${round(swing.getMinSliderSpeed(sps.container) * 1000, 1)}ms`,
      'stats__table-ni-maxspeed': `${round(swing.getMaxSliderSpeed(sps.container) * 1000, 1)}ms`,
      'stats__table-nc-arc': String(arc.red.total + arc.blue.total),
      ...noteCountValues(beatmap.stats),
      'stats__table-obstacles-interactive': String(beatmap.stats.obstacles.interactive),
      'stats__table-obstacles-chroma': String(beatmap.stats.obstacles.chroma),
      'stats__table-obstacles-noodle': String(beatmap.stats.obstacles.noodleExtensions),
      'stats__table-obstacles-me': String(beatmap.stats.obstacles.mappingExtensions),
   };
   values['stats__table-settings-njs-min'] = Number.isFinite(minTarget)
      ? String(round(minTarget, 3))
      : 'N/A';
   values['stats__table-settings-njs-max'] = Number.isFinite(maxTarget)
      ? String(round(maxTarget, 3))
      : 'N/A';
   values['stats__table-settings-sdm'] = String(round(njs.offset, 3));
   values['stats__table-settings-hjd'] = String(round(njs.hjd, 3));
   values['stats__table-settings-jd'] = String(round(njs.jd, 3));
   values['stats__table-settings-rt'] = `${round(njs.reactionTime * 1000)}ms`;
   const allBoxes = { group: 0, box: 0, base: 0 };
   for (const [type, field] of eventBoxSources) {
      const subtotal = { group: 0, box: 0, base: 0 };
      for (const count of Object.values(beatmap.stats[field])) {
         subtotal.group += count.groups;
         subtotal.box += count.boxes;
         subtotal.base += count.bases;
      }
      for (const measure of eventBoxMeasures) {
         values[`stats__table-ebg-${measure}-${type}`] = String(subtotal[measure]);
         allBoxes[measure] += subtotal[measure];
      }
   }
   for (const measure of eventBoxMeasures) {
      values[`stats__table-ebg-${measure}-total`] = String(allBoxes[measure]);
   }
   return values;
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
      statsValues: buildStatsValues(beatmap, duration),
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
