/**
 * Validates a parsed Command against engine state and the Movement Area
 * Graph, and produces the resulting Clearance — kept separate from Command
 * *parsing* (`command-parser.ts`) and from Readback Phraseology rendering
 * (`phraseology.ts`) per docs/adr/0002-command-phraseology-split.md.
 *
 * Validation never mutates `state`; callers (see `submit-command.ts`) only
 * apply the returned Clearance to engine state once this reports success.
 */

import type {
  ParsedHoldShortCommand,
  ParsedLandCommand,
  ParsedLineUpCommand,
  ParsedTaxiCommand,
} from "./command-parser";
import type { Aircraft, Clearance, EngineState, Flight } from "./engine-state";
import { oppositeRunwayEnd, runwayEndFromHoldingPoint, type MovementAreaGraph } from "./movement-area-graph";

/**
 * Aircraft Phases a TAXI Command is legal from (GLOSSARY.md "Aircraft
 * Phase"): on the ground, not already committed to takeoff/landing, and
 * not airborne. Re-issuing a taxi Command while already taxiing or holding
 * short re-routes the Aircraft (e.g. to extend or redirect a Partial Taxi
 * Clearance) rather than requiring a separate "amend" Command.
 */
export const TAXI_ELIGIBLE_PHASES = new Set([
  "at_stand",
  "taxi_out",
  "holding_short",
  "vacating",
  "taxi_in",
]);

/**
 * Aircraft Phases Hold Short / Give Way can be set or released from
 * (GLOSSARY.md): any ground-movement Phase of a departure's taxi, per
 * issue #5 ("usable at any point in a departure's taxi"). Deliberately
 * excludes `airborne`, where holding short no longer makes sense.
 */
