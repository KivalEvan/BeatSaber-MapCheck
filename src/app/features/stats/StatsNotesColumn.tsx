import { For, createMemo, createSignal } from 'solid-js';
import { ObjectContainerType } from '../../../beatmap/container.ts';
import type { INoteStatsDto } from '../../../worker/protocol.ts';
import statsPanelStyles from './StatsPanel.module.scss';
import { Selectors, Value } from './StatsTableRows.tsx';
import { useStatsModel } from './statsModel.ts';

const NOTE_DIRECTION_ANY = 8;

type INoteData = INoteStatsDto['data'];

const countX = (notes: readonly INoteData[], x: number) =>
   notes.filter((note) => note.posX === x).length;
const countY = (notes: readonly INoteData[], y: number) =>
   notes.filter((note) => note.posY === y).length;
const countXY = (notes: readonly INoteData[], x: number, y: number) =>
   notes.filter((note) => note.posX === x && note.posY === y).length;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(min, value), max);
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
      (model().current?.beatmap?.noteContainer ?? []).filter((entry) => {
         const color = entry.data.color;
         return (
            (options.note || entry.type !== ObjectContainerType.COLOR) &&
            (options.arc || entry.type !== ObjectContainerType.ARC) &&
            (options.chain ||
               (entry.type !== ObjectContainerType.CHAIN &&
                  entry.type !== ObjectContainerType.LINK)) &&
            (options.bomb || entry.type !== ObjectContainerType.BOMB) &&
            (options.red || color !== 0) &&
            (options.blue || color !== 1)
         );
      });
   const placementData = createMemo(() => {
      const notes = filtered(placement()).map((entry) => entry.data);
      const divisor = notes.length || 1;
      const rows = [
         { y: 2, label: 'Top' },
         { y: 1, label: 'Middle' },
         { y: 0, label: 'Bottom' },
      ].map((row) => ({
         label: row.label,
         percentage: round((countY(notes, row.y) / divisor) * 100, 1),
         cells: [0, 1, 2, 3].map((x) => {
            const count = countXY(notes, x, row.y);
            return { count, percentage: round((count / divisor) * 100, 1) };
         }),
      }));
      const maximum = Math.max(1, ...rows.flatMap((row) => row.cells.map((cell) => cell.count)));
      return {
         total: notes.length,
         rows: rows.map((row) => ({
            ...row,
            cells: row.cells.map((cell) => ({ ...cell, intensity: cell.count / maximum })),
         })),
         lanes: [0, 1, 2, 3].map((x) => round((countX(notes, x) / divisor) * 100, 1)),
      };
   });
   const angleData = createMemo(() => {
      const buckets = Array<number>(9).fill(0);
      const notes = filtered(angle())
         .filter((entry) => entry.type !== ObjectContainerType.BOMB)
         .map((entry) => entry.data);
      for (const note of notes) {
         const roundedAngle = Math.round(Number(note.angle) / 45);
         const bucket =
            note.direction === NOTE_DIRECTION_ANY
               ? 8
               : Number.isFinite(roundedAngle)
                 ? ((roundedAngle % 8) + 8) % 8
                 : clamp(roundedAngle, 0, 7);
         buckets[bucket]++;
      }
      const divisor = notes.length || 1;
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
         total: notes.length,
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
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>Note Information</caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Red/Blue Ratio
                     </th>
                     <Value id="stats__table-ni-ratio" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Max Score
                     </th>
                     <Value id="stats__table-ni-maxscore" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Effective BPM
                     </th>
                     <Value id="stats__table-ni-ebpm" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Effective BPM (swing)
                     </th>
                     <Value id="stats__table-ni-ebpm-swing" />
                  </tr>
                  <tr class={hasSliderSpeed() ? '' : 'hidden'}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Min Slider Speed
                     </th>
                     <Value id="stats__table-ni-minspeed" />
                  </tr>
                  <tr class={hasSliderSpeed() ? '' : 'hidden'}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Max Slider Speed
                     </th>
                     <Value id="stats__table-ni-maxspeed" />
                  </tr>
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>Note Count</caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        <span class="visually-hidden">Color</span>
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Note
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Arc
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Chain
                     </th>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Bomb
                     </th>
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Total
                     </th>
                     <Value id="stats__table-nc-total" />
                     <Value id="stats__table-nc-arc" />
                     <Value id="stats__table-nc-chain" />
                     <Value id="stats__table-nc-bomb" />
                  </tr>
                  <tr class={statsPanelStyles['stats__note-row--red']}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Red
                     </th>
                     <Value id="stats__table-nc-red" />
                     <Value id="stats__table-nc-arc-red" />
                     <Value id="stats__table-nc-chain-red" />
                     <Value id="stats__table-nc-bomb-red">0</Value>
                  </tr>
                  <tr class={statsPanelStyles['stats__note-row--blue']}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Blue
                     </th>
                     <Value id="stats__table-nc-blue" />
                     <Value id="stats__table-nc-arc-blue" />
                     <Value id="stats__table-nc-chain-blue" />
                     <Value id="stats__table-nc-bomb-blue">0</Value>
                  </tr>
                  <tr class={hasExtension('chroma') ? '' : 'hidden'}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Chroma
                     </th>
                     <Value id="stats__table-nc-chroma" />
                     <Value id="stats__table-nc-arc-chroma" />
                     <Value id="stats__table-nc-chain-chroma" />
                     <Value id="stats__table-nc-bomb-chroma" />
                  </tr>
                  <tr class={hasExtension('noodle') ? '' : 'hidden'}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Noodle
                     </th>
                     <Value id="stats__table-nc-noodle" />
                     <Value id="stats__table-nc-arc-noodle" />
                     <Value id="stats__table-nc-chain-noodle" />
                     <Value id="stats__table-nc-bomb-noodle" />
                  </tr>
                  <tr class={hasExtension('mapping') ? '' : 'hidden'}>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Mapping Extensions
                     </th>
                     <Value id="stats__table-nc-me" />
                     <Value id="stats__table-nc-arc-me" />
                     <Value id="stats__table-nc-chain-me" />
                     <Value id="stats__table-nc-bomb-me" />
                  </tr>
               </tbody>
            </table>
         </div>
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
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Row
                     </th>
                     <For each={[1, 2, 3, 4]}>
                        {(lane) => (
                           <th class={statsPanelStyles['stats__table-header']} scope="col">
                              L{lane}
                           </th>
                        )}
                     </For>
                     <th class={statsPanelStyles['stats__table-header']} scope="col">
                        Share
                     </th>
                  </tr>
               </thead>
               <tbody id="stats__table-placement">
                  <For each={placementData().rows}>
                     {(row) => (
                        <tr>
                           <th class={statsPanelStyles['stats__table-header']} scope="row">
                              {row.label}
                           </th>
                           <For each={row.cells}>
                              {(cell, index) => (
                                 <td
                                    class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-cell']}`}
                                    style={`--stats-fill: ${cell.count ? 12 + cell.intensity * 38 : 0}%`}
                                    aria-label={`${row.label} row, lane ${index() + 1}: ${cell.count} objects, ${cell.percentage}%`}
                                 >
                                    <strong>{cell.count}</strong>
                                    <span>{cell.percentage}%</span>
                                 </td>
                              )}
                           </For>
                           <td
                              class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-total']}`}
                           >
                              {row.percentage}%
                           </td>
                        </tr>
                     )}
                  </For>
               </tbody>
               <tfoot>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row">
                        Lane
                     </th>
                     <For each={placementData().lanes}>
                        {(percentage) => (
                           <td
                              class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-total']}`}
                           >
                              {percentage}%
                           </td>
                        )}
                     </For>
                     <td
                        class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-total']}`}
                     >
                        {placementData().total ? '100%' : '0%'}
                     </td>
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
                                 <td
                                    class={`${statsPanelStyles['stats__table-element']} ${statsPanelStyles['stats__distribution-cell']}`}
                                    style={`--stats-fill: ${cell.count ? 12 + cell.intensity * 38 : 0}%`}
                                    aria-label={`${cell.label}: ${cell.count} objects, ${cell.percentage}%`}
                                 >
                                    <span
                                       class={statsPanelStyles['stats__direction']}
                                       aria-hidden="true"
                                    >
                                       {cell.symbol}
                                    </span>
                                    <strong>{cell.count}</strong>
                                    <span>{cell.percentage}%</span>
                                 </td>
                              )}
                           </For>
                        </tr>
                     )}
                  </For>
               </tbody>
            </table>
         </div>
         <div class={statsPanelStyles.stats__card}>
            <table class={statsPanelStyles.stats__table}>
               <caption class={statsPanelStyles['stats__table-caption']}>Obstacles</caption>
               <tbody>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Total
                     </th>
                     <Value id="stats__table-obstacles-total" />
                  </tr>
                  <tr>
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Interactive
                     </th>
                     <Value id="stats__table-obstacles-interactive" />
                  </tr>
                  <tr
                     class={
                        model().current?.beatmap?.statsExtensions.obstacleChroma ? '' : 'hidden'
                     }
                  >
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Chroma
                     </th>
                     <Value id="stats__table-obstacles-chroma" />
                  </tr>
                  <tr
                     class={
                        model().current?.beatmap?.statsExtensions.obstacleNoodle ? '' : 'hidden'
                     }
                  >
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Noodle
                     </th>
                     <Value id="stats__table-obstacles-noodle" />
                  </tr>
                  <tr
                     class={
                        model().current?.beatmap?.statsExtensions.obstacleMapping ? '' : 'hidden'
                     }
                  >
                     <th class={statsPanelStyles['stats__table-header']} scope="row" colSpan={2}>
                        Mapping Extensions
                     </th>
                     <Value id="stats__table-obstacles-me" />
                  </tr>
               </tbody>
            </table>
         </div>
      </div>
   );
}
