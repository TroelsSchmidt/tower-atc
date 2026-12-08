/**
 * Jet-bridge attach/detach animation (ticket #15): a purely-visual swing
 * from retracted to attached whenever an Aircraft's `gateAttached` flag
 * (ADR-0005) changes, drawn on top of the Movement Area Graph.
 *
 * This animation's progress is deliberately NOT part of `EngineState` (see
 * docs/adr — `EngineState` must stay a pure, serializable engine value):
 * it is transient, frame-rate-driven UI state, analogous to how
 * `audio-cues.ts` keeps sound playback outside engine state. The caller
 * (`main.ts`) feeds this animator the same scaled `deltaMs` it passes to
 * `advance`, each frame.
 */

import type { Aircraft } from "./engine-state";
import type { MovementAreaGraph, MovementAreaNode } from "./movement-area-graph";

/** Milliseconds for a jet bridge to fully swing between retracted and attached. */
const SWING_DURATION_MS = 500;

const JET_BRIDGE_COLOR = "#7dd3fc";

/**
 * Advances a single jet bridge's swing progress (0 = retracted, 1 =
 * attached) toward `target` by `deltaMs`, at a constant rate over
 * `SWING_DURATION_MS`. Pure and side-effect-free so it's testable without
 * a `CanvasRenderingContext2D`.
 */
export function stepJetBridgeProgress(
  current: number,
  target: number,
  deltaMs: number,
): number {
  const step = deltaMs / SWING_DURATION_MS;
  if (target > current) {
    return Math.min(target, current + step);
  }
  if (target < current) {
    return Math.max(target, current - step);
  }
  return current;
}

function drawJetBridge(
  ctx: CanvasRenderingContext2D,
  node: MovementAreaNode,
  progress: number,
): void {
  if (progress <= 0) return;

  // A fixed terminal-side anchor point, offset from the stand toward
  // positive x: every real gate-bearing ENBR stand's apron-access taxiway
  // node sits at a smaller x than the stand itself (west/taxiway side),
  // so the terminal building side is consistently +x in this project's
  // plan-view orientation. The bridge swings from here to the stand as it
  // attaches.
  const { x, y } = node.position;
  const anchor = { x: x + 20, y };
  const tipX = anchor.x + (x - anchor.x) * progress;
  const tipY = anchor.y + (y - anchor.y) * progress;

  ctx.save();
  ctx.strokeStyle = JET_BRIDGE_COLOR;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(anchor.x, anchor.y);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.restore();
}

export interface JetBridgeAnimator {
  /** Steps every gate-bearing stand's swing progress by `deltaMs`, then draws it. */
  render(
    ctx: CanvasRenderingContext2D,
    graph: MovementAreaGraph,
    aircraft: readonly Aircraft[],
    deltaMs: number,
  ): void;
}

/** Creates a `JetBridgeAnimator` with its own private, per-stand swing-progress state. */
export function createJetBridgeAnimator(): JetBridgeAnimator {
  const progressByStandId = new Map<string, number>();

  return {
    render(ctx, graph, aircraft, deltaMs) {
      const attachedStandIds = new Set(
        aircraft.filter((unit) => unit.gateAttached).map((unit) => unit.nodeId),
      );

      for (const node of graph.allNodes()) {
        if (node.kind !== "stand" || !node.gateLabel) continue;
        const target = attachedStandIds.has(node.id) ? 1 : 0;
        const current = progressByStandId.get(node.id) ?? 0;
        const next = stepJetBridgeProgress(current, target, deltaMs);
        progressByStandId.set(node.id, next);
        drawJetBridge(ctx, node, next);
      }
    },
  };
}
