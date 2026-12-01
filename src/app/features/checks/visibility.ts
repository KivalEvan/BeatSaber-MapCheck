const HIDDEN_CHECK_IDS = new Set(['aprilFools']);

export function isCheckVisibleInUi(checkId: string): boolean {
   return !HIDDEN_CHECK_IDS.has(checkId);
}
