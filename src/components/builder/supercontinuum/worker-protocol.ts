import type { SimulationInput, SimulationResult } from "./gnlse";

export type WorkerRequest = { id: number; inputs: SimulationInput[] };
export type WorkerReply =
  | { id: number; kind: "progress"; fraction: number }
  | { id: number; kind: "done"; results: SimulationResult[] };
