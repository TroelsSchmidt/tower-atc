/**
 * Background map features (ADR-0004 "Source real-world Airport ground
 * layouts from OpenStreetMap, rendered as a separate background layer from
 * the routing graph"): purely-visual polygons the renderer composites
 * underneath the Movement Area Graph (ADR-0001). They carry no routing
 * meaning and `MovementAreaGraph` never references this module, so ground-
 * layout visuals stay independently swappable from pathfinding.
 *
 * This module is airport-agnostic; airport-specific feature lists (e.g.
 * ENBR's apron footprints) live under src/airports/.
 */

import type { Position } from "./movement-area-graph";

export type BackgroundMapFeatureKind = "apron";

export interface BackgroundMapFeature {
  id: string;
  kind: BackgroundMapFeatureKind;
  label?: string;
  /** Polygon vertices, in the same plan-view pixel coordinate space as `MovementAreaNode.position`. */
  points: readonly Position[];
}

/**
 * Builds a simple padded-convex-hull footprint around `points`: the
 * smallest convex polygon enclosing every point, then expanded outward
 * from its centroid by `paddingPx`.
 *
 * This is a deliberate approximation, not an import of ENBR's real OSM
 * apron polygon geometry: the real OSM apron/building coordinates don't
 * line up with this project's hand-placed Movement Area Graph node
 * positions closely enough to overlay directly (see
 * docs/airports/enbr-reference.md "Known gaps and modeling
 * simplifications"), so each apron's footprint is instead derived from
 * the (already-calibrated) real positions of the graph nodes it serves.
 */
export function convexHullWithPadding(
  points: readonly Position[],
  paddingPx: number,
): Position[] {
  const hull = convexHull(points);
  if (hull.length === 0) {
    return [];
  }
  const centroid = {
    x: hull.reduce((sum, p) => sum + p.x, 0) / hull.length,
    y: hull.reduce((sum, p) => sum + p.y, 0) / hull.length,
  };
  return hull.map((p) => {
    const dx = p.x - centroid.x;
    const dy = p.y - centroid.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) {
      return { ...p };
    }
    const scale = (length + paddingPx) / length;
    return { x: centroid.x + dx * scale, y: centroid.y + dy * scale };
  });
}

/** Andrew's monotone chain convex hull, deduplicated and sorted internally; returns vertices in counter-clockwise order. */
function convexHull(points: readonly Position[]): Position[] {
  const sorted = [...points]
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .filter(
      (p, i, arr) => i === 0 || p.x !== arr[i - 1].x || p.y !== arr[i - 1].y,
    );
  if (sorted.length < 3) {
    return sorted;
  }

  const cross = (o: Position, a: Position, b: Position): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Position[] = [];
  for (const p of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Position[] = [];
  for (const p of [...sorted].reverse()) {
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}
