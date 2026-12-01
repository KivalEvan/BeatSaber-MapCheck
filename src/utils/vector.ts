export function vectorRotate<T extends number[]>(v: T, theta: number): T {
   return [
      v[0] * Math.cos(theta) - v[1] * Math.sin(theta),
      v[0] * Math.sin(theta) + v[1] * Math.cos(theta),
   ] as T;
}
