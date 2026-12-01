import {
   calculateNps,
   calculateNpsPeak,
   getLastInteractiveTime,
   NoteJumpSpeed,
   round,
} from 'bsmap';
import * as renamer from 'bsmap/extensions/renamer';
import * as swing from 'bsmap/extensions/swing';
import type { IBeatmapContainer } from '../beatmap/container.ts';
import type { IStatsExtensionsDto, IPreparedMap } from './protocol.ts';

const formatNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 }).format;

export interface IStatsDto {
   readonly statsValues: Record<string, string>;
   readonly statsNoteCount: number;
   readonly eventNames: Record<string, string | undefined>;
   readonly eventGroupNames: Record<string, string | undefined>;
   readonly statsExtensions: IStatsExtensionsDto;
}

export function buildStatsValues(
   prepared: IPreparedMap,
   beatmap: IBeatmapContainer,
   duration: number,
): Record<string, string> {
   const note = beatmap.stats.notes,
      arc = beatmap.stats.arcs,
      chain = beatmap.stats.chains,
      bomb = beatmap.stats.bombs;
   const sps = beatmap.swingAnalysis;
   const njs = NoteJumpSpeed.create(
         prepared.info.audio.bpm,
         beatmap.info.njs || NoteJumpSpeed.FallbackNJS[beatmap.info.difficulty],
         beatmap.info.njsOffset,
      ),
      njsEvents = beatmap.data.difficulty.njsEvents;
   let njsEventMin: number | undefined;
   let njsEventMax: number | undefined;
   let hasNonFiniteNjsEvent = false;
   for (const event of njsEvents) {
      if (!Number.isFinite(event.value)) {
         hasNonFiniteNjsEvent = true;
         continue;
      }
      njsEventMin = njsEventMin === undefined ? event.value : Math.min(njsEventMin, event.value);
      njsEventMax = njsEventMax === undefined ? event.value : Math.max(njsEventMax, event.value);
   }
   if (hasNonFiniteNjsEvent) {
      const events = njsEvents.toSorted((a, b) => a.value - b.value);
      njsEventMin = events.at(0)?.value;
      njsEventMax = events.at(-1)?.value;
   }
   const values: Record<string, string> = {
      'stats__table-settings-version':
         beatmap.schemaVersion === 'Unknown' ? 'N/A' : beatmap.schemaVersion,
      'stats__table-settings-njs': String(round(njs.value, 3)),
      'stats__table-nps-overall': String(round(calculateNps(beatmap.data, duration), 2)),
      'stats__table-nps-mapped': String(
         round(
            calculateNps(
               beatmap.data,
               beatmap.timeProcessor.toRealTime(getLastInteractiveTime(beatmap.data)),
            ),
            2,
         ),
      ),
      'stats__table-nps-peak-16': String(
         round(calculateNpsPeak(beatmap.data, 16, beatmap.timeProcessor), 2),
      ),
      'stats__table-nps-peak-8': String(
         round(calculateNpsPeak(beatmap.data, 8, beatmap.timeProcessor), 2),
      ),
      'stats__table-nps-peak-4': String(
         round(calculateNpsPeak(beatmap.data, 4, beatmap.timeProcessor), 2),
      ),
      'stats__table-sps-avg-total': String(round(sps.total.perSecond, 2)),
      'stats__table-sps-avg-red': String(round(sps.red.perSecond, 2)),
      'stats__table-sps-avg-blue': String(round(sps.blue.perSecond, 2)),
      'stats__table-sps-median-total': String(round(sps.total.median, 2)),
      'stats__table-sps-median-red': String(round(sps.red.median, 2)),
      'stats__table-sps-median-blue': String(round(sps.blue.median, 2)),
      'stats__table-sps-peak-total': String(round(sps.total.peak, 2)),
      'stats__table-sps-peak-red': String(round(sps.red.peak, 2)),
      'stats__table-sps-peak-blue': String(round(sps.blue.peak, 2)),
      'stats__table-sps-total-total': String(round(sps.total.total, 2)),
      'stats__table-sps-total-red': String(round(sps.red.total, 2)),
      'stats__table-sps-total-blue': String(round(sps.blue.total, 2)),
      'stats__table-ni-ratio': String(round(note.red.total / note.blue.total, 2)),
      'stats__table-ni-maxscore': formatNumber(beatmap.score),
      'stats__table-ni-ebpm': String(round(swing.getMaxEffectiveBpm(sps.container), 2)),
      'stats__table-ni-ebpm-swing': String(round(swing.getMaxEffectiveBpmSwing(sps.container), 2)),
      'stats__table-ni-minspeed': `${round(swing.getMinSliderSpeed(sps.container) * 1000, 1)}ms`,
      'stats__table-ni-maxspeed': `${round(swing.getMaxSliderSpeed(sps.container) * 1000, 1)}ms`,
      'stats__table-nc-total': String(note.red.total + note.blue.total),
      'stats__table-nc-arc': String(arc.red.total + arc.blue.total),
      'stats__table-nc-chain': String(chain.red.total + chain.blue.total),
      'stats__table-nc-bomb': String(bomb.total),
      'stats__table-nc-red': String(note.red.total),
      'stats__table-nc-arc-red': String(arc.red.total),
      'stats__table-nc-chain-red': String(chain.red.total),
      'stats__table-nc-bomb-red': '0',
      'stats__table-nc-blue': String(note.blue.total),
      'stats__table-nc-arc-blue': String(arc.blue.total),
      'stats__table-nc-chain-blue': String(chain.blue.total),
      'stats__table-nc-bomb-blue': '0',
      'stats__table-nc-chroma': String(note.red.chroma + note.blue.chroma),
      'stats__table-nc-arc-chroma': String(arc.red.chroma + arc.blue.chroma),
      'stats__table-nc-chain-chroma': String(chain.red.chroma + chain.blue.chroma),
      'stats__table-nc-bomb-chroma': String(bomb.chroma),
      'stats__table-nc-noodle': String(note.red.noodleExtensions + note.blue.noodleExtensions),
      'stats__table-nc-arc-noodle': String(arc.red.noodleExtensions + arc.blue.noodleExtensions),
      'stats__table-nc-chain-noodle': String(
         chain.red.noodleExtensions + chain.blue.noodleExtensions,
      ),
      'stats__table-nc-bomb-noodle': String(bomb.noodleExtensions),
      'stats__table-nc-me': String(note.red.mappingExtensions + note.blue.mappingExtensions),
      'stats__table-nc-arc-me': String(arc.red.mappingExtensions + arc.blue.mappingExtensions),
      'stats__table-nc-chain-me': String(
         chain.red.mappingExtensions + chain.blue.mappingExtensions,
      ),
      'stats__table-nc-bomb-me': String(bomb.mappingExtensions),
      'stats__table-obstacles-total': String(beatmap.stats.obstacles.total),
      'stats__table-obstacles-interactive': String(beatmap.stats.obstacles.interactive),
      'stats__table-obstacles-chroma': String(beatmap.stats.obstacles.chroma),
      'stats__table-obstacles-noodle': String(beatmap.stats.obstacles.noodleExtensions),
      'stats__table-obstacles-me': String(beatmap.stats.obstacles.mappingExtensions),
   };
   values['stats__table-settings-njs-min'] = String(round(njs.value + (njsEventMin || 0), 3));
   values['stats__table-settings-njs-max'] = String(round(njs.value + (njsEventMax || 0), 3));
   values['stats__table-settings-njs-count'] = String(njsEvents.length);
   values['stats__table-settings-sdm'] = String(round(njs.offset, 3));
   values['stats__table-settings-hjd'] = String(round(njs.hjd, 3));
   values['stats__table-settings-jd'] = String(round(njs.jd, 3));
   values['stats__table-settings-rt'] = `${round(njs.reactionTime * 1000)}ms`;
   const eventBoxes = [
      beatmap.stats.lightColorEventBoxGroups,
      beatmap.stats.lightRotationEventBoxGroups,
      beatmap.stats.lightTranslationEventBoxGroups,
      beatmap.stats.fxEventBoxGroups,
   ];
   const boxTotal = (index: number, key: 'groups' | 'boxes' | 'bases') =>
      Object.values(eventBoxes[index]).reduce((sum, count) => sum + count[key], 0);
   const allTotal = (key: 'groups' | 'boxes' | 'bases') =>
      eventBoxes.reduce((sum, _, index) => sum + boxTotal(index, key), 0);
   for (const [prefix, index] of [
      ['color', 0],
      ['rotate', 1],
      ['translate', 2],
      ['fx', 3],
   ] as const) {
      values[`stats__table-ebg-group-${prefix}`] = String(boxTotal(index, 'groups'));
      values[`stats__table-ebg-box-${prefix}`] = String(boxTotal(index, 'boxes'));
      values[`stats__table-ebg-base-${prefix}`] = String(boxTotal(index, 'bases'));
   }
   values['stats__table-ebg-group-total'] = String(allTotal('groups'));
   values['stats__table-ebg-box-total'] = String(allTotal('boxes'));
   values['stats__table-ebg-base-total'] = String(allTotal('bases'));
   return values;
}

