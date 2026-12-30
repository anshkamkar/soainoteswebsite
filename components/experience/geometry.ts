import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* -------------------------------------------------------------------------- */
/* Deterministic pseudo-random helper                                         */
/* -------------------------------------------------------------------------- */

function rand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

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
/* Procedural chrome spine primitives                                         */
/* -------------------------------------------------------------------------- */

/**
 * A swept tube with a variable radius along a Catmull-Rom curve. Used for the
 * organic horns, wings and processes of the spine.
 */
function sweepGeometry(
  points: THREE.Vector3[],
  radius: (t: number) => number,
  tubular: number,
  radial: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
  const frames = curve.computeFrenetFrames(tubular, false);
  const cols = radial + 1;
  const positions = new Float32Array((tubular + 1) * cols * 3);
  const indices: number[] = [];
  let w = 0;
  const centre = new THREE.Vector3();

  for (let i = 0; i <= tubular; i += 1) {
    const t = i / tubular;
    curve.getPointAt(t, centre);
    const r = Math.max(0.0001, radius(t));
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radial; j += 1) {
      const angle = (j / radial) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      positions[w++] = centre.x + r * (N.x * c + B.x * s);
      positions[w++] = centre.y + r * (N.y * c + B.y * s);
      positions[w++] = centre.z + r * (N.z * c + B.z * s);
    }
  }

  for (let i = 0; i < tubular; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Weld the normals at the UV seam so the highlight is unbroken.
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  for (let i = 0; i <= tubular; i += 1) {
    const left = i * cols;
    const right = left + radial;
    va.fromBufferAttribute(normal, left);
    vb.fromBufferAttribute(normal, right);
    va.add(vb).normalize();
    normal.setXYZ(left, va.x, va.y, va.z);
    normal.setXYZ(right, va.x, va.y, va.z);
  }
  normal.needsUpdate = true;
  return geometry;
}

interface LobedRingOptions {
  /** Major radius. */
  R: number;
  /** Tube radius. */
  r: number;
  /** Around-ring lump count. */
  lobes: number;
  /** Depth of the organic thickness variation (0..1). */
  amp: number;
  seed: number;
  /** Lift of the ring on one side so it reads as a tilted vertebra body. */
  tilt?: number;
  segU: number;
  segV: number;
}

/**
 * An organic, lobed torus shell: a vertebra body ring with irregular swollen
 * and pinched sections, not a clean CAD torus.
 */
function lobedRingGeometry({
  R,
  r,
  lobes,
  amp,
  seed,
  tilt = 0.22,
  segU,
  segV,
}: LobedRingOptions): THREE.BufferGeometry {
  const cols = segU + 1;
  const rows = segV + 1;
  const positions = new Float32Array(rows * cols * 3);
  const indices: number[] = [];
  let w = 0;

  for (let iv = 0; iv < rows; iv += 1) {
    const v = iv / segV;
    const phi = v * Math.PI * 2;
    for (let iu = 0; iu < cols; iu += 1) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;

      // Big irregular outline of the ring.
      const outline =
        1 +
        0.15 * Math.sin(3 * theta + seed * 2.1) +
        0.07 * Math.sin(5 * theta + seed * 1.3) +
        0.05 * Math.sin(2 * theta - seed);
      const major = R * outline;

      // Tube thickness swells and pinches along both angles.
      const thick =
        r *
        (1 +
          amp * (0.55 * Math.sin(lobes * phi + 2 * theta + seed) + 0.35 * Math.sin(3 * phi - theta + seed * 2.3)) +
          0.12 * Math.sin(4 * theta + seed));

      const ring = major + thick * Math.cos(phi);
      const x = ring * Math.cos(theta);
      const z = ring * Math.sin(theta);
      let y = thick * Math.sin(phi) * 0.78;
      y += tilt * R * (Math.sin(theta + seed) * 0.6 + Math.sin(theta * 2 + seed * 1.7) * 0.25);
      // Slight saddle: the ring warps up at the front and down at the back.
      y += 0.08 * R * Math.sin(theta * 3 + seed * 0.7);

      positions[w++] = x;
      positions[w++] = y;
      positions[w++] = z;
    }
  }

  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Weld normals along the theta seam (iu = 0 / iu = segU).
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  for (let iv = 0; iv < rows; iv += 1) {
    const left = iv * cols;
    const right = left + segU;
    va.fromBufferAttribute(normal, left);
    vb.fromBufferAttribute(normal, right);
    va.add(vb).normalize();
    normal.setXYZ(left, va.x, va.y, va.z);
    normal.setXYZ(right, va.x, va.y, va.z);
  }
  normal.needsUpdate = true;
  return geometry;
}

