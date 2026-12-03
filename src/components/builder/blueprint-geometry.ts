import { BoxGeometry, BufferGeometry, EdgesGeometry, ExtrudeGeometry, Material, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Vector3 } from "three";

/** what drei's RoundedBox makes: an extruded square with a fine, many-step bevel */
const ROUNDED_BOX_MIN_BEVEL_SEGMENTS = 8;

/**
 * The lines a part's shape is drawn with. A crease sharper than 28° is an
 * edge. A rounded box has none: its corners turn in steps too small to count,
 * so only its outline would show. It is drawn as the box it rounds instead,
 * each edge along the middle of its round, where it lies on the surface.
 */
export function featureEdges(geometry: BufferGeometry): EdgesGeometry {
  const options = geometry instanceof ExtrudeGeometry ? geometry.parameters.options : null;
  if (options?.bevelEnabled && (options.bevelSegments ?? 0) >= ROUNDED_BOX_MIN_BEVEL_SEGMENTS) {
    const radius = options.bevelThickness ?? 0;
    const inset = 2 * radius * (1 - Math.SQRT1_2);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    const sharp = new BoxGeometry(size.x - inset, size.y - inset, size.z - inset).translate(centre.x, centre.y, centre.z);
    const edges = new EdgesGeometry(sharp);
    sharp.dispose();
    return edges;
  }
  return new EdgesGeometry(geometry, 28);
}

export function isBlueprintMaterial(material: Material | Material[]): material is Material {
  return material instanceof MeshStandardMaterial ||
    material instanceof MeshBasicMaterial && material.userData.blueprintDetail === true;
}

export function blueprintSeeThrough(material: Material): boolean {
  return material.transparent && material.opacity < 0.95 ||
    material instanceof MeshPhysicalMaterial && material.transmission > 0;
}
