import { samplePalette } from "./palettes.js";

export const QUALITY = {
  low: { tracers: 800, trail: 90, cell: 0.85 },
  medium: { tracers: 1300, trail: 110, cell: 0.62 },
  high: { tracers: 1900, trail: 130, cell: 0.48 },
};

function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export class FluidSolver {
  constructor(bounds, cell = 0.62) {
    this.bounds = bounds;
    this.cell = cell;
    this.cols = Math.ceil((bounds.xmax - bounds.xmin) / cell) + 2;
    this.rows = Math.ceil((bounds.zmax - bounds.zmin) / cell) + 2;
    const n = this.cols * this.rows;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.u0 = new Float32Array(n);
    this.v0 = new Float32Array(n);
  }

  reset() {
    this.u.fill(0);
    this.v.fill(0);
  }

  idx(x, y) {
    return y * this.cols + x;
  }

  stampBand(track, s, mag) {
    const width = track.laneWidth;
    const acrossCount = 10;
    for (let ds = 0; ds <= 4.5; ds += 0.5) {
      const fall = Math.exp(-ds * 0.36);
      for (let i = 0; i <= acrossCount; i++) {
        const o = -width + (2 * width * i) / acrossCount;
        const p = track.pointAt(s + ds, o);
        const centerBias = Math.exp(-((o / (width * 0.78)) ** 2));
        const swirl = (Math.random() - 0.5) * mag * 0.45;
        const strength = mag * fall * (0.42 + 0.58 * centerBias);
        this.stamp(
          p.x,
          p.z,
          p.tx * strength + p.nx * swirl,
          p.tz * strength + p.nz * swirl,
          1.05,
          1.1,
        );
      }
    }
  }
  stamp(x, z, vx, vz, radius, strength) {
    const gx = (x - this.bounds.xmin) / this.cell;
    const gy = (z - this.bounds.zmin) / this.cell;
    const r = radius / this.cell;
    const x0 = Math.max(1, Math.floor(gx - r - 1));
    const x1 = Math.min(this.cols - 2, Math.ceil(gx + r + 1));
    const y0 = Math.max(1, Math.floor(gy - r - 1));
    const y1 = Math.min(this.rows - 2, Math.ceil(gy + r + 1));
    const sigma = Math.max(0.35, r * 0.42);
    const twoS = 2 * sigma * sigma;
    for (let y = y0; y <= y1; y++) {
      for (let c = x0; c <= x1; c++) {
        const dx = c - gx;
        const dy = y - gy;
        const w = Math.exp(-(dx * dx + dy * dy) / twoS) * strength;
        const i = this.idx(c, y);
        this.u[i] += vx * w;
        this.v[i] += vz * w;
        this.u[i] += -dy * w * 0.18;
        this.v[i] += dx * w * 0.18;
      }
    }
  }

  step(dt, viscosity, dissipation) {
    const visc = clamp(viscosity, 0, 1);
    const damp = Math.exp(-clamp(dissipation, 0.02, 2.4) * dt);
    const { cols, rows, u, v, u0, v0 } = this;
    u0.set(u);
    v0.set(v);
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const i = this.idx(x, y);
        const avgU = (u0[i] + u0[i - 1] + u0[i + 1] + u0[i - cols] + u0[i + cols]) * 0.2;
        const avgV = (v0[i] + v0[i - 1] + v0[i + 1] + v0[i - cols] + v0[i + cols]) * 0.2;
        u[i] = (u0[i] * (1 - visc) + avgU * visc) * damp;
        v[i] = (v0[i] * (1 - visc) + avgV * visc) * damp;
      }
    }
  }

  sample(x, z) {
    const px = clamp((x - this.bounds.xmin) / this.cell, 0, this.cols - 1.001);
    const pz = clamp((z - this.bounds.zmin) / this.cell, 0, this.rows - 1.001);
    const x0 = Math.floor(px);
    const y0 = Math.floor(pz);
    const fx = px - x0;
    const fy = pz - y0;
    const i = this.idx(x0, y0);
    const u00 = this.u[i];
    const v00 = this.v[i];
    const u10 = this.u[i + 1];
    const v10 = this.v[i + 1];
    const u01 = this.u[i + this.cols];
    const v01 = this.v[i + this.cols];
    const u11 = this.u[i + this.cols + 1];
    const v11 = this.v[i + this.cols + 1];
    return {
      x: u00 * (1 - fx) * (1 - fy) + u10 * fx * (1 - fy) + u01 * (1 - fx) * fy + u11 * fx * fy,
      z: v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy,
    };
  }
}

export class StreamlineField {
  constructor(track, quality = "medium") {
    this.track = track;
    this.setQuality(quality);
  }

  setQuality(quality) {
    const q = QUALITY[quality] || QUALITY.medium;
    this.tracerCount = q.tracers;
    this.trail = q.trail;
    this.cell = q.cell;
    this.s = new Float32Array(this.tracerCount);
    this.off = new Float32Array(this.tracerCount);
    this.vOff = new Float32Array(this.tracerCount);
    this.home = new Float32Array(this.tracerCount);
    this.y = new Float32Array(this.tracerCount);
    this.speed = new Float32Array(this.tracerCount);
    this.phase = new Float32Array(this.tracerCount);
    this.acc = new Float32Array(this.tracerCount);
    this.histX = new Float32Array(this.tracerCount * this.trail);
    this.histY = new Float32Array(this.tracerCount * this.trail);
    this.histZ = new Float32Array(this.tracerCount * this.trail);
    this.histS = new Float32Array(this.tracerCount * this.trail);
    this.head = new Uint16Array(this.tracerCount);
    this.seedAll();
  }

