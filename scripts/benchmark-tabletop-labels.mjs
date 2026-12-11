import { performance } from "node:perf_hooks";
import { labelCircle, layoutLabels } from "../src/components/builder/label-layout.ts";

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const viewport = { width: 1280, height: 900 };
const reserved = [{ x: 0, y: 0, width: 160, height: 700 }];

for (const count of [6, 20, 50, 100]) {
  const feet = Array.from({ length: count }, (_, i) => ({
    id: String(i).padStart(3, "0"),
    xMm: 120 + (i % 10) * 95,
    zMm: 120 + Math.floor(i / 10) * 65,
    radiusMm: 14.5,
  }));
  const generate = () => feet.map((foot) => ({
    id: foot.id,
    foot: { x: foot.xMm, y: foot.zMm },
    width: 110, height: 25, arrowPx: 10, style: "station", priority: false,
    obstacles: [{ x: foot.xMm - 20, y: foot.zMm - 30, width: 40, height: 60 }],
    candidates: labelCircle(foot, feet.filter((other) => other !== foot)).map((point) => ({
      x: point.xMm, y: point.zMm, clearanceMm: point.clearanceMm,
    })),
  }));
  const anchors = generate();
  for (let i = 0; i < 10; i++) {
    generate();
    layoutLabels(anchors, viewport, reserved);
  }
  const circleTimes = [], layoutTimes = [];
  for (let i = 0; i < 15; i++) {
    let start = performance.now();
    generate();
    circleTimes.push(performance.now() - start);
    start = performance.now();
    layoutLabels(anchors, viewport, reserved);
    layoutTimes.push(performance.now() - start);
  }
  console.log(JSON.stringify({
    components: count,
    circleGenerationMedianMs: Number(median(circleTimes).toFixed(2)),
    layoutMedianMs: Number(median(layoutTimes).toFixed(2)),
    placed: layoutLabels(anchors, viewport, reserved).length,
  }));
}
