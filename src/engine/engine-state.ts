/**
 * The Simulation Engine's explicit, serializable state (see issue #1,
 * "Implementation Decisions": `generateSession`/`advance`/`submitCommand`
 * are pure functions over this value). This slice (ticket #3) only covers
 * the shape produced by `generateSession` and mutated by `advance`; Command
 * handling, movement along Clearance Paths, Hold Short / Give Way, Flight
 * completion, and Shift Score are added by later tickets without needing to
 * redesign this shape.
 */

import type { BackgroundMapFeature } from "./background-map-features";
import type { MovementAreaGraph } from "./movement-area-graph";
import type { TrafficDensity } from "./traffic-density";

/**
 * An airline/aircraft-type combination `generateSession` can draw Flights
 * from. Per ADR-0001, this is Airport-specific *data*, not engine logic, so
 * a second Airport can bring its own traffic mix without changing the
 * engine (issue #1, "I want the Movement Area Graph to be the only
 * ENBR-specific data referenced by the engine" generalizes to: all
 * Airport-specific data, including traffic mix, lives on the Airport).
 */
export interface AirlineProfile {
  name: string;
  /** ICAO 3-letter callsign prefix, e.g. "SAS" for Scandinavian Airlines. */
  callsignPrefix: string;
  aircraftTypes: readonly string[];
}

/** An Airport as consumed by the engine: its identity, graph, and traffic mix. */
export interface Airport {
  icao: string;
  name: string;
  graph: MovementAreaGraph;
  airlines: readonly AirlineProfile[];
  /**
   * Purely-visual background map features (ticket #15, ADR-0004), e.g.
   * real apron footprints: optional, since not every Airport necessarily
   * has them derived yet. Never consulted by the engine itself.
   */
  backgroundMapFeatures?: readonly BackgroundMapFeature[];
}

export type FlightDirection = "departure" | "arrival";

/**
 * A discrete state in an Aircraft's lifecycle (see GLOSSARY.md
 * "Aircraft Phase"). This ticket only ever produces `at_stand` (departures)
 * and `on_final` (arrivals); the remaining phases are declared now so later
 * tickets' `advance` logic doesn't need to widen this union.
 */
export type AircraftPhase =
  | "at_stand"
  | "taxi_out"
  | "holding_short"
  | "lined_up"
  | "takeoff_roll"
  | "airborne"
  | "on_final"
  | "landing_roll"
  | "vacating"
  | "taxi_in";

/** One Aircraft's single journey through the simulator (GLOSSARY.md "Flight"). */
export interface Flight {
  id: string;
  callsign: string;
  airline: string;
  aircraftType: string;
  direction: FlightDirection;
  /** Milliseconds after Session start at which this Flight is scheduled to appear. */
  scheduledAppearanceMs: number;
  /**
   * Movement Area Graph node id the Aircraft first appears at: a stand for a
   * departure, or a runway-end node (representing the approach threshold)
   * for an arrival. Full final-approach modeling is out of scope here.
   */
  startingNodeId: string;
  /**
   * Movement Area Graph stand/gate node id this Flight is bound for, once
   * it lands (ticket #6). Only set for arrivals — departures have no
   * further destination once airborne. The Flight completes exactly once,
   * when the Aircraft's taxi-in Clearance parks it here (GLOSSARY.md
   * "Flight").
   */
  destinationNodeId?: string;
}

/**
 * The kind of authorization a Clearance grants (GLOSSARY.md "Clearance").
 * Defaults to `"taxi"` when omitted, so ticket #4's existing taxi Clearance
 * literals (`{ path: [...] }`) remain valid without being touched.
 */
export type ClearanceKind = "taxi" | "line_up" | "takeoff";

/**
 * The authorization currently applied to an Aircraft as the result of a
 * Command (GLOSSARY.md "Clearance"): a Path through the Movement Area
 * Graph, starting at the Aircraft's node at acceptance time. For ground
 * movement (`kind: "taxi"`, ticket #4) the Path may end at the Aircraft's
 * ultimate destination or short of it (GLOSSARY.md "Partial Taxi
 * Clearance") — both are this same shape, distinguished only by where the
 * Path ends. `"line_up"` and `"takeoff"` (ticket #5) reuse the same
 * node-by-node movement model for the runway-access maneuvers.
 */
export interface Clearance {
  kind?: ClearanceKind;
  /** Full sequence of Movement Area Graph node ids, from the Aircraft's node at acceptance time to the Clearance's end. */
  path: readonly string[];
}

/**
 * A Clearance accepted ahead of its precondition (ADR-0003
 * "Anticipatory Clearances"): held on the Aircraft rather than applied
 * immediately, and auto-fired by `advance` once its precondition is met.
 * Ticket #5 only produces the "takeoff while still taxiing" case; the
 * precondition is "reaches the runway holding point", recognized by the
 * Aircraft Phase becoming `holding_short` (see `advance.ts`).
 */
