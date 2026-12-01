import type { IJsonObject, JsonValue } from '../types/checks/contracts.ts';

export function isJsonObject(value: unknown): value is IJsonObject {
   return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every(isJsonValue)
   );
}

export function isJsonValue(value: unknown): value is JsonValue {
   if (typeof value === 'object')
      return (
         value === null || (Array.isArray(value) ? value : Object.values(value)).every(isJsonValue)
      );
   return (
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))
   );
}

export function isNonNegativeInteger(value: unknown): value is number {
   return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
