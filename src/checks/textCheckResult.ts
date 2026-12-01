import type { CheckSeverity, ICheckResult } from '../types/checks/contracts';

export function textCheckResult(
   checkId: string,
   code: string,
   severity: CheckSeverity,
   text: string | readonly string[],
   metadata?: Pick<ICheckResult, 'numbers' | 'locations'>,
): ICheckResult {
   return {
      id: `${checkId}.${code}`,
      checkId,
      code,
      severity,
      message:
         typeof text === 'string'
            ? [{ type: 'text', text }]
            : text.map((text) => ({ type: 'text', text })),
      ...metadata,
   };
}
