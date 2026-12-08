/**
 * ENBR (Bergen Flesland) Movement Area Graph.
 *
 * This is the only ENBR-specific data referenced by the renderer (see
 * docs/adr/0001-movement-area-graph.md). Unlike the original placeholder
 * layout, every node id, label, and position below is derived from real
 * OpenStreetMap aeroway data for ENBR (see docs/airports/enbr-reference.md
 * for the full citation list, Avinor AIP cross-references, and the
 * Overpass query used to reproduce the source extract): runway 17/35's
 * real threshold coordinates, the real "Y" parallel taxiway and its A1-A9
 * stations, the real lettered apron taxiways/taxilanes (B, C, D, E, F, G,
 * H, J, M, N, R, U, W), and real stand numbering (with real numbering
 * gaps, e.g. no stand 30/44/45) across the Terminal Apron, Apron N, and
 * Remote Apron S.
 *
 * Simplifications (see docs/airports/enbr-reference.md "Known gaps and
 * modeling simplifications" for the full rationale):
 *  - Of the real A1-A9 connectors, only A3 and A7 are modeled as holding
 *    points (`HP_A3`/`HP_A7`), because OSM only records those two as
 *    physically touching the runway 17/35 pavement; A1-A2, A4-A6, and
 *    A8-A9 are plain intersection waypoints along "Y".
 *  - Each lettered apron taxiway/taxilane is a single apron-access node
 *    (at its real centroid) rather than every individual real pavement
 *    segment, and each routable stand connects to its nearest such node
 *    by one edge rather than its exact real taxilane path.
 *  - Only stands in the Terminal Apron (15-20, 23-32), Apron N (41-48),
 *    and Remote Apron S (1-11) are modeled as routable `stand` nodes.
 *    Heli Apron, business-jet stands, and de-ice pads are real but are
 *    intentionally left out of the routable graph (background-only,
 *    rendered by ticket #15's map feature layer instead).
 *  - A real gate (jet bridge) is modeled as an optional `gateLabel` on its
 *    serving stand node (ADR-0005), not as a separate graph node/kind.
 *    Only stands with a real OSM `gate` feature nearest to them get one.
 *
 * Positions are plan-view pixel coordinates, derived by an equirectangular
 * projection of real WGS84 lat/lon (centered near 60.295N 5.222E, 0.3
 * px/meter, north = smaller y) onto a canvas oriented with the runway
 * running roughly north-south and the apron to the east, matching ENBR's
 * real geography.
 */

import { MovementAreaGraph } from "../engine/movement-area-graph";
import type { Airport } from "../engine/engine-state";
import { ENBR_AIRLINES } from "./enbr-traffic-mix";

/** A real "Y" parallel-taxiway waypoint. Only A3 and A7 also get a holding point (see module doc comment). */
const Y_CHAIN: Array<{ id: string; x: number; y: number }> = [
  { id: "A1", x: 111, y: 64 },
  { id: "A2", x: 128, y: 133 },
  { id: "A3", x: 150, y: 266 },
  { id: "A4", x: 168, y: 375 },
  { id: "A5", x: 186, y: 485 },
  { id: "A6", x: 212, y: 642 },
  { id: "A7", x: 226, y: 725 },
  { id: "A8", x: 248, y: 855 },
  { id: "A9", x: 257, y: 925 },
];

/** Real lettered apron taxiways/taxilanes, each represented as one apron-access node at its real centroid, attached to its nearest real "Y" station. */
const APRON_ACCESS: Array<{ letter: string; x: number; y: number; attachTo: string }> = [
  { letter: "B", x: 224, y: 348, attachTo: "A4" },
  { letter: "C", x: 196, y: 484, attachTo: "A5" },
  { letter: "D", x: 215, y: 591, attachTo: "A6" },
  { letter: "E", x: 222, y: 640, attachTo: "A6" },
  { letter: "F", x: 230, y: 684, attachTo: "A6" },
  { letter: "G", x: 236, y: 723, attachTo: "A7" },
  { letter: "H", x: 255, y: 851, attachTo: "A8" },
  { letter: "J", x: 213, y: 433, attachTo: "A5" },
  { letter: "M", x: 257, y: 714, attachTo: "A7" },
  { letter: "N", x: 254, y: 730, attachTo: "A7" },
  { letter: "R", x: 289, y: 723, attachTo: "A7" },
  { letter: "U", x: 228, y: 377, attachTo: "A4" },
  { letter: "W", x: 214, y: 531, attachTo: "A5" },
];

