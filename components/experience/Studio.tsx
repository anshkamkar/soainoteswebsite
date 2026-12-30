"use client";

import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

/**
 * Paints a high-contrast photo-studio environment into an equirectangular
 * canvas. A polished chrome object mirrors this map almost verbatim, so the
 * map is the look:
 *
 * - a large bright dome overhead (the silver body of the sculpture),
 * - soft and hard dark bands cutting through it (the deep black reflections
 *   and flowing contour lines),
 * - razor strips and small glints (crisp specular highlights),
 * - a few narrow colour strips (subtle spectral edges),
 * - a dark floor with a faint glow (so the underside reads as dark metal).
 *
 * No HDRI file: the map is generated in the browser and filtered with PMREM.
 */
function paintStudioCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const W = width;
  const H = height;

  /* --------------------------- bright dome -------------------------------- */

  // The whole upper hemisphere is a soft white-to-grey studio ceiling, fading
  // out just below the horizon into black.
  const dome = ctx.createLinearGradient(0, 0, 0, H);
  dome.addColorStop(0.0, "#ffffff");
  dome.addColorStop(0.1, "#fbfcff");
  dome.addColorStop(0.22, "#eef1f8");
  dome.addColorStop(0.34, "#c4cbdc");
  dome.addColorStop(0.44, "#6e7589");
  dome.addColorStop(0.52, "#1a1c25");
  dome.addColorStop(0.6, "#040406");
  dome.addColorStop(1.0, "#07080b");
  ctx.fillStyle = dome;
  ctx.fillRect(0, 0, W, H);

  /** Soft elliptical light blob. u, v in 0..1 (v = 0 is the zenith). */
  const blob = (u: number, v: number, ru: number, rv: number, color: string, alpha: number) => {
    ctx.save();
    ctx.translate(u * W, v * H);
    ctx.scale(ru * W, rv * H);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, color);
    grad.addColorStop(0.45, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  /** A soft-edged dark or light band, used for black reflections and stripes. */
  const band = (
    u: number,
    v: number,
    halfW: number,
    halfH: number,
    color: string,
    alpha: number,
    vertical: boolean,
  ) => {
    const x = (u - halfW) * W;
    const y = (v - halfH) * H;
    const w = halfW * 2 * W;
    const h = halfH * 2 * H;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = vertical
      ? (() => {
          const g = ctx.createLinearGradient(x, 0, x + w, 0);
          g.addColorStop(0, "rgba(0,0,0,0)");
          g.addColorStop(0.35, color);
          g.addColorStop(0.65, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          return g;
        })()
      : (() => {
          const g = ctx.createLinearGradient(0, y, 0, y + h);
          g.addColorStop(0, "rgba(0,0,0,0)");
          g.addColorStop(0.35, color);
          g.addColorStop(0.65, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          return g;
        })();
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  /** Rounded rectangle with a soft halo: crisp panel + smooth spill. */
  const panel = (
    u: number,
    v: number,
    ru: number,
    rv: number,
    color: string,
    alpha: number,
    halo = 0.05,
  ) => {
    const x = (u - ru) * W;
    const y = (v - rv) * H;
    const w = ru * 2 * W;
    const h = rv * 2 * H;
    if (halo > 0) {
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = halo * W;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.12);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.1);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  /* ------------------------- dark reflection bands ------------------------ */

  // Vertical black bands: these become the deep black streaks that run down
  // the twisted chrome surfaces.
  band(0.17, 0.3, 0.035, 0.3, "#020203", 0.95, true);
  band(0.3, 0.26, 0.014, 0.26, "#020203", 0.9, true);
  band(0.46, 0.32, 0.026, 0.3, "#030304", 0.92, true);
  band(0.63, 0.25, 0.012, 0.25, "#020203", 0.88, true);
  band(0.79, 0.31, 0.034, 0.3, "#020203", 0.94, true);
  band(0.93, 0.27, 0.016, 0.25, "#020203", 0.85, true);

  // A dark horizontal belt around the horizon keeps the reflections structured.
  band(0.5, 0.455, 0.5, 0.035, "#05060a", 0.75, false);

  // Hard-edged narrow black strips inside the bright dome (crisp dark contours).
  panel(0.235, 0.2, 0.0035, 0.14, "#030304", 0.95, 0);
  panel(0.545, 0.22, 0.004, 0.16, "#030304", 0.95, 0);
  panel(0.865, 0.19, 0.003, 0.13, "#030304", 0.9, 0);

  /* ------------------------- large white softboxes ------------------------ */

  // Hot overhead softbox: pure white core at the zenith.
  blob(0.5, 0.04, 0.34, 0.09, "#ffffff", 0.95);
  panel(0.5, 0.05, 0.17, 0.03, "#ffffff", 1, 0.05);

  // Main softbox front-right and a cooler one front-left.
  blob(0.72, 0.26, 0.16, 0.12, "#ffffff", 0.85);
  panel(0.72, 0.25, 0.1, 0.055, "#ffffff", 1, 0.03);
  blob(0.36, 0.3, 0.13, 0.13, "#f2f5ff", 0.6);
  panel(0.36, 0.29, 0.07, 0.07, "#ffffff", 0.9, 0.025);

  // Low front fill so the lower arms read as silver, not black.
  blob(0.56, 0.56, 0.22, 0.06, "#dfe5f5", 0.42);
  blob(0.47, 0.66, 0.3, 0.08, "#ffffff", 0.22);

  // Bounce cards below the horizon (and a rim card at the back): the lower
  // half of the sculpture reflects silver-grey metal instead of pure void.
  blob(0.3, 0.74, 0.22, 0.12, "#c4cde2", 0.45);
  blob(0.68, 0.72, 0.19, 0.13, "#d2d9ea", 0.5);
  blob(0.03, 0.6, 0.08, 0.2, "#dfe6f7", 0.42);
  blob(0.5, 0.61, 0.42, 0.13, "#ffffff", 0.3);

  /* --------------------------- strip lights ------------------------------- */

  // Hard vertical strips: long razor highlights down curved metal.
  panel(0.6, 0.38, 0.0045, 0.2, "#ffffff", 1, 0.01);
  panel(0.88, 0.36, 0.007, 0.22, "#ffffff", 1, 0.012);
  panel(0.4, 0.34, 0.0035, 0.16, "#ffffff", 0.95, 0.008);
  panel(0.085, 0.38, 0.007, 0.2, "#ffffff", 0.85, 0.01);
  panel(0.53, 0.58, 0.013, 0.035, "#ffffff", 0.75, 0.02);
  panel(0.955, 0.52, 0.012, 0.06, "#ffffff", 0.55, 0.02);

  /* --------------------------- colour accents ----------------------------- */
  // Narrow and low: the metal stays silver; only edges catch colour.
  panel(0.345, 0.4, 0.005, 0.15, "#8a6bff", 0.8, 0.016);
  panel(0.805, 0.44, 0.0045, 0.13, "#5ad4ff", 0.65, 0.014);
  panel(0.2, 0.5, 0.0035, 0.08, "#ffbf8f", 0.5, 0.012);
  blob(0.925, 0.62, 0.045, 0.09, "#7f5cff", 0.24);

  /* ------------------------------- glints --------------------------------- */

  // Small hard white squares that produce crisp sparkle points.
  const glints: Array<[number, number, number, number]> = [
    [0.64, 0.17, 0.006, 0.012],
    [0.33, 0.2, 0.005, 0.011],
    [0.9, 0.25, 0.007, 0.014],
    [0.5, 0.42, 0.004, 0.009],
    [0.11, 0.27, 0.006, 0.011],
    [0.74, 0.52, 0.006, 0.011],
    [0.28, 0.56, 0.005, 0.009],
  ];
  for (const [u, v, ru, rv] of glints) panel(u, v, ru, rv, "#ffffff", 1, 0.005);

  /* --------------------------- dark floor band ---------------------------- */

  // Faint floor glow below the horizon so the underside is dark metal, not void.
  const floor = ctx.createRadialGradient(W * 0.5, H * 0.95, 0, W * 0.5, H * 0.95, W * 0.55);
  floor.addColorStop(0, "rgba(38,41,58,0.9)");
  floor.addColorStop(0.5, "rgba(20,22,32,0.6)");
  floor.addColorStop(1, "rgba(4,4,6,0)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, H * 0.58, W, H * 0.42);

  return canvas;
}

/**
 * Installs the procedural studio environment on the scene as a PMREM-filtered
 * cube map. No external HDRI file, so it works on every host and inside the
 * Workers bundle.
 */
export default function Studio({ quality }: { quality: "high" | "low" }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = paintStudioCanvas(quality === "high" ? 2048 : 1024, quality === "high" ? 1024 : 512);
    const tex = new THREE.CanvasTexture(canvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [quality]);

  useEffect(() => {
    if (!texture) return;
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const target = pmrem.fromEquirectangular(texture);
    scene.environment = target.texture;
    scene.environmentIntensity = 1.05;
    pmrem.dispose();

    return () => {
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
      texture.dispose();
    };
  }, [gl, scene, texture]);

  return null;
}
