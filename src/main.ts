import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
  app.innerHTML = `
    <main class="tower-shell">
      <h1>Tower ATC</h1>
      <p>Project scaffold ready. Simulator implementation starts next.</p>
    </main>
  `;
}
