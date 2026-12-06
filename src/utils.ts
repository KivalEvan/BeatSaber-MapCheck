import type { IJsonObject, JsonValue } from './types/checks/contracts.ts';

// Value validation

export function isRecord(value: unknown): value is Record<string, unknown> {
   return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isJsonObject(value: unknown): value is IJsonObject {
   return isRecord(value) && Object.values(value).every(isJsonValue);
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

// Errors and cancellation

export const ABORT_ERROR_NAME = 'AbortError';
export const ABORT_ERROR_MESSAGE = 'The operation was aborted.';

export function createAbortError(): DOMException {
   return new DOMException(ABORT_ERROR_MESSAGE, ABORT_ERROR_NAME);
}

export function isAbortError(error: unknown): boolean {
   return (
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === ABORT_ERROR_NAME
   );
}

export function getErrorMessage(error: unknown): string {
   return error instanceof Error ? error.message : String(error);
}

// Beatmap keys and loader tags

export function encodeDifficultyKey(characteristic: string, difficulty: string): string {
   return JSON.stringify([characteristic, difficulty]);
}

export function loadTag(name: string): string[] {
   return ['load', name];
}

// Map source input

export function sanitizeUrl(url: string): string {
   let parsed: URL;
   try {
      parsed = new URL(url.trim());
   } catch {
      throw new Error('Invalid URL');
   }
   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid URL');
   }
   if (parsed.username || parsed.password) {
      throw new Error('Invalid URL');
   }
   if (parsed.protocol === 'http:') parsed.protocol = 'https:';
   return parsed.toString();
}

export function sanitizeBeatSaverId(id: string): string {
   const regexID = /^[0-9a-fA-F]{1,6}$/;
   id = id.trim();
   if (/^!bsr /.test(id)) {
      id = id.replace('!bsr ', '');
   }
   if (regexID.test(id)) {
      return id;
   }
   throw new Error('Invalid ID');
}

// Geometry

export function vectorRotate<T extends number[]>(v: T, theta: number): T {
   return [
      v[0] * Math.cos(theta) - v[1] * Math.sin(theta),
      v[0] * Math.sin(theta) + v[1] * Math.cos(theta),
   ] as T;
}