export function buildStatsDto(
   prepared: IPreparedMap,
   beatmap: IBeatmapContainer,
   duration: number,
): IStatsDto {
   const eventBoxes = [
      beatmap.stats.lightColorEventBoxGroups,
      beatmap.stats.lightRotationEventBoxGroups,
      beatmap.stats.lightTranslationEventBoxGroups,
      beatmap.stats.fxEventBoxGroups,
   ];
   const eventNames = Object.fromEntries(
      Object.keys(beatmap.stats.basicEvents).map((id) => [
         id,
         renamer.eventTypeRename(Number(id), beatmap.environment),
      ]),
   );
   const eventGroupNames = Object.fromEntries(
      [...new Set(eventBoxes.flatMap((counts) => Object.keys(counts)))].map((id) => [
         id,
         renamer.eventGroupRename(Number(id), beatmap.environment),
      ]),
   );
   const extensionCount = (key: 'chroma' | 'noodleExtensions' | 'mappingExtensions') =>
      [
         beatmap.stats.notes.red,
         beatmap.stats.notes.blue,
         beatmap.stats.arcs.red,
         beatmap.stats.arcs.blue,
         beatmap.stats.chains.red,
         beatmap.stats.chains.blue,
         beatmap.stats.bombs,
      ].some((count) => count[key] > 0);
   return {
      statsValues: buildStatsValues(prepared, beatmap, duration),
      statsNoteCount: beatmap.data.difficulty.colorNotes.length,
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
