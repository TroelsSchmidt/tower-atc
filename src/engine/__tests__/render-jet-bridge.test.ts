import { describe, expect, it } from "vitest";
import { stepJetBridgeProgress } from "../render-jet-bridge";

describe("stepJetBridgeProgress", () => {
  it("advances toward an attached target over the swing duration", () => {
    // SWING_DURATION_MS is 500; half that time should reach half progress.
    expect(stepJetBridgeProgress(0, 1, 250)).toBeCloseTo(0.5);
  });

  it("clamps at the target instead of overshooting", () => {
    expect(stepJetBridgeProgress(0, 1, 5000)).toBe(1);
  });

  it("retracts toward a detached target", () => {
    expect(stepJetBridgeProgress(1, 0, 250)).toBeCloseTo(0.5);
  });

  it("clamps at zero instead of going negative", () => {
    expect(stepJetBridgeProgress(0.2, 0, 5000)).toBe(0);
  });

  it("is a no-op once already at the target", () => {
    expect(stepJetBridgeProgress(1, 1, 250)).toBe(1);
    expect(stepJetBridgeProgress(0, 0, 250)).toBe(0);
  });
});
