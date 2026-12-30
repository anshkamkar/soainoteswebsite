"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import type { Subject } from "@/lib/library";
import { useNotebookTransition } from "@/components/NotebookTransition";
import { JOURNEY, clamp01, easeInOutCubic, lerp } from "@/lib/journey";
import { createSpineGeometry } from "./geometry";
import NotebookCard from "./NotebookCard";
import { CARD_H, CARD_W, cardDensityScale, getCardFinal, type SceneLayout } from "./layout";

interface LibrarySceneProps {
  subjects: Subject[];
  progressRef: React.RefObject<number>;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  layout: SceneLayout;
  reducedMotion: boolean;
  quality: "high" | "low";
}

interface Pose {
  x: number;
  y: number;
  z: number;
}

/** Position of card `index` on its spiral path for convergence amount `e`. */
function cardPose(index: number, count: number, layout: SceneLayout, e: number): Pose {
  const final = getCardFinal(index, count, layout);
  const theta = final.theta - layout.orbitSweep * (1 - e);
  const radius = lerp(final.radius + layout.spiralSpread, final.radius, e);
  const centre = (count - 1) / 2;
  const yStart = final.y + (centre - index) * layout.spiralRise;

  return {
    x: layout.spine.x + final.xBase + radius * Math.sin(theta),
    y: lerp(yStart, final.y, e),
    z: layout.spine.z + final.zBase + radius * Math.cos(theta),
  };
}

const BACKDROP_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BACKDROP_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uAspect;
varying vec2 vUv;
void main() {
  // Deep violet studio haze behind the spine, fading to black at the edges.
  vec2 p = (vUv - vec2(0.68, 0.52)) * vec2(uAspect, 1.0) * 2.0;
  float r = length(p);
  vec3 core = vec3(0.105, 0.064, 0.205);
  vec3 mid = vec3(0.040, 0.025, 0.082);
  vec3 edge = vec3(0.004, 0.003, 0.010);
  vec3 col = mix(core, mid, smoothstep(0.0, 0.6, r));
  col = mix(col, edge, smoothstep(0.35, 1.25, r));
  float haze = 0.5 + 0.5 * sin(vUv.y * 7.0 + vUv.x * 4.0 + uTime * 0.12);
  col += vec3(0.012, 0.008, 0.024) * haze;
  gl_FragColor = vec4(col, 1.0);
}
`;

const DUST_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aSeed;
uniform float uTime;
uniform float uPixelRatio;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.y = mod(p.y + uTime * (0.04 + aSeed * 0.12) + 10.0, 20.0) - 10.0;
  p.x += sin(uTime * 0.25 + aSeed * 24.0) * 0.05;
  p.z += cos(uTime * 0.2 + aSeed * 17.0) * 0.04;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (1.6 + aSize * 5.0) * uPixelRatio * (7.0 / max(0.5, -mv.z));
  float twinkle = 0.4 + 0.6 * (0.5 + 0.5 * sin(uTime * (0.5 + aSeed * 1.6) + aSeed * 31.0));
  vAlpha = twinkle * smoothstep(10.0, 7.4, abs(p.y));
}
`;

const DUST_FRAGMENT = /* glsl */ `
precision mediump float;
uniform float uOpacity;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.06, d);
  gl_FragColor = vec4(vec3(0.82, 0.80, 1.0), a * a * vAlpha * uOpacity);
}
`;

function createDustGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const rx = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const ry = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const rz = Math.sin(i * 419.2 + 371.9) * 43758.5453;
    const rs = Math.sin(i * 97.3 + 41.1) * 43758.5453;
    const a = rx - Math.floor(rx);
    const b = ry - Math.floor(ry);
    const c = rz - Math.floor(rz);
    const s = rs - Math.floor(rs);
    // Denser near the column, thinning outward.
    const radius = 0.25 + Math.pow(a, 0.7) * 3.1;
    const theta = b * Math.PI * 2;
    positions[i * 3] = Math.cos(theta) * radius;
    positions[i * 3 + 1] = (c * 2 - 1) * 10;
    positions[i * 3 + 2] = Math.sin(theta) * radius;
    sizes[i] = s;
    seeds[i] = (s * 7.13) % 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  return geometry;
}

