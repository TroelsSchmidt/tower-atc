/**
 * Validates a parsed Command against engine state and the Movement Area
 * Graph, and produces the resulting Clearance — kept separate from Command
 * *parsing* (`command-parser.ts`) and from Readback Phraseology rendering
 * (`phraseology.ts`) per docs/adr/0002-command-phraseology-split.md.
 *
 * Validation never mutates `state`; callers (see `submit-command.ts`) only
 * apply the returned Clearance to engine state once this reports success.
 */

import type { ParsedLandCommand, ParsedTaxiCommand } from "./command-parser";
import type { Aircraft, Clearance, EngineState, Flight } from "./engine-state";

/**
 * Aircraft Phases a TAXI Command is legal from (GLOSSARY.md "Aircraft
 * Phase"): on the ground, not already committed to takeoff/landing, and
 * not airborne. Re-issuing a taxi Command while already taxiing or holding
 * short re-routes the Aircraft (e.g. to extend or redirect a Partial Taxi
 * Clearance) rather than requiring a separate "amend" Command.
 */
const TAXI_ELIGIBLE_PHASES = new Set([
  "at_stand",
  "taxi_out",
  "holding_short",
  "vacating",
  "taxi_in",
]);

export interface BuildClearanceOk {
  ok: true;
  flight: Flight;
  aircraft: Aircraft;
  clearance: Clearance;
}

export interface BuildClearanceError {
  ok: false;
  reason: string;
}

export type BuildClearanceResult = BuildClearanceOk | BuildClearanceError;

function error(reason: string): BuildClearanceError {
  return { ok: false, reason };
}

/** Validates a parsed taxi Command and, if legal, builds its Clearance. */
export function buildTaxiClearance(
  state: EngineState,
  command: ParsedTaxiCommand,
): BuildClearanceResult {
  const aircraft = state.aircraft.find((candidate) => {
    const flight = state.flights.find((f) => f.id === candidate.flightId);
    return flight?.callsign === command.callsign;
  });
  if (!aircraft) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const flight = state.flights.find((f) => f.id === aircraft.flightId) as Flight;

  if (!TAXI_ELIGIBLE_PHASES.has(aircraft.phase)) {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot accept a taxi Command`,
    );
  }

  const graph = state.config.airport.graph;
  if (!graph.getNode(command.destinationNodeId)) {
    return error(
      `Unknown destination node "${command.destinationNodeId}" for ${command.callsign}`,
    );
  }

  const path = graph.findPath(aircraft.nodeId, command.destinationNodeId);
  if (!path) {
    return error(
      `No taxi route from ${aircraft.nodeId} to ${command.destinationNodeId} for ${command.callsign}`,
    );
  }

  return { ok: true, flight, aircraft, clearance: { path } };
}

export interface BuildLandingClearanceOk {
  ok: true;
  flight: Flight;
  aircraft: Aircraft;
}

export type BuildLandingClearanceResult = BuildLandingClearanceOk | BuildClearanceError;

/**
 * Validates a parsed landing-clearance Command against the EU/ICAO
 * Procedure Ruleset's requirement that only an Aircraft already "on final"
 * (GLOSSARY.md "Aircraft Phase") may accept one. Unlike a taxi Command,
 * there is no Movement Area Graph Path to build: `advance.ts` moves the
 * Aircraft through `landing_roll` once `submitCommand` applies this.
 */
export function buildLandingClearance(
  state: EngineState,
  command: ParsedLandCommand,
): BuildLandingClearanceResult {
  const aircraft = state.aircraft.find((candidate) => {
    const flight = state.flights.find((f) => f.id === candidate.flightId);
    return flight?.callsign === command.callsign;
  });
  if (!aircraft) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const flight = state.flights.find((f) => f.id === aircraft.flightId) as Flight;

  if (aircraft.phase !== "on_final") {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot accept a landing clearance (must be on final)`,
    );
  }

  return { ok: true, flight, aircraft };
}
