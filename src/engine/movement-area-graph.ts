/**
 * Movement Area Graph: a directed graph representing an Airport's taxiways
 * and runways as edges, and intersections, holding points, stands, and gates
 * as nodes (see docs/adr/0001-movement-area-graph.md).
 *
 * This module is airport-agnostic. Airport-specific layouts (e.g. ENBR) live
 * under src/airports/ as data built with this graph's API.
 */

export type MovementAreaNodeKind =
  | "intersection"
  | "holding_point"
  | "stand"
  | "runway_end";

export interface Position {
  x: number;
  y: number;
}

export interface MovementAreaNode {
  id: string;
  kind: MovementAreaNodeKind;
  position: Position;
  label?: string;
  /**
   * A real-world gate (jet bridge) label, when a `stand` node is served by
   * one (ADR-0005 "Gate as optional Stand attachment"): Gate is not a
   * separate Movement Area Graph node kind, since every real ENBR gate
   * sits in front of exactly one stand. Meaningless on any other node kind.
   */
  gateLabel?: string;
  /**
   * Inferred aerodrome reference code for a `stand` node (ticket #15's
   * "SIZE" badge), approximating the largest aircraft its access taxiway
   * can serve (see docs/airports/enbr-reference.md "Inferred SIZE..."
   * for the derivation and its "not authoritative per-stand" caveat).
   * Rendering-only metadata: never consulted for routing/legality.
   * Meaningless on any other node kind.
   */
  sizeCode?: "C" | "D" | "E";
}

export type MovementAreaEdgeKind = "taxiway" | "runway";

export interface MovementAreaEdge {
  id: string;
  kind: MovementAreaEdgeKind;
  from: string;
  to: string;
  /** When true, the edge may only be traversed from `from` to `to`. */
  oneWay?: boolean;
  label?: string;
}

export class MovementAreaGraph {
  private readonly nodes = new Map<string, MovementAreaNode>();
  private readonly edges = new Map<string, MovementAreaEdge>();

  addNode(node: MovementAreaNode): void {
    this.nodes.set(node.id, node);
  }

  getNode(id: string): MovementAreaNode | undefined {
    return this.nodes.get(id);
  }

  addEdge(edge: MovementAreaEdge): void {
    if (!this.nodes.has(edge.from)) {
      throw new Error(
        `Cannot add edge "${edge.id}": unknown "from" node "${edge.from}"`,
      );
    }
    if (!this.nodes.has(edge.to)) {
      throw new Error(
        `Cannot add edge "${edge.id}": unknown "to" node "${edge.to}"`,
      );
    }
    this.edges.set(edge.id, edge);
  }

  getEdge(id: string): MovementAreaEdge | undefined {
    return this.edges.get(id);
  }

  /**
   * Node ids directly reachable in one traversal step from `nodeId`,
   * honoring `oneWay` edges (traversable only `from` -> `to`).
   */
  neighbors(nodeId: string): string[] {
    const result: string[] = [];
    for (const edge of this.edges.values()) {
      if (edge.from === nodeId) {
        result.push(edge.to);
      } else if (edge.to === nodeId && !edge.oneWay) {
        result.push(edge.from);
      }
    }
    return result;
  }

  hasPath(fromId: string, toId: string): boolean {
    return this.findPath(fromId, toId) !== null;
  }

  /** Shortest node-id path (breadth-first) from `fromId` to `toId`, or null if unreachable. */
  findPath(fromId: string, toId: string): string[] | null {
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      return null;
    }
    if (fromId === toId) {
      return [fromId];
    }

    const visited = new Set<string>([fromId]);
    const queue: string[] = [fromId];
    const cameFrom = new Map<string, string>();

    while (queue.length > 0) {
      const current = queue.shift() as string;
      for (const next of this.neighbors(current)) {
        if (visited.has(next)) {
          continue;
        }
        visited.add(next);
        cameFrom.set(next, current);
        if (next === toId) {
          const path = [toId];
          let node = toId;
          while (node !== fromId) {
            node = cameFrom.get(node) as string;
            path.unshift(node);
          }
          return path;
        }
        queue.push(next);
      }
    }
    return null;
  }

  allNodes(): MovementAreaNode[] {
    return [...this.nodes.values()];
  }

  allEdges(): MovementAreaEdge[] {
    return [...this.edges.values()];
  }
}

/** The Movement Area Graph node a holding point grants (one-way) runway access to, if any. */
export function runwayEndFromHoldingPoint(
  graph: MovementAreaGraph,
  holdingPointNodeId: string,
): string | undefined {
  return graph
    .neighbors(holdingPointNodeId)
    .find((id) => graph.getNode(id)?.kind === "runway_end");
}

/** The opposite threshold of the runway edge `runwayEndNodeId` belongs to. */
export function oppositeRunwayEnd(
  graph: MovementAreaGraph,
  runwayEndNodeId: string,
): string | undefined {
  const edge = graph
    .allEdges()
    .find(
      (candidate) =>
        candidate.kind === "runway" &&
        (candidate.from === runwayEndNodeId || candidate.to === runwayEndNodeId),
    );
  if (!edge) {
    return undefined;
  }
  return edge.from === runwayEndNodeId ? edge.to : edge.from;
}
