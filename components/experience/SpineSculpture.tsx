"use client";

import { useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

/** The downloaded anatomical spine, stored locally in public/assets/models. */
export const SPINE_MODEL_URL = "/assets/models/human-spine.glb";

interface SpineSculptureProps {
  /** World height the model is normalised to. */
  height: number;
}

/**
 * Renders the acquired anatomical spine GLB (Grab3D "Human Spine", CC0) as a
 * mirror-polished chrome sculpture. The model keeps its downloaded topology;
 * only its material is replaced here.
 */
export default function SpineSculpture({ height }: SpineSculptureProps) {
  const gltf = useGLTF(SPINE_MODEL_URL);

  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#eef1fa"),
        metalness: 1,
        roughness: 0.042,
        envMapIntensity: 1.12,
        clearcoat: 0.4,
        clearcoatRoughness: 0.03,
        reflectivity: 1,
      }),
    [],
  );

  const model = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.material = material;
        mesh.frustumCulled = false;
      }
    });

    gltf.scene.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const scale = height / Math.max(0.0001, size.y);
    // The offset is applied inside a group that already carries the scale, so
    // it stays in the model's original units.
    return {
      root,
      scale,
      offset: [-centre.x, -centre.y, -centre.z] as [number, number, number],
    };
  }, [gltf.scene, height, material]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <group scale={model.scale}>
      <group position={model.offset}>
        <primitive object={model.root} />
      </group>
    </group>
  );
}

useGLTF.preload(SPINE_MODEL_URL);
