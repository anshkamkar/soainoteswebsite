"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Subject } from "@/lib/library";
import { pad2 } from "@/lib/format";
import { lerp } from "@/lib/journey";
import {
  CARD_H,
  CARD_W,
} from "./layout";
import { createGlassSlabGeometry, createRoundedRectFrameGeometry } from "./geometry";

const TEXTURE_W = 1024;
const TEXTURE_H = 640;
const RADIUS = 0.13;
const FRAME_BORDER = 0.05;
const SLAB_DEPTH = 0.05;
const FRAME_DEPTH = 0.088;
const FONT_STACK = 'Geist, "Helvetica Neue", Arial, sans-serif';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): { size: number; lines: string[] } {
  for (let size = 88; size >= 50; size -= 4) {
    ctx.font = `600 ${size}px ${FONT_STACK}`;
    const lines = wrapLines(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    if (lines.length <= maxLines && widest <= maxWidth) return { size, lines };
  }
  ctx.font = `600 50px ${FONT_STACK}`;
  const lines = wrapLines(ctx, text, maxWidth);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return { size: 50, lines };
}

/** Draws the notebook face (text only, transparent background) onto a canvas. */
function drawCardTexture(ctx: CanvasRenderingContext2D, subject: Subject): void {
  const ink = "#f3f4f8";
  const pad = 60;

  ctx.clearRect(0, 0, TEXTURE_W, TEXTURE_H);
  ctx.save();
  ctx.textBaseline = "alphabetic";

  // Index (top-left) and subject code (top-right).
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = `500 30px ${FONT_STACK}`;
  ctx.fillText(pad2(subject.index), pad, 98);

  ctx.fillStyle = "rgba(243,244,248,0.62)";
  ctx.textAlign = "right";
  ctx.font = `500 24px ${FONT_STACK}`;
  ctx.fillText(subject.code || "NOTEBOOK", TEXTURE_W - pad, 96);

  // Hairline rule.
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 130);
  ctx.lineTo(TEXTURE_W - pad, 130);
  ctx.stroke();

  // Subject name, vertically centred between the rule and the footer.
  const maxWidth = TEXTURE_W - pad * 2;
  const { size, lines } = fitTitle(ctx, subject.name, maxWidth, 2);
  const lineHeight = size * 0.98;
  const blockTop = 162;
  const blockBottom = 492;
  const blockHeight = lines.length * lineHeight;
  const firstBaseline = blockTop + (blockBottom - blockTop - blockHeight) / 2 + size * 0.8;

  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = `600 ${size}px ${FONT_STACK}`;
  lines.forEach((line, index) => {
    ctx.fillText(line, pad, firstBaseline + index * lineHeight);
  });

  // Footer: resource count (left) and "Open" with an arrow (right).
  ctx.fillStyle = "rgba(243,244,248,0.68)";
  ctx.textAlign = "left";
  ctx.font = `500 26px ${FONT_STACK}`;
  ctx.fillText(
    `${subject.resourceCount} ${subject.resourceCount === 1 ? "resource" : "resources"}`,
    pad,
    TEXTURE_H - 54,
  );

  ctx.fillStyle = ink;
  ctx.textAlign = "right";
  ctx.font = `500 26px ${FONT_STACK}`;
  ctx.fillText("Open", TEXTURE_W - pad - 40, TEXTURE_H - 54);

  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ax = TEXTURE_W - pad - 6;
  const ay = TEXTURE_H - 68;
  ctx.beginPath();
  ctx.moveTo(ax - 22, ay + 16);
  ctx.lineTo(ax, ay - 6);
  ctx.moveTo(ax - 14, ay - 6);
  ctx.lineTo(ax, ay - 6);
  ctx.lineTo(ax, ay + 8);
  ctx.stroke();

  ctx.restore();
}

interface NotebookCardProps {
  subject: Subject;
  hovered: boolean;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
}