export interface PendingClearance {
  kind: "takeoff";
}

/** An Aircraft that has appeared in the engine state for its Flight. */
export interface Aircraft {
  flightId: string;
  phase: AircraftPhase;
  /** Current Movement Area Graph node id (or last-known node, once movement lands). */
  nodeId: string;
  /** The Aircraft's current Clearance, if any (e.g. an in-progress taxi or takeoff roll). */
  clearance?: Clearance;
  /**
   * Milliseconds accumulated toward completing the current edge of
   * `clearance.path` (see `advance.ts`'s taxi-movement model). Undefined
   * when there is no in-progress Clearance.
   */
  taxiProgressMs?: number;
  /**
   * Hold Short / Give Way (GLOSSARY.md): an orthogonal sub-state,
   * independent of `phase`, settable/releasable via Command at any point
   * in a departure's taxi. While `true`, `advance` must not move this
   * Aircraft or fire any pending Clearance for it.
   */
  holdShort?: boolean;
  /** An Anticipatory Clearance held pending its precondition (ADR-0003); see `PendingClearance`. */
  pendingClearance?: PendingClearance;
  /**
   * Whether this Aircraft's jet bridge is currently attached (ADR-0005
   * "Gate as optional Stand attachment"): set automatically, never by a
   * player Command. `true` only while `phase` is `at_stand` at a Stand
   * with a `gateLabel`; cleared the moment the Aircraft's Phase leaves
   * `at_stand` (see `advance.ts`/`submit-command.ts`). Always `undefined`
   * at a Stand with no attached Gate.
   */
  gateAttached?: boolean;
  /**
   * Milliseconds accumulated during the `landing_roll` Aircraft Phase
   * (ticket #6), toward the fixed rollout duration `advance.ts` uses to
   * transition a landed Aircraft to `vacating`. Undefined outside of
   * `landing_roll`.
   */
  landingRollProgressMs?: number;
  /**
   * Simulated-clock `elapsedMs` at which this Aircraft appeared (ticket
   * #8): the start point for the Shift Score efficiency component, which
   * compares a Flight's actual completion time against a baseline (see
   * `advance.ts`). Set once, by `advance`'s Flight activation, and never
   * updated again.
   */
  activatedAtMs?: number;
  /**
   * Count of Commands *accepted* against this Aircraft (ticket #8): the
   * input to the Shift Score's procedural-smoothness component (see
   * `advance.ts`). Illegal Commands are already rejected by the engine and
   * never reach the Aircraft (and a rejected Command must still never
   * mutate state — see `submit-command.ts`), so this counts accepted
   * Commands instead: a Flight needing only its essential Commands (e.g.
   * one taxi + one takeoff clearance) handled more smoothly than one
   * needing repeated re-routes, extra Hold Short/Continue cycles, etc.
   * Bumped by `submitCommand` on every accepted Command.
   */
  acceptedCommandCount?: number;
}

/** The result of submitting a Command: accepted with Readback Phraseology, or rejected with a reason. */
export interface CommandResult {
  accepted: boolean;
  message: string;
}

export interface SessionConfig {
  airport: Airport;
  /** 15-120 minutes, in fixed 15-minute increments. */
  durationMinutes: number;
  trafficDensity: TrafficDensity;
}

export interface EngineState {
  airportIcao: string;
  seed: number;
  config: SessionConfig;
  /** Session length in milliseconds, derived from `config.durationMinutes`. */
  durationMs: number;
  /** Simulated clock time elapsed since Session start, in milliseconds. */
  elapsedMs: number;
  /** The complete Flight manifest for the shift, sorted by scheduled appearance time. */
  flights: readonly Flight[];
  /** Aircraft that have appeared so far, one per activated Flight. */
  aircraft: readonly Aircraft[];
  /**
   * Ids of Flights that have completed (GLOSSARY.md "Flight": scored
   * exactly once, on completion). This includes both departures
   * completing on reaching `airborne` (ticket #5) and arrivals completing
   * by parking at their `destinationNodeId` (ticket #6).
   */
  completedFlightIds: readonly string[];
  /**
   * Shift Score (GLOSSARY.md "Shift Score"): a single rolling 0-100-ish
   * value, the running mean of every completed Flight's per-Flight safety
   * + efficiency score (see `advance.ts`'s `computeFlightScore` doc
   * comment for the exact formula). Updated exactly once per Flight, when
   * `advance` detects it transitioning into its completed state — never
   * for an in-progress Flight.
   */
  shiftScore: number;
  /**
   * Whether the Session has automatically ended (ticket #8): set by
   * `advance` once simulated `elapsedMs` reaches the configured
   * `durationMs`, regardless of any still in-progress Flights. Once set,
   * it never reverts — `elapsedMs` itself is also clamped at `durationMs`,
   * so simulated time simply stops advancing.
   */
  sessionEnded: boolean;
}
