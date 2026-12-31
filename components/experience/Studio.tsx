"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const HDRI_URL: Record<"high" | "low", string> = {
  high: "/assets/env/studio_small_09_2k.hdr",
  low: "/assets/env/studio_small_09_1k.hdr",
};

interface Accent {
  /** Centre of the glow in equirectangular UV space. */
  u: number;
  v: number;
  ru: number;
  rv: number;
  rgb: [number, number, number];
  strength: number;
}

/**
 * Subtle cool-blue and violet glows added to the studio HDRI before it is
 * filtered. They sit in the lower hemisphere, so the chrome picks up soft
 * coloured reflections along its contours while the body stays silver.
 */
const ACCENTS: Accent[] = [
  { u: 0.16, v: 0.6, ru: 0.06, rv: 0.17, rgb: [0.52, 0.35, 1.0], strength: 1.1 },
  { u: 0.82, v: 0.64, ru: 0.07, rv: 0.18, rgb: [0.32, 0.66, 1.0], strength: 0.52 },
  { u: 0.5, v: 0.79, ru: 0.14, rv: 0.075, rgb: [0.62, 0.32, 0.95], strength: 0.42 },
  { u: 0.36, v: 0.3, ru: 0.04, rv: 0.13, rgb: [0.58, 0.48, 1.0], strength: 0.5 },
];

function paintAccents(texture: THREE.DataTexture): void {
  const image = texture.image as { data: Uint16Array; width: number; height: number } | undefined;
  if (!image || !image.data || !image.width || !image.height) return;
  const { data, width, height } = image;

  for (const accent of ACCENTS) {
    const xs = new Float32Array(width);
    const ys = new Float32Array(height);
    for (let x = 0; x < width; x += 1) {
      let dx = (x + 0.5) / width - accent.u;
      dx -= Math.round(dx);
      const nx = dx / accent.ru;
      xs[x] = Math.exp(-2.2 * nx * nx);
    }
    for (let y = 0; y < height; y += 1) {
      const ny = ((y + 0.5) / height - accent.v) / accent.rv;
      ys[y] = Math.exp(-2.2 * ny * ny);
    }
    for (let y = 0; y < height; y += 1) {
      const gy = ys[y];
      if (gy < 0.01) continue;
      for (let x = 0; x < width; x += 1) {
        const g = gy * xs[x] * accent.strength;
        if (g < 0.004) continue;
        const i = (y * width + x) * 4;
        data[i] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(data[i]) + accent.rgb[0] * g);
        data[i + 1] = THREE.DataUtils.toHalfFloat(
          THREE.DataUtils.fromHalfFloat(data[i + 1]) + accent.rgb[1] * g,
        );
        data[i + 2] = THREE.DataUtils.toHalfFloat(
          THREE.DataUtils.fromHalfFloat(data[i + 2]) + accent.rgb[2] * g,
        );
      }
    }
  }
  texture.needsUpdate = true;
}

/** Small studio gradient used only if the bundled HDRI cannot be read. */
function fallbackEnvironment(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#f4f6ff");
    grad.addColorStop(0.36, "#b9c0d4");
    grad.addColorStop(0.5, "#20222c");
    grad.addColorStop(1, "#04050a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#230a40";
    ctx.fillRect(60, 110, 90, 60);
    ctx.fillStyle = "#07314a";
    ctx.fillRect(370, 110, 90, 60);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Studio reflections for the chrome.
 *
 * The bundled CC0 Poly Haven HDRI ("Studio Small 09") is loaded from
 * /assets/env, lightly tinted with violet and cool-blue glows, and filtered
 * through Three.js PMREM into the scene environment. Nothing is fetched from a
 * third-party host at runtime.
 */
export default function Studio({ quality }: { quality: "high" | "low" }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    let cancelled = false;
    let target: THREE.WebGLRenderTarget | null = null;
    let fallbackTarget: THREE.WebGLRenderTarget | null = null;
    const loader = new HDRLoader();
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const fallback = () => {
      if (cancelled) return;
      const tex = fallbackEnvironment();
      fallbackTarget = pmrem.fromEquirectangular(tex);
      scene.environment = fallbackTarget.texture;
      scene.environmentIntensity = 0.95;
      tex.dispose();
    };

    loader.load(
      HDRI_URL[quality],
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.mapping = THREE.EquirectangularReflectionMapping;
        paintAccents(texture);
        target = pmrem.fromEquirectangular(texture);
        pmrem.dispose();
        texture.dispose();
        scene.environment = target.texture;
        scene.environmentIntensity = 0.95;
      },
      undefined,
      () => {
        pmrem.dispose();
        fallback();
      },
    );

    return () => {
      cancelled = true;
      if (scene.environment === target?.texture) scene.environment = null;
      target?.dispose();
      fallbackTarget?.dispose();
    };
  }, [gl, scene, quality]);

  return null;
}
