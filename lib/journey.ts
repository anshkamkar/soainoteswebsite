/** Scroll journey mapping shared by the DOM overlays and the 3D scene. */
export const JOURNEY = {
  /** Hero stays still up to this progress. */
  heroHold: 0.05,
  /** The star starts to charge up. */
  chromaStart: 0.1,
  /** The star fills the viewport with chromatic liquid chrome. */
  chromaPeak: 0.3,
  /** The star has swept past the camera; the library takes over. */
  chromaEnd: 0.43,
  /** The spine and cards start to appear behind the star. */
  libraryReveal: 0.34,
  /** The spiral convergence starts. */
  libraryStart: 0.44,
  /** Every card is in its final, interactive position. */
  libraryEnd: 0.9,
} as const;

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Progress (0..1) of a sub-range [start, end] of the whole page. */
export function rangeProgress(progress: number, start: number, end: number): number {
  return clamp01((progress - start) / (end - start));
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export const SCROLL_HEIGHT_VH = 900;
