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

/**
 * The chrome spine plus the floating glass notebooks that spiral around it.
 * Scroll drives the convergence: cards sweep around the spine, rise along it
 * and settle into their final positions, where they become clickable.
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

  const { camera, gl } = useThree();
  const { open } = useNotebookTransition();
  const router = useRouter();

  const spineGeometry = useMemo(() => createSpineGeometry(quality === "high" ? 15 : 11, 8.8), [quality]);
  const spineMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#ccd0da"),
        metalness: 1,
        roughness: 0.08,
        envMapIntensity: 1.45,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        iridescence: 0.35,
        iridescenceIOR: 1.7,
        iridescenceThicknessMinimum: 140,
        iridescenceThicknessMaximum: 560,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      spineGeometry.dispose();
      spineMaterial.dispose();
    };
  }, [spineGeometry, spineMaterial]);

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
    const q = clamp01((p - JOURNEY.libraryStart) / (JOURNEY.libraryEnd - JOURNEY.libraryStart));
    const e = q >= 0.985 ? 1 : easeInOutCubic(q);
    const count = subjects.length;

    const spine = spineRef.current;
    if (spine) {
      spine.position.set(
        layout.spine.x,
        layout.spine.y + lerp(-1.1, 0, e) + Math.sin(t * 0.32) * 0.05 * idle,
        layout.spine.z,
      );
      spine.rotation.y = lerp(-1.2, 0.06, e) + Math.sin(t * 0.24) * 0.06 * idle;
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
      <group ref={spineRef} position={[layout.spine.x, layout.spine.y, layout.spine.z]}>
        <mesh
          geometry={spineGeometry}
          material={spineMaterial}
          scale={[layout.spine.scale, layout.spine.scale, layout.spine.scale]}
        />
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
            hovered={hovered === subject.slug}
            pointerRef={pointerRef}
            reducedMotion={reducedMotion}
          />
        </group>
      ))}
    </group>
  );
}
