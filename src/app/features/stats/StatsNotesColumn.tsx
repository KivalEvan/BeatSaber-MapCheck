import { For, createMemo, createSignal } from 'solid-js';
import statsPanelStyles from './StatsPanel.module.scss';
import {
   DistributionCell,
   DistributionShare,
   Selectors,
   StatsColumnHeadings,
   StatsHeading,
   StatsRow,
   StatsTable,
   StatsValueRow,
   Value,
} from './StatsTableRows.tsx';
import { useStatsModel } from './statsModel.ts';

const noteMetrics = [
   { label: 'Red/Blue Ratio', id: 'ratio' },
   { label: 'Max Score', id: 'maxscore' },
   { label: 'Effective BPM', id: 'ebpm' },
   { label: 'Effective BPM (swing)', id: 'ebpm-swing' },
];

const extensions = [
   { label: 'Chroma', key: 'chroma', obstacle: 'obstacleChroma', suffix: 'chroma' },
   { label: 'Noodle', key: 'noodle', obstacle: 'obstacleNoodle', suffix: 'noodle' },
   { label: 'Mapping Extensions', key: 'mapping', obstacle: 'obstacleMapping', suffix: 'me' },
] as const;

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
   const [placement, setPlacement] = createSignal<Record<string, boolean>>({
      note: true,
      arc: true,
      chain: true,
      bomb: true,
      red: true,
      blue: true,
   });
   const [angle, setAngle] = createSignal<Record<string, boolean>>({
      note: true,
      arc: true,
      chain: true,
      red: true,
      blue: true,
   });
   const filtered = (options: Record<string, boolean>) =>
      (model().current?.beatmap?.noteDistributions ?? []).filter(
         ({ type, color }) => options[type] && (color === undefined || options[color]),
      );
   const placementData = createMemo(() => {
      const counts = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
      const rows = [0, 0, 0];
      const lanes = [0, 0, 0, 0];
      let total = 0;
      for (const group of filtered(placement())) {
         total += group.total;
         for (const [row, positions] of group.positions.entries()) {
            rows[row] += group.rows[row];
            for (const [lane, count] of positions.entries()) counts[row][lane] += count;
         }
         for (const [lane, count] of group.lanes.entries()) lanes[lane] += count;
      }
      const percentage = (count: number) => round((count / (total || 1)) * 100, 1);
      const maximum = Math.max(1, ...counts.flat());
      return {
         total,
         rows: [
            { y: 2, label: 'Top' },
            { y: 1, label: 'Middle' },
            { y: 0, label: 'Bottom' },
         ].map(({ y, label }) => ({
            label,
            percentage: percentage(rows[y]),
            cells: counts[y].map((count) => ({
               count,
               percentage: percentage(count),
               intensity: count / maximum,
            })),
         })),
         lanes: lanes.map(percentage),
      };
   });
   const angleData = createMemo(() => {
      const buckets = Array<number>(9).fill(0);
      let total = 0;
      for (const group of filtered(angle())) {
         total += group.total;
         for (const [index, count] of group.angles.entries()) buckets[index] += count;
      }
      const divisor = total || 1;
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
               <For each={noteMetrics}>
                  {(field) => (
                     <StatsValueRow
                        label={field.label}
                        labelSpan={2}
                        id={`stats__table-ni-${field.id}`}
                     />
                  )}
               </For>
               <StatsValueRow
                  label="Min Slider Speed"
                  labelSpan={2}
                  id="stats__table-ni-minspeed"
                  class={hasSliderSpeed() ? '' : 'hidden'}
               />
               <StatsValueRow
                  label="Max Slider Speed"
                  labelSpan={2}
                  id="stats__table-ni-maxspeed"
                  class={hasSliderSpeed() ? '' : 'hidden'}
               />
            </tbody>
         </StatsTable>
         <StatsTable caption="Note Count">
            <tbody>
               <StatsColumnHeadings labels={['Note', 'Arc', 'Chain', 'Bomb']} hiddenLabel="Color" />
               <StatsRow label="Total">
                  <Value id="stats__table-nc-total" />
                  <Value id="stats__table-nc-arc" />
                  <Value id="stats__table-nc-chain" />
                  <Value id="stats__table-nc-bomb" />
               </StatsRow>
               <For each={['Red', 'Blue']}>
                  {(label) => {
                     const color = label.toLowerCase();
                     return (
                        <StatsRow
                           label={label}
                           class={statsPanelStyles[`stats__note-row--${color}`]}
                        >
                           <Value id={`stats__table-nc-${color}`} />
                           <Value id={`stats__table-nc-arc-${color}`} />
                           <Value id={`stats__table-nc-chain-${color}`} />
                           <Value id={`stats__table-nc-bomb-${color}`}>0</Value>
                        </StatsRow>
                     );
                  }}
               </For>
               <For each={extensions}>
                  {(extension) => (
                     <StatsRow
                        label={extension.label}
                        class={hasExtension(extension.key) ? '' : 'hidden'}
                     >
                        <Value id={`stats__table-nc-${extension.suffix}`} />
                        <Value id={`stats__table-nc-arc-${extension.suffix}`} />
                        <Value id={`stats__table-nc-chain-${extension.suffix}`} />
                        <Value id={`stats__table-nc-bomb-${extension.suffix}`} />
                     </StatsRow>
                  )}
               </For>
            </tbody>
         </StatsTable>
         <div
            class={`${statsPanelStyles.stats__card} ${statsPanelStyles['stats__card--distribution']}`}
         >
            <h3 class={statsPanelStyles['stats__card-title']}>Note Placement</h3>
            <Selectors
               prefix="placement"
               controls="stats__table-placement"
               types={['Note', 'Arc', 'Chain', 'Bomb']}
               colors={['Red', 'Blue']}
               enabled={placement}
               setEnabled={(key, value) =>
                  setPlacement((current) => ({ ...current, [key]: value }))
               }
            />
            <p class={statsPanelStyles['stats__distribution-summary']} role="status">
               {placementData().total} filtered objects
            </p>
            <table
               class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__distribution']} ${statsPanelStyles['stats__distribution--placement']}`}
            >
               <caption class="visually-hidden">Filtered note placement by row and lane</caption>
               <thead>
                  <StatsColumnHeadings labels={['Row', 'L1', 'L2', 'L3', 'L4', 'Share']} />
               </thead>
               <tbody id="stats__table-placement">
                  <For each={placementData().rows}>
                     {(row) => (
                        <tr>
                           <StatsHeading>{row.label}</StatsHeading>
                           <For each={row.cells}>
                              {(cell, index) => (
                                 <DistributionCell
                                    cell={cell}
                                    label={`${row.label} row, lane ${index() + 1}`}
                                 />
                              )}
                           </For>
                           <DistributionShare percentage={row.percentage} />
                        </tr>
                     )}
                  </For>
               </tbody>
               <tfoot>
                  <tr>
                     <StatsHeading>Lane</StatsHeading>
                     <For each={placementData().lanes}>
                        {(percentage) => <DistributionShare percentage={percentage} />}
                     </For>
                     <DistributionShare percentage={placementData().total ? 100 : 0} />
                  </tr>
               </tfoot>
            </table>
         </div>
         <div
            class={`${statsPanelStyles.stats__card} ${statsPanelStyles['stats__card--distribution']}`}
         >
            <h3 class={statsPanelStyles['stats__card-title']}>Note Angle</h3>
            <Selectors
               prefix="angle"
               controls="stats__table-angle"
               types={['Note', 'Arc', 'Chain']}
               colors={['Red', 'Blue']}
               enabled={angle}
               setEnabled={(key, value) => setAngle((current) => ({ ...current, [key]: value }))}
            />
            <p class={statsPanelStyles['stats__distribution-summary']} role="status">
               {angleData().total} filtered objects
            </p>
            <table
               class={`${statsPanelStyles.stats__table} ${statsPanelStyles['stats__distribution']} ${statsPanelStyles['stats__distribution--angle']}`}
            >
               <caption class="visually-hidden">Filtered note angle distribution</caption>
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
            </table>
         </div>
         <StatsTable caption="Obstacles">
            <tbody>
               <StatsValueRow label="Total" labelSpan={2} id="stats__table-obstacles-total" />
               <StatsValueRow
                  label="Interactive"
                  labelSpan={2}
                  id="stats__table-obstacles-interactive"
               />
               <For each={extensions}>
                  {(extension) => (
                     <StatsValueRow
                        label={extension.label}
                        labelSpan={2}
                        id={`stats__table-obstacles-${extension.suffix}`}
                        class={
                           model().current?.beatmap?.statsExtensions[extension.obstacle]
                              ? ''
                              : 'hidden'
                        }
                     />
                  )}
               </For>
            </tbody>
         </StatsTable>
      </div>
   );
}
