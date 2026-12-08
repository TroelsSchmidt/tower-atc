/**
 * The Command parser: turns the player's shorthand Command input into
 * structured intent, per docs/adr/0002-command-phraseology-split.md. This
 * is deliberately kept separate from Readback Phraseology rendering
 * (`phraseology.ts`) and from Clearance validation (`clearance.ts`) — the
 * parser only knows the shorthand grammar, never graph/Aircraft Phase
 * rules or ICAO wording.
 *
 * Shorthand grammar (ticket #4 ground movement, extended additively by
 * ticket #5's departure-runway-ops verbs and ticket #6's landing verb):
 *
 *   <CALLSIGN> TAXI <DESTINATION_NODE_ID>
 *   <CALLSIGN> TAXI STAND <STAND_NUMBER>
 *   <CALLSIGN> TAXI GATE <GATE_LABEL>
 *   <CALLSIGN> HOLD SHORT
 *   <CALLSIGN> CONTINUE
 *   <CALLSIGN> LINEUP
 *   <CALLSIGN> TAKEOFF
 *   <CALLSIGN> LAND
 *
 * e.g. "SAS123 TAXI STAND_1" or "SAS123 TAXI A2" (a Partial Taxi Clearance
 * stopping short at an intermediate Movement Area Graph node — see
 * GLOSSARY.md "Partial Taxi Clearance"; there is no separate syntax for
 * "partial" vs. "full", only a different destination node id), or
 * "NAX456 LAND" (a landing clearance for an Aircraft on final; taxi-in
 * afterwards reuses the exact same TAXI verb above, there is no separate
 * taxi-in syntax). "SAS123 TAXI STAND 1" is the friendlier two-token
 * equivalent of "SAS123 TAXI STAND_1"; "SAS123 TAXI GATE B16" instead
 * addresses whichever Stand has that real Gate attached (ADR-0005), and is
 * rejected if no Stand currently has that Gate label.
 *
 * "HOLD SHORT" and "CONTINUE" toggle Hold Short / Give Way (GLOSSARY.md),
 * an orthogonal sub-state usable at any point in a departure's taxi, so
 * they take no further argument. "LINEUP" and "TAKEOFF" likewise take no
 * node argument: the destination (the Aircraft's connected runway holding
 * point / the opposite runway threshold) is derived from the Movement Area
 * Graph relative to the Aircraft's current node (see `clearance.ts`), the
 * same way a real controller doesn't need to name an obvious runway.
 *
 * Tokens are whitespace-separated and case-insensitive; callsigns and node
 * ids are normalized to uppercase since that's how both are represented in
 * engine state and the Movement Area Graph.
 */

export interface ParsedTaxiCommand {
  kind: "taxi";
  callsign: string;
  /**
   * Present when addressed directly by Movement Area Graph node id: either
   * the legacy single-token form (e.g. "TAXI STAND_1"/"TAXI A2") or the
   * two-token "STAND <n>" form (e.g. "TAXI STAND 1" -> node id "STAND_1").
   * Mutually exclusive with `destinationGateLabel`.
   */
  destinationNodeId?: string;
  /**
   * Present when addressed by Gate label instead ("TAXI GATE <label>",
   * e.g. "TAXI GATE B16"): resolved to its serving Stand's node id by
   * `clearance.ts` (ADR-0005 "Gate as optional Stand attachment" — Gate is
   * never itself a Clearance target). Mutually exclusive with
   * `destinationNodeId`.
   */
  destinationGateLabel?: string;
}

export interface ParsedHoldShortCommand {
  kind: "hold_short";
  callsign: string;
}

export interface ParsedContinueCommand {
  kind: "continue";
  callsign: string;
}

export interface ParsedLineUpCommand {
  kind: "line_up";
  callsign: string;
}

export interface ParsedTakeoffCommand {
  kind: "takeoff";
  callsign: string;
}

export interface ParsedLandCommand {
  kind: "land";
  callsign: string;
}

export interface ParseError {
  kind: "parse_error";
  reason: string;
}

export type ParsedCommand =
  | ParsedTaxiCommand
  | ParsedHoldShortCommand
  | ParsedContinueCommand
  | ParsedLineUpCommand
  | ParsedTakeoffCommand
  | ParsedLandCommand
  | ParseError;

function parseError(reason: string): ParseError {
  return { kind: "parse_error", reason };
}

export function parseCommand(raw: string): ParsedCommand {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return parseError("Empty Command");
  }

  const [callsignToken, targetToken, ...rest] = tokens;
  const callsign = callsignToken.toUpperCase();
  const target = (targetToken ?? "").toUpperCase();

  switch (target) {
    case "TAXI":
      return parseTaxi(callsign, rest);
    case "HOLD":
      return parseHoldShort(callsign, rest);
    case "CONTINUE":
      return parseNoArgCommand("continue", "CONTINUE", callsign, rest);
    case "LINEUP":
      return parseNoArgCommand("line_up", "LINEUP", callsign, rest);
    case "TAKEOFF":
      return parseNoArgCommand("takeoff", "TAKEOFF", callsign, rest);
    case "LAND":
      return parseNoArgCommand("land", "LAND", callsign, rest);
    default:
      return parseError(
        `Unknown Command Target "${targetToken ?? ""}" for "${callsign}" (expected TAXI, HOLD SHORT, CONTINUE, LINEUP, TAKEOFF, or LAND)`,
      );
  }
}

function parseTaxi(callsign: string, rest: string[]): ParsedCommand {
  if (rest.length === 0) {
    return parseError(`TAXI Command for "${callsign}" is missing a destination node id`);
  }
  if (rest.length === 1) {
    return { kind: "taxi", callsign, destinationNodeId: rest[0].toUpperCase() };
  }
  if (rest.length === 2) {
    const [addressingToken, valueToken] = rest;
    const addressing = addressingToken.toUpperCase();
    if (addressing === "STAND") {
      return { kind: "taxi", callsign, destinationNodeId: `STAND_${valueToken.toUpperCase()}` };
    }
    if (addressing === "GATE") {
      return { kind: "taxi", callsign, destinationGateLabel: valueToken.toUpperCase() };
    }
  }
  return parseError(
    `TAXI Command for "${callsign}" has unexpected extra tokens: ${rest.slice(1).join(" ")}`,
  );
}

function parseHoldShort(callsign: string, rest: string[]): ParsedCommand {
  const [shortToken, ...extra] = rest;
  if ((shortToken ?? "").toUpperCase() !== "SHORT") {
    return parseError(`HOLD Command for "${callsign}" is missing the SHORT keyword`);
  }
  if (extra.length > 0) {
    return parseError(
      `HOLD SHORT Command for "${callsign}" has unexpected extra tokens: ${extra.join(" ")}`,
    );
  }
  return { kind: "hold_short", callsign };
}

/** Parses a Command verb that takes no further argument (CONTINUE, LINEUP, TAKEOFF, LAND). */
function parseNoArgCommand(
  kind: "continue" | "line_up" | "takeoff" | "land",
  verbLabel: string,
  callsign: string,
  rest: string[],
): ParsedCommand {
  if (rest.length > 0) {
    return parseError(
      `${verbLabel} Command for "${callsign}" has unexpected extra tokens: ${rest.join(" ")}`,
    );
  }
  return { kind, callsign };
}
