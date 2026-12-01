export interface IJsonStructureLimits {
   readonly fileValueLimit: number;
   readonly totalValueLimit: number;
   readonly previousValueCount: number;
   readonly nestingLimit: number;
}

export interface IJsonStructureStats {
   readonly valueCount: number;
   readonly maximumNesting: number;
}

const enum State {
   ROOT_VALUE,
   ROOT_END,
   ARRAY_VALUE,
   ARRAY_END,
   OBJECT_KEY,
   OBJECT_COLON,
   OBJECT_VALUE,
   OBJECT_END,
}

function isJsonWhitespace(character: string): boolean {
   return character === ' ' || character === '\t' || character === '\n' || character === '\r';
}

function skipString(text: string, offset: number): number {
   for (let index = offset + 1; index < text.length; index++) {
      if (text[index] === '\\') {
         index++;
      } else if (text[index] === '"') {
         return index;
      }
   }
   return text.length;
}

function canStartValue(state: State): boolean {
   return state === State.ROOT_VALUE || state === State.ARRAY_VALUE || state === State.OBJECT_VALUE;
}

/**
 * Counts JSON values and container nesting without accepting or rejecting JSON syntax.
 */
export function scanJsonStructure(text: string, limits: IJsonStructureLimits): IJsonStructureStats {
   // Keep only parser states; the root slot remains below all open containers.
   const states: State[] = [State.ROOT_VALUE];
   let valueCount = 0;
   let maximumNesting = 0;

   const startValue = (state: State): void => {
      valueCount++;
      if (valueCount > limits.fileValueLimit) {
         throw new Error(
            `JSON/DAT file exceeds the ${limits.fileValueLimit.toLocaleString('en-US')} value limit.`,
         );
      }
      if (limits.previousValueCount + valueCount > limits.totalValueLimit) {
         throw new Error(
            `JSON/DAT files exceed the ${limits.totalValueLimit.toLocaleString('en-US')} total value limit.`,
         );
      }
      states[states.length - 1] =
         state === State.ARRAY_VALUE
            ? State.ARRAY_END
            : state === State.OBJECT_VALUE
              ? State.OBJECT_END
              : State.ROOT_END;
   };

   for (let index = 0; index < text.length; index++) {
      const character = text[index]!;
      if (isJsonWhitespace(character)) continue;

      const state = states[states.length - 1]!;
      if (character === '"') {
         if (state === State.OBJECT_KEY) {
            states[states.length - 1] = State.OBJECT_COLON;
         } else if (canStartValue(state)) {
            startValue(state);
         }
         index = skipString(text, index);
         continue;
      }

      if (character === '{' || character === '[') {
         if (!canStartValue(state)) continue;
         startValue(state);
         states.push(character === '[' ? State.ARRAY_VALUE : State.OBJECT_KEY);
         const nesting = states.length - 1;
         maximumNesting = Math.max(maximumNesting, nesting);
         if (nesting > limits.nestingLimit) {
            throw new Error('JSON/DAT file exceeds the nesting limit.');
         }
         continue;
      }

      if (character === ']') {
         if (state === State.ARRAY_VALUE || state === State.ARRAY_END) states.pop();
         continue;
      }
      if (character === '}') {
         if (state >= State.OBJECT_KEY) states.pop();
         continue;
      }
      if (character === ',') {
         if (state === State.ARRAY_VALUE || state === State.ARRAY_END) {
            states[states.length - 1] = State.ARRAY_VALUE;
         } else if (state === State.OBJECT_END) {
            states[states.length - 1] = State.OBJECT_KEY;
         }
         continue;
      }
      if (character === ':' && state === State.OBJECT_COLON) {
         states[states.length - 1] = State.OBJECT_VALUE;
         continue;
      }
      if (canStartValue(state)) startValue(state);
   }

   return { valueCount, maximumNesting };
}
