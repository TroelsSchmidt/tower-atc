import { describe, expect, it } from "vitest";
import {
  advance,
  DEPARTURE_TARGET_DURATION_MS,
  LANDING_ROLL_DURATION_MS,
  TAKEOFF_ROLL_EDGE_DURATION_MS,
  TAXI_EDGE_DURATION_MS,
} from "../advance";
import { generateSession } from "../session";
import { testAirport } from "./test-airport";
import type { Aircraft, EngineState, Flight, SessionConfig } from "../engine-state";

function config(overrides: Partial<SessionConfig> = {}): SessionConfig {
  return {
    airport: testAirport,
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
      { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1", activatedAtMs: 10_000 },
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
      { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17", activatedAtMs: 5_000 },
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

  it("auto-attaches the jet bridge for a departure that spawns already at a gate-bearing stand (ADR-0005)", () => {
    const flight: Flight = {
      id: "FLT-001",
      callsign: "SAS123",
      airline: "Scandinavian Airlines",
      aircraftType: "A320",
      direction: "departure",
      scheduledAppearanceMs: 0,
      startingNodeId: "STAND_2", // has gateLabel "B2" (see test-airport.ts)
    };
    const state = advance(stateWithFlights([flight]), 0);

    expect(state.aircraft[0].gateAttached).toBe(true);
  });

  it("does not attach a jet bridge for a departure that spawns at a stand with no real Gate", () => {
    const flight: Flight = {
      id: "FLT-001",
      callsign: "SAS123",
      airline: "Scandinavian Airlines",
      aircraftType: "A320",
      direction: "departure",
      scheduledAppearanceMs: 0,
      startingNodeId: "STAND_1", // no gateLabel (see test-airport.ts)
    };
    const state = advance(stateWithFlights([flight]), 0);

    expect(state.aircraft[0].gateAttached).toBeUndefined();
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

    it("auto-attaches the jet bridge on stopping at a Stand that has a Gate attached", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_in",
        nodeId: "B1",
        clearance: { path: ["B1", "STAND_2"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      expect(state.aircraft[0].phase).toBe("at_stand");
      expect(state.aircraft[0].gateAttached).toBe(true);
    });

    it("does not auto-attach a jet bridge at a Stand with no Gate attached", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_in",
        nodeId: "B1",
        clearance: { path: ["B1", "STAND_1"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      expect(state.aircraft[0].gateAttached).toBeUndefined();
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

  const departureFlight: Flight = {
    id: "FLT-001",
    callsign: "SAS123",
    airline: "Scandinavian Airlines",
    aircraftType: "A320",
    direction: "departure",
    scheduledAppearanceMs: 0,
    startingNodeId: "STAND_1",
  };

  function stateWithFlightAndAircraft(aircraft: Aircraft): EngineState {
    const base = stateWithFlights([departureFlight]);
    return { ...base, aircraft: [aircraft] };
  }

  describe("Hold Short / Give Way", () => {
    it("does not move a held-short Aircraft along its taxi Clearance", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        clearance: { path: ["STAND_1", "B1", "A2", "A1", "HP35"] },
        taxiProgressMs: 0,
        holdShort: true,
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), TAXI_EDGE_DURATION_MS * 4);

      expect(state.aircraft[0]).toEqual(aircraft);
    });

    it("resumes movement once Hold Short / Give Way is released", () => {
      const held: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        clearance: { path: ["STAND_1", "B1", "A2", "A1", "HP35"] },
        taxiProgressMs: 0,
        holdShort: true,
      };
      const afterHeld = advance(stateWithFlightAndAircraft(held), TAXI_EDGE_DURATION_MS);
      expect(afterHeld.aircraft[0].nodeId).toBe("STAND_1");

      const released: Aircraft = { ...afterHeld.aircraft[0], holdShort: false };
      const afterReleased = advance({ ...afterHeld, aircraft: [released] }, TAXI_EDGE_DURATION_MS);

      expect(afterReleased.aircraft[0].nodeId).toBe("B1");
    });

    it("does not fire a pending Anticipatory Clearance while held short at the holding point", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "holding_short",
        nodeId: "HP35",
        pendingClearance: { kind: "takeoff" },
        holdShort: true,
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), TAKEOFF_ROLL_EDGE_DURATION_MS);

      expect(state.aircraft[0].phase).toBe("holding_short");
      expect(state.aircraft[0].pendingClearance).toEqual({ kind: "takeoff" });
    });
  });

  describe("Anticipatory takeoff Clearance (ADR-0003)", () => {
    it("does not fire a pending takeoff Clearance before the Aircraft reaches the runway holding point", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "A1",
        clearance: { path: ["A1", "HP35"] },
        taxiProgressMs: 0,
        pendingClearance: { kind: "takeoff" },
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), TAXI_EDGE_DURATION_MS - 1);

      expect(state.aircraft[0].phase).toBe("taxi_out");
      expect(state.aircraft[0].pendingClearance).toEqual({ kind: "takeoff" });
      expect(state.aircraft[0].clearance).toBeDefined();
    });

    it("fires the pending takeoff Clearance exactly when the Aircraft reaches the runway holding point, skipping straight to takeoff_roll", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "A1",
        clearance: { path: ["A1", "HP35"] },
        taxiProgressMs: 0,
        pendingClearance: { kind: "takeoff" },
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), TAXI_EDGE_DURATION_MS);

      const updated = state.aircraft[0];
      expect(updated.nodeId).toBe("HP35");
      expect(updated.phase).toBe("takeoff_roll");
      expect(updated.pendingClearance).toBeUndefined();
      expect(updated.clearance?.path).toEqual(["HP35", "RWY35", "RWY17"]);
    });

    it("leaves a pending takeoff Clearance untouched for an Aircraft not yet at a holding point", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "at_stand",
        nodeId: "STAND_1",
        pendingClearance: { kind: "takeoff" },
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), 60_000);

      expect(state.aircraft[0].pendingClearance).toEqual({ kind: "takeoff" });
    });
  });

  describe("takeoff roll and Flight completion", () => {
    it("transitions a cleared Aircraft from takeoff_roll to airborne on reaching the far runway end", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
      };
      const state = advance(stateWithFlightAndAircraft(aircraft), TAKEOFF_ROLL_EDGE_DURATION_MS);

      const updated = state.aircraft[0];
      expect(updated.phase).toBe("airborne");
      expect(updated.nodeId).toBe("RWY17");
      expect(updated.clearance).toBeUndefined();
    });

    it("does not transition to airborne before the takeoff roll completes", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
      };
      const state = advance(
        stateWithFlightAndAircraft(aircraft),
        TAKEOFF_ROLL_EDGE_DURATION_MS - 1,
      );

      expect(state.aircraft[0].phase).toBe("takeoff_roll");
    });

    it("marks the Flight completed and scores the Shift Score exactly once when it reaches airborne", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
      };
      const base = stateWithFlightAndAircraft(aircraft);

      // Completes in TAKEOFF_ROLL_EDGE_DURATION_MS (well under the
      // DEPARTURE_TARGET_DURATION_MS baseline) with no accepted Commands
      // recorded (hand-crafted Aircraft): full efficiency (100) and full
      // procedural-smoothness (100) scores, averaging to 100 — folded as
      // the first completed Flight's score directly into the Shift Score.
      const afterAirborne = advance(base, TAKEOFF_ROLL_EDGE_DURATION_MS);
      expect(afterAirborne.completedFlightIds).toEqual(["FLT-001"]);
      expect(afterAirborne.shiftScore).toBe(100);

      // Further advances must not re-score the already-completed Flight.
      const afterMore = advance(afterAirborne, TAKEOFF_ROLL_EDGE_DURATION_MS * 3);
      expect(afterMore.shiftScore).toBe(afterAirborne.shiftScore);
      expect(afterMore.completedFlightIds).toEqual(["FLT-001"]);
    });

    it("scores a departure's efficiency component below 100 when it takes longer than the target duration", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "taxi_out",
        nodeId: "STAND_1",
        activatedAtMs: 0,
      };
      let state = stateWithFlightAndAircraft(aircraft);

      // Takes exactly twice the DEPARTURE_TARGET_DURATION_MS baseline to
      // complete: efficiency = 100 * target / actual = 50. No accepted
      // Commands recorded: full smoothness (100). Per-Flight score =
      // (50 + 100) / 2 = 75.
      state = advance(state, DEPARTURE_TARGET_DURATION_MS * 2 - TAKEOFF_ROLL_EDGE_DURATION_MS);
      state = {
        ...state,
        aircraft: [
          {
            flightId: "FLT-001",
            phase: "takeoff_roll",
            nodeId: "RWY35",
            clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
            taxiProgressMs: 0,
            activatedAtMs: 0,
          },
        ],
      };
      state = advance(state, TAKEOFF_ROLL_EDGE_DURATION_MS);

      expect(state.completedFlightIds).toEqual(["FLT-001"]);
      expect(state.shiftScore).toBe(75);
    });

    it("scores a departure's procedural-smoothness component below 100 when it needed extra accepted Commands", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-001",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
        activatedAtMs: 0,
        // Four accepted Commands against a baseline of two: two extra, at
        // 10 points each, so smoothness = 100 - 20 = 80.
        acceptedCommandCount: 4,
      };
      const base = stateWithFlightAndAircraft(aircraft);

      // Fast completion: efficiency = 100. Per-Flight score = (100 + 80) / 2 = 90.
      const state = advance(base, TAKEOFF_ROLL_EDGE_DURATION_MS);

      expect(state.completedFlightIds).toEqual(["FLT-001"]);
      expect(state.shiftScore).toBe(90);
    });

    it("folds each newly completed Flight's score into a running mean Shift Score across multiple departures", () => {
      const first: Aircraft = {
        flightId: "FLT-001",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
        activatedAtMs: 0,
      };
      const base = stateWithFlightAndAircraft(first);
      const afterFirst = advance(base, TAKEOFF_ROLL_EDGE_DURATION_MS);
      expect(afterFirst.shiftScore).toBe(100);

      const secondFlight: Flight = { ...departureFlight, id: "FLT-002", callsign: "SAS456" };
      const completionElapsedMs = afterFirst.elapsedMs + TAKEOFF_ROLL_EDGE_DURATION_MS;
      const second: Aircraft = {
        flightId: "FLT-002",
        phase: "takeoff_roll",
        nodeId: "RWY35",
        clearance: { kind: "takeoff", path: ["RWY35", "RWY17"] },
        taxiProgressMs: 0,
        // Twice the target duration: efficiency 50, full smoothness 100 ->
        // per-Flight score 75.
        activatedAtMs: completionElapsedMs - DEPARTURE_TARGET_DURATION_MS * 2,
      };
      const stateWithSecond = {
        ...afterFirst,
        flights: [...afterFirst.flights, secondFlight],
        aircraft: [...afterFirst.aircraft, second],
      };

      const afterSecond = advance(stateWithSecond, TAKEOFF_ROLL_EDGE_DURATION_MS);

      expect(afterSecond.completedFlightIds).toEqual(["FLT-001", "FLT-002"]);
      // Running mean of [100, 75] = 87.5.
      expect(afterSecond.shiftScore).toBe(87.5);
    });
  });

  describe("landing roll and arrival completion", () => {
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

    function stateWithArrival(aircraft: Aircraft): EngineState {
      const base = stateWithFlights([arrivalFlight]);
      return { ...base, aircraft: [aircraft] };
    }

    it("keeps an Aircraft in landing_roll before the rollout duration elapses", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-002",
        phase: "landing_roll",
        nodeId: "RWY17",
        landingRollProgressMs: 0,
      };
      const state = advance(stateWithArrival(aircraft), LANDING_ROLL_DURATION_MS - 1);

      expect(state.aircraft[0].phase).toBe("landing_roll");
    });

    it("transitions landing_roll to vacating once the rollout duration elapses, moving off the runway", () => {
      const aircraft: Aircraft = {
        flightId: "FLT-002",
        phase: "landing_roll",
        nodeId: "RWY17",
        landingRollProgressMs: 0,
      };
      const state = advance(stateWithArrival(aircraft), LANDING_ROLL_DURATION_MS);

      const updated = state.aircraft[0];
      expect(updated.phase).toBe("vacating");
      expect(updated.nodeId).not.toBe("RWY17");
      expect(updated.landingRollProgressMs).toBeUndefined();
    });

    it("completes the arrival Flight exactly once, scoring the Shift Score, once it parks at its destination stand", () => {
      let aircraft: Aircraft = {
        flightId: "FLT-002",
        phase: "landing_roll",
        nodeId: "RWY17",
        landingRollProgressMs: 0,
        activatedAtMs: 0,
      };
      let state = stateWithArrival(aircraft);

      // Land, vacate.
      state = advance(state, LANDING_ROLL_DURATION_MS);
      expect(state.completedFlightIds).toEqual([]);

      // Taxi in to the destination stand via the Movement Area Graph.
      aircraft = state.aircraft[0];
      const graph = testAirport.graph;
      const path = graph.findPath(aircraft.nodeId, "STAND_1") as string[];
      aircraft = { ...aircraft, phase: "taxi_in", clearance: { path }, taxiProgressMs: 0 };
      state = { ...state, aircraft: [aircraft] };

      state = advance(state, TAXI_EDGE_DURATION_MS * path.length);

      const parked = state.aircraft[0];
      expect(parked.phase).toBe("at_stand");
      expect(parked.nodeId).toBe("STAND_1");
      expect(state.completedFlightIds).toEqual(["FLT-002"]);
      expect(state.shiftScore).toBeGreaterThan(0);
      expect(state.shiftScore).toBeLessThanOrEqual(100);

      const scoreAfterParking = state.shiftScore;

      // Further advancing (e.g. an idle Aircraft sitting at the stand) must
      // not complete the same Flight again.
      state = advance(state, 60_000);
      expect(state.completedFlightIds).toEqual(["FLT-002"]);
      expect(state.shiftScore).toBe(scoreAfterParking);
    });
  });

  describe("Session end (ticket #8)", () => {
    it("has not ended before the configured shift duration elapses", () => {
      const state = advance(stateWithFlights([]), 1);

      expect(state.sessionEnded).toBe(false);
    });

    it("ends the Session automatically exactly when elapsed simulated time reaches the configured duration", () => {
      const initial = stateWithFlights([]);

      const beforeEnd = advance(initial, initial.durationMs - 1);
      expect(beforeEnd.sessionEnded).toBe(false);

      const atEnd = advance(beforeEnd, 1);
      expect(atEnd.elapsedMs).toBe(initial.durationMs);
      expect(atEnd.sessionEnded).toBe(true);
    });

    it("ends the Session regardless of any still in-progress Flights", () => {
      const inProgressFlight: Flight = {
        id: "FLT-001",
        callsign: "SAS123",
        airline: "Scandinavian Airlines",
        aircraftType: "A320",
        direction: "departure",
        scheduledAppearanceMs: 0,
        startingNodeId: "STAND_1",
      };
      const initial = stateWithFlights([inProgressFlight]);

      const state = advance(initial, initial.durationMs);

      expect(state.sessionEnded).toBe(true);
      expect(state.completedFlightIds).toEqual([]);
      expect(state.aircraft[0].phase).toBe("at_stand");
    });

    it("stays ended, and keeps elapsedMs clamped, across further advance calls", () => {
      const initial = stateWithFlights([]);
      const atEnd = advance(initial, initial.durationMs);

      const afterMore = advance(atEnd, 60_000);

      expect(afterMore.sessionEnded).toBe(true);
      expect(afterMore.elapsedMs).toBe(initial.durationMs);
    });
  });
});
