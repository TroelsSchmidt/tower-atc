import { describe, expect, it } from "vitest";
import { suggestCommands } from "../command-suggestions";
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

const arrivalFlight: Flight = {
  id: "FLT-002",
  callsign: "NAX456",
  airline: "Norwegian",
  aircraftType: "B738",
  direction: "arrival",
  scheduledAppearanceMs: 0,
  startingNodeId: "RWY17",
  destinationNodeId: "STAND_1",
};

function kinds(state: EngineState, flightId: string): string[] {
  return suggestCommands(state, flightId).map((s) => s.kind).sort();
}

describe("suggestCommands", () => {
  it("suggests TAXI and HOLD SHORT for an Aircraft at stand, not yet held short", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["hold_short", "taxi"]);
  });

  it("suggests CONTINUE instead of HOLD SHORT once held short, and still suggests TAXI", () => {
    const aircraft: Aircraft = {
      flightId: "FLT-001",
      phase: "at_stand",
      nodeId: "STAND_1",
      holdShort: true,
    };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["continue", "taxi"]);
  });

  it("suggests only HOLD SHORT during pushback (not eligible for TAXI)", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "pushback", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["hold_short"]);
  });

  it("suggests TAXI, HOLD SHORT and an Anticipatory TAKEOFF while taxiing out", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["hold_short", "takeoff", "taxi"]);
  });

  it("suggests TAXI, HOLD SHORT and LINEUP once holding short of the runway", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["hold_short", "line_up", "taxi"]);
  });

  it("does not suggest TAKEOFF while only holding short (must line up first)", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "holding_short", nodeId: "HP35" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).not.toContain("takeoff");
  });

  it("suggests HOLD SHORT and TAKEOFF once lined up on the runway", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "lined_up", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual(["hold_short", "takeoff"]);
  });

  it("suggests nothing during the takeoff roll", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "takeoff_roll", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual([]);
  });

  it("suggests nothing while airborne", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "airborne", nodeId: "RWY17" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).toEqual([]);
  });

  it("suggests only LAND for an Aircraft on final", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "on_final", nodeId: "RWY17" };
    const state = stateWith(arrivalFlight, aircraft);

    expect(kinds(state, "FLT-002")).toEqual(["land"]);
  });

  it("suggests nothing during the landing roll", () => {
    const aircraft: Aircraft = {
      flightId: "FLT-002",
      phase: "landing_roll",
      nodeId: "RWY17",
      landingRollProgressMs: 0,
    };
    const state = stateWith(arrivalFlight, aircraft);

    expect(kinds(state, "FLT-002")).toEqual([]);
  });

  it("suggests only TAXI while vacating the runway", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "vacating", nodeId: "RWY17" };
    const state = stateWith(arrivalFlight, aircraft);

    expect(kinds(state, "FLT-002")).toEqual(["taxi"]);
  });

  it("suggests only TAXI while taxiing in", () => {
    const aircraft: Aircraft = { flightId: "FLT-002", phase: "taxi_in", nodeId: "A1" };
    const state = stateWith(arrivalFlight, aircraft);

    expect(kinds(state, "FLT-002")).toEqual(["taxi"]);
  });

  it("returns no suggestions for an unknown Aircraft id", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "at_stand", nodeId: "STAND_1" };
    const state = stateWith(departureFlight, aircraft);

    expect(suggestCommands(state, "FLT-999")).toEqual([]);
  });

  it("every suggested no-argument Command is actually accepted by submitCommand (no drift)", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "lined_up", nodeId: "RWY35" };
    const state = stateWith(departureFlight, aircraft);

    const suggestions = suggestCommands(state, "FLT-001");
    for (const suggestion of suggestions) {
      if (!suggestion.commandText) continue;
      const { result } = submitCommand(state, suggestion.commandText);
      expect(result.accepted).toBe(true);
    }
  });

  it("cross-checks a rejected Command (LAND while not on final) against a phase with no LAND suggestion", () => {
    const aircraft: Aircraft = { flightId: "FLT-001", phase: "taxi_out", nodeId: "B1" };
    const state = stateWith(departureFlight, aircraft);

    expect(kinds(state, "FLT-001")).not.toContain("land");
    const { result } = submitCommand(state, "SAS123 LAND");
    expect(result.accepted).toBe(false);
  });
});
