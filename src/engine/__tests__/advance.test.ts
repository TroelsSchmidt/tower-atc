import { describe, expect, it } from "vitest";
import { advance, TAXI_EDGE_DURATION_MS } from "../advance";
import { generateSession } from "../session";
import { enbr } from "../../airports/enbr";
import type { Aircraft, EngineState, Flight, SessionConfig } from "../engine-state";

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

  describe("taxi Clearance movement", () => {
    function stateWithAircraft(aircraft: Aircraft): EngineState {
      const base = stateWithFlights([]);
      return { ...base, aircraft: [aircraft] };
    }

    it("moves an Aircraft one Path node per TAXI_EDGE_DURATION_MS and keeps it taxiing mid-Path", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        clearance: { path: ["STAND_1", "B1", "A2", "A1", "HP35"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      const updated = state.aircraft[0];
      expect(updated.nodeId).toBe("B1");
      expect(updated.phase).toBe("taxi_out");
      expect(updated.clearance).toBeDefined();
    });

    it("does not move before a full edge duration has accumulated", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        clearance: { path: ["STAND_1", "B1"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS - 1);

      expect(state.aircraft[0].nodeId).toBe("STAND_1");
    });

    it("stops the Aircraft at the Path's end, clearing its Clearance", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "A1",
        clearance: { path: ["STAND_1", "B1", "A2", "A1", "HP35"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      const updated = state.aircraft[0];
      expect(updated.nodeId).toBe("HP35");
      expect(updated.clearance).toBeUndefined();
      expect(updated.taxiProgressMs).toBeUndefined();
    });

    it("sets Aircraft Phase to holding_short on stopping at a holding point", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "A1",
        clearance: { path: ["A1", "HP35"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      expect(state.aircraft[0].phase).toBe("holding_short");
    });

    it("sets Aircraft Phase to at_stand on stopping at a stand", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_in",
        nodeId: "B1",
        clearance: { path: ["B1", "STAND_1"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      expect(state.aircraft[0].phase).toBe("at_stand");
    });

    it("traverses multiple Path edges within a single large advance call", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        clearance: { path: ["STAND_1", "B1", "A2", "A1", "HP35"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS * 4);

      const updated = state.aircraft[0];
      expect(updated.nodeId).toBe("HP35");
      expect(updated.clearance).toBeUndefined();
    });

    it("leaves an Aircraft without a Clearance untouched", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "at_stand",
        nodeId: "STAND_1",
      };
      const state = advance(stateWithAircraft(aircraft), 60_000);

      expect(state.aircraft[0]).toEqual(aircraft);
    });
  });
});
