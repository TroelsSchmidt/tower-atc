import { describe, expect, it } from "vitest";
import {
  renderAnticipatedTakeoffReadback,
  renderContinueReadback,
  renderHoldShortReadback,
  renderLandingReadback,
  renderLineUpReadback,
  renderTakeoffReadback,
  renderTaxiReadback,
} from "../phraseology";
import { testAirport as enbr } from "./test-airport";
import type { Clearance } from "../engine-state";

describe("renderTaxiReadback", () => {
  it("renders ICAO-style Readback Phraseology naming the destination and route via the taxiway labels", () => {
    const clearance: Clearance = { path: ["STAND_1", "B1", "A2", "A1", "HP35"] };

    const message = renderTaxiReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, taxi to holding point HP35 via Bravo, Alpha.");
  });

  it("renders a Partial Taxi Clearance's readback the same way, naming the intermediate node reached", () => {
    const clearance: Clearance = { path: ["STAND_1", "B1", "A2"] };

    const message = renderTaxiReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, taxi to A2 via Bravo.");
  });

  it("renders a stand destination by its label", () => {
    const clearance: Clearance = { path: ["A2", "B1", "STAND_1"] };

    const message = renderTaxiReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, taxi to stand Stand 1 via Bravo.");
  });

  it("renders a single-node Clearance (destination equals current position) without a route clause", () => {
    const clearance: Clearance = { path: ["STAND_1"] };

    const message = renderTaxiReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, taxi to stand Stand 1.");
  });
});

describe("renderHoldShortReadback / renderContinueReadback", () => {
  it("renders a HOLD SHORT readback", () => {
    expect(renderHoldShortReadback("SAS123")).toBe("SAS123, hold short.");
  });

  it("renders a CONTINUE readback", () => {
    expect(renderContinueReadback("SAS123")).toBe("SAS123, continue taxi.");
  });
});

describe("renderLineUpReadback", () => {
  it("renders a line-up readback naming the runway reached", () => {
    const clearance: Clearance = { kind: "line_up", path: ["HP35", "RWY35"] };

    const message = renderLineUpReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, line up runway 35.");
  });
});

describe("renderTakeoffReadback / renderAnticipatedTakeoffReadback", () => {
  it("renders an immediate takeoff readback naming the departure runway", () => {
    const clearance: Clearance = { kind: "takeoff", path: ["RWY35", "RWY17"] };

    const message = renderTakeoffReadback("SAS123", enbr.graph, clearance);

    expect(message).toBe("SAS123, cleared for takeoff runway 35.");
  });

  it("renders an Anticipatory takeoff readback without naming a runway yet", () => {
    expect(renderAnticipatedTakeoffReadback("SAS123")).toBe(
      "SAS123, after reaching the holding point, cleared for takeoff.",
    );
  });
});

describe("renderLandingReadback", () => {
  it("renders ICAO-style Readback Phraseology for a landing clearance", () => {
    const message = renderLandingReadback("NAX456");

    expect(message).toBe("NAX456, cleared to land.");
  });
});
