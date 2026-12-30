"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { JOURNEY, clamp01, rangeProgress } from "@/lib/journey";

interface ChromaticPortalProps {
  progressRef: React.RefObject<number>;
  reducedMotion: boolean;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Full-screen optical shader for the chromatic phase.
 *
 * The screen is treated as a four-armed star-shaped lens. A flowing liquid
 * field is evaluated at three slightly different radii for R, G and B, so the
 * mirror-like bands split into real dispersion fringes: white-hot ridges,
 * spectral rainbow bands and deep black lobes. An aperture shaped like the
 * star then opens from the centre so the viewer travels "through" the star
 * into the library behind it. Everything is driven by scroll progress.
 */
const FRAGMENT = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uReveal;
uniform float uOpen;
uniform float uAspect;
uniform float uDisp;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + vec2(17.3, 9.2);
    amp *= 0.5;
  }
  return sum;
}

// Signed distance-ish field of a four-armed pinwheel star, warped by liquid noise.
float starField(vec2 q, float t) {
  float r = length(q);
  float a = atan(q.y, q.x) + 0.52 * r - 0.22 * t;
  float arm = pow(abs(cos(2.0 * a)), 1.4);
  float radius = mix(0.18, 1.62, arm);
  radius += 0.2 * (fbm(q * 1.5 + vec2(t * 0.05, -t * 0.04)) - 0.5) * 2.0;
  return r - radius;
}

// Mirror-chrome contour pattern that flows along the star arms.
float chromeField(vec2 q, float t) {
  float d = starField(q, t);
  float flow = fbm(q * 1.9 + vec2(-t * 0.07, t * 0.055));
  float c1 = sin(d * 7.5 + flow * 4.5 - t * 0.36);
  float c2 = sin(d * 15.0 - flow * 5.5 + q.x * 1.6 + q.y * 1.2 + t * 0.22);
  return 0.74 * c1 + 0.26 * c2;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
  float t = uTime;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Dispersion: the same field sampled at three radial scales. It fades out
  // near the centre so the core stays a clean white flare, not rainbow noise.
  float dd = 0.032 * uDisp * smoothstep(0.06, 0.55, r);
  float vR = chromeField(p * (1.0 + dd), t);
  float vG = chromeField(p, t);
  float vB = chromeField(p * (1.0 - dd), t);
  vec3 disp = vec3(vR, vG, vB);

  // Contrast curve: blacks stay deep, ridges burn to white.
  vec3 chrome = smoothstep(vec3(-0.42), vec3(0.66), disp);
  float lum = dot(chrome, vec3(0.2126, 0.7152, 0.0722));

  // Spectral colour appears where the channels separate, so the image stays
  // bright white-silver and black with prismatic fringes on the contours.
  float sf = starField(p, t);
  float flow = fbm(p * 2.0 + vec2(t * 0.06, -t * 0.05));
  float split = max(max(abs(vR - vG), abs(vG - vB)), abs(vR - vB));
  vec3 spectral = 0.5 + 0.5 * cos(6.28318 * (sf * 1.1 + flow * 1.5 + t * 0.06 + vec3(0.0, 0.33, 0.67) + (disp - 0.5) * 0.25));
  spectral = pow(spectral, vec3(1.35));

  vec3 col = vec3(lum);
  float fringe = smoothstep(0.14, 0.62, split) * smoothstep(0.05, 0.4, r);
  col = mix(col, spectral * (0.42 + 0.85 * lum), fringe * 0.64);

  // White-hot core flare and rims along the star ridges.
  float ridge = smoothstep(0.07, 0.0, abs(sf - 0.06));
  col += vec3(1.0) * ridge * 0.5;
  col += vec3(1.0) * smoothstep(0.4, 0.0, r) * 0.55;
  col *= 0.9 + 0.2 * smoothstep(0.0, 0.6, r);

  // Star-shaped aperture that opens outward as the viewer passes through.
  float petal = pow(abs(cos(2.0 * (ang - 0.28))), 1.4);
  float holeR = pow(uOpen, 1.3) * 2.1 + pow(uOpen, 2.2) * 3.0 * mix(0.55, 1.0, petal);
  float holeField = r - holeR;
  float aperture = smoothstep(-0.015, 0.1, holeField);
  // Bright fringe on the opening edge.
  float edge = smoothstep(0.18, 0.0, abs(holeField)) * smoothstep(0.0, 0.15, uOpen);
  col += vec3(1.0) * edge * 0.9;

  float alpha = aperture * uReveal;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export default function ChromaticPortal({ progressRef, reducedMotion }: ChromaticPortalProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const size = useThree((state) => state.size);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uOpen: { value: 0 },
      uAspect: { value: 1.6 },
      uDisp: { value: 1 },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    [uniforms],
  );

  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useEffect(() => {
    uniforms.uAspect.value = size.width / Math.max(1, size.height);
  }, [size.width, size.height, uniforms]);

  // Reveal window: in during the expansion, out while the aperture opens.
  const revealStart = JOURNEY.chromaPeak - 0.075;
  const revealFull = JOURNEY.chromaPeak - 0.015;
  const openStart = JOURNEY.chromaPeak + 0.035;
  const openEnd = JOURNEY.chromaEnd + 0.01;

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const p = progressRef.current ?? 0;

    const visible = p > revealStart && p < openEnd;
    if (mesh.visible !== visible) mesh.visible = visible;
    if (!visible) return;

    uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime;
    uniforms.uReveal.value = clamp01(rangeProgress(p, revealStart, revealFull));
    uniforms.uOpen.value = clamp01(rangeProgress(p, openStart, openEnd));
    uniforms.uDisp.value = 0.55 + 0.45 * clamp01(rangeProgress(p, JOURNEY.chromaStart, JOURNEY.chromaPeak));
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={20}
      visible={false}
    />
  );
}
