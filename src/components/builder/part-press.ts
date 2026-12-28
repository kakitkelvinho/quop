"use client";

import { createContext } from "react";

/** Presses a part by its name label: selects it, or picks it in a mode that picks parts. */
export const PartPress = createContext<(id: string) => void>(() => {});
