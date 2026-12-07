/**
 * `generateSession`: produces the complete Flight manifest for a shift up
 * front, deterministically from `(config, seed)` (see issue #1,
 * "Implementation Decisions").
 *
 * Debug/test-only entry point: per the issue's acceptance criteria,
 * `generateSession` must never be called directly from any player-facing UI
 * control. The only player-facing way to start a Session is the
 * `startSession` wrapper (see `./start-session.ts`), which draws its own
 * fresh seed the player never sees or controls.
 */

import { mulberry32, pick, randomInt, type Random } from "./prng";
import { FLIGHTS_PER_HOUR } from "./traffic-density";
import type {
  AirlineProfile,
  Airport,
  EngineState,
  Flight,
  FlightDirection,
  SessionConfig,
} from "./engine-state";

function pickDirection(random: Random): FlightDirection {
  return random() < 0.5 ? "departure" : "arrival";
}

function pickCallsign(random: Random, airline: AirlineProfile): string {
  const number = 100 + randomInt(random, 900);
  return `${airline.callsignPrefix}${number}`;
}

function pickStartingNodeId(
  random: Random,
  airport: Airport,
  direction: FlightDirection,
): string {
  const candidates = airport.graph
    .allNodes()
    .filter((node) =>
      direction === "departure"
        ? node.kind === "stand" || node.kind === "gate"
        : node.kind === "runway_end",
    );
  if (candidates.length === 0) {
    throw new Error(
      `Airport "${airport.icao}" has no ${direction === "departure" ? "stand/gate" : "runway_end"} nodes to start a Flight from`,
    );
  }
  return pick(random, candidates).id;
}

/** Picks a stand/gate node id for an arrival Flight's destination (ticket #6). */
function pickDestinationNodeId(random: Random, airport: Airport): string {
  const candidates = airport.graph
    .allNodes()
    .filter((node) => node.kind === "stand" || node.kind === "gate");
  if (candidates.length === 0) {
    throw new Error(
      `Airport "${airport.icao}" has no stand/gate nodes to park an arrival Flight at`,
    );
  }
  return pick(random, candidates).id;
}

function generateFlight(
  random: Random,
  airport: Airport,
  index: number,
  durationMs: number,
): Flight {
  const direction = pickDirection(random);
  const airline = pick(random, airport.airlines);
  return {
    id: `FLT-${String(index + 1).padStart(3, "0")}`,
    callsign: pickCallsign(random, airline),
    airline: airline.name,
    aircraftType: pick(random, airline.aircraftTypes),
    direction,
    scheduledAppearanceMs: randomInt(random, durationMs),
    startingNodeId: pickStartingNodeId(random, airport, direction),
    destinationNodeId:
      direction === "arrival" ? pickDestinationNodeId(random, airport) : undefined,
  };
}

/**
 * Generates a complete, deterministic Session Flight manifest.
 *
 * Reachable only from debug/test tooling (see module doc comment above) —
 * do not wire this directly to any player-facing UI control.
 */
export function generateSession(
  config: SessionConfig,
  seed: number,
): EngineState {
  const random = mulberry32(seed);
  const durationMs = config.durationMinutes * 60_000;
  const flightsPerHour = FLIGHTS_PER_HOUR[config.trafficDensity];
  const flightCount = Math.round(
    flightsPerHour * (config.durationMinutes / 60),
  );

  const flights: Flight[] = [];
  for (let i = 0; i < flightCount; i++) {
    flights.push(generateFlight(random, config.airport, i, durationMs));
  }
  flights.sort((a, b) => a.scheduledAppearanceMs - b.scheduledAppearanceMs);

  return {
    airportIcao: config.airport.icao,
    seed,
    config,
    durationMs,
    elapsedMs: 0,
    flights,
    aircraft: [],
    completedFlightIds: [],
    shiftScore: 0,
    sessionEnded: false,
  };
}
