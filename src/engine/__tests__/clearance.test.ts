import { describe, expect, it } from "vitest";
import {
  buildContinueCommand,
  buildHoldShortCommand,
  buildLandingClearance,
  buildLineUpClearance,
  buildTakeoffClearance,
  buildTaxiClearance,
} from "../clearance";
import { generateSession } from "../session";
import { testAirport } from "./test-airport";
import type { Aircraft, EngineState, Flight, SessionConfig } from "../engine-state";

function config(): SessionConfig {
  return { airport: testAirport, durationMinutes: 60, trafficDensity: "normal" };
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

  it("resolves a two-token 'STAND <n>' Command to the same destination as the legacy single-token node id form", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationNodeId: "STAND_2",
    });

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.clearance.path.at(-1)).toBe("STAND_2");
    }
  });

  it("resolves a 'TAXI GATE <label>' Command to the Stand that has that Gate attached", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationGateLabel: "B2",
    });

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.clearance.path.at(-1)).toBe("STAND_2");
    }
  });

  it("rejects 'TAXI GATE <label>' when no Stand currently has that Gate label attached", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTaxiClearance(state, {
      kind: "taxi",
      callsign: "SAS123",
      destinationGateLabel: "Z99",
    });

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("Z99");
    }
  });
});

describe("buildHoldShortCommand / buildContinueCommand", () => {
  it("accepts HOLD SHORT for an Aircraft mid-taxi", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildHoldShortCommand(state, { kind: "hold_short", callsign: "SAS123" });

    expect(built.ok).toBe(true);
  });

  it("rejects HOLD SHORT for an unknown callsign", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildHoldShortCommand(state, { kind: "hold_short", callsign: "NAX999" });

    expect(built.ok).toBe(false);
  });

  it("rejects CONTINUE when the Aircraft is not currently held short", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildContinueCommand(state, "SAS123");

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("not currently held short");
    }
  });

  it("accepts CONTINUE when the Aircraft is currently held short", () => {
    const aircraft: Aircraft = {
      flightId: "FLT-001",
      phase: "taxi_out",
      nodeId: "B1",
      holdShort: true,
    };
    const state = stateWith(departureFlight, aircraft);

    const built = buildContinueCommand(state, "SAS123");

    expect(built.ok).toBe(true);
  });
});

describe("buildLineUpClearance", () => {
  it("builds a line-up Clearance from the holding point to its connected runway end", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildLineUpClearance(state, { kind: "line_up", callsign: "SAS123" });

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.clearance.path).toEqual(["HP35", "RWY35"]);
    }
  });

  it("rejects line-up for an Aircraft that has not yet reached a holding point", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "A1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildLineUpClearance(state, { kind: "line_up", callsign: "SAS123" });

    expect(built.ok).toBe(false);
  });
});

describe("buildTakeoffClearance", () => {
  it("builds an immediate takeoff Clearance for an Aircraft already lined up", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "lined_up", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTakeoffClearance(state, "SAS123");

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.anticipatory).toBe(false);
      expect(built.clearance?.path).toEqual(["RWY35", "RWY17"]);
    }
  });

  it("accepts a takeoff clearance issued while still taxiing as Anticipatory (ADR-0003), without a Clearance to apply now", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "A1" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTakeoffClearance(state, "SAS123");

    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.anticipatory).toBe(true);
      expect(built.clearance).toBeUndefined();
    }
  });

  it("rejects a takeoff clearance for an Aircraft holding short that has not lined up (EU/ICAO Procedure Ruleset)", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const built = buildTakeoffClearance(state, "SAS123");

    expect(built.ok).toBe(false);
    if (!built.ok) {
      expect(built.reason).toContain("line up");
    }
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
