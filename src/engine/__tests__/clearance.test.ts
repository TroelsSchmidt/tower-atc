import { describe, expect, it } from "vitest";
import { buildLandingClearance, buildTaxiClearance } from "../clearance";
import { generateSession } from "../session";
import { enbr } from "../../airports/enbr";
import type { Aircraft, EngineState, Flight, SessionConfig } from "../engine-state";

function config(): SessionConfig {
  return { airport: enbr, durationMinutes: 60, trafficDensity: "normal" };
}

function stateWith(flight: Flight, aircraft: Aircraft): EngineState {
  const base = generateSession(config(), 1);
  return { ...base, flights: [flight], aircraft: [aircraft] };
}

const departureFlight: Flight = {
  id: "FLT-001",
  callsign: "SAS123",
  airline: "Scandinavian Airlines",
  aircraftType: "A320",
  direction: "departure",
  scheduledAppearanceMs: 0,
  startingNodeId: "STAND_1",
};

describe("buildTaxiClearance", () => {
  it("builds a full taxi Clearance whose Path runs from the Aircraft's node to its requested destination", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "HP35",
    });

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.clearance.path[0]).toBe("STAND_1");
      expect(built.clearance.path.at(-1)).toBe("HP35");
      expect(built.clearance.path).toEqual([
        "STAND_1",
        "B1",
        "A2",
        "A1",
        "HP35",
      ]);
    }
  });

  it("builds a Partial Taxi Clearance ending short of the Aircraft's ultimate destination using the same mechanism", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "A2",
    });

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.clearance.path).toEqual(["STAND_1", "B1", "A2"]);
    }
  });

  it("rejects a Command for an unknown callsign with no state change", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "NAX999",
      destinationNodeId: "HP35",
    });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("NAX999");
    }
  });

  it("rejects a Command for an unknown destination node", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "NOPE",
    });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("NOPE");
    }
  });

  it("rejects a taxi Command illegal for the Aircraft's current Phase", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "airborne", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "HP35",
    });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("airborne");
    }
  });

  it("rejects a destination unreachable through the Movement Area Graph", () => {
    // One-way holding-point edges mean HP35 cannot be used to get back onto Alpha.
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_1",
    });

    expect(built.ok).toBe(false);
  });
});

const arrivalFlight: Flight = {
  id: "FLT-002",
  callsign: "NAX456",
  airline: "Norwegian Air Shuttle",
  aircraftType: "B738",
  direction: "arrival",
  scheduledAppearanceMs: 0,
  startingNodeId: "RWY17",
  destinationNodeId: "STAND_1",
};

describe("buildLandingClearance", () => {
  it("accepts a landing clearance Command for an Aircraft on final", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" };
    const state = stateWith(arrivalFlight, aircraft);

    const built = buildLandingClearance(state, { kind: "land", callsign: "NAX456" });

    expect(built.ok).toBe(true);
  });

  it("rejects a landing clearance Command for an Aircraft that is not on final", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "taxi_in", nodeId: "STAND_1" };
    const state = stateWith(arrivalFlight, aircraft);

    const built = buildLandingClearance(state, { kind: "land", callsign: "NAX456" });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("taxi in");
    }
  });

  it("rejects a landing clearance Command for an unknown callsign", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" };
    const state = stateWith(arrivalFlight, aircraft);

    const built = buildLandingClearance(state, { kind: "land", callsign: "NAX999" });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("NAX999");
    }
  });
});
