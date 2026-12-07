import { describe, expect, it } from "vitest";
import { enbr } from "../enbr";

describe("ENBR airport data", () => {
  it("identifies the airport", () => {
    expect(enbr.icao).toBe("ENBR");
    expect(enbr.name).toBe("Bergen Flesland");
  });

  it("models runway 17/35 as a runway edge between two runway-end nodes", () => {
    const runwayEdges = enbr.graph
      .allEdges()
      .filter((edge) => edge.kind === "runway");

    expect(runwayEdges).toHaveLength(1);
    const [runway] = runwayEdges;
    const fromNode = enbr.graph.getNode(runway.from);
    const toNode = enbr.graph.getNode(runway.to);
    expect(fromNode?.kind).toBe("runway_end");
    expect(toNode?.kind).toBe("runway_end");
    expect([fromNode?.label, toNode?.label].sort()).toEqual(["17", "35"]);
  });

  it("includes holding points, stands, and gates as nodes", () => {
    const kinds = enbr.graph.allNodes().map((node) => node.kind);

    expect(kinds.filter((kind) => kind === "holding_point")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "stand").length).toBeGreaterThan(
      0,
    );
    expect(kinds.filter((kind) => kind === "gate").length).toBeGreaterThan(0);
  });

  it("connects every stand and gate to the runway via a taxi route", () => {
    const stops = enbr.graph
      .allNodes()
      .filter((node) => node.kind === "stand" || node.kind === "gate");

    for (const stop of stops) {
      expect(enbr.graph.hasPath(stop.id, "HP17")).toBe(true);
      expect(enbr.graph.hasPath(stop.id, "HP35")).toBe(true);
    }
    expect(enbr.graph.hasPath("HP35", "RWY35")).toBe(true);
    expect(enbr.graph.hasPath("HP17", "RWY17")).toBe(true);
  });
});
