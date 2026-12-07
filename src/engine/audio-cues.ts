/**
 * Minimal UI sound effects (issue #9, "Audio" decision in issue #1):
 * command accepted, command rejected, Clearance issued — small Web Audio
 * API oscillator beeps, no external audio assets. Aircraft/ambient audio
 * is explicitly out of scope; nothing here plays continuously or
 * per-aircraft.
 */

type BeepKind = "accepted" | "rejected" | "clearance";

const BEEP_FREQUENCY_HZ: Record<BeepKind, number> = {
  // A short, higher-pitched beep for a successful outcome, a lower/buzzier
  // one for rejection, and a two-tone chime for a Clearance being issued.
  accepted: 880,
  rejected: 220,
  clearance: 660,
};

const BEEP_DURATION_SECONDS = 0.12;

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioContextCtor();
  }
  return sharedAudioContext;
}

function beep(frequencyHz: number): void {
  const context = getAudioContext();
  if (!context) return;

  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = frequencyHz;
  gain.gain.value = 0.1;

  oscillator.connect(gain);
  gain.connect(context.destination);

  const startTime = context.currentTime;
  oscillator.start(startTime);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    startTime + BEEP_DURATION_SECONDS,
  );
  oscillator.stop(startTime + BEEP_DURATION_SECONDS);
}

/** Plays the UI cue for a Command the engine accepted. */
export function playCommandAcceptedSound(): void {
  beep(BEEP_FREQUENCY_HZ.accepted);
}

/** Plays the UI cue for a Command the engine rejected. */
export function playCommandRejectedSound(): void {
  beep(BEEP_FREQUENCY_HZ.rejected);
}

/** Plays the UI cue for a Clearance being issued to an Aircraft. */
export function playClearanceIssuedSound(): void {
  beep(BEEP_FREQUENCY_HZ.clearance);
}
