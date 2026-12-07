import { describe, expect, it } from "vitest";
import { MovementAreaGraph } from "../movement-area-graph";

describe("MovementAreaGraph", () => {
  it("stores a node and returns it by id", () => {
    const graph = new MovementAreaGraph();

    graph.addNode({ id: "STAND_1", kind: "stand", position: { x: 0, y: 0 } });

    expect(graph.getNode("STAND_1")).toEqual({
      id: "STAND_1",
      kind: "stand",
      position: { x: 0, y: 0 },
    });
  });

  it("stores an edge and returns it by id", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });
    graph.addNode({ id: "B", kind: "intersection", position: { x: 1, y: 0 } });

    graph.addEdge({ id: "A_B", kind: "taxiway", from: "A", to: "B" });

    expect(graph.getEdge("A_B")).toEqual({
      id: "A_B",
      kind: "taxiway",
      from: "A",
      to: "B",
    });
  });

  it("rejects an edge referencing a node that hasn't been added", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });

    expect(() =>
      graph.addEdge({ id: "A_B", kind: "taxiway", from: "A", to: "B" }),
    ).toThrow(/unknown "to" node "B"/);
  });

  it("lists outgoing neighbors of a node, following edge direction", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });
    graph.addNode({ id: "B", kind: "intersection", position: { x: 1, y: 0 } });
    graph.addNode({ id: "C", kind: "intersection", position: { x: 2, y: 0 } });
    graph.addEdge({
      id: "A_B",
      kind: "taxiway",
      from: "A",
      to: "B",
      oneWay: true,
    });
    graph.addEdge({ id: "B_C", kind: "taxiway", from: "B", to: "C" });

    expect(graph.neighbors("A")).toEqual(["B"]);
    expect(graph.neighbors("B").sort()).toEqual(["C"]);
    expect(graph.neighbors("C").sort()).toEqual(["B"]);
  });

  it("reports whether a path exists between two nodes", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });
    graph.addNode({ id: "B", kind: "intersection", position: { x: 1, y: 0 } });
    graph.addNode({ id: "C", kind: "intersection", position: { x: 2, y: 0 } });
    graph.addNode({
      id: "D",
      kind: "intersection",
      position: { x: 3, y: 0 },
    });
    graph.addEdge({
      id: "A_B",
      kind: "taxiway",
      from: "A",
      to: "B",
      oneWay: true,
    });
    graph.addEdge({ id: "B_C", kind: "taxiway", from: "B", to: "C" });

    expect(graph.hasPath("A", "C")).toBe(true);
    expect(graph.hasPath("C", "A")).toBe(false);
    expect(graph.hasPath("A", "D")).toBe(false);
  });

  it("finds a concrete node-id path between two connected nodes", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });
    graph.addNode({ id: "B", kind: "intersection", position: { x: 1, y: 0 } });
    graph.addNode({ id: "C", kind: "intersection", position: { x: 2, y: 0 } });
    graph.addEdge({ id: "A_B", kind: "taxiway", from: "A", to: "B" });
    graph.addEdge({ id: "B_C", kind: "taxiway", from: "B", to: "C" });

    expect(graph.findPath("A", "C")).toEqual(["A", "B", "C"]);
    graph.addNode({ id: "Z", kind: "intersection", position: { x: 9, y: 9 } });
    expect(graph.findPath("A", "Z")).toBeNull();
  });

  it("lists all nodes and all edges for rendering", () => {
    const graph = new MovementAreaGraph();
    graph.addNode({ id: "A", kind: "intersection", position: { x: 0, y: 0 } });
    graph.addNode({ id: "B", kind: "stand", position: { x: 1, y: 0 } });
    graph.addEdge({ id: "A_B", kind: "taxiway", from: "A", to: "B" });

    expect(graph.allNodes().map((n) => n.id).sort()).toEqual(["A", "B"]);
    expect(graph.allEdges().map((e) => e.id)).toEqual(["A_B"]);
  });
});
