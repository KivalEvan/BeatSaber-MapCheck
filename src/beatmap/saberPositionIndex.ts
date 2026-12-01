/** Matches a saber and both coordinates with strict equality. */
export class SaberPositionIndex<Value> {
   private readonly colors = new Map<number, Map<number, Map<number, Value>>>();

   get(color: number, x: number, y: number): Value | undefined {
      return this.colors.get(color)?.get(x)?.get(y);
   }

   set(color: number, x: number, y: number, value: Value): void {
      // Map would otherwise match NaN to itself.
      if (Number.isNaN(color) || Number.isNaN(x) || Number.isNaN(y)) return;
      let byX = this.colors.get(color);
      if (!byX) this.colors.set(color, (byX = new Map()));
      let byY = byX.get(x);
      if (!byY) byX.set(x, (byY = new Map()));
      byY.set(y, value);
   }

   delete(color: number, x: number, y: number): void {
      this.colors.get(color)?.get(x)?.delete(y);
   }
}
