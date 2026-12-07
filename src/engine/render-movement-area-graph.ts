/**
 * Static renderer for a Movement Area Graph on an HTML Canvas.
 *
 * This module only knows about the graph's generic node/edge shapes
 * (MovementAreaGraph) — it has no ENBR-specific knowledge, so a different
 * Airport's graph can be rendered by this same code (see
 * docs/adr/0001-movement-area-graph.md).
 */

import type {
  MovementAreaEdge,
  MovementAreaGraph,
  MovementAreaNode,
} from "./movement-area-graph";

const EDGE_STYLES: Record<
  MovementAreaEdge["kind"],
  { color: string; width: number; dash: number[] }
> = {
  runway: { color: "#2b2d42", width: 10, dash: [] },
  taxiway: { color: "#f2b134", width: 4, dash: [] },
};

const NODE_STYLES: Record<
  MovementAreaNode["kind"],
  { fill: string; radius: number; shape: "circle" | "square" | "diamond" }
> = {
  runway_end: { fill: "#2b2d42", radius: 5, shape: "circle" },
  holding_point: { fill: "#d7263d", radius: 7, shape: "diamond" },
  intersection: { fill: "#8d99ae", radius: 4, shape: "circle" },
  stand: { fill: "#1b998b", radius: 8, shape: "square" },
  gate: { fill: "#3a86ff", radius: 8, shape: "square" },
};

function drawEdge(
  ctx: CanvasRenderingContext2D,
  graph: MovementAreaGraph,
  edge: MovementAreaEdge,
): void {
  const from = graph.getNode(edge.from);
  const to = graph.getNode(edge.to);
  if (!from || !to) return;

  const style = EDGE_STYLES[edge.kind];
  ctx.save();
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  ctx.setLineDash(style.dash);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(from.position.x, from.position.y);
  ctx.lineTo(to.position.x, to.position.y);
  ctx.stroke();
  ctx.restore();
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: MovementAreaNode,
): void {
  const style = NODE_STYLES[node.kind];
  const { x, y } = node.position;

  ctx.save();
  ctx.fillStyle = style.fill;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;

  switch (style.shape) {
    case "circle":
      ctx.beginPath();
      ctx.arc(x, y, style.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "square":
      ctx.fillRect(
        x - style.radius,
        y - style.radius,
        style.radius * 2,
        style.radius * 2,
      );
      ctx.strokeRect(
        x - style.radius,
        y - style.radius,
        style.radius * 2,
        style.radius * 2,
      );
      break;
    case "diamond":
      ctx.beginPath();
      ctx.moveTo(x, y - style.radius);
      ctx.lineTo(x + style.radius, y);
      ctx.lineTo(x, y + style.radius);
      ctx.lineTo(x - style.radius, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
  }
  ctx.restore();

  if (node.label) {
    ctx.save();
    ctx.fillStyle = "#2b2d42";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(node.label, x, y - style.radius - 4);
    ctx.restore();
  }
}

/** Renders every edge then every node of `graph` onto `canvas`, statically. */
export function renderMovementAreaGraph(
  canvas: HTMLCanvasElement,
  graph: MovementAreaGraph,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available");
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e9ecef";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const edge of graph.allEdges()) {
    drawEdge(ctx, graph, edge);
  }
  for (const node of graph.allNodes()) {
    drawNode(ctx, node);
  }
}
