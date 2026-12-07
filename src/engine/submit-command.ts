/**
 * `submitCommand`: the engine's single entry point for Command handling
 * (see issue #1, "Implementation Decisions"). Orchestrates, without
 * collapsing, the three steps ADR-0002 keeps distinct: parsing the
 * player's shorthand (`command-parser.ts`), validating it into a Clearance
 * against engine state (`clearance.ts`), and rendering Readback
 * Phraseology from that Clearance (`phraseology.ts`). A rejected Command
 * never mutates `state`.
 */

import { parseCommand } from "./command-parser";
import { buildLandingClearance, buildTaxiClearance } from "./clearance";
import { renderLandingReadback, renderTaxiReadback } from "./phraseology";
import type { Aircraft, CommandResult, EngineState } from "./engine-state";

export interface SubmitCommandOutcome {
  engineState: EngineState;
  result: CommandResult;
}

function rejected(state: EngineState, message: string): SubmitCommandOutcome {
  return { engineState: state, result: { accepted: false, message } };
}

/** Submits a raw shorthand Command for validation against `state`, applying its Clearance if legal. */
export function submitCommand(
  state: EngineState,
  rawInput: string,
): SubmitCommandOutcome {
  const parsed = parseCommand(rawInput);
  if (parsed.kind === "parse_error") {
    return rejected(state, parsed.reason);
  }

  if (parsed.kind === "land") {
    const built = buildLandingClearance(state, parsed);
    if (!built.ok) {
      return rejected(state, built.reason);
    }

    const { flight, aircraft } = built;
    const updatedAircraft: Aircraft = {
      ...aircraft,
      phase: "landing_roll",
      landingRollProgressMs: 0,
    };

    const engineState: EngineState = {
      ...state,
      aircraft: state.aircraft.map((candidate) =>
        candidate.flightId === aircraft.flightId ? updatedAircraft : candidate,
      ),
    };

    return {
      engineState,
      result: { accepted: true, message: renderLandingReadback(flight.callsign) },
    };
  }

  const built = buildTaxiClearance(state, parsed);
  if (!built.ok) {
    return rejected(state, built.reason);
  }

  const { flight, aircraft, clearance } = built;
  // A Path of length 1 means the destination equals the Aircraft's current
  // node (e.g. re-affirming a Clearance already held): no movement Phase
  // is needed, `advance` will resolve the (already-reached) Path end.
  const movingPhase = flight.direction === "departure" ? "taxi_out" : "taxi_in";
  const nextPhase = clearance.path.length > 1 ? movingPhase : aircraft.phase;

  const updatedAircraft: Aircraft = {
    ...aircraft,
    phase: nextPhase,
    clearance,
    taxiProgressMs: 0,
  };

  const engineState: EngineState = {
    ...state,
    aircraft: state.aircraft.map((candidate) =>
      candidate.flightId === aircraft.flightId ? updatedAircraft : candidate,
    ),
  };

  const message = renderTaxiReadback(
    flight.callsign,
    state.config.airport.graph,
    clearance,
  );

  return { engineState, result: { accepted: true, message } };
}
