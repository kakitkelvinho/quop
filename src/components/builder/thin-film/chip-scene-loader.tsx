"use client";

import dynamic from "next/dynamic";

// `ssr: false` is only allowed inside a Client Component; the scene itself needs WebGL.
export const ChipScene = dynamic(() => import("./chip-scene"), {
  ssr: false,
  loading: () => <div className="thinFilmCanvas" />,
});
