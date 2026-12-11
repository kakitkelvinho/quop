/// <reference lib="webworker" />
// Runs propagations off the page's thread: one run takes seconds, a scan minutes.

import { simulate, type SimulationResult } from "./gnlse.ts";
import type { WorkerReply, WorkerRequest } from "./worker-protocol.ts";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, inputs } = event.data;
  const results: SimulationResult[] = [];
  let lastSent = 0;
  inputs.forEach((input, index) => {
    results.push(
      simulate(input, (fraction) => {
        const now = performance.now();
        if (now - lastSent < 100) return;
        lastSent = now;
        scope.postMessage({ id, kind: "progress", fraction: (index + fraction) / inputs.length } satisfies WorkerReply);
      }),
    );
  });
  scope.postMessage({ id, kind: "done", results } satisfies WorkerReply);
};
