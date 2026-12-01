import type { ICheckDefinition, IJsonObject } from '../types/checks/contracts';
import { EXPECTED_CHECK_IDS } from '../types/checks/order';

export { EXPECTED_CHECK_IDS } from '../types/checks/order';
export const EXPECTED_CHECK_COUNT = EXPECTED_CHECK_IDS.length;

function validateOrder(order: number, type: 'input' | 'output', checkId: string): void {
   if (!Number.isInteger(order) || order < 0)
      throw new Error(`Check "${checkId}" has invalid ${type} order metadata.`);
}

function createDefinitions(definitions: readonly ICheckDefinition<IJsonObject>[]) {
   const byId = new Map<string, ICheckDefinition<IJsonObject>>();
   const inputOrders = new Set<number>();
   const outputOrders = new Set<number>();
   for (const definition of definitions) {
      if (!definition.id) throw new Error('A check definition is missing a stable ID.');
      if (byId.has(definition.id)) throw new Error(`Duplicate check ID "${definition.id}".`);
      validateOrder(definition.order.input, 'input', definition.id);
      validateOrder(definition.order.output, 'output', definition.id);
      if (inputOrders.has(definition.order.input))
         throw new Error(`Duplicate input order for check "${definition.id}".`);
      if (outputOrders.has(definition.order.output))
         throw new Error(`Duplicate output order for check "${definition.id}".`);
      byId.set(definition.id, definition);
      inputOrders.add(definition.order.input);
      outputOrders.add(definition.order.output);
   }

   const ordered = [...definitions].sort((a, b) => a.order.output - b.order.output);
   if (ordered.length !== EXPECTED_CHECK_COUNT)
      throw new Error(`Expected ${EXPECTED_CHECK_COUNT} checks, received ${ordered.length}.`);
   for (const [index, expectedId] of EXPECTED_CHECK_IDS.entries()) {
      if (ordered[index].id !== expectedId)
         throw new Error(`Check order does not match the expected ID "${expectedId}".`);
   }
   return { ordered: Object.freeze(ordered), byId };
}

// Keep the direct call so Vitest refreshes the glob when check files change.
const { ordered: checkDefinitions, byId } = createDefinitions(
   Object.values(
      import.meta.glob('./*/*.definition.ts', {
         eager: true,
         import: 'default',
         query: { checkRegistry: 'definition' },
      }),
   ),
);

export { checkDefinitions };

export function getCheckDefinition(id: string): ICheckDefinition<IJsonObject> | undefined {
   return byId.get(id);
}
