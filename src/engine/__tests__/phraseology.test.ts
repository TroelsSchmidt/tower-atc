import { describe, expect, it } from "vitest";
import { renderLandingReadback, renderTaxiReadback } from "../phraseology";
import { enbr } from "../../airports/enbr";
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

describe("renderLandingReadback", () => {
  it("renders ICAO-style Readback Phraseology for a landing clearance", () => {
    const message = renderLandingReadback("NAX456");

    expect(message).toBe("NAX456, cleared to land.");
  });
});
