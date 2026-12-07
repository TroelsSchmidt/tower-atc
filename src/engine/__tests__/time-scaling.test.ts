import { describe, expect, it } from "vitest";
import { SPEED_MULTIPLIERS, scaleDelta } from "../time-scaling";

describe("scaleDelta", () => {
  it("passes real elapsed time through unchanged at 1x", () => {
    expect(scaleDelta(16, 1)).toBe(16);
  });

  it("scales real elapsed time by 4x", () => {
    expect(scaleDelta(16, 4)).toBe(64);
  });

  it("scales real elapsed time by 10x", () => {
    expect(scaleDelta(16, 10)).toBe(160);
  });

  it("never produces a negative simulated delta for a negative real delta", () => {
    expect(scaleDelta(-5, 4)).toBe(0);
  });

  it("exposes the supported speed multipliers for the UI", () => {
    expect(SPEED_MULTIPLIERS).toEqual([1, 4, 10]);
  });
});