  seedAll() {
    for (let i = 0; i < this.tracerCount; i++) this.seed(i, true);
  }

  seed(i, randomHead = false) {
    const width = this.track.laneWidth;
    this.s[i] = Math.random() * this.track.length;
    this.home[i] = (Math.random() * 2 - 1) * width * 0.92;
    this.off[i] = this.home[i];
    this.y[i] = 0.34;
    this.speed[i] = 0;
    this.phase[i] = Math.random() * 100;
    this.vOff[i] = (Math.random() * 2 - 1) * 0.8;
    this.acc[i] = Math.random() * 0.4;
    const base = i * this.trail;
    for (let t = 0; t < this.trail; t++) {
      const q = this.track.pointAt(this.s[i] - (this.trail - 1 - t) * 0.38, this.off[i]);
      this.histX[base + t] = q.x;
      this.histY[base + t] = this.y[i];
      this.histZ[base + t] = q.z;
      this.histS[base + t] = 0.35;
    }
    this.head[i] = this.trail - 1;
  }

  step(dt, fluid, circulation, time, field) {
    const chaos = field?.chaos ?? 1.2;
    const spread = field?.spread ?? 0.88;
    const speed = field?.speed ?? 1.05;
    const curl = field?.curl ?? 0.8;
    const density = field?.density ?? 0.75;
    const lift = field?.heightVar ?? 0.55;
    const { track, trail } = this;
    const count = Math.max(40, Math.floor(this.tracerCount * clamp(density, 0.08, 1)));
    const width = track.laneWidth * clamp(spread, 0.15, 1);
    const band = width;
    const spring = Math.max(0.04, 0.7 - chaos * 0.42);
    for (let i = 0; i < count; i++) {
      const p = track.pointAt(this.s[i], this.off[i]);
      const flow = fluid.sample(p.x, p.z);
      const tan = flow.x * p.tx + flow.z * p.tz;
      const nor = flow.x * p.nx + flow.z * p.nz;
      const n1 = valueNoise(this.s[i] * 0.22 + this.phase[i] + time * 0.7) - 0.5;
      const n2 = valueNoise(this.s[i] * 0.85 + this.phase[i] * 1.6 + time * 1.4) - 0.5;
      const n3 = valueNoise(this.s[i] * 2.1 + i * 0.17 + time * 2.2) - 0.5;
      const swirl = Math.sin(this.s[i] * (0.35 + curl) + time * (0.9 + curl) + this.phase[i]);
      const base = (2.1 + circulation * 3.6 + n1 * chaos * 1.8) * speed;
      const ds = (base + tan * 0.85) * dt;
      this.s[i] += ds;
      this.vOff[i] += (n1 * 14 * chaos + n2 * 10 * chaos + swirl * curl * 9 + nor * 1.4 - this.vOff[i] * 2.4) * dt;
      this.off[i] += (this.vOff[i] + (this.home[i] * spread - this.off[i]) * spring) * dt;
      if (this.off[i] > band || this.off[i] < -band) {
        this.off[i] = clamp(this.off[i], -band, band);
        this.vOff[i] *= -0.55;
        this.home[i] = clamp(this.home[i], -band, band);
      }
      if (this.s[i] > track.length) this.s[i] -= track.length;
      const spd = Math.max(0.2, base + tan * 0.85 + Math.abs(n2) * chaos * 2.4);
      this.speed[i] = spd;
      this.y[i] = 0.34 + (Math.abs(n3) * 0.62 + (swirl * 0.5 + 0.5) * 0.5 + Math.abs(n2) * 0.28) * lift;
      const q = track.pointAt(this.s[i], this.off[i]);
      const h = this.head[i];
      const idx = i * trail + h;
      this.histX[idx] = q.x;
      this.histY[idx] = this.y[i];
      this.histZ[idx] = q.z;
      this.histS[idx] = clamp(spd / Math.max(0.001, 12 * speed), 0, 1);
      this.acc[i] += Math.abs(ds);
      if (this.acc[i] >= 0.38) {
        this.acc[i] = 0;
        this.head[i] = (h + 1) % trail;
        const nidx = i * trail + this.head[i];
        this.histX[nidx] = q.x;
        this.histY[nidx] = this.y[i];
        this.histZ[nidx] = q.z;
        this.histS[nidx] = this.histS[idx];
      }
    }
    this.activeCount = count;
  }

  writeGeometry(positions, colors, palette, lineLength = 0.7) {
    const { trail, head, activeCount } = this;
    const count = activeCount || this.tracerCount;
    const used = Math.max(12, Math.floor(trail * clamp(lineLength, 0.12, 1)));
    let w = 0;
    let c = 0;
    for (let i = 0; i < count; i++) {
      const h = head[i];
      const origin = (h - used + trail * 8) % trail;
      for (let t = 0; t < used - 1; t++) {
        const a = i * trail + ((origin + t) % trail);
        const b = i * trail + ((origin + t + 1) % trail);
        positions[w++] = this.histX[a];
        positions[w++] = this.histY[a];
        positions[w++] = this.histZ[a];
        positions[w++] = this.histX[b];
        positions[w++] = this.histY[b];
        positions[w++] = this.histZ[b];
        const ca = samplePalette(palette, this.histS[a]);
        const cb = samplePalette(palette, this.histS[b]);
        const fade = 0.22 + (t / used) * 0.9;
        colors[c++] = ca[0] * fade;
        colors[c++] = ca[1] * fade;
        colors[c++] = ca[2] * fade;
        colors[c++] = cb[0] * fade;
        colors[c++] = cb[1] * fade;
        colors[c++] = cb[2] * fade;
      }
    }
    return count * (used - 1) * 2;
  }
}
