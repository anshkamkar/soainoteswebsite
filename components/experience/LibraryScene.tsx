"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import type { Subject } from "@/lib/library";
import { useNotebookTransition } from "@/components/NotebookTransition";
import { JOURNEY, clamp01, easeInOutCubic, easeOutCubic, lerp } from "@/lib/journey";
import NotebookCard from "./NotebookCard";
import SpineSculpture from "./SpineSculpture";
import { CARD_H, CARD_W, cardDensityScale, type SceneLayout } from "./layout";

interface LibrarySceneProps {
  subjects: Subject[];
  progressRef: React.RefObject<number>;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  layout: SceneLayout;
  reducedMotion: boolean;
  quality: "high" | "low";
}

/** Wraps an angle into (-PI, PI]. */
function wrapSigned(angle: number): number {
  const twoPi = Math.PI * 2;
  let wrapped = (angle + Math.PI) % twoPi;
  if (wrapped < 0) wrapped += twoPi;
  return wrapped - Math.PI;
}

/** 0 when a panel is on the far side of the helix, 1 at the camera-facing slot. */
function focusWeight(cosAngle: number): number {
  const t = clamp01((cosAngle - 0.42) / 0.58);
  return t * t * (3 - 2 * t);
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
uniform vec2 uCenter;
varying vec2 vUv;
void main() {
  // Deep violet studio haze behind the spine, fading to black at the edges.
  vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0) * 2.0;
  float r = length(p);
  vec3 core = vec3(0.098, 0.058, 0.198);
  vec3 mid = vec3(0.035, 0.022, 0.076);
  vec3 edge = vec3(0.003, 0.002, 0.008);
  vec3 col = mix(core, mid, smoothstep(0.0, 0.6, r));
  col = mix(col, edge, smoothstep(0.35, 1.25, r));
  float haze = 0.5 + 0.5 * sin(vUv.y * 7.0 + vUv.x * 4.0 + uTime * 0.12);
  col += vec3(0.010, 0.006, 0.020) * haze;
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
  float twinkle = 0.32 + 0.68 * (0.5 + 0.5 * sin(uTime * (0.5 + aSeed * 1.6) + aSeed * 31.0));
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
    const radius = 0.16 + Math.pow(a, 0.85) * 2.9;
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
 * The library sculpture: the downloaded chrome spine at the centre, and the
 * glass notebooks arranged as one genuine 3D helical staircase around it.
 *
 * Scroll drives one coordinated formation:
 *  - the whole helix turns around the spine's vertical axis (one full turn
 *    over the library scroll, so each notebook comes to the front in turn);
 *  - the spine turns with the helix and the whole formation rises;
 *  - the panel nearest the camera slides forward, grows and squares up to the
 *    viewer; as it leaves the focus arc it settles back onto the helix.
 * Nothing is repositioned per card, so the spiral keeps its shape in both
 * scroll directions.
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
  const spiralRef = useRef<THREE.Group>(null);
  const spineRef = useRef<THREE.Group>(null);
  const slotRefs = useRef<Array<THREE.Group | null>>([]);
  // Per-panel front/back signal (1 = camera side, 0 = far side). Far panels
  // fade their lettering so it never ghosts through the focus panel.
  const depthRefs = useRef<Array<{ current: number }>>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const openingRef = useRef<{ index: number; startedAt: number } | null>(null);

  const { camera, gl, size } = useThree();
  const { open } = useNotebookTransition();
  const router = useRouter();

  const backdropUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAspect: { value: 1.6 },
      uCenter: { value: new THREE.Vector2(0.66, 0.5) },
    }),
    [],
  );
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

  const dustCount = quality === "high" ? 2600 : 1000;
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
      backdropGeometry.dispose();
      backdropMaterial.dispose();
      dustGeometry.dispose();
      dustMaterial.dispose();
    };
  }, [backdropGeometry, backdropMaterial, dustGeometry, dustMaterial]);

  useEffect(() => {
    backdropUniforms.uAspect.value = size.width / Math.max(1, size.height);
  }, [size.width, size.height, backdropUniforms]);

  useEffect(() => {
    backdropUniforms.uCenter.value.set(
      0.5 + layout.spine.x / Math.max(0.001, layout.halfWidth * 2),
      0.5,
    );
  }, [layout, backdropUniforms]);

  // Pointer cursor + route prefetch for the hovered card.
  useEffect(() => {
    const busy = Boolean(hovered) && !openingRef.current;
    document.body.style.cursor = busy ? "pointer" : "";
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
    const spiral = spiralRef.current;
    if (!group || !spiral) return;

    const p = progressRef.current ?? 0;
    const visible = p >= JOURNEY.libraryReveal - 0.012;
    if (group.visible !== visible) group.visible = visible;
    if (!visible) return;

    const t = state.clock.elapsedTime;
    const idle = reducedMotion ? 0 : 1;
    const pointer = pointerRef.current ?? { x: 0, y: 0 };
    const count = subjects.length;

    // Library phase: rotation is linear in scroll, so reversing the scroll
    // reverses the sculpture exactly. One full turn brings every notebook to
    // the front once and returns the first notebook to focus at the end.
    const s = clamp01(
      (p - JOURNEY.libraryStart) / Math.max(0.0001, JOURNEY.libraryEnd - JOURNEY.libraryStart),
    );
    const spacing = count > 1 ? (Math.PI * 2) / count : Math.PI * 2;
    const phase = count > 1 ? s * Math.PI * 2 : 0;
    const slope = layout.helix.helixStep / spacing;
    const converge = easeOutCubic(clamp01(s * 4));
    const radialScale = lerp(1.14, 1, converge);
    const spiralY =
      lerp(layout.helix.startY - 0.45 * (1 - converge), layout.helix.endY, s) +
      Math.sin(t * 0.34) * 0.045 * idle;

    // The whole composition only leans slightly with the pointer; the helix
    // itself stays intact.
    group.rotation.y = pointer.x * 0.028 * idle;
    group.rotation.x = -pointer.y * 0.018 * idle;

    spiral.position.set(layout.spine.x, spiralY, layout.spine.z);
    spiral.rotation.y = -phase;

    backdropUniforms.uTime.value = reducedMotion ? 0 : t;
    dustUniforms.uTime.value = reducedMotion ? 0 : t;
    dustUniforms.uPixelRatio.value = gl.getPixelRatio();
    dustUniforms.uOpacity.value = lerp(0.65, 1.05, converge);

    const spine = spineRef.current;
    if (spine) {
      // The spine turns with the helix and keeps its own slow idle sway.
      spine.rotation.y = layout.spine.yaw + Math.sin(t * 0.2) * 0.09 * idle;
      spine.rotation.z = Math.sin(t * 0.16) * 0.012 * idle;
    }

    const baseScale = layout.cardScale * cardDensityScale(count);
    const opening = openingRef.current;
    const camPos = camera.position;

    for (let i = 0; i < count; i += 1) {
      const slot = slotRefs.current[i];
      if (!slot) continue;

      const angle = i * spacing;
      const worldAngle = wrapSigned(angle - phase);
      const cosAngle = Math.cos(worldAngle);
      const focus = focusWeight(cosAngle);
      if (depthRefs.current[i]) {
        // Only the camera-facing arc of the spiral shows lettering; side and
        // rear panels stay as smoked-glass sculpture, so titles never ghost
        // through the panel in focus.
        depthRefs.current[i].current = clamp01((cosAngle - 0.3) / 0.42);
      }
      const radiusVariation = 0.9 + 0.1 * Math.sin(i * 2.17 + 0.6);
      const restRadius = layout.helix.baseRadius * radiusVariation;
      const radius = (restRadius + layout.helix.focusRadius * focus) * radialScale;
      const yLocal = -slope * worldAngle;
      const focusShift = layout.helix.focusOffsetX * focus * radialScale;
      const float = Math.sin(t * 0.62 + i * 1.7) * 0.024 * idle * converge * (1 - 0.7 * focus);

      // Local position inside the rotating helix. The parent's rotation maps it
      // to the world angle `worldAngle`. The sideways focus shift is specified
      // in world space and rotated back into the helix's local frame, so the
      // focused panel always sits just right of the spine.
      slot.position.set(
        radius * Math.sin(angle) + focusShift * Math.cos(phase),
        yLocal + float,
        radius * Math.cos(angle) - focusShift * Math.sin(phase),
      );

      const worldX = layout.spine.x + radius * Math.sin(worldAngle) + focusShift;
      const worldY = spiralY + yLocal;
      const worldZ = layout.spine.z + radius * Math.cos(worldAngle);
      const toCameraYaw = Math.atan2(camPos.x - worldX, camPos.z - worldZ);
      // Away from focus the panels follow the helix tangent, so the staircase
      // reads as a sculpture; at focus the panel squares up to the viewer.
      const worldYaw =
        toCameraYaw * (0.42 + 0.58 * focus) +
        worldAngle * 0.5 * (1 - focus) +
        (i % 2 === 0 ? -0.025 : 0.025) * (1 - focus);

      slot.rotation.set(
        -0.035 * (1 - focus) + Math.sin(t * 0.45 + i) * 0.012 * idle * (1 - focus),
        worldYaw + phase,
        (i % 2 === 0 ? 1 : -1) * 0.018 * (1 - focus),
      );
      slot.scale.setScalar(baseScale * (1 + (layout.helix.focusScale - 1) * focus));

      // Click feedback: the chosen panel pulls out toward the camera and grows
      // while the DOM glass transition expands from its projected rectangle.
      if (opening && opening.index === i) {
        const u = easeInOutCubic(clamp01((performance.now() - opening.startedAt) / 420));
        if (u > 0) {
          const vx = camPos.x - worldX;
          const vy = camPos.y - worldY;
          const vz = camPos.z - worldZ;
          const len = Math.max(0.0001, Math.hypot(vx, vy, vz));
          const tx = worldX + (vx / len) * u * 2.1 - spiral.position.x;
          const ty = worldY + (vy / len) * u * 2.1 - spiral.position.y;
          const tz = worldZ + (vz / len) * u * 2.1 - spiral.position.z;
          const cs = Math.cos(phase);
          const sn = Math.sin(phase);
          slot.position.set(tx * cs + tz * sn, ty, -tx * sn + tz * cs);
          slot.scale.setScalar(baseScale * (1 + (layout.helix.focusScale - 1) * focus) * (1 + u * 0.6));
          slot.rotation.y = toCameraYaw + phase;
        }
      }
    }
  });

  const handleOver = useCallback((event: ThreeEvent<PointerEvent>, slug: string) => {
    if (!groupRef.current?.visible || openingRef.current) return;
    event.stopPropagation();
    setHovered(slug);
  }, []);

  const handleOut = useCallback((event: ThreeEvent<PointerEvent>, slug: string) => {
    event.stopPropagation();
    setHovered((current) => (current === slug ? null : current));
  }, []);

  const handleClick = useCallback(
    (event: ThreeEvent<MouseEvent>, subject: Subject, index: number) => {
      if (!groupRef.current?.visible || openingRef.current) return;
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

      openingRef.current = { index, startedAt: performance.now() };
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

      {/* One rotating, rising formation: anatomical chrome spine + helical notebooks. */}
      <group ref={spiralRef} position={[layout.spine.x, layout.helix.startY, layout.spine.z]}>
        <group ref={spineRef} rotation={[0, layout.spine.yaw, 0]}>
          <Suspense fallback={null}>
            <SpineSculpture height={layout.spine.height} />
          </Suspense>
        </group>

        {subjects.map((subject, index) => (
          <group
            key={subject.slug}
            ref={(node) => {
              slotRefs.current[index] = node;
            }}
            scale={layout.cardScale}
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
              depthRef={
                (depthRefs.current[index] ??= { current: 1 })
              }
            />
          </group>
        ))}
      </group>
    </group>
  );
}
