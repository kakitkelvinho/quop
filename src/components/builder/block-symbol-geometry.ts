import type { BlockSymbol } from "./types.ts";

type Point = [number, number, number];

const circle = (radius = 16): Point[] => Array.from({ length: 65 }, (_, i) => {
  const angle = i * Math.PI / 32;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
});
const path = (coordinates: [number, number][]): Point[] => coordinates.map(([x, y]) => [x, y, 0]);
const wave = (y: number, halfWidth = 18): Point[] => Array.from({ length: 49 }, (_, i) => {
  const x = -halfWidth + i * halfWidth / 24;
  return [x, y + Math.sin((x + halfWidth) * Math.PI / (halfWidth / 2)) * 2.5, 0];
});

export function blockSymbolStrokes(symbol: BlockSymbol): Point[][] {
  switch (symbol) {
    case "rf-source": return [circle(), wave(0, 12)];
    case "mixer": return [circle(), path([[-9, -9], [9, 9]]), path([[-9, 9], [9, -9]])];
    case "amplifier": return [path([[-16, -16], [17, 0], [-16, 16], [-16, -16]])];
    case "low-pass": case "high-pass": case "band-pass": return [
      path([[-20, -17], [20, -17], [20, 17], [-20, 17], [-20, -17]]),
      ...[-10, 0, 10].map((y) => wave(y)),
      ...(symbol === "low-pass" || symbol === "band-pass" ? [path([[-8, 4], [8, 16]])] : []),
      ...(symbol === "high-pass" || symbol === "band-pass" ? [path([[-8, -16], [8, -4]])] : []),
    ];
    case "phase-shifter": return [circle(10), path([[0, -16], [0, 17]]), path([[10, 0], [13, -4]])];
    case "sum": return [circle(), path([[9, 9], [-8, 9], [5, 0], [-8, -9], [9, -9]])];
    case "pid": return [
      path([[-19, -10], [-19, 10], [-10, 10], [-7, 7], [-7, 3], [-10, 0], [-19, 0]]),
      path([[-3, 10], [5, 10]]), path([[1, 10], [1, -10]]), path([[-3, -10], [5, -10]]),
      path([[9, -10], [9, 10], [14, 10], [19, 5], [19, -5], [14, -10], [9, -10]]),
    ];
    case "driver": return [
      path([[-20, -10], [-20, 10], [-15, 10], [-10, 5], [-10, -5], [-15, -10], [-20, -10]]),
      path([[-6, -10], [-6, 10], [2, 10], [5, 6], [5, 3], [2, 0], [-6, 0]]),
      path([[0, 0], [6, -10]]), path([[9, 10], [15, -10], [21, 10]]),
    ];
    case "splitter": return [path([[-18, 0], [0, 0], [0, 13]]), path([[0, 0], [18, -12]]), path([[0, 0], [18, 12]]), circle(3)];
    case "bias-tee": return [path([[-20, 0], [-7, 0]]), path([[7, 0], [20, 0]]), path([[-7, -9], [-7, 9]]), path([[7, -9], [7, 9]]), path([[0, 18], [0, 9]]), path([[-5, 9], [5, 9]]), path([[-5, 9], [-2, 5], [2, 13], [5, 9]])];
    case "scope": return [path([[-21, -16], [21, -16], [21, 16], [-21, 16], [-21, -16]]), wave(0)];
    default: return [];
  }
}
