"use client";

import { Suspense, useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import type * as THREE from "three";
import type { Subject } from "@/lib/library";
import ChromeStar from "./ChromeStar";
import LibraryScene from "./LibraryScene";
import Studio from "./Studio";
import { getSceneLayout } from "./layout";

interface HomeExperienceProps {
  subjects: Subject[];
  progressRef: React.RefObject<number>;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
  quality: "high" | "low";
}

function Scene({
  subjects,
  progressRef,
  pointerRef,
  reducedMotion,
  quality,
}: HomeExperienceProps) {
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const layout = useMemo(() => getSceneLayout(size.width, size.height), [size.width, size.height]);

  // Keep the projection matched to the responsive composition.
  useEffect(() => {
    camera.fov = layout.fov;
    camera.position.set(0, 0, layout.cameraZ);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, layout]);

  return (
    <>
      <Studio quality={quality} />
      <ChromeStar
        progressRef={progressRef}
        pointerRef={pointerRef}
        layout={layout}
        reducedMotion={reducedMotion}
        quality={quality}
      />
      <LibraryScene
        subjects={subjects}
        progressRef={progressRef}
        pointerRef={pointerRef}
        layout={layout}
        reducedMotion={reducedMotion}
        quality={quality}
      />
    </>
  );
}

/**
 * Client-only 3D layer for the home page. One fixed WebGL canvas renders the
 * whole journey: the chrome star, the chromatic transition and the spine library.
 */
export default function HomeExperience(props: HomeExperienceProps) {
  const { quality } = props;

  return (
    <Canvas
      dpr={[1, quality === "high" ? 1.7 : 1.25]}
      gl={{
        antialias: true,
        alpha: false,
        stencil: false,
        depth: true,
        powerPreference: "high-performance",
      }}
      camera={{ fov: 35, near: 0.1, far: 90, position: [0, 0, 7.6] }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 1);
        gl.toneMappingExposure = 1.06;
      }}
      style={{ width: "100%", height: "100%", touchAction: "pan-y" }}
    >
      <Suspense fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}
