/**
 * Reasonable-starting-point ENBR traffic mix (airline/aircraft-type
 * combinations), per issue #1's "Further Notes": partially estimated, to be
 * refined against primary sources later. Good enough to make generated
 * Flights feel authentic for this slice. This is Airport-specific data
 * consumed generically by the engine's `generateSession` (see ADR-0001).
 */

import type { AirlineProfile } from "../engine/engine-state";

export const ENBR_AIRLINES: readonly AirlineProfile[] = [
  {
    name: "Scandinavian Airlines",
    callsignPrefix: "SAS",
    aircraftTypes: ["A320", "A319", "B737"],
  },
  {
    name: "Norwegian Air Shuttle",
    callsignPrefix: "NAX",
    aircraftTypes: ["B738", "B737"],
  },
  {
    name: "Widerøe",
    callsignPrefix: "WIF",
    aircraftTypes: ["DH8D"],
  },
  {
    name: "KLM Royal Dutch Airlines",
    callsignPrefix: "KLM",
    aircraftTypes: ["E190", "B737"],
  },
];
