import { describe, expect, it } from "vitest";
import { submitCommand } from "../submit-command";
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

describe("submitCommand", () => {
  it("accepts a legal full taxi Command: applies the Clearance, moves the Aircraft to taxi_out, and returns Readback Phraseology", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI HP35");

    expect(result.accepted).toBe(true);
    expect(result.message).toBe(
      "SAS123, taxi to holding point HP35 via Bravo, Alpha.",
    );
    const updated = engineState.aircraft[0];
    expect(updated.phase).toBe("taxi_out");
    expect(updated.clearance?.path).toEqual(["STAND_1", "B1", "A2", "A1", "HP35"]);
  });

  it("accepts a legal Partial Taxi Clearance Command using the same mechanism as a full one", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI A2");

    expect(result.accepted).toBe(true);
    expect(engineState.aircraft[0].clearance?.path).toEqual(["STAND_1", "B1", "A2"]);
    expect(engineState.aircraft[0].phase).toBe("taxi_out");
  });

  it("accepts the two-token 'TAXI GATE <label>' Command, resolving it to the Stand with that Gate attached", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI GATE B2");

    expect(result.accepted).toBe(true);
    expect(engineState.aircraft[0].clearance?.path.at(-1)).toBe("STAND_2");
  });

  it("rejects a 'TAXI GATE <label>' Command for a Gate label no Stand currently has", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI GATE Z99");

    expect(result.accepted).toBe(false);
    expect(result.message).toContain("Z99");
    expect(engineState).toEqual(state);
  });

  it("auto-detaches the jet bridge once a departure's Aircraft leaves at_stand via a new taxi Clearance", () => {
    const aircraft: Aircraft = {
      flightId: "FLT-001",
      phase: "at_stand",
      nodeId: "STAND_2",
      gateAttached: true,
    };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI HP35");

    expect(result.accepted).toBe(true);
    expect(engineState.aircraft[0].phase).toBe("taxi_out");
    expect(engineState.aircraft[0].gateAttached).toBeUndefined();
  });

  it("rejects a Command illegal for the Aircraft's current Phase, leaving engine state unchanged", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "airborne", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAXI HP35");

    expect(result.accepted).toBe(false);
    expect(result.message).toContain("airborne");
    expect(engineState).toEqual(state);
  });

  it("rejects an unparseable Command, leaving engine state unchanged", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "garbage input");

    expect(result.accepted).toBe(false);
    expect(engineState).toEqual(state);
  });

  it("accepts a HOLD SHORT Command, setting the Hold Short / Give Way sub-state", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 HOLD SHORT");

    expect(result.accepted).toBe(true);
    expect(result.message).toBe("SAS123, hold short.");
    expect(engineState.aircraft[0].holdShort).toBe(true);
    expect(engineState.aircraft[0].phase).toBe("taxi_out");
  });

  it("accepts a CONTINUE Command, releasing Hold Short / Give Way", () => {
    const aircraft: Aircraft = {
      flightId: "FLT-001",
      phase: "taxi_out",
      nodeId: "B1",
      holdShort: true,
    };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 CONTINUE");

    expect(result.accepted).toBe(true);
    expect(engineState.aircraft[0].holdShort).toBe(false);
  });

  it("accepts a LINEUP Command, moving the Aircraft onto the runway and setting phase lined_up", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 LINEUP");

    expect(result.accepted).toBe(true);
    expect(result.message).toBe("SAS123, line up runway 35.");
    expect(engineState.aircraft[0].phase).toBe("lined_up");
    expect(engineState.aircraft[0].nodeId).toBe("RWY35");
  });

  it("accepts a TAKEOFF Command when already lined up, applying the Clearance and entering takeoff_roll", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "lined_up", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAKEOFF");

    expect(result.accepted).toBe(true);
    expect(result.message).toBe("SAS123, cleared for takeoff runway 35.");
    expect(engineState.aircraft[0].phase).toBe("takeoff_roll");
    expect(engineState.aircraft[0].clearance?.path).toEqual(["RWY35", "RWY17"]);
  });

  it("accepts a TAKEOFF Command issued while still taxiing as an Anticipatory Clearance, without moving the Aircraft yet", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "A1" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAKEOFF");

    expect(result.accepted).toBe(true);
    expect(engineState.aircraft[0].phase).toBe("taxi_out");
    expect(engineState.aircraft[0].pendingClearance).toEqual({ kind: "takeoff" });
  });

  it("rejects a TAKEOFF Command for an Aircraft holding short that has not lined up", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    const { engineState, result } = submitCommand(state, "SAS123 TAKEOFF");

    expect(result.accepted).toBe(false);
    expect(result.message).toContain("line up");
    expect(engineState).toEqual(state);
  });

  it("accepts a landing clearance Command for an Aircraft on final, moving it to landing_roll", () => {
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
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" };
    const state = stateWith(arrivalFlight, aircraft);

    const { engineState, result } = submitCommand(state, "NAX456 LAND");

    expect(result.accepted).toBe(true);
    expect(result.message).toBe("NAX456, cleared to land.");
    expect(engineState.aircraft[0].phase).toBe("landing_roll");
  });

  it("rejects a landing clearance Command for an Aircraft not on final, leaving engine state unchanged", () => {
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
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "vacating", nodeId: "HP17" };
    const state = stateWith(arrivalFlight, aircraft);

    const { engineState, result } = submitCommand(state, "NAX456 LAND");

    expect(result.accepted).toBe(false);
    expect(result.message).toContain("final");
    expect(engineState).toEqual(state);
  });
});
