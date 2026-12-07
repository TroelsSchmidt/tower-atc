/**
 * `advance`: the only way simulated time moves forward in the engine (see
 * issue #1, "Implementation Decisions"). For this ticket's scope, it only
 * activates Flights whose scheduled time has arrived — Aircraft now
 * "exist" in the engine state, at their stand (departures) or on final
 * (arrivals). Movement along Clearance Paths, Anticipatory Clearances,
 * Hold Short, Flight completion, and Shift Score are added by later
 * tickets without needing to change this function's shape.
 */

import type { Aircraft, EngineState } from "./engine-state";

/** Activates Flights whose scheduled time has arrived, in scheduled order. */
function activateDueFlights(state: EngineState, elapsedMs: number): Aircraft[] {
  const activatedFlightIds = new Set(state.aircraft.map((a) => a.flightId));
  const aircraft = [...state.aircraft];

  for (const flight of state.flights) {
    if (activatedFlightIds.has(flight.id)) {
      continue;
    }
    if (flight.scheduledAppearanceMs > elapsedMs) {
      continue;
    }
    aircraft.push({
      flightId: flight.id,
      phase: flight.direction === "departure" ? "at_stand" : "on_final",
      nodeId: flight.startingNodeId,
    });
    activatedFlightIds.add(flight.id);
  }

  return aircraft;
}

/**
 * Advances the simulated clock by `deltaMs`, activating any Flights whose
 * scheduled appearance time has now arrived.
 */
export function advance(state: EngineState, deltaMs: number): EngineState {
  if (deltaMs < 0) {
    throw new Error(`advance: deltaMs must not be negative (got ${deltaMs})`);
  }

  const elapsedMs = Math.min(state.elapsedMs + deltaMs, state.durationMs);
  const aircraft = activateDueFlights(state, elapsedMs);

  return { ...state, elapsedMs, aircraft };
}
