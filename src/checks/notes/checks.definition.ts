import {
   controlGroup,
   controlList,
   numberControl,
   tempoControl,
   toggleControl,
} from '../../types/checks/controls';
import {
   defineCheck,
   defineCheckWithToggle,
   defineToggleCheck,
   type IToggleCheckParams,
} from '../../types/checks/order';
import type { IJsonObject } from '../../types/checks/contracts';
import { round } from 'bsmap/utils/math';

export const acceptablePrecDefinition = defineCheck({
   id: 'acceptablePrec',
   category: 'note',
   title: 'Acceptable Beat Precision',
   description: 'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
   defaults: { enabled: true, prec: [8, 6] },
   controls: [
      toggleControl('enabled', 'Acceptable Beat Precision: ', {
         description:
            'Validate note timing placement is within timing precision.\ni.e: 1/8 1/6 1/x',
      }),
      { type: 'text', key: 'prec', label: '', parse: 'positive-integers' },
   ],
});

export type IAcceptablePrecParams = typeof acceptablePrecDefinition.defaults;

export interface IAngleOffsetParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   Negative: boolean;
   Excess: boolean;
   readonly 'Ignore Snap': boolean;
}

export const angleOffsetDefinition = defineCheck<IAngleOffsetParams>({
   id: 'angleOffset',
   category: 'note',
   title: 'Angle Offset',
   description: 'Check for unusual angle offset including for rankable criteria.',
   defaults: {
      enabled: false,
      Unrankable: false,
      Negative: false,
      Excess: false,
      'Ignore Snap': false,
   },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Angle Offset', {
            description: 'Check for unusual angle offset including for rankable criteria.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check for Unrankable angle offset.',
            }),
            toggleControl('Negative', 'Negative', {
               description: 'Check for Negative angle offset.',
            }),
            toggleControl('Excess', 'Excess', {
               description: 'Check for Excess angle offset.',
            }),
            toggleControl('Ignore Snap', 'Ignore Snap', {
               description: 'Check for Ignore Snap angle offset.',
            }),
         ),
      ),
   ],
});

export const colorCheckDefinition = defineCheck({
   id: 'colorCheck',
   category: 'note',
   title: 'Color Check',
   description: 'Compare note color with other colored note and the arrow on itself.',
   defaults: { enabled: true },
   controls: [
      toggleControl('enabled', 'Color Check (EXPERIMENTAL)', {
         description: 'Compare note color with other colored note and the arrow on itself.',
      }),
   ],
});

export type IColorCheckParams = typeof colorCheckDefinition.defaults;

export type IDoubleDirectionalParams = IToggleCheckParams;

export const doubleDirectionalDefinition = defineToggleCheck({
   id: 'doubleDirectional',
   category: 'note',
   title: 'Double-directional',
   description: 'Check double-directional note swing (this may not mean parity break).',
});

export interface IEffectiveBPMParams extends IJsonObject {
   readonly enabled: boolean;
   readonly adjustToBpm: boolean;
   scoreSaberBursts: boolean;
   ebpmThres: number;
   ebpmsThres: number;
}

export function adjustEffectiveBPMParams(
   params: IEffectiveBPMParams,
   bpm: number,
): IEffectiveBPMParams {
   return {
      ...params,
      adjustToBpm: false,
      ebpmThres: round(Math.min(450, bpm * 2 * 1.285714), 1),
      ebpmsThres: round(Math.min(350, bpm * 2), 1),
   };
}

export const effectiveBPMDefinition = defineCheck<IEffectiveBPMParams>({
   id: 'effectiveBPM',
   version: 2,
   category: 'note',
   title: 'Effective BPM',
   description:
      'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
   defaults: {
      enabled: true,
      adjustToBpm: true,
      scoreSaberBursts: false,
      ebpmThres: 450,
      ebpmsThres: 350,
   },
   controls: [
      toggleControl('enabled', 'Effective BPM threshold', {
         description:
            'Effective BPM is calculated by one hand making 1/2 precision movement relative to the BPM.\nEBPM starts from previous end note to next start note (typically for sliders).\nEBPM Swing starts from previous start note to next start note.',
      }),
      toggleControl('scoreSaberBursts', 'ScoreSaber burst review', {
         description:
            'Highlight swing gaps above 350 EBPM for review against ScoreSaber burst length, recovery and pattern limits. Swing grouping and burst boundaries need manual review.',
      }),
      numberControl('ebpmThres', 'threshold:', { min: 0, absolute: true, decimals: 1 }),
      numberControl('ebpmsThres', ' (swing): ', { min: 0, absolute: true, decimals: 1 }),
   ],
});

