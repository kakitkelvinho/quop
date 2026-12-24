"use client";

import { useState } from "react";
import { useCoarsePointer } from "@/components/use-coarse-pointer";
import type { ZoomMode } from "./box-zoom";

export function useZoomMode() {
  const touch = useCoarsePointer();
  const [picked, setPicked] = useState<ZoomMode | null>(null);
  return [picked ?? (touch ? "box" : "x"), setPicked] as const;
}
