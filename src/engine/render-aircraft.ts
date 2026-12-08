/**
 * Static renderer for Aircraft on top of a Movement Area Graph. Draws each
 * appeared Aircraft at its current node with a placeholder Aircraft Phase
 * label (see issue #3: "each showing a placeholder/basic current Aircraft
 * Phase indicator").
 */

import type { Aircraft, Flight } from "./engine-state";
import type { MovementAreaGraph } from "./movement-area-graph";

export function renderAircraft(
  ctx: CanvasRenderingContext2D,
  graph: MovementAreaGraph,
  aircraft: readonly Aircraft[],
  flights: readonly Flight[],
): void {
  const flightById = new Map(flights.map((flight) => [flight.id, flight]));

  for (const unit of aircraft) {
    const node = graph.getNode(unit.nodeId);
    if (!node) {
      continue;
    }
    const flight = flightById.get(unit.flightId);
    const { x, y } = node.position;

    ctx.save();
    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "#0c1620";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const label = flight
      ? `${flight.callsign} · ${unit.phase}`
      : unit.phase;
    ctx.fillStyle = "#ffffff";
    ctx.font = "10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x, y + 20);
    ctx.restore();
  }
}
