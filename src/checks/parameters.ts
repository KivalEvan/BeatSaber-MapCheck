import type {
   ICheckDefinition,
   ICheckParameterSnapshot,
   ControlSpec,
   IJsonObject,
   JsonPrimitive,
   JsonValue,
} from '../types/checks/contracts';

export interface ICheckParameterSnapshotInput {
   readonly [checkId: string]: unknown;
}

interface IJsonRecord {
   [key: string]: JsonValue;
}

interface IControlRules {
   readonly selectableValues: Map<string, JsonPrimitive[]>;
   readonly numericControls: Map<string, Extract<ControlSpec, { type: 'number' | 'tempo' }>>;
   readonly positiveIntegerArrayKeys: Set<string>;
}

const hasOwn = (value: object, key: string): boolean =>
   Object.prototype.hasOwnProperty.call(value, key);

function isJsonObject(value: unknown): value is IJsonObject {
   if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
   const prototype = Object.getPrototypeOf(value);
   return prototype === Object.prototype || prototype === null;
}

function validateJsonValue(value: unknown, path: string): asserts value is JsonValue {
   if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
   if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error(`${path} must be a finite number.`);
      return;
   }
   if (Array.isArray(value)) {
      value.forEach((entry, index) => validateJsonValue(entry, `${path}[${index}]`));
      return;
   }
   if (isJsonObject(value)) {
      for (const key of Object.keys(value)) validateJsonValue(value[key], `${path}.${key}`);
      return;
   }
   throw new Error(`${path} must be a JSON value.`);
}

function matchesJsonShape(value: JsonValue, shape: JsonValue): boolean {
   if (shape === null || value === null) return value === shape;
   if (typeof shape === 'number' || typeof value === 'number')
      return typeof value === 'number' && typeof shape === 'number';
   if (typeof shape === 'string' || typeof value === 'string')
      return typeof value === 'string' && typeof shape === 'string';
   if (typeof shape === 'boolean' || typeof value === 'boolean')
      return typeof value === 'boolean' && typeof shape === 'boolean';
   if (Array.isArray(shape) || Array.isArray(value)) {
      if (!Array.isArray(shape) || !Array.isArray(value)) return false;
      return (
         (shape.length > 0 || value.length === 0) &&
         value.every((entry) => shape.some((expected) => matchesJsonShape(entry, expected)))
      );
   }
   if (!isJsonObject(shape) || !isJsonObject(value)) return false;
   const shapeKeys = Object.keys(shape);
   return (
      shapeKeys.length === Object.keys(value).length &&
      shapeKeys.every((key) => hasOwn(value, key) && matchesJsonShape(value[key], shape[key]))
   );
}

function validateJsonShape(
   value: unknown,
   shape: JsonValue,
   path: string,
): asserts value is JsonValue {
   validateJsonValue(value, path);
   if (!matchesJsonShape(value, shape))
      throw new Error(`${path} does not match its default JSON shape.`);
}

function cloneJsonValue(value: JsonValue): JsonValue {
   if (Array.isArray(value)) return value.map(cloneJsonValue);
   if (!isJsonObject(value)) return value;
   const clone = Object.create(null) as IJsonRecord;
   for (const key of Object.keys(value)) clone[key] = cloneJsonValue(value[key]);
   return clone;
}

function deepFreeze<T extends JsonValue>(value: T): T {
   if (Array.isArray(value)) value.forEach(deepFreeze);
   else if (isJsonObject(value)) Object.keys(value).forEach((key) => deepFreeze(value[key]));
   if (typeof value === 'object' && value !== null) Object.freeze(value);
   return value;
}

function collectControlRules(
   controls: readonly ControlSpec[],
   rules: IControlRules = {
      selectableValues: new Map(),
      numericControls: new Map(),
      positiveIntegerArrayKeys: new Set(),
   },
): IControlRules {
   for (const control of controls) {
      if (control.type === 'group') {
         collectControlRules(control.controls, rules);
         continue;
      }
      if (control.type === 'select' || control.type === 'radio') {
         const values = rules.selectableValues.get(control.key) ?? [];
         for (const option of control.options) {
            validateJsonValue(option.value, `Control option "${control.key}"`);
            values.push(option.value);
         }
         rules.selectableValues.set(control.key, values);
      } else if (control.type === 'number' || control.type === 'tempo') {
         if (rules.numericControls.has(control.key))
            throw new Error(`Duplicate numeric control parameter "${control.key}".`);
         rules.numericControls.set(control.key, control);
      } else if (control.type === 'text' && control.parse === 'positive-integers') {
         rules.positiveIntegerArrayKeys.add(control.key);
      }
   }
   return rules;
}

