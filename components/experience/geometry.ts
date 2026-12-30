import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
  /** Out-of-plane bend of the arms. */
  curl?: number;
  segmentsU?: number;
  segmentsV?: number;
}

/**
 * A genuine 3D four-pointed star: the surface of the L^p unit ball for p < 1
 * (sharp tips on the four arms and on the two short Z poles, with concave
 * faces), twisted around its Z axis and gently curled. The result is a smooth,
 * closed, reflective liquid-chrome volume.
 */
export function createStarGeometry(options: StarGeometryOptions = {}): THREE.BufferGeometry {
  const {
    armLength = 2.2,
    thickness = 0.62,
    sharpness = 0.56,
    twist = 1.2,
    curl = 0.4,
    segmentsU = 240,
    segmentsV = 120,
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

      const radius = Math.pow(denominator, -1 / sharpness);
      let x = dx * radius;
      let y = dy * radius;
      let z = dz * radius;

      // Swirl the thick core around Z: the twist fades toward the thin arms.
      const swirl = twist * (z / thickness);
      const cs = Math.cos(swirl);
      const sn = Math.sin(swirl);
      const rx = x * cs - y * sn;
      const ry = x * sn + y * cs;
      x = rx;
      y = ry;

      // Organic bend: opposite arms curl in opposite Z directions.
      const radial = Math.sqrt(x * x + y * y);
      z += curl * 0.25 * radial * radial * Math.cos(theta - 0.55);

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
/* Chrome spine                                                               */
/* -------------------------------------------------------------------------- */

/**
 * A tall, organically sculpted chrome spine: stacked, deformed vertebra rings,
 * lateral wing processes, rear spinous processes, joint discs, and a wavy core
 * tube that links every vertebra together. Everything is merged into a single
 * geometry so the whole spine draws in one call.
 */
export function createSpineGeometry(segments = 15, halfHeight = 8.8): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const centres: THREE.Vector3[] = [];

  for (let i = 0; i < segments; i += 1) {
    const t = segments === 1 ? 0.5 : i / (segments - 1);
    const y = THREE.MathUtils.lerp(-halfHeight, halfHeight, t);
    const x = Math.sin(i * 0.72) * 0.32 + Math.sin(i * 0.31 + 1.1) * 0.2;
    const z = Math.cos(i * 0.55 + 0.4) * 0.22 - 0.35;
    centres.push(new THREE.Vector3(x, y, z));
  }

  // Wavy core column that ties the vertebrae together.
  const coreCurve = new THREE.CatmullRomCurve3(centres);
  const core = new THREE.TubeGeometry(coreCurve, 150, 0.105, 10, false);
  parts.push(core);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();

  const push = (
    geometry: THREE.BufferGeometry,
    pos: THREE.Vector3,
    rot: [number, number, number],
    scl: [number, number, number],
  ) => {
    euler.set(rot[0], rot[1], rot[2]);
    quaternion.setFromEuler(euler);
    scale.set(scl[0], scl[1], scl[2]);
    matrix.compose(pos, quaternion, scale);
    geometry.applyMatrix4(matrix);
    parts.push(geometry);
  };

  centres.forEach((centre, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const spread = 0.5 + 0.09 * Math.sin(i * 1.7 + 0.4);
    const yaw = i * 0.55;

    // Vertebra ring: a torus bent into an organic, lobed shape.
    const ring = new THREE.TorusGeometry(spread, 0.185, 16, 40);
    const ringPos = ring.getAttribute("position") as THREE.BufferAttribute;
    for (let k = 0; k < ringPos.count; k += 1) {
      const vx = ringPos.getX(k);
      const vy = ringPos.getY(k);
      const vz = ringPos.getZ(k);
      const angle = Math.atan2(vy, vx);
      const bulge =
        1 + 0.2 * Math.sin(angle * 3 + i * 1.9) + 0.08 * Math.sin(angle * 2 - i * 0.7);
      const px = vx * bulge;
      const py = vy * bulge;
      const pz = vz * (0.88 + 0.3 * Math.cos(angle * 3 + i * 0.9));
      ringPos.setXYZ(k, px, py, pz);
    }
    ring.computeVertexNormals();
    // Tilted toward the viewer so the rings read as vertebra loops, not discs.
    push(
      ring,
      new THREE.Vector3(centre.x, centre.y, centre.z),
      [0.62 + 0.3 * Math.sin(i * 1.25), yaw, 0.32 * Math.sin(i * 0.85 + 0.3)],
      [1, 1.15, 1],
    );

    // Lateral wing processes (transverse processes), alternating sides.
    for (const wingSide of [-1, 1] as const) {
      const reach = spread + 0.5 + (wingSide === side ? 0.3 : 0.08) + 0.08 * Math.sin(i * 1.1 + wingSide);
      const wx = centre.x + Math.cos(yaw) * reach * wingSide;
      const wz = centre.z - Math.sin(yaw) * reach * wingSide;
      const wy = centre.y + 0.14 * Math.sin(i * 1.5 + wingSide * 0.9);
      const wing = new THREE.SphereGeometry(1, 18, 12);
      push(
        wing,
        new THREE.Vector3(wx, wy, wz),
        [0.1 * Math.sin(i + wingSide), yaw, wingSide * (0.38 * Math.sin(i * 0.8 + 0.5) + 0.16)],
        [0.95 + 0.16 * Math.sin(i * 0.9 + wingSide), 0.15, 0.22],
      );
    }

    // Rear spinous process, pointing away from the camera.
    const back = new THREE.SphereGeometry(1, 16, 12);
    push(
      back,
      new THREE.Vector3(
        centre.x + Math.cos(yaw + Math.PI / 2) * (spread + 0.3),
        centre.y + 0.1 * Math.sin(i * 1.8),
        centre.z + Math.sin(yaw + Math.PI / 2) * (spread + 0.3) - 0.15,
      ),
      [0.2 * Math.sin(i * 0.7), yaw + Math.PI / 2, 0.35 * Math.sin(i * 1.1)],
      [0.74 + 0.1 * Math.cos(i * 0.8), 0.17, 0.22],
    );

    // Joint disc between this vertebra and the next one.
    const next = centres[i + 1];
    if (next) {
      const disc = new THREE.SphereGeometry(1, 20, 14);
      push(
        disc,
        new THREE.Vector3((centre.x + next.x) / 2, (centre.y + next.y) / 2, (centre.z + next.z) / 2),
        [0.2 * Math.sin(i * 0.6), yaw * 0.6, 0.2 * Math.cos(i * 0.9)],
        [spread * 0.7, 0.24, spread * 0.6],
      );
    }
  });

  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());

  if (!merged) {
    // Extremely defensive fallback: never leave the scene without a spine.
    return new THREE.TorusKnotGeometry(0.6, 0.22, 128, 16, 2, 3);
  }

  merged.computeBoundingSphere();
  return merged;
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

/** A rounded-rectangle ring (used as the chrome frame around each notebook). */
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
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/** The smoked-glass slab of a notebook. Group 0 = faces, group 1 = rim/bevels. */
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
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return geometry;
}
