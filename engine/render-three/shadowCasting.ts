import type { Material, Mesh } from "three";

/**
 * Whether light passes through the whole surface (window glass). A shadow map has
 * no notion of opacity, so such a mesh would block the sun like a wall. Cut-out
 * surfaces that only blend at their texture's alpha (leaf cards) stay casters.
 */
function isSeeThrough(material: Material): boolean {
  return material.transparent && material.opacity < 1;
}

/** Applies the authored cast-shadow setting; a mesh made only of see-through materials never casts. */
export function setMeshCastShadow(mesh: Mesh, castShadow: boolean): void {
  mesh.userData.authoredCastShadow = castShadow;
  refreshMeshCastShadow(mesh);
}

/** Re-evaluates a mesh set through {@link setMeshCastShadow} after its material was replaced. */
export function refreshMeshCastShadow(mesh: Mesh): void {
  const authored: unknown = mesh.userData.authoredCastShadow;
  if (typeof authored !== "boolean") return;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  mesh.castShadow = authored && !(materials.length > 0 && materials.every(isSeeThrough));
}
