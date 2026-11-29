export interface Point {
  x: number
  y: number
}

export const pt = (x: number, y: number): Point => ({ x, y })
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Rotate around the origin. Positive angles turn clockwise on screen (SVG y points down). */
export function rotate(p: Point, angle: number): Point {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return tidy({ x: p.x * c - p.y * s, y: p.x * s + p.y * c })
}

/** Remove floating-point dust such as 6e-17 so equal points compare equal. */
export function tidy(p: Point): Point {
  const r = (v: number) => Math.round(v * 1e9) / 1e9
  return { x: r(p.x), y: r(p.y) }
}

export function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}
