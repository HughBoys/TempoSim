import { createSimulation } from "./scene.js";
import { formatKmh, formatPaceFromKmh } from "./led.js";

const canvas = document.querySelector("#field");
const strip = document.querySelector("#gate-strip");
const liveBadge = document.querySelector("#live-badge");
const layout = document.querySelector("#layout");
const matrices = [];

const ui = {
  gates: document.querySelector("#gates"),
  runners: document.querySelector("#runners"),
  tempo: document.querySelector("#tempo"),
  variance: document.querySelector("#variance"),
  coupling: document.querySelector("#coupling"),
  viscosity: document.querySelector("#viscosity"),
  dissipation: document.querySelector("#dissipation"),
  chaos: document.querySelector("#chaos"),
  spread: document.querySelector("#spread"),
  curl: document.querySelector("#curl"),
  heightVar: document.querySelector("#heightVar"),
  flowSpeed: document.querySelector("#flowSpeed"),
  lineLength: document.querySelector("#lineLength"),
  density: document.querySelector("#density"),
  palette: document.querySelector("#palette"),
  quality: document.querySelector("#quality"),
  gatesVal: document.querySelector("#gates-val"),
  runnersVal: document.querySelector("#runners-val"),
  tempoVal: document.querySelector("#tempo-val"),
  paceVal: document.querySelector("#pace-val"),
  varianceVal: document.querySelector("#variance-val"),
  couplingVal: document.querySelector("#coupling-val"),
  viscosityVal: document.querySelector("#viscosity-val"),
  dissipationVal: document.querySelector("#dissipation-val"),
  chaosVal: document.querySelector("#chaos-val"),
  spreadVal: document.querySelector("#spread-val"),
  curlVal: document.querySelector("#curl-val"),
  heightVal: document.querySelector("#height-val"),
  flowVal: document.querySelector("#flow-val"),
  lengthVal: document.querySelector("#length-val"),
  densityVal: document.querySelector("#density-val"),
  energyVal: document.querySelector("#energy-val"),
  energyFill: document.querySelector("#energy-fill"),
  meanSpeed: document.querySelector("#mean-speed"),
  lastPass: document.querySelector("#last-pass"),
  lapEnergy: document.querySelector("#lap-energy"),
  pause: document.querySelector("#btn-pause"),
  reset: document.querySelector("#btn-reset"),
  panel: document.querySelector("#btn-panel"),
  ledWrap: document.querySelector("#led-strip-wrap"),
  legendBar: document.querySelector("#legend-bar"),
  layers: {
    track: document.querySelector("#layer-track"),
    gates: document.querySelector("#layer-gates"),
    leds: document.querySelector("#layer-leds"),
    runners: document.querySelector("#layer-runners"),
    fluid: document.querySelector("#layer-fluid"),
    vectors: document.querySelector("#layer-vectors"),
  },
};

const PALETTE_BARS = {
  thermal: "linear-gradient(90deg, #0d1477, #1a73f2, #1ed18c, #fadc2e, #f22e14)",
  cyberpunk: "linear-gradient(90deg, #142a6b, #3de8ff, #db38eb, #ffd166)",
  bioluminescence: "linear-gradient(90deg, #031c1a, #006b61, #2ef284, #d9ffe6)",
};

function rebuildStrip(count) {
  strip.innerHTML = "";
  matrices.length = 0;
  for (let i = 0; i < count; i++) {
    const card = document.createElement("article");
    card.className = "gate-card";
    card.innerHTML = `
      <header><span>GATE ${String(i + 1).padStart(2, "0")}</span><span>km/h</span></header>
      <div class="speed">—</div>
      <div class="readout">awaiting pass</div>
    `;
    strip.appendChild(card);
    matrices.push({
      card,
      speed: card.querySelector(".speed"),
      readout: card.querySelector(".readout"),
    });
  }
}

function readParams() {
  return {
    gates: Number(ui.gates.value),
    runners: Number(ui.runners.value),
    tempoKmh: Number(ui.tempo.value),
    variance: Number(ui.variance.value),
    coupling: Number(ui.coupling.value),
    viscosity: Number(ui.viscosity.value),
    dissipation: Number(ui.dissipation.value),
    chaos: Number(ui.chaos.value),
    spread: Number(ui.spread.value),
    curl: Number(ui.curl.value),
    heightVar: Number(ui.heightVar.value),
    flowSpeed: Number(ui.flowSpeed.value),
    lineLength: Number(ui.lineLength.value),
    density: Number(ui.density.value),
    palette: ui.palette.value,
    quality: ui.quality.value,
  };
}

