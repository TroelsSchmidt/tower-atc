/**
 * The only player-facing way to start a Session. Internally draws its own
 * fresh seed the player never sees or controls, then delegates to
 * `generateSession` — the debug/test-only entry point (see issue #1,
 * "generateSession is debug-only").
 */

import { generateSession } from "./session";
import type { EngineState, SessionConfig } from "./engine-state";

/** Draws a seed from cryptographic entropy, falling back to Date.now()-derived entropy. */
function drawSeed(): number {
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0];
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/** Starts a new Session for `config`, generating its Flight manifest with a fresh, hidden seed. */
export function startSession(config: SessionConfig): EngineState {
  return generateSession(config, drawSeed());
}
