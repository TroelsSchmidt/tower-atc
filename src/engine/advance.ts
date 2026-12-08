/**
 * `advance`: the only way simulated time moves forward in the engine (see
 * issue #1, "Implementation Decisions"). It activates Flights whose
 * scheduled time has arrived, and moves Aircraft along their current
 * Clearance's Path (ticket #4), plus (ticket #5) resolves Anticipatory
 * Clearances once their precondition is met, honors Hold Short / Give Way,
 * carries a cleared Aircraft through Takeoff Roll to Airborne, and (ticket
 * #6) carries a landed Aircraft through Landing Roll to Vacating. Flight
 * completion/scoring fires exactly once per Flight, whichever of those two
 * terminal events — departure reaching Airborne, or arrival parking at its
 * destination stand — happens.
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
import {
  oppositeRunwayEnd,
  runwayEndFromHoldingPoint,
  type MovementAreaGraph,
  type MovementAreaNode,
} from "./movement-area-graph";

/** Fixed duration (ms) to traverse one Movement Area Graph edge of a Clearance's Path. See module doc comment. */
export const TAXI_EDGE_DURATION_MS = 5_000;

/** Fixed duration (ms) to traverse one Movement Area Graph edge of a takeoff-roll Clearance's Path. See module doc comment. */
export const TAKEOFF_ROLL_EDGE_DURATION_MS = 5_000;

/**
 * Fixed duration (ms) a landed Aircraft spends in the `landing_roll`
 * Aircraft Phase before it can vacate the runway (ticket #6). Real rollout
 * length depends on aircraft type/runway; the spec leaves the exact
 * timing open, so a single fixed duration stands in for all types.
 */
export const LANDING_ROLL_DURATION_MS = 20_000;

/**
 * Shift Score formula (ticket #8, GLOSSARY.md "Shift Score"; see issue #1's
 * parent "Scoring" decision: a single rolling value, updated only on Flight
 * completion, no mid-Flight partial scoring). The spec leaves the exact
 * formula open, so this is a deliberate, documented implementation
 * decision:
 *
 * Each completed Flight earns a 0-100 per-Flight score, the mean of two
 * equally-weighted components:
 *
 * - Efficiency: how its actual completion time (from the Aircraft
 *   appearing to the Flight completing) compares to a fixed baseline
 *   target duration for its direction (`DEPARTURE_TARGET_DURATION_MS` /
 *   `ARRIVAL_TARGET_DURATION_MS`, chosen as a roughly typical taxi +
 *   runway-maneuver time at this engine's fixed edge durations). At or
 *   under the target scores the full 100; over it scores
 *   `100 * target / actual`, so a Flight that took twice as long scores 50,
 *   asymptotically approaching (never reaching) 0 the longer it drags on.
 *
 * - Procedural smoothness: illegal Commands are already rejected by the
 *   engine and never reach the Aircraft (and, per the "rejected Command
 *   never mutates state" contract, must not be tracked by mutating state
 *   on rejection either — see `submit-command.ts`), so this instead counts
 *   *accepted* Commands actually needed against the Aircraft
 *   (`acceptedCommandCount`). A Flight handled with only its essential
 *   Commands (one taxi + one takeoff clearance for a departure; one
 *   landing + one taxi-in clearance for an arrival) scores the full 100;
 *   each additional accepted Command beyond that baseline (e.g. a
 *   re-route, or an extra Hold Short/Continue cycle) costs
 *   `COMMAND_COUNT_PENALTY_PER_EXTRA_COMMAND` points, floored at 0 —
 *   standing in for "safety" in the sense that a controller who needed to
 *   intervene repeatedly was managing a less smoothly-run Flight.
 *
 * The Shift Score itself is the running, unrounded mean of every completed
 * Flight's per-Flight score so far (an exact incremental average, not
 * re-rounded each update, to avoid compounding rounding error); the UI
 * rounds only for display.
 */
export const DEPARTURE_TARGET_DURATION_MS = 30_000;
export const ARRIVAL_TARGET_DURATION_MS = 45_000;
export const BASELINE_COMMAND_COUNT = 2;
export const COMMAND_COUNT_PENALTY_PER_EXTRA_COMMAND = 10;

/** How much simulated time elapsed completing `flight`, from the Aircraft's activation to `elapsedMsAtCompletion`. Falls back to counting from Session start if activation time is unknown. */
function completionDurationMs(aircraft: Aircraft, elapsedMsAtCompletion: number): number {
  return elapsedMsAtCompletion - (aircraft.activatedAtMs ?? 0);
}

