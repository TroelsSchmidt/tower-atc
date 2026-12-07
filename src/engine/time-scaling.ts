/**
 * Pure helper for the host loop's simulated-clock speed control (issue #9,
 * part of #1 "Time control"). `advance` itself stays multiplier-agnostic —
 * it only ever receives a `deltaMs` of simulated time (see
 * `src/engine/advance.ts` doc comment) — so the player-selected speed
 * multiplier is applied here, in the host loop, before calling `advance`.
 */

/** Speed multipliers the Controller can select for the simulated clock. */
export const SPEED_MULTIPLIERS = [1, 4, 10] as const;

export type SpeedMultiplier = (typeof SPEED_MULTIPLIERS)[number];

/**
 * Scales a real elapsed-time delta (ms, as measured by the host loop) by
 * the selected speed multiplier into the simulated-time delta to pass to
 * `advance`. A negative real delta (e.g. a clock glitch) never produces a
 * negative simulated delta.
 */
export function scaleDelta(realDeltaMs: number, multiplier: number): number {
  if (realDeltaMs <= 0) return 0;
  return realDeltaMs * multiplier;
}
