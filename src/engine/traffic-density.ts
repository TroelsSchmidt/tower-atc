/**
 * Traffic Density: a named preset chosen at Session setup that controls how
 * many Flights are generated per hour (see GLOSSARY.md "Traffic Density").
 */

export type TrafficDensity = "quiet" | "normal" | "busy" | "rush";

export const TRAFFIC_DENSITY_PRESETS: readonly TrafficDensity[] = [
  "quiet",
  "normal",
  "busy",
  "rush",
];

/** Flights-per-hour rate used by `generateSession` for each preset. */
export const FLIGHTS_PER_HOUR: Readonly<Record<TrafficDensity, number>> = {
  quiet: 4,
  normal: 10,
  busy: 18,
  rush: 28,
};
