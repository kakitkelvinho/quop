"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Group, Mesh } from "three";

import { BLUEPRINT_STYLES, BlueprintPass, GHOST_FLAG } from "@/components/builder/blueprint-pass";
import { ComponentMesh } from "@/components/builder/component-models";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { newComponent, type BlockSymbol, type ComponentType } from "@/components/builder/types";

export type PartGhostAt = { type: ComponentType; symbol: BlockSymbol | null; x: number; z: number };

const nothing = () => {};

/**
 * The part about to be placed, following the pointer. In Blueprint it is the part as drawn there,
 * half clear; in Station and Space it is the part's blueprint outline, so it never reads as solid.
 * It takes no presses, so the table under it still gets the click.
 */
export function PartGhost({ at, palette }: { at: PartGhostAt; palette: ScenePalette }) {
  const group = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const component = useMemo(
    () => newComponent(at.type, "ghost", at.x, at.z, at.symbol ? { symbol: at.symbol } : undefined),
    [at.type, at.symbol, at.x, at.z],
  );
  useLayoutEffect(() => {
    group.current?.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.raycast = nothing;
      object.castShadow = false;
      object.receiveShadow = false;
    });
    invalidate();
  });
  return (
    <group ref={group} userData={{ [GHOST_FLAG]: true }}>
      {palette.theme === "blueprint" ? null : <BlueprintPass style={BLUEPRINT_STYLES[palette.mode]} ghostsOnly />}
      <ComponentMesh
        component={component}
        palette={palette}
        selected={false}
        hovered={false}
        showLabel={false}
        showPosts
        onPointerDown={nothing}
        onPointerOver={nothing}
        onPointerOut={nothing}
      />
    </group>
  );
}
