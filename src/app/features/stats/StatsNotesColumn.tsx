import { round } from 'bsmap/utils/math';
import { statsFields, type NoteCountRow } from '../../../beatmap/statsFields.ts';
import type { INoteDistribution } from '../../../worker/protocol.ts';
import { For, Show, createMemo, createSignal } from 'solid-js';
import statsPanelStyles from './StatsPanel.module.scss';
import {
   DistributionCell,
   DistributionShare,
   DistributionTable,
   StatsColumnHeadings,
   StatsMatrix,
   StatsRow,
   StatsTable,
   StatsValueRows,
} from './StatsTableRows.tsx';
import { statsColumnLabel, useStatsModel } from './statsModel.ts';

const noteFilters = { note: true, arc: true, chain: true, red: true, blue: true };

const noteMetrics = [
   { label: 'Red/Blue Ratio', id: statsFields.noteRatio },
   { label: 'Max Score', id: statsFields.maxScore },
   { label: 'Effective BPM', id: statsFields.effectiveBpm },
   { label: 'Effective BPM (swing)', id: statsFields.swingBpm },
   { label: 'Min Slider Speed', id: statsFields.minSliderSpeed, sliderSpeed: true },
   { label: 'Max Slider Speed', id: statsFields.maxSliderSpeed, sliderSpeed: true },
];

const extensions = [
   { label: 'Chroma', key: 'chroma', obstacle: 'obstacleChroma', suffix: 'chroma' },
   { label: 'Noodle', key: 'noodle', obstacle: 'obstacleNoodle', suffix: 'noodle' },
   { label: 'Mapping Extensions', key: 'mapping', obstacle: 'obstacleMapping', suffix: 'me' },
] as const;

const noteKinds = ['note', 'arc', 'chain', 'bomb'] as const;
const noteColumns = noteKinds.map(statsColumnLabel);

function cellsByKind(row: NoteCountRow) {
   return noteKinds.map((kind) => ({
      id: statsFields.noteCount(kind, row),
      children: (row === 'red' || row === 'blue') && kind === 'bomb' ? '0' : undefined,
   }));
}

const noteTotal = {
   label: 'Total',
   cells: [
      { id: 'stats__table-nc-total', count: 'notes' },
      { id: statsFields.arcCount },
      { id: 'stats__table-nc-chain', count: 'chains' },
      { id: 'stats__table-nc-bomb', count: 'bombs' },
   ],
} as const;

const noteColorRows = (['red', 'blue'] as const).map((color) => ({
   label: statsColumnLabel(color),
   class: statsPanelStyles[`stats__note-row--${color}`],
   cells: cellsByKind(color),
}));

function placementSummary(groups: readonly INoteDistribution[]) {
   const counts = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
   const lanes = [0, 0, 0, 0];
   let onGrid = 0;
   let outsideGrid = 0;
   for (const group of groups) {
      outsideGrid += group.outsideGrid;
      onGrid += group.total - group.outsideGrid;
      for (const [row, positions] of group.positions.entries()) {
         for (const [lane, count] of positions.entries()) {
            counts[row][lane] += count;
            lanes[lane] += count;
         }
      }
   }
   const percentage = (count: number) => round((count / (onGrid || 1)) * 100, 1);
   const maximum = Math.max(1, ...counts.flat());
   const rows = [
      { y: 2, label: 'Top' },
      { y: 1, label: 'Middle' },
      { y: 0, label: 'Bottom' },
   ].map((row) => ({
      label: row.label,
      percentage: percentage(counts[row.y].reduce((sum, count) => sum + count, 0)),
      cells: counts[row.y].map((count) => ({
         count,
         percentage: percentage(count),
         intensity: count / maximum,
      })),
   }));
   return { onGrid, outsideGrid, rows, lanes: lanes.map(percentage) };
}

// Direction buckets start at down and advance in 45° steps. Bucket 8 holds dots.
const directions = [
   [
      { bucket: 5, symbol: '↖', label: 'Up-left' },
      { bucket: 4, symbol: '↑', label: 'Up' },
      { bucket: 3, symbol: '↗', label: 'Up-right' },
   ],
   [
      { bucket: 6, symbol: '←', label: 'Left' },
      { bucket: 8, symbol: '•', label: 'Any direction' },
      { bucket: 2, symbol: '→', label: 'Right' },
   ],
   [
      { bucket: 7, symbol: '↙', label: 'Down-left' },
      { bucket: 0, symbol: '↓', label: 'Down' },
      { bucket: 1, symbol: '↘', label: 'Down-right' },
   ],
];

