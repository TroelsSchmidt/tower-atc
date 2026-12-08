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

  it("models exactly the two real A3/A7 connectors as holding points, and some stands with a real gate attachment", () => {
    const nodes = enbr.graph.allNodes();
    const holdingPoints = nodes.filter((node) => node.kind === "holding_point");
    const stands = nodes.filter((node) => node.kind === "stand");

    expect(holdingPoints.map((node) => node.id).sort()).toEqual(["HP_A3", "HP_A7"]);
    expect(stands.length).toBeGreaterThan(0);
    expect(stands.some((node) => node.gateLabel !== undefined)).toBe(true);
  });

  it("connects every stand to the runway via a taxi route, through its real nearest holding point", () => {
    for (const stand of enbr.graph.allNodes().filter((node) => node.kind === "stand")) {
      expect(enbr.graph.hasPath(stand.id, "HP_A3")).toBe(true);
      expect(enbr.graph.hasPath(stand.id, "HP_A7")).toBe(true);
    }
    expect(enbr.graph.hasPath("HP_A3", "RWY35")).toBe(true);
    expect(enbr.graph.hasPath("HP_A7", "RWY17")).toBe(true);
  });

  it("excludes the real numbering gaps (30, 44, 45) from routable stands", () => {
    const standLabels = enbr.graph
      .allNodes()
      .filter((node) => node.kind === "stand")
      .map((node) => node.label);

    expect(standLabels).not.toContain("30");
    expect(standLabels).not.toContain("44");
    expect(standLabels).not.toContain("45");
  });
});
