/**
 * Context-aware Command suggestions (issue #7): for a given Aircraft, the
 * list of Commands that are actually legal right now, so the UI can offer
 * them as shortcuts alongside the free-text Command input.
 *
 * This deliberately does not re-encode Aircraft Phase / Hold Short / ADR-0003
 * Anticipatory Clearance legality rules: it calls the exact same
 * `clearance.ts` validation `submitCommand` uses (`buildHoldShortCommand`,
 * `buildContinueCommand`, `buildLineUpClearance`, `buildTakeoffClearance`,
 * `buildLandingClearance`), so a suggestion can never drift from what
 * `submitCommand` would actually accept. The one exception is TAXI, whose
 * legality in `clearance.ts` only depends on Aircraft Phase (a destination
 * node id is required to fully validate a TAXI Command, but is not yet
 * chosen at suggestion time) — that phase check is reused directly via
 * `clearance.ts`'s exported `TAXI_ELIGIBLE_PHASES`.
 */

import {
  TAXI_ELIGIBLE_PHASES,
  buildContinueCommand,
  buildHoldShortCommand,
  buildLandingClearance,
  buildLineUpClearance,
  buildTakeoffClearance,
} from "./clearance";
import type { Aircraft, EngineState, Flight } from "./engine-state";

export type CommandSuggestionKind =
  | "taxi"
  | "hold_short"
  | "continue"
  | "line_up"
  | "takeoff"
  | "land";

export interface CommandSuggestion {
  kind: CommandSuggestionKind;
  /** Human-readable label for a UI button/hint, e.g. "TAXI". */
  label: string;
  /**
   * Full shorthand Command text ready for `submitCommand`
   * (`command-parser.ts`'s grammar), for every verb except TAXI, which
   * still needs a destination node id the player/UI must supply.
   */
  commandText?: string;
}

function findAircraft(
  state: EngineState,
  aircraftId: string,
): { flight: Flight; aircraft: Aircraft } | undefined {
  const aircraft = state.aircraft.find((candidate) => candidate.flightId === aircraftId);
  if (!aircraft) {
    return undefined;
  }
  const flight = state.flights.find((f) => f.id === aircraft.flightId);
  if (!flight) {
    return undefined;
  }
  return { flight, aircraft };
}

/**
 * Returns every Command currently legal for the Aircraft identified by
 * `aircraftId` (a Flight id), in Aircraft Phase declaration order. Returns
 * an empty array for an unknown/not-yet-appeared Aircraft.
 */
export function suggestCommands(
  state: EngineState,
  aircraftId: string,
): CommandSuggestion[] {
  const found = findAircraft(state, aircraftId);
  if (!found) {
    return [];
  }
  const { flight, aircraft } = found;
  const callsign = flight.callsign;
  const suggestions: CommandSuggestion[] = [];

  if (TAXI_ELIGIBLE_PHASES.has(aircraft.phase)) {
    suggestions.push({ kind: "taxi", label: "TAXI" });
  }

  // Suggesting HOLD SHORT again while already held short would be
  // redundant (GLOSSARY.md "Hold Short / Give Way" is a toggleable
  // sub-state); CONTINUE is the correct next suggestion instead.
  if (
    !aircraft.holdShort &&
    buildHoldShortCommand(state, { kind: "hold_short", callsign }).ok
  ) {
    suggestions.push({
      kind: "hold_short",
      label: "HOLD SHORT",
      commandText: `${callsign} HOLD SHORT`,
    });
  }

  if (buildContinueCommand(state, callsign).ok) {
    suggestions.push({
      kind: "continue",
      label: "CONTINUE",
      commandText: `${callsign} CONTINUE`,
    });
  }

  if (buildLineUpClearance(state, { kind: "line_up", callsign }).ok) {
    suggestions.push({
      kind: "line_up",
      label: "LINEUP",
      commandText: `${callsign} LINEUP`,
    });
  }

  if (buildTakeoffClearance(state, callsign).ok) {
    suggestions.push({
      kind: "takeoff",
      label: "TAKEOFF",
      commandText: `${callsign} TAKEOFF`,
    });
  }

  if (buildLandingClearance(state, { kind: "land", callsign }).ok) {
    suggestions.push({
      kind: "land",
      label: "LAND",
      commandText: `${callsign} LAND`,
    });
  }

  return suggestions;
}
