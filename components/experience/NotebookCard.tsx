"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Subject } from "@/lib/library";
import { pad2 } from "@/lib/format";
import { lerp } from "@/lib/journey";
import { CARD_H, CARD_W } from "./layout";
import { createGlassSlabGeometry, createRoundedRectFrameGeometry } from "./geometry";

const TEXTURE_W = 1536;
const TEXTURE_H = 960;
/** The face is drawn in a 1024 x 640 design space and scaled to the canvas. */
const TEXTURE_SCALE = TEXTURE_W / 1024;
const RADIUS = 0.13;
/** Thin polished silver rim. */
const FRAME_BORDER = 0.034;
/** Thick smoked-glass slab behind the face. */
const SLAB_DEPTH = 0.07;
const FRAME_DEPTH = 0.115;
/** Extruded bevels push the slab's front face to this depth. */
const FACE_Z = 0.0525;
const TEXT_Z = 0.056;
const FONT_STACK = 'Geist, "Helvetica Neue", Arial, sans-serif';

/** Faint inner smoke tints: teal, violet, mauve, ice blue. */
const TINTS: Array<[number, number, number]> = [
  [0.36, 0.8, 0.82],
  [0.6, 0.5, 0.95],
  [0.74, 0.58, 0.72],
  [0.42, 0.62, 0.9],
];

const SMOKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SMOKE_FRAGMENT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uSeed;
uniform float uHover;
uniform float uFade;
uniform vec3 uTint;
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
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p = p * 2.03 + vec2(11.7, 5.3);
    a *= 0.5;
  }
  return s;
}

