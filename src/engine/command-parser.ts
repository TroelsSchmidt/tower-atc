/**
 * The Command parser: turns the player's shorthand Command input into
 * structured intent, per docs/adr/0002-command-phraseology-split.md. This
 * is deliberately kept separate from Readback Phraseology rendering
 * (`phraseology.ts`) and from Clearance validation (`clearance.ts`) — the
 * parser only knows the shorthand grammar, never graph/Aircraft Phase
 * rules or ICAO wording.
 *
 * Shorthand grammar (ticket #4, ground movement; ticket #6 adds landing
 * clearances):
 *
 *   <CALLSIGN> TAXI <DESTINATION_NODE_ID>
 *   <CALLSIGN> LAND
 *
 * e.g. "SAS123 TAXI STAND_1" or "SAS123 TAXI A2" (a Partial Taxi Clearance
 * stopping short at an intermediate Movement Area Graph node — see
 * GLOSSARY.md "Partial Taxi Clearance"; there is no separate syntax for
 * "partial" vs. "full", only a different destination node id), or
 * "NAX456 LAND" (a landing clearance for an Aircraft on final; taxi-in
 * afterwards reuses the exact same TAXI verb above, there is no separate
 * taxi-in syntax).
 *
 * Tokens are whitespace-separated and case-insensitive; callsigns and node
 * ids are normalized to uppercase since that's how both are represented in
 * engine state and the Movement Area Graph.
 */

export interface ParsedTaxiCommand {
  kind: "taxi";
  callsign: string;
  destinationNodeId: string;
}

export interface ParsedLandCommand {
  kind: "land";
  callsign: string;
}

export interface ParseError {
  kind: "parse_error";
  reason: string;
}

export type ParsedCommand = ParsedTaxiCommand | ParsedLandCommand | ParseError;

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

  if (target === "LAND") {
    if (rest.length > 0) {
      return parseError(
        `LAND Command for "${callsign}" has unexpected extra tokens: ${rest.join(" ")}`,
      );
    }
    return { kind: "land", callsign };
  }

  if (target !== "TAXI") {
    return parseError(
      `Unknown Command Target "${targetToken ?? ""}" for "${callsign}" (expected TAXI or LAND)`,
    );
  }

  if (rest.length === 0) {
    return parseError(`TAXI Command for "${callsign}" is missing a destination node id`);
  }
  if (rest.length > 1) {
    return parseError(
      `TAXI Command for "${callsign}" has unexpected extra tokens: ${rest.slice(1).join(" ")}`,
    );
  }

  return {
    kind: "taxi",
    callsign,
    destinationNodeId: rest[0].toUpperCase(),
  };
}
