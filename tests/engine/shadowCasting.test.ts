/**
 * See-through surfaces (window glass) must not block the sun: a shadow map ignores
 * opacity. Cut-out leaf cards keep casting, and the rule follows the material a
 * mesh ends up with, not the one its glTF shipped.
 */
import assert from "node:assert/strict";
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { createInstancedModelGroup } from "../../engine/render-three/models";
import { setMeshCastShadow } from "../../engine/render-three/shadowCasting";
import { applyMaterialSlotOverrides } from "../../src/scene/assetMaterialSlotsLoader";

type Check = (label: string, fn: () => void) => void;

const wall = () => new MeshStandardMaterial({ name: "wall" });
const glass = () => new MeshStandardMaterial({ name: "glass", transparent: true, opacity: 0.14 });
const leaves = () => new MeshStandardMaterial({ name: "leaves", transparent: true, opacity: 1 });

function build(materials: MeshStandardMaterial[], castShadow = true) {
  const scene = new Group();
  for (const material of materials) scene.add(new Mesh(new BoxGeometry(1, 1, 1), material));
  return createInstancedModelGroup({
    assetId: "window", gltf: { scene } as unknown as GLTF, items: [{ matrix: new Matrix4(), hidden: false }], castShadow, receiveShadow: true,
  });
}

export function registerShadowCastingTests(check: Check): void {
  check("shadow casting: glass lets the sun through, its wall and leaf cards still cast", () => {
    assert.deepEqual(build([wall(), glass(), leaves()]).meshes.map((mesh) => mesh.castShadow), [true, false, true]);
    assert.deepEqual(build([wall(), glass()], false).meshes.map((mesh) => mesh.castShadow), [false, false]);
  });

  check("shadow casting: an assigned material slot decides, in both directions", () => {
    const { group, meshes } = build([wall(), glass()]);
    const assigned = new Map([["m-glass", glass()], ["m-wall", wall()]]);
    applyMaterialSlotOverrides(group, { schema: 1, slots: ["m-glass", "m-wall"] }, (id) => assigned.get(id));
    assert.deepEqual(meshes.map((mesh) => mesh.castShadow), [false, true]);
  });

  check("shadow casting: a mesh with any solid material casts; one nobody configured is left alone", () => {
    const mixed = new Mesh(new BoxGeometry(1, 1, 1), [wall(), glass()]);
    setMeshCastShadow(mixed, true);
    assert.equal(mixed.castShadow, true);
    const root = new Group();
    const untouched = new Mesh(new BoxGeometry(1, 1, 1), wall());
    root.add(untouched);
    applyMaterialSlotOverrides(root, { schema: 1, slots: ["m-glass"] }, () => glass());
    assert.equal(untouched.castShadow, false);
  });
}