void main() {
  vec2 uv = vUv;
  float t = uTime * 0.055;
  vec2 p = uv * vec2(1.6, 1.0) + uSeed;

  // Two layers of slow smoke drifting inside the glass.
  float warp = fbm(p * 1.3 - vec2(t, -t * 0.6));
  float n1 = fbm(p * 1.9 + vec2(t, -t * 0.5) + warp * 0.9);
  float n2 = fbm(p * 3.6 - vec2(t * 0.7, t * 0.35) + uSeed * 2.0);
  float smoke = smoothstep(0.3, 0.82, n1 * 0.78 + n2 * 0.32);

  // Diagonal silver sheen that slides across the panel on hover.
  float diag = uv.x * 0.8 + uv.y * 0.55;
  float sheen = smoothstep(0.26, 0.0, abs(diag - 0.62 + 0.12 * sin(t * 1.8 + uSeed * 6.0 + uHover * 0.7)));
  sheen += 0.5 * smoothstep(0.12, 0.0, abs(diag - 0.38 + 0.08 * cos(t * 1.3 + uSeed * 3.0)));

  vec3 base = vec3(0.028, 0.031, 0.048);
  vec3 col = base;
  col = mix(col, uTint * 0.62, smoke * 0.66);
  col += vec3(0.82, 0.86, 0.96) * sheen * (0.13 + 0.1 * uHover);

  // Soft darkening near the rim for depth.
  float edge = smoothstep(0.0, 0.2, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  col *= 0.74 + 0.26 * edge;
  col += vec3(0.035) * uHover;

  float alpha = 0.78 + 0.1 * smoke + 0.05 * sheen;
  gl_FragColor = vec4(col, alpha * uFade);
}
`;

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
  for (let size = 84; size >= 48; size -= 4) {
    ctx.font = `500 ${size}px ${FONT_STACK}`;
    const lines = wrapLines(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    if (lines.length <= maxLines && widest <= maxWidth) return { size, lines };
  }
  ctx.font = `500 48px ${FONT_STACK}`;
  const lines = wrapLines(ctx, text, maxWidth);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return { size: 48, lines };
}

/** Draws the notebook face (text only, transparent background) onto a canvas. */
function drawCardTexture(ctx: CanvasRenderingContext2D, subject: Subject): void {
  const ink = "#ffffff";
  const pad = 62;

  ctx.clearRect(0, 0, TEXTURE_W, TEXTURE_H);
  ctx.save();
  ctx.scale(TEXTURE_SCALE, TEXTURE_SCALE);
  ctx.textBaseline = "alphabetic";

  // Index (top-left) and subject code (top-right).
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = `500 30px ${FONT_STACK}`;
  ctx.fillText(pad2(subject.index), pad, 100);

  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.textAlign = "right";
  ctx.font = `500 24px ${FONT_STACK}`;
  ctx.fillText(subject.code || "NOTEBOOK", 1024 - pad, 98);

  // Hairline rule.
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 134);
  ctx.lineTo(1024 - pad, 134);
  ctx.stroke();

  // Subject name, vertically centred between the rule and the footer.
  const maxWidth = 1024 - pad * 2;
  const { size, lines } = fitTitle(ctx, subject.name, maxWidth, 2);
  const lineHeight = size * 0.98;
  const blockTop = 166;
  const blockBottom = 494;
  const blockHeight = lines.length * lineHeight;
  const firstBaseline = blockTop + (blockBottom - blockTop - blockHeight) / 2 + size * 0.8;

  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = `500 ${size}px ${FONT_STACK}`;
  lines.forEach((line, index) => {
    ctx.fillText(line, pad, firstBaseline + index * lineHeight);
  });

  // Footer: resource count (left) and "Open" with an arrow (right).
  ctx.fillStyle = "rgba(255,255,255,0.66)";
  ctx.textAlign = "left";
  ctx.font = `500 26px ${FONT_STACK}`;
  ctx.fillText(
    `${subject.resourceCount} ${subject.resourceCount === 1 ? "resource" : "resources"}`,
    pad,
    640 - 54,
  );

  ctx.fillStyle = ink;
  ctx.textAlign = "right";
  ctx.font = `500 26px ${FONT_STACK}`;
  ctx.fillText("Open", 1024 - pad - 40, 640 - 54);

  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ax = 1024 - pad - 6;
  const ay = 640 - 68;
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
  /** Position in the library; selects the smoke tint. */
  index: number;
  hovered: boolean;
  pointerRef: React.RefObject<{ x: number; y: number }>;
  reducedMotion: boolean;
  /** 1 when the panel faces the viewer, 0 on the far side of the helix. */
  depthRef: React.RefObject<number>;
}

/**
 * A floating smoked-glass notebook: a thick glass slab with a thin polished
 * silver rim, a flowing inner smoke shader, crisp canvas-texture typography
 * and a damped hover response.
 */
export default function NotebookCard({
  subject,
  index,
  hovered,
  pointerRef,
  reducedMotion,
  depthRef,
}: NotebookCardProps) {
  const groupRef = useRef<THREE.Group>(null);
  const textMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const textMeshRef = useRef<THREE.Mesh>(null);
  const hoverValue = useRef(0);
  const hoveredRef = useRef(hovered);
  hoveredRef.current = hovered;
  const gl = useThree((state) => state.gl);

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
    const width = CARD_W - 0.2;
    return new THREE.PlaneGeometry(width, width * (TEXTURE_H / TEXTURE_W));
  }, []);
  const smokeGeometry = useMemo(() => {
    const width = CARD_W - 0.1;
    return new THREE.PlaneGeometry(width, width * (TEXTURE_H / TEXTURE_W));
  }, []);

  const materials = useMemo(() => {
    const glass = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#0d101b"),
      metalness: 0.28,
      roughness: 0.085,
      transmission: 0.24,
      thickness: 0.42,
      ior: 1.45,
      attenuationColor: new THREE.Color("#c3ccff"),
      attenuationDistance: 0.9,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
      specularIntensity: 1,
    });
    const chrome = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color("#ffffff"),
      metalness: 1,
      roughness: 0.07,
      envMapIntensity: 2.1,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      iridescence: 0.3,
      iridescenceIOR: 1.6,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 520,
    });
    return { glass, chrome };
  }, []);

  const tint = useMemo(() => {
    const t = TINTS[Math.abs(index) % TINTS.length];
    return new THREE.Color(t[0], t[1], t[2]);
  }, [index]);

  const smokeUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSeed: { value: 1.7 + (index * 3.31) % 9.0 },
      uHover: { value: 0 },
      uFade: { value: 1 },
      uTint: { value: tint },
    }),
    [index, tint],
  );
  const smokeMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SMOKE_VERTEX,
        fragmentShader: SMOKE_FRAGMENT,
        uniforms: smokeUniforms,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [smokeUniforms],
  );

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
    texture.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return { ctx, texture };
  }, [subject, gl]);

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
      document.fonts.load(`500 84px ${FONT_STACK}`),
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
      smokeGeometry.dispose();
      materials.glass.dispose();
      materials.chrome.dispose();
      smokeMaterial.dispose();
      textureData?.texture.dispose();
    };
  }, [glassGeometry, frameGeometry, textGeometry, smokeGeometry, materials, smokeMaterial, textureData]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const dt = Math.min(delta, 0.05);
    const target = hoveredRef.current ? 1 : 0;
    hoverValue.current += (target - hoverValue.current) * (1 - Math.exp(-dt * 9));
    const h = hoverValue.current;
    const pointer = pointerRef.current ?? { x: 0, y: 0 };

    group.scale.setScalar(1 + 0.05 * h);
    group.position.z = 0.26 * h;
    group.rotation.x = -pointer.y * 0.08 * h;
    group.rotation.y = pointer.x * 0.11 * h;

    materials.glass.opacity = lerp(0.88, 0.92, h);
    materials.glass.transmission = lerp(0.24, 0.36, h);
    materials.glass.envMapIntensity = lerp(1.7, 2.3, h);
    materials.chrome.roughness = lerp(0.07, 0.035, h);
    smokeUniforms.uHover.value = h;
    // Fade the lettering and inner smoke on the far side of the spiral, so a
    // rear panel never ghosts its title through the panel in focus.
    const depth = Math.min(1, Math.max(0, depthRef.current ?? 1));
    const t = Math.min(1, Math.max(0, (depth - 0.12) / 0.5));
    const show = t * t * (3 - 2 * t);
    smokeUniforms.uFade.value = lerp(0.18, 1, show);
    if (textMaterialRef.current) textMaterialRef.current.opacity = show;
    if (textMeshRef.current) textMeshRef.current.visible = show > 0.015;
    if (!reducedMotion) smokeUniforms.uTime.value += dt;
  });

  return (
    <group ref={groupRef}>
      <mesh geometry={frameGeometry} material={materials.chrome} renderOrder={1} />
      <mesh geometry={glassGeometry} material={materials.glass} renderOrder={2} />
      <mesh geometry={smokeGeometry} material={smokeMaterial} position={[0, 0, FACE_Z]} renderOrder={3} />
      {textureData ? (
        <mesh ref={textMeshRef} geometry={textGeometry} position={[0, 0, TEXT_Z]} renderOrder={4}>
          <meshBasicMaterial
            ref={textMaterialRef}
            map={textureData.texture}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ) : null}
    </group>
  );
}
