import { describe, expect, it } from "vitest";
import { advance, ARRIVAL_TARGET_DURATION_MS, LANDING_ROLL_DURATION_MS, TAXI_EDGE_DURATION_MS } from "../advance";
import { submitCommand } from "../submit-command";
import { generateSession } from "../session";
import { testAirport } from "./test-airport";
import type { EngineState, Flight, SessionConfig } from "../engine-state";

/**
 * Integration test for ticket #6's full arrival Flight lifecycle: on final
 * -> landing clearance -> landing roll -> vacating -> taxi in (reusing the
 * ground-taxi Clearance mechanism from ticket #4) -> parked. Exercises the
 * real public seams together (`submitCommand`/`advance`), rather than
 * poking engine state directly, and asserts the Flight completes exactly
 * once (GLOSSARY.md "Flight").
 */

function config(): SessionConfig {
  return { airport: testAirport, durationMinutes: 60, trafficDensity: "normal" };
}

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

function initialState(): EngineState {
  const base = generateSession(config(), 1);
  return {
    ...base,
    flights: [arrivalFlight],
    aircraft: [{ flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" }],
  };
}

describe("arrival Flight lifecycle", () => {
  it("goes on final -> landing clearance -> landing roll -> vacating -> taxi in -> parked, completing exactly once", () => {
    let state = initialState();
    expect(state.aircraft[0].phase).toBe("on_final");

    // Landing clearance.
    const landResult = submitCommand(state, "NAX456 LAND");
    expect(landResult.result.accepted).toBe(true);
    state = landResult.engineState;
    expect(state.aircraft[0].phase).toBe("landing_roll");

    // Landing roll -> vacating.
    state = advance(state, LANDING_ROLL_DURATION_MS);
    expect(state.aircraft[0].phase).toBe("vacating");
    expect(state.completedFlightIds).toEqual([]);

    // Taxi in to the destination stand (same TAXI Command as ground taxi).
    const taxiResult = submitCommand(state, "NAX456 TAXI STAND_1");
    expect(taxiResult.result.accepted).toBe(true);
    state = taxiResult.engineState;
    expect(state.aircraft[0].phase).toBe("taxi_in");

    // Drive the taxi all the way in.
    state = advance(state, TAXI_EDGE_DURATION_MS * 10);

    const parked = state.aircraft[0];
    expect(parked.phase).toBe("at_stand");
    expect(parked.nodeId).toBe("STAND_1");
    expect(state.completedFlightIds).toEqual(["FLT-002"]);
    // Two accepted Commands (LAND + TAXI) match the baseline, so full
    // procedural-smoothness (100); the full 70s round trip exceeds
    // ARRIVAL_TARGET_DURATION_MS (45s), so efficiency =
    // 100 * 45_000 / 70_000 = 64.28...; per-Flight score = (100 + that) / 2.
    const expectedScore = (100 + (100 * ARRIVAL_TARGET_DURATION_MS) / 70_000) / 2;
    expect(state.shiftScore).toBeCloseTo(expectedScore, 10);

    // Further ticks (and a redundant re-issued taxi Command) must not
    // complete the Flight a second time.
    submitCommand(state, "NAX456 TAXI STAND_1");
    state = advance(state, 60_000);
    expect(state.completedFlightIds).toEqual(["FLT-002"]);
    expect(state.shiftScore).toBeCloseTo(expectedScore, 10);
  });
});
