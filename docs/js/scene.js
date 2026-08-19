import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TrackGeometry, createTrackMeshes, createGateMeshes } from "./track.js";
import { FluidSolver, StreamlineField, QUALITY } from "./fluid.js";
import { RunnerEngine } from "./runners.js";
import { SpeedSign } from "./led.js";
import { samplePalette } from "./palettes.js";

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function createSimulation(canvas, hooks = {}) {
  const params = {
    gates: 6,
    runners: 8,
    tempoKmh: 18,
    variance: 0.22,
    coupling: 0.85,
    viscosity: 0.22,
    dissipation: 0.55,
    palette: "thermal",
    quality: "medium",
    chaos: 1.25,
    spread: 0.9,
    curl: 0.85,
    flowSpeed: 1.1,
    lineLength: 0.78,
    density: 0.8,
    heightVar: 0.55,
  };

  const layers = {
    track: true,
    gates: true,
    leds: true,
    runners: true,
    fluid: true,
    vectors: false,
  };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x0a0a0c, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a0a0c, 28, 78);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  camera.position.set(0, 36, 26);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 12;
  controls.maxDistance = 70;
  controls.target.set(0, 0.2, 0);

  scene.add(new THREE.AmbientLight(0x6f7b99, 0.55));
  const hemi = new THREE.HemisphereLight(0xb9d7ff, 0x0a0a0c, 0.7);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.05);
  key.position.set(-12, 22, 10);
  scene.add(key);

  const ground = new THREE.GridHelper(80, 40, 0x1c2330, 0x141820);
  ground.position.y = -0.04;
  scene.add(ground);

  const track = new TrackGeometry();
  let fluid = new FluidSolver(track.bounds(), QUALITY[params.quality].cell);
  const stream = new StreamlineField(track, params.quality);
  const runners = new RunnerEngine(track);
  runners.rebuild(params.runners);

  let circulation = 0.4;
  let lastPass = null;
  let meanSpeed = 0;
  let running = false;
  let paused = false;
  let raf = 0;
  let lastTs = 0;

  let trackGroup = createTrackMeshes(track);
  trackGroup.renderOrder = 0;
  scene.add(trackGroup);

  const ledMatrices = [];
  const ledCanvases = [];
  let gateState = [];
  let gateVisuals = { group: new THREE.Group(), posts: [] };
  scene.add(gateVisuals.group);

  const runnerGroup = new THREE.Group();
  scene.add(runnerGroup);
  const sphereGeo = new THREE.SphereGeometry(0.32, 32, 24);
  const runnerMeshes = [];

  const linePositions = new Float32Array(QUALITY.high.tracers * (QUALITY.high.trail - 1) * 2 * 3);
  const lineColors = new Float32Array(QUALITY.high.tracers * (QUALITY.high.trail - 1) * 2 * 3);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setAttribute("color", new THREE.BufferAttribute(lineColors, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const fluidLines = new THREE.LineSegments(lineGeo, lineMat);
  fluidLines.renderOrder = 1;
  scene.add(fluidLines);

  runnerGroup.renderOrder = 3;

  const vectorGroup = new THREE.Group();
  scene.add(vectorGroup);
  const arrowPositions = new Float32Array(4000 * 6);
  const arrowColors = new Float32Array(4000 * 6);
  const arrowGeo = new THREE.BufferGeometry();
  arrowGeo.setAttribute("position", new THREE.BufferAttribute(arrowPositions, 3));
  arrowGeo.setAttribute("color", new THREE.BufferAttribute(arrowColors, 3));
  const arrows = new THREE.LineSegments(
    arrowGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }),
  );
  vectorGroup.add(arrows);

  function rebuildLeds(count) {
    ledMatrices.length = 0;
    ledCanvases.length = 0;
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement("canvas");
      const sign = new SpeedSign(canvas);
      ledMatrices.push(sign);
      ledCanvases.push(canvas);
    }
  }

  function rebuildGates() {
    scene.remove(gateVisuals.group);
    gateVisuals.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    rebuildLeds(params.gates);
    gateVisuals = createGateMeshes(track, params.gates, ledCanvases);
    scene.add(gateVisuals.group);
    gateState = track.gateStations(params.gates).map((s, i) => ({
      s,
      index: i,
      lastSpeed: 0,
      flash: 0,
      hot: 0,
      tempo: params.tempoKmh,
    }));
  }

  function rebuildRunners() {
    while (runnerMeshes.length) {
      const mesh = runnerMeshes.pop();
      runnerGroup.remove(mesh);
      mesh.material.dispose();
    }
    runners.count = params.runners;
    runners.tempoKmh = params.tempoKmh;
    runners.variance = params.variance;
    runners.rebuild(params.runners);
    for (const runner of runners.runners) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color().setHSL(runner.hue / 360, 0.7, 0.62),
        emissive: new THREE.Color().setHSL(runner.hue / 360, 0.8, 0.45),
        emissiveIntensity: 1.15,
        roughness: 0.22,
        metalness: 0.15,
        clearcoat: 0.6,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.renderOrder = 3;
      runnerGroup.add(mesh);
      runnerMeshes.push(mesh);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  function injectPasses(passes) {
    for (const pass of passes) {
      const gate = gateState[pass.gateIndex];
      gate.lastSpeed = pass.speedKmh;
      gate.flash = 1;
      gate.hot = 1;
      const mag = (pass.speedKmh / params.tempoKmh) * params.coupling * 5.8;
      fluid.stampBand(track, gate.s, mag);
      circulation += (pass.speedKmh / params.tempoKmh) ** 2 * params.coupling * 0.14;
      lastPass = { gate: pass.gateIndex + 1, speed: pass.speedKmh, runner: pass.runner.id };
      hooks.onGatePass?.(gate, pass.runner);
    }
  }

  function stirTrack(dt) {
    const bursts = 5;
    const mag = circulation * 0.28;
    for (let i = 0; i < bursts; i++) {
      const s = Math.random() * track.length;
      const o = (Math.random() * 2 - 1) * track.laneWidth;
      const p = track.pointAt(s, o);
      const swirl = (Math.random() - 0.5) * mag;
      fluid.stamp(p.x, p.z, p.tx * mag + p.nx * swirl, p.tz * mag + p.nz * swirl, 0.9, 0.22 * dt * 60);
    }
  }

  function updateVectors() {
    if (!layers.vectors) {
      vectorGroup.visible = false;
      return;
    }
    vectorGroup.visible = true;
    const { xmin, xmax, zmin, zmax } = track.bounds(1);
    const step = 2.15;
    let w = 0;
    let c = 0;
    let count = 0;
    for (let z = zmin; z <= zmax; z += step) {
      for (let x = xmin; x <= xmax; x += step) {
        const proj = track.project(x, z);
        if (Math.abs(proj.offset) > track.laneWidth * 1.35) continue;
        const vel = fluid.sample(x, z);
        const vx = vel.x + proj.tx * (2.2 + circulation * 3);
        const vz = vel.z + proj.tz * (2.2 + circulation * 3);
        const spd = Math.hypot(vx, vz);
        if (spd < 0.05) continue;
        const nx = vx / spd;
        const nz = vz / spd;
        const len = Math.min(1.15, 0.28 + spd * 0.08);
        const rgb = samplePalette(params.palette, clamp(spd / 14, 0, 1));
        arrowPositions[w++] = x;
        arrowPositions[w++] = 0.22;
        arrowPositions[w++] = z;
        arrowPositions[w++] = x + nx * len;
        arrowPositions[w++] = 0.22;
        arrowPositions[w++] = z + nz * len;
        arrowColors[c++] = rgb[0];
        arrowColors[c++] = rgb[1];
        arrowColors[c++] = rgb[2];
        arrowColors[c++] = rgb[0];
        arrowColors[c++] = rgb[1];
        arrowColors[c++] = rgb[2];
        count += 2;
      }
    }
    arrows.geometry.setDrawRange(0, count);
    arrows.geometry.attributes.position.needsUpdate = true;
    arrows.geometry.attributes.color.needsUpdate = true;
  }

  function applyLayers() {
    trackGroup.visible = layers.track;
    gateVisuals.group.visible = layers.gates || layers.leds;
    gateVisuals.posts.forEach((post) => {
      post.bar.visible = layers.gates;
      post.led.visible = layers.leds;
      if (post.ledBack) post.ledBack.visible = layers.leds;
    });
    runnerGroup.visible = layers.runners;
    fluidLines.visible = layers.fluid;
    vectorGroup.visible = layers.vectors;
  }

  function frame(ts) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    const dt = clamp((ts - lastTs) / 1000, 0.001, 0.04);
    lastTs = ts;
    controls.update();
    if (paused) {
      renderer.render(scene, camera);
      return;
    }

    circulation *= Math.exp(-0.12 * dt);
    circulation = clamp(circulation, 0.18, 3.4);
    for (const gate of gateState) {
      gate.hot *= Math.exp(-3.2 * dt);
      gate.flash *= Math.exp(-5.5 * dt);
      gate.tempo = params.tempoKmh;
    }

    const passes = runners.step(dt, gateState);
    injectPasses(passes);
    stirTrack(dt);
    fluid.step(dt, params.viscosity, params.dissipation);
    stream.step(dt, fluid, circulation, ts * 0.001, {
      chaos: params.chaos,
      spread: params.spread,
      speed: params.flowSpeed,
      curl: params.curl,
      density: params.density,
      heightVar: params.heightVar,
    });

    if (layers.fluid) {
      const verts = stream.writeGeometry(linePositions, lineColors, params.palette, params.lineLength);
      fluidLines.geometry.setDrawRange(0, verts);
      fluidLines.geometry.attributes.position.needsUpdate = true;
      fluidLines.geometry.attributes.color.needsUpdate = true;
    }

    runners.runners.forEach((runner, i) => {
      const mesh = runnerMeshes[i];
      if (!mesh || runner.x == null) return;
      const fluidCeiling = 0.34 + params.heightVar * 1.4;
      mesh.position.set(runner.x, fluidCeiling + 0.42, runner.z);
      const glow = 0.7 + (runner.speedKmh / params.tempoKmh) * 0.7;
      mesh.material.emissiveIntensity = glow;
    });

    gateState.forEach((gate, i) => {
      ledMatrices[i]?.tick(dt, gate);
      const post = gateVisuals.posts[i];
      if (post) {
        post.texture.needsUpdate = true;
        post.bar.material.color.set(gate.hot > 0.2 ? 0x3de8ff : 0x9ecbff);
      }
    });

    updateVectors();

    const live = gateState.filter((g) => g.lastSpeed > 0).map((g) => g.lastSpeed);
    meanSpeed = live.length ? live.reduce((a, b) => a + b, 0) / live.length : 0;

    renderer.render(scene, camera);
    hooks.onFrame?.({
      dt,
      circulation,
      meanSpeed,
      lastPass,
      gates: gateState,
      paused,
      layers,
    });
  }

  function start() {
    if (running) return;
    running = true;
    lastTs = 0;
    resize();
    raf = requestAnimationFrame(frame);
  }

  function reset() {
    circulation = 0.4;
    lastPass = null;
    fluid.reset();
    stream.seedAll();
    runners.rebuild(params.runners);
    for (const gate of gateState) {
      gate.lastSpeed = 0;
      gate.flash = 0;
      gate.hot = 0;
    }
  }

  rebuildGates();
  rebuildRunners();
  applyLayers();

  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement || canvas);

  return {
    start,
    reset,
    setPaused(value) {
      paused = value;
    },
    isPaused: () => paused,
    setParams(next) {
      const gateChanged = next.gates != null && next.gates !== params.gates;
      const runnerChanged = next.runners != null && next.runners !== params.runners;
      const qualityChanged = next.quality && next.quality !== params.quality;
      Object.assign(params, next);
      runners.tempoKmh = params.tempoKmh;
      runners.variance = params.variance;
      if (qualityChanged) {
        fluid = new FluidSolver(track.bounds(), QUALITY[params.quality].cell);
        stream.setQuality(params.quality);
      }
      if (gateChanged) rebuildGates();
      if (runnerChanged) rebuildRunners();
      if (next.tempoKmh != null || next.variance != null) runners.retarget();
      applyLayers();
    },
    setLayers(next) {
      Object.assign(layers, next);
      applyLayers();
    },
    getParams: () => ({ ...params }),
    getLayers: () => ({ ...layers }),
  };
}
