/**
 * `advance`: the only way simulated time moves forward in the engine (see
 * issue #1, "Implementation Decisions"). It activates Flights whose
 * scheduled time has arrived, and moves Aircraft along their current
 * Clearance's Path (ticket #4). Anticipatory Clearances, Hold Short / Give
 * Way, Flight completion, and Shift Score are added by later tickets
 * without needing to change this function's shape.
 *
 * Movement model (ticket #4): since the Movement Area Graph does not model
 * physical edge length, each Path edge takes a fixed
 * `TAXI_EDGE_DURATION_MS` to traverse regardless of the taxiway it
 * represents; an Aircraft advances node-by-node along its Clearance's
 * Path, accumulating elapsed time in `taxiProgressMs` between nodes. A
 * later ticket can replace this with distance/speed-based timing by
 * changing only this function's internals.
 */

import type { Aircraft, EngineState } from "./engine-state";
import type { MovementAreaGraph, MovementAreaNode } from "./movement-area-graph";

/** Fixed duration (ms) to traverse one Movement Area Graph edge of a Clearance's Path. See module doc comment. */
export const TAXI_EDGE_DURATION_MS = 5_000;

/** Aircraft Phase to adopt once an Aircraft stops at the end of its Clearance's Path, based on the node it stopped at. */
function phaseAfterTaxiStop(
  currentPhase: Aircraft["phase"],
  node: MovementAreaNode | undefined,
): Aircraft["phase"] {
  if (!node) {
    return currentPhase;
  }
  if (node.kind === "holding_point") {
    return "holding_short";
  }
  if (node.kind === "stand" || node.kind === "gate") {
    return "at_stand";
  }
  return currentPhase;
}

/** Advances a single Aircraft's taxi Clearance by `deltaMs`, moving it along its Path and stopping it at the end. */
function advanceTaxiClearance(
  aircraft: Aircraft,
  deltaMs: number,
  graph: MovementAreaGraph,
): Aircraft {
  const clearance = aircraft.clearance;
  if (!clearance) {
    return aircraft;
  }

  const path = clearance.path;
  const currentIndex = path.indexOf(aircraft.nodeId);
  let index = currentIndex === -1 ? 0 : currentIndex;
  let progressMs = (aircraft.taxiProgressMs ?? 0) + deltaMs;

  while (index < path.length - 1 && progressMs >= TAXI_EDGE_DURATION_MS) {
    progressMs -= TAXI_EDGE_DURATION_MS;
    index += 1;
  }

  const nodeId = path[index];
  if (index >= path.length - 1) {
    return {
      ...aircraft,
      nodeId,
      phase: phaseAfterTaxiStop(aircraft.phase, graph.getNode(nodeId)),
      clearance: undefined,
      taxiProgressMs: undefined,
    };
  }

  return { ...aircraft, nodeId, taxiProgressMs: progressMs };
}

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
  const graph = state.config.airport.graph;
  const aircraft = activateDueFlights(state, elapsedMs).map((a) =>
    advanceTaxiClearance(a, deltaMs, graph),
  );

  return { ...state, elapsedMs, aircraft };
}
