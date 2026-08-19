function crossed(prev, curr, gate, length) {
  const toGate = (gate - prev + length) % length;
  const step = (curr - prev + length) % length;
  return step < length * 0.5 && toGate <= step;
}

export class RunnerEngine {
  constructor(track) {
    this.track = track;
    this.runners = [];
    this.count = 8;
    this.tempoKmh = 18;
    this.variance = 0.22;
  }

  rebuild(count = this.count) {
    this.count = count;
    const next = [];
    for (let i = 0; i < count; i++) {
      const prev = this.runners[i];
      const jitter = 1 + (Math.random() * 2 - 1) * this.variance;
      next.push({
        id: i + 1,
        s: prev ? prev.s : (i / count) * this.track.length,
        lane: ((i % 3) - 1) * this.track.laneWidth * 0.28,
        speedKmh: this.tempoKmh * jitter,
        targetKmh: this.tempoKmh * jitter,
        hue: (i * 47) % 360,
      });
    }
    this.runners = next;
  }

  retarget() {
    for (const runner of this.runners) {
      runner.targetKmh = this.tempoKmh * (1 + (Math.random() * 2 - 1) * this.variance);
    }
  }

  worldSpeed(kmh) {
    return (kmh / 3.6) * (this.track.length / 400);
  }

  step(dt, gates) {
    const passes = [];
    for (const runner of this.runners) {
      if (Math.random() < dt * 0.65) {
        runner.targetKmh = this.tempoKmh * (1 + (Math.random() * 2 - 1) * this.variance);
      }
      runner.speedKmh += (runner.targetKmh - runner.speedKmh) * Math.min(1, dt * 1.7);
      const prev = runner.s;
      runner.s = (runner.s + this.worldSpeed(runner.speedKmh) * dt) % this.track.length;
      const p = this.track.pointAt(runner.s, runner.lane);
      runner.x = p.x;
        runner.y = 0.52;
      runner.z = p.z;
      runner.tx = p.tx;
      runner.tz = p.tz;
      for (let i = 0; i < gates.length; i++) {
        if (crossed(prev, runner.s, gates[i].s, this.track.length)) {
          passes.push({ runner, gateIndex: i, speedKmh: runner.speedKmh });
        }
      }
    }
    return passes;
  }
}