function normalizeNumericControlValues(
   params: IJsonRecord,
   rules: IControlRules,
   onlyKeys?: ReadonlySet<string>,
): void {
   for (const [key, control] of rules.numericControls) {
      if (onlyKeys !== undefined && !onlyKeys.has(key)) continue;
      const value = params[key];
      if (typeof value !== 'number' || !Number.isFinite(value))
         throw new Error(`Parameter "${key}" must be a finite number.`);
      const scale = control.type === 'tempo' ? 1000 : 1;
      let normalized = value * scale;
      if ((control.type === 'tempo' && control.absolute !== false) || control.absolute)
         normalized = Math.abs(normalized);
      if (control.type === 'number' && control.integer && !Number.isInteger(normalized))
         throw new Error(`Parameter "${key}" must be an integer.`);
      if (control.min !== undefined && normalized < control.min)
         throw new Error(`Parameter "${key}" must be at least ${control.min}.`);
      if (control.max !== undefined && normalized > control.max)
         throw new Error(`Parameter "${key}" must be at most ${control.max}.`);
      params[key] = normalized / scale;
   }
}

interface IValidatedDefinition {
   readonly rules: IControlRules;
   readonly defaults: IJsonRecord;
}

function validateControlValues(
   definition: ICheckDefinition<IJsonObject>,
   params: IJsonObject,
   rules: IControlRules,
): void {
   for (const [key, values] of rules.selectableValues) {
      if (!hasOwn(params, key))
         throw new Error(`Selectable parameter "${key}" is missing from check "${definition.id}".`);
      if (!values.some((value) => Object.is(value, params[key])))
         throw new Error(
            `Parameter "${key}" is not a valid control option for "${definition.id}".`,
         );
   }
   for (const [key, control] of rules.numericControls) {
      if (typeof params[key] !== 'number' || !Number.isFinite(params[key]))
         throw new Error(
            `Parameter "${key}" must be a finite number for check "${definition.id}".`,
         );
      if (control.type === 'number' && control.integer && !Number.isInteger(params[key]))
         throw new Error(`Parameter "${key}" must be an integer for check "${definition.id}".`);
   }
   for (const key of rules.positiveIntegerArrayKeys) {
      if (
         !Array.isArray(params[key]) ||
         !params[key].every(
            (value) => typeof value === 'number' && Number.isInteger(value) && value > 0,
         )
      ) {
         throw new Error(
            `Parameter "${key}" must be an array of positive integers for check "${definition.id}".`,
         );
      }
   }
}

function validateDefinition(definition: ICheckDefinition<IJsonObject>): IValidatedDefinition {
   validateJsonValue(definition.defaults, `Defaults for check "${definition.id}"`);
   if (!isJsonObject(definition.defaults) || !hasOwn(definition.defaults, 'enabled'))
      throw new Error(`Check "${definition.id}" must define an enabled parameter.`);
   if (typeof definition.defaults.enabled !== 'boolean')
      throw new Error(`Check "${definition.id}" must have a boolean enabled parameter.`);

   const rules = collectControlRules(definition.controls);
   const defaults = cloneJsonValue(definition.defaults) as IJsonRecord;
   normalizeNumericControlValues(defaults, rules);
   validateControlValues(definition, defaults, rules);
   return { rules, defaults };
}

export function createDefaultParameterSnapshot(
   definitions: readonly ICheckDefinition<IJsonObject>[],
): ICheckParameterSnapshot {
   return createParameterSnapshot(definitions);
}

export function createParameterSnapshot(
   definitions: readonly ICheckDefinition<IJsonObject>[],
   input: ICheckParameterSnapshotInput = Object.create(null),
): ICheckParameterSnapshot {
   if (!isJsonObject(input)) throw new Error('Check parameter snapshot must be an object.');

   const definitionsById = new Map(definitions.map((definition) => [definition.id, definition]));
   for (const checkId of Object.keys(input)) {
      if (!definitionsById.has(checkId))
         throw new Error(`Unknown check parameter ID "${checkId}".`);
      if (!isJsonObject(input[checkId]))
         throw new Error(`Parameters for check "${checkId}" must be an object.`);
   }

   const snapshot = Object.create(null) as Record<
      string,
      IJsonObject & { readonly enabled: boolean }
   >;
   for (const definition of definitions) {
      const { rules, defaults } = validateDefinition(definition);
      const supplied = hasOwn(input, definition.id) ? input[definition.id] : undefined;
      const suppliedNumericKeys = supplied === undefined ? undefined : new Set<string>();
      if (supplied !== undefined) {
         for (const key of Object.keys(supplied as IJsonObject)) {
            if (!hasOwn(definition.defaults, key))
               throw new Error(`Unknown parameter "${key}" for check "${definition.id}".`);
            const value = (supplied as IJsonObject)[key];
            validateJsonShape(value, definition.defaults[key], `Parameter "${key}"`);
            defaults[key] = cloneJsonValue(value);
            if (rules.numericControls.has(key)) suppliedNumericKeys?.add(key);
         }
      }
      if (suppliedNumericKeys !== undefined)
         normalizeNumericControlValues(defaults, rules, suppliedNumericKeys);
      validateControlValues(definition, defaults, rules);
      snapshot[definition.id] = deepFreeze(defaults) as IJsonObject & { readonly enabled: boolean };
   }
   return deepFreeze(snapshot) as ICheckParameterSnapshot;
}
