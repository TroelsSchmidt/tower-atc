import { describe, expect, it } from "vitest";
import { advance } from "../advance";
import { generateSession } from "../session";
import { enbr } from "../../airports/enbr";
import type { EngineState, Flight, SessionConfig } from "../engine-state";

function config(overrides: Partial<SessionConfig> = {}): SessionConfig {
  return {
    airport: enbr,
    durationMinutes: 60,
    trafficDensity: "normal",
    ...overrides,
  };
}

/** Builds a minimal, hand-crafted engine state for isolating `advance` behavior. */
function stateWithFlights(flights: Flight[]): EngineState {
  const base = generateSession(config(), 1);
  return { ...base, flights, aircraft: [] };
}

describe("advance", () => {
  it("activates a departure Flight exactly when its scheduled time arrives, not before", () => {
    const flight: Flight = {
      id: "FLT-001",
      callsign: "SAS123",
      airline: "Scandinavian Airlines",
      aircraftType: "A320",
      direction: "departure",
      scheduledAppearanceMs: 10_000,
      startingNodeId: "STAND_1",
    };
    let state = stateWithFlights([flight]);

    state = advance(state, 9_999);
    expect(state.aircraft).toEqual([]);

    state = advance(state, 1);
    expect(state.elapsedMs).toBe(10_000);
    expect(state.aircraft).toEqual([
      { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" },
    ]);
  });

  it("does not re-activate or duplicate an already-activated Flight", () => {
    const flight: Flight = {
      id: "FLT-001",
      callsign: "SAS123",
      airline: "Scandinavian Airlines",
      aircraftType: "A320",
      direction: "departure",
      scheduledAppearanceMs: 0,
      startingNodeId: "STAND_1",
    };
    let state = stateWithFlights([flight]);

    state = advance(state, 1_000);
    state = advance(state, 1_000);

    expect(state.aircraft).toHaveLength(1);
  });

  it("activates an arrival Flight on final at its runway-end starting node", () => {
    const flight: Flight = {
      id: "FLT-002",
      callsign: "NAX456",
      airline: "Norwegian Air Shuttle",
      aircraftType: "B738",
      direction: "arrival",
      scheduledAppearanceMs: 5_000,
      startingNodeId: "RWY17",
    };
    let state = stateWithFlights([flight]);

    state = advance(state, 5_000);

    expect(state.aircraft).toEqual([
      { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" },
    ]);
  });

  it("activates multiple due Flights within a single advance call, in scheduled order", () => {
    const flights: Flight[] = [
      {
        id: "FLT-A",
        callsign: "SAS1",
        airline: "Scandinavian Airlines",
        aircraftType: "A320",
        direction: "departure",
        scheduledAppearanceMs: 1_000,
        startingNodeId: "STAND_1",
      },
      {
        id: "FLT-B",
        callsign: "SAS2",
        airline: "Scandinavian Airlines",
        aircraftType: "A320",
        direction: "departure",
        scheduledAppearanceMs: 2_000,
        startingNodeId: "STAND_2",
      },
    ];
    const state = advance(stateWithFlights(flights), 5_000);

    expect(state.aircraft.map((aircraft) => aircraft.flightId)).toEqual([
      "FLT-A",
      "FLT-B",
    ]);
  });

  it("accumulates elapsed time across multiple calls and clamps to the Session duration", () => {
    const state = stateWithFlights([]);

    const afterFirst = advance(state, state.durationMs - 1);
    expect(afterFirst.elapsedMs).toBe(state.durationMs - 1);

    const afterSecond = advance(afterFirst, 10_000);
    expect(afterSecond.elapsedMs).toBe(state.durationMs);
  });

  it("rejects a negative deltaMs", () => {
    const state = stateWithFlights([]);
    expect(() => advance(state, -1)).toThrow();
  });
});
