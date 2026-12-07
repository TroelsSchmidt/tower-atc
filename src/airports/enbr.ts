/**
 * ENBR (Bergen Flesland) Movement Area Graph.
 *
 * This is the only ENBR-specific data referenced by the renderer (see
 * docs/adr/0001-movement-area-graph.md). The layout is a reasonable
 * approximation of ENBR's real taxiway/apron geometry, not a surveyed
 * reproduction: single runway 17/35, a parallel taxiway ("Alpha") running
 * its full length, holding points at each threshold, cross taxiways
 * ("Bravo"/"Charlie"/"Delta") linking Alpha to the apron, and a handful of
 * stands/gates.
 *
 * Positions are plan-view coordinates in an arbitrary 800x600 unit canvas,
 * oriented with the runway roughly north-south (matching ENBR's real 17/35
 * orientation) and the apron to the west.
 */

import { MovementAreaGraph } from "../engine/movement-area-graph";
import type { Airport } from "../engine/engine-state";
import { ENBR_AIRLINES } from "./enbr-traffic-mix";

function buildEnbrGraph(): MovementAreaGraph {
  const graph = new MovementAreaGraph();

  // Runway 17/35 ends.
  graph.addNode({
    id: "RWY35",
    kind: "runway_end",
    label: "35",
    position: { x: 400, y: 50 },
  });
  graph.addNode({
    id: "RWY17",
    kind: "runway_end",
    label: "17",
    position: { x: 400, y: 550 },
  });
  graph.addEdge({
    id: "RWY_17_35",
    kind: "runway",
    from: "RWY35",
    to: "RWY17",
    label: "RWY 17/35",
  });

  // Holding points at each threshold.
  graph.addNode({
    id: "HP35",
    kind: "holding_point",
    label: "HP35",
    position: { x: 320, y: 80 },
  });
  graph.addNode({
    id: "HP17",
    kind: "holding_point",
    label: "HP17",
    position: { x: 320, y: 520 },
  });
  // Holding points only grant entry onto the runway (one-way), never a route
  // through it back onto the taxiway.
  graph.addEdge({
    id: "HP35_RWY35",
    kind: "taxiway",
    from: "HP35",
    to: "RWY35",
    oneWay: true,
  });
  graph.addEdge({
    id: "HP17_RWY17",
    kind: "taxiway",
    from: "HP17",
    to: "RWY17",
    oneWay: true,
  });

  // Parallel taxiway "Alpha", running the length of the runway.
  const alphaStations: Array<{ id: string; y: number }> = [
    { id: "A1", y: 80 },
    { id: "A2", y: 200 },
    { id: "A3", y: 300 },
    { id: "A4", y: 400 },
    { id: "A5", y: 520 },
  ];
  for (const station of alphaStations) {
    graph.addNode({
      id: station.id,
      kind: "intersection",
      label: station.id,
      position: { x: 300, y: station.y },
    });
  }
  for (let i = 0; i < alphaStations.length - 1; i++) {
    const from = alphaStations[i].id;
    const to = alphaStations[i + 1].id;
    graph.addEdge({
      id: `${from}_${to}`,
      kind: "taxiway",
      label: "Alpha",
      from,
      to,
    });
  }
  graph.addEdge({ id: "HP35_A1", kind: "taxiway", from: "HP35", to: "A1" });
  graph.addEdge({ id: "HP17_A5", kind: "taxiway", from: "HP17", to: "A5" });

  // Cross taxiways linking Alpha to the apron.
  const crossTaxiways: Array<{
    id: string;
    label: string;
    alphaStation: string;
    y: number;
  }> = [
    { id: "B1", label: "Bravo", alphaStation: "A2", y: 200 },
    { id: "C1", label: "Charlie", alphaStation: "A3", y: 300 },
    { id: "D1", label: "Delta", alphaStation: "A4", y: 400 },
  ];
  for (const cross of crossTaxiways) {
    graph.addNode({
      id: cross.id,
      kind: "intersection",
      label: cross.id,
      position: { x: 200, y: cross.y },
    });
    graph.addEdge({
      id: `${cross.alphaStation}_${cross.id}`,
      kind: "taxiway",
      label: cross.label,
      from: cross.alphaStation,
      to: cross.id,
    });
  }

  // Apron stands and gates.
  const apronSpots: Array<{
    id: string;
    kind: "stand" | "gate";
    label: string;
    apronLink: string;
    position: { x: number; y: number };
  }> = [
    {
      id: "STAND_1",
      kind: "stand",
      label: "Stand 1",
      apronLink: "B1",
      position: { x: 120, y: 180 },
    },
    {
      id: "STAND_2",
      kind: "stand",
      label: "Stand 2",
      apronLink: "B1",
      position: { x: 120, y: 220 },
    },
    {
      id: "GATE_1",
      kind: "gate",
      label: "Gate 1",
      apronLink: "C1",
      position: { x: 120, y: 280 },
    },
    {
      id: "GATE_2",
      kind: "gate",
      label: "Gate 2",
      apronLink: "C1",
      position: { x: 120, y: 320 },
    },
    {
      id: "STAND_3",
      kind: "stand",
      label: "Stand 3",
      apronLink: "D1",
      position: { x: 120, y: 380 },
    },
    {
      id: "STAND_4",
      kind: "stand",
      label: "Stand 4",
      apronLink: "D1",
      position: { x: 120, y: 420 },
    },
  ];
  for (const spot of apronSpots) {
    graph.addNode({
      id: spot.id,
      kind: spot.kind,
      label: spot.label,
      position: spot.position,
    });
    graph.addEdge({
      id: `${spot.apronLink}_${spot.id}`,
      kind: "taxiway",
      from: spot.apronLink,
      to: spot.id,
    });
  }

  return graph;
}

export const enbr: Airport = {
  icao: "ENBR",
  name: "Bergen Flesland",
  graph: buildEnbrGraph(),
  airlines: ENBR_AIRLINES,
};