/** Real routable stands, each connected to its nearest apron-access taxiway letter. `gateLabel` is set only where a real OSM gate (jet bridge) is nearest to that stand. */
const STANDS: Array<{ ref: string; x: number; y: number; letter: string; gateLabel?: string }> = [
  // Remote Apron S (1-11): no jet bridges, bus/stairs boarding.
  { ref: "1", x: 277, y: 865, letter: "H" },
  { ref: "2", x: 282, y: 845, letter: "H" },
  { ref: "3", x: 282, y: 830, letter: "H" },
  { ref: "4", x: 279, y: 817, letter: "H" },
  { ref: "5", x: 279, y: 803, letter: "H" },
  { ref: "6", x: 280, y: 789, letter: "N" },
  { ref: "7", x: 277, y: 775, letter: "N" },
  { ref: "8", x: 279, y: 762, letter: "R" },
  { ref: "9", x: 271, y: 750, letter: "N" },
  { ref: "10", x: 275, y: 744, letter: "R" },
  { ref: "11", x: 269, y: 740, letter: "N" },
  // Terminal Apron (15-20, 23-32; 30 is a real numbering gap).
  { ref: "15", x: 314, y: 746, letter: "R" },
  { ref: "16", x: 316, y: 732, letter: "R" },
  { ref: "17", x: 313, y: 719, letter: "R", gateLabel: "B16" },
  { ref: "18", x: 309, y: 706, letter: "R" },
  { ref: "19", x: 311, y: 692, letter: "R", gateLabel: "B18" },
  { ref: "20", x: 312, y: 678, letter: "R", gateLabel: "B20" },
  { ref: "23", x: 282, y: 678, letter: "M", gateLabel: "E23" },
  { ref: "24", x: 270, y: 673, letter: "F", gateLabel: "E24" },
  { ref: "25", x: 263, y: 663, letter: "F", gateLabel: "E25" },
  { ref: "26", x: 260, y: 653, letter: "E", gateLabel: "F26" },
  { ref: "27", x: 260, y: 641, letter: "E", gateLabel: "E27" },
  { ref: "28", x: 265, y: 630, letter: "E" },
  { ref: "29", x: 275, y: 625, letter: "E", gateLabel: "D29" },
  { ref: "31", x: 287, y: 623, letter: "E", gateLabel: "E31" },
  { ref: "32", x: 298, y: 626, letter: "E", gateLabel: "D32" },
  // Apron N (41-48; 44 and 45 are real numbering gaps).
  { ref: "41", x: 313, y: 589, letter: "D" },
  { ref: "42", x: 304, y: 580, letter: "D" },
  { ref: "43", x: 289, y: 584, letter: "D" },
  { ref: "46", x: 276, y: 585, letter: "D" },
  { ref: "47", x: 260, y: 588, letter: "D" },
  { ref: "48", x: 247, y: 590, letter: "D" },
];

function buildEnbrGraph(): MovementAreaGraph {
  const graph = new MovementAreaGraph();

  // Runway 17/35: real thresholds (OSM way ref "17/35").
  graph.addNode({
    id: "RWY35",
    kind: "runway_end",
    label: "35",
    position: { x: 62, y: 62 },
  });
  graph.addNode({
    id: "RWY17",
    kind: "runway_end",
    label: "17",
    position: { x: 210, y: 946 },
  });
  graph.addEdge({
    id: "RWY_17_35",
    kind: "runway",
    from: "RWY35",
    to: "RWY17",
    label: "RWY 17/35",
  });

  // Holding points at the two real A-connectors that OSM records as
  // touching the runway pavement: A3 (north, grants RWY35) and A7 (south,
  // grants RWY17). Entry onto the runway is one-way, as with the
  // placeholder layout this replaces.
  graph.addNode({
    id: "HP_A3",
    kind: "holding_point",
    label: "A3",
    position: { x: 95, y: 258 },
  });
  graph.addNode({
    id: "HP_A7",
    kind: "holding_point",
    label: "A7",
    position: { x: 177, y: 747 },
  });
  graph.addEdge({
    id: "HP_A3_RWY35",
    kind: "taxiway",
    from: "HP_A3",
    to: "RWY35",
    oneWay: true,
  });
  graph.addEdge({
    id: "HP_A7_RWY17",
    kind: "taxiway",
    from: "HP_A7",
    to: "RWY17",
    oneWay: true,
  });

  // The real "Y" parallel taxiway, running the length of the runway.
  for (const station of Y_CHAIN) {
    graph.addNode({
      id: station.id,
      kind: "intersection",
      label: station.id,
      position: { x: station.x, y: station.y },
    });
  }
  for (let i = 0; i < Y_CHAIN.length - 1; i++) {
    const from = Y_CHAIN[i].id;
    const to = Y_CHAIN[i + 1].id;
    graph.addEdge({ id: `${from}_${to}`, kind: "taxiway", label: "Y", from, to });
  }
  graph.addEdge({ id: "A3_HP_A3", kind: "taxiway", label: "A3", from: "A3", to: "HP_A3" });
  graph.addEdge({ id: "A7_HP_A7", kind: "taxiway", label: "A7", from: "A7", to: "HP_A7" });

  // Real lettered apron taxiways/taxilanes, each attached to the "Y" chain.
  for (const access of APRON_ACCESS) {
    const id = `TWY_${access.letter}`;
    graph.addNode({
      id,
      kind: "intersection",
      label: access.letter,
      position: { x: access.x, y: access.y },
    });
    graph.addEdge({
      id: `${access.attachTo}_${id}`,
      kind: "taxiway",
      label: access.letter,
      from: access.attachTo,
      to: id,
    });
  }

  // Real routable stands, each linked to its nearest apron-access node.
  for (const stand of STANDS) {
    const id = `STAND_${stand.ref}`;
    graph.addNode({
      id,
      kind: "stand",
      label: stand.ref,
      gateLabel: stand.gateLabel,
      position: { x: stand.x, y: stand.y },
    });
    graph.addEdge({
      id: `TWY_${stand.letter}_${id}`,
      kind: "taxiway",
      from: `TWY_${stand.letter}`,
      to: id,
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