function readLayers() {
  return {
    track: ui.layers.track.checked,
    gates: ui.layers.gates.checked,
    leds: ui.layers.leds.checked,
    runners: ui.layers.runners.checked,
    fluid: ui.layers.fluid.checked,
    vectors: ui.layers.vectors.checked,
  };
}

function syncLabels(params) {
  ui.gatesVal.textContent = String(params.gates);
  ui.runnersVal.textContent = String(params.runners);
  ui.tempoVal.textContent = `${params.tempoKmh.toFixed(1)} km/h`;
  ui.paceVal.textContent = `pace ${formatPaceFromKmh(params.tempoKmh)}`;
  ui.varianceVal.textContent = `±${Math.round(params.variance * 100)}%`;
  ui.couplingVal.textContent = params.coupling.toFixed(2);
  ui.viscosityVal.textContent = params.viscosity.toFixed(2);
  ui.dissipationVal.textContent = params.dissipation.toFixed(2);
  ui.chaosVal.textContent = params.chaos.toFixed(2);
  ui.spreadVal.textContent = `${Math.round(params.spread * 100)}%`;
  ui.curlVal.textContent = params.curl.toFixed(2);
  ui.heightVal.textContent = params.heightVar.toFixed(2);
  ui.flowVal.textContent = params.flowSpeed.toFixed(2);
  ui.lengthVal.textContent = `${Math.round(params.lineLength * 100)}%`;
  ui.densityVal.textContent = `${Math.round(params.density * 100)}%`;
  ui.legendBar.style.background = PALETTE_BARS[params.palette];
}

rebuildStrip(Number(ui.gates.value));

const sim = createSimulation(canvas, {
  onFrame(state) {
    ui.energyVal.textContent = state.circulation.toFixed(2);
    ui.energyFill.style.width = `${Math.min(100, state.circulation * 32)}%`;
    ui.lapEnergy.textContent = state.circulation.toFixed(2);
    ui.meanSpeed.textContent = state.meanSpeed ? formatKmh(state.meanSpeed) : "—";
    ui.lastPass.textContent = state.lastPass
      ? `G${state.lastPass.gate}  ${formatKmh(state.lastPass.speed)}`
      : "—";

    state.gates.forEach((gate, i) => {
      const slot = matrices[i];
      if (!slot) return;
      slot.speed.textContent = gate.lastSpeed ? gate.lastSpeed.toFixed(1) : "—";
      slot.readout.textContent = gate.lastSpeed ? formatKmh(gate.lastSpeed) : "awaiting pass";
      slot.card.classList.toggle("is-hot", gate.hot > 0.18);
    });
  },
});

function apply() {
  const params = readParams();
  const layers = readLayers();
  syncLabels(params);
  if (matrices.length !== params.gates) rebuildStrip(params.gates);
  ui.ledWrap.style.display = layers.leds ? "" : "none";
  sim.setParams(params);
  sim.setLayers(layers);
}

const inputs = [
  ui.gates,
  ui.runners,
  ui.tempo,
  ui.variance,
  ui.coupling,
  ui.viscosity,
  ui.dissipation,
  ui.chaos,
  ui.spread,
  ui.curl,
  ui.heightVar,
  ui.flowSpeed,
  ui.lineLength,
  ui.density,
  ui.palette,
  ui.quality,
  ...Object.values(ui.layers),
];
for (const el of inputs) el.addEventListener("input", apply);

ui.pause.addEventListener("click", () => {
  const next = !sim.isPaused();
  sim.setPaused(next);
  ui.pause.textContent = next ? "Resume" : "Pause";
  liveBadge.textContent = next ? "PAUSED" : "LIVE";
  liveBadge.classList.toggle("is-paused", next);
});

ui.reset.addEventListener("click", () => sim.reset());
ui.panel.addEventListener("click", () => layout.classList.toggle("panel-collapsed"));

window.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    ui.pause.click();
  }
  if (event.key === "r" || event.key === "R") sim.reset();
});

apply();
sim.start();