const HOLD_SHORT_ELIGIBLE_PHASES = new Set([
  "at_stand",
  "taxi_out",
  "holding_short",
  "lined_up",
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

/** Result of validating a Hold Short / Give Way or takeoff-clearance Command: no Clearance Path is involved. */
export interface BuildSubStateOk {
  ok: true;
  flight: Flight;
  aircraft: Aircraft;
}

export type BuildSubStateResult = BuildSubStateOk | BuildClearanceError;

/** Result of validating a takeoff-clearance Command, which may be an immediate Clearance or an Anticipatory one (ADR-0003). */
export interface BuildTakeoffOk {
  ok: true;
  flight: Flight;
  aircraft: Aircraft;
  /** Present when the Aircraft is already lined up: the Clearance to apply now. Absent for an Anticipatory Clearance (still taxiing): the caller stores it pending instead. */
  clearance?: Clearance;
  anticipatory: boolean;
}

export type BuildTakeoffResult = BuildTakeoffOk | BuildClearanceError;

function error(reason: string): BuildClearanceError {
  return { ok: false, reason };
}

/** Finds the active Aircraft (and its Flight) for a Command's callsign, shared by every Command kind. */
function findAircraftByCallsign(
  state: EngineState,
  callsign: string,
): { flight: Flight; aircraft: Aircraft } | undefined {
  const aircraft = state.aircraft.find((candidate) => {
    const flight = state.flights.find((f) => f.id === candidate.flightId);
    return flight?.callsign === callsign;
  });
  if (!aircraft) {
    return undefined;
  }
  const flight = state.flights.find((f) => f.id === aircraft.flightId) as Flight;
  return { flight, aircraft };
}

/**
 * Resolves a parsed taxi Command's destination (either a direct node id, or
 * a Gate label to resolve to its serving Stand — ADR-0005 "Gate as
 * optional Stand attachment": Gate is never itself a Clearance target)
 * into a concrete Movement Area Graph node id, or an error if it can't be.
 */
function resolveTaxiDestinationNodeId(
  graph: MovementAreaGraph,
  command: ParsedTaxiCommand,
): { ok: true; nodeId: string } | { ok: false; reason: string } {
  if (command.destinationGateLabel !== undefined) {
    const stand = graph
      .allNodes()
      .find((node) => node.kind === "stand" && node.gateLabel === command.destinationGateLabel);
    if (!stand) {
      return {
        ok: false,
        reason: `No Stand with Gate "${command.destinationGateLabel}" for ${command.callsign}`,
      };
    }
    return { ok: true, nodeId: stand.id };
  }
  if (command.destinationNodeId === undefined) {
    return { ok: false, reason: `TAXI Command for ${command.callsign} is missing a destination` };
  }
  return { ok: true, nodeId: command.destinationNodeId };
}

/** Validates a parsed taxi Command and, if legal, builds its Clearance. */
export function buildTaxiClearance(
  state: EngineState,
  command: ParsedTaxiCommand,
): BuildClearanceResult {
  const found = findAircraftByCallsign(state, command.callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const { flight, aircraft } = found;

  if (!TAXI_ELIGIBLE_PHASES.has(aircraft.phase)) {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot accept a taxi Command`,
    );
  }

  const graph = state.config.airport.graph;
  const resolved = resolveTaxiDestinationNodeId(graph, command);
  if (!resolved.ok) {
    return error(resolved.reason);
  }
  const destinationNodeId = resolved.nodeId;

  if (!graph.getNode(destinationNodeId)) {
    return error(`Unknown destination node "${destinationNodeId}" for ${command.callsign}`);
  }

  const path = graph.findPath(aircraft.nodeId, destinationNodeId);
  if (!path) {
    return error(
      `No taxi route from ${aircraft.nodeId} to ${destinationNodeId} for ${command.callsign}`,
    );
  }

  return { ok: true, flight, aircraft, clearance: { kind: "taxi", path } };
}

/** Validates a HOLD SHORT Command (GLOSSARY.md "Hold Short / Give Way"): sets the orthogonal sub-state. */
export function buildHoldShortCommand(
  state: EngineState,
  command: ParsedHoldShortCommand,
): BuildSubStateResult {
  const found = findAircraftByCallsign(state, command.callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const { flight, aircraft } = found;
  if (!HOLD_SHORT_ELIGIBLE_PHASES.has(aircraft.phase)) {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot be held short`,
    );
  }
  return { ok: true, flight, aircraft };
}

/** Validates a CONTINUE Command releasing Hold Short / Give Way. */
export function buildContinueCommand(
  state: EngineState,
  callsign: string,
): BuildSubStateResult {
  const found = findAircraftByCallsign(state, callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${callsign}"`);
  }
  const { flight, aircraft } = found;
  if (!aircraft.holdShort) {
    return error(`${callsign} is not currently held short`);
  }
  return { ok: true, flight, aircraft };
}

/**
 * Validates a LINEUP Command: legal only once an Aircraft has taxied to a
 * runway holding point (`holding_short`). Builds a Clearance whose Path
 * crosses the one-way holding-point-to-runway edge.
 */
export function buildLineUpClearance(
  state: EngineState,
  command: ParsedLineUpCommand,
): BuildClearanceResult {
  const found = findAircraftByCallsign(state, command.callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const { flight, aircraft } = found;

  if (aircraft.phase !== "holding_short") {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot line up (must be holding short of the runway)`,
    );
  }

  const runwayEnd = runwayEndFromHoldingPoint(state.config.airport.graph, aircraft.nodeId);
  if (!runwayEnd) {
    return error(`${command.callsign} is not at a runway holding point`);
  }

  return {
    ok: true,
    flight,
    aircraft,
    clearance: { kind: "line_up", path: [aircraft.nodeId, runwayEnd] },
  };
}

/**
 * Validates a TAKEOFF Command against the EU/ICAO Procedure Ruleset: by
 * default a prior line-up is required. A takeoff-clearance Command issued
 * while the Aircraft is still taxiing (not yet at the holding point) is
 * accepted as an Anticipatory Clearance instead (ADR-0003), correctly
 * superseding the line-up requirement; the caller is responsible for
 * storing it as `pendingClearance` rather than applying it.
 */
export function buildTakeoffClearance(
  state: EngineState,
  callsign: string,
): BuildTakeoffResult {
  const found = findAircraftByCallsign(state, callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${callsign}"`);
  }
  const { flight, aircraft } = found;

  if (aircraft.phase === "lined_up") {
    const oppositeEnd = oppositeRunwayEnd(state.config.airport.graph, aircraft.nodeId);
    if (!oppositeEnd) {
      return error(`${callsign} is lined up but not on a known runway`);
    }
    return {
      ok: true,
      flight,
      aircraft,
      anticipatory: false,
      clearance: { kind: "takeoff", path: [aircraft.nodeId, oppositeEnd] },
    };
  }

  if (aircraft.phase === "taxi_out") {
    // Still taxiing: a takeoff-clearance Command here is an Anticipatory
    // Clearance (ADR-0003), held pending until the Aircraft reaches the
    // runway holding point, where `advance` auto-fires it.
    return { ok: true, flight, aircraft, anticipatory: true };
  }

  if (aircraft.phase === "holding_short") {
    return error(
      `${callsign} must line up before being cleared for takeoff (EU/ICAO Procedure Ruleset)`,
    );
  }

  return error(
    `${callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot accept a takeoff clearance`,
  );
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
  const found = findAircraftByCallsign(state, command.callsign);
  if (!found) {
    return error(`No active Aircraft with callsign "${command.callsign}"`);
  }
  const { flight, aircraft } = found;

  if (aircraft.phase !== "on_final") {
    return error(
      `${command.callsign} is ${aircraft.phase.replace(/_/g, " ")} and cannot accept a landing clearance (must be on final)`,
    );
  }

  return { ok: true, flight, aircraft };
}
