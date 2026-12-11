"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { SimulationInput, SimulationResult } from "./gnlse";
import type { WorkerReply, WorkerRequest } from "./worker-protocol";

export type RunState<T> =
  | { status: "idle" }
  | { status: "running"; fraction: number }
  | { status: "done"; value: T }
  | { status: "failed"; message: string };

/**
 * Runs propagations in a worker of its own. A new request stops the one
 * before it by ending its worker: a half-finished run is never worth waiting for.
 */
export function useSimulation() {
  const worker = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const [state, setState] = useState<RunState<SimulationResult[]>>({ status: "idle" });
  // the last finished results, kept on screen while the next run works
  const [latest, setLatest] = useState<SimulationResult[] | null>(null);

  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const run = useCallback(
    (inputs: SimulationInput[]) => {
      stop();
      const id = ++requestId.current;
      const next = new Worker(new URL("./simulation.worker.ts", import.meta.url), { type: "module" });
      worker.current = next;
      setState({ status: "running", fraction: 0 });
      next.onmessage = (event: MessageEvent<WorkerReply>) => {
        const reply = event.data;
        if (reply.id !== id) return;
        if (reply.kind === "progress") setState({ status: "running", fraction: reply.fraction });
        else {
          setState({ status: "done", value: reply.results });
          setLatest(reply.results);
          next.terminate();
          if (worker.current === next) worker.current = null;
        }
      };
      next.onerror = (event) => {
        setState({ status: "failed", message: event.message || "The simulation stopped with an error." });
        next.terminate();
      };
      next.postMessage({ id, inputs } satisfies WorkerRequest);
    },
    [stop],
  );

  const cancel = useCallback(() => {
    stop();
    setState({ status: "idle" });
  }, [stop]);

  return { state, latest, run, cancel };
}
