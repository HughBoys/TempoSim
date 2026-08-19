export class SpeedSign {
  constructor(canvas) {
    this.canvas = canvas;
    this.canvas.width = 512;
    this.canvas.height = 256;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.paint(0, 0);
  }

  tick(_dt, gate) {
    this.paint(gate.lastSpeed || 0, gate.flash || 0);
  }

  paint(speed, flash) {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const hot = flash > 0.12;
    ctx.fillStyle = hot ? "#152028" : "#0b0d12";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = hot ? "#3de8ff" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = speed > 0 ? "#f4f7ff" : "#6b7382";
    ctx.font = "600 118px 'Helvetica Neue', HelveticaNeue, Helvetica, sans-serif";
    ctx.fillText(speed > 0 ? speed.toFixed(1) : "—", w * 0.5, h * 0.46);
    ctx.fillStyle = speed > 0 ? "#9aa3b5" : "#4a5160";
    ctx.font = "500 36px 'Helvetica Neue', HelveticaNeue, Helvetica, sans-serif";
    ctx.fillText("km/h", w * 0.5, h * 0.78);
  }
}

export function formatKmh(kmh) {
  if (!kmh || kmh < 0.4) return "—";
  return `${kmh.toFixed(1)} km/h`;
}

export function formatPaceFromKmh(kmh) {
  if (!kmh || kmh < 0.4) return "—";
  const ms = kmh / 3.6;
  const minPerKm = 1000 / (ms * 60);
  let m = Math.floor(minPerKm);
  let s = Math.round((minPerKm - m) * 60);
  if (s === 60) {
    m += 1;
    s = 0;
  }
  return `${m}:${String(s).padStart(2, "0")} /km`;
}