export const excessiveDoubleDefinition = defineCheckWithToggle({
   id: 'excessiveDouble',
   category: 'note',
   title: 'Excessive Double',
   description: 'Check for impractical amount of double notes.',
   defaults: { enabled: true, threshold: 0.6 } as const,
   controls: [],
});

export type IExcessiveDoubleParams = typeof excessiveDoubleDefinition.defaults;

export const hammerHitDefinition = defineToggleCheck({
   id: 'hammerHit',
   category: 'note',
   title: 'Hammer Hit',
   description:
      'Bomb placement that is too close to another note path causing risk of hitting the bomb.',
});

export const handclapDefinition = defineToggleCheck({
   id: 'handclap',
   category: 'note',
   title: 'Handclap',
   description:
      'Note pattern that may induce controller clashing during swing, does not capture implicit handclap such as crossover.',
});

export const hitboxInlineDefinition = defineToggleCheck({
   id: 'hitboxInline',
   category: 'note',
   title: 'Hitbox Inline',
   description: 'Check for overlapping note hitbox for inline note.',
});

export const hitboxPathDefinition = defineToggleCheck({
   id: 'hitboxPath',
   category: 'note',
   title: 'Hitbox Path',
   description: 'Check for overlapping pre-swing note hitbox at same time.',
});

export const hitboxReverseStairDefinition = defineToggleCheck({
   id: 'hitboxReverseStair',
   category: 'note',
   title: 'Hitbox Reverse Staircase',
   description: 'Check for overlapping pre-swing hitbox with note hitbox during swing.',
});

export const hitboxStairDefinition = defineToggleCheck({
   id: 'hitboxStair',
   category: 'note',
   title: 'Hitbox Staircase',
   description: 'Check for overlapping post-swing hitbox with note hitbox during swing.',
});

export interface IImproperArcParams extends IJsonObject {
   readonly enabled: boolean;
   Unrankable: boolean;
   readonly Disconnected: boolean;
   readonly Intersected: boolean;
}

export const improperArcDefinition = defineCheck<IImproperArcParams>({
   id: 'improperArc',
   category: 'note',
   title: 'Improper Arc',
   description: 'Check for correct use of arc.',
   defaults: { enabled: true, Unrankable: false, Disconnected: true, Intersected: true },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Improper Arc', {
            description: 'Check for correct use of arc.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check for Unrankable angle offset.',
            }),
            toggleControl('Disconnected', 'Disconnected', {
               description: 'Check for Disconnected angle offset.',
            }),
            toggleControl('Intersected', 'Intersected', {
               description: 'Check for Intersected angle offset.',
            }),
         ),
      ),
   ],
});

export const improperChainDefinition = defineCheck({
   id: 'improperChain',
   version: 2,
   category: 'note',
   title: 'Improper Chain',
   description: 'Check for correct use of chain.',
   defaults: {
      enabled: true,
      Unrankable: false,
      BeatLeader: false,
      minSliceCount: 2,
      openingNoteCount: 16,
      maxDirectionAngle: 45,
      linkHorizontalMargin: 1,
      linkVerticalMargin: 0,
      recoveryMultiplier: 1,
   },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Improper Chain', {
            description: 'Check for correct use of chain.',
         }),
         controlList(
            toggleControl('Unrankable', 'Unrankable', {
               description: 'Check legacy chain restrictions.',
            }),
            toggleControl('BeatLeader', 'Detailed chain limits', {
               description: 'Check chain heads, direction, placement, and recovery time.',
            }),
         ),
         numberControl('minSliceCount', 'Min slices (including head)', {
            min: 1,
            integer: true,
         }),
         numberControl('openingNoteCount', 'Opening notes without chains', {
            min: 0,
            integer: true,
         }),
         numberControl('maxDirectionAngle', 'Max link angle from head (°)', {
            min: 0,
            max: 180,
            decimals: 1,
         }),
         numberControl('linkHorizontalMargin', 'Horizontal link margin (cells)', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
         numberControl('linkVerticalMargin', 'Vertical link margin (cells)', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
         numberControl('recoveryMultiplier', 'Recovery / chain duration', {
            min: 0,
            step: 0.1,
            decimals: 3,
         }),
      ),
   ],
});

export type IImproperChainParams = typeof improperChainDefinition.defaults;

export const improperWindowDefinition = defineToggleCheck({
   id: 'improperWindow',
   category: 'note',
   title: 'Improper Window Snap',
   description: 'Check for slanted window snap timing.',
});

export const inlineAngleDefinition = defineCheckWithToggle({
   id: 'inlineAngle',
   category: 'note',
   title: 'Inline Sharp Angle',
   description: 'Check for angle changes within inline note.',
   defaults: { enabled: true, maxTime: 0.15 },
   controls: [tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 })],
});

export type IInlineAngleParams = typeof inlineAngleDefinition.defaults;

export type IOneSaberParams = IToggleCheckParams;

