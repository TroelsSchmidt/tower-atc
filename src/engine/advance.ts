/**
 * `advance`: the only way simulated time moves forward in the engine (see
 * issue #1, "Implementation Decisions"). It activates Flights whose
 * scheduled time has arrived, and moves Aircraft along their current
 * Clearance's Path (ticket #4), plus (ticket #5) resolves Anticipatory
 * Clearances once their precondition is met, honors Hold Short / Give Way,
 * carries a cleared Aircraft through Takeoff Roll to Airborne, and
 * completes/scores the Flight exactly once it gets there.
 *
 * Movement model (ticket #4): since the Movement Area Graph does not model
 * physical edge length, each Path edge takes a fixed
 * `TAXI_EDGE_DURATION_MS` to traverse regardless of the taxiway it
 * represents; an Aircraft advances node-by-node along its Clearance's
 * Path, accumulating elapsed time in `taxiProgressMs` between nodes. A
 * later ticket can replace this with distance/speed-based timing by
 * changing only this function's internals.
 *
 * Takeoff roll (ticket #5) reuses this same node-by-node model over its
 * own `TAKEOFF_ROLL_EDGE_DURATION_MS`, so it can be tuned independently of
 * taxi speed later without touching the movement mechanism itself.
 */

import type { Aircraft, ClearanceKind, EngineState, Flight } from "./engine-state";
import type { MovementAreaGraph, MovementAreaNode } from "./movement-area-graph";

/** Fixed duration (ms) to traverse one Movement Area Graph edge of a Clearance's Path. See module doc comment. */
export const TAXI_EDGE_DURATION_MS = 5_000;

/** Fixed duration (ms) to traverse one Movement Area Graph edge of a takeoff-roll Clearance's Path. See module doc comment. */
export const TAKEOFF_ROLL_EDGE_DURATION_MS = 5_000;

/** Placeholder Shift Score increment applied exactly once per newly completed Flight (ticket #5 contract only — the real formula is ticket #8's job). */
const PLACEHOLDER_SCORE_PER_COMPLETED_FLIGHT = 1;

