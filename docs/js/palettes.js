export const PALETTES = {
  thermal: {
    label: "Monochrome Thermal",
    stops: [
      [0.02, 0.05, 0.28],
      [0.1, 0.42, 0.95],
      [0.12, 0.82, 0.55],
      [0.98, 0.88, 0.18],
      [0.95, 0.18, 0.08],
    ],
  },
  cyberpunk: {
    label: "Cyberpunk",
    stops: [
      [0.08, 0.16, 0.42],
      [0.24, 0.91, 1.0],
      [0.86, 0.22, 0.92],
      [1.0, 0.82, 0.38],
    ],
  },
  bioluminescence: {
    label: "Bioluminescence",
    stops: [
      [0.01, 0.08, 0.1],
      [0.0, 0.42, 0.38],
      [0.18, 0.95, 0.52],
      [0.85, 1.0, 0.78],
    ],
  },
};

export function samplePalette(name, t) {
  const stops = (PALETTES[name] || PALETTES.thermal).stops;
  const x = Math.max(0, Math.min(1, t));
  const scaled = x * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(scaled));
  const f = scaled - i;
  const a = stops[i];
  const b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
