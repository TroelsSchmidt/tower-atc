import { describe, expect, it } from "vitest";
import { convexHullWithPadding } from "../background-map-features";

describe("convexHullWithPadding", () => {
  it("returns the hull of a simple square, expanded outward by the padding", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];

    const hull = convexHullWithPadding(square, 2);

    // A square centered on (5,5): padding expands each corner's distance
    // from the centroid, so every vertex ends up further from the center.
    for (const point of hull) {
      const distanceBefore = Math.hypot(point.x - 5, point.y - 5);
      expect(distanceBefore).toBeGreaterThan(Math.hypot(5, 5));
    }
  });

  it("drops interior points: the hull of a square plus its own center is still 4 vertices", () => {
    const squarePlusCenter = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
    ];

    const hull = convexHullWithPadding(squarePlusCenter, 0);

    expect(hull).toHaveLength(4);
  });

  it("applies zero padding as a no-op on each hull vertex's position", () => {
    const triangle = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 5, y: 10 },
    ];

    const hull = convexHullWithPadding(triangle, 0);

    expect(hull).toEqual(expect.arrayContaining(triangle));
  });

  it("returns an empty array for fewer than 1 point", () => {
    expect(convexHullWithPadding([], 5)).toEqual([]);
  });
});
