/** Responsive 3D composition math for the home experience. */

/** Half-length of the chrome star's arms (world units). */
export const STAR_RADIUS = 2.55;
export const CARD_W = 2.56;
export const CARD_H = 1.6;

const DEG = Math.PI / 180;

export interface CardFinal {
  /** Offset from the spine X axis (world units). */
  xBase: number;
  /** Offset from the spine Z axis, in front of it. */
  zBase: number;
  radius: number;
  theta: number;
  y: number;
}

export interface SceneLayout {
  isMobile: boolean;
  cameraZ: number;
  fov: number;
  halfWidth: number;
  halfHeight: number;
  starHero: { x: number; y: number; z: number; scale: number };
  starTransition: { x: number; y: number; z: number; scale: number };
  spine: { x: number; y: number; z: number; scale: number };
  cardScale: number;
  orbitSweep: number;
  spiralSpread: number;
  spiralRise: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function getSceneLayout(width: number, height: number): SceneLayout {
  const safeW = Math.max(width || 1440, 300);
  const safeH = Math.max(height || 900, 420);
  const aspect = safeW / safeH;
  const isMobile = safeW < 820 || aspect < 0.82;

  if (isMobile) {
    const cameraZ = 8.5;
    const fov = 42;
    const halfHeight = Math.tan((fov * DEG) / 2) * cameraZ;
    const halfWidth = halfHeight * aspect;
    const starScale = clamp((halfWidth * 1.5) / STAR_RADIUS, 0.36, 0.62);
    const starY = halfHeight * 0.44;
    // The spine runs along the right edge; cards stack in one column in front.
    const spineX = Math.min(halfWidth * 0.96, 1.55);

    return {
      isMobile: true,
      cameraZ,
      fov,
      halfWidth,
      halfHeight,
      starHero: { x: 0, y: starY, z: 0, scale: starScale },
      starTransition: { x: 0, y: 0.06, z: 2.9, scale: 3.4 },
      spine: { x: spineX, y: 0, z: -1.0, scale: 0.92 },
      cardScale: Math.min(0.76, (halfWidth * 1.62) / CARD_W),
      orbitSweep: 1.9,
      spiralSpread: 0.55,
      spiralRise: 2.75,
    };
  }

  const cameraZ = 7.6;
  const fov = 35;
  const halfHeight = Math.tan((fov * DEG) / 2) * cameraZ;
  const halfWidth = halfHeight * aspect;

  const starScale = clamp(halfWidth * 0.225, 0.66, 0.92);
  const starX = Math.min(2.35, Math.max(1.55, halfWidth - starScale * STAR_RADIUS * 0.72 - 0.12));

  // The spine runs between the two card columns. The right-hand column must
  // stay inside the viewport at its own depth, which sets the cap on spine X.
  const spineZ = -0.55;
  const halfWidthAtSpine = (halfWidth * (cameraZ - spineZ)) / cameraZ;
  const halfWidthAtCards = (halfWidth * (cameraZ - 0.16)) / cameraZ;
  const spineX = Math.min(0.34 * halfWidthAtSpine, halfWidthAtCards * 0.95 - 1.9, 2.4);

  return {
    isMobile: false,
    cameraZ,
    fov,
    halfWidth,
    halfHeight,
    starHero: { x: starX, y: -0.02, z: 0, scale: starScale },
    starTransition: { x: 0.04, y: 0.03, z: 2.55, scale: 2.95 },
    spine: { x: spineX, y: 0, z: spineZ, scale: 1.0 },
    cardScale: 0.72,
    orbitSweep: 2.6,
    spiralSpread: 0.6,
    spiralRise: 3.3,
  };
}

/** Final resting place of notebook card `index` of `count`. */
export function getCardFinal(index: number, count: number, layout: SceneLayout): CardFinal {
  const side = index % 2 === 0 ? -1 : 1;
  const row = Math.floor(index / 2);

  if (layout.isMobile) {
    const t = count <= 1 ? 0.5 : index / (count - 1);
    // Top card sits below the compact heading; the last card ends above the bottom edge.
    const y = count <= 1 ? 0 : 1.6 - t * 3.89;
    return {
      xBase: -layout.spine.x + side * 0.05,
      zBase: 1.05 + (index % 2) * 0.12,
      radius: 0.2,
      theta: side * 0.16,
      y,
    };
  }

  const rowCount = Math.ceil(count / 2);
  const rowT = rowCount <= 1 ? 0 : row / (rowCount - 1);
  const isSingle = count === 1;

  return {
    xBase: 0,
    // Alternate depth so the panels read as a spatial arrangement, not a grid.
    zBase: side === -1 ? 0.2 : -0.08,
    radius: isSingle ? 1.3 : side === -1 ? 1.3 : 1.44,
    theta: isSingle ? 0 : side * 0.97,
    y: isSingle ? 0 : 0.66 - rowT * 1.42 + (side === 1 ? -0.1 : 0.06),
  };
}

/** Extra scale-down so larger libraries still fit the composition. */
export function cardDensityScale(count: number): number {
  if (count > 6) return 0.6;
  if (count > 4) return 0.7;
  return 1;
}