/**
 * A floating smoked-glass notebook: an extruded rounded glass slab with chrome
 * rim and frame, a crisp canvas-texture face, and a damped hover response.
 */
export default function NotebookCard({ subject, hovered, pointerRef, reducedMotion }: NotebookCardProps) {
  const groupRef = useRef<THREE.Group>(null);
  const hoverValue = useRef(0);
  const hoveredRef = useRef(hovered);
  hoveredRef.current = hovered;

  const glassGeometry = useMemo(
    () =>
      createGlassSlabGeometry(
        CARD_W - FRAME_BORDER * 2,
        CARD_H - FRAME_BORDER * 2,
        RADIUS - 0.02,
        SLAB_DEPTH,
      ),
    [],
  );
  const frameGeometry = useMemo(
    () => createRoundedRectFrameGeometry(CARD_W, CARD_H, RADIUS, FRAME_BORDER, FRAME_DEPTH),
    [],
  );
  const textGeometry = useMemo(() => {
    const width = CARD_W - 0.16;
    return new THREE.PlaneGeometry(width, width * (TEXTURE_H / TEXTURE_W));
  }, []);

  const materials = useMemo(() => {
    const glass = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#0a0b10"),
      metalness: 0.25,
      roughness: 0.16,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
      iridescence: 0.45,
      iridescenceIOR: 1.85,
      iridescenceThicknessMinimum: 140,
      iridescenceThicknessMaximum: 520,
    });
    const chrome = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#d7dbe4"),
      metalness: 1,
      roughness: 0.1,
      envMapIntensity: 1.5,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    return { glass, chrome };
  }, []);

  const textureData = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_W;
    canvas.height = TEXTURE_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawCardTexture(ctx, subject);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { ctx, texture };
  }, [subject]);

  // Redraw once the Geist webfont is ready so the face text is pixel-perfect.
  useEffect(() => {
    const data = textureData;
    if (!data || typeof document === "undefined" || !document.fonts) return;
    let cancelled = false;
    const redraw = () => {
      if (cancelled) return;
      drawCardTexture(data.ctx, subject);
      data.texture.needsUpdate = true;
    };
    document.fonts.ready.then(redraw).catch(() => {});
    Promise.all([
      document.fonts.load(`600 84px ${FONT_STACK}`),
      document.fonts.load(`500 26px ${FONT_STACK}`),
    ])
      .then(redraw)
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [textureData, subject]);

  // Dispose GPU resources when the card leaves the tree.
  useEffect(() => {
    return () => {
      glassGeometry.dispose();
      frameGeometry.dispose();
      textGeometry.dispose();
      materials.glass.dispose();
      materials.chrome.dispose();
      textureData?.texture.dispose();
    };
  }, [glassGeometry, frameGeometry, textGeometry, materials, textureData]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const dt = Math.min(delta, 0.05);
    const target = hoveredRef.current ? 1 : 0;
    hoverValue.current += (target - hoverValue.current) * (1 - Math.exp(-dt * 9));
    const h = hoverValue.current;
    const pointer = pointerRef.current ?? { x: 0, y: 0 };

    group.scale.setScalar(1 + 0.05 * h);
    group.position.z = 0.24 * h;
    group.rotation.x = -pointer.y * 0.08 * h;
    group.rotation.y = pointer.x * 0.11 * h;

    materials.glass.opacity = lerp(0.56, 0.68, h);
    materials.glass.envMapIntensity = lerp(1.3, 1.95, h);
    materials.chrome.roughness = lerp(0.1, 0.045, h);
  });

  return (
    <group ref={groupRef}>
      <mesh geometry={frameGeometry} material={materials.chrome} renderOrder={1} />
      <mesh geometry={glassGeometry} material={[materials.glass, materials.chrome]} renderOrder={2} />
      {textureData ? (
        <mesh geometry={textGeometry} position={[0, 0, 0.054]} renderOrder={3}>
          <meshBasicMaterial map={textureData.texture} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
