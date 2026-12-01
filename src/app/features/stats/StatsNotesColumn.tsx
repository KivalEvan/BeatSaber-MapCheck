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
import { useStatsModel } from './statsModel.ts';

const noteFilters = { note: true, arc: true, chain: true, red: true, blue: true };

const noteMetrics = [
   { label: 'Red/Blue Ratio', id: 'ratio' },
   { label: 'Max Score', id: 'maxscore' },
   { label: 'Effective BPM', id: 'ebpm' },
   { label: 'Effective BPM (swing)', id: 'ebpm-swing' },
   { label: 'Min Slider Speed', id: 'minspeed', sliderSpeed: true },
   { label: 'Max Slider Speed', id: 'maxspeed', sliderSpeed: true },
];

const extensions = [
   { label: 'Chroma', key: 'chroma', obstacle: 'obstacleChroma', suffix: 'chroma' },
   { label: 'Noodle', key: 'noodle', obstacle: 'obstacleNoodle', suffix: 'noodle' },
   { label: 'Mapping Extensions', key: 'mapping', obstacle: 'obstacleMapping', suffix: 'me' },
] as const;

const noteColumns = ['Note', 'Arc', 'Chain', 'Bomb'];

const cellsByKind = (suffix: string, colored = false) =>
   noteColumns.map((kind) => ({
      id: `stats__table-nc${kind === 'Note' ? '' : '-' + kind.toLowerCase()}-${suffix}`,
      children: colored && kind === 'Bomb' ? '0' : undefined,
   }));

const noteTotal = {
   label: 'Total',
   cells: [
      { id: 'stats__table-nc-total', count: 'notes' },
      { id: 'stats__table-nc-arc' },
      { id: 'stats__table-nc-chain', count: 'chains' },
      { id: 'stats__table-nc-bomb', count: 'bombs' },
   ],
} as const;

const noteColorRows = ['Red', 'Blue'].map((label) => {
   const color = label.toLowerCase();
   return {
      label,
      class: statsPanelStyles[`stats__note-row--${color}`],
      cells: cellsByKind(color, true),
   };
});

const round = (value: number, decimals = 0) => {
   const factor = 10 ** decimals;
   return Math.round(value * factor) / factor;
};

export function StatsNotesColumn() {
   const model = useStatsModel();
   const hasSliderSpeed = () => {
      const values = model().values;
      return (
         values['stats__table-ni-minspeed'] !== '0ms' ||
         values['stats__table-ni-maxspeed'] !== '0ms'
      );
   };
   const hasExtension = (key: 'chroma' | 'noodle' | 'mapping') =>
      model().current?.beatmap?.statsExtensions[key] ?? false;
   const metrics = noteMetrics.map((field) => ({
      label: field.label,
      id: `stats__table-ni-${field.id}`,
      get class() {
         return field.sliderSpeed ? (hasSliderSpeed() ? '' : 'hidden') : undefined;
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
      { label: 'Interactive', id: 'stats__table-obstacles-interactive' },
      ...extensions.map((extension) => ({
         label: extension.label,
         id: `stats__table-obstacles-${extension.suffix}`,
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
   const placementData = createMemo(() => {
      const counts = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
      const lanes = [0, 0, 0, 0];
      let onGrid = 0;
      let outsideGrid = 0;
      for (const group of filtered(placement())) {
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
   });
   const angleData = createMemo(() => {
      const buckets = Array<number>(9).fill(0);
      let total = 0;
      let unknown = 0;
      for (const group of filtered(angle())) {
         total += group.total;
         unknown += group.unknownAngles;
         for (const [index, count] of group.angles.entries()) buckets[index] += count;
      }
      const divisor = total - unknown || 1;
      const maximum = Math.max(1, ...buckets);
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
   });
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
