/**
 * The Simulation Engine's explicit, serializable state (see issue #1,
 * "Implementation Decisions": `generateSession`/`advance`/`submitCommand`
 * are pure functions over this value). This slice (ticket #3) only covers
 * the shape produced by `generateSession` and mutated by `advance`; Command
 * handling, movement along Clearance Paths, Hold Short / Give Way, Flight
 * completion, and Shift Score are added by later tickets without needing to
 * redesign this shape.
 */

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
  | "pushback"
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
}

/** An Aircraft that has appeared in the engine state for its Flight. */
export interface Aircraft {
  flightId: string;
  phase: AircraftPhase;
  /** Current Movement Area Graph node id (or last-known node, once movement lands). */
  nodeId: string;
}

/** Placeholder for the future `submitCommand` result shape (ticket #4+). */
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
}
