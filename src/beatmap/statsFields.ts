import { round } from 'bsmap/utils/math';
import type { eventBoxSources } from './container.ts';

export type NoteCountRow = 'red' | 'blue' | 'chroma' | 'noodle' | 'me';
export const swingHands = ['total', 'red', 'blue'] as const;
export const boxMeasures = ['group', 'box', 'base'] as const;
type EventBoxType = (typeof eventBoxSources)[number][0];

/** Stable worker field names. Statistics also uses them as table cell IDs. */
export const statsFields = {
   version: 'stats__table-settings-version',
   njs: 'stats__table-settings-njs',
   minNjs: 'stats__table-settings-njs-min',
   maxNjs: 'stats__table-settings-njs-max',
   spawnDistanceModifier: 'stats__table-settings-sdm',
   halfJumpDuration: 'stats__table-settings-hjd',
   jumpDistance: 'stats__table-settings-jd',
   reactionTime: 'stats__table-settings-rt',
   overallNps: 'stats__table-nps-overall',
   mappedNps: 'stats__table-nps-mapped',
   peakNps(beats: 4 | 8 | 16) {
      return `stats__table-nps-peak-${beats}`;
   },
   swings(metric: 'avg' | 'median' | 'peak' | 'total', hand: (typeof swingHands)[number]) {
      return `stats__table-sps-${metric}-${hand}`;
   },
   noteRatio: 'stats__table-ni-ratio',
   maxScore: 'stats__table-ni-maxscore',
   effectiveBpm: 'stats__table-ni-ebpm',
   swingBpm: 'stats__table-ni-ebpm-swing',
   minSliderSpeed: 'stats__table-ni-minspeed',
   maxSliderSpeed: 'stats__table-ni-maxspeed',
   arcCount: 'stats__table-nc-arc',
   noteCount(kind: 'note' | 'arc' | 'chain' | 'bomb', row: NoteCountRow) {
      const suffix = kind === 'note' ? '' : '-' + kind;
      return `stats__table-nc${suffix}-${row}`;
   },
   obstacles(row: 'interactive' | 'chroma' | 'noodle' | 'me') {
      return `stats__table-obstacles-${row}`;
   },
   eventBoxes(measure: (typeof boxMeasures)[number], type: EventBoxType | 'total') {
      return `stats__table-ebg-${measure}-${type}`;
   },
} as const;

export function formatOverallNps(noteCount: number, duration: number | null): string {
   return duration === null ? 'N/A' : String(round(noteCount / duration, 2));
}
