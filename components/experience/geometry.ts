import * as THREE from "three";

/* -------------------------------------------------------------------------- */
/* Chrome star                                                                */
/* -------------------------------------------------------------------------- */

export interface StarGeometryOptions {
  /** Half-length of the four in-plane arms. */
  armLength?: number;
  /** Half-thickness along Z. */
  thickness?: number;
  /** Lower values give sharper tips and deeper concave faces (L^p quasi-norm). */
  sharpness?: number;
  /** Total swirl of the core around the Z axis, in radians. */
  twist?: number;
  /** Out-of-plane bend of the arms (alternating pinwheel). */
  curl?: number;
  segmentsU?: number;
  segmentsV?: number;
}

/**
 * A genuine 3D four-armed liquid-chrome star.
 *
 * Base shape: the surface of an L^p unit ball (p < 1), which gives four razor
 * arms, two short Z poles and deeply concave faces between the arms. On top of
 * that, the core is swirled around Z, the arms bend out of plane in opposite
 * pairs (pinwheel), the cross-section is flattened into sails, and angular
 * flutes run along the arms so reflections break into flowing contours.
 */
export function createStarGeometry(options: StarGeometryOptions = {}): THREE.BufferGeometry {
  const {
    armLength = 2.55,
    thickness = 0.5,
    sharpness = 0.46,
    twist = 1.35,
    curl = 0.42,
    segmentsU = 288,
    segmentsV = 144,
  } = options;

  const columns = segmentsU + 1;
  const rows = segmentsV + 1;
  const positions = new Float32Array(rows * columns * 3);
  const uvs = new Float32Array(rows * columns * 2);
  const indices: number[] = new Array(segmentsU * segmentsV * 6);

  let write = 0;
  let uvWrite = 0;

  for (let iv = 0; iv < rows; iv += 1) {
    const phi = (iv / segmentsV) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let iu = 0; iu < columns; iu += 1) {
      const theta = (iu / segmentsU) * Math.PI * 2;
      const dx = sinPhi * Math.cos(theta);
      const dy = sinPhi * Math.sin(theta);
      const dz = cosPhi;

      const denominator =
        Math.pow(Math.abs(dx) / armLength, sharpness) +
        Math.pow(Math.abs(dy) / armLength, sharpness) +
        Math.pow(Math.abs(dz) / thickness, sharpness);

      let radius = Math.pow(denominator, -1 / sharpness);

      // Angular flutes: soft ridges that run from the core out along each arm
      // so the mirror surface breaks into the flowing contour lines of liquid
      // chrome instead of one flat highlight per face.
      const midBand = Math.pow(sinPhi, 1.4);
      const flute =
        0.06 * Math.sin(8 * theta + 1.1 * Math.sin(3 * phi)) +
        0.032 * Math.sin(14 * theta - 2.2 * phi) +
        0.02 * Math.sin(4 * theta + 0.7);
      radius *= 1 + flute * midBand * (1 - 0.35 * Math.pow(Math.abs(cosPhi), 2));

      let x = dx * radius;
      let y = dy * radius;
      let z = dz * radius;

      const radial = Math.sqrt(x * x + y * y);

      // Swirl the thick core around Z. The twist fades toward the thin tips so
      // the arms stay needle sharp while the centre twists like taffy.
      const swirl = twist * (z / thickness) * (1 - 0.42 * (radial / armLength));
      const cs = Math.cos(swirl);
      const sn = Math.sin(swirl);
      const rx = x * cs - y * sn;
      const ry = x * sn + y * cs;
      x = rx;
      y = ry;

      // Pinwheel: neighbouring arms bend to opposite sides of the XY plane.
      z += curl * Math.pow(radial / armLength, 1.55) * Math.cos(2 * theta - 0.85) * 0.95;

      // A gentle S-bend along each arm keeps the silhouette organic.
      const bend = 0.1 * Math.pow(radial / armLength, 2) * Math.sin(2 * theta + 0.4);
      x += -Math.sin(2 * theta - 0.85) * bend;
      y += Math.cos(2 * theta - 0.85) * bend;

      positions[write++] = x;
      positions[write++] = y;
      positions[write++] = z;
      uvs[uvWrite++] = iu / segmentsU;
      uvs[uvWrite++] = iv / segmentsV;
    }
  }

  let index = 0;
  for (let iv = 0; iv < segmentsV; iv += 1) {
    for (let iu = 0; iu < segmentsU; iu += 1) {
      const a = iv * columns + iu;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      indices[index++] = a;
      indices[index++] = c;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = c;
      indices[index++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  smoothStarNormals(geometry, segmentsU, segmentsV);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** Blends normals across the UV seam and at the two poles so reflections stay clean. */
function smoothStarNormals(geometry: THREE.BufferGeometry, segmentsU: number, segmentsV: number): void {
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const columns = segmentsU + 1;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  // Seam (iu = 0 and iu = segmentsU)
  for (let iv = 0; iv <= segmentsV; iv += 1) {
    const left = iv * columns;
    const right = left + segmentsU;
    a.fromBufferAttribute(normal, left);
    b.fromBufferAttribute(normal, right);
    a.add(b).normalize();
    normal.setXYZ(left, a.x, a.y, a.z);
    normal.setXYZ(right, a.x, a.y, a.z);
  }

  // Poles (iv = 0 and iv = segmentsV): average every normal in the row.
  for (const iv of [0, segmentsV]) {
    const start = iv * columns;
    a.set(0, 0, 0);
    for (let iu = 0; iu < segmentsU; iu += 1) {
      b.fromBufferAttribute(normal, start + iu);
      a.add(b);
    }
    if (a.lengthSq() > 0) a.normalize();
    for (let iu = 0; iu <= segmentsU; iu += 1) {
      normal.setXYZ(start + iu, a.x, a.y, a.z);
    }
  }

  normal.needsUpdate = true;
}

/* -------------------------------------------------------------------------- */
/* Rounded rectangles for the glass notebooks                                 */
/* -------------------------------------------------------------------------- */

function traceRoundedRect(target: THREE.Shape | THREE.Path, width: number, height: number, radius: number): void {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  target.moveTo(-w + r, -h);
  target.lineTo(w - r, -h);
  target.quadraticCurveTo(w, -h, w, -h + r);
  target.lineTo(w, h - r);
  target.quadraticCurveTo(w, h, w - r, h);
  target.lineTo(-w + r, h);
  target.quadraticCurveTo(-w, h, -w, h - r);
  target.lineTo(-w, -h + r);
  target.quadraticCurveTo(-w, -h, -w + r, -h);
}

export function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  traceRoundedRect(shape, width, height, radius);
  return shape;
}

/** A thin rounded-rectangle ring: the polished silver edge around each notebook. */
export function createRoundedRectFrameGeometry(
  width: number,
  height: number,
  radius: number,
  border: number,
  depth: number,
): THREE.BufferGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const hole = new THREE.Path();
  traceRoundedRect(hole, width - border * 2, height - border * 2, Math.max(0.02, radius - border * 0.7));
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** The smoked-glass slab of a notebook. */
export function createGlassSlabGeometry(
  width: number,
  height: number,
  radius: number,
  depth: number,
): THREE.BufferGeometry {
  const shape = createRoundedRectShape(width, height, radius);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return geometry;
}