/** Efficiency component (0-100) of a completed Flight's score: see `completeNewlyFinishedFlights` doc comment. */
function efficiencyScore(actualDurationMs: number, targetDurationMs: number): number {
  if (actualDurationMs <= targetDurationMs) {
    return 100;
  }
  return (100 * targetDurationMs) / actualDurationMs;
}

/** Procedural-smoothness component (0-100) of a completed Flight's score: see `completeNewlyFinishedFlights` doc comment. */
function commandCountScore(acceptedCommandCount: number): number {
  const extraCommands = Math.max(0, acceptedCommandCount - BASELINE_COMMAND_COUNT);
  return Math.max(0, 100 - extraCommands * COMMAND_COUNT_PENALTY_PER_EXTRA_COMMAND);
}

/** Computes a single completed Flight's 0-100 score (see `completeNewlyFinishedFlights` doc comment for the formula). */
function computeFlightScore(
  flight: Flight,
  aircraft: Aircraft,
  elapsedMsAtCompletion: number,
): number {
  const targetDurationMs =
    flight.direction === "departure" ? DEPARTURE_TARGET_DURATION_MS : ARRIVAL_TARGET_DURATION_MS;
  const efficiency = efficiencyScore(
    completionDurationMs(aircraft, elapsedMsAtCompletion),
    targetDurationMs,
  );
  const smoothness = commandCountScore(aircraft.acceptedCommandCount ?? 0);
  return (efficiency + smoothness) / 2;
}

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
  if (node.kind === "stand") {
    return "at_stand";
  }
  return currentPhase;
}

/**
 * Finds the Movement Area Graph node a landed Aircraft vacates the runway
 * onto (ticket #6): the holding point whose one-way edge grants entry onto
 * this runway end, used in reverse. There is no Path/`findPath` involved —
 * those one-way edges deliberately don't model a return route (see
 * `clearance.test.ts`'s "rejects a destination unreachable..." case), so
 * vacating repositions the Aircraft directly rather than through a
 * Clearance. Airport-data-driven: works for any Airport whose holding
 * points are modeled this way, not just ENBR.
 */
function findVacateNodeId(graph: MovementAreaGraph, runwayEndNodeId: string): string {
  for (const edge of graph.allEdges()) {
    if (!edge.oneWay || edge.to !== runwayEndNodeId) {
      continue;
    }
    const fromNode = graph.getNode(edge.from);
    if (fromNode?.kind === "holding_point") {
      return edge.from;
    }
  }
  return runwayEndNodeId;
}

/** Advances a single Aircraft's `landing_roll` Phase by `deltaMs`, transitioning it to `vacating` once rollout completes. */
function advanceLandingRoll(
  aircraft: Aircraft,
  deltaMs: number,
  graph: MovementAreaGraph,
): Aircraft {
  if (aircraft.phase !== "landing_roll") {
    return aircraft;
  }

  const progressMs = (aircraft.landingRollProgressMs ?? 0) + deltaMs;
  if (progressMs < LANDING_ROLL_DURATION_MS) {
    return { ...aircraft, landingRollProgressMs: progressMs };
  }

  return {
    ...aircraft,
    phase: "vacating",
    nodeId: findVacateNodeId(graph, aircraft.nodeId),
    landingRollProgressMs: undefined,
  };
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
    const stoppedNode = graph.getNode(nodeId);
    const nextPhase = phaseAfterClearanceStop(clearance.kind, aircraft.phase, stoppedNode);
    return {
      ...aircraft,
      nodeId,
      phase: nextPhase,
      clearance: undefined,
      taxiProgressMs: undefined,
      // Jet bridge auto-attach (ADR-0005): fires purely off the Phase
      // transition into `at_stand`, only when the stand has a real Gate.
      gateAttached:
        nextPhase === "at_stand" && stoppedNode?.gateLabel !== undefined ? true : undefined,
    };
  }

  return { ...aircraft, nodeId, taxiProgressMs: progressMs };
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

/**
 * Advances a single Aircraft by `deltaMs`: frozen entirely while Hold
 * Short / Give Way is set, otherwise carried through Landing Roll (ticket
 * #6), moved along its Clearance, and checked for a newly-fireable
 * Anticipatory Clearance (ticket #5).
 */
function advanceAircraft(
  aircraft: Aircraft,
  deltaMs: number,
  graph: MovementAreaGraph,
): Aircraft {
  if (aircraft.holdShort) {
    return aircraft;
  }
  const afterLandingRoll = advanceLandingRoll(aircraft, deltaMs, graph);
  const moved = advanceClearance(afterLandingRoll, deltaMs, graph);
  return fireAnticipatoryTakeoffClearance(moved, graph);
}