/**
 * A tall, intricate chrome spine sculpture.
 *
 * Each vertebra is assembled from lobed ring shells, a lower endplate, two
 * swept transverse horns, two neural-arch wings, a sweeping spinous process
 * and an anterior curl. Every part is a curved, organically deformed metallic
 * volume, placed with deterministic variation, then merged into one geometry
 * so the whole sculpture draws in a single call.
 */
export function createSpineGeometry(
  segments = 20,
  halfHeight = 9.2,
  detail: "high" | "low" = "high",
): THREE.BufferGeometry {
  const hi = detail === "high";
  const parts: THREE.BufferGeometry[] = [];
  const centres: THREE.Vector3[] = [];

  for (let i = 0; i < segments; i += 1) {
    const t = segments === 1 ? 0.5 : i / (segments - 1);
    const y = THREE.MathUtils.lerp(-halfHeight, halfHeight, t) + (rand(i * 3.1) - 0.5) * 0.2;
    const x = Math.sin(i * 0.55 + 0.4) * 0.2 + Math.sin(i * 0.23 + 1.4) * 0.12;
    const z = Math.cos(i * 0.47 + 0.2) * 0.15 - 0.1;
    centres.push(new THREE.Vector3(x, y, z));
  }

  // Fat organic core column that ties the vertebrae into one body.
  parts.push(
    sweepGeometry(
      centres,
      (t) => 0.21 + 0.13 * Math.abs(Math.sin(t * Math.PI * segments)),
      hi ? 240 : 120,
      hi ? 14 : 9,
    ),
  );

  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const unit = new THREE.Vector3(1, 1, 1);

  const place = (
    geometry: THREE.BufferGeometry,
    centre: THREE.Vector3,
    rotY: number,
    rotX = 0,
    rotZ = 0,
  ) => {
    euler.set(rotX, rotY, rotZ, "YXZ");
    quat.setFromEuler(euler);
    matrix.compose(centre, quat, unit);
    geometry.applyMatrix4(matrix);
    parts.push(geometry);
  };

  const hornRadius = (size: number) => (t: number) =>
    0.014 + 0.16 * size * Math.pow(1 - t, 0.85) * (0.5 + 0.5 * Math.min(1, t * 6));

  const wingRadius = (size: number) => (t: number) =>
    0.016 + 0.13 * size * Math.pow(Math.abs(Math.sin(Math.PI * Math.pow(t, 0.72))), 0.9);

  centres.forEach((centre, i) => {
    const size = (0.86 + 0.32 * rand(i * 5.3 + 1)) * (0.95 + 0.08 * Math.sin(i * 0.7));
    const yaw = i * 0.72 + rand(i * 2.7) * 0.6;
    const tiltX = (rand(i * 4.9) - 0.5) * 0.42;
    const tiltZ = (rand(i * 6.1) - 0.5) * 0.38;
    const R = 0.56 * size;
    const localYaw = yaw;
    const shellU = hi ? 64 : 36;
    const shellV = hi ? 22 : 12;
    const hornT = hi ? 26 : 14;
    const hornR = hi ? 12 : 8;
    const wingT = hi ? 22 : 12;
    const wingR = hi ? 10 : 7;

    // Vertebra body: a big irregular swollen ring.
    place(
      lobedRingGeometry({
        R,
        r: 0.24 * size,
        lobes: 3 + (i % 2),
        amp: 0.36,
        seed: i * 1.7 + 0.3,
        tilt: 0.26,
        segU: shellU,
        segV: shellV,
      }),
      centre,
      localYaw,
      tiltX,
      tiltZ,
    );

    // Lower skirt plate: a wide, flatter lobed bowl under the body, bridging
    // to the vertebra below so the column reads as one mass.
    const plate = lobedRingGeometry({
      R: R * 1.3,
      r: 0.095 * size,
      lobes: 5,
      amp: 0.5,
      seed: i * 2.6 + rand(i * 9.1) * 4,
      tilt: 0.16,
      segU: hi ? 56 : 30,
      segV: hi ? 16 : 9,
    });
    place(plate, new THREE.Vector3(centre.x, centre.y - 0.3 * size, centre.z), localYaw + 0.5, tiltX * 1.2, tiltZ);

    // Upper collar: a second, smaller ring twisted against the body.
    const collar = lobedRingGeometry({
      R: R * 0.8,
      r: 0.13 * size,
      lobes: 4,
      amp: 0.42,
      seed: i * 3.9 + rand(i * 4.3) * 5,
      tilt: 0.2,
      segU: hi ? 44 : 24,
      segV: hi ? 14 : 9,
    });
    place(collar, new THREE.Vector3(centre.x, centre.y + 0.34 * size, centre.z), localYaw - 0.6, tiltX * 0.8, tiltZ * 1.1);

    // Two lateral transverse horns sweeping out from the body.
    for (const side of [-1, 1] as const) {
      const reach = (0.58 + 0.5 * rand(i * 3.3 + side * 1.7 + 2) + (side === (i % 2 === 0 ? 1 : -1) ? 0.16 : 0)) * size;
      const lift = (rand(i * 2.1 + side * 3.1) - 0.45) * 0.62;
      const horn = sweepGeometry(
        [
          new THREE.Vector3(side * R * 0.62, 0.02, 0.02),
          new THREE.Vector3(side * (R + reach * 0.32), 0.08 + lift * 0.3, 0.16 * side),
          new THREE.Vector3(side * (R + reach * 0.7), 0.14 + lift * 0.7, -0.26 * side + 0.08),
          new THREE.Vector3(side * (R + reach), 0.08 + lift, -0.42 * side + 0.14),
        ],
        hornRadius(size),
        hornT,
        hornR,
      );
      place(horn, centre, localYaw, tiltX * 0.6, tiltZ * 0.6);
    }

    // Neural arch: two wings curling up and back.
    for (const side of [-1, 1] as const) {
      const spread = (0.8 + 0.25 * rand(i * 7.3 + side + 4)) * size;
      const wing = sweepGeometry(
        [
          new THREE.Vector3(side * 0.08 * size, 0.08 * size, -R * 0.55),
          new THREE.Vector3(side * 0.3 * spread, 0.42 * size, -R * 0.95),
          new THREE.Vector3(side * 0.62 * spread, 0.46 * size, -R * 1.35),
          new THREE.Vector3(side * 0.86 * spread, 0.24 * size, -R * 1.6),
        ],
        wingRadius(size),
        wingT,
        wingR,
      );
      place(wing, centre, localYaw, tiltX * 0.8, tiltZ * 0.8);
    }

    // Spinous process: a curved spike sweeping back and down.
    const spike = sweepGeometry(
      [
        new THREE.Vector3(0, 0.07 * size, -R * 0.35),
        new THREE.Vector3(0.05 * size, 0.02 * size, -R * 0.95),
        new THREE.Vector3(-0.05 * size, -0.2 * size, -R * 1.55),
        new THREE.Vector3(0.04 * size, -0.46 * size, -R * 1.95),
      ],
      hornRadius(size),
      hornT,
      hornR,
    );
    place(spike, centre, localYaw, tiltX, tiltZ);

    // Anterior curl: a short horn curling forward for layered depth.
    if (hi) {
      const side = i % 2 === 0 ? 1 : -1;
      const curl = sweepGeometry(
        [
          new THREE.Vector3(side * R * 0.5, -0.06 * size, R * 0.3),
          new THREE.Vector3(side * R * 0.85, -0.28 * size, R * 0.95),
          new THREE.Vector3(side * R * 0.55, -0.42 * size, R * 1.35),
          new THREE.Vector3(side * R * 0.1, -0.34 * size, R * 1.5),
        ],
        (t) => 0.012 + 0.08 * size * Math.pow(1 - t, 0.9) * (0.5 + 0.5 * Math.min(1, t * 6)),
        hornT,
        hornR,
      );
      place(curl, centre, localYaw, tiltX, tiltZ);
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
