import { describe, expect, it } from "vitest";
import { submitCommand } from "../submit-command";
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
});
