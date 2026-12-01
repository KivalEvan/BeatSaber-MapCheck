import type { ControlSpec, ICheckDefinition, IJsonObject } from './contracts';
import { toggleControl } from './controls';

const checksBeforeNotes = [
   'aprilFools',
   'zip',
   'audio',
   'coverImage',
   'previewTime',
   'progression',
   'rankability',
   'mappedDuration',
   'wallVisibility',
   'timingDifference',
   'invalidObject',
   'outsidePlayable',
   'hotStart',
   'outro',
   'njs',
   'vnjs',
   'difficultyLabel',
   'insufficientLight',
   'invalidEventBox',
   'unlitBomb',
] as const;

const priorityResultChecks = ['oneSaber', 'excessiveDouble', 'colorCheck'] as const;

const otherNoteChecks = [
   'effectiveBPM',
   'acceptablePrec',
   'parity',
   'varySwing',
   'slowSlider',
   'inlineAngle',
   'shradoAngle',
   'speedPause',
   'improperArc',
   'improperChain',
   'improperWindow',
   'hitboxStair',
   'hitboxReverseStair',
   'hitboxInline',
   'hitboxPath',
   'parallelNotes',
   'handclap',
   'hammerHit',
   'angleOffset',
] as const;

const remainingChecks = [
   'stackedNote',
   'doubleDirectional',
   'visionBlock',
   'shortObstacle',
   'centerObstacle',
   'zeroObstacle',
   null, // Keep the reserved negative-obstacle slot.
   'rankableObstacle',
] as const;

const inputOrder = [
   ...checksBeforeNotes,
   ...otherNoteChecks,
   ...priorityResultChecks,
   ...remainingChecks,
] as const;
const outputOrder = [
   ...checksBeforeNotes,
   ...priorityResultChecks,
   ...otherNoteChecks,
   ...remainingChecks,
] as const;

export const EXPECTED_CHECK_IDS = Object.freeze(outputOrder.filter((id) => id !== null));
type CheckId = (typeof EXPECTED_CHECK_IDS)[number];

const inputPositions = new Map<string | null, number>(inputOrder.map((id, input) => [id, input]));

export function checkInputOrder(id: string): number {
   const position = inputPositions.get(id);
   if (position === undefined) throw new Error(`Check "${id}" is missing from the check order.`);
   return position;
}
const orderById = new Map(
   outputOrder.map((id, output) => [id, { input: inputPositions.get(id)!, output }]),
);

type CheckDefinitionInput<P extends IJsonObject> = Omit<
   ICheckDefinition<P>,
   'id' | 'order' | 'version'
> & { readonly id: CheckId; readonly version?: number };

export function defineCheck<P extends IJsonObject>(
   definition: CheckDefinitionInput<P>,
): ICheckDefinition<P> {
   const order = orderById.get(definition.id);
   if (order === undefined)
      throw new Error(`Check "${definition.id}" is missing from the check order.`);
   const { id, version = 1, ...metadata } = definition;
   return { id, version, ...metadata, order };
}

export type IToggleCheckParams = IJsonObject & { readonly enabled: boolean };

type CheckWithToggleInput<P extends IJsonObject> = Omit<CheckDefinitionInput<P>, 'controls'> & {
   readonly controls?: readonly ControlSpec[];
};

export function defineCheckWithToggle<P extends IJsonObject>(
   definition: CheckWithToggleInput<P>,
): ICheckDefinition<P> {
   return defineCheck<P>({
      ...definition,
      controls: [
         toggleControl('enabled', definition.title, { description: definition.description }),
         ...(definition.controls ?? []),
      ],
   });
}

type ToggleCheckInput = Omit<CheckWithToggleInput<IToggleCheckParams>, 'controls' | 'defaults'> & {
   readonly enabled?: boolean;
};

export function defineToggleCheck({
   enabled = true,
   ...definition
}: ToggleCheckInput): ICheckDefinition<IToggleCheckParams> {
   return defineCheckWithToggle<IToggleCheckParams>({ ...definition, defaults: { enabled } });
}
