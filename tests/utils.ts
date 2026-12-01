import { expect } from 'vitest';
import type { ICheckResult } from '../src/types/checks/contracts';

function selectResult(index: number | string, results: ICheckResult[]): ICheckResult | undefined {
   return typeof index === 'number'
      ? results[index]
      : results.find((result) => result.message.some((part) => part.text.includes(index)));
}

function expectedBeats(expected: number[][] | number[]): number[] {
   return Array.isArray(expected[0]) ? (expected as number[][])[0] : (expected as number[]);
}

export function getAndCompareTimeResult(
   index: number | string,
   results: ICheckResult[],
   expected: number[][] | number[],
): void {
   const result = selectResult(index, results);
   if (!result) {
      throw new Error(
         `map always intentionally add erroneous part, did the check fail or missing error?\nexpected: ${JSON.stringify(expected)}\nresults: ${JSON.stringify(results, null, 2)}`,
      );
   }
   const locations =
      result.locations ?? result.groupLocations?.map((location) => location.item) ?? [];
   if (!locations.length) throw new Error('output should contain locations');
   expect(locations.map((location) => location.beat).toSorted((a, b) => a - b)).toEqual(
      expectedBeats(expected).toSorted((a, b) => a - b),
   );
}

export function getAndCompareStringValue(
   index: number | string,
   results: ICheckResult[],
   expected: string,
): void {
   const result = selectResult(index, results);
   if (!result) {
      throw new Error(
         `map always intentionally add erroneous part, did the check fail or missing error?\nexpected: ${JSON.stringify(expected)}\nresults: ${JSON.stringify(results, null, 2)}`,
      );
   }
   expect(
      result.message
         .slice(1)
         .map((part) => part.text)
         .join(''),
   ).toContain(expected);
}

export function getAndCompareStringLabel(
   index: number | string,
   results: ICheckResult[],
   expected: string,
): void {
   const result = selectResult(index, results);
   if (!result) {
      throw new Error(
         `map always intentionally add erroneous part, did the check fail or missing error?\nexpected: ${JSON.stringify(expected)}\nresults: ${JSON.stringify(results, null, 2)}`,
      );
   }
   expect(result.message[0]?.text).toContain(expected);
}
