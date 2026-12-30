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
 * The hero object: a real 3D polished liquid-chrome four-armed star.
 *
 * - Cursor position tilts it on X and Y with smooth damping; a slow idle
 *   rotation keeps it alive when the pointer rests.
 * - Scroll drives it through the chromatic transition: it swirls on several
 *   axes, grows, moves to the centre and expands past the camera. A custom
 *   shader stage in the physical material adds flowing displacement and
 *   spectral dispersion as it charges up.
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
          ? { segmentsU: 288, segmentsV: 144 }
          : { segmentsU: 176, segmentsV: 88 },
      ),
    [quality],
  );

  const material = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#ffffff"),
      metalness: 1,
      roughness: 0.035,
      envMapIntensity: 2.45,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      iridescence: 0.22,
      iridescenceIOR: 1.65,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 560,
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
transformed += normal * starFlow * 0.09 * uChroma;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uChroma;
uniform float uTime;
varying float vFlow;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `{
  vec3 starN = normalize(normal);
  vec3 starV = normalize(vViewPosition);
  float starNdv = clamp(dot(starN, starV), 0.0, 1.0);
  float starFres = pow(1.0 - starNdv, 2.0);

  // Spectral bands that slide with viewing angle, flow noise and scroll.
  float starBend = starN.y * 0.8 + starN.x * 0.35 + starN.z * 0.3 + vFlow * 0.9 + uTime * 0.05;
  vec3 starRainbow = 0.5 + 0.5 * cos(6.28318 * (starBend * 1.35 + uChroma * 0.9 + vec3(0.0, 0.33, 0.67)));
  float starMask = smoothstep(0.48, 1.0, uChroma);

  // Keep the chrome silver: only a light tint across the body, and spectral
  // colour concentrated on the grazing rims and hot glints.
  float starLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  float starGlint = smoothstep(0.55, 1.0, starLum);
  vec3 starTinted = outgoingLight * (0.86 + 0.32 * starRainbow);
  vec3 starChroma = starTinted + starRainbow * (starFres * 0.75 + starGlint * 0.35);
  outgoingLight = mix(outgoingLight, starChroma, starMask);
}
#include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => "soai-chrome-star-v2";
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
    chromaUniform.value = clamp01(rangeProgress(p, JOURNEY.chromaStart, JOURNEY.chromaPeak) * 1.25);

    // Cursor tilt with smooth damping plus a slow idle drift.
    const s = smooth.current;
    const k = 1 - Math.exp(-dt * 3.2);
    const pointerStrength = layout.isMobile ? 0.4 : 1;
    const targetRx = -pointer.y * 0.42 * pointerStrength + Math.sin(t * 0.17 + 1) * 0.1 * idle;
    const targetRy = pointer.x * 0.62 * pointerStrength + 0.3 + Math.sin(t * 0.21) * 0.16 * idle;
    s.rx += (targetRx - s.rx) * k;
    s.ry += (targetRy - s.ry) * k;

    const hero = layout.starHero;
    const mid = layout.starTransition;
    const T = easeInOutCubic(rangeProgress(p, JOURNEY.chromaStart, JOURNEY.chromaPeak));
    // The final push into the camera happens quickly; the portal shader then
    // covers the frame and the star bows out behind it.
    const T2 = easeInOutCubic(rangeProgress(p, JOURNEY.chromaPeak, JOURNEY.chromaPeak + 0.03));

    let x = hero.x;
    let y = hero.y + Math.sin(t * 0.6) * 0.05 * idle;
    let z = 0;
    let scale = hero.scale * (1 + Math.sin(t * 0.5) * 0.012 * idle);
    let rx = s.rx + Math.sin(t * 0.23) * 0.06 * idle;
    let ry = s.ry + t * 0.04 * idle;
    let rz = Math.PI / 9 + Math.sin(t * 0.13) * 0.12 * idle;

    if (T > 0) {
      x = lerp(hero.x, mid.x, T);
      y = lerp(hero.y, mid.y, T);
      z = lerp(0, mid.z, T);
      scale = Math.exp(lerp(Math.log(hero.scale), Math.log(mid.scale), Math.pow(T, 1.35)));
      rx += T * 1.5;
      ry += T * 3.2;
      rz += T * 2.4;
    }

    if (T2 > 0) {
      x = lerp(mid.x, mid.x + 0.25, T2);
      y = lerp(mid.y, mid.y + 0.12, T2);
      z = lerp(mid.z, mid.z + 1.6, T2);
      scale *= 1 + T2 * 0.35;
      rx += T2 * 0.4;
      ry += T2 * 1.2;
      rz += T2 * 1.0;
    }

    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.setScalar(scale);
    mesh.visible = p < JOURNEY.chromaPeak + 0.02;
  });

  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} />;
}
