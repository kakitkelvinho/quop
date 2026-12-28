"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import { Group, Vector3 } from "three";

import { IconButton } from "@/components/builder/builder-icons";
import { COMPONENT_SPECS, componentRadius, type BuilderComponent } from "@/components/builder/types";

/** how far clear of the part's edge the island floats, mm, along the screen's up */
const CLEARANCE_MM = 30;

const up = new Vector3();

/**
 * Place, Flip and Cancel, floating above the part just picked on a touch screen (#485). It is lifted
 * along the camera's own up, not the table's, so it sits above the part on screen from any view
 * and keeps its distance as the zoom changes.
 */
export function PendingPlaceIsland({
  component,
  onPlace,
  onCancel,
  onFlip,
}: {
  component: BuilderComponent | undefined;
  onPlace: () => void;
  onCancel: () => void;
  onFlip?: () => void;
}) {
  const anchor = useRef<Group>(null);
  const camera = useThree((state) => state.camera);
  // Moved on every frame to follow the camera, and also placed when it first renders: the overlay
  // reads its anchor in a frame of its own, which can come before this one's.
  const lift = (target: Vector3 | Group["position"]) => {
    if (!component) return;
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const reach = componentRadius(component) + CLEARANCE_MM;
    target.set(
      component.position[0] + up.x * reach,
      component.position[1] + COMPONENT_SPECS[component.type].top + up.y * reach,
      component.position[2] + up.z * reach,
    );
  };
  useFrame(() => {
    if (anchor.current) lift(anchor.current.position);
  });
  const start = new Vector3();
  lift(start);
  if (!component) return null;
  return (
    <group ref={anchor} position={start}>
      <Html>
        {/* the press stops here, so it is not a press on the table under it */}
        <div className="builderIsland builderPlaceIsland" onPointerDown={(event) => event.stopPropagation()}>
          <IconButton icon="check" label="Place" onClick={onPlace} />
          {onFlip ? <IconButton icon="flip" label="Flip" onClick={onFlip} /> : null}
          <IconButton icon="close" label="Cancel" onClick={onCancel} />
        </div>
      </Html>
    </group>
  );
}