function angleSummary(groups: readonly INoteDistribution[]) {
   const buckets = Array<number>(9).fill(0);
   let total = 0;
   let unknown = 0;
   for (const group of groups) {
      total += group.total;
      unknown += group.unknownAngles;
      for (const [index, count] of group.angles.entries()) buckets[index] += count;
   }
   const divisor = total - unknown || 1;
   const maximum = Math.max(1, ...buckets);
   return {
      total,
      unknown,
      rows: directions.map((row) =>
         row.map((direction) => ({
            ...direction,
            count: buckets[direction.bucket],
            percentage: round((buckets[direction.bucket] / divisor) * 100, 1),
            intensity: buckets[direction.bucket] / maximum,
         })),
      ),
   };
}

export function StatsNotesColumn() {
   const model = useStatsModel();
   const hasExtension = (key: 'chroma' | 'noodle' | 'mapping') =>
      model().current?.beatmap?.statsExtensions[key] ?? false;
   const metrics = noteMetrics.map((field) => ({
      label: field.label,
      id: field.id,
      get class() {
         if (!field.sliderSpeed) return undefined;
         return model().current?.beatmap?.hasSliderSpeed === false ? 'hidden' : '';
      },
   }));
   const noteRows = [
      noteTotal,
      ...noteColorRows,
      ...extensions.map((extension) => ({
         label: extension.label,
         get class() {
            return hasExtension(extension.key) ? '' : 'hidden';
         },
         cells: cellsByKind(extension.suffix),
      })),
   ];
   const obstacleRows = [
      { label: 'Total', id: 'stats__table-obstacles-total', count: 'obstacles' },
      { label: 'Interactive', id: statsFields.obstacles('interactive') },
      ...extensions.map((extension) => ({
         label: extension.label,
         id: statsFields.obstacles(extension.suffix),
         get class() {
            return model().current?.beatmap?.statsExtensions[extension.obstacle] ? '' : 'hidden';
         },
      })),
   ] as const;
   const [placement, setPlacement] = createSignal<Record<string, boolean>>({
      ...noteFilters,
      bomb: true,
   });
   const [angle, setAngle] = createSignal<Record<string, boolean>>(noteFilters);
   const filtered = (options: Record<string, boolean>) =>
      (model().current?.beatmap?.noteDistributions ?? []).filter(
         ({ type, color }) => options[type] && (color === undefined || options[color]),
      );
   const placementData = createMemo(() => placementSummary(filtered(placement())));
   const angleData = createMemo(() => angleSummary(filtered(angle())));

   return (
      <div class={`${statsPanelStyles.stats__column} ${statsPanelStyles['stats__column--notes']}`}>
         <StatsTable caption="Note Information">
            <tbody>
               <StatsValueRows rows={metrics} labelSpan={2} />
            </tbody>
         </StatsTable>
         <StatsTable caption="Note Count">
            <StatsMatrix columns={noteColumns} hiddenLabel="Color" rows={noteRows} />
         </StatsTable>
         <DistributionTable
            kind="placement"
            enabled={placement}
            setEnabled={setPlacement}
            summary={
               <>
                  {placementData().onGrid} on the grid
                  <Show when={placementData().outsideGrid}>
                     {(count) => `, ${count()} outside the grid`}
                  </Show>
               </>
            }
         >
            <thead>
               <StatsColumnHeadings labels={['Row', 'L1', 'L2', 'L3', 'L4', 'Share']} />
            </thead>
            <tbody id="stats__table-placement">
               <For each={placementData().rows}>
                  {(row) => (
                     <StatsRow label={row.label}>
                        <For each={row.cells}>
                           {(cell, index) => (
                              <DistributionCell
                                 cell={cell}
                                 label={`${row.label} row, lane ${index() + 1}`}
                              />
                           )}
                        </For>
                        <DistributionShare percentage={row.percentage} />
                     </StatsRow>
                  )}
               </For>
            </tbody>
            <tfoot>
               <StatsRow label="Lane">
                  <For each={placementData().lanes}>
                     {(percentage) => <DistributionShare percentage={percentage} />}
                  </For>
                  <DistributionShare percentage={placementData().onGrid ? 100 : 0} />
               </StatsRow>
            </tfoot>
         </DistributionTable>
         <DistributionTable
            kind="angle"
            enabled={angle}
            setEnabled={setAngle}
            summary={
               <>
                  {angleData().total} filtered objects
                  <Show when={angleData().unknown}>
                     {(count) => `, ${count()} with unknown angles`}
                  </Show>
               </>
            }
         >
            <tbody id="stats__table-angle">
               <For each={angleData().rows}>
                  {(row) => (
                     <tr>
                        <For each={row}>
                           {(cell) => (
                              <DistributionCell
                                 label={cell.label}
                                 cell={cell}
                                 symbol={cell.symbol}
                              />
                           )}
                        </For>
                     </tr>
                  )}
               </For>
            </tbody>
         </DistributionTable>
         <StatsTable caption="Obstacles">
            <tbody>
               <StatsValueRows rows={obstacleRows} labelSpan={2} />
            </tbody>
         </StatsTable>
      </div>
   );
}