/** Aircraft Phase to adopt once an Aircraft's Clearance completes, based on its kind and the node it stopped at. */
function phaseAfterClearanceStop(
  clearanceKind: ClearanceKind | undefined,
  currentPhase: Aircraft["phase"],
  node: MovementAreaNode | undefined,
): Aircraft["phase"] {
  if (clearanceKind === "line_up") {
    return "lined_up";
  }
  if (clearanceKind === "takeoff") {
    return "airborne";
  }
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

/** Advances a single Aircraft's Clearance (taxi, line-up, or takeoff) by `deltaMs`, moving it along its Path and stopping it at the end. */
function advanceClearance(
  aircraft: Aircraft,
  deltaMs: number,
  graph: MovementAreaGraph,
): Aircraft {
  const clearance = aircraft.clearance;
  if (!clearance) {
    return aircraft;
  }

  const edgeDurationMs =
    clearance.kind === "takeoff" ? TAKEOFF_ROLL_EDGE_DURATION_MS : TAXI_EDGE_DURATION_MS;

  const path = clearance.path;
  const currentIndex = path.indexOf(aircraft.nodeId);
  let index = currentIndex === -1 ? 0 : currentIndex;
  let progressMs = (aircraft.taxiProgressMs ?? 0) + deltaMs;

  while (index < path.length - 1 && progressMs >= edgeDurationMs) {
    progressMs -= edgeDurationMs;
    index += 1;
  }

  const nodeId = path[index];
  if (index >= path.length - 1) {
    return {
      ...aircraft,
      nodeId,
      phase: phaseAfterClearanceStop(clearance.kind, aircraft.phase, graph.getNode(nodeId)),
      clearance: undefined,
      taxiProgressMs: undefined,
    };
  }

  return { ...aircraft, nodeId, taxiProgressMs: progressMs };
}

/** The Movement Area Graph node a holding point grants (one-way) runway access to, if any. */
function runwayEndFromHoldingPoint(
  graph: MovementAreaGraph,
  holdingPointNodeId: string,
): string | undefined {
  return graph
    .neighbors(holdingPointNodeId)
    .find((id) => graph.getNode(id)?.kind === "runway_end");
}

/** The opposite threshold of the runway edge `runwayEndNodeId` belongs to. */
function oppositeRunwayEnd(
  graph: MovementAreaGraph,
  runwayEndNodeId: string,
): string | undefined {
  const edge = graph
    .allEdges()
    .find(
      (candidate) =>
        candidate.kind === "runway" &&
        (candidate.from === runwayEndNodeId || candidate.to === runwayEndNodeId),
    );
  if (!edge) {
    return undefined;
  }
  return edge.from === runwayEndNodeId ? edge.to : edge.from;
}

/**
 * Fires an Aircraft's Anticipatory takeoff Clearance (ADR-0003) once its
 * precondition — reaching the runway holding point — is met, recognized
 * by the Aircraft Phase having just become `holding_short`. Firing
 * compresses the usual line-up step: the Aircraft proceeds directly to
 * `takeoff_roll` on a combined holding-point -> runway -> opposite-runway-
 * end Path, correctly superseding the normal line-up-first requirement.
 */
function fireAnticipatoryTakeoffClearance(
  aircraft: Aircraft,
  graph: MovementAreaGraph,
): Aircraft {
  if (aircraft.phase !== "holding_short" || aircraft.pendingClearance?.kind !== "takeoff") {
    return aircraft;
  }

  const runwayEnd = runwayEndFromHoldingPoint(graph, aircraft.nodeId);
  const oppositeEnd = runwayEnd && oppositeRunwayEnd(graph, runwayEnd);
  if (!runwayEnd || !oppositeEnd) {
    // Not actually at a runway-access holding point: leave the Anticipatory
    // Clearance pending rather than fail silently.
    return aircraft;
  }

  return {
    ...aircraft,
    phase: "takeoff_roll",
    clearance: { kind: "takeoff", path: [aircraft.nodeId, runwayEnd, oppositeEnd] },
    taxiProgressMs: 0,
    pendingClearance: undefined,
  };
}

/** Advances a single Aircraft by `deltaMs`: frozen entirely while Hold Short / Give Way is set, otherwise moved along its Clearance and checked for a newly-fireable Anticipatory Clearance. */
function advanceAircraft(
  aircraft: Aircraft,
  deltaMs: number,
  graph: MovementAreaGraph,
): Aircraft {
  if (aircraft.holdShort) {
    return aircraft;
  }
  const moved = advanceClearance(aircraft, deltaMs, graph);
  return fireAnticipatoryTakeoffClearance(moved, graph);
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
 * Marks exactly once, as each Aircraft newly reaches `airborne` this tick,
 * its Flight `completed` and bumps Shift Score by the ticket #5 placeholder
 * increment (see module doc comment) — the single-update-on-completion
 * contract; the real scoring formula is ticket #8's job.
 */
function completeNewlyAirborneFlights(
  flights: readonly Flight[],
  previousAircraft: readonly Aircraft[],
  nextAircraft: readonly Aircraft[],
): { flights: Flight[]; scoreDelta: number } {
  let scoreDelta = 0;
  const newlyAirborneFlightIds = new Set<string>();

  for (const next of nextAircraft) {
    if (next.phase !== "airborne") {
      continue;
    }
    const previous = previousAircraft.find((a) => a.flightId === next.flightId);
    if (previous?.phase === "airborne") {
      continue;
    }
    newlyAirborneFlightIds.add(next.flightId);
  }

  const updatedFlights = flights.map((flight) => {
    if (!newlyAirborneFlightIds.has(flight.id) || flight.completed) {
      return flight;
    }
    scoreDelta += PLACEHOLDER_SCORE_PER_COMPLETED_FLIGHT;
    return { ...flight, completed: true };
  });

  return { flights: updatedFlights, scoreDelta };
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
  const previousAircraft = activateDueFlights(state, elapsedMs);
  const aircraft = previousAircraft.map((a) => advanceAircraft(a, deltaMs, graph));

  const { flights, scoreDelta } = completeNewlyAirborneFlights(
    state.flights,
    previousAircraft,
    aircraft,
  );

  return { ...state, elapsedMs, flights, aircraft, score: state.score + scoreDelta };
}
