/**
 * A small, synthetic Movement Area Graph used only by engine unit/
 * integration tests (`advance`, `clearance`, `phraseology`,
 * `submit-command`, `command-suggestions`, arrival lifecycle). Engine
 * behavior is airport-agnostic (docs/adr/0001-movement-area-graph.md), so
 * these tests intentionally don't depend on `src/airports/enbr.ts`'s real,
 * citeable ENBR data — that data is free to change (see ticket #13) without
 * forcing churn here. This fixture mirrors the shape ENBR used to have
 * before that rebuild: a short runway with a holding point at each end, a
 * 5-station parallel taxiway ("Alpha"), one cross taxiway ("Bravo") with
 * two stands (the second, `STAND_2`, has a real Gate "B2" attached, so
 * Gate-addressing/attach-detach tests have something to exercise), and
 * one more ("Delta") with two more stands.
 */

import { MovementAreaGraph } from "../movement-area-graph";
import type { Airport } from "../engine-state";
import { ENBR_AIRLINES } from "../../airports/enbr-traffic-mix";

function buildTestGraph(): MovementAreaGraph {
  const graph = new MovementAreaGraph();

  graph.addNode({ id: "RWY35", kind: "runway_end", label: "35", position: { x: 400, y: 50 } });
  graph.addNode({ id: "RWY17", kind: "runway_end", label: "17", position: { x: 400, y: 550 } });
  graph.addEdge({
    id: "RWY_17_35",
    kind: "runway",
    from: "RWY35",
    to: "RWY17",
    label: "RWY 17/35",
  });

  graph.addNode({ id: "HP35", kind: "holding_point", label: "HP35", position: { x: 320, y: 80 } });
  graph.addNode({ id: "HP17", kind: "holding_point", label: "HP17", position: { x: 320, y: 520 } });
  graph.addEdge({ id: "HP35_RWY35", kind: "taxiway", from: "HP35", to: "RWY35", oneWay: true });
  graph.addEdge({ id: "HP17_RWY17", kind: "taxiway", from: "HP17", to: "RWY17", oneWay: true });

  const alphaStations = [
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
    graph.addEdge({ id: `${from}_${to}`, kind: "taxiway", label: "Alpha", from, to });
  }
  graph.addEdge({ id: "HP35_A1", kind: "taxiway", from: "HP35", to: "A1" });
  graph.addEdge({ id: "HP17_A5", kind: "taxiway", from: "HP17", to: "A5" });

  const crossTaxiways = [
    { id: "B1", label: "Bravo", alphaStation: "A2", y: 200 },
    { id: "D1", label: "Delta", alphaStation: "A4", y: 400 },
  ];
  for (const cross of crossTaxiways) {
    graph.addNode({ id: cross.id, kind: "intersection", label: cross.id, position: { x: 200, y: cross.y } });
    graph.addEdge({
      id: `${cross.alphaStation}_${cross.id}`,
      kind: "taxiway",
      label: cross.label,
      from: cross.alphaStation,
      to: cross.id,
    });
  }

  const stands = [
    { id: "STAND_1", apronLink: "B1", y: 180 },
    { id: "STAND_2", apronLink: "B1", y: 220, gateLabel: "B2" },
    { id: "STAND_3", apronLink: "D1", y: 380 },
    { id: "STAND_4", apronLink: "D1", y: 420 },
  ];
  for (const stand of stands) {
    graph.addNode({
      id: stand.id,
      kind: "stand",
      label: `Stand ${stand.id.split("_")[1]}`,
      gateLabel: stand.gateLabel,
      position: { x: 120, y: stand.y },
    });
    graph.addEdge({ id: `${stand.apronLink}_${stand.id}`, kind: "taxiway", from: stand.apronLink, to: stand.id });
  }

  return graph;
}

/** A synthetic test-only Airport (see module doc comment). Not ENBR; don't assert real-world facts against it. */
export const testAirport: Airport = {
  icao: "TEST",
  name: "Test Airport",
  graph: buildTestGraph(),
  airlines: ENBR_AIRLINES,
};
