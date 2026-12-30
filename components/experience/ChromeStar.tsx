"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createStarGeometry } from "./geometry";
import type { SceneLayout } from "./layout";
import { JOURNEY, clamp01, easeInOutCubic, lerp, rangeProgress } from "@/lib/journey";

interface ChromeStarProps {
  progressRef: React.RefObject<number>;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  layout: SceneLayout;
  reducedMotion: boolean;
  quality: "high" | "low";
}

/**
 * The hero object: a real 3D liquid-chrome four-pointed star.
 *
 * - Cursor position tilts it on X and Y with smooth damping; idle drift keeps
 *   it alive when the pointer rests.
 * - Scroll drives it through the chromatic transition: it swirls, grows, moves
 *   toward the camera and turns into liquid rainbow chrome through a shader
 *   injected into the physical chrome material.
 */
export default function ChromeStar({
  progressRef,
  pointerRef,
  layout,
  reducedMotion,
  quality,
}: ChromeStarProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const smooth = useRef({ rx: 0, ry: 0 });
  const chromaUniform = useMemo(() => ({ value: 0 }), []);
  const timeUniform = useMemo(() => ({ value: 0 }), []);

  const geometry = useMemo(
    () =>
      createStarGeometry(
        quality === "high"
          ? { segmentsU: 240, segmentsV: 120 }
          : { segmentsU: 168, segmentsV: 84 },
      ),
    [quality],
  );

  const material = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#e6e8ef"),
      metalness: 1,
      roughness: 0.06,
      envMapIntensity: 1.75,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      iridescence: 0.42,
      iridescenceIOR: 1.75,
      iridescenceThicknessMinimum: 160,
      iridescenceThicknessMaximum: 620,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uChroma = chromaUniform;
      shader.uniforms.uTime = timeUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uChroma;
uniform float uTime;
varying float vFlow;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
float starFlow = sin(position.x * 2.1 + uTime * 0.9) * cos(position.y * 1.7 - uTime * 0.7) * sin(position.z * 2.6 + position.x * 0.8);
vFlow = starFlow;
transformed += normal * starFlow * 0.085 * uChroma;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uChroma;
varying float vFlow;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `{
  vec3 starN = normalize(normal);
  vec3 starV = normalize(vViewPosition);
  float starNdv = clamp(dot(starN, starV), 0.0, 1.0);
  float starFres = pow(1.0 - starNdv, 1.6);

  // Spectral colour bands. They slide with the viewing angle, the flow noise
  // and the scroll progress, so the surface reads as liquid dispersion over chrome.
  float starBend = starNdv * 2.1 + starN.y * 0.6 + starN.x * 0.25 + starN.z * 0.35 + vFlow * 1.1;
  vec3 starRainbow = 0.5 + 0.5 * cos(6.28318 * (starBend * 1.15 + uChroma * 0.8 + vec3(0.0, 0.33, 0.67)));
  float starMask = smoothstep(0.02, 0.5, uChroma);

  // Keep the chrome's light/dark structure (so it stays metal), tint it, then
  // add spectral rims and glints where the surface catches light.
  float starLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  float starRim = pow(1.0 - starNdv, 2.4);
  float starGlint = smoothstep(0.45, 1.0, starLum);
  vec3 starTinted = outgoingLight * (0.3 + 1.3 * starRainbow);
  vec3 starChroma = starTinted + starRainbow * (starRim * 1.0 + starGlint * 0.55) + vec3(0.015);
  outgoingLight = mix(outgoingLight, starChroma, starMask);
}
#include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => "soai-chrome-star-v1";
    return mat;
  }, [chromaUniform, timeUniform]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const p = progressRef.current ?? 0;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const idle = reducedMotion ? 0 : 1;
    const pointer = pointerRef.current ?? { x: 0, y: 0 };

    timeUniform.value = t;
    chromaUniform.value = clamp01(rangeProgress(p, JOURNEY.chromaStart, JOURNEY.chromaPeak) * 1.12);

    // Cursor tilt with smooth damping plus a slow idle drift.
    const s = smooth.current;
    const k = 1 - Math.exp(-dt * 3.2);
    const pointerStrength = layout.isMobile ? 0.4 : 1;
    const targetRx = -pointer.y * 0.42 * pointerStrength + Math.sin(t * 0.17 + 1) * 0.1 * idle;
    const targetRy = pointer.x * 0.62 * pointerStrength + 0.28 + Math.sin(t * 0.21) * 0.16 * idle;
    s.rx += (targetRx - s.rx) * k;
    s.ry += (targetRy - s.ry) * k;

    const hero = layout.starHero;
    const mid = layout.starTransition;
    const T = easeInOutCubic(rangeProgress(p, JOURNEY.chromaStart, JOURNEY.chromaPeak));
    const T2 = easeInOutCubic(rangeProgress(p, JOURNEY.chromaPeak, JOURNEY.chromaEnd));

    let x = hero.x;
    let y = hero.y + Math.sin(t * 0.6) * 0.05 * idle;
    let z = 0;
    let scale = hero.scale * (1 + Math.sin(t * 0.5) * 0.012 * idle);
    let rx = s.rx;
    let ry = s.ry;
    let rz = Math.PI / 9 + Math.sin(t * 0.13) * 0.12 * idle;

    if (T > 0) {
      x = lerp(hero.x, mid.x, T);
      y = lerp(hero.y, mid.y, T);
      z = mid.z * T * T;
      scale = Math.exp(lerp(Math.log(hero.scale), Math.log(mid.scale), Math.pow(T, 1.25)));
      rx += T * 0.45;
      ry += T * 1.55;
      rz += T * 2.6;
    }

    if (T2 > 0) {
      x = lerp(mid.x, mid.x + 0.5, T2);
      y = lerp(mid.y, mid.y + 0.3, T2);
      z = lerp(mid.z, layout.cameraZ + 0.5, T2);
      scale = Math.exp(lerp(Math.log(mid.scale), Math.log(mid.scale * 1.2), T2));
      rx += T2 * 0.25;
      ry += T2 * 0.8;
      rz += T2 * 1.4;
    }

    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.setScalar(scale);
    mesh.visible = p < JOURNEY.chromaEnd - 0.001;
  });

  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} />;
}
