/** Responsive 3D composition math for the home experience. */

/** Half-length of the chrome star's arms (world units). */
export const STAR_RADIUS = 2.55;
export const CARD_W = 2.56;
export const CARD_H = 1.6;
/** World height of the anatomical spine model. */
export const SPINE_HEIGHT = 10.8;

const DEG = Math.PI / 180;

export interface SceneLayout {
  isMobile: boolean;
  cameraZ: number;
  fov: number;
  halfWidth: number;
  halfHeight: number;
  starHero: { x: number; y: number; z: number; scale: number };
  starTransition: { x: number; y: number; z: number; scale: number };
  /** Spine at the centre of the helical staircase. */
  spine: { x: number; y: number; z: number; height: number; yaw: number };
  /** Base scale of a notebook (before size/density adjustments). */
  cardScale: number;
  /** Genuine helix around the spine: radius, vertical rise per step, focus pull. */
  helix: {
    baseRadius: number;
    focusRadius: number;
    /** Sideways pull of the focused panel, so it sits just right of the spine. */
    focusOffsetX: number;
    focusScale: number;
    helixStep: number;
    startY: number;
    endY: number;
  };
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
    // Portrait: the spiral wraps around a centred spine; the camera sits back
    // so side panels and the foreground panel all stay inside the viewport.
    const cameraZ = 10.5;
    const fov = 42;
    const halfHeight = Math.tan((fov * DEG) / 2) * cameraZ;
    const halfWidth = halfHeight * aspect;
    const starScale = clamp((halfWidth * 1.5) / STAR_RADIUS, 0.36, 0.62);
    const starY = halfHeight * 0.44;
    const baseRadius = clamp(halfWidth * 0.48, 0.7, 0.95);

    return {
      isMobile: true,
      cameraZ,
      fov,
      halfWidth,
      halfHeight,
      starHero: { x: 0, y: starY, z: 0, scale: starScale },
      starTransition: { x: 0, y: 0.06, z: 2.9, scale: 3.4 },
      spine: { x: 0, y: 0, z: -0.95, height: 8.6, yaw: -0.95 },
      cardScale: clamp((halfWidth * 1.62) / CARD_W, 0.48, 0.62),
      helix: {
        baseRadius,
        focusRadius: baseRadius * 0.34,
        focusOffsetX: 0,
        focusScale: 1.14,
        helixStep: 0.76,
        startY: -0.2,
        endY: 0.32,
      },
    };
  }

  const cameraZ = 7.6;
  const fov = 35;
  const halfHeight = Math.tan((fov * DEG) / 2) * cameraZ;
  const halfWidth = halfHeight * aspect;

  const starScale = clamp(halfWidth * 0.225, 0.66, 0.92);
  const starX = Math.min(2.35, Math.max(1.55, halfWidth - starScale * STAR_RADIUS * 0.72 - 0.12));

  // The spine sits slightly right of centre so the editorial copy keeps the
  // left column and the glass panels wrap around the column on both sides.
  const spineZ = -0.8;
  const spineX = clamp(halfWidth * 0.29, 0.7, 1.35);
  const baseRadius = clamp(halfWidth * 0.375, 1.0, 1.55);

  return {
    isMobile: false,
    cameraZ,
    fov,
    halfWidth,
    halfHeight,
    starHero: { x: starX, y: -0.02, z: 0, scale: starScale },
    starTransition: { x: 0.04, y: 0.03, z: 2.55, scale: 2.95 },
    spine: { x: spineX, y: 0, z: spineZ, height: SPINE_HEIGHT, yaw: -0.95 },
    cardScale: clamp(halfWidth * 0.185, 0.5, 0.7),
    helix: {
      baseRadius,
      focusRadius: baseRadius * 0.32,
      focusOffsetX: 0.2,
      focusScale: 1.16,
      helixStep: 1.02,
      startY: -0.55,
      endY: 0.45,
    },
  };
}

/** Extra scale-down so larger libraries still fit the spiral composition. */
export function cardDensityScale(count: number): number {
  if (count > 8) return 0.72;
  if (count > 6) return 0.84;
  return 1;
}
