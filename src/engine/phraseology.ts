/**
 * Readback Phraseology rendering: turns an accepted Clearance into
 * realistic ICAO-style ground-control text, kept as a separate step from
 * Command parsing/validation per docs/adr/0002-command-phraseology-split.md.
 * This module never inspects the raw Command tokens — only the resulting
 * Clearance and Movement Area Graph.
 */

import type { MovementAreaGraph, MovementAreaNode } from "./movement-area-graph";
import type { Clearance } from "./engine-state";

function describeNode(node: MovementAreaNode): string {
  const name = node.label ?? node.id;
  switch (node.kind) {
    case "stand":
      return node.gateLabel ? `stand ${name}, gate ${node.gateLabel}` : `stand ${name}`;
    case "holding_point":
      return `holding point ${name}`;
    case "runway_end":
      return `runway ${name}`;
    default:
      return name;
  }
}

/** Finds the edge connecting adjacent Path nodes `a` -> `b`, honoring the same direction rules as `graph.neighbors`. */
function findEdgeLabel(
  graph: MovementAreaGraph,
  a: string,
  b: string,
): string | undefined {
  for (const edge of graph.allEdges()) {
    const forward = edge.from === a && edge.to === b;
    const backward = edge.to === a && edge.from === b && !edge.oneWay;
    if (forward || backward) {
      return edge.label;
    }
  }
  return undefined;
}

/**
 * Describes a Path's route as its named taxiway/runway segments, in
 * traversal order, collapsing consecutive repeats of the same name (e.g.
 * several Alpha stations in a row become one "Alpha" mention). Edges with
 * no label (e.g. short apron spurs) are omitted — real-world readbacks
 * don't call out every unnamed link, only the named taxiways.
 */
function describeRoute(graph: MovementAreaGraph, path: readonly string[]): string {
  const labels: string[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const label = findEdgeLabel(graph, path[i], path[i + 1]);
    if (label && labels.at(-1) !== label) {
      labels.push(label);
    }
  }
  return labels.join(", ");
}

/** Renders the Readback Phraseology for an accepted taxi Clearance. */
export function renderTaxiReadback(
  callsign: string,
  graph: MovementAreaGraph,
  clearance: Clearance,
): string {
  const destinationId = clearance.path.at(-1) as string;
  const destinationNode = graph.getNode(destinationId);
  const destination = destinationNode ? describeNode(destinationNode) : destinationId;
  const route = describeRoute(graph, clearance.path);

  return route
    ? `${callsign}, taxi to ${destination} via ${route}.`
    : `${callsign}, taxi to ${destination}.`;
}

/** Renders the Readback Phraseology for an accepted HOLD SHORT Command. */
export function renderHoldShortReadback(callsign: string): string {
  return `${callsign}, hold short.`;
}

/** Renders the Readback Phraseology for an accepted CONTINUE Command (releasing Hold Short / Give Way). */
export function renderContinueReadback(callsign: string): string {
  return `${callsign}, continue taxi.`;
}

/** Renders the Readback Phraseology for an accepted line-up Clearance. */
export function renderLineUpReadback(
  callsign: string,
  graph: MovementAreaGraph,
  clearance: Clearance,
): string {
  const runwayId = clearance.path.at(-1) as string;
  const runwayNode = graph.getNode(runwayId);
  const runway = runwayNode?.label ?? runwayId;
  return `${callsign}, line up runway ${runway}.`;
}

/** Renders the Readback Phraseology for an immediate takeoff Clearance (Aircraft already lined up). */
export function renderTakeoffReadback(
  callsign: string,
  graph: MovementAreaGraph,
  clearance: Clearance,
): string {
  const runwayId = clearance.path[0];
  const runwayNode = graph.getNode(runwayId);
  const runway = runwayNode?.label ?? runwayId;
  return `${callsign}, cleared for takeoff runway ${runway}.`;
}

/**
 * Renders the Readback Phraseology for an Anticipatory takeoff Clearance
 * (ADR-0003): issued while the Aircraft is still taxiing, before its
 * eventual runway holding point (and so its runway) is fixed.
 */
export function renderAnticipatedTakeoffReadback(callsign: string): string {
  return `${callsign}, after reaching the holding point, cleared for takeoff.`;
}

/** Renders the Readback Phraseology for an accepted landing clearance (ticket #6). */
export function renderLandingReadback(callsign: string): string {
  return `${callsign}, cleared to land.`;
}
