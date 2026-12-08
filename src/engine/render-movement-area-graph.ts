/**
 * Static renderer for a Movement Area Graph on an HTML Canvas, in a dark,
 * high-contrast theme inspired by twrctrl.com (issue #11/ticket #15).
 *
 * This module only knows about the graph's generic node/edge shapes
 * (MovementAreaGraph) — it has no ENBR-specific knowledge, so a different
 * Airport's graph can be rendered by this same code (see
 * docs/adr/0001-movement-area-graph.md). Background map features
 * (ADR-0004) are a separate, optional, purely-visual input: this module
 * composites them underneath the graph but never reads graph data out of
 * them or vice versa.
 */

import type { BackgroundMapFeature } from "./background-map-features";
import type {
  MovementAreaEdge,
  MovementAreaGraph,
  MovementAreaNode,
} from "./movement-area-graph";

const CANVAS_BACKGROUND = "#0c1620";

const EDGE_STYLES: Record<
  MovementAreaEdge["kind"],
  { color: string; width: number; dash: number[] }
> = {
  runway: { color: "#cbd5e1", width: 10, dash: [] },
  taxiway: { color: "#f2b134", width: 4, dash: [] },
};

const NODE_STYLES: Record<
  MovementAreaNode["kind"],
  { fill: string; radius: number; shape: "circle" | "square" | "diamond" }
> = {
  runway_end: { fill: "#cbd5e1", radius: 5, shape: "circle" },
  holding_point: { fill: "#ef4444", radius: 7, shape: "diamond" },
  intersection: { fill: "#64748b", radius: 4, shape: "circle" },
  stand: { fill: "#2dd4bf", radius: 8, shape: "square" },
};

/** SIZE badge fill color per inferred aerodrome reference code (`MovementAreaNode.sizeCode`). */
const SIZE_BADGE_COLORS: Record<NonNullable<MovementAreaNode["sizeCode"]>, string> = {
  C: "#a3e635",
  D: "#38bdf8",
  E: "#f97316",
};

const APRON_FEATURE_FILL = "rgba(51, 65, 85, 0.45)";
const APRON_FEATURE_STROKE = "rgba(100, 116, 139, 0.7)";

function drawBackgroundMapFeature(
  ctx: CanvasRenderingContext2D,
  feature: BackgroundMapFeature,
): void {
  if (feature.points.length < 3) return;

  ctx.save();
  ctx.fillStyle = APRON_FEATURE_FILL;
  ctx.strokeStyle = APRON_FEATURE_STROKE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(feature.points[0].x, feature.points[0].y);
  for (const point of feature.points.slice(1)) {
    ctx.lineTo(point.x, point.y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (feature.label) {
    const centroid = {
      x: feature.points.reduce((sum, p) => sum + p.x, 0) / feature.points.length,
      y: feature.points.reduce((sum, p) => sum + p.y, 0) / feature.points.length,
    };
    ctx.save();
    ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
    ctx.font = "italic 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(feature.label, centroid.x, centroid.y);
    ctx.restore();
  }
}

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

/** Draws a small "SIZE" badge (inferred aerodrome reference code) beside a stand node, per ticket #15. */
function drawSizeBadge(
  ctx: CanvasRenderingContext2D,
  node: MovementAreaNode,
  standRadius: number,
): void {
  if (!node.sizeCode) return;
  const { x, y } = node.position;
  const badgeX = x + standRadius + 6;
  const badgeY = y - standRadius - 2;
  const badgeRadius = 6;

  ctx.save();
  ctx.fillStyle = SIZE_BADGE_COLORS[node.sizeCode];
  ctx.strokeStyle = "#0c1620";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, badgeRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#0c1620";
  ctx.font = "bold 8px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(node.sizeCode, badgeX, badgeY + 0.5);
  ctx.textBaseline = "alphabetic";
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
  ctx.strokeStyle = "#0c1620";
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
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(node.label, x, y - style.radius - 4);
    ctx.restore();
  }

  // A real Gate (ADR-0005) renders as a second, visually distinct line
  // under the Stand's own number, so the two identifiers never collide.
  if (node.kind === "stand" && node.gateLabel) {
    ctx.save();
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "italic 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Gate ${node.gateLabel}`, x, y - style.radius - 16);
    ctx.restore();
  }

  if (node.kind === "stand") {
    drawSizeBadge(ctx, node, style.radius);
  }
}

/**
 * Renders `backgroundFeatures` (if any), then every edge, then every node
 * of `graph` onto `canvas`, statically — background features always sit
 * beneath the routing graph, per ADR-0004.
 */
export function renderMovementAreaGraph(
  canvas: HTMLCanvasElement,
  graph: MovementAreaGraph,
  backgroundFeatures?: readonly BackgroundMapFeature[],
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available");
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = CANVAS_BACKGROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const feature of backgroundFeatures ?? []) {
    drawBackgroundMapFeature(ctx, feature);
  }
  for (const edge of graph.allEdges()) {
    drawEdge(ctx, graph, edge);
  }
  for (const node of graph.allNodes()) {
    drawNode(ctx, node);
  }
}