export const oneSaberDefinition = defineToggleCheck({
   id: 'oneSaber',
   category: 'note',
   title: 'One Saber',
   description: 'Check for one saber.',
});

export const parallelNotesDefinition = defineToggleCheck({
   id: 'parallelNotes',
   category: 'note',
   title: 'Parallel Notes',
   description: 'Also known as Lollope, notes that are parallel to each other.',
});

export const parityDefinition = defineCheck({
   id: 'parity',
   category: 'note',
   title: 'Parity Check',
   description: 'Perform parity check.',
   defaults: { enabled: true, warningThres: 90, errorThres: 45, allowedRot: 90 },
   controls: [
      controlGroup(
         toggleControl('enabled', 'Parity Check', { description: 'Perform parity check.' }),
      ),
   ],
});

export type IParityParams = typeof parityDefinition.defaults;

export const shradoAngleDefinition = defineCheckWithToggle({
   id: 'shradoAngle',
   category: 'note',
   title: 'shrado Angle',
   description: 'Look for common negative curvature pattern.',
   defaults: { enabled: false, distance: 1, maxTime: 0.15 },
   controls: [
      numberControl('distance', 'min distance: ', {
         min: 0,
         integer: true,
         breakBefore: true,
         clampMin: true,
      }),
      tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 }),
   ],
});

export type IShradoAngleParams = typeof shradoAngleDefinition.defaults;

export const slowSliderDefinition = defineCheckWithToggle({
   id: 'slowSlider',
   category: 'note',
   title: 'Slow Slider',
   description: 'Find sliders that require a slow swing.',
   defaults: { enabled: true, minSpeed: 0.025 },
   controls: [tempoControl('minSpeed', 'min speed (ms): ', ' (prec): ')],
});

export type ISlowSliderParams = typeof slowSliderDefinition.defaults;

export const speedPauseDefinition = defineCheckWithToggle({
   id: 'speedPause',
   category: 'note',
   title: 'Speed Pause',
   description: 'Look for stream/burst containing timing gap causing sudden change of pace.',
   defaults: { enabled: false, maxTime: 0.075 },
   controls: [tempoControl('maxTime', 'stream speed (ms): ', ' (prec): ')],
});

export type ISpeedPauseParams = typeof speedPauseDefinition.defaults;

export type IStackedNoteParams = IToggleCheckParams;

export const stackedNoteDefinition = defineToggleCheck({
   id: 'stackedNote',
   category: 'note',
   title: 'Stacked Note',
   description: 'Look for stacked note.',
});

export const varySwingDefinition = defineToggleCheck({
   id: 'varySwing',
   category: 'note',
   title: 'Varying Swing Speed',
   description: 'Check for varying swing speed due to changes in slider distance.',
});

export const visionBlockDefinition = defineCheck({
   id: 'visionBlock',
   category: 'note',
   title: 'Vision Block',
   description:
      'Find possible vision blocks caused by center notes. BeatLeader visibility also needs rating-based and in-game review.',
   defaults: {
      enabled: true,
      specific: 'difficulty' as 'difficulty' | 'time' | 'beatleader',
      minTime: 0.1,
      maxTime: 0.5,
   },
   controls: [
      toggleControl('enabled', 'Vision Block', {
         description: 'Check for vision block caused by center note.',
      }),
      {
         type: 'select',
         key: 'specific',
         label: 'Mode',
         options: [
            { label: 'VB time specific', value: 'time' },
            { label: 'VB difficulty specific', value: 'difficulty' },
            { label: 'BeatLeader review', value: 'beatleader' },
         ],
      },
      tempoControl('minTime', 'min time (ms): ', ' (beat): ', {
         beatStep: 0.1,
         maximumKey: 'maxTime',
      }),
      tempoControl('maxTime', 'max time (ms): ', ' (beat): ', { beatStep: 0.1 }),
   ],
});

export type IVisionBlockParams = typeof visionBlockDefinition.defaults;

export default [
   acceptablePrecDefinition,
   angleOffsetDefinition,
   colorCheckDefinition,
   doubleDirectionalDefinition,
   effectiveBPMDefinition,
   excessiveDoubleDefinition,
   hammerHitDefinition,
   handclapDefinition,
   hitboxInlineDefinition,
   hitboxPathDefinition,
   hitboxReverseStairDefinition,
   hitboxStairDefinition,
   improperArcDefinition,
   improperChainDefinition,
   improperWindowDefinition,
   inlineAngleDefinition,
   oneSaberDefinition,
   parallelNotesDefinition,
   parityDefinition,
   shradoAngleDefinition,
   slowSliderDefinition,
   speedPauseDefinition,
   stackedNoteDefinition,
   varySwingDefinition,
   visionBlockDefinition,
];
