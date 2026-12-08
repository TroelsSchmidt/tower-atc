/**
 * `submitCommand`: the engine's single entry point for Command handling
 * (see issue #1, "Implementation Decisions"). Orchestrates, without
 * collapsing, the three steps ADR-0002 keeps distinct: parsing the
 * player's shorthand (`command-parser.ts`), validating it into a Clearance
 * against engine state (`clearance.ts`), and rendering Readback
 * Phraseology from that Clearance (`phraseology.ts`). A rejected Command
 * never mutates `state`.
 *
 * `withUpdatedAircraft` also bumps the accepted Aircraft's
 * `acceptedCommandCount` (ticket #8): every call site below only ever
 * applies an *accepted* Command's effect, so this stays consistent with
 * "a rejected Command never mutates `state`" while still feeding the Shift
 * Score's procedural-smoothness component (see `advance.ts`).
 */

import { parseCommand } from "./command-parser";
import {
  buildContinueCommand,
  buildHoldShortCommand,
  buildLandingClearance,
  buildLineUpClearance,
  buildTakeoffClearance,
  buildTaxiClearance,
} from "./clearance";
import {
  renderAnticipatedTakeoffReadback,
  renderContinueReadback,
  renderHoldShortReadback,
  renderLandingReadback,
  renderLineUpReadback,
  renderTakeoffReadback,
  renderTaxiReadback,
} from "./phraseology";
import type { Aircraft, CommandResult, EngineState } from "./engine-state";

export interface SubmitCommandOutcome {
  engineState: EngineState;
  result: CommandResult;
}

function rejected(state: EngineState, message: string): SubmitCommandOutcome {
  return { engineState: state, result: { accepted: false, message } };
}

function withUpdatedAircraft(
  state: EngineState,
  flightId: string,
  updatedAircraft: Aircraft,
): EngineState {
  return {
    ...state,
    aircraft: state.aircraft.map((candidate) =>
      candidate.flightId === flightId
        ? { ...updatedAircraft, acceptedCommandCount: (candidate.acceptedCommandCount ?? 0) + 1 }
        : candidate,
    ),
  };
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

  switch (parsed.kind) {
    case "land": {
      const built = buildLandingClearance(state, parsed);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft } = built;
      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        phase: "landing_roll",
        landingRollProgressMs: 0,
      });
      return {
        engineState,
        result: { accepted: true, message: renderLandingReadback(flight.callsign) },
      };
    }

    case "taxi": {
      const built = buildTaxiClearance(state, parsed);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft, clearance } = built;
      // A Path of length 1 means the destination equals the Aircraft's
      // current node (e.g. re-affirming a Clearance already held): no
      // movement Phase is needed, `advance` will resolve the (already-
      // reached) Path end.
      const movingPhase = flight.direction === "departure" ? "taxi_out" : "taxi_in";
      const nextPhase = clearance.path.length > 1 ? movingPhase : aircraft.phase;
      // Jet bridge auto-detach (ADR-0005): fires the moment the Aircraft's
      // Phase leaves `at_stand` (e.g. a push-back/start-up taxi Command).
      const leavingStand = aircraft.phase === "at_stand" && nextPhase !== "at_stand";

      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        phase: nextPhase,
        clearance,
        taxiProgressMs: 0,
        gateAttached: leavingStand ? undefined : aircraft.gateAttached,
      });
      const message = renderTaxiReadback(flight.callsign, state.config.airport.graph, clearance);
      return { engineState, result: { accepted: true, message } };
    }

    case "hold_short": {
      const built = buildHoldShortCommand(state, parsed);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft } = built;
      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        holdShort: true,
      });
      return {
        engineState,
        result: { accepted: true, message: renderHoldShortReadback(flight.callsign) },
      };
    }

    case "continue": {
      const built = buildContinueCommand(state, parsed.callsign);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft } = built;
      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        holdShort: false,
      });
      return {
        engineState,
        result: { accepted: true, message: renderContinueReadback(flight.callsign) },
      };
    }

    case "line_up": {
      const built = buildLineUpClearance(state, parsed);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft, clearance } = built;
      const runwayEndNodeId = clearance.path.at(-1) as string;
      // Lining up is a short, same-instant maneuver (unlike taxi/takeoff
      // movement): the Aircraft is placed at the runway end immediately
      // rather than gradually traversed by `advance`.
      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        phase: "lined_up",
        nodeId: runwayEndNodeId,
        clearance: undefined,
        taxiProgressMs: undefined,
      });
      const message = renderLineUpReadback(flight.callsign, state.config.airport.graph, clearance);
      return { engineState, result: { accepted: true, message } };
    }

    case "takeoff": {
      const built = buildTakeoffClearance(state, parsed.callsign);
      if (!built.ok) {
        return rejected(state, built.reason);
      }
      const { flight, aircraft, clearance, anticipatory } = built;
      if (anticipatory) {
        const engineState = withUpdatedAircraft(state, aircraft.flightId, {
          ...aircraft,
          pendingClearance: { kind: "takeoff" },
        });
        return {
          engineState,
          result: { accepted: true, message: renderAnticipatedTakeoffReadback(flight.callsign) },
        };
      }

      const engineState = withUpdatedAircraft(state, aircraft.flightId, {
        ...aircraft,
        phase: "takeoff_roll",
        clearance,
        taxiProgressMs: 0,
      });
      const message = renderTakeoffReadback(
        flight.callsign,
        state.config.airport.graph,
        clearance as NonNullable<typeof clearance>,
      );
      return { engineState, result: { accepted: true, message } };
    }
  }
}
