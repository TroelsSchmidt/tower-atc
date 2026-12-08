import "./style.css";
import { enbr } from "./airports/enbr";
import { renderMovementAreaGraph } from "./engine/render-movement-area-graph";
import { renderAircraft } from "./engine/render-aircraft";
import { createJetBridgeAnimator } from "./engine/render-jet-bridge";
import { advance } from "./engine/advance";
import { startSession } from "./engine/start-session";
import { submitCommand } from "./engine/submit-command";
import { suggestCommands } from "./engine/command-suggestions";
import {
  TRAFFIC_DENSITY_PRESETS,
  type TrafficDensity,
} from "./engine/traffic-density";
import type { EngineState } from "./engine/engine-state";
import { SPEED_MULTIPLIERS, scaleDelta } from "./engine/time-scaling";
import {
  playClearanceIssuedSound,
  playCommandRejectedSound,
} from "./engine/audio-cues";

const DURATION_OPTIONS_MINUTES = [15, 30, 45, 60, 75, 90, 105, 120];

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
  app.innerHTML = `
    <main class="tower-shell">
      <h1>Tower ATC</h1>
      <p>${enbr.name} (${enbr.icao}) movement area</p>
      <section id="session-setup" class="session-setup">
        <label>
          Shift duration
          <select id="duration-select">
            ${DURATION_OPTIONS_MINUTES.map(
              (minutes) =>
                `<option value="${minutes}">${minutes} min</option>`,
            ).join("")}
          </select>
        </label>
        <label>
          Traffic Density
          <select id="density-select">
            ${TRAFFIC_DENSITY_PRESETS.map(
              (preset) =>
                `<option value="${preset}">${preset[0].toUpperCase()}${preset.slice(1)}</option>`,
            ).join("")}
          </select>
        </label>
        <button id="start-session-button" type="button">Start Session</button>
      </section>
      <section id="session-view" class="session-view" hidden>
        <p id="session-status"></p>
        <p id="shift-score" class="shift-score"></p>
        <p id="session-ended-banner" class="session-ended-banner" role="status" hidden>
          End of shift — Session complete.
        </p>
        <div id="speed-control" class="speed-control" role="group" aria-label="Simulated clock speed">
          ${SPEED_MULTIPLIERS.map(
            (multiplier) =>
              `<button type="button" class="speed-button" data-speed="${multiplier}">${multiplier}x</button>`,
          ).join("")}
        </div>
        <canvas id="airport-canvas" width="800" height="600"></canvas>
        <label class="aircraft-select-label">
          Aircraft
          <select id="aircraft-select">
            <option value="">(select an Aircraft)</option>
          </select>
        </label>
        <div
          id="command-suggestions"
          class="command-suggestions"
          role="group"
          aria-label="Suggested Commands for the selected Aircraft"
        ></div>
        <form id="command-form" class="command-form">
          <label>
            Command
            <input
              id="command-input"
              type="text"
              autocomplete="off"
              placeholder="e.g. SAS123 TAXI HP35"
            />
          </label>
          <button type="submit">Submit</button>
        </form>
        <p id="command-feedback" class="command-feedback" role="status"></p>
      </section>
    </main>
  `;

  const setupSection = app.querySelector<HTMLElement>("#session-setup");
  const sessionViewSection = app.querySelector<HTMLElement>("#session-view");
  const durationSelect =
    app.querySelector<HTMLSelectElement>("#duration-select");
  const densitySelect =
    app.querySelector<HTMLSelectElement>("#density-select");
  const startButton = app.querySelector<HTMLButtonElement>(
    "#start-session-button",
  );
  const statusParagraph = app.querySelector<HTMLParagraphElement>(
    "#session-status",
  );
  const shiftScoreParagraph =
    app.querySelector<HTMLParagraphElement>("#shift-score");
  const sessionEndedBanner = app.querySelector<HTMLParagraphElement>(
    "#session-ended-banner",
  );
  const canvas = app.querySelector<HTMLCanvasElement>("#airport-canvas");
  const commandForm = app.querySelector<HTMLFormElement>("#command-form");
  const commandInput = app.querySelector<HTMLInputElement>("#command-input");
  const submitButton =
    commandForm?.querySelector<HTMLButtonElement>("button[type=submit]");
  const commandFeedback = app.querySelector<HTMLParagraphElement>(
    "#command-feedback",
  );
  const aircraftSelect = app.querySelector<HTMLSelectElement>(
    "#aircraft-select",
  );
  const commandSuggestions = app.querySelector<HTMLDivElement>(
    "#command-suggestions",
  );
  const speedButtons = Array.from(
    app.querySelectorAll<HTMLButtonElement>(".speed-button"),
  );
  const jetBridgeAnimator = createJetBridgeAnimator();

  function renderFrame(state: EngineState, deltaMs = 0): void {
    if (!canvas || !statusParagraph) return;
    renderMovementAreaGraph(canvas, enbr.graph, enbr.backgroundMapFeatures);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      renderAircraft(ctx, enbr.graph, state.aircraft, state.flights);
      jetBridgeAnimator.render(ctx, enbr.graph, state.aircraft, deltaMs);
    }
    const elapsedMinutes = Math.floor(state.elapsedMs / 60_000);
    const durationMinutes = Math.floor(state.durationMs / 60_000);
    statusParagraph.textContent = `Elapsed ${elapsedMinutes} / ${durationMinutes} min · ${state.aircraft.length} aircraft active`;
    if (shiftScoreParagraph) {
      // Shift Score (GLOSSARY.md) is an unrounded running mean internally
      // (see advance.ts); round only for display.
      shiftScoreParagraph.textContent = `Shift Score: ${Math.round(state.shiftScore)}`;
    }
    if (sessionEndedBanner) {
      sessionEndedBanner.hidden = !state.sessionEnded;
    }
    if (commandInput) commandInput.disabled = state.sessionEnded;
    if (submitButton) submitButton.disabled = state.sessionEnded;
  }

  function runSessionLoop(initialState: EngineState): void {
    let state = initialState;
    let lastTimestampMs: number | null = null;
    // Player-selected simulated-clock speed (issue #9). `advance` only ever
    // receives the already-scaled `deltaMs`; it has no multiplier awareness.
    let speedMultiplier: number = SPEED_MULTIPLIERS[0];
    // Player-focused Aircraft (ticket #7), tracked by Flight id: the
    // Command suggestions below the canvas always reflect this Aircraft's
    // current Aircraft Phase / Hold Short sub-state.
    let selectedFlightId = "";

    function setSpeedMultiplier(multiplier: number): void {
      speedMultiplier = multiplier;
      for (const button of speedButtons) {
        button.classList.toggle(
          "speed-button--active",
          Number(button.dataset.speed) === multiplier,
        );
      }
    }

    /** Rebuilds the Aircraft selector's options from `state`, preserving the current selection when it is still active. */
    function renderAircraftOptions(engineState: EngineState): void {
      if (!aircraftSelect) return;
      const flightById = new Map(engineState.flights.map((f) => [f.id, f]));
      const options = engineState.aircraft
        .filter((unit) => !engineState.completedFlightIds.includes(unit.flightId))
        .map((unit) => {
          const flight = flightById.get(unit.flightId);
          const callsign = flight?.callsign ?? unit.flightId;
          return `<option value="${unit.flightId}">${callsign} · ${unit.phase.replace(/_/g, " ")}</option>`;
        })
        .join("");
      aircraftSelect.innerHTML = `<option value="">(select an Aircraft)</option>${options}`;
      aircraftSelect.value = selectedFlightId;
      if (aircraftSelect.value !== selectedFlightId) {
        // The previously selected Aircraft is no longer active (e.g. its
        // Flight completed): fall back to no selection.
        selectedFlightId = "";
      }
    }

    /** Renders clickable Command suggestion buttons for the currently selected Aircraft (ticket #7). */
    function renderSuggestionButtons(engineState: EngineState): void {
      if (!commandSuggestions) return;
      if (!selectedFlightId) {
        commandSuggestions.innerHTML = "";
        return;
      }
      const flight = engineState.flights.find((f) => f.id === selectedFlightId);
      const callsign = flight?.callsign ?? "";
      const suggestions = suggestCommands(engineState, selectedFlightId);
      commandSuggestions.innerHTML = suggestions
        .map((suggestion) => {
          // TAXI always needs a destination node id the player still has
          // to supply, so it only prefills the callsign + verb.
          const prefill = suggestion.commandText ?? `${callsign} TAXI `;
          return `<button type="button" class="suggestion-button" data-prefill="${prefill}">${suggestion.label}</button>`;
        })
        .join("");
    }

    function tick(timestampMs: number): void {
      if (lastTimestampMs === null) {
        lastTimestampMs = timestampMs;
      }
      const realDeltaMs = timestampMs - lastTimestampMs;
      lastTimestampMs = timestampMs;
      const deltaMs = scaleDelta(realDeltaMs, speedMultiplier);

      state = advance(state, deltaMs);
      renderFrame(state, deltaMs);
      renderAircraftOptions(state);
      renderSuggestionButtons(state);

      if (!state.sessionEnded) {
        requestAnimationFrame(tick);
      }
    }

    for (const button of speedButtons) {
      button.addEventListener("click", () => {
        setSpeedMultiplier(Number(button.dataset.speed));
      });
    }
    setSpeedMultiplier(speedMultiplier);

    aircraftSelect?.addEventListener("change", () => {
      selectedFlightId = aircraftSelect.value;
      renderSuggestionButtons(state);
    });

    commandSuggestions?.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement)) return;
      const prefill = target.dataset.prefill ?? "";
      if (!commandInput) return;
      commandInput.value = prefill;
      commandInput.focus();
      // Place the caret at the end so a TAXI prefill is ready for the
      // player to type the destination node id straight away.
      commandInput.setSelectionRange(prefill.length, prefill.length);
    });

    commandForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (state.sessionEnded) return;
      const rawInput = commandInput?.value.trim() ?? "";
      if (!rawInput) return;

      const { engineState, result } = submitCommand(state, rawInput);
      state = engineState;

      if (commandFeedback) {
        commandFeedback.textContent = result.message;
        commandFeedback.classList.toggle("command-feedback--rejected", !result.accepted);
        commandFeedback.classList.toggle("command-feedback--accepted", result.accepted);
      }
      // A Command this engine accepts always issues a taxi Clearance (see
      // `submitCommand`), so "Command accepted" and "Clearance issued" are
      // the same UI cue for now; a rejected Command gets a distinct cue.
      if (result.accepted) {
        playClearanceIssuedSound();
        if (commandInput) commandInput.value = "";
      } else {
        playCommandRejectedSound();
      }
      renderFrame(state);
      renderAircraftOptions(state);
      renderSuggestionButtons(state);
    });

    renderFrame(state);
    renderAircraftOptions(state);
    renderSuggestionButtons(state);
    requestAnimationFrame(tick);
  }

  // The only player-facing way to start a Session: this click handler calls
  // `startSession` (which draws its own hidden seed), never `generateSession`
  // directly.
  startButton?.addEventListener("click", () => {
    const durationMinutes = Number(durationSelect?.value ?? 60);
    const trafficDensity = (densitySelect?.value ??
      "normal") as TrafficDensity;

    const initialState = startSession({
      airport: enbr,
      durationMinutes,
      trafficDensity,
    });

    if (setupSection) setupSection.hidden = true;
    if (sessionViewSection) sessionViewSection.hidden = false;

    runSessionLoop(initialState);
  });

  if (canvas) {
    renderMovementAreaGraph(canvas, enbr.graph, enbr.backgroundMapFeatures);
  }
}
