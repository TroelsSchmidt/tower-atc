import { describe, expect, it } from "vitest";
import { generateSession } from "../session";
import { enbr } from "../../airports/enbr";
import type { SessionConfig } from "../engine-state";

function config(overrides: Partial<SessionConfig> = {}): SessionConfig {
  return {
    airport: enbr,
    durationMinutes: 60,
    trafficDensity: "normal",
    ...overrides,
  };
}

describe("generateSession", () => {
  it("is deterministic for a given (config, seed)", () => {
    const a = generateSession(config(), 42);
    const b = generateSession(config(), 42);

    expect(b).toEqual(a);
  });

  it("produces a different manifest for a different seed", () => {
    const a = generateSession(config(), 1);
    const b = generateSession(config(), 2);

    expect(a.flights).not.toEqual(b.flights);
  });

  it("produces the complete Flight manifest up front with required fields", () => {
    const state = generateSession(config({ durationMinutes: 60 }), 7);

    expect(state.flights.length).toBeGreaterThan(0);
    expect(state.aircraft).toEqual([]);
    expect(state.elapsedMs).toBe(0);
    expect(state.durationMs).toBe(60 * 60_000);
    expect(state.sessionEnded).toBe(false);

    for (const flight of state.flights) {
      expect(flight.id).toEqual(expect.any(String));
      expect(flight.callsign).toEqual(expect.any(String));
      expect(flight.airline).toEqual(expect.any(String));
      expect(flight.aircraftType).toEqual(expect.any(String));
      expect(["departure", "arrival"]).toContain(flight.direction);
      expect(flight.scheduledAppearanceMs).toBeGreaterThanOrEqual(0);
      expect(flight.scheduledAppearanceMs).toBeLessThan(state.durationMs);

      const node = enbr.graph.getNode(flight.startingNodeId);
      expect(node).toBeDefined();
      if (flight.direction === "departure") {
        expect(["stand", "gate"]).toContain(node?.kind);
      } else {
        expect(node?.kind).toBe("runway_end");
      }
    }
  });

  it("sorts the Flight manifest by scheduled appearance time", () => {
    const state = generateSession(config(), 99);
    const times = state.flights.map((flight) => flight.scheduledAppearanceMs);
    const sorted = [...times].sort((a, b) => a - b);

    expect(times).toEqual(sorted);
  });

  it("produces more Flights for busier Traffic Density presets, for the same duration", () => {
    const quiet = generateSession(config({ trafficDensity: "quiet" }), 5);
    const normal = generateSession(config({ trafficDensity: "normal" }), 5);
    const busy = generateSession(config({ trafficDensity: "busy" }), 5);
    const rush = generateSession(config({ trafficDensity: "rush" }), 5);

    expect(quiet.flights.length).toBeLessThan(normal.flights.length);
    expect(normal.flights.length).toBeLessThan(busy.flights.length);
    expect(busy.flights.length).toBeLessThan(rush.flights.length);
  });
});
