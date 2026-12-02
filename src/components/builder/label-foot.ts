import { Matrix4, Mesh, Vector3, type Object3D } from "three";

export const LABEL_FOOT_NAME = "pedestal-foot";
const FOOT_SLICE_HEIGHT_MM = 6;

/** Use the declared foot where present, so low-hanging optics do not become the pedestal. */
export function measureLabelFoot(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const isFoot = (object: Object3D) => {
    for (let node: Object3D | null = object; node; node = node.parent) {
      if (node.name === LABEL_FOOT_NAME) return true;
      if (node === root) break;
    }
    return false;
  };
  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !object.geometry.attributes.position) return;
    // Selection traces surround the hardware but are not part of its footprint.
    if (object.geometry.type === "RingGeometry" && !isFoot(object)) return;
    meshes.push(object);
  });
  const tagged = meshes.filter(isFoot);
  for (const mesh of meshes) if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const point = new Vector3();
  const vertices: { x: number; y: number; z: number }[] = [];
  for (const mesh of tagged.length ? tagged : meshes) {
    // A cable resting on the table is not the component's pedestal.
    if (mesh.geometry.type === "TubeGeometry" && !isFoot(mesh)) continue;
    const transform = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    const position = mesh.geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(transform);
      vertices.push({ x: point.x, y: point.y, z: point.z });
    }
  }
  let yMm = Infinity;
  for (const vertex of vertices) yMm = Math.min(yMm, vertex.y);
  if (!Number.isFinite(yMm)) yMm = 0;
  const footVertices = vertices.filter((vertex) => vertex.y <= yMm + FOOT_SLICE_HEIGHT_MM);
  const xMm = footVertices.length ? (Math.min(...footVertices.map((vertex) => vertex.x)) + Math.max(...footVertices.map((vertex) => vertex.x))) / 2 : 0;
  const zMm = footVertices.length ? (Math.min(...footVertices.map((vertex) => vertex.z)) + Math.max(...footVertices.map((vertex) => vertex.z))) / 2 : 0;
  let radiusMm = 0;
  for (const vertex of footVertices) radiusMm = Math.max(radiusMm, Math.hypot(vertex.x - xMm, vertex.z - zMm));
  return { xMm, yMm, zMm, radiusMm, meshes };
}