/** Activates Flights whose scheduled time has arrived, in scheduled order. */
function activateDueFlights(
  state: EngineState,
  elapsedMs: number,
  graph: MovementAreaGraph,
): Aircraft[] {
  const activatedFlightIds = new Set(state.aircraft.map((a) => a.flightId));
  const aircraft = [...state.aircraft];

  for (const flight of state.flights) {
    if (activatedFlightIds.has(flight.id)) {
      continue;
    }
    if (flight.scheduledAppearanceMs > elapsedMs) {
      continue;
    }
    const isDeparture = flight.direction === "departure";
    // A departure's Aircraft Phase starts "at_stand" (ADR-0005): if its
    // starting Stand has a real Gate attached, the jet bridge must already
    // read as attached on this very first appearance, not only after a
    // later taxi-in.
    const startingNode = graph.getNode(flight.startingNodeId);
    aircraft.push({
      flightId: flight.id,
      phase: isDeparture ? "at_stand" : "on_final",
      nodeId: flight.startingNodeId,
      activatedAtMs: elapsedMs,
      gateAttached: isDeparture && startingNode?.gateLabel !== undefined ? true : undefined,
    });
    activatedFlightIds.add(flight.id);
  }

  return aircraft;
}

/** Whether `aircraft` has just reached its Flight's terminal event this tick: airborne for a departure (ticket #5), or parked at its destination stand for an arrival (ticket #6). */
function hasNewlyFinishedFlight(
  flight: Flight,
  previous: Aircraft | undefined,
  next: Aircraft,
): boolean {
  if (flight.direction === "departure") {
    return next.phase === "airborne" && previous?.phase !== "airborne";
  }
  return next.phase === "at_stand" && flight.destinationNodeId === next.nodeId;
}

/**
 * Marks Flights complete exactly once (GLOSSARY.md "Flight": scored
 * exactly once, on completion) and folds each newly completed Flight's
 * score into the rolling Shift Score (see the formula doc comment above
 * `DEPARTURE_TARGET_DURATION_MS`), covering both a departure newly
 * reaching `airborne` (ticket #5) and an arrival newly parked at its
 * destination stand (ticket #6) through the same single "mark complete
 * once" guard.
 */
function completeNewlyFinishedFlights(
  state: EngineState,
  previousAircraft: readonly Aircraft[],
  nextAircraft: readonly Aircraft[],
  elapsedMs: number,
): Pick<EngineState, "completedFlightIds" | "shiftScore"> {
  let completedFlightIds = state.completedFlightIds;
  let shiftScore = state.shiftScore;

  for (const next of nextAircraft) {
    if (completedFlightIds.includes(next.flightId)) {
      continue;
    }
    const flight = state.flights.find((f) => f.id === next.flightId);
    if (!flight) {
      continue;
    }
    const previous = previousAircraft.find((a) => a.flightId === next.flightId);
    if (!hasNewlyFinishedFlight(flight, previous, next)) {
      continue;
    }

    const completedCountBefore = completedFlightIds.length;
    const flightScore = computeFlightScore(flight, next, elapsedMs);
    shiftScore = (shiftScore * completedCountBefore + flightScore) / (completedCountBefore + 1);
    completedFlightIds = [...completedFlightIds, next.flightId];
  }

  return { completedFlightIds, shiftScore };
}

/**
 * Advances the simulated clock by `deltaMs`, activating any Flights whose
 * scheduled appearance time has now arrived. Once `elapsedMs` reaches the
 * configured `durationMs`, the clock clamps there and `sessionEnded`
 * becomes (and stays) `true` (ticket #8): the Session ends automatically
 * at the configured shift duration, regardless of any still in-progress
 * Flights.
 */
export function advance(state: EngineState, deltaMs: number): EngineState {
  if (deltaMs < 0) {
    throw new Error(`advance: deltaMs must not be negative (got ${deltaMs})`);
  }

  const elapsedMs = Math.min(state.elapsedMs + deltaMs, state.durationMs);
  const graph = state.config.airport.graph;
  const previousAircraft = activateDueFlights(state, elapsedMs, graph);
  const aircraft = previousAircraft.map((a) => advanceAircraft(a, deltaMs, graph));

  const { completedFlightIds, shiftScore } = completeNewlyFinishedFlights(
    state,
    previousAircraft,
    aircraft,
    elapsedMs,
  );
  const sessionEnded = state.sessionEnded || elapsedMs >= state.durationMs;

  return { ...state, elapsedMs, aircraft, completedFlightIds, shiftScore, sessionEnded };
}