/**
 * The chrome spine, its violet dust cloud and the floating glass notebooks
 * that spiral around it. Scroll drives the convergence: cards sweep around the
 * spine, rise along it and settle into their final positions, where they
 * become clickable.
 */
export default function LibraryScene({
  subjects,
  progressRef,
  pointerRef,
  layout,
  reducedMotion,
  quality,
}: LibrarySceneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const spineRef = useRef<THREE.Group>(null);
  const slotRefs = useRef<Array<THREE.Group | null>>([]);
  const [hovered, setHovered] = useState<string | null>(null);

  const { camera, gl, size } = useThree();
  const { open } = useNotebookTransition();
  const router = useRouter();

  const spineGeometry = useMemo(
    () => createSpineGeometry(quality === "high" ? 20 : 14, 9.2, quality === "high" ? "high" : "low"),
    [quality],
  );
  const spineMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#e4e2f4"),
        metalness: 1,
        roughness: 0.085,
        envMapIntensity: 1.8,
        clearcoat: 1,
        clearcoatRoughness: 0.035,
        iridescence: 0.42,
        iridescenceIOR: 1.7,
        iridescenceThicknessMinimum: 160,
        iridescenceThicknessMaximum: 640,
      }),
    [],
  );

  const backdropUniforms = useMemo(() => ({ uTime: { value: 0 }, uAspect: { value: 1.6 } }), []);
  const backdropMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: BACKDROP_VERTEX,
        fragmentShader: BACKDROP_FRAGMENT,
        uniforms: backdropUniforms,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    [backdropUniforms],
  );
  const backdropGeometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);

  const dustCount = quality === "high" ? 1700 : 750;
  const dustGeometry = useMemo(() => createDustGeometry(dustCount), [dustCount]);
  const dustUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 0 },
    }),
    [],
  );
  const dustMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
        uniforms: dustUniforms,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [dustUniforms],
  );

  useEffect(() => {
    return () => {
      spineGeometry.dispose();
      spineMaterial.dispose();
      backdropGeometry.dispose();
      backdropMaterial.dispose();
      dustGeometry.dispose();
      dustMaterial.dispose();
    };
  }, [spineGeometry, spineMaterial, backdropGeometry, backdropMaterial, dustGeometry, dustMaterial]);

  useEffect(() => {
    backdropUniforms.uAspect.value = size.width / Math.max(1, size.height);
  }, [size.width, size.height, backdropUniforms]);

  // Pointer cursor + route prefetch for the hovered card.
  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);

  useEffect(() => {
    if (!hovered) return;
    const subject = subjects.find((item) => item.slug === hovered);
    if (subject) router.prefetch(`/subjects/${subject.slug}`);
  }, [hovered, subjects, router]);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;

    const p = progressRef.current ?? 0;
    const visible = p >= JOURNEY.libraryReveal - 0.012;
    if (group.visible !== visible) group.visible = visible;
    if (!visible) return;

    const t = state.clock.elapsedTime;
    const idle = reducedMotion ? 0 : 1;
    const pointer = pointerRef.current ?? { x: 0, y: 0 };
    const q = clamp01((p - JOURNEY.libraryStart) / (JOURNEY.libraryEnd - JOURNEY.libraryStart));
    const e = q >= 0.985 ? 1 : easeInOutCubic(q);
    const count = subjects.length;

    // Whole composition drifts slightly with the pointer.
    group.rotation.y = pointer.x * 0.045 * idle;
    group.rotation.x = -pointer.y * 0.03 * idle;

    backdropUniforms.uTime.value = reducedMotion ? 0 : t;
    dustUniforms.uTime.value = reducedMotion ? 0 : t;
    dustUniforms.uPixelRatio.value = gl.getPixelRatio();
    dustUniforms.uOpacity.value = lerp(0.55, 0.95, clamp01(e * 1.4));

    const spine = spineRef.current;
    if (spine) {
      spine.position.set(
        layout.spine.x,
        layout.spine.y + lerp(-1.1, 0, e) + Math.sin(t * 0.32) * 0.05 * idle,
        layout.spine.z,
      );
      spine.rotation.y = lerp(-1.2, 0.06, e) + Math.sin(t * 0.24) * 0.07 * idle;
      const squash = lerp(0.88, 1, e);
      spine.scale.set(layout.spine.scale * squash, layout.spine.scale, layout.spine.scale * squash);
    }

    for (let i = 0; i < count; i += 1) {
      const slot = slotRefs.current[i];
      if (!slot) continue;
      const pose = cardPose(i, count, layout, e);
      const float = Math.sin(t * 0.72 + i * 1.6) * 0.03 * idle * e;
      const y = pose.y + float;
      slot.position.set(pose.x, y, pose.z);

      // Turn each card partly toward the camera so its face stays readable.
      const faceY = Math.atan2(camera.position.x - pose.x, camera.position.z - pose.z) * 0.62;
      slot.rotation.set(
        -0.03 + Math.sin(t * 0.5 + i) * 0.014 * idle,
        faceY,
        (i % 2 === 0 ? 1 : -1) * 0.014 + Math.sin(t * 0.42 + i * 2.1) * 0.01 * idle,
      );
    }
  });

  const handleOver = useCallback((event: ThreeEvent<PointerEvent>, slug: string) => {
    if (!groupRef.current?.visible) return;
    event.stopPropagation();
    setHovered(slug);
  }, []);

  const handleOut = useCallback((event: ThreeEvent<PointerEvent>, slug: string) => {
    event.stopPropagation();
    setHovered((current) => (current === slug ? null : current));
  }, []);

  const handleClick = useCallback(
    (event: ThreeEvent<MouseEvent>, subject: Subject, index: number) => {
      if (!groupRef.current?.visible) return;
      event.stopPropagation();

      const slot = slotRefs.current[index];
      if (!slot) return;
      slot.updateWorldMatrix(true, true);

      // Project the card's screen rectangle so the page transition can grow
      // out of the exact glass panel the user clicked.
      const bounds = gl.domElement.getBoundingClientRect();
      const project = (localX: number, localY: number) => {
        const v = new THREE.Vector3(localX, localY, 0).applyMatrix4(slot.matrixWorld).project(camera);
        return {
          x: (v.x * 0.5 + 0.5) * bounds.width + bounds.left,
          y: (-v.y * 0.5 + 0.5) * bounds.height + bounds.top,
        };
      };
      const cornerA = project(-CARD_W / 2, CARD_H / 2);
      const cornerB = project(CARD_W / 2, -CARD_H / 2);
      const width = Math.abs(cornerB.x - cornerA.x);
      const height = Math.abs(cornerB.y - cornerA.y);
      const rect =
        width > 24 && height > 24 && Number.isFinite(width) && Number.isFinite(height)
          ? {
              top: Math.min(cornerA.y, cornerB.y),
              left: Math.min(cornerA.x, cornerB.x),
              width,
              height,
            }
          : null;

      setHovered(null);
      open({
        href: `/subjects/${subject.slug}`,
        title: subject.name,
        code: subject.code,
        index: subject.index,
        rect,
      });
    },
    [camera, gl, open],
  );

  const cardScale = layout.cardScale * cardDensityScale(subjects.length);

  return (
    <group ref={groupRef} visible={false}>
      {/* Violet studio backdrop behind the sculpture. */}
      <mesh
        geometry={backdropGeometry}
        material={backdropMaterial}
        frustumCulled={false}
        renderOrder={-10}
      />

      {/* Suspended dust cloud around the spine. */}
      <points
        geometry={dustGeometry}
        material={dustMaterial}
        position={[layout.spine.x, 0, layout.spine.z]}
        frustumCulled={false}
        renderOrder={0}
      />

      <group ref={spineRef} position={[layout.spine.x, layout.spine.y, layout.spine.z]}>
        <mesh geometry={spineGeometry} material={spineMaterial} />
      </group>

      {subjects.map((subject, index) => (
        <group
          key={subject.slug}
          ref={(node) => {
            slotRefs.current[index] = node;
          }}
          scale={cardScale}
          onPointerOver={(event) => handleOver(event, subject.slug)}
          onPointerOut={(event) => handleOut(event, subject.slug)}
          onClick={(event) => handleClick(event, subject, index)}
        >
          <NotebookCard
            subject={subject}
            index={index}
            hovered={hovered === subject.slug}
            pointerRef={pointerRef}
            reducedMotion={reducedMotion}
          />
        </group>
      ))}
    </group>
  );
}
