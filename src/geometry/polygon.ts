import { cross, type Point } from './vec'

export type Polygon = Point[]

/** Point-in-convex-polygon test. Points on an edge count as inside. */
export function containsPoint(poly: Polygon, p: Point, eps = 1e-9): boolean {
  let sign = 0
  for (let i = 0; i < poly.length; i++) {
    const c = cross(poly[i], poly[(i + 1) % poly.length], p)
    if (Math.abs(c) <= eps) continue
    const s = c > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}

export function area(poly: Polygon): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

/** Vertex average. For triangles, squares and parallelograms this equals the area centroid. */
export function vertexCentroid(poly: Polygon): Point {
  const n = poly.length
  return {
    x: poly.reduce((s, p) => s + p.x, 0) / n,
    y: poly.reduce((s, p) => s + p.y, 0) / n,
  }
}

export interface BBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function bbox(polys: Polygon[]): BBox {
  const pts = polys.flat()
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  }
}
