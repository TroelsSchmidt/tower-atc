import "./style.css";
import { enbr } from "./airports/enbr";
import { renderMovementAreaGraph } from "./engine/render-movement-area-graph";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
  app.innerHTML = `
    <main class="tower-shell">
      <h1>Tower ATC</h1>
      <p>${enbr.name} (${enbr.icao}) movement area</p>
      <canvas id="airport-canvas" width="800" height="600"></canvas>
    </main>
  `;

  const canvas = app.querySelector<HTMLCanvasElement>("#airport-canvas");
  if (canvas) {
    renderMovementAreaGraph(canvas, enbr.graph);
  }
}
