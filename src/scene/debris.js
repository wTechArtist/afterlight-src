import {
  poolFloorYAtZ,
  POOL_WATER_SURFACE_Y,
  buildBrokenWindowWall,
  KEYCAP_GLYPH_LABELS,
  PAPER_LABEL_TEXTS,
} from "./pool.js";
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Euler,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { foyerPrintAtlas } from "./wing.js";
const { PI, cos, sin, abs, min, max, sqrt, floor, ceil, hypot } = Math,
  COLLAPSE_TAU = 2 * PI,
  clampValue = (value, lower, upper) => min(upper, max(lower, value)),
  saturate01 = (value) => clampValue(value, 0, 1),
  lerpValue = (start, end, amount) => start + (end - start) * amount,
  vec3Sub = (vecA, vecB) => [vecA[0] - vecB[0], vecA[1] - vecB[1], vecA[2] - vecB[2]],
  vec3AddScaled = (base, direction, scale = 1) => [
    base[0] + scale * direction[0],
    base[1] + scale * direction[1],
    base[2] + scale * direction[2],
  ],
  vec3Cross = (vecA, vecB) => [
    vecA[1] * vecB[2] - vecA[2] * vecB[1],
    vecA[2] * vecB[0] - vecA[0] * vecB[2],
    vecA[0] * vecB[1] - vecA[1] * vecB[0],
  ],
  vec3Dot = (vecA, vecB) => vecA[0] * vecB[0] + vecA[1] * vecB[1] + vecA[2] * vecB[2],
  vec3Normalize = (vec) => {
    const invLength = 1 / hypot(...vec);
    return vec.map((component) => component * invLength);
  },
  UP_VEC3 = [0, 1, 0],
  rectCorners = (width, depth) => [
    [-width / 2, -depth / 2],
    [-width / 2, depth / 2],
    [width / 2, depth / 2],
    [width / 2, -depth / 2],
  ];
function createRng(env, seed) {
  const random = env.rng(seed);
  return {
    rand: random,
    range: (e, s) => e + (s - e) * random(),
    pick: (e) => e[floor(e.length * random())],
    bell: () => 0.5 * (random() + random() - random() - random()),
  };
}
class CollapseMeshBatch {
  constructor(n, t) {
    this.material = n;
    this.baked = t;
    this.position = [];
    this.color = [];
    this.uv = [];
    this.index = [];
    this.tint = new Color();
  }
  use(n) {
    this.tint.setHex(n);
    return this;
  }
  face(n, t = 1, e) {
    const s = n[0],
      a = n[1],
      vertexC = n[2],
      faceNormal = vec3Cross(vec3Sub(a, s), vec3Sub(vertexC, s)),
      absNormalX = abs(faceNormal[0]),
      absNormalY = abs(faceNormal[1]),
      absNormalZ = abs(faceNormal[2]);
    if (max(absNormalX, absNormalY, absNormalZ) < 1e-10) return;
    const uAxis = absNormalX > max(absNormalY, absNormalZ) ? 2 : 0,
      vAxis = absNormalY > max(absNormalX, absNormalZ) ? 2 : 1,
      flipWinding = e && vec3Dot(faceNormal, e) < 0,
      baseIndex = this.position.length / 3,
      tintColor = this.tint;
    for (const m of n) {
      this.position.push(m[0], m[1], m[2]);
      this.uv.push(m[4] ?? m[uAxis], m[5] ?? m[vAxis]);
      const lowShade = saturate01((POOL_WATER_SURFACE_Y + 0.092 - m[1]) * 10),
        brightness = t * (m[3] ?? 1) * (1 - 0.45 * lowShade);
      this.color.push(brightness * tintColor.r, brightness * tintColor.g, brightness * tintColor.b);
    }
    for (let m = 2; m < n.length; m++) {
      if (flipWinding) this.index.push(baseIndex, baseIndex + m, baseIndex + m - 1);
      else this.index.push(baseIndex, baseIndex + m - 1, baseIndex + m);
    }
  }
  emit(n) {
    const t = new BufferGeometry();
    for (const [s, a] of [
      ["position", 3],
      ["uv", 2],
      ["color", 3],
    ])
      t.setAttribute(s, new Float32BufferAttribute(this[s], a));
    t.setIndex(this.index);
    t.computeVertexNormals();
    const e = new Mesh(t, this.material);
    e.name = "Basin collapse · " + this.material.name;
    if (!this.baked) e.userData.noBake = true;
    if (this.material.transparent) {
      e.userData.noShadow = true;
      e.renderOrder = 5;
    }
    n.add(e);
    return this.index.length / 3;
  }
}
function createCollapseKit(env) {
  const batches = new Map(),
    partCounts = {},
    clayMaterial = env.mat("kilnClay", 16777215, {
      map: "/art/breach-clay.webp",
      normalMap: "/art/breach-clay-n.webp",
      repeat: true,
      size: 0.36,
      roughness: 0.92,
      bump: 0.84,
    }),
    paneMaterial = env.mat("pane", 16777215, {
      map: "/surface/glass.webp",
      side: 2,
      transparent: true,
      depthWrite: false,
      roughness: 0.31,
    }),
    ragMaterial = env.mat("litter-rags", 16777215, {
      map: "/art/litter-rags.webp",
      roughness: 0.72,
      side: 2,
    });
  function useBatch(i, u = 16777215, b = true) {
    const d = i + (b ? 1 : 0);
    if (!batches.has(d)) {
      const c =
        i === "kilnClay"
          ? clayMaterial
          : i === "pane"
            ? paneMaterial
            : i === "rag"
              ? ragMaterial
              : env.mat(i);
      batches.set(d, new CollapseMeshBatch(c, b));
    }
    return batches.get(d).use(u);
  }
  function countPart(i, u = 1) {
    partCounts[i] = (partCounts[i] || 0) + u;
  }
  function finishAll(i) {
    let u = 0,
      b = 0;
    for (const d of batches.values()) {
      if (!d.index.length) continue;
      const c = d.emit(i);
      u += c;
      if (d.baked) b += c;
    }
    return {
      triangles: u,
      baked: b,
      parts: partCounts,
      pieces: Object.values(partCounts).reduce((d, c) => d + c, 0),
    };
  }
  return {
    kit: env,
    use: useBatch,
    count: countPart,
    finish: finishAll,
  };
}
const COLLAPSE_RUBBLE_MOUNDS = [
  [-11.43, -1.77, 2.38, 2.46, 0.53, 1.176],
  [-11.02, -2.61, 1.98, 1.32, 0.82, 0.795],
  [-11.32, -0.152, 1.514, 1.363, -0.41, 0.532],
  [-10.426, -1.72, 1.21, 0.724, 0.791, 0.568],
  [-9.923, -2.773, 1.779, 0.877, 0.396, 0.314],
  [-8.637, -3.408, 1.18, 0.562, 0.542, 0.123],
  [-11.27, -4.47, 0.949, 1.22, -0.15, 0.202],
  [-11.39, -5.871, 1.356, 1.978, -0.294, 0.405],
  [-10.496, -6.322, 1.39, 0.693, 0.553, 0.202],
  [-11.39, -8.04, 0.726, 1.059, -0.023, 0.136],
  [-11.45, -11.97, 0.873, 1.447, 0.317, 0.271],
  [-9.42, -12.366, 1.095, 0.585, -0.024, 0.144],
  [-7.717, -12.446, 1.46, 0.452, -0.087, 0.108],
  [-3.964, -12.386, 1.104, 0.659, 0.126, 0.185],
  [-1.587, -12.342, 1.446, 1.913, 0.241, 0.413],
  [-1.808, -11.414, 0.839, 1.403, 0.352, 0.272],
  [-1.621, -6.461, 1.364, 0.882, -0.413, 0.247],
  [-1.602, -3.766, 0.733, 1.493, 0.03, 0.117],
  [-1.526, 1.642, 1.045, 2.648, -0.068, 0.398],
  [-1.981, 3.588, 0.934, 0.771, 0.59, 0.141],
  [-1.665, 6.214, 0.597, 1.196, -0.318, 0.193],
  [-1.56, 9.513, 0.789, 1.062, 0.211, 0.196],
  [-1.727, 12.284, 1.879, 1.771, 0.485, 0.554],
  [-2.919, 12.293, 0.934, 1.213, -0.291, 0.215],
  [-11.268, 12.243, 1.841, 1.374, -0.646, 0.409],
  [-10.322, 11.798, 1.025, 1.152, -0.327, 0.269],
  [-11.376, 9.307, 0.74, 1.022, 0.45, 0.114],
  [-11.344, 6.966, 0.88, 1.315, 0.286, 0.167],
  [-11.343, 3.527, 0.964, 1.441, -0.28, 0.21],
].map(([centerX, centerZ, radiusX, radiusZ, angle, height]) => ({
  x: centerX,
  z: centerZ,
  a: radiusX,
  b: radiusZ,
  c: cos(angle),
  s: sin(angle),
  h: height,
}));
function rubbleHeightAt(posX, posZ) {
  const warpedX = posX + 0.057 * sin(7.23 * posZ + 3.1 * posX) + 0.037 * cos(posX * 13 - posZ * 3.1),
    warpedZ = posZ + 0.071 * sin(6.7 * posX - 2.4 * posZ) + 0.045 * sin(posZ * 13 + 2.56 * posX);
  let height = 0;
  for (const mound of COLLAPSE_RUBBLE_MOUNDS) {
    const deltaX = warpedX - mound.x,
      deltaZ = warpedZ - mound.z;
    if (abs(deltaX) > 2.6 || abs(deltaZ) > 2.7) continue;
    const localU = (deltaX * mound.c - deltaZ * mound.s) / mound.a,
      localV = (deltaX * mound.s + deltaZ * mound.c) / mound.b,
      distSq = localU * localU + localV * localV;
    if (distSq >= 1) continue;
    const dist = sqrt(distSq),
      moundHeight = mound.h * (1 - dist) * (1 - 0.207 * dist);
    height = max(moundHeight, height) + min(moundHeight, height) * 0.125;
  }
  const noiseA = sin(posX * 14.14 + posZ * 2.9) * cos(posZ * 11.37 + posX * 1.35),
    noiseB = 0.59 * cos(posZ * 23.2 - posX * 8.112) + 0.31 * sin(posX * 30.6 + posZ * 15.3);
  return height + 0.063 * min(1, height * 9) * (noiseA * 0.81 + noiseB * 0.54);
}
function buildRubbleTerrain(kit) {
  const dirtBatch = kit.use("dirt", 15523789),
    rng = createRng(kit.kit, 78212),
    strips = [];
  for (const [s, a] of [
    [-12.5, -6.5],
    [-6.5, 5.5],
    [5.5, 12.5],
  ]) {
    let b = function (d) {
      if (u[d]) return u[d];
      const c = -11.5 + (10 * (d % r)) / 89,
        f = lerpValue(s, a, floor(d / r) / x);
      return (u[d] = [c, poolFloorYAtZ(f) + i[d], f, 0.57, c * 1.736, f * 1.736]);
    };
    const x = ceil((a - s) * 8.77),
      r = 90,
      i = new Float32Array((x + 1) * r),
      u = [];
    for (let d = 0; d <= x; d++)
      for (let c = 0; c <= 89; c++) {
        const f = c + d * r,
          p = -11.5 + (10 * c) / 89,
          zPos = lerpValue(s, a, d / x),
          height = zPos > 10 && abs(p + 6.5) < 2.727 ? 0 : rubbleHeightAt(p, zPos);
        i[f] = height - 0.008;
        if (i[f] <= 0) continue;
        const shade = rng.range(0.63, 1.08) * (0.66 + 0.34 * saturate01(height * 7));
        u[f] = [p, poolFloorYAtZ(zPos) + i[f], zPos, shade, p * 1.736, zPos * 1.736 + height * 0.511];
      }
    for (let d = 0; d < x; d++)
      for (let c = 0; c < 89; c++) {
        const f = c + r * d,
          p = f + r;
        if (max(i[f], i[p], i[p + 1]) > 0) dirtBatch.face([b(f), b(p), b(p + 1)]);
        if (max(i[f], i[f + 1], i[p + 1]) > 0) dirtBatch.face([b(f), b(p + 1), b(f + 1)]);
      }
    strips.push({
      n: 89,
      m: x,
      stride: r,
      h: i,
      z0: s,
      z1: a,
    });
  }
  return (s, a) => {
    const strip = strips[a <= -6.5 ? 0 : a < 5.5 ? 1 : 2],
      x = strip.n * saturate01((s + 11.5) * 0.1),
      r = strip.m * saturate01((a - strip.z0) / (strip.z1 - strip.z0)),
      i = min(floor(x), strip.n - 1),
      u = min(floor(r), strip.m - 1),
      b = x - i,
      d = r - u,
      c = i + u * strip.stride,
      f = strip.h,
      p =
        f[c] * (1 - max(b, d)) +
        f[c + strip.stride + 1] * min(b, d) +
        f[c + (b > d ? 1 : strip.stride)] * abs(b - d);
    return poolFloorYAtZ(a) + max(0, p);
  };
}
function createSurfaceIndex(baseHeight) {
  const cells = new Map(),
    cellKeyAt = (a, l) => floor(a / 0.204) + 128 * floor(l / 0.204);
  function registerTriangle(a, l, x) {
    const r = l[0] - a[0],
      i = l[2] - a[2],
      u = x[0] - a[0],
      b = x[2] - a[2],
      d = r * b - i * u;
    if (abs(d) < 1e-8) return;
    const c = {
        x: a[0],
        y: a[1],
        z: a[2],
        ax: b / d,
        az: -u / d,
        bx: -i / d,
        bz: r / d,
        dy: l[1] - a[1],
        ey: x[1] - a[1],
      },
      cellX0 = floor(min(a[0], l[0], x[0]) / 0.204),
      cellX1 = floor(max(a[0], l[0], x[0]) / 0.204),
      cellZ0 = floor(min(a[2], l[2], x[2]) / 0.204),
      cellZ1 = floor(max(a[2], l[2], x[2]) / 0.204);
    for (let cellX = cellX0; cellX <= cellX1; cellX++)
      for (let cellZ = cellZ0; cellZ <= cellZ1; cellZ++) {
        const cellKey = cellX + 128 * cellZ;
        if (!cells.has(cellKey)) cells.set(cellKey, []);
        cells.get(cellKey).push(c);
      }
  }
  function topAt(a, l) {
    let x = baseHeight(a, l);
    const r = cells.get(cellKeyAt(a, l));
    if (r)
      for (const i of r) {
        const u = a - i.x,
          b = l - i.z,
          d = u * i.ax + b * i.az,
          c = u * i.bx + b * i.bz;
        if (d >= 0 && c >= 0 && d + c <= 1) x = max(x, i.y + d * i.dy + c * i.ey);
      }
    return x;
  }
  return {
    register: registerTriangle,
    top: topAt,
  };
}
function createPlacementFrame(kit, originX, originZ, yaw, outline, sink = 0.001, heightAt = kit.top) {
  const cosYaw = cos(yaw),
    sinYaw = sin(yaw),
    samples = outline.map(([m, h, g = 0]) => [
      m,
      h,
      heightAt(originX + cosYaw * m + sinYaw * h, originZ + cosYaw * h - sinYaw * m) - g,
    ]);
  let planeHeight = -1 / 0,
    slopeX = 0,
    slopeZ = 0;
  for (let m = 0; m < samples.length - 2; m++) {
    const [h, g, y] = samples[m];
    for (let k = m + 1; k < samples.length - 1; k++) {
      const [z, w, v] = samples[k],
        S = h * w - g * z;
      for (let A = k + 1; A < samples.length; A++) {
        const [M, V, P] = samples[A],
          _ = z * V - w * M,
          T = M * g - V * h;
        if (min(_, T, S) < -1e-9 && max(_, T, S) > 1e-9) continue;
        const R = _ + T + S;
        if (abs(R) < 1e-9) continue;
        const C = (_ * y + T * v + S * P) / R;
        if (C < planeHeight - 1e-7) continue;
        const E = ((v - y) * (V - g) - (P - y) * (w - g)) / R,
          N = ((P - y) * (z - h) - (v - y) * (M - h)) / R;
        if (C <= planeHeight + 1e-7 && E * E + N * N >= slopeX * slopeX + slopeZ * slopeZ) continue;
        let O = true;
        for (const [X, L, H] of samples)
          if (H - E * X - N * L > C + 1e-7) {
            O = false;
            break;
          }
        if (O) {
          slopeX = E;
          slopeZ = N;
          planeHeight = C;
        }
      }
    }
  }
  const slopeScale = max(1, hypot(slopeX, slopeZ) / 1.14);
  slopeX /= slopeScale;
  slopeZ /= slopeScale;
  for (const [m, h, g] of samples) planeHeight = max(planeHeight, g - slopeX * m - slopeZ * h);
  planeHeight -= sink;
  const surfaceNormal = vec3Normalize([
      -slopeX * cosYaw - slopeZ * sinYaw,
      1,
      slopeX * sinYaw - slopeZ * cosYaw,
    ]),
    toWorld = (m, h, g) => [
      originX + m * cosYaw + g * sinYaw + surfaceNormal[0] * h,
      planeHeight + m * slopeX + g * slopeZ + surfaceNormal[1] * h,
      originZ - m * sinYaw + g * cosYaw + surfaceNormal[2] * h,
    ];
  toWorld.normal = surfaceNormal;
  toWorld.grade = hypot(slopeX, slopeZ);
  toWorld.center = planeHeight;
  return toWorld;
}
function chippedRectOutline(rng, width, depth, chip = 0.18) {
  const corners = rectCorners(width, depth),
    outline = [];
  for (let cornerIndex = 0; cornerIndex < 4; cornerIndex++) {
    const [cornerX, cornerZ] = corners[cornerIndex],
      shrinkA = 1 - rng.range(0.095, 1) * chip,
      shrinkB = 1 - rng.range(0.15, 1) * chip;
    if (cornerIndex % 2) outline.push([cornerX, cornerZ * shrinkA], [cornerX * shrinkB, cornerZ]);
    else outline.push([cornerX * shrinkA, cornerZ], [cornerX, cornerZ * shrinkB]);
  }
  return outline;
}
function randomPolygonOutline(rng, width, depth, vertexCount) {
  const points = [],
    startAngle = rng.range(0, COLLAPSE_TAU);
  for (let vertexIndex = 0; vertexIndex < vertexCount; vertexIndex++) {
    const angle = startAngle + (COLLAPSE_TAU * (vertexIndex + rng.range(-0.144, 0.144))) / vertexCount,
      radiusFactor = rng.range(0.661, 1) * 0.5;
    points.push([width * radiusFactor * cos(angle), -depth * radiusFactor * sin(angle)]);
  }
  return points;
}
function addTopFace(kit, batch, polygon, shade = 1, register = true) {
  batch.face(polygon, shade);
  if (register)
    for (let vertexIndex = 2; vertexIndex < polygon.length; vertexIndex++)
      kit.register(polygon[0], polygon[vertexIndex - 1], polygon[vertexIndex]);
}
function addRingWalls(batch, ringA, ringB, shade = 1) {
  for (let edgeIndex = 0; edgeIndex < ringA.length; edgeIndex++) {
    const nextIndex = (edgeIndex + 1) % ringA.length;
    batch.face([ringA[edgeIndex], ringA[nextIndex], ringB[nextIndex], ringB[edgeIndex]], shade);
  }
}
function extrudeOutline(
  kit,
  frame,
  outline,
  height,
  sideMaterial,
  sideColor,
  topMaterial,
  topColor,
  baked = true,
  registerTop = true,
) {
  const bottomRing = [],
    topRing = [];
  for (const [outlineX, outlineZ] of outline) {
    bottomRing.push([...frame(outlineX, 0, outlineZ), 0.61]);
    topRing.push(frame(outlineX, height, outlineZ));
  }
  const sideBatch = kit.use(sideMaterial, sideColor, baked);
  addRingWalls(sideBatch, bottomRing, topRing);
  if (baked) sideBatch.face(bottomRing.slice().reverse(), 0.58);
  addTopFace(kit, kit.use(topMaterial, topColor, baked), topRing, 1, registerTop);
}
const RUBBLE_PLASTER_COLORS = [15327144, 16777215, 11323838, 9677463, 14605256, 11256759, 11115653, 13287851],
  RUBBLE_CONCRETE_COLORS = [14010551, 14998986, 10325629, 13022887, 12038041, 12101267],
  RUBBLE_SUBSTRATE_COLORS = [10191474, 13548443, 13284759, 9597535, 12101256],
  RUBBLE_TILE_COLORS = [14999497, 13226697, 14932932, 11182476, 12895661, 4816511, 4425870],
  RUBBLE_BRICK_COLORS = [9622247, 10602427, 7837853, 9685706, 7704712, 12045509],
  PLANK_COLORS = [9725254, 12683346, 14003322, 10056792, 11499850, 11900530];
function addCollapseRubbleChunk(kit, rng, frame, outline, thickness, kind, size) {
  const isTile = kind === "tile",
    isBrick = kind === "brick",
    isConcrete = kind === "concrete",
    hasMidRing = !isTile && size > 0.166,
    hasBottomFace = size > 0.118,
    isBaked = size > 0.186,
    bottomRing = [],
    midRing = [],
    topRing = [],
    jitterScale = isTile ? 0.027 : isBrick ? 0.075 : 0.194,
    shrinkScale = isTile ? 0.009 : isBrick ? 0.022 : 0.046,
    skewBias = rng.range(-0.31, 0.31) * jitterScale;
  for (const [M, V] of outline) {
    const heightJitter = thickness * (1 + rng.range(-jitterScale, jitterScale)),
      radialJitter = 1 + rng.range(-shrinkScale, shrinkScale);
    bottomRing.push([...frame(M * radialJitter, 0, V * radialJitter), rng.range(0.33, 0.69)]);
    if (hasMidRing)
      midRing.push([...frame(M, heightJitter * rng.range(0.56, 0.84), V), rng.range(0.7, 1.05)]);
    const taper = hasMidRing ? rng.range(0.722, 0.972) : 1;
    topRing.push([...frame(M * taper, heightJitter, V * (taper + skewBias)), rng.range(0.83, 1.07)]);
  }
  let topMaterial, topColor, sideMaterial, sideColor;
  if (isBrick) {
    topMaterial = sideMaterial = "kilnClay";
    sideColor = topColor = rng.pick(RUBBLE_BRICK_COLORS);
    const M = rng.rand();
    if (M < 0.211) {
      topMaterial = "screed";
      topColor = 16116684;
    } else {
      if (M < 0.294) {
        topMaterial = "plaster";
        topColor = 13153431;
      } else {
        if (M < 0.372) {
          sideMaterial = "screed";
          sideColor = 15722964;
        }
      }
    }
  } else {
    if (isTile) {
      topMaterial = rng.rand() < 0.536 ? "ivory" : "lagoon";
      topColor = rng.pick(RUBBLE_TILE_COLORS);
      sideMaterial = "concrete";
      sideColor = rng.pick(RUBBLE_SUBSTRATE_COLORS);
    } else {
      topMaterial = isConcrete ? "concrete" : "plaster";
      topColor = rng.pick(isConcrete ? RUBBLE_CONCRETE_COLORS : RUBBLE_PLASTER_COLORS);
      sideMaterial = rng.rand() < 0.5 ? "screed" : "concrete";
      sideColor = rng.pick(RUBBLE_CONCRETE_COLORS);
    }
  }
  const sideBatch = kit.use(sideMaterial, sideColor, isBaked);
  addRingWalls(sideBatch, bottomRing, hasMidRing ? midRing : topRing);
  if (hasMidRing) addRingWalls(sideBatch, midRing, topRing, 1.09);
  if (hasBottomFace) sideBatch.face(bottomRing.slice().reverse(), 0.53);
  const uOffset = rng.rand(),
    vOffset = rng.rand();
  for (const M of topRing) {
    M[4] = M[0] + uOffset;
    M[5] = M[2] + vOffset;
  }
  addTopFace(kit, kit.use(topMaterial, topColor, isBaked), topRing, 1, hasBottomFace);
  kit.count(kind);
}
const RUBBLE_CLUSTERS = [
  [-10.721, -1.899, 1.173, 2.218, 0.085, 679, 0.42, 0.12, 1.26],
  [-10.227, -1.461, 1.146, 0.773, 0.741, 233, 0.31, 0.136, 1.07],
  [-9.16, -2.984, 1.927, 0.752, 0.394, 251, 0.294, 0.13, 1.01],
  [-11.074, -0.07, 0.684, 1.397, 0.127, 169, 0.39, 0.116, 1.187],
  [-11.118, -4.255, 0.675, 1.424, -0.168, 143, 0.16, 0.297, 0.96],
  [-10.494, -5.985, 1.863, 0.799, 0.664, 281, 0.187, 0.126, 1.08],
  [-8.246, -4.21, 0.802, 0.531, 0.491, 69, 0.136, 0.261, 0.865],
  [-11.04, -7.664, 0.562, 0.927, 0.037, 71, 0.079, 0.364, 1.04],
  [-11.13, -11.927, 0.55, 0.849, 0.29, 91, 0.02, 0.47, 0.964],
  [-8.911, -12.226, 1.241, 0.417, 0.031, 75, 0.08, 0.641, 0.914],
  [-4.298, -12.213, 1.164, 0.432, 0.152, 64, 0.04, 0.464, 0.987],
  [-2.006, -11.831, 0.841, 1.319, 0.442, 194, 0.04, 0.46, 1.124],
  [-1.997, -6.431, 1.047, 0.648, -0.58, 158, 0.118, 0.461, 0.976],
  [-1.783, -3.608, 0.46, 1.386, 0.053, 95, 0.05, 0.569, 0.896],
  [-1.967, 1.271, 0.751, 2.237, -0.161, 241, 0.153, 0.332, 1.069],
  [-2.201, 3.407, 0.881, 0.71, 0.571, 137, 0.089, 0.415, 0.941],
  [-1.918, 6.562, 0.422, 1.101, 0.079, 104, 0.062, 0.293, 0.85],
  [-1.919, 9.731, 0.437, 0.759, 0.459, 83, 0.045, 0.505, 0.917],
  [-2.568, 11.878, 1.151, 0.734, 0.268, 209, 0.133, 0.436, 1.173],
  [-10.418, 11.65, 1.17, 0.933, -0.404, 238, 0.107, 0.296, 1.173],
  [-10.927, 9.645, 0.78, 0.821, -0.381, 97, 0.092, 0.402, 0.868],
  [-10.766, 6.632, 0.841, 0.789, -0.441, 103, 0.143, 0.363, 0.96],
  [-11.017, 3.299, 0.621, 1.13, 0.202, 151, 0.21, 0.288, 1.021],
  [-9.654, 2.347, 0.942, 0.748, 0.736, 74, 0.122, 0.272, 0.987],
  [-8.364, 0.44, 0.74, 0.812, -0.224, 93, 0.267, 0.324, 0.907],
  [-7.876, 5.836, 0.76, 0.514, 0.347, 46, 0.073, 0.279, 0.843],
  [-4.629, 0.854, 0.545, 1.023, 0.727, 64, 0.018, 0.121, 0.791],
  [-4.506, -3.747, 0.69, 0.748, 0.071, 68, 0.027, 0.194, 0.757],
  [-4.076, 9.496, 0.793, 0.589, -0.358, 77, 0.128, 0.44, 0.815],
  [-8.581, 9.726, 0.756, 0.66, -0.48, 87, 0.045, 0.573, 0.836],
];
function isFloorSpotFree(posX, posZ, margin) {
  if (
    abs(posX + 6.5) + margin > 4.992 ||
    abs(posZ) + margin > 12.492 ||
    (posZ + margin > 10.067 && abs(posX + 6.5) < 2.713 + margin) ||
    abs(posX + 6.5) < 0.54 + margin ||
    (abs(posX + 3.35) < 0.425 + margin && posZ < 10.08) ||
    (posZ > 2.12 && posZ < 8.93 && abs(posX + 3.35 + 0.5 * (posZ - 2.3)) < 0.555 + margin) ||
    (posZ < -6.5 && posX > -9.49 && posX < -2.91 && posZ > -11.613)
  )
    return false;
  for (const [obstacleX, obstacleZ, halfWidth, halfDepth] of [
    [-9, -1.05, 0.369, 0.392],
    [-9.28, 4.51, 0.599, 0.57],
    [-2.881, 6.506, 0.327, 0.258],
    [-2.86, -1.31, 0.432, 0.894],
    [-5.88, 4.81, 0.393, 0.355],
    [-10.695, 8.429, 0.46, 0.206],
    [-11.5, 5.35, 0.377, 0.392],
    [-11.5, -9.34, 0.384, 0.399],
    [-1.5, 8.44, 0.376, 0.39],
    [-1.5, -8.74, 0.363, 0.357],
  ])
    if (abs(posX - obstacleX) < halfWidth + margin && abs(posZ - obstacleZ) < halfDepth + margin)
      return false;
  return true;
}
function scatterCollapseRubbleChunks(kit) {
  const chunks = [];
  for (let t = 0; t < RUBBLE_CLUSTERS.length; t++) {
    const e = createRng(kit.kit, 13309 + t * 71),
      [s, a, l, x, r, i, u, b, heightScale] = RUBBLE_CLUSTERS[t],
      cosRot = cos(r),
      sinRot = sin(r),
      hotspots = Array.from(
        {
          length: 7,
        },
        () => [e.bell() * 1.82, e.bell() * 1.82],
      );
    for (let chunkIndex = 0; chunkIndex < i; chunkIndex++) {
      const kindRoll = e.rand(),
        chunkKind =
          kindRoll < u ? "brick" : kindRoll < u + b ? "tile" : e.rand() < 0.464 ? "concrete" : "plaster",
        sizeRoll = e.rand(),
        sizeClass = sizeRoll < 0.115 ? 2 : sizeRoll < 0.48 ? 1 : 0,
        chunkLength =
          chunkKind === "tile"
            ? e.range(0.049, 0.139)
            : chunkKind === "brick"
              ? e.range(0.064, 0.269)
              : heightScale *
                (sizeClass === 2
                  ? e.range(0.166, 0.351)
                  : sizeClass
                    ? e.range(0.098, 0.173)
                    : e.range(0.051, 0.099)),
        chunkWidth = chunkLength * e.range(0.44, 0.94),
        chunkHeight =
          chunkKind === "tile"
            ? e.range(0.009, 0.02)
            : chunkKind === "brick"
              ? min(0.075, chunkLength * 0.442)
              : chunkLength * (chunkKind === "plaster" ? e.range(0.111, 0.232) : e.range(0.274, 0.551));
      let worldX,
        worldZ,
        placed = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        const [spotU, spotV] = e.rand() < 0.646 ? [e.bell() * 1.827, e.bell() * 1.92] : e.pick(hotspots),
          localX = (spotU + 0.347 * e.bell()) * l,
          localZ = (spotV + 0.46 * e.bell()) * x;
        worldX = s + cosRot * localX + sinRot * localZ;
        worldZ = a - sinRot * localX + cosRot * localZ;
        if (!!isFloorSpotFree(worldX, worldZ, chunkLength * 0.721)) {
          placed = true;
          break;
        }
      }
      if (!placed) continue;
      const angle = e.rand() > 0.24 ? e.range(0, COLLAPSE_TAU) : r + e.range(-0.416, 0.516);
      chunks.push({
        x: worldX,
        z: worldZ,
        length: chunkLength,
        width: chunkWidth,
        h: chunkHeight,
        ang: angle,
        kind: chunkKind,
        r: e,
      });
    }
  }
  chunks.sort((t, e) => e.length - t.length);
  for (const { x: t, z: e, length: s, width: a, h: l, ang: x, kind: r, r: i } of chunks) {
    if (kit.top(t, e) > kit.earth(t, e) + 0.062 + 0.774 * l) continue;
    let u;
    if (r === "brick" && s > 0.171) u = chippedRectOutline(i, s, min(a, 0.119), i.range(0.093, 0.474));
    else {
      if (r === "tile" && i.rand() < 0.422) u = rectCorners(min(0.098, s), min(0.097, a));
      else u = randomPolygonOutline(i, s, a, i.pick([3, 4, 4, 5, 5, 6]));
    }
    const b = createPlacementFrame(kit, t, e, x, u, min(0.009, l * 0.157));
    if (!((b.grade > 1.085 && s > 0.113) || b.center > kit.earth(t, e) + 0.146))
      addCollapseRubbleChunk(kit, i, b, u, l, r, s);
  }
}
function addBeamBetween(batch, start, end, upHint, width, height, uvOffset = 0.17) {
  const direction = vec3Sub(end, start),
    beamLength = hypot(...direction),
    sideAxis = vec3Normalize(vec3Cross(direction, upHint)),
    upAxis = vec3Normalize(vec3Cross(sideAxis, direction)),
    makeRing = (f, p) =>
      rectCorners(width, height).map(([m, cornerV]) => [
        ...vec3AddScaled(vec3AddScaled(f, sideAxis, m), upAxis, cornerV),
        cornerV < 0 ? 0.65 : 1,
        uvOffset + p,
        0.579 + cornerV + m,
      ]),
    startRing = makeRing(start, 0),
    endRing = makeRing(end, beamLength);
  for (let f = 0; f < 4; f++) {
    const p = (f + 1) % 4,
      m = vec3Sub(vec3AddScaled(startRing[f], startRing[p]), vec3AddScaled(start, start));
    batch.face([startRing[f], startRing[p], endRing[p], endRing[f]], 1, m);
  }
  batch.face(
    startRing.map((f) => f.slice(0, 4)),
    0.84,
    vec3Sub(start, end),
  );
  batch.face(
    endRing.map((f) => f.slice(0, 4)),
    0.86,
    direction,
  );
}
function addTubeAlongPath(batch, path, radius, sides, capped = true) {
  let upVector, prevRing;
  for (let pointIndex = 0; pointIndex < path.length; pointIndex++) {
    const tangent = vec3Normalize(
        vec3Sub(path[min(pointIndex + 1, path.length - 1)], path[max(0, pointIndex - 1)]),
      ),
      sideVector = vec3Normalize(
        vec3Cross(tangent, upVector ?? (abs(tangent[1]) < 0.9 ? UP_VEC3 : [1, 0, 0])),
      );
    upVector = vec3Cross(sideVector, tangent);
    const ringRadius = Array.isArray(radius) ? radius[pointIndex] : radius,
      ring = [];
    for (let sideIndex = 0; sideIndex < sides; sideIndex++) {
      const angle = (sideIndex * COLLAPSE_TAU) / sides;
      ring.push(
        vec3AddScaled(
          vec3AddScaled(path[pointIndex], upVector, ringRadius * cos(angle)),
          sideVector,
          ringRadius * sin(angle),
        ),
      );
    }
    if (pointIndex === 0 && capped) batch.face(ring.slice().reverse(), 0.76);
    if (pointIndex) addRingWalls(batch, prevRing, ring);
    prevRing = ring;
  }
  if (capped) batch.face(prevRing);
}
const addCylinderBetween = (batch, start, end, radius, sides = 7) =>
  addTubeAlongPath(batch, [start, end], radius, sides);
function addCurvedTube(batch, controlPoints, radius, samples, sides = 6) {
  const curve = new CatmullRomCurve3(controlPoints.map((l) => new Vector3(...l)));
  addTubeAlongPath(
    batch,
    curve.getPoints(samples).map((l) => l.toArray()),
    radius,
    sides,
  );
}
function addWindowSash(kit) {
  const rng = createRng(kit.kit, 92733),
    ironColor = 10130041,
    darkIronColor = 5132870,
    rustColor = 11898989,
    sashWidth = 1.704,
    sashHeight = 1.403,
    gridPoints = [];
  for (let c = 0; c < 4; c++)
    for (let f = 0; f < 4; f++) {
      const p = max(0, (f - 1.6) * (1.57 - c)),
        m = 0.071 * sin(f * 1.058) * sin(c * 1.134);
      gridPoints.push([
        sashWidth * (f / 3 - 0.5) - 0.034 * p,
        sashHeight * (c / 3 - 0.5) + 0.058 * p + 0.013 * sin(5 * f + 0.79 * c),
        m + 0.084 * p + 0.017 * cos(f * 3.77 + c * 1.76),
      ]);
    }
  const samplePoints = gridPoints.slice();
  for (let c = 0; c < 16; c++)
    for (const f of [1, 4]) {
      if (!(c + f > 15 || (f === 1 && c % 4 === 3)))
        samplePoints.push(gridPoints[c].map((p, m) => (p + gridPoints[c + f][m]) * 0.5));
    }
  const frame = createPlacementFrame(kit, -10.502, -1.709, -1.419, samplePoints, 0.015),
    surfacePoints = gridPoints.map(([c, f, p]) => vec3AddScaled(frame(c, 0.023, f), UP_VEC3, p)),
    pointAt = (c, f, p = 0) => {
      const m = clampValue(floor(c), 0, 2),
        h = clampValue(floor(f), 0, 2),
        g = m + 4 * h,
        y = vec3AddScaled(surfacePoints[g], vec3Sub(surfacePoints[g + 1], surfacePoints[g]), c - m),
        k = vec3AddScaled(surfacePoints[g + 4], vec3Sub(surfacePoints[g + 5], surfacePoints[g + 4]), c - m);
      return vec3AddScaled(vec3AddScaled(y, vec3Sub(k, y), f - h), frame.normal, p);
    };
  function addBar(c, f, p, m) {
    const g = (c === p ? c === 0 || c === 3 : f === 0 || f === 3) ? 0.048 : 0.032,
      y = pointAt(c, f),
      k = pointAt(p, m),
      z = c === p && c === 2 && f === 0,
      w = vec3AddScaled(vec3AddScaled(y, vec3Sub(k, y), 0.68), frame.normal, z ? 0.165 : 0),
      v = z ? [y, w, k] : [y, k];
    for (let S = 1; S < v.length; S++) {
      const A = v[S - 1],
        M = v[S],
        P = rng.rand() < 0.34 ? kit.use("rust", rustColor) : kit.use("iron", ironColor);
      addBeamBetween(P, A, M, frame.normal, g, 0.045);
      const _ = vec3AddScaled(A, frame.normal, 0.026),
        T = vec3AddScaled(M, frame.normal, 0.026);
      addBeamBetween(kit.use("iron", darkIronColor, false), _, T, frame.normal, g + 0.013, 0.009);
      const R = vec3Normalize(vec3Cross(vec3Sub(M, A), frame.normal));
      addBeamBetween(
        kit.use("rust", 13415050, false),
        vec3AddScaled(_, R, g * 0.47),
        vec3AddScaled(T, R, g * 0.47),
        frame.normal,
        0.007,
        0.014,
      );
    }
  }
  for (let c = 0; c < 4; c++)
    for (let f = 0; f < 4; f++) {
      if (f < 3) addBar(f, c, f + 1, c);
      if (c < 3 && !(f === 1 && c === 2)) addBar(f, c, f, c + 1);
      if (f === 0 || f === 3 || c === 0 || c === 3)
        addCylinderBetween(
          kit.use("rust", 12757905, false),
          pointAt(f, c, 0.022),
          pointAt(f, c, 0.041),
          0.011,
        );
    }
  addBeamBetween(
    kit.use("iron", darkIronColor),
    pointAt(1, 2),
    pointAt(0.875, 2.528, 0.093),
    frame.normal,
    0.029,
    0.045,
  );
  addBeamBetween(
    kit.use("rust", 12231039),
    pointAt(1, 3),
    pointAt(1.116, 2.806, 0.144),
    frame.normal,
    0.027,
    0.039,
  );
  for (const c of [0.328, 2.49]) {
    addCylinderBetween(
      kit.use("rust", 12492150, false),
      pointAt(-0.054, c),
      pointAt(-0.054, c + 0.295),
      0.019,
      9,
    );
    for (const f of [0, 0.163])
      addBeamBetween(
        kit.use("iron", 9797998, false),
        pointAt(-0.051, c + f + 0.065),
        pointAt(0.119, c + f + 0.065),
        frame.normal,
        0.055,
        0.014,
      );
  }
  for (let c = 0; c < 3; c++)
    for (let f = 0; f < 3; f++) {
      const p = kit.use("pane", 10199954, false),
        m = rng.pick([1, 1, 2, 2, 3, 4]);
      for (let h = 0; h < m; h++) {
        const g = (h + f + c) % 4,
          y = g % 2,
          k = g > 1,
          z = f + Number(k);
        if (y && ((z === 1 && c === 2) || (z === 2 && c === 0))) continue;
        const w = rng.range(0.174, 0.665),
          v = rng.range(0.108, 0.898 - w),
          S = rng.range(0.14, 0.46),
          A = (_, T) => {
            const R = k ? 1 - T : T,
              C = f + (y ? R : _),
              E = c + (y ? _ : R);
            return [...pointAt(C, E, 0.009), 1, C / 3, E / 3];
          },
          M = [
            [0, 0.025],
            [0.18, 0.218],
            [0.32, 0.093],
            [0.473, 1],
            [0.66, 0.47],
            [0.827, 0.62],
            [1, 0.024],
          ];
        let prevTop, P;
        for (const [_, T] of M) {
          const R = v + _ * w,
            C = min(0.85 * min(R, 1 - R), 0.012 + T * S * rng.range(0.68, 1.14)),
            E = A(R, 0.003),
            topPoint = A(R, C);
          if (!prevTop) {
            prevTop = topPoint;
            P = E;
            continue;
          }
          p.face([P, E, topPoint, prevTop], 1, frame.normal);
          const glossStart = vec3AddScaled(prevTop, frame.normal, -0.0031),
            glossEnd = vec3AddScaled(topPoint, frame.normal, -0.0031);
          kit
            .use("gloss", 8821134, false)
            .face([prevTop.slice(0, 3), topPoint.slice(0, 3), glossEnd, glossStart], 1, vec3Sub(topPoint, E));
          prevTop = topPoint;
          P = E;
        }
        kit.count("glass");
      }
    }
  kit.count("sash");
}
function addFallenLadder(kit) {
  const rng = createRng(kit.kit, 379417),
    railPoints = [];
  for (const s of [-1, 1]) for (let a = 0; a <= 8; a++) railPoints.push([a * 0.29 - 1.16, 0.237 * s]);
  const frame = createPlacementFrame(kit, -8.586, 1.982, 1.047, railPoints, 0.006);
  for (const s of [-1, 1]) {
    const a = s * 0.237,
      l = s === 1 ? 0.753 : 1.16;
    addBeamBetween(
      kit.use("wood", s > 0 ? 12627342 : 14271652),
      frame(-1.16, 0.042, a),
      frame(l, 0.042, a),
      frame.normal,
      0.052,
      0.084,
      rng.rand(),
    );
    addBeamBetween(
      kit.use("iron", 10848615),
      frame(-1.16, 0.042, a),
      frame(-1.063, 0.042, a),
      frame.normal,
      0.063,
      0.096,
    );
    for (const x of [-1.025, -0.327, 0.316]) {
      addBeamBetween(
        kit.use("rust", 12230021, false),
        frame(x, 0.042, a),
        frame(x + 0.023, 0.042, a),
        frame.normal,
        0.062,
        0.093,
      );
      addCylinderBetween(
        kit.use("iron", 12037788, false),
        frame(x + 0.011, 0.081, a),
        frame(x + 0.011, 0.096, a),
        0.008,
      );
    }
    for (let x = 0; x < 6; x++) {
      const r = rng.range(-1.047, 0.461),
        i = rng.range(0.032, 0.198);
      addBeamBetween(
        kit.use("iron", 6526602, false),
        frame(r, 0.084, a),
        frame(r + i, 0.084, a),
        frame.normal,
        0.048,
        0.0011,
      );
    }
    if (s === 1)
      for (let x = 0; x < 13; x++) {
        const r = l + rng.range(0.015, 0.237),
          i = a + rng.range(-0.023, 0.024),
          splinterHeight = rng.range(0.014, 0.073);
        addBeamBetween(
          kit.use("wood", rng.pick(PLANK_COLORS), false),
          frame(l - 0.013, splinterHeight, i),
          frame(r, splinterHeight + rng.range(-0.023, 0.034), i + rng.range(-0.012, 0.011)),
          frame.normal,
          0.011,
          0.014,
          rng.rand(),
        );
      }
  }
  for (let s = 0; s < 7; s++) {
    const a = (s - 3) * 0.338;
    if (s !== 3) {
      const l = s === 6 ? 0.038 : 0.24;
      addCylinderBetween(kit.use("wood", 11769462), frame(a, 0.045, -0.242), frame(a, 0.045, l), 0.027, 10);
      if (s !== 6) {
        addCylinderBetween(
          kit.use("iron", 5668211, false),
          frame(a, 0.045, 0.086),
          frame(a, 0.045, 0.184),
          0.0278,
          10,
        );
        addCylinderBetween(
          kit.use("wood", 7493954, false),
          frame(a, 0.045, 0.205),
          frame(a, 0.045, 0.222),
          0.029,
          9,
        );
      }
    }
    for (const l of [-1, 1]) {
      if (!(s === 6 && l === 1)) {
        addCylinderBetween(
          kit.use(s === 3 ? "matte" : "wood", s === 3 ? 2696737 : 5981746, false),
          frame(a, 0.045, 0.254 * l),
          frame(a, 0.045, 0.267 * l),
          0.024,
          9,
        );
        if (s !== 3)
          addCylinderBetween(
            kit.use("rust", 13410941, false),
            frame(a, 0.045, 0.262 * l),
            frame(a, 0.045, 0.272 * l),
            0.007,
            6,
          );
      }
    }
  }
  kit.count("ladder");
}
function clipPolygonToConvex(subject, clip) {
  for (let edgeIndex = 0; edgeIndex < clip.length && subject.length; edgeIndex++) {
    const [edgeX0, edgeZ0] = clip[edgeIndex],
      [edgeX1, edgeZ1] = clip[(edgeIndex + 1) % clip.length],
      sideOf = (b) => (b[0] - edgeX0) * (edgeZ1 - edgeZ0) - (b[1] - edgeZ0) * (edgeX1 - edgeX0),
      result = [];
    let prevPoint = subject.at(-1),
      prevSide = sideOf(prevPoint);
    for (const b of subject) {
      const curSide = sideOf(b);
      if (prevSide >= 0 != curSide >= 0) {
        const crossT = prevSide / (prevSide - curSide);
        if (crossT > 1e-5 && crossT < 0.99999)
          result.push([lerpValue(prevPoint[0], b[0], crossT), lerpValue(prevPoint[1], b[1], crossT)]);
      }
      if (curSide >= 0) result.push(b);
      prevPoint = b;
      prevSide = curSide;
    }
    subject = result;
  }
  return subject;
}
function outlineWithMidpoints(outline) {
  const points = [[0, 0]];
  for (let index = 0; index < outline.length; index++) {
    const current = outline[index],
      next = outline[(index + 1) % outline.length];
    points.push(current, [(current[0] + next[0]) * 0.5, (current[1] + next[1]) * 0.5]);
  }
  return points;
}
function addTiledSlab(kit, rng, posX, posZ, yaw, width, depth, thickness, tileSize, variant) {
  const outline = chippedRectOutline(rng, width, depth, 0.893),
    frame = createPlacementFrame(kit, posX, posZ, yaw, outlineWithMidpoints(outline), 0.022, (S, A) =>
      min(kit.earth(S, A) + 0.061, kit.top(S, A)),
    ),
    bottomRing = [],
    midRing = [],
    topRing = [];
  for (const [S, A] of outline) {
    const M = rng.range(0.812, 1.04);
    bottomRing.push([...frame(S * M, 0, A * M), 0.45]);
    midRing.push([...frame(S, thickness * rng.range(0.37, 0.84), A), rng.range(0.75, 0.99)]);
    topRing.push(frame(S, thickness, A));
  }
  const concreteBatch = kit.use("concrete", 12430752);
  concreteBatch.face(bottomRing.slice().reverse(), 0.58);
  addRingWalls(concreteBatch, bottomRing, midRing);
  addRingWalls(kit.use("screed", 15985873), midRing, topRing);
  addTopFace(kit, kit.use("screed", 15261380), topRing, 0.85);
  kit.count("slabs");
  const groutGap = tileSize > 0.075 ? 0.0036 : 0.0026,
    tilesAlong = ceil((width / tileSize) * 0.5),
    tilesAcross = ceil((depth / tileSize) * 0.5),
    tileFlip = rng.pick([1, 1, -1]),
    isLagoon = variant === 1,
    tileInner = tileSize - groutGap,
    tileSquare = rectCorners(tileInner, tileInner),
    baseTileColor = isLagoon ? 10144428 : rng.pick([15524025, 13289399, 16116686]);
  for (let S = -tilesAlong; S < tilesAlong; S++)
    for (let A = -tilesAcross; A < tilesAcross; A++) {
      const M = (S + 0.5) * tileSize,
        V = (A + 0.5) * tileSize,
        P = saturate01(((M * tileFlip) / width + 0.5) * 0.51 + (V * V) / (depth * depth));
      if (rng.rand() < P * P * 0.91 + 0.051) continue;
      let _ = clipPolygonToConvex(
        tileSquare.map(([O, X]) => [O + M, X + V]),
        outline,
      );
      if (
        _.reduce((O, [X, L], vertexIdx) => {
          const [nextX, nextZ] = _[(vertexIdx + 1) % _.length];
          return O + L * nextX - nextZ * X;
        }, 0) < 31e-5
      )
        continue;
      if (rng.rand() < 0.126 && _.length === 4) _.splice(rng.pick([0, 1, 2, 3]), 1);
      const R =
          variant === 2 && A === 0
            ? 2373171
            : rng.rand() < 0.224
              ? rng.pick(RUBBLE_TILE_COLORS)
              : baseTileColor,
        tileMaterial = isLagoon ? "lagoon" : "ivory",
        tileThickness = rng.range(0.008, 0.013);
      extrudeOutline(
        kit,
        (O, X, L) => frame(O, thickness + X - 6e-4, L),
        _,
        tileThickness,
        "concrete",
        12559748,
        tileMaterial,
        R,
        false,
      );
      kit.count("bondedTiles");
    }
  if (variant === 2 && width > 0.8) {
    const S = width * 0.5,
      A = rng.range(0.048, 0.146);
    for (let V = 0; V < 3; V++) {
      const P = depth * (V - 1) * 0.243,
        _ = S + rng.range(0.302, 0.498),
        rebarPoints = [
          [S - 0.209, thickness * 0.54, P],
          [S - 0.036, thickness * 0.57, P],
          [S + 0.091, thickness * 0.59 + A, P + 0.014],
          [S + 0.218, thickness * 0.47 + A, P - 0.017],
          [_, thickness * rng.range(-0.013, 0.771), P + rng.range(-0.07, 0.04)],
        ].map((R) => frame(...R));
      for (const R of rebarPoints) R[1] = max(R[1], kit.earth(R[0], R[2]) - 0.003);
      addCurvedTube(kit.use("rust", 13479312, false), rebarPoints, 0.0087, 12);
      kit.count("rebar");
    }
    const M = thickness * 0.53 + A;
    addCurvedTube(
      kit.use("rust", 10848609, false),
      [
        frame(S + 0.116, M - 0.061, -depth * 0.347),
        frame(S + 0.113, M, -depth * 0.242),
        frame(S + 0.121, M, 0.002),
        frame(S + 0.123, M, 0.244 * depth),
        frame(S + 0.087, M + 0.018, 0.331 * depth),
      ],
      0.0046,
      13,
      5,
    );
  }
}
function scatterTiledSlabs(kit) {
  const rng = createRng(kit.kit, 231196);
  for (const slabSpec of [
    [-9.227, -3.471, 0.221, 0.944, 0.549, 0.11, 0.1, 2],
    [-10.353, -5.671, -0.367, 0.772, 0.406, 0.084, 0.05, 1],
    [-10.97, -7.883, 1.251, 0.764, 0.352, 0.107, 0.05, 1],
    [-2.276, -11.947, 0.348, 0.73, 0.445, 0.111, 0.1, 0],
    [-2.048, -6.625, 1.322, 0.763, 0.303, 0.091, 0.1, 2],
    [-2.115, 1.502, 1.204, 1.144, 0.484, 0.106, 0.1, 2],
    [-2.636, 11.337, 0.389, 0.912, 0.429, 0.106, 0.1, 0],
    [-10.424, 11.76, -0.599, 0.852, 0.427, 0.126, 0.1, 0],
    [-10.772, 6.937, 0.821, 0.408, 0.265, 0.054, 0.05, 1],
    [-3.996, 9.233, 0.398, 0.374, 0.219, 0.026, 0.1, 0],
    [-4.713, 0.827, -0.474, 0.416, 0.239, 0.032, 0.05, 1],
    [-8.483, -4.384, 0.914, 0.321, 0.29, 0.041, 0.05, 0],
  ])
    addTiledSlab(kit, rng, ...slabSpec);
}
function scatterMasonryPatches(kit) {
  const rng = createRng(kit.kit, 7104);
  for (const [posX, posZ, width, rowCount, yaw] of [
    [-10.372, -0.353, 0.963, 4, -0.431],
    [-9.454, -1.876, 0.692, 3, 0.268],
    [-10.794, -3.35, 0.829, 5, 0.407],
    [-9.73, -2.887, 0.617, 3, -0.719],
    [-10.676, -4.697, 0.677, 3, -0.476],
    [-10.741, 1.235, 0.843, 3, 0.812],
    [-9.319, -5.875, 0.662, 2, 0.19],
    [-10.692, 10.874, 0.611, 3, -0.445],
    [-1.944, 3.126, 0.683, 3, 1.217],
  ]) {
    const depth = 0.084 * rowCount,
      outline = chippedRectOutline(rng, width, depth, 0.812),
      frame = createPlacementFrame(kit, posX, posZ, yaw, outlineWithMidpoints(outline), 0.014, (c, f) =>
        min(kit.top(c, f), kit.earth(c, f) + 0.073),
      );
    extrudeOutline(kit, frame, outline, 0.074, "concrete", 13415831, "screed", 15722964);
    kit.count("masonry");
    for (let c = 0; c < rowCount; c++) {
      const f = -depth * 0.5 + (c + 0.5) * 0.084;
      for (let p = -(c % 2); p < ceil(width / 0.255); p++) {
        const brickX = (p + 0.5 + (c % 2) * 0.5) * 0.255 - width * 0.5,
          brickOutline = chippedRectOutline(rng, 0.244, 0.074, 0.333).map(([w, v]) => [w + brickX, v + f]),
          clippedBrick = clipPolygonToConvex(brickOutline, outline);
        if (clippedBrick.length < 3 || rng.rand() < 0.075) continue;
        const centroidX = clippedBrick.reduce((w, v) => w + v[0], 0) / clippedBrick.length,
          centroidZ = clippedBrick.reduce((w, v) => w + v[1], 0) / clippedBrick.length,
          centeredOutline = clippedBrick.map(([w, v]) => [w - centroidX, v - centroidZ]);
        addCollapseRubbleChunk(
          kit,
          rng,
          (w, v, localZ) => frame(w + centroidX, v + 0.052, localZ + centroidZ),
          centeredOutline,
          rng.range(0.038, 0.054),
          "brick",
          0.248,
        );
      }
    }
    const firstX = outline[0][0],
      edgeZ = outline[1][1],
      rubbleClip = clipPolygonToConvex(
        [
          [firstX, -0.25 * depth],
          [firstX, edgeZ],
          [-0.27 * width, 0.5 * depth],
          [-0.116 * width, 0.32 * depth],
          [-0.054 * width, -0.19 * depth],
          [-0.181 * width, -0.369 * depth],
          [-0.358 * width, -0.282 * depth],
        ],
        outline,
      );
    if (rubbleClip.length > 2)
      extrudeOutline(
        kit,
        (c, f, p) => frame(c, f + 0.076, p),
        rubbleClip,
        0.041,
        "screed",
        12037783,
        "plaster",
        rng.pick(RUBBLE_PLASTER_COLORS),
      );
  }
}
function scatterSplinteredBoards(kit) {
  const rng = createRng(kit.kit, 574661);
  for (const [posX, posZ, boardLength, width, yaw] of [
    [-9.398, -0.169, 1.228, 0.122, -0.354],
    [-10.04, -0.534, 0.878, 0.064, 0.466],
    [-8.927, -2.267, 1.243, 0.085, 0.273],
    [-8.507, -2.944, 1.675, 0.124, 0.597],
    [-9.256, -2.694, 0.708, 0.053, 0.346],
    [-10.814, -4.169, 1.685, 0.101, 0.973],
    [-10.844, -4.467, 0.797, 0.067, 1.334],
    [-8.313, -4.416, 1.414, 0.056, 0.06],
    [-10.468, -8.325, 1.44, 0.165, 0.249],
    [-10.437, -8.527, 1.111, 0.079, -0.111],
    [-7.88, -11.934, 1.192, 0.076, 0.226],
    [-2.268, -4.727, 1.674, 0.097, -0.994],
    [-2.658, 1.549, 1.647, 0.122, -1.37],
    [-2.403, 1.756, 1.093, 0.165, -0.951],
    [-2.145, 7.496, 1.081, 0.087, 0.693],
    [-10.731, 3.579, 1.467, 0.071, -1.172],
    [-10.257, 12.073, 1.603, 0.147, 0.088],
    [-10.234, 11.842, 0.899, 0.089, 0.129],
    [-2.526, 11.871, 1.381, 0.102, -0.49],
    [-4.711, -3.343, 1.296, 0.051, 1.214],
    [-4.855, 1.134, 1.121, 0.067, 0.281],
    [-8.389, 9.472, 1.371, 0.077, 0.142],
  ]) {
    const startX = -boardLength / 2,
      breakX = boardLength / 2 - rng.range(0.09, 0.168),
      thickness = rng.range(0.022, 0.048),
      boardColor = rng.pick(PLANK_COLORS),
      minHeightAt = (m, h) => (h < -6.31 ? POOL_WATER_SURFACE_Y - thickness * 0.684 : -4),
      outline = outlineWithMidpoints(rectCorners(boardLength, width)),
      frame = createPlacementFrame(kit, posX, posZ, yaw, outline, 0.004, (m, h) =>
        max(minHeightAt(m, h), kit.top(m, h)),
      );
    addBeamBetween(
      kit.use("wood", boardColor),
      frame(startX, thickness * 0.5, 0),
      frame(breakX, thickness * 0.5, 0),
      frame.normal,
      width,
      thickness,
      rng.rand(),
    );
    const corners = [
      frame(startX, thickness, -width / 2),
      frame(startX, thickness, width / 2),
      frame(breakX, thickness, width / 2),
      frame(breakX, thickness, -width / 2),
    ];
    kit.register(corners[0], corners[1], corners[2]);
    kit.register(corners[0], corners[2], corners[3]);
    const splinterCount = ceil(width / 0.015);
    for (let m = 0; m < splinterCount; m++) {
      const h = width * ((m + 0.5) / splinterCount - 0.5),
        g = rng.range(0.028, boardLength / 2 - breakX + 0.039),
        y = rng.range(-0.018, 0.021),
        k = kit.use("wood", rng.pick(PLANK_COLORS), false),
        splinterStart = frame(breakX - 0.008, thickness * 0.5, h),
        splinterEnd = frame(breakX + g, thickness * 0.5 + y, h + rng.range(-0.008, 0.009));
      addBeamBetween(
        k,
        splinterStart,
        splinterEnd,
        frame.normal,
        (width / splinterCount) * 0.946,
        thickness * rng.range(0.334, 0.896),
        rng.rand(),
      );
    }
    if (rng.rand() < 0.677) {
      const m = rng.range(0.044, 0.094),
        h = kit.use("rust", 15254950, false);
      for (const g of [-1, 1]) {
        const y = width * 0.277 * g,
          k = frame(startX + m, thickness, y);
        addCylinderBetween(
          h,
          frame(startX + m, thickness * 0.66, y),
          frame(startX + m, thickness + 0.004, y),
          0.0056,
          6,
        );
        if (g === -1 && rng.rand() < 0.318)
          addCurvedTube(
            h,
            [k, frame(startX + m, thickness + 0.025, y), frame(startX + m - 0.025, thickness + 0.038, y)],
            0.0024,
            4,
            5,
          );
      }
    }
    kit.count("boards");
  }
}
function addRadiator(kit) {
  const rng = createRng(kit.kit, 78815),
    frame = createPlacementFrame(
      kit,
      -10.076,
      -7.32,
      0.284,
      outlineWithMidpoints(rectCorners(0.986, 0.55)),
      0.011,
    ),
    ironColor = 11971470,
    rustColor = 12492153;
  for (const r of [-1, 1]) {
    const i = 0.245 * r;
    addCylinderBetween(
      kit.use("rust", rustColor),
      frame(-0.536, 0.074, i),
      frame(0.536, 0.074, i),
      0.044,
      11,
    );
    for (const u of [-1, 1]) {
      const b = u * 0.517;
      addCylinderBetween(
        kit.use("iron", ironColor),
        frame(b, 0.074, i),
        frame(b * 1.065, 0.074, i),
        0.061,
        11,
      );
      addCylinderBetween(
        kit.use("rust", rustColor, false),
        frame(b * 1.06, 0.074, i),
        frame(b * 1.116, 0.074, i),
        0.032,
        6,
      );
    }
  }
  for (let r = 0; r < 13; r++) {
    const i = (r - 6) * 0.079,
      u = r === 1 || r === 5 || r === 6 || r === 11,
      b = u ? "rust" : "iron",
      sectionColor = u ? rustColor : rng.pick([12826782, 12564893, 12627353, 11246717]);
    for (const c of [-1, 1]) {
      const f = c * 0.245;
      addCylinderBetween(
        kit.use(b, sectionColor),
        frame(i - 0.029, 0.074, f),
        frame(i + 0.029, 0.074, f),
        0.068,
        10,
      );
      if (c === 1 && (r === 1 || r === 11)) {
        addBeamBetween(
          kit.use("rust", 13479312),
          frame(i, 0.074, f),
          frame(i, 0.076, 0.368),
          frame.normal,
          0.052,
          0.061,
        );
        addCylinderBetween(
          kit.use("iron", 9469026),
          frame(i, 0.076, 0.361),
          frame(i, 0.076, 0.376),
          0.049,
          7,
        );
      }
    }
    addBeamBetween(
      kit.use("rust", 10586985),
      frame(i, 0.074, -0.228),
      frame(i, 0.074, 0.228),
      frame.normal,
      0.017,
      0.106,
    );
    for (const c of [0.028, 0.128]) {
      const f = [
        frame(i, 0.074, -0.245),
        frame(i, c, -0.211),
        frame(i, c, -0.166),
        frame(i, c, 0.164),
        frame(i, c, 0.211),
        frame(i, 0.074, 0.245),
      ];
      addTubeAlongPath(kit.use(b, sectionColor), f, [0.029, 0.03, 0.024, 0.024, 0.03, 0.029], 8);
    }
    if (r === 6 || r === 8)
      addCylinderBetween(
        kit.use("iron", 10851953, false),
        frame(i - 0.033, 0.102, 0.205),
        frame(i + 0.033, 0.102, 0.205),
        0.019,
      );
  }
  const metalColor = 10190948;
  addCylinderBetween(
    kit.use("rust", 14075044),
    frame(0.561, 0.074, -0.245),
    frame(0.702, 0.074, -0.245),
    0.022,
    9,
  );
  addCylinderBetween(
    kit.use("metal", metalColor),
    frame(0.641, 0.057, -0.245),
    frame(0.641, 0.135, -0.245),
    0.036,
    7,
  );
  addCylinderBetween(
    kit.use("iron", 12035971, false),
    frame(0.641, 0.128, -0.245),
    frame(0.641, 0.183, -0.245),
    0.009,
  );
  const wheelPoints = [];
  for (let r = 0; r <= 19; r++) {
    const i = (COLLAPSE_TAU * r) / 19;
    wheelPoints.push(frame(0.641 + 0.055 * cos(i), 0.177, -0.245 + 0.055 * sin(i)));
  }
  addTubeAlongPath(kit.use("iron", 7948857, false), wheelPoints, 0.008, 6);
  for (const r of [1, 5, 10, 15])
    addCylinderBetween(kit.use("rust", 13018517, false), frame(0.641, 0.177, -0.245), wheelPoints[r], 0.006);
  const pipePath = [
    frame(0.701, 0.074, -0.245),
    frame(0.789, 0.074, -0.239),
    frame(0.811, 0.068, -0.134),
    frame(0.782, 0.043, 0.125),
    frame(0.845, 0.022, 0.184),
    frame(1.217, 0.019, 0.164),
    frame(1.249, 0.019, 0.163),
  ];
  for (const r of pipePath) r[1] = max(r[1], kit.earth(r[0], r[2]) + 0.026);
  addCurvedTube(kit.use("iron", 8811603), pipePath.slice(0, -1), 0.018, 16, 8);
  addCylinderBetween(kit.use("rust", 9339234, false), pipePath.at(-2), pipePath.at(-1), 0.026, 8);
  kit.count("radiator");
}
const RACK_POSE = {
  x: -2.306,
  z: 5.63,
  yaw: -1.711,
};
function addTowelRack(kit) {
  const { x: rackX, z: rackZ, yaw: rackYaw } = RACK_POSE,
    outline = outlineWithMidpoints(rectCorners(0.898, 0.602)),
    frame = createPlacementFrame(kit, rackX, rackZ, rackYaw, outline, 0.006, (d, c) =>
      min(kit.top(d, c), kit.earth(d, c) + 0.043),
    ),
    ironColorB = 12366498,
    ironColorA = 9745053,
    rustColor = 11703927;
  createRng(kit.kit, 40885);
  for (const d of [-1, 1]) {
    for (const c of [0.019, 0.493]) {
      const f = [
        frame(-0.445, c, d * 0.301),
        frame(-0.287, c, d * 0.308),
        frame(0.026, c - (d > 0 && c > 0.1 ? 0.089 : 0), d * 0.321),
        frame(0.273, c - 0.012, d * 0.297),
        frame(0.452, c + 0.008, d * 0.301),
      ];
      if (c > 0.2) addCurvedTube(kit.use("iron", ironColorA), f, 0.0187, 13, 8);
      else addCylinderBetween(kit.use("rust", rustColor), f[0], f[4], 0.018, 8);
    }
    for (const c of [0.019, 0.493]) {
      const f = d * 0.449;
      addCylinderBetween(kit.use("iron", ironColorA), frame(f, c, -0.301), frame(f, c, 0.301), 0.0187, 8);
      const p = vec3Normalize(vec3Sub(frame(0, 0, 0.1), frame(0, 0, 0)));
      addBeamBetween(
        kit.use("rust", rustColor),
        frame(f - 0.043, c, 0.304),
        frame(f + 0.043, c, 0.304),
        p,
        0.041,
        0.018,
      );
    }
    for (const c of [-0.301, 0.301])
      addCylinderBetween(
        kit.use("iron", d === 1 ? ironColorA : ironColorB),
        frame(d * 0.449, 0.016, c),
        frame(d * 0.449, 0.503, c),
        0.018,
        8,
      );
    addCurvedTube(
      kit.use("iron", ironColorB),
      [
        frame(d * 0.449, 0.08, -0.301),
        frame(d * 0.53, 0.123, -0.31),
        frame(d * 0.545, 0.274, -0.32),
        frame(d * 0.527, 0.423, -0.3),
        frame(d * 0.449, 0.455, -0.301),
      ],
      0.012,
      10,
      7,
    );
    for (let c = 0; c < 8; c++) {
      const f = -0.238 + c * 0.068;
      if (d === 1 && (c === 1 || c === 5)) continue;
      if ((d === 1 && c === 2) || (d === -1 && c === 7))
        addCurvedTube(
          kit.use("rust", rustColor, false),
          [
            frame(d * 0.447, 0.02, f),
            frame(d * 0.447, 0.266, f),
            frame(d * 0.475, 0.342, f + 0.028),
            frame(d * 0.483, 0.413, f + 0.059),
          ],
          0.0042,
          7,
          5,
        );
      else
        addCylinderBetween(
          kit.use("iron", ironColorB, false),
          frame(d * 0.447, 0.021, f),
          frame(d * 0.447, 0.488, f),
          0.0042,
          5,
        );
    }
    for (const c of [0.144, 0.268, 0.374])
      addCylinderBetween(
        kit.use("iron", ironColorB, false),
        frame(d * 0.439, c, -0.301),
        frame(d * 0.439, c, 0.301),
        0.0048,
        5,
      );
  }
  for (const d of [0.019, 0.493]) {
    const c = (f, p) => {
      const m = -0.094 * max(0, 1 - (f / 0.319) ** 2),
        h = lerpValue(0.19, 1, (p + 0.3) / 0.6) * m;
      return frame(f, d + (d > 0.2 ? h : 0), p);
    };
    for (let f = 0; f < 14; f++) {
      const p = (f - 6.5) * 0.064;
      if (!(d > 0.2 && f > 8 && f < 12))
        addCylinderBetween(kit.use("iron", ironColorB, false), c(p, -0.298), c(p, 0.298), 0.0046, 5);
    }
    if (d > 0.2)
      for (const f of [-0.16, 0, 0.16])
        addCurvedTube(
          kit.use("iron", ironColorA, false),
          [c(-0.446, f), c(-0.314, f), c(0, f), c(0.325, f), c(0.447, f)],
          0.0052,
          11,
          5,
        );
  }
  const alongDir = vec3Normalize(vec3Sub(frame(0, 0, 0.1), frame(0, 0, 0)));
  addBeamBetween(
    kit.use("iron", 12042153),
    frame(-0.456, 0.238, 0.293),
    frame(-0.063, 0.238, 0.293),
    alongDir,
    0.419,
    0.015,
  );
  for (let d = 0; d < 6; d++) {
    const c = 0.051 + d * 0.071;
    addBeamBetween(
      kit.use("rust", rustColor, false),
      frame(-0.435, c, 0.305),
      frame(-0.08, c, 0.305),
      alongDir,
      0.012,
      0.014,
    );
  }
  for (const d of [-0.39, 0.391])
    addBeamBetween(
      kit.use("rust", 13479312),
      frame(d, 0.021, 0.285),
      frame(d, 0.488, 0.285),
      alongDir,
      0.059,
      0.022,
    );
  for (const d of [-0.39, 0.391])
    for (const c of [0.093, 0.414]) {
      addCylinderBetween(kit.use("rust", 11571317), frame(d, c, 0.286), frame(d, c, 0.343), 0.043, 9);
      const f = d > 0 && c > 0.31;
      for (const p of [-1, 1]) {
        const m = d + 0.027 * p;
        addBeamBetween(
          kit.use("iron", ironColorB),
          frame(m, c, 0.329),
          frame(m + (f ? 0.018 : 0), c + 0.008, 0.421),
          frame.normal,
          0.019,
          0.033,
        );
      }
      if (!f)
        for (const [p, m, h, g] of [
          ["matte", 2959395, 0.039, 0.061],
          ["rust", 12230021, 0.041, 0.044],
          ["metal", 9407351, 0.048, 0.021],
          ["iron", 6972498, 0.084, 0.009],
        ])
          addCylinderBetween(
            kit.use(p, m, false),
            frame(d - h * 0.5, c + 0.008, 0.416),
            frame(d + h * 0.5, c + 0.008, 0.416),
            g,
            13,
          );
    }
  const ragBatch = kit.use("rag", 12437951, false),
    ragPoint = (d, c) => {
      const f = sin(23 * d + c * 3.1) + 0.46 * cos(44 * d - c * 3.7),
        p = 0.174 + 0.254 * (d - 0.5) + 0.011 * sin(9 * c + 2 * d),
        m = (c - 0.33) * 0.621,
        h = 0.448 + 0.089 * (p - 0.174),
        g = hypot(m, 0.018),
        ragY = h + 0.019 - g + 0.031 * cos(11 * d + c * 3) * abs(m),
        ragZ = 0.31 + (m < 0 ? -1 : 1) * (0.024 + 0.087 * abs(m)) + 0.013 * f + 0.021 * sin(5 * c);
      return [
        ...frame(p, ragY, ragZ),
        (0.91 + 0.14 * f) * (1 - 0.48 * c ** 6),
        0.012 + 0.474 * d,
        0.493 - 0.479 * c,
      ];
    };
  for (let d = 0; d < 17; d++)
    for (let c = 0; c < 21; c++) {
      const f = d / 17,
        p = c / 21,
        m = (d + 1) / 17,
        h = (c + 1) / 21;
      ragBatch.face([ragPoint(f, p), ragPoint(f, h), ragPoint(m, h), ragPoint(m, p)]);
    }
  for (const d of [0, 1])
    addCurvedTube(
      kit.use("fabric", 11839130, false),
      Array.from(
        {
          length: 22,
        },
        (c, f) => ragPoint(d, f / 21).slice(0, 3),
      ),
      0.0033,
      22,
      5,
    );
  kit.count("rack");
  kit.count("towel");
}
function scatterSprayCans(kit) {
  const rng = createRng(kit.kit, 7355),
    bodyColors = [8802375, 4420463, 11503175, 11974820, 4547193];
  for (const [posX, posZ, yaw, colorIndex, standing, hasLongCap] of [
    [-2.676, 4.117, 0.661, 0, true],
    [-2.526, 4.189, -0.913, 3, false, true],
    [-2.773, 4.449, 1.751, 1],
    [-2.571, 3.951, 0.484, 2, true, true],
    [-4.292, 9.638, -1.62, 1, true],
    [-4.377, 9.471, -0.414, 2],
    [-4.82, 9.521, -0.711, 3],
    [-4.551, 9.249, -0.273, 1, false, true],
    [-10.532, 2.894, 1.94, 1],
    [-8.542, -1.837, 1.12, 2, true],
    [-8.172, -1.614, -0.572, 0],
    [-8.763, -5.585, 0.377, 3],
    [-2.319, -5.168, 0.371, 4, true, true],
  ]) {
    const canLength = rng.range(0.151, 0.178),
      frame = createPlacementFrame(
        kit,
        posX,
        posZ,
        yaw,
        outlineWithMidpoints(standing ? rectCorners(0.043, 0.043) : rectCorners(0.126, 0.012)),
        0.0015,
      ),
      axisPoint = (y) => (standing ? frame(0, y, 0) : frame(y - canLength * 0.5, 0.0327, 0)),
      canPoint = (y, k, z) => (standing ? frame(y, z, k) : frame(z - canLength * 0.5, 0.0327 - k, y)),
      addPart = (y, k, z, w, v, sides = 11) =>
        addCylinderBetween(kit.use(y, k, false), axisPoint(z), axisPoint(w), v, sides),
      bodyColor = bodyColors[colorIndex],
      steelColor = 10787202,
      nozzleColor = 14075561;
    addPart("iron", 13024680, 0.003, canLength - 0.003, 0.0314);
    addPart("metal", steelColor, 0, 0.005, 0.0327);
    addPart("rust", 12228474, canLength - 0.007, canLength - 0.002, 0.0327);
    addTubeAlongPath(
      kit.use("metal", steelColor, false),
      [axisPoint(canLength - 0.004), axisPoint(canLength + 0.004), axisPoint(canLength + 0.012)],
      [0.0312, 0.029, 0.015],
      11,
    );
    addPart("iron", 12037782, canLength + 0.009, canLength + 0.016, 0.014);
    addPart("paint", bodyColor, 0.013, canLength * 0.409, 0.0322);
    addPart("paint", bodyColor, canLength * 0.732, canLength - 0.014, 0.032);
    addPart("matte", 3485995, canLength * 0.62, canLength * 0.695, 0.032);
    const ringPoint = (y, k) => canPoint(0.0327 * sin(y), -0.0327 * cos(y), k);
    for (let y = 0; y < 5; y++) {
      const k = y * 0.159 - 0.397;
      kit
        .use("paper", 13745043, false)
        .face(
          [
            ringPoint(k, 0.029),
            ringPoint(k + 0.159, 0.029),
            ringPoint(k + 0.159, 0.072),
            ringPoint(k, 0.072),
          ],
          1,
          vec3Sub(ringPoint(k, 0.04), axisPoint(0.04)),
        );
    }
    for (let y = 0; y < 7; y++) {
      const k = -0.32 + y * 0.088,
        z = canPoint(0.033 * sin(k), -0.033 * cos(k), 0.035),
        w = canPoint(0.033 * sin(k), -0.033 * cos(k), 0.054),
        v = k + (y % 3 === 0 ? 0.054 : 0.024);
      kit
        .use("matte", 3750194, false)
        .face(
          [
            z,
            canPoint(0.033 * sin(v), -0.033 * cos(v), 0.035),
            canPoint(0.033 * sin(v), -0.033 * cos(v), 0.054),
            w,
          ],
          1,
          vec3Sub(z, axisPoint(0.035)),
        );
    }
    kit
      .use("paint", 11947054, false)
      .face(
        [ringPoint(0, 0.068), ringPoint(0.21, 0.062), ringPoint(0, 0.056), ringPoint(-0.21, 0.062)],
        1,
        vec3Sub(ringPoint(0, 0.062), axisPoint(0.062)),
      );
    if (hasLongCap) addPart("plastic", bodyColor, canLength - 0.003, canLength + 0.043, 0.033);
    else {
      addPart("plastic", nozzleColor, canLength + 0.015, canLength + 0.03, 0.0086, 8);
      addCylinderBetween(
        kit.use("matte", 2169876, false),
        canPoint(0, 0, canLength + 0.025),
        canPoint(0, -0.01, canLength + 0.025),
        0.0029,
        5,
      );
    }
    kit.count("aerosols");
  }
}
function addPaintPail(kit, posX, posZ, yaw, bodyColor, paintColor) {
  const rng = createRng(kit.kit, posX < -6 ? 88112 : 45692),
    frame = createPlacementFrame(
      kit,
      posX,
      posZ,
      yaw,
      outlineWithMidpoints(rectCorners(0.171, 0.171)),
      0.003,
    ),
    radius = 0.142,
    height = 0.244,
    wallPoint = (p, m, h = 0) =>
      frame(
        (radius - 0.024 + (0.024 * m) / height + h) * sin(p),
        m,
        (radius - 0.024 + (0.024 * m) / height + h) * cos(p),
      ),
    segments = 21;
  function addProfile(p, m, h, g = false) {
    const y = kit.use(p, m, g);
    let k;
    for (const [profileHeight, profileOffset, profileShade] of h) {
      const ring = [];
      for (let segment = 0; segment < segments; segment++) {
        const angle = (COLLAPSE_TAU * segment) / segments;
        ring.push([...wallPoint(angle, profileHeight, profileOffset), profileShade]);
      }
      if (k) addRingWalls(y, k, ring);
      k = ring;
    }
    return k;
  }
  addProfile(
    "iron",
    bodyColor,
    [
      [0, -0.006, 0.64],
      [0.005, 0, 0.84],
      [height - 0.013, 0, 1],
      [height, 0.001, 0.917],
    ],
    true,
  );
  addProfile("rust", 13088152, [
    [0.001, -0.002, 0.7],
    [0.003, 0.002, 0.81],
    [0.012, 0.003, 0.98],
    [0.014, -0.001, 0.93],
  ]);
  const bottomRing = addProfile("iron", 12891797, [
    [height - 0.01, -0.003, 0.66],
    [height - 0.015, -0.005, 0.61],
    [0.015, -0.005, 0.22],
  ]);
  kit.use("rust", 9725769, false).face(bottomRing, 0.58, UP_VEC3);
  addProfile("metal", 9667689, [
    [height - 0.018, -0.003, 0.7],
    [height - 0.014, 0.004, 0.92],
    [height - 0.005, 0.005, 1],
    [height, 0.002, 1],
    [height + 0.001, -0.002, 1],
    [height - 0.001, -0.004, 0.86],
    [height - 0.012, -0.003, 0.72],
  ]);
  if (paintColor) {
    const p = [];
    for (let h = 0; h < segments; h++)
      p.push(wallPoint((COLLAPSE_TAU * h) / segments, 0.076 + rng.rand() * 0.008, -0.004));
    kit.use("paint", paintColor, false).face(p, 1, UP_VEC3);
    const m = kit.use("paint", paintColor, false);
    for (let h = 0; h < 14; h++) {
      const g = 0.132 * h - 1.11,
        y = rng.range(0.015, 0.157),
        k = rng.range(0.007, 0.124);
      m.face(
        [
          wallPoint(g, height - 0.017, 0.003),
          wallPoint(g + 0.009, height - 0.017 - y, 0.0024),
          wallPoint(g + k, height - 0.017, 0.0025),
        ],
        1,
      );
    }
  }
  for (const p of [-1, 1]) {
    addCylinderBetween(
      kit.use("iron", 8746070, false),
      frame(p * 0.127, 0.216, 0),
      frame(p * 0.149, 0.216, 0),
      0.014,
      9,
    );
    addCylinderBetween(
      kit.use("metal", 11512215, false),
      frame(p * 0.141, 0.216, 0),
      frame(p * 0.154, 0.216, 0),
      0.006,
      8,
    );
  }
  const handlePoints = [];
  for (let p = 0; p <= 16; p++) {
    const m = (PI * p) / 16;
    handlePoints.push(frame(0.15 * cos(m), 0.216 - 0.127 * sin(m), 0.139 * sin(m)));
  }
  addTubeAlongPath(kit.use("iron", 9927004, false), handlePoints, 0.0038, 6);
  addCylinderBetween(kit.use("plastic", 4867649, false), handlePoints[7], handlePoints[9], 0.009, 8);
  kit.count("pails");
}
function addPorcelainBowlAndShards(kit) {
  const rng = createRng(kit.kit, 7519),
    bowlProfile = [
      [0.027, 0.016],
      [0.094, 0.008],
      [0.144, 0.014],
      [0.193, 0.046],
      [0.218, 0.111],
      [0.226, 0.154],
      [0.267, 0.154],
      [0.281, 0.163],
      [0.281, 0.178],
      [0.273, 0.186],
      [0.245, 0.188],
      [0.215, 0.182],
      [0.203, 0.163],
      [0.194, 0.127],
      [0.179, 0.092],
      [0.149, 0.064],
      [0.112, 0.045],
      [0.086, 0.041],
      [0.027, 0.036],
    ];
  function addBowlShell(a, l, x, r, i, u, b, d) {
    const c = [[], []];
    let f;
    for (let h = 0; h <= u; h++) {
      const g = h / u,
        y = [];
      for (let k = r; k <= i; k++) {
        const [z, w] = bowlProfile[k],
          v = h === 0 || h === u ? rng.range(-0.099, 0.098) : 0,
          S = lerpValue(l, x, g) + v,
          A = b * (w - 0.008),
          M = a(b * z * sin(S), A, b * z * 0.743 * cos(S));
        y.push([...M, rng.range(0.88, 1.037)]);
      }
      if (f) {
        const k = kit.use("ivory", d, u > 10);
        for (let w = 1; w < y.length; w++) {
          const v = f[w - 1],
            S = y[w - 1],
            A = y[w],
            M = f[w];
          k.face([v, S, A, M]);
        }
        kit.use("concrete", 12038039, false).face([y[0], f[0], f.at(-1), y.at(-1)]);
      }
      if (h === 0 || h === u) c[h === 0 ? 0 : 1].push(...y);
      f = y;
    }
    const innerBatch = kit.use("screed", 15986141, false),
      m = (h, g) => {
        const y = h.length - 1;
        for (let k = 0; k < y / 2; k++) {
          const z = h[k],
            w = h[k + 1],
            v = h[y - k],
            S = h[y - k - 1],
            A = w === S ? [z, w, v] : [z, w, S, v];
          innerBatch.face(g ? A.reverse() : A);
        }
      };
    m(c[0], false);
    m(c[1], true);
    kit.count("porcelain");
  }
  const bowlFrame = createPlacementFrame(
    kit,
    -2.476,
    9.557,
    0.719,
    outlineWithMidpoints(rectCorners(0.208, 0.146)),
    0.004,
  );
  addBowlShell(bowlFrame, 0.431, 5.087, 0, 18, 29, 1, 15328206);
  addCylinderBetween(
    kit.use("iron", 9667945, false),
    bowlFrame(0, 0.003, 0),
    bowlFrame(0, 0.032, 0),
    0.044,
    17,
  );
  addCylinderBetween(
    kit.use("matte", 2169876, false),
    bowlFrame(0, 0.031, 0),
    bowlFrame(0, 0.034, 0),
    0.035,
    17,
  );
  for (let a = 0; a < 5; a++) {
    const l = (a - 2) * 0.011,
      x = sqrt(0.036 ** 2 - l * l);
    addCylinderBetween(
      kit.use("rust", 12167563, false),
      bowlFrame(l, 0.034, -x),
      bowlFrame(l, 0.034, x),
      0.0025,
      5,
    );
  }
  for (const [a, l, x, r, i, u, b] of [
    [-2.832, 9.818, -0.871, 4, 14, 9, 1],
    [-2.814, 9.298, 1.508, 6, 12, 8, 0.761],
    [-2.426, 9.152, 0.489, 5, 13, 9, 0.71],
    [-2.214, 9.976, 2.944, 3, 15, 7, 0.68],
    [-10.241, 0.707, 2.476, 0, 18, 13, 0.756],
    [-4.495, 8.398, 1.246, 3, 15, 11, 0.834],
    [-4.131, 8.542, 0.016, 5, 13, 9, 0.649],
    [-4.69, 8.732, -1.426, 6, 12, 8, 0.443],
  ]) {
    const d = r === 0 ? 0.139 : 0.223,
      c = createPlacementFrame(kit, a, l, x, rectCorners(b * 0.148, b * 0.092), 0.004),
      f = b * (min(...bowlProfile.slice(r, i + 1).map((m) => m[1])) - 0.008);
    addBowlShell(
      (m, h, g) => c(m, h - f, g - d * b * 0.72),
      -0.481,
      0.392,
      r,
      i,
      u,
      b,
      rng.pick([12438202, 15063235, 14998985]),
    );
  }
}
function scatterCoveTiles(kit) {
  const rng = createRng(kit.kit, 9962);
  for (const [posX, posZ, yaw] of [
    [-10.228, 0.563, 0.716],
    [-10.017, 0.788, -1.451],
    [-10.056, 0.532, 0.194],
    [-7.981, 0.885, 0.36],
    [-8.212, 0.559, 0.94],
    [-10.237, 6.461, 1.465],
    [-2.558, 7.383, -0.743],
    [-2.301, 7.29, 0.129],
    [-2.494, 7.134, 0.226],
    [-4.835, 0.478, 1.167],
    [-2.179, -5.539, 0.268],
    [-2.419, -5.817, -0.149],
    [-2.591, -5.518, -0.963],
    [-8.117, 9.681, 0.066],
    [-7.873, 9.834, 0.238],
  ]) {
    const coveLength = rng.range(0.103, 0.178),
      coveHeight = rng.range(0.066, 0.123),
      frame = createPlacementFrame(kit, posX, posZ, yaw, rectCorners(coveLength, 0.086), 0.003),
      profile = [
        [-0.053, 0],
        [0.056, 0],
        [0.056, coveHeight],
        [0.038, coveHeight],
        [0.034, 0.058],
        [0.026, 0.036],
        [0.015, 0.026],
        [-0.012, 0.02],
        [-0.053, 0.019],
      ],
      sides = [-1, 1],
      [ringNeg, ringPos] = sides.map((c) =>
        profile.map(([f, p]) => frame(c * (coveLength * 0.5 - rng.range(0.002, 0.026)), p, f)),
      );
    for (let c = 0; c < ringNeg.length; c++) {
      const f = (c + 1) % ringNeg.length;
      (c < 3 || f === 0 ? kit.use("concrete", 12233105, false) : kit.use("lagoon", 13752252, false)).face([
        ringNeg[c],
        ringPos[c],
        ringPos[f],
        ringNeg[f],
      ]);
    }
    const capBatch = kit.use("concrete", rng.pick(RUBBLE_SUBSTRATE_COLORS), false);
    for (const [c, f] of [
      [ringNeg, false],
      [ringPos, true],
    ]) {
      const p = [...c.slice(1), c[0]];
      capBatch.face(f ? p.reverse() : p);
    }
    kit.count("coves");
  }
}
function registerCollapseBlocks(env) {
  for (const [minX, minZ, maxX, maxZ] of [
    [-2.48, -12.5, -1.5, -11.032],
    [-11.5, -6.736, -10.318, -5.195],
    [-2.08, -6.834, -1.5, -6.336],
    [-11.5, -4.374, -10.067, -3.417],
    [-11.5, -3.473, -9.364, -0.477],
    [-11.5, -0.583, -9.839, 0.077],
    [-11.5, -0.006, -10.167, 0.767],
    [-2.822, 0.503, -1.5, 1.566],
    [-2.156, 1.53, -1.5, 2.25],
    [-11.5, 11.413, -9.722, 12.5],
    [-3.146, 11.192, -1.5, 12.5],
  ])
    env.block((minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, maxZ - minZ, 0, -3.2, -0.25);
  env.block(RACK_POSE.x - 0.068, RACK_POSE.z - 0.009, 1.17, 0.846, RACK_POSE.yaw, -3.2, -0.25);
}
function addBentGrate(kit, posX, posZ, yaw, gratingLength, bendHeight) {
  const rng = createRng(kit.kit, 4948 + floor(40 * gratingLength)),
    frame = createPlacementFrame(
      kit,
      posX,
      posZ,
      yaw,
      outlineWithMidpoints(rectCorners(gratingLength, 0.114)),
      0.003,
      (u, b) => min(kit.top(u, b), kit.earth(u, b) + 0.032),
    ),
    gratePoint = (u, b, d) => {
      const c = sin(PI * u) ** 3;
      return frame(
        gratingLength * (u - 0.5),
        b + bendHeight * c + 0.048 * d * sin(COLLAPSE_TAU * u),
        d + 0.037 * c + 0.021 * sin(u * PI * 3),
      );
    };
  for (const u of [-1, 1])
    for (let b = 0; b < 14; b++) {
      const d = gratePoint(b / 14, 0.011, u * 0.055),
        c = gratePoint((b + 1) / 14, 0.011, u * 0.055);
      addBeamBetween(kit.use("rust", 11834219, false), d, c, frame.normal, 0.014, 0.021);
    }
  const barCount = floor(gratingLength / 0.043);
  for (let u = 0; u < barCount; u++) {
    const b = (u + 0.5) / barCount;
    if (rng.rand() < 0.126) continue;
    const d = u % 9 === 1,
      c = d ? rng.range(0.045, 0.127) : 0.013,
      barBatch = kit.use(u % 4 ? "iron" : "rust", 11181705, false);
    addBeamBetween(
      barBatch,
      gratePoint(b, 0.014, -0.055),
      gratePoint(b + (d ? 0.036 : 0), c, 0.055),
      frame.normal,
      0.017,
      0.012,
      rng.rand(),
    );
    if (u % 5 === 3)
      for (const p of [-1, 1])
        addCylinderBetween(
          kit.use("metal", 9600088, false),
          gratePoint(b, 0.014, 0.054 * p),
          gratePoint(b, 0.025, 0.054 * p),
          0.005,
          5,
        );
  }
  kit.count("grates");
}
function addRebarCage(kit) {
  const frame = createPlacementFrame(
      kit,
      -10.796,
      -3.681,
      -0.334,
      outlineWithMidpoints(rectCorners(0.916, 0.291)),
      0.032,
      kit.earth,
    ),
    rng = createRng(kit.kit, 3498),
    bendPoint = (s, a, l) => frame(s, 0.073 * cos(3 * s) + a, l + 0.022 * sin(7 * s + 0.31));
  for (const s of [-1, 1])
    for (const a of [0.028, 0.199]) {
      const l = s * 0.126;
      addCurvedTube(
        kit.use("rust", 13214591),
        [
          bendPoint(-0.557, -0.058, l),
          bendPoint(-0.381, a - 0.032, l),
          bendPoint(-0.152, a, l),
          bendPoint(0.083, a + 0.022, l),
          bendPoint(0.379, a, l),
          bendPoint(0.492, a * 0.631, l + 0.028),
          bendPoint(0.577, s === 1 ? -0.083 : a * 0.736, l - 0.024),
        ],
        0.0104,
        19,
        7,
      );
      kit.count("rebar");
    }
  for (let s = 0; s < 6; s++) {
    const a = (s - 2.5) * 0.136,
      l = rng.range(-0.02, 0.022),
      hoopPoints = [
        bendPoint(a, -0.018, -0.109),
        bendPoint(a, 0.025, -0.141),
        bendPoint(a + l, 0.181, -0.145),
        bendPoint(a, 0.206, -0.128),
        bendPoint(a, 0.221, 0.111),
        bendPoint(a - l, 0.191, 0.141),
        bendPoint(a, 0.031, 0.141),
        bendPoint(a, 0.018, 0.116),
        bendPoint(a, 0.011, -0.102),
      ];
    if (s === 2 || s === 4) {
      hoopPoints.pop();
      hoopPoints.pop();
      hoopPoints[6] = bendPoint(a + 0.058, 0.139, 0.223);
    }
    addCurvedTube(kit.use("rust", 13350553, false), hoopPoints, 0.0067, 16, 5);
    kit.count("rebar");
  }
}
function scatterTileChips(kit) {
  const rng = createRng(kit.kit, 61228);
  for (const [centerX, centerZ, spreadX, spreadZ, chipCount] of [
    [-2.526, 9.538, 0.726, 0.627, 55],
    [-10.191, 0.654, 0.51, 0.493, 26],
    [-4.399, 8.558, 0.776, 0.469, 38],
    [-8.23, -0.637, 0.629, 1.041, 23],
    [-7.996, -4.911, 0.731, 0.516, 29],
    [-2.41, 7.269, 0.539, 0.623, 27],
  ])
    for (let chipIndex = 0; chipIndex < chipCount; chipIndex++) {
      const chipX = centerX + spreadX * rng.bell() * 1.79,
        chipZ = centerZ + spreadZ * rng.bell() * 1.79,
        chipSize = rng.range(0.058, 0.136);
      if (
        !isFloorSpotFree(chipX, chipZ, chipSize * 0.67) ||
        kit.top(chipX, chipZ) - poolFloorYAtZ(chipZ) > 0.149
      )
        continue;
      const outline = randomPolygonOutline(rng, chipSize, rng.range(0.047, 0.094), rng.pick([3, 4, 4, 5])),
        frame = createPlacementFrame(kit, chipX, chipZ, rng.range(0, COLLAPSE_TAU), outline, 0.002);
      if (!(frame.grade > 0.513))
        addCollapseRubbleChunk(kit, rng, frame, outline, rng.range(0.011, 0.026), "tile", chipSize);
    }
}
function buildBasinCollapse(parentGroup, env) {
  const kit = createCollapseKit(env);
  kit.earth = buildRubbleTerrain(kit);
  Object.assign(kit, createSurfaceIndex(kit.earth));
  scatterCollapseRubbleChunks(kit);
  addWindowSash(kit);
  addFallenLadder(kit);
  scatterTiledSlabs(kit);
  scatterMasonryPatches(kit);
  scatterSplinteredBoards(kit);
  addRadiator(kit);
  addTowelRack(kit);
  addPaintPail(kit, -4.144, 9.246, -0.607, 9545643, 11839605);
  addPaintPail(kit, -10.475, 2.522, 0.449, 11176283, 8742223);
  scatterSprayCans(kit);
  addPorcelainBowlAndShards(kit);
  scatterCoveTiles(kit);
  addBentGrate(kit, -8.146, -0.587, 0.936, 1.812, 0.118);
  addBentGrate(kit, -2.337, -5.802, -0.499, 0.984, 0.067);
  addRebarCage(kit);
  scatterTileChips(kit);
  registerCollapseBlocks(env);
  return kit.finish(parentGroup);
}
const { atan2 } = Math,
  ROOM_TAU = 2 * PI,
  ROOM_HALF_PI = PI * 0.5,
  ROOM_WOOD_COLOR = 11772546,
  ROOM_RUST_COLOR = 12881507,
  ROOM_IRON_COLOR = 10267031,
  composeRoomTransform = (parentMatrix, posX = 0, posY = 0, posZ = 0, yaw = 0, pitch = 0, roll = 0) => {
    const matrix = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, roll, "YXZ"));
    matrix.setPosition(posX, posY, posZ);
    return parentMatrix ? matrix.premultiply(parentMatrix) : matrix;
  };
function transformPoint(matrix, posX, posY, posZ) {
  const elements = matrix.elements;
  return [
    posX * elements[0] + posY * elements[4] + posZ * elements[8] + elements[12],
    posX * elements[1] + posY * elements[5] + posZ * elements[9] + elements[13],
    posX * elements[2] + posY * elements[6] + posZ * elements[10] + elements[14],
  ];
}
const ROOM_MATERIAL_OPTIONS = {
  "annex-enamel": {
    map: "/art/annex-surfaces.webp",
    roughness: 0.54,
    metalness: 0.06,
    side: 2,
  },
  "annex-steel": {
    map: "/art/annex-surfaces.webp",
    roughness: 0.68,
    metalness: 0.18,
    side: 2,
  },
  "annex-papers": {
    map: "/art/annex-papers.webp",
    roughness: 0.94,
    metalness: 0,
    side: 2,
  },
  "annex-atelier": {
    map: "/art/annex-atelier.webp",
    roughness: 0.96,
    metalness: 0,
    side: 2,
  },
  "gallery-lin": {
    map: "/art/gallery-lin.webp",
    normalMap: "/art/gallery-lin-n.webp",
    roughness: 0.96,
    bump: 0.48,
    side: 2,
  },
  "gallery-bois": {
    map: "/art/gallery-bois.webp",
    normalMap: "/art/gallery-bois-n.webp",
    roughness: 0.81,
    bump: 0.73,
    side: 0,
  },
  "litter-rags": {
    map: "/art/litter-rags.webp",
    roughness: 0.72,
    side: 2,
  },
  "litter-packaging": {
    map: "/art/litter-packaging.webp",
    roughness: 0.49,
    metalness: 0.07,
    side: 2,
  },
  "litter-papers": {
    map: "/art/litter-papers.webp",
    roughness: 0.81,
    side: 2,
  },
};
function atlasCell(cols, rows, index) {
  return [
    ((index % cols) + 0.012) / cols,
    (rows - floor(index / cols) - 0.988) / rows,
    0.976 / cols,
    0.976 / rows,
  ];
}
const TEXTURE_ATLAS = {
  enamel: ["annex-enamel", ...atlasCell(2, 2, 1)],
  steel: ["annex-steel", ...atlasCell(2, 2, 2)],
  ticking: ["gallery-lin", ...atlasCell(2, 2, 2)],
  terry: ["gallery-lin", ...atlasCell(2, 2, 1)],
  plaid: ["gallery-lin", ...atlasCell(2, 2, 0)],
  quilt: ["gallery-lin", ...atlasCell(2, 2, 3)],
  canvas: ["litter-rags", ...atlasCell(2, 2, 1)],
  denim: ["litter-rags", ...atlasCell(2, 2, 3)],
  stripe: ["litter-rags", ...atlasCell(2, 2, 2)],
  poly: ["litter-rags", ...atlasCell(2, 2, 0)],
  foil: ["litter-packaging", 0.031, 0.016, 0.819, 0.437],
};
for (let o = 0; o < 8; o++) TEXTURE_ATLAS["doc" + o] = ["annex-papers", ...atlasCell(4, 2, o)];
for (let o = 0; o < 6; o++) TEXTURE_ATLAS["news" + o] = ["litter-papers", ...atlasCell(3, 2, o)];
for (let o = 0; o < 4; o++) {
  TEXTURE_ATLAS["proof" + o] = ["annex-atelier", ...atlasCell(4, 1, o)];
  TEXTURE_ATLAS["wood" + o] = ["gallery-bois", ...atlasCell(4, 1, o)];
  TEXTURE_ATLAS["beer" + o] = ["litter-packaging", ...atlasCell(2, 4, o)];
}
function createRoomBuilder(env, sector, seed) {
  const isHall = sector === "hall",
    levelY = isHall ? 4.62 : 0,
    rootMatrix = composeRoomTransform(null, 0, levelY),
    nextRand = env.rng(seed),
    randRange = (k, z) => k + (z - k) * nextRand(),
    randPick = (k) => k[floor(nextRand() * k.length)],
    batches = new Map(),
    tintColor = new Color();
  function getBatch(k, z) {
    const w = TEXTURE_ATLAS[k]?.[0] ?? k;
    if (!batches.has(w))
      batches.set(w, {
        pos: [],
        uv: [],
        col: [],
        index: [],
      });
    tintColor.setHex(z);
    return batches.get(w);
  }
  function pushVertex(k, z, w, v, S, A, M, V = 1) {
    const P = k.pos.length / 3;
    k.pos.push(...transformPoint(z, w, v, S));
    k.uv.push(A, M);
    k.col.push(tintColor.r * V, tintColor.g * V, tintColor.b * V);
    return P;
  }
  function addPolygon(k, z, w, v, S, A, M = 1) {
    const V = getBatch(z, w),
      P = TEXTURE_ATLAS[z],
      _ = V.pos.length / 3,
      T = P ? P[1] : nextRand(),
      R = P ? P[2] : nextRand();
    if (P) {
      S = P[3];
      A = P[4];
    }
    for (let C = 0; C < v.length; C++) {
      const [E, N, O, X, L, H] = v[C];
      pushVertex(
        V,
        k,
        E,
        N,
        O,
        T + S * (X ?? (C === 1 || C === 2 ? 1 : 0)),
        R + A * (L ?? (C > 1 ? 1 : 0)),
        M * (H ?? 1),
      );
      if (C >= 2) V.index.push(_, _ + C - 1, _ + C);
    }
  }
  function addGrid(k, z, w, v, S, A, M, V = 1, P = 1) {
    const _ = getBatch(z, w),
      T = TEXTURE_ATLAS[z],
      R = T ? T[1] : nextRand(),
      C = T ? T[2] : nextRand();
    if (T) {
      V = T[3];
      P = T[4];
    }
    const E = M ? [] : null;
    function N(O, X) {
      const L = O + X * (v + 1);
      if (E && E[L] != null) return E[L];
      const H = O / v,
        l0 = X / S,
        [p0, k0, $0, vertexShade = 1, uCoord = H, vCoord = l0] = A(H, l0, O, X),
        vertexIndex = pushVertex(_, k, p0, k0, $0, R + uCoord * V, C + vCoord * P, vertexShade);
      if (E) E[L] = vertexIndex;
      return vertexIndex;
    }
    for (let O = 0; O <= S; O++)
      for (let X = 0; X <= v; X++) {
        if (M && (!X || !O || M(X / v, O / S, X, O))) continue;
        const L = N(X, O);
        if (M) {
          const H = N(X - 1, O - 1);
          _.index.push(H, N(X, O - 1), L, H, L, N(X - 1, O));
        } else {
          if (X && O) _.index.push(L - v - 2, L - v - 1, L, L - v - 2, L, L - 1);
        }
      }
  }
  function addBox(k, z, w, v, S, A, M, V, P) {
    const _ = v - M * 0.5,
      T = v + M * 0.5,
      R = S - V * 0.5,
      C = S + V * 0.5,
      E = A - P * 0.5,
      N = A + P * 0.5,
      O = [_, R, E],
      X = [T, R, E],
      L = [T, R, N],
      H = [_, R, N],
      l0 = [_, C, E],
      p0 = [T, C, E],
      k0 = [T, C, N],
      $0 = [_, C, N];
    addPolygon(k, z, w, [H, L, k0, $0], M, V);
    addPolygon(k, z, w, [X, O, l0, p0], M, V);
    addPolygon(k, z, w, [L, X, p0, k0], P, V, 0.91);
    addPolygon(k, z, w, [O, H, $0, l0], P, V, 0.94);
    addPolygon(k, z, w, [$0, k0, p0, l0], M, P);
    addPolygon(k, z, w, [O, X, L, H], M, P, 0.77);
  }
  function addRod(k, z, w, v, S, A, M = 6, V = true) {
    const P = new Vector3(...v),
      T = new Vector3(...S).clone().sub(P),
      R = T.length();
    if (R < 1e-4) return;
    const C = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), T.normalize()),
      E = new Matrix4().makeRotationFromQuaternion(C).setPosition(P).premultiply(k);
    addGrid(
      E,
      z,
      w,
      M,
      1,
      (N, O) => [A * sin(N * ROOM_TAU), O * R, A * cos(N * ROOM_TAU)],
      null,
      ROOM_TAU * A,
      R,
    );
    if (V) {
      const N = Array.from(
        {
          length: M,
        },
        (O, X) => {
          const L = sin((X * ROOM_TAU) / M),
            H = cos((X * ROOM_TAU) / M);
          return [A * L, 0, A * H, 0.5 + 0.5 * L, 0.5 + 0.5 * H];
        },
      );
      addPolygon(E, z, w, N.slice().reverse(), 2 * A, 2 * A, 0.83);
      addPolygon(
        E,
        z,
        w,
        N.map(([O, , X, L, H]) => [O, R, X, L, H]),
        2 * A,
        2 * A,
      );
    }
  }
  function addPole(k, z, w, v, S, A, M) {
    const V = S[0] - v[0],
      P = S[1] - v[1],
      _ = S[2] - v[2],
      T = hypot(V, P, _),
      R = composeRoomTransform(k, ...v, atan2(-_, V), 0, atan2(P, hypot(V, _)));
    addBox(R, z, w, T / 2, 0, 0, T, M, A);
  }
  function addObstacle(k, z, w, v = 0, S = 0) {
    const [A, , M] = transformPoint(k, v, 0, S),
      V = k.elements;
    env.block(A, M, z, w, atan2(V[8], V[10]), isHall ? 4.5 : -0.2, isHall ? 9 : 3.9);
  }
  function dumpToGroup(k, z) {
    const w = new Group();
    w.name = z;
    k.add(w);
    for (const [v, S] of batches) {
      const A = new BufferGeometry(),
        M = (P, _, T) => A.setAttribute(P, new Float32BufferAttribute(_, T));
      M("position", S.pos, 3);
      M("uv", S.uv, 2);
      M("color", S.col, 3);
      A.setIndex(S.index);
      A.computeVertexNormals();
      const V = new Mesh(A, env.mat(v, 16777215, ROOM_MATERIAL_OPTIONS[v]));
      V.name = "Décombres · " + z;
      V.userData.sector = sector;
      if (v === "annex-papers" || v === "annex-atelier") V.userData.noShadow = V.userData.noBake = true;
      if (v === "litter-papers") V.userData.noBake = true;
      w.add(V);
    }
  }
  return {
    root: rootMatrix,
    level: levelY,
    rand: nextRand,
    range: randRange,
    pick: randPick,
    face: addPolygon,
    grid: addGrid,
    box: addBox,
    rod: addRod,
    pole: addPole,
    obstacle: addObstacle,
    dump: dumpToGroup,
  };
}
const ROOM_CHUNK_KINDS = {
  bath: ["tile", "tile", "enamel", "screed", "concrete", "tile"],
  timber: ["wood", "paint", "screed", "concrete", "brick", "plaster"],
  office: ["plaster", "paint", "screed", "paint", "wood"],
  studio: ["paint", "tile", "paper", "brick", "screed", "concrete"],
};
function addRoomRubbleMound(
  room,
  posX,
  posZ,
  yaw,
  width,
  depth,
  peakHeight,
  chunkCount,
  roomKind = "timber",
) {
  const {
      root: rootMatrix,
      rand: nextRand,
      range: randRange,
      pick: randPick,
      face: addPolygon,
      grid: addGrid,
      box: addBox,
    } = room,
    moundMatrix = composeRoomTransform(rootMatrix, posX, 0, posZ, yaw),
    phase = nextRand() * 6.2;
  function heightAt(z, w) {
    const v = (z * 2) / width,
      S = (w * 2) / depth,
      A = 0.07 * sin(phase + v * 9.56 - S * 4.29) + 0.103 * cos(S * 7.7 + v * 4.3 - phase),
      M = max(0, 1 - (v * v + S * S) * (1.17 + A));
    return (
      peakHeight * M * (0.86 + 0.113 * sin(phase + v * 5.45 + S * 1.98) + 0.084 * cos(S * 5.923 - v * 2.7))
    );
  }
  addGrid(
    moundMatrix,
    "dirt",
    randPick([8547153, 9008483, 9863021]),
    8,
    6,
    (z, w) => {
      const v = 2 * z - 1,
        S = 1 - 2 * w,
        A = max(abs(v), abs(S)),
        M = 1 + A ** 5 * (-0.073 + 0.064 * sin(13 * v + phase - 7 * S)),
        V = 0.5 * width * v * sqrt(1 - S * S * 0.5) * M,
        P = 0.5 * depth * S * sqrt(1 - v * v * 0.5) * M,
        _ = A < 1 ? heightAt(V, P) : 0;
      return [V, _ > 5e-4 ? _ : -0.004, P, 0.712 + (0.283 * _) / peakHeight];
    },
    null,
    width,
    depth,
  );
  const chunkKinds = ROOM_CHUNK_KINDS[roomKind];
  for (let z = 0; z < chunkCount; z++) {
    const w = randPick(chunkKinds),
      v = w === "tile" || w === "enamel" || w === "paper",
      S = 0.85,
      A = nextRand() * ROOM_TAU,
      M = (0.36 * nextRand() + 0.64 * sqrt(nextRand())) * S,
      V = width * 0.5 * M * cos(A),
      P = depth * 0.5 * M * sin(A),
      _ = nextRand(),
      T = min(width * 0.19, depth * 0.185, 0.032 + 0.107 * _ ** 1.6),
      R = randRange(-PI, PI),
      C = T * randRange(0.61, 1),
      E = 0.009 + C * randRange(0.087, v ? 0.198 : 0.651),
      N = randPick([3, 4, 4, 5, 5, 6]),
      O = randRange(0.66, 1),
      X = randRange(0.51, 0.91),
      chunkColor =
        w === "tile"
          ? randPick([10270897, 7971735, 15325103, 15195318])
          : w === "brick"
            ? 11897448
            : w === "paper"
              ? 9731936
              : randPick(
                  w === "wood" ? [10059867, 7430476] : [11576454, 12627335, 9732715, 14537390, 10130042],
                ),
      chunkPoints = [],
      baseRing = [],
      tilt = randRange(-0.34, 0.34);
    for (let k0 = 0; k0 < N; k0++) {
      const $0 = R + (ROOM_TAU * (k0 + randRange(-0.099, 0.099))) / N,
        N0 = O * C * cos($0),
        P0 = -X * C * sin($0),
        b1 = V + N0,
        p1 = P + P0,
        z0 = heightAt(b1, p1) + E * (0.91 + tilt * cos($0) + randRange(-0.077, 0.091));
      chunkPoints.push([b1, z0, p1, 0.5 + (N0 / T) * 0.49, 0.5 - (P0 / T) * 0.49]);
      baseRing.push([V + N0 * 0.863, max(0, heightAt(b1, p1) - 0.023), P + P0 * 0.897]);
    }
    addPolygon(moundMatrix, w, chunkColor, chunkPoints, T * 2, T * 2);
    for (let k0 = 0; k0 < N; k0++) {
      const $0 = (k0 + 1) % N,
        N0 = (P0, b1, p1, z0) => [P0[0], P0[1], P0[2], b1, p1, z0];
      addPolygon(
        moundMatrix,
        w === "wood" ? "wood" : "concrete",
        v ? 11044962 : chunkColor,
        [
          N0(chunkPoints[k0], 0, 1, 0.789),
          N0(baseRing[k0], 0, 0, 0.379),
          N0(baseRing[$0], 1, 0, 0.424),
          N0(chunkPoints[$0], 1, 1, 0.74),
        ],
        T,
        E,
      );
    }
  }
  const sizeScale = roomKind === "bath" ? 0.44 : 1;
  for (let z = 0; z < floor(chunkCount * 0.23); z++) {
    const w = randRange(-0.297, 0.297) * width,
      v = randRange(-0.327, 0.327) * depth,
      S = randRange(-0.894, 0.634),
      A = min(width * 0.361, depth * 0.533, randRange(0.149, 0.533) * sizeScale),
      M = A * cos(S) * 0.5,
      V = -sin(S) * A * 0.5,
      P = heightAt(w - M, v - V),
      _ = heightAt(w + M, v + V),
      T = randRange(0.012, 0.036),
      R = randRange(-0.241, 0.317),
      C = randPick(roomKind === "bath" ? ["paint", "rust", "tile"] : ["wood", "paint"]),
      E = randPick([11901560, 8812385, 10918776, 8622467]),
      N = randRange(0.031, 0.088),
      O = max((P + _) / 2, heightAt(w, v)) + (T * cos(R) + N * abs(sin(R))) * 0.417,
      X = composeRoomTransform(moundMatrix, w, O, v, S, R, atan2(_ - P, A));
    addBox(X, C, E, 0, 0, 0, A, T, N);
  }
  return {
    p: moundMatrix,
    bed: heightAt,
  };
}
function addCurledSheet(
  room,
  parentMatrix,
  posX,
  posY,
  posZ,
  yaw,
  width,
  depth,
  materialKey,
  color = 14406077,
  curl = 0.023,
) {
  const matrix = composeRoomTransform(parentMatrix, posX, posY, posZ, yaw),
    phase = room.rand() * ROOM_TAU;
  room.grid(matrix, materialKey, color, width > 0.186 ? 3 : 2, depth > 0.24 ? 4 : 2, (gridU, gridV) => {
    const curlFactor = max(0, gridU + gridV - 1.144) ** 2,
      wave = sin(gridV * 8.331 + gridU + phase);
    return [
      (gridU - 0.5) * width - curl * curlFactor * 0.539,
      0.002 + 0.0015 * wave + curl * curlFactor,
      (0.5 - gridV) * depth + 0.003 * wave,
      0.879 + 0.117 * wave,
    ];
  });
}
function addCardboardBox(
  room,
  parentMatrix,
  posX,
  posY,
  posZ,
  yaw,
  boxLength,
  depth,
  height,
  isOpen,
  fixedFlaps = false,
) {
  const matrix = composeRoomTransform(parentMatrix, posX, posY, posZ, yaw),
    { box: addBox, range: randRange, pick: randPick } = room,
    cardboardColor = randPick([12228451, 10060638, 11766363, 13413757]);
  addBox(matrix, "paper", 9006675, 0, 0.008, 0, boxLength, 0.014, depth);
  for (const side of [-1, 1]) {
    addBox(
      matrix,
      "paper",
      cardboardColor,
      0,
      height * 0.5,
      side * (depth - 0.009) * 0.5,
      boxLength,
      height,
      0.009,
    );
    addBox(
      matrix,
      "paper",
      cardboardColor,
      side * (boxLength - 0.009) * 0.5,
      height * 0.5,
      0,
      0.009,
      height,
      depth - 0.018,
    );
    if (isOpen) {
      const longFlapAngle = fixedFlaps ? (side < 0 ? 2.611 : 1.324) : randRange(0.422, 1.611),
        longFlapMatrix = composeRoomTransform(
          matrix,
          0,
          height,
          side * (depth - 0.009) * 0.5,
          0,
          side * longFlapAngle,
        ),
        shortFlapMatrix = composeRoomTransform(
          matrix,
          side * (boxLength - 0.009) * 0.5,
          height,
          0,
          0,
          0,
          -side * randRange(0.53, 2.081),
        );
      addBox(
        longFlapMatrix,
        "paper",
        cardboardColor,
        0,
        depth * 0.241,
        0,
        boxLength - 0.017,
        depth * 0.482,
        0.008,
      );
      addBox(
        shortFlapMatrix,
        "paper",
        cardboardColor,
        0,
        depth * 0.231,
        0,
        0.008,
        depth * 0.462,
        depth - 0.013,
      );
    } else
      addBox(matrix, "paper", 10056009, 0, height * 0.5, side * (depth + 0.001) * 0.5, 0.052, height, 0.002);
  }
  if (!isOpen) {
    addBox(matrix, "paper", cardboardColor, 0, height, 0, boxLength + 0.003, 0.017, depth + 0.006);
    addBox(matrix, "paper", 10251847, 0, height + 0.009, 0, 0.048, 0.002, depth + 0.006);
  }
  const labelMatrix = composeRoomTransform(
    matrix,
    0,
    0.557 * height,
    depth * 0.5 + 0.001,
    0,
    0,
    randRange(-0.103, 0.158),
  );
  room.face(
    labelMatrix,
    "doc1",
    14405557,
    [
      [-0.067, -0.051, 0],
      [0.067, -0.051, 0],
      [0.067, 0.051, 0],
      [-0.067, 0.051, 0],
    ],
    1,
    1,
  );
  return matrix;
}
function addRoomWoodenCrate(
  room,
  parentMatrix,
  posX,
  posY,
  posZ,
  yaw,
  crateLength,
  width,
  height,
  variant = 0,
  pitch = 0,
  roll = 0,
) {
  const matrix = composeRoomTransform(parentMatrix, posX, posY, posZ, yaw, pitch, roll),
    { box: addBox, range: randRange, pick: randPick, face: addFace } = room,
    boardColor = randPick([11769714, 9663831, 11769964, 10061928]);
  for (let y = 0; y < 5; y++) {
    const k = ((y - 2) * crateLength) / 5;
    if (!(variant && y === 1))
      addBox(matrix, "wood", boardColor, k, 0.011, 0, crateLength / 5 - 0.004, 0.022, width - 0.017);
  }
  for (const y of [-1, 1]) {
    for (const k of [-1, 1]) {
      const z = y * (crateLength * 0.5 - 0.041),
        w = k * (width * 0.5 - 0.04);
      addBox(matrix, "wood", 9994850, z, height * 0.5, w, 0.042, height, 0.041);
    }
    for (let k = 0; k < 3; k++) {
      const z = randPick([boardColor, 11572836, 10915687, 9926233]),
        w = ((k + 0.5) * height) / 3;
      if (y > 0 && k === 1 && variant) {
        const leftEdgeX = -crateLength * 0.5,
          rightEdgeX = crateLength * 0.5,
          slatHalfHeight = height / 6 - 0.009;
        for (const [hingeX, flapEndX] of [
          [leftEdgeX, 0.017],
          [rightEdgeX, crateLength * 0.18],
        ]) {
          const flapMatrix = composeRoomTransform(
              matrix,
              hingeX,
              w,
              width * 0.5 - 0.012,
              hingeX > 0 ? PI : 0,
            ),
            flapLength = abs(flapEndX - hingeX);
          addBox(
            flapMatrix,
            "wood",
            z,
            flapLength * 0.422,
            0,
            0,
            flapLength * 0.844,
            slatHalfHeight * 2,
            0.021,
          );
          for (let slatIndex = 0; slatIndex < 4; slatIndex++) {
            const slatLength = randRange(0.02, 0.099);
            addBox(
              flapMatrix,
              "wood",
              z,
              flapLength * 0.84 + slatLength * 0.5,
              slatHalfHeight * (slatIndex - 1.5) * 0.51,
              0,
              slatLength,
              slatHalfHeight * 0.47,
              0.019,
            );
          }
        }
      } else
        addBox(matrix, "wood", z, 0, w, y * (width * 0.5 - 0.012), crateLength, height / 3 - 0.014, 0.023);
      if (!(variant === 2 && k === 2 && y === -1))
        addBox(
          matrix,
          "wood",
          z,
          y * (crateLength * 0.5 - 0.011),
          w,
          0,
          0.021,
          height / 3 - 0.014,
          width - 0.049,
        );
    }
  }
  const labelMatrix = composeRoomTransform(matrix, 0.082, height / 6, width * 0.5 + 4e-4, 0, 0, -0.041);
  addFace(
    labelMatrix,
    "doc3",
    12036742,
    [
      [-0.063, -0.032, 0],
      [0.063, -0.032, 0],
      [0.063, 0.032, 0],
      [-0.063, 0.032, 0],
    ],
    1,
    1,
  );
  return matrix;
}
const CLOTH_MATERIAL_KEYS = ["stripe", "denim", "terry", "plaid", "ticking", "canvas", "quilt"],
  CLOTH_COLORS = [12100999, 8620417, 8882299, 10266537, 13216650, 9529171, 12038039];
function addCrumpledCloth(
  room,
  parentMatrix,
  posX,
  posY,
  posZ,
  yaw,
  width,
  depth,
  wrinkleHeight,
  materialKey,
  color,
) {
  const matrix = composeRoomTransform(parentMatrix, posX, posY, posZ, yaw),
    { rand: nextRand, pick: randPick, grid: addGrid } = room,
    phase = nextRand() * ROOM_TAU;
  addGrid(
    matrix,
    materialKey ?? randPick(CLOTH_MATERIAL_KEYS),
    color ?? randPick(CLOTH_COLORS),
    11,
    7,
    (gridU, gridV) => {
      const ndcU = 2 * gridU - 1,
        ndcV = 2 * gridV - 1,
        dome = max(0, (1 - ndcU * ndcU) * (1 - ndcV * ndcV)) ** 0.386,
        noise =
          sin(gridU * 22 + phase - 4.76 * gridV) +
          0.51 * sin(19 * gridV + 9.3 * gridU) +
          0.334 * sin(37 * gridU - 21 * gridV + phase),
        wrinkle =
          wrinkleHeight * (0.132 * noise + 0.093 * sin(8 * gridV + phase) + 0.1 * cos(8 * gridU - 6 * gridV));
      return [
        0.5 * width * ndcU * (1 - 0.201 * ndcV * ndcV) + 0.017 * noise,
        0.003 + dome * (wrinkleHeight + wrinkle),
        -0.5 * depth * ndcV * (1 - 0.126 * ndcU * ndcU) + 0.019 * sin(21 * gridU - 3.1 * gridV + phase),
        0.543 + 0.137 * noise + 0.272 * dome,
      ];
    },
  );
}
function addRoomDrapedCloth(
  room,
  parentMatrix,
  width,
  dropLength,
  baseHeight,
  curlRadius,
  materialKey,
  color,
  hasHoles = false,
  quarterTurn = false,
) {
  const phase = room.rand() * ROOM_TAU,
    edgeNoise = Array.from(
      {
        length: 25,
      },
      () => room.range(0.008, hasHoles ? 0.091 : 0.023),
    );
  room.grid(
    parentMatrix,
    materialKey,
    color,
    24,
    17,
    (d, c, f, p) => {
      const curlAngle = min(1, max(0, (p - 12) / 3)) * PI * (quarterTurn ? 0.5 : 1),
        hangFactor = max(0, 1 - p / 12),
        tuckAmount = max(0, (p - 15) / 2),
        wave = sin(21 * d + phase + hangFactor * 2.7) + 0.42 * cos(39 * d - 1.6 * c),
        sag = 0.029 * wave * (0.231 + hangFactor),
        edgeOffset = (d - 0.5) * 0.11 + 0.024 * cos(d * 9 + hangFactor),
        heightValue =
          baseHeight +
          curlRadius * sin(curlAngle) -
          hangFactor * (dropLength + edgeOffset) -
          (quarterTurn ? 0 : tuckAmount * dropLength * 0.236) +
          0.009 * wave +
          edgeNoise[f] * hangFactor ** 5;
      return [
        (d - 0.5) * width + 0.024 * wave * hangFactor + 0.041 * hangFactor * hangFactor,
        max(0.004, heightValue),
        curlRadius * cos(curlAngle) +
          sag +
          0.063 * hangFactor +
          0.14 * max(0, -heightValue) -
          (quarterTurn ? 0.209 * tuckAmount : 0),
        0.812 + 0.138 * wave - 0.135 * hangFactor ** 4,
      ];
    },
    (d, c, f, p) =>
      hasHoles && ((f === 8 && p < 7) || (f === 17 && p < 3) || (d - 0.61) ** 2 + (c - 0.279) ** 2 < 0.0034),
  );
}
function addRoomBucket(room, parentMatrix, radius, height, color, hasHandle = true) {
  const { grid: addGrid, rod: addRod } = room,
    profile = [
      [0.81, 0, 0.49],
      [0.851, 0.036, 0.66],
      [0.834, 0.079, 0.76],
      [0.932, 0.613, 0.97],
      [0.986, 0.891, 0.91],
      [1, 0.949, 1],
      [0.996, 1, 0.95],
      [0.949, 1, 0.87],
      [0.938, 0.924, 0.73],
      [0.797, 0.088, 0.34],
    ];
  addGrid(
    parentMatrix,
    "iron",
    color,
    13,
    profile.length - 1,
    (i, u, b, ringIndex) => {
      const [radiusFactor, heightFactor, shade] = profile[ringIndex];
      return [
        sin(i * ROOM_TAU) * radius * radiusFactor,
        heightFactor * height,
        cos(i * ROOM_TAU) * radius * radiusFactor,
        shade,
      ];
    },
    null,
    radius * ROOM_TAU,
    height * 1.7,
  );
  addRod(parentMatrix, "iron", 5785907, [0, 0.004, 0], [0, 0.089 * height, 0], 0.801 * radius, 13);
  if (hasHandle) {
    for (const i of [-1, 1])
      addRod(
        parentMatrix,
        "metal",
        9995106,
        [i * 0.924 * radius, 0.82 * height, 0],
        [i * 1.072 * radius, 0.82 * height, 0],
        0.015,
      );
    for (let i = 0; i < 8; i++) {
      const u = (b) => [
        1.048 * radius * cos((b * PI) / 8),
        0.82 * height - 0.21 * radius * sin((b * PI) / 8),
        1.122 * radius * sin((b * PI) / 8),
      ];
      addRod(parentMatrix, "iron", 12234127, u(i), u(i + 1), 0.004, 4, false);
    }
  }
}
function addLaundryBin(room, parentMatrix, posX, posZ, yaw, withLaundry = true) {
  const binMatrix = composeRoomTransform(parentMatrix, posX, 0.263, posZ, yaw),
    uprightMatrix = composeRoomTransform(binMatrix, 0, 0, 0, 0, ROOM_HALF_PI),
    { rod: addRod, grid: addGrid, box: addBox, obstacle: addObstacle } = room;
  addObstacle(binMatrix, 0.263 * 2, 0.451, 0, 0.451 * 0.5);
  addRod(uprightMatrix, "iron", ROOM_IRON_COLOR, [0, 0.001, 0], [0, 0.021, 0], 0.263 * 0.891, 13);
  for (const [p, m] of [
    [0.06, 0.907],
    [0.25, 0.931],
    [0.676, 0.977],
    [0.88, 1],
    [0.979, 1],
  ]) {
    const h = 0.451 * p;
    addGrid(
      uprightMatrix,
      "iron",
      p === 0.979 ? 13940854 : ROOM_IRON_COLOR,
      16,
      1,
      (gridU, gridV) => [
        m * 0.263 * sin(gridU * ROOM_TAU),
        h + 0.022 * gridV,
        m * 0.263 * cos(gridU * ROOM_TAU),
      ],
      null,
      0.263 * ROOM_TAU,
      0.022,
    );
  }
  for (let p = 0; p < 23; p++) {
    const m = composeRoomTransform(uprightMatrix, 0, 0, 0, (ROOM_TAU * p) / 23);
    if (p === 4 || p === 5) {
      const h = p === 4 ? 1 : -1;
      addRod(
        m,
        "rust",
        ROOM_RUST_COLOR,
        [0, 0.004, 0.89 * 0.263],
        [0, 0.451 * 0.33, 0.936 * 0.263],
        0.006,
        5,
      );
      addRod(
        m,
        "iron",
        ROOM_IRON_COLOR,
        [0, 0.451 * 0.33, 0.936 * 0.263],
        [h * 0.039, 0.451 * 0.641, 0.942 * 0.263],
        0.006,
        5,
      );
    } else
      addRod(
        m,
        "iron",
        ROOM_IRON_COLOR,
        [0, 0.008, 0.886 * 0.263],
        [0, 0.451 * 1.012, 0.263 * 0.987],
        0.006,
        5,
      );
  }
  for (const p of [-1, 1]) {
    const m = composeRoomTransform(uprightMatrix, 0, 0, 0, p * ROOM_HALF_PI);
    addBox(m, "wood", ROOM_WOOD_COLOR, 0, 0.451 * 0.948, 0.263, 0.133, 0.029, 0.037);
    for (const h of [-0.051, 0.051])
      addRod(m, "metal", 8217918, [h, 0.451 * 0.945, 0.263], [h, 0.451 * 0.945, 0.263 + 0.024], 0.006, 5);
  }
  const clothMatrix = composeRoomTransform(binMatrix, 0, -0.263, 0);
  addCrumpledCloth(room, clothMatrix, 0, 0.021, 0.256, 0.004, 0.402, 0.676, 0.363, "denim");
  if (withLaundry) {
    addCrumpledCloth(room, clothMatrix, 0.022, 0.018, 0.587, 0.093, 0.463, 0.613, 0.189, "stripe");
    addCrumpledCloth(room, clothMatrix, -0.106, 0.013, 0.841, -0.641, 0.445, 0.527, 0.142, "terry");
    addCrumpledCloth(room, clothMatrix, 0.187, 0.013, 0.879, 0.266, 0.275, 0.677, 0.094, "canvas");
    addCrumpledCloth(room, clothMatrix, 0.038, 0.077, 0.729, 0.492, 0.383, 0.624, 0.154, "plaid");
  }
}
function addLouveredDoor(room, parentMatrix, width, height, materialKey = "wood1", missingStart = 4) {
  const { rod: addRod, box: addBox, rand: nextRand, range: randRange } = room,
    railWidth = width * 0.103;
  for (const c of [-1, 1]) {
    addBox(
      parentMatrix,
      materialKey,
      12298632,
      c * (width - railWidth) * 0.5,
      height * 0.5,
      0,
      railWidth,
      height,
      0.037,
    );
    for (const f of [0.185, height - 0.171])
      addRod(
        parentMatrix,
        "rust",
        ROOM_RUST_COLOR,
        [c * width * 0.49, f - 0.048, 0],
        [c * width * 0.49, f + 0.048, 0],
        0.012,
        6,
      );
  }
  for (const c of [0.069, height * 0.567, height - 0.054])
    addBox(parentMatrix, "paint", 12038036, 0, c, 0, width, 0.091, 0.032);
  const slatCount = floor((height - 0.201) / 0.052);
  for (let c = 0; c < slatCount; c++) {
    const f = 0.141 + c * 0.052;
    if (abs(f - height * 0.567) < 0.058 || (c >= missingStart && c < missingStart + 3)) continue;
    const isBent = c === missingStart - 1 || c === missingStart + 3,
      slatMatrix = composeRoomTransform(
        parentMatrix,
        isBent ? -width * 0.117 : 0,
        f,
        0,
        0,
        isBent ? 0.897 : randRange(0.346, 0.535),
        isBent ? randRange(-0.16, 0.16) : 0,
      ),
      slatLength = isBent ? width * 0.574 : width - railWidth * 2 + 0.004;
    addBox(slatMatrix, "paint", c % 3 === 0 ? 10198914 : 11842712, 0, 0, 0, slatLength, 0.059, 0.011);
    if (isBent)
      for (const side of [-1, 1])
        addBox(
          slatMatrix,
          "wood",
          12362359,
          slatLength * 0.5 + 0.023,
          side * 0.014,
          0,
          0.046 + nextRand() * 0.041,
          0.021,
          0.011,
        );
  }
  const handleX = width * 0.444;
  addBox(parentMatrix, "iron", ROOM_IRON_COLOR, handleX, height * 0.482, 0.027, 0.049, 0.119, 0.021);
  addRod(
    parentMatrix,
    "metal",
    11441761,
    [handleX, height * 0.494, 0.031],
    [handleX, height * 0.494, 0.076],
    0.014,
  );
  addRod(
    parentMatrix,
    "iron",
    10322277,
    [handleX, height * 0.494, 0.063],
    [handleX - 0.116, height * 0.494, 0.063],
    0.012,
  );
}
function addEnamelBasin(room, parentMatrix) {
  const { grid: addGrid, rod: addRod, range: randRange } = room,
    profile = [
      [0.082, 0.031, 0.346],
      [0.461, 0.121, 0.537],
      [0.788, 0.241, 0.753],
      [0.927, 0.461, 0.86],
      [0.984, 0.868, 0.911],
      [1, 0.949, 0.976],
      [0.989, 1, 1],
      [0.876, 1, 0.961],
      [0.851, 0.924, 0.862],
      [0.731, 0.479, 0.744],
      [0.589, 0.294, 0.533],
      [0.138, 0.186, 0.388],
    ],
    segments = 21,
    edgeJitter = Array.from(
      {
        length: segments + 1,
      },
      () => randRange(-0.087, 0.077),
    );
  addGrid(
    parentMatrix,
    "enamel",
    15261646,
    segments,
    profile.length - 1,
    (i, u, b, d) => {
      const [radiusFactor, heightFactor, shade] = profile[d],
        angle = ROOM_TAU * (0.036 + i * 0.802) + edgeJitter[b] * 0.467,
        rimScale = b > 17 || b < 2 ? 0.896 + edgeJitter[b] : 1;
      return [
        0.337 * radiusFactor * sin(angle) * rimScale,
        0.276 * heightFactor * rimScale,
        0.245 * radiusFactor * cos(angle),
        shade,
      ];
    },
    (i, u, b, d) => (b > 18 && d > 3 && d < 7) || (b === 1 && d > 5),
  );
  addRod(parentMatrix, "rust", 13479285, [0, -0.013, 0], [0, 0.052, 0], 0.047, 10);
  addRod(parentMatrix, "iron", 7493693, [0, 0.052, 0], [0, 0.056, 0], 0.031, 10);
  for (let i = -1; i <= 1; i++) addDrainBar(i);
  function addDrainBar(i) {
    room.box(parentMatrix, "iron", ROOM_IRON_COLOR, i * 0.014, 0.057, 0, 0.004, 0.002, 0.046);
  }
}
function populateChangingRoom(room) {
  const {
    root: rootMatrix,
    box: addBox,
    rod: addRod,
    pole: addPole,
    range: randRange,
    pick: randPick,
    obstacle: addObstacle,
  } = room;
  for (const [f, p, m, h, g, moundPeak, moundChunkCount] of [
    [6.446, -10.008, 0.098, 1.121, 0.752, 0.126, 31],
    [7.362, -9.957, -0.149, 1.413, 0.653, 0.103, 22],
    [8.796, -9.944, 0.153, 1.852, 0.714, 0.086, 29],
    [9.824, -9.402, 1.45, 1.716, 0.669, 0.183, 46],
    [9.478, -9.07, 0.42, 1.081, 0.94, 0.084, 29],
    [9.926, -7.118, 1.64, 1.826, 0.481, 0.071, 19],
    [9.906, -5.057, 1.562, 1.967, 0.561, 0.118, 32],
    [8.918, -4.413, 0.024, 1.708, 0.791, 0.11, 24],
    [6.393, -4.472, -1.322, 1.176, 0.731, 0.193, 32],
    [6.271, -5.462, 1.55, 1.073, 0.577, 0.106, 26],
    [6.207, -8.351, 1.632, 1.061, 0.61, 0.094, 19],
  ])
    addRoomRubbleMound(room, f, p, m, h, g, moundPeak, moundChunkCount, "bath");
  const basinMatrix = composeRoomTransform(rootMatrix, 9.643, 0.118, -9.199, -1.692, -0.908, -0.052);
  addEnamelBasin(room, basinMatrix);
  addEnamelBasin(room, composeRoomTransform(rootMatrix, 9.773, 0.369, -9.581, 0.72, 0.879, 0.543));
  const steelTableMatrix = composeRoomTransform(rootMatrix, 9.771, 0.054, -9.361, -1.361);
  addBox(steelTableMatrix, "steel", 8491651, 0, 0.052, 0, 0.861, 0.097, 0.72);
  for (const f of [-0.411, 0.411])
    addBox(steelTableMatrix, "iron", ROOM_IRON_COLOR, f, 0.149, 0, 0.026, 0.29, 0.71);
  addBox(steelTableMatrix, "rust", ROOM_RUST_COLOR, 0, 0.161, -0.354, 0.817, 0.239, 0.026);
  addObstacle(steelTableMatrix, 0.904, 0.817);
  for (const [f, p, m, h] of [
    [9.916, -8.467, 1.202, 0.647],
    [9.844, -8.397, 0.968, 0.812],
  ]) {
    const g = composeRoomTransform(rootMatrix, f, 0.059, p, h);
    addRod(g, "rust", 13473886, [-m, 0.026, 0], [0, 0.092, 0], 0.02, 8);
    addRod(g, "metal", 9798752, [-0.041, 0.09, 0], [0, 0.092, 0], 0.036, 6);
    addRod(g, "metal", 7561286, [-m, 0.027, 0], [-m + 0.052, 0.029, 0], 0.029, 6);
  }
  const doorMatrix = composeRoomTransform(rootMatrix, 6.388, 0.023, -4.837, 1.572, -0.258, 0.025);
  addLouveredDoor(room, doorMatrix, 0.764, 2.025, "wood3");
  addObstacle(composeRoomTransform(rootMatrix, 6.171, 0, -4.853, 1.572), 0.875, 0.641);
  for (let f = 0; f < 8; f++) {
    const p = composeRoomTransform(
      rootMatrix,
      randRange(6.221, 6.707),
      0.078 + f * 0.014,
      randRange(-5.664, -5.097),
      randRange(-1.6, -0.617),
      randRange(-0.241, 0.22),
      randRange(-0.056, 0.121),
    );
    addBox(
      p,
      "paint",
      randPick([8415570, 10065790, 12038032]),
      0,
      0,
      0,
      randRange(0.313, 0.641),
      0.019,
      0.054,
    );
  }
  addLaundryBin(room, rootMatrix, 9.619, -5.363, -1.73);
  addCrumpledCloth(room, rootMatrix, 9.685, 0.038, -4.703, 0.354, 0.636, 0.441, 0.241, "canvas");
  addCrumpledCloth(room, rootMatrix, 9.538, 0.049, -4.666, -0.689, 0.553, 0.413, 0.321, "stripe");
  addObstacle(composeRoomTransform(rootMatrix, 9.593, 0, -4.679), 0.537, 0.386);
  const bucketMatrix = composeRoomTransform(rootMatrix, 6.714, 0.139, -8.573, -2.323, ROOM_HALF_PI);
  addRoomBucket(room, bucketMatrix, 0.126, 0.284, 9213826, false);
  addCrumpledCloth(room, rootMatrix, 6.666, 0.018, -8.76, -0.117, 0.414, 0.43, 0.127, "poly");
  addCrumpledCloth(room, rootMatrix, 6.422, 0.062, -9.887, 0.592, 0.721, 0.562, 0.173, "terry");
  const drapeMatrix = composeRoomTransform(rootMatrix, 5.921, 0, -8.231, ROOM_HALF_PI);
  addRoomDrapedCloth(room, drapeMatrix, 0.432, 1.581, 2.688, 0.066, "stripe", 8742489, true);
  addObstacle(drapeMatrix, 0.54, 0.208, 0, 0.038);
  const duckboardMatrix = composeRoomTransform(rootMatrix, 7.263, 0.043, -9.463, 0.253);
  for (let f = 0; f < 5; f++) {
    if (f !== 2) addBox(duckboardMatrix, "wood", 7955790, 0, 0.009, (f - 2) * 0.082, 0.681, 0.019, 0.073);
  }
  for (const f of [-0.214, 0.214])
    addBox(duckboardMatrix, "wood", 9532501, f, -0.013, 0, 0.031, 0.034, 0.373);
  addPole(rootMatrix, "iron", 11770227, [6.892, 0.067, -10.172], [7.508, 0.089, -9.607], 0.021, 0.023);
  addPole(rootMatrix, "iron", 9995875, [7.765, 0.082, -9.617], [8.143, 0.029, -9.232], 0.027, 0.023);
  for (const [f, p, m, h, g] of [
    [8.319, -5.521, 1.572, 0.219, 1],
    [9.25, -8.644, 0.478, 0.176, 0],
    [7.834, -9.446, 0.387, 0.128, 3],
    [6.761, -8.021, -0.384, 0.167, 4],
    [8.123, -4.143, 0.421, 0.181, 5],
    [6.991, -5.273, 0.331, 0.181, 0],
  ])
    addCurledSheet(room, rootMatrix, f, 0.011, p, m, h, h * 1.268, "news" + g, 11049326);
  addGurney(room);
}
function addBookStack(room, parentMatrix, posX, posY, posZ, yaw, count, width = 0.238, thicknessScale = 1) {
  const { box: addBox, range: randRange, pick: randPick, face: addFace } = room,
    stackMatrix = composeRoomTransform(parentMatrix, posX, posY, posZ, yaw),
    depth = width * 1.299;
  let stackHeight = 0;
  for (let bookIndex = 0; bookIndex < count; bookIndex++) {
    const coverColor = randPick([4868929, 7689027, 6705217, 5730663, 6767416, 5002576]),
      bookMatrix = composeRoomTransform(
        stackMatrix,
        randRange(-0.041, 0.033),
        stackHeight,
        randRange(-0.019, 0.043),
        randRange(-0.27, 0.23),
      ),
      bookThickness = randRange(0.021, 0.071) * thicknessScale;
    addBox(
      bookMatrix,
      "paper",
      randPick([13282421, 12627342, 9995614]),
      0,
      bookThickness * 0.5,
      0,
      width,
      bookThickness,
      depth,
    );
    for (const coverY of [0.001, bookThickness + 0.002])
      addBox(bookMatrix, "fabric", coverColor, 0, coverY, 0, width + 0.011, 0.005, depth + 0.014);
    addBox(
      bookMatrix,
      "fabric",
      coverColor,
      0,
      bookThickness * 0.5,
      depth * 0.5 + 0.003,
      width + 0.013,
      bookThickness + 0.004,
      0.011,
    );
    addBox(
      bookMatrix,
      "paper",
      12954744,
      0.014,
      bookThickness * 0.5,
      depth * 0.5 + 0.009,
      width * 0.41,
      bookThickness * 0.651,
      0.002,
    );
    addFace(
      bookMatrix,
      "doc" + (bookIndex % 4),
      13221278,
      [
        [-width * 0.35, bookThickness + 0.005, -depth * 0.364],
        [-width * 0.35, bookThickness + 0.005, depth * 0.364],
        [width * 0.35, bookThickness + 0.005, depth * 0.364],
        [width * 0.35, bookThickness + 0.005, -depth * 0.364],
      ],
      1,
      1,
    );
    if (bookIndex === count - 1 && count > 1)
      addCurledSheet(
        room,
        bookMatrix,
        0.016,
        bookThickness + 0.006,
        -0.013,
        0.124,
        width * 0.81,
        depth * 0.81,
        "doc" + (bookIndex % 3),
        13484206,
        0.06,
      );
    stackHeight += bookThickness + 0.0042;
  }
  return stackHeight;
}
function addFileFolders(room, parentMatrix, width, rowLength, heightScale, count) {
  const { range: randRange, pick: randPick, box: addBox } = room;
  for (let index = 0; index < count; index++) {
    const offsetZ = (rowLength / count) * (index + 0.5) - rowLength * 0.5,
      matrix = composeRoomTransform(
        parentMatrix,
        randRange(-0.007, 0.007),
        0.021,
        offsetZ,
        0,
        0.097 + 0.031 * index,
      ),
      paperColor = randPick([10586202, 12038029, 12757109, 12893854, 8811095]),
      paperHeight = randRange(0.97, 1.214) * heightScale;
    addBox(
      matrix,
      "paper",
      paperColor,
      0,
      paperHeight * 0.5,
      0,
      width * 0.914,
      paperHeight,
      (rowLength / count) * 0.879,
    );
    addBox(
      matrix,
      "paper",
      15256995,
      width * 0.214 * ((index % 3) - 1),
      paperHeight + 0.008,
      0,
      width * 0.231,
      0.016,
      (rowLength / count) * 0.43,
    );
  }
}
function addTypewriter(ctx, parent, posX, posZ, yaw) {
  const { box: box, rod: rod, grid: grid } = ctx,
    typewriter = composeRoomTransform(parent, posX, 0.001, posZ, yaw);
  box(typewriter, "steel", 9934208, 0, 0.078, 0, 0.568, 0.146, 0.389);
  box(typewriter, "plastic", 5722954, 0, 0.127, 0, 0.553, 0.027, 0.401);
  box(typewriter, "paint", 12104593, 0, 0.179, -0.109, 0.567, 0.091, 0.165);
  box(typewriter, "plastic", 3354403, 0, 0.156, 0.016, 0.511, 0.047, 0.124);
  rod(typewriter, "plastic", 2302493, [-0.277, 0.212, 0.031], [0.301, 0.212, 0.031], 0.031, 9);
  rod(typewriter, "plastic", 10191182, [0.281, 0.212, 0.031], [0.318, 0.212, 0.031], 0.043, 9);
  rod(typewriter, "metal", 9206879, [-0.267, 0.237, 0.062], [0.266, 0.237, 0.062], 0.008);
  for (const c of [-1, 1]) {
    box(typewriter, "paint", 13021839, c * 0.254, 0.179, 0.079, 0.062, 0.105, 0.237);
    box(typewriter, "iron", 7563351, c * 0.221, 0.207, 0.133, 0.029, 0.041, 0.086);
    box(typewriter, "plastic", 4798507, c * 0.184, 0.192, 0.117, 0.009, 0.041, 0.097);
    for (const f of [-0.138, 0.144])
      box(typewriter, "plastic", 4407090, c * 0.228, 0.007, f, 0.052, 0.013, 0.043);
  }
  const keyDeck = composeRoomTransform(typewriter, 0, 0.221, -0.13, 0, 0.213);
  box(keyDeck, "paint", 11051145, 0, 0.021, -0.08, 0.479, 0.03, 0.203);
  for (let c = 0; c < 17; c++)
    box(keyDeck, "plastic", 6446671, (c - 8) * 0.026, 0.037, -0.106, 0.013, 0.003, 0.057);
  for (let c = 0; c < 4; c++)
    box(
      typewriter,
      "plastic",
      c === 1 ? 8799546 : 7562579,
      0.259,
      0.236,
      0.043 + c * 0.034,
      0.026,
      0.008,
      0.024,
    );
  box(typewriter, "steel", 13023910, 0, 0.154, 0.181, 0.482, 0.038, 0.036);
  const paperPath = [
    [0.035, 0.244],
    [0.087, 0.251],
    [0.149, 0.243],
    [0.224, 0.216],
    [0.267, 0.167],
    [0.303, 0.082],
    [0.347, 0.045],
    [0.442, 0.028],
    [0.571, 0.012],
    [0.501, 0.011],
    [0.426, 0.032],
    [0.36, 0.063],
    [0.323, 0.099],
    [0.417, 0.109],
    [0.542, 0.078],
    [0.678, 0.03],
    [0.721, 0.021],
    [0.779, 0.026],
    [0.842, 0.019],
  ];
  function pagePoint(c, f) {
    const [p, m] = paperPath[c],
      h = c / (paperPath.length - 1);
    return [
      (f - 0.5) * 0.261 + 0.017 * h * sin(c * 0.54) + 0.081 * h,
      m + 0.006 * sin(7 * f + c * 0.711) + 0.007 * f * h,
      p - 0.037 * h * f,
    ];
  }
  for (let c = 0; c < 3; c++) {
    grid(typewriter, "doc" + c, 4, 6, (f, p, m, h) => pagePoint(c * 6 + h, f));
    for (const f of [0.028, 0.971])
      for (let p = 0; p < 6; p++) {
        const m = c * 6 + p,
          h = pagePoint(m, f),
          g = pagePoint(m + 1, f),
          [y, k, z] = h.map((w, v) => w + (g[v] - w) * 0.528);
        box(typewriter, "paper", 5456682, y, k + 0.002, z, 0.004, 0.002, 0.004);
      }
  }
  const ribbonPoints = [
    [0.049, 0.101, -0.169],
    [0.122, 0.027, -0.292],
    [0.242, 0.011, -0.311],
    [0.382, 0.01, -0.188],
    [0.402, 0.009, 0.003],
    [0.471, 0.011, 0.097],
    [0.548, 0.012, 0.066],
    [0.559, 0.009, -0.128],
  ];
  for (let c = 1; c < ribbonPoints.length; c++)
    rod(typewriter, "plastic", 4143408, ribbonPoints[c - 1], ribbonPoints[c], 0.006, 5, false);
  box(typewriter, "plastic", 3552048, 0.557, 0.019, -0.154, 0.039, 0.037, 0.062);
}
function scatterRoomPaperSheets(
  ctx,
  parent,
  posX,
  posZ,
  yaw,
  areaWidth,
  areaDepth,
  count,
  kind = "doc",
  baseY = 0.004,
) {
  const { rand: rand, range: range, pick: pick } = ctx,
    pileRoot = composeRoomTransform(parent, posX, baseY, posZ, yaw);
  for (let f = 0; f < count; f++) {
    const sheetWidth = range(0.089, 0.223),
      sheetLength = sheetWidth * range(1.069, 1.46),
      offsetX = (rand() + rand() - 1) * (areaWidth * 0.5 - sheetLength * 0.6),
      offsetZ = (rand() + rand() - 1) * (areaDepth * 0.5 - sheetLength * 0.6),
      paperColor = pick([13354156, 14929564, 11909029, 12630167, 14142380]),
      faceKey =
        kind === "proof"
          ? "proof" + floor(rand() * 4)
          : kind === "doc"
            ? "doc" + floor(rand() * 5)
            : "news" + floor(rand() * 6);
    addCurledSheet(
      ctx,
      pileRoot,
      offsetX,
      74e-5 * f,
      offsetZ,
      range(-PI, PI),
      sheetWidth,
      sheetLength,
      faceKey,
      paperColor,
      range(0.006, 0.078),
    );
  }
}
function buildAccountingRoom(ctx) {
  const { root: root, box: box, rod: rod, range: range, pick: pick, obstacle: obstacle } = ctx;
  for (const [h, g, y, k, z, w, v] of [
    [6.417, -2.945, 0.042, 0.974, 0.66, 0.119, 36],
    [6.25, -2.358, 1.602, 1.634, 0.428, 0.079, 18],
    [7.017, -2.971, -0.173, 1.063, 0.469, 0.074, 14],
    [9.141, -2.977, 0.054, 1.732, 0.577, 0.069, 21],
    [9.965, -1.092, 1.539, 1.375, 0.463, 0.144, 29],
    [9.931, 0.468, 1.51, 1.479, 0.528, 0.084, 29],
    [9.547, 1.822, 0.234, 0.986, 0.656, 0.077, 18],
    [8.674, 2.52, 1.722, 1.021, 0.577, 0.106, 26],
    [6.669, 2.883, 0.223, 1.152, 0.531, 0.128, 22],
    [6.322, 1.353, 1.296, 0.866, 0.518, 0.051, 21],
  ])
    addRoomRubbleMound(ctx, h, g, y, k, z, w, v, "office");
  const deskA = addCardboardBox(ctx, root, 6.273, 0.041, -2.748, 1.46, 0.577, 0.538, 0.336, false);
  obstacle(deskA, 0.586, 0.547);
  const deskDrawer = addCardboardBox(
    ctx,
    deskA,
    0.012,
    0.345,
    -0.035,
    0.112,
    0.519,
    0.442,
    0.316,
    true,
    true,
  );
  addFileFolders(ctx, deskDrawer, 0.49, 0.418, 0.289, 9);
  const ledgerTable = composeRoomTransform(root, 6.432, 0, -2.245, 0.071);
  obstacle(ledgerTable, 0.522, 0.407);
  const stackHeight = addBookStack(ctx, ledgerTable, 0, 0.001, 0, -0.131, 6);
  addBookStack(ctx, ledgerTable, 0.039, stackHeight + 0.003, 0.038, 0.343, 4, 0.258);
  addBookStack(ctx, root, 6.75, 0.026, -2.467, -0.731, 3);
  addBookStack(ctx, root, 6.824, 0.007, -2.013, 1.531, 2, 0.232);
  addTypewriter(ctx, root, 6.329, -1.528, 1.58);
  const deskB = addCardboardBox(ctx, root, 6.662, 0.046, 2.807, -0.473, 0.479, 0.421, 0.289, false);
  obstacle(deskB, 0.528, 0.479);
  addCardboardBox(ctx, deskB, -0.027, 0.297, 0.009, 0.093, 0.438, 0.388, 0.303, false);
  addBookStack(ctx, deskB, 0.024, 0.611, 0.024, 0.382, 3, 0.233);
  addBookStack(ctx, root, 6.977, 0.038, 2.341, 0.17, 4, 0.24, 0.836);
  addBookStack(ctx, root, 6.711, 0.017, 1.975, -0.518, 3, 0.203);
  const openBinder = composeRoomTransform(root, 6.658, 0.051, 1.466, 0.47);
  box(openBinder, "fabric", 8740929, 0, 0, 0, 0.479, 0.016, 0.344);
  box(openBinder, "paper", 13748123, 0.121, 0.023, 0, 0.221, 0.038, 0.311);
  for (let h = 0; h < 3; h++) {
    const g = (h - 1) * 0.067;
    rod(openBinder, "metal", 10914381, [-0.046, 0.023, g], [0.053, 0.052, g], 0.004, 5);
  }
  addCurledSheet(ctx, openBinder, 0.111, 0.044, 0.002, 0.071, 0.203, 0.273, "doc2");
  const filingCabinet = composeRoomTransform(root, 9.685, 0.018, 0.343, -1.139);
  obstacle(filingCabinet, 0.572, 0.643);
  box(filingCabinet, "steel", 8228737, 0, 0.022, 0, 0.481, 0.042, 0.428);
  for (const h of [-1, 1]) {
    box(filingCabinet, "steel", 7572340, 0, 0.292, h * 0.202, 0.457, 0.551, 0.023);
    box(filingCabinet, "iron", ROOM_IRON_COLOR, h * 0.215, 0.293, 0, 0.026, 0.527, 0.398);
    box(filingCabinet, "iron", 9795415, 0, 0.573, h * 0.204, 0.486, 0.032, 0.031);
  }
  for (let h = 0; h < 4; h++)
    box(filingCabinet, "iron", 9799796, 0, 0.123 + 0.123 * h, 0.22, 0.331, 0.012, 0.011);
  addFileFolders(ctx, composeRoomTransform(filingCabinet, 0, 0.341, 0), 0.424, 0.382, 0.287, 11);
  const cabinetDrawer = composeRoomTransform(filingCabinet, -0.009, 0.503, 0.163, 0.187, 0.873);
  box(cabinetDrawer, "steel", 11052698, 0, 0.037, 0.219, 0.463, 0.031, 0.436);
  box(cabinetDrawer, "iron", ROOM_IRON_COLOR, 0, 0.079, 0.415, 0.138, 0.016, 0.035);
  addBookStack(ctx, root, 9.439, 0.019, -0.227, 0.722, 4, 0.221);
  addBookStack(ctx, root, 9.328, 0.027, 1.666, -1.738, 5, 0.248);
  addBookStack(ctx, root, 9.059, 0.028, 1.819, 0.917, 1, 0.247);
  addBookStack(ctx, root, 8.243, 0.012, 2.393, 0.328, 4, 0.244);
  addBookStack(ctx, root, 8.885, 0.025, -1.989, 0.169, 2, 0.194);
  const lowCarton = addCardboardBox(ctx, root, 8.433, 0.016, -2.942, -0.884, 0.514, 0.454, 0.317, false);
  obstacle(lowCarton, 0.537, 0.504);
  const keyboard = composeRoomTransform(root, 8.531, 0.015, 0.327, -0.54);
  box(keyboard, "plastic", 10853497, 0, 0.013, 0, 0.427, 0.026, 0.139);
  box(keyboard, "plastic", 4802105, 0.019, 0.027, 0.004, 0.349, 0.004, 0.118);
  for (let h = 0; h < 36; h++) {
    const g = h % 7 === 0 || h > 23,
      y = g ? range(-0.312, 0.243) : ((h % 12) - 5.5) * 0.021,
      k = g ? range(0.115, 0.388) : -0.036 + floor(h / 12) * 0.022,
      z = composeRoomTransform(keyboard, y, g ? -0.008 : 0.034, k, g ? range(-PI, PI) : 0);
    box(z, "plastic", pick([10720377, 12037006, 8481101]), 0, 0, 0, 0.018, 0.012, 0.018);
  }
  for (const [h, g, y, k, z, w] of [
    [6.721, -1.994, 0.119, 1.396, 1.484, 20],
    [7.176, -2.53, -0.351, 1.123, 0.932, 9],
    [9.448, -0.228, -0.264, 1.219, 1.04, 18],
    [8.975, 1.368, 0.57, 1.895, 1.277, 18],
    [8.687, 2.307, -0.142, 0.912, 0.953, 7],
    [6.799, 1.214, 0.139, 1.627, 0.789, 17],
    [6.958, 2.503, 0.591, 1.092, 0.916, 11],
    [7.65, 0.523, -0.132, 1.327, 0.946, 12],
    [7.736, -0.443, 0.561, 0.752, 0.967, 6],
  ])
    scatterRoomPaperSheets(ctx, root, h, g, y, k, z, w);
  addWireWastebasket(ctx);
}
function addWoodChair(ctx, parent, isBroken = false) {
  const { box: box, rod: rod, pole: pole, range: range, pick: pick } = ctx,
    woodColor = pick([8937793, 8414020, 9728844]),
    woodMaterial = pick(["wood", "paint"]);
  for (const b of [-1, 1]) {
    const d = b * 0.175;
    for (const f of [-1, 1]) {
      const p = isBroken && b > 0 && f > 0,
        m = composeRoomTransform(parent, d, 0.412, f * 0.166, 0, -f * 0.063, b * 0.042),
        h = p ? 0.218 : 0.411;
      box(m, woodMaterial, woodColor, 0, -h * 0.5, 0, 0.035, h, 0.038);
      if (p)
        for (let g = 0; g < 5; g++) {
          const y = range(0.004, 0.064);
          box(m, "wood", ROOM_WOOD_COLOR, (g - 2) * 0.007, -h - y * 0.5, 0, 0.0056, y, 0.033);
        }
      else box(m, "iron", 8939590, 0, -0.396, 0, 0.039, 0.032, 0.042);
    }
    const c = composeRoomTransform(parent, d, 0.416, -0.167, 0, -0.159);
    box(c, woodMaterial, woodColor, 0, 0.194, 0, 0.038, 0.417, 0.038);
    box(parent, "wood", woodColor, 0, 0.383, 0.169 * b, 0.334, 0.059, 0.022);
    box(parent, "wood", woodColor, d, 0.379, 0, 0.032, 0.068, 0.328);
    if (!(isBroken && b > 0)) rod(parent, "wood", 9862999, [d, 0.157, -0.189], [d, 0.157, 0.183], 0.011);
    for (const f of [0.037, 0.256, 0.373]) rod(c, "iron", 9995103, [0, f, 0.009], [0, f, 0.027], 0.006);
  }
  for (const b of [0.156, 0.318])
    rod(parent, "wood", 8546121, [-0.186, b, -0.177], [0.186, b, -0.177], 0.012, 7);
  const backTilt = composeRoomTransform(parent, 0, 0.416, -0.167, 0, -0.159);
  for (const b of [0.254, 0.368])
    if (isBroken && b < 0.301) {
      const d = composeRoomTransform(backTilt, -0.182, b, 0, 0, 0, -0.227);
      box(d, woodMaterial, woodColor, 0.098, 0, 0.007, 0.211, 0.062, 0.025);
      for (let c = 0; c < 5; c++)
        box(
          d,
          "wood",
          ROOM_WOOD_COLOR,
          0.196 + range(0.009, 0.032),
          (c - 2) * 0.012,
          0.007,
          0.051,
          0.011,
          0.021,
        );
    } else
      for (let d = 0; d < 4; d++) {
        const c = (f) => [(f - 2) * 0.092, b, -0.016 + 0.004 * (f - 2) ** 2];
        pole(backTilt, woodMaterial, woodColor, c(d), c(d + 1), 0.027, 0.073);
      }
  for (let b = 0; b < 4; b++) {
    if (b === 1 && isBroken) continue;
    const d = composeRoomTransform(parent, 0, 0.423, (b - 1.5) * 0.108, 0, range(-0.041, 0.033));
    box(d, "wood", b === 3 ? 11044962 : woodColor, 0, 0, 0, 0.442, 0.029, 0.103);
    for (const c of [-1, 1]) rod(d, "iron", 6311479, [c * 0.18, 0.011, 0], [c * 0.18, 0.017, 0], 0.005, 5);
  }
}
function addPaintbrush(ctx, parent, posX, posY, posZ, yaw, pitch, roll, length) {
  const brush = composeRoomTransform(parent, posX, posY, posZ, yaw, pitch, roll),
    { rod: rod, box: box, pick: pick } = ctx,
    handleColor = pick([9531715, 7887175, 10042414, 4481621, 11372373]),
    bristleColor = pick([2433822, 3419429, 8011052, 6309936]);
  rod(brush, "wood", handleColor, [0, 0, 0], [0, length * 0.746, 0], 0.006, 5);
  box(brush, "metal", 9340527, 0, length * 0.78, 0, 0.023, length * 0.152, 0.017);
  box(brush, "fabric", bristleColor, 0, length * 0.909, 0, 0.026, length * 0.136, 0.014);
  box(brush, "fabric", bristleColor, -0.004, length * 0.977, 0, 0.014, length * 0.046, 0.011);
}
function addPaperRoll(ctx, parent, length, radius, material) {
  const { grid: grid, rod: rod, range: range } = ctx,
    skew = range(-0.022, 0.031);
  grid(
    parent,
    material,
    material === "paper" ? 12359535 : 14273704,
    21,
    3,
    (u, b) => {
      const d = ROOM_TAU * (u * 1.479 + 0.158 + skew * b),
        c = radius * (0.786 + 0.214 * u + 0.142 * u ** 15);
      return [sin(d) * c, length * b + 0.005 * sin(15 * u) * b, c * cos(d), 0.733 + 0.249 * u];
    },
    null,
    radius * ROOM_TAU * 1.479,
    length,
  );
  grid(
    parent,
    "paper",
    9729111,
    12,
    3,
    (u, b) => {
      const d = ROOM_TAU * (1 - u);
      return [sin(d) * 0.719 * radius, length * b, 0.719 * radius * cos(d), 0.211 + 0.613 * abs(2 * b - 1)];
    },
    null,
    radius * ROOM_TAU,
    length,
  );
  rod(parent, "paper", 4536612, [0, length * 0.202, 0], [0, length * 0.691, 0], 0.718 * radius, 9);
  for (const u of [0, 1])
    grid(
      parent,
      "paper",
      11572844,
      14,
      1,
      (b, d) => {
        const c = ROOM_TAU * (u ? b : 1 - b),
          f = (0.922 - 0.223 * d) * radius;
        return [sin(c) * f, u * length, f * cos(c), 0.99 - 0.546 * d];
      },
      null,
      radius * ROOM_TAU,
      0.029,
    );
  if (length > 0.539)
    grid(
      parent,
      "fabric",
      8414009,
      14,
      1,
      (u, b) => [
        1.033 * radius * sin(ROOM_TAU * u),
        length * 0.529 + b * 0.019,
        1.033 * radius * cos(ROOM_TAU * u),
      ],
      null,
      radius * ROOM_TAU,
      0.019,
    );
}
function addEasel(ctx, easel) {
  const { pole: pole, box: box, rod: rod } = ctx;
  for (const x of [-1, 1]) {
    pole(easel, "wood", 12424297, [x * 0.31, 0.009, 0.058], [x * 0.054, 1.601, -0.156], 0.042, 0.054);
    rod(easel, "iron", 7100994, [x * 0.112, 1.255, -0.142], [x * 0.112, 1.255, -0.067], 0.011);
  }
  box(easel, "wood", 10716001, 0, 1.249, -0.109, 0.32, 0.053, 0.04);
  box(easel, "wood", 11372377, 0, 0.47, 0.031, 0.684, 0.068, 0.125);
  box(easel, "wood", 12556910, 0, 0.523, 0.092, 0.691, 0.057, 0.024);
  const mast = composeRoomTransform(easel, 0, 0.481, 0, 0, -0.133);
  box(mast, "wood", 12162404, 0, 0.706, 0, 0.073, 1.41, 0.054);
  pole(easel, "wood", 9860434, [0.103, 0.011, -0.428], [0, 1.332, -0.129], 0.058, 0.061);
  box(mast, "iron", 9602408, 0, 0.921, 0.051, 0.192, 0.052, 0.084);
  rod(mast, "metal", 10785639, [0, 0.926, 0.06], [0, 0.926, 0.127], 0.017, 8);
  for (const x of [0.457, 0.758, 1.116]) rod(mast, "iron", 5654067, [0, x, 0.021], [0, x, 0.035], 0.007);
  const frame = composeRoomTransform(mast, -0.022, 0.022, 0.054, 0, 0.007, 0.017);
  for (const x of [-1, 1]) {
    box(frame, "wood", 11964522, 0.319 * x, 0.43, 0, 0.033, 0.856, 0.023);
    box(frame, "wood", 12162676, 0, 0.43 + 0.413 * x, 0, 0.609, 0.026, 0.023);
  }
  ctx.grid(
    frame,
    "proof1",
    11247496,
    13,
    16,
    (x, r) => {
      const i = sin(x * 18 + r * 6) + 0.42 * cos(r * 22 - x * 3),
        u = max(0, 1 - abs(x - 0.743) * 6.31) * max(0, 1 - r * 1.97);
      return [
        (x - 0.5) * 0.652 + 0.054 * u,
        0.854 * r + 0.081 * u,
        0.015 + 0.004 * i + 0.161 * u,
        0.948 + 0.045 * i,
      ];
    },
    (x, r, i, u) => (i === 9 && u < 7) || (i === 12 && u < 4) || (u === 1 && i > 8 && i < 12),
  );
  addPaintbrush(ctx, easel, 0.169, 0.526, 0.054, 0, -0.183, 1.611, 0.311);
}
function buildPrintingRoom(ctx) {
  const { root: root, box: box, rod: rod, pick: pick, range: range, obstacle: obstacle } = ctx;
  for (const [p, m, h, g, y, k, z] of [
    [6.377, 4.104, -0.055, 0.905, 0.647, 0.077, 26],
    [6.149, 5.336, 1.668, 1.272, 0.461, 0.106, 26],
    [6.908, 5.254, 0.72, 0.911, 0.564, 0.056, 14],
    [8.948, 4.076, 0.042, 1.383, 0.611, 0.128, 37],
    [9.926, 4.746, 1.594, 1.606, 0.466, 0.174, 41],
    [9.978, 6.213, 1.682, 1.169, 0.43, 0.127, 21],
    [9.745, 7.559, 1.503, 2.127, 0.799, 0.064, 42],
    [9.87, 9.813, 1.491, 1.104, 0.707, 0.116, 33],
    [8.178, 10.119, -0.087, 1.733, 0.449, 0.101, 24],
    [6.286, 9.474, 1.509, 1.73, 0.597, 0.078, 33],
    [6.319, 8.489, 0.489, 0.821, 0.467, 0.122, 19],
    [8.689, 6.166, -0.361, 1.446, 0.573, 0.071, 27],
    [6.429, 5.673, 0.164, 0.726, 0.459, 0.084, 21],
  ])
    addRoomRubbleMound(ctx, p, m, h, g, y, k, z, "studio");
  const easelRoot = composeRoomTransform(root, 6.68, 0.005, 8.435, 1.351);
  addEasel(ctx, easelRoot);
  obstacle(easelRoot, 0.741, 0.521, 0, -0.139);
  const jarRoot = composeRoomTransform(root, 6.859, 0.003, 8.857, 0.496);
  addRoomBucket(ctx, jarRoot, 0.131, 0.26, 9735029);
  for (let p = 0; p < 9; p++) {
    const m = (ROOM_TAU * p) / 9;
    addPaintbrush(
      ctx,
      jarRoot,
      sin(m) * 0.026,
      0.028,
      cos(m) * 0.024,
      m,
      range(0.07, 0.43),
      range(-0.16, 0.11),
      range(0.341, 0.524),
    );
  }
  obstacle(jarRoot, 0.303, 0.277);
  addCrumpledCloth(ctx, root, 7.041, 0.013, 8.768, -0.41, 0.462, 0.43, 0.111, "denim");
  addPaintbrush(ctx, root, 6.853, 0.018, 8.098, 1.627, 0.093, -1.571, 0.368);
  addPaintbrush(ctx, root, 6.931, 0.029, 8.213, 1.017, 0.271, -1.571, 0.311);
  const chairRoot = composeRoomTransform(root, 9.584, 0.224, 6.354, 0.248);
  addWoodChair(ctx, composeRoomTransform(chairRoot, 0, 0, 0, 0, 0, ROOM_HALF_PI), true);
  obstacle(chairRoot, 0.877, 0.513, -0.432, -0.015);
  addCrumpledCloth(ctx, root, 9.496, 0.014, 6.411, 0.912, 0.581, 0.457, 0.183, "poly");
  addCrumpledCloth(ctx, root, 9.26, 0.072, 6.516, 0.514, 0.526, 0.549, 0.142, "canvas");
  const chestRoot = composeRoomTransform(root, 9.648, 0.272, 7.738, -1.788),
    chestBody = addRoomWoodenCrate(ctx, chestRoot, 0, 0, 0, 0, 0.754, 0.531, 0.491, 1, ROOM_HALF_PI);
  obstacle(chestRoot, 0.765, 0.519, 0, 0.244);
  for (let p = 0; p < 5; p++) {
    const m = composeRoomTransform(
      chestBody,
      range(-0.114, 0.061),
      0.071,
      (p - 2) * 0.056,
      0,
      range(0.166, 0.179),
      range(-0.152, 0.184),
    );
    box(m, "paper", p % 2 ? 10718564 : 12759433, 0, 0.383, 0, 0.384, 0.769, 0.049);
    ctx.face(
      m,
      "proof" + (p % 4),
      12627331,
      [
        [0.169, 0.071, -0.025],
        [-0.169, 0.071, -0.025],
        [-0.169, 0.719, -0.025],
        [0.169, 0.719, -0.025],
      ],
      1,
      1,
    );
  }
  addCrumpledCloth(ctx, root, 9.267, 0.034, 8.01, 0.248, 0.412, 0.616, 0.218, "terry");
  for (const [p, m, h, g, y, k, z] of [
    [9.351, 6.968, -1.391, "proof3", 0.047, 0.762, 0.049],
    [9.554, 6.871, -1.626, "paper", 0.083, 0.69, 0.082],
    [9.522, 7.145, -1.739, "proof2", 0.051, 0.674, 0.143],
    [9.664, 8.728, -0.664, "proof1", 0.049, 0.921, 0.056],
    [9.687, 8.602, -0.73, "paper", 0.037, 0.769, 0.041],
    [6.482, 5.838, 0.968, "proof0", 0.056, 0.636, 0.073],
    [6.481, 5.745, 0.741, "paper", 0.042, 0.544, 0.088],
  ])
    addPaperRoll(ctx, composeRoomTransform(root, p, z, m, h, ROOM_HALF_PI), k, y, g);
  const chestB = addRoomWoodenCrate(ctx, root, 9.723, 0.008, 9.822, -1.37, 0.739, 0.493, 0.393);
  obstacle(chestB, 0.776, 0.521);
  for (let p = 0; p < 6; p++)
    addPaperRoll(
      ctx,
      composeRoomTransform(
        chestB,
        (p - 2.5) * 0.101,
        0.031,
        0.062 * ((p % 3) - 1),
        0,
        range(-0.09, 0.21),
        range(-0.149, 0.169),
      ),
      range(0.551, 1.028),
      range(0.031, 0.054),
      pick(["paper", "proof3", "proof0"]),
    );
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(chestB, -0.121, 0, 0.247),
    0.361,
    0.463,
    0.399,
    0.018,
    "denim",
    7826265,
    true,
  );
  const carton = addCardboardBox(ctx, root, 9.762, 0.029, 4.267, 0.047, 0.571, 0.493, 0.332, true);
  obstacle(carton, 0.619, 0.549);
  addCrumpledCloth(ctx, carton, 0.025, 0.113, 0.053, 0.092, 0.464, 0.382, 0.334, "poly");
  addCrumpledCloth(ctx, carton, -0.042, 0.256, 0.04, -0.042, 0.44, 0.397, 0.287, "canvas");
  const bucketRoot = composeRoomTransform(root, 6.208, 0.058, 4.181, 0.242);
  addRoomBucket(ctx, bucketRoot, 0.139, 0.28, ROOM_IRON_COLOR);
  obstacle(bucketRoot, 0.293, 0.276);
  addRoomBucket(
    ctx,
    composeRoomTransform(root, 6.633, 0.131, 4.372, -2.564, ROOM_HALF_PI),
    0.104,
    0.18,
    11241318,
    false,
  );
  addCrumpledCloth(ctx, root, 6.256, 0.098, 5.643, -0.52, 0.411, 0.489, 0.132, "quilt");
  for (const [p, m, h] of [
    [6.818, 5.613, -1.916],
    [8.576, 6.322, -1.878],
    [9.727, 8.568, 0.252],
    [8.679, 7.784, 0.663],
  ]) {
    const g = composeRoomTransform(root, p, 0.071, m, h, ROOM_HALF_PI);
    addRoomBucket(ctx, g, 0.067, 0.137, pick([9008978, 8688776, 8479814]), false);
    rod(g, "plastic", 4270626, [0, 0.018, 0], [0, 0.029, 0], 0.053, 9);
  }
  for (const [p, m, h, g, y, k] of [
    [8.856, 7.516, 0.422, 1.451, 1.188, 10],
    [8.646, 6.364, -0.667, 1.552, 0.911, 8],
    [9.314, 8.373, -0.27, 1.212, 0.971, 12],
    [7.087, 8.139, 0.083, 1.555, 0.93, 6],
    [6.533, 5.919, -1.614, 1.17, 0.92, 9],
    [7.349, 5.263, 0.084, 1.063, 0.82, 4],
  ])
    scatterRoomPaperSheets(ctx, root, p, m, h, g, y, k, "proof");
  for (const [p, m, h, g, y] of [
    [8.673, 7.321, 0.9, 0.366, 0],
    [8.924, 7.498, 0.566, 0.358, 2],
    [7.187, 8.046, -1.196, 0.341, 3],
    [6.727, 5.708, 0.613, 0.403, 1],
  ])
    addCurledSheet(ctx, root, p, 0.018, m, h, g, g * 1.706, "proof" + y, 11116159, 0.102);
}
function addPlankStack(ctx, parent, length, width, height, count) {
  const { range: range, pick: pick, box: box, rod: rod } = ctx;
  for (let u = 0; u < count; u++) {
    const plankLength = length * range(0.518, 0.961),
      plankWidth = range(0.047, 0.112),
      plankThickness = range(0.019, 0.046),
      lowY = (u / count) * height * range(0.126, 0.478),
      highY = ((u + 0.47) / count) * height,
      yaw = range(-0.241, 0.224),
      plank = composeRoomTransform(
        parent,
        range(-1, 1) * (length - plankLength) * 0.411,
        (lowY + highY) * 0.5 + plankThickness * 0.5,
        range(-0.36, 0.346) * width,
        yaw,
        range(-0.139, 0.152),
        atan2(highY - lowY, plankLength),
      ),
      plankColor = pick([9007178, 12032623, 9600086, 9016456, 10986893]);
    box(
      plank,
      pick(["wood", "paint"]),
      plankColor,
      -0.042,
      0,
      0,
      plankLength - 0.084,
      plankThickness,
      plankWidth,
    );
    if (u % 3 === 0) {
      const k = -plankLength * 0.5 + 0.059;
      rod(plank, "rust", ROOM_RUST_COLOR, [k, 0.003, 0], [k - 0.014, 0.055, 0.003], 0.003, 5);
    }
    const slatCount = 3 + (u % 3);
    for (let k = 0; k < slatCount; k++) {
      const z = range(0.011, 0.134),
        w = ((k + 0.5) / slatCount - 0.5) * plankWidth;
      box(
        plank,
        "wood",
        k % 2 ? 10717800 : plankColor,
        plankLength * 0.5 - 0.084 + z * 0.5,
        0,
        w,
        z,
        plankThickness * 0.976,
        (plankWidth / slatCount) * 0.969,
      );
    }
  }
}
function addLadder(ctx, parent, height, hasBrokenRung = true) {
  const { rod: rod, box: box } = ctx;
  for (const l of [-1, 1]) {
    const x = l * 0.233;
    box(parent, "wood2", 13745043, x, height * 0.5, 0, 0.054, height, 0.076);
    for (const r of [0.05, height - 0.05]) box(parent, "iron", ROOM_IRON_COLOR, x, r, 0, 0.057, 0.068, 0.08);
    box(parent, "rust", ROOM_RUST_COLOR, x, 0.337, 0, 0.057, 0.163, 0.077);
  }
  for (let l = 0; l < height / 0.273 - 1; l++) {
    const x = 0.274 * (l + 1);
    if (l === 2 && hasBrokenRung) {
      const r = composeRoomTransform(parent, -0.234, x, 0, 0, 0, -0.309);
      box(r, "wood", 12034945, 0.146, 0, 0, 0.289, 0.033, 0.072);
      for (let i = 0; i < 4; i++)
        box(r, "wood", ROOM_WOOD_COLOR, 0.303, 0, (i - 1.5) * 0.017, ctx.range(0.046, 0.133), 0.032, 0.016);
    } else rod(parent, l % 3 ? "wood" : "paint", 12034938, [-0.246, x, 0], [0.246, x, 0], 0.023, 8);
    for (const r of [-1, 1]) {
      const i = r * 0.233;
      rod(parent, "iron", 9466451, [i, x, 0], [r * 0.263, x, 0], 0.013);
    }
  }
}
function addRopeCoil(ctx, parent, radius, baseY, turns) {
  const { rod: rod, range: range } = ctx;
  let prevPoint;
  const segmentsPerTurn = 19;
  for (let i = 0; i <= turns * segmentsPerTurn; i++) {
    const u = (ROOM_TAU * i) / segmentsPerTurn,
      b = radius * (0.976 + 0.076 * cos(u * 3) + 0.133 * sin(u * 1.241)) + 0.005 * sin(u * 3.09),
      d = [
        cos(u) * b,
        baseY + (0.014 * i) / segmentsPerTurn + 0.0047 * cos(u * 2.369),
        sin(u) * b * 0.734 + 0.015 * cos(u * 0.122),
      ];
    if (prevPoint) rod(parent, "fabric", 11966564, prevPoint, d, 0.009, 5, false);
    prevPoint = d;
  }
  for (const [i, u] of [
    [radius * 1.17, 0.094],
    [radius * 0.845, 0.157],
    [radius * 0.933, 0.277],
    [radius * 1.63, 0.297],
    [radius * 1.87, 0.431],
  ]) {
    const b = [i, 0.012 + range(0, 0.007), u];
    rod(parent, "fabric", 10784610, prevPoint, b, 0.009, 5, false);
    prevPoint = b;
  }
}
function buildLandingRoom(ctx) {
  const { root: root, box: box, rod: rod, obstacle: obstacle } = ctx;
  for (const [p, m, h, g, y, k, z] of [
    [2.209, 17.119, 0.032, 1.688, 0.656, 0.137, 32],
    [3.482, 17.098, -0.098, 1.847, 0.574, 0.142, 26],
    [4.579, 17.191, -0.052, 1.244, 0.46, 0.097, 23],
    [5.18, 16.79, 1.52, 1.118, 0.49, 0.148, 22],
    [3.076, 15.251, 1.535, 1.636, 0.683, 0.084, 29],
    [2.893, 13.701, 1.438, 1.362, 0.617, 0.062, 19],
    [3.018, 11.667, 1.568, 2.218, 0.759, 0.176, 44],
    [3.129, 9.376, 1.542, 1.367, 0.513, 0.067, 21],
    [4.235, 7.573, 0.017, 1.723, 0.726, 0.098, 23],
    [5.006, 7.799, 1.33, 1.114, 0.602, 0.149, 31],
    [1.71, 14.921, 1.576, 1.737, 0.648, 0.071, 23],
    [1.645, 11.24, 1.512, 1.844, 0.568, 0.11, 17],
    [1.687, 9.159, 1.427, 1.873, 0.643, 0.076, 26],
  ])
    addRoomRubbleMound(ctx, p, m, h, g, y, k, z);
  const bedRoot = composeRoomTransform(root, 3.588, 0.013, 17.032, -3.108);
  addLadder(ctx, composeRoomTransform(bedRoot, 0, 0, 0, 0, -0.186, 0.027), 2.247);
  obstacle(bedRoot, 0.664, 0.422, 0, -0.184);
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(bedRoot, -0.022, 0, -0.145),
    0.367,
    0.906,
    1.071,
    0.046,
    "ticking",
    11704693,
    true,
  );
  const chairRoot = composeRoomTransform(root, 4.817, 0.021, 17.144, -2.824);
  addWoodChair(ctx, chairRoot, true);
  obstacle(chairRoot, 0.484, 0.481);
  addCrumpledCloth(ctx, chairRoot, 0.023, 0.436, 0.06, 0.132, 0.362, 0.294, 0.159, "stripe");
  const chestRoot = addRoomWoodenCrate(ctx, root, 2.719, 0.025, 17.217, 3.124, 0.692, 0.481, 0.376, 2);
  obstacle(chestRoot, 0.703, 0.511);
  addCrumpledCloth(ctx, chestRoot, 0, 0.139, 0.002, 0.147, 0.598, 0.464, 0.387, "terry");
  addCrumpledCloth(ctx, chestRoot, -0.097, 0.21, 0.062, -0.417, 0.443, 0.418, 0.303, "canvas");
  addPlankStack(ctx, composeRoomTransform(root, 4.126, 0.04, 17.123, 0.059), 1.019, 0.351, 0.291, 5);
  const shutterRoot = composeRoomTransform(root, 5.061, 0.012, 16.341, -1.471);
  addLouveredDoor(
    ctx,
    composeRoomTransform(shutterRoot, 0, 0, 0, 0, -0.211, 0.022),
    0.706,
    1.694,
    "wood1",
    16,
  );
  obstacle(shutterRoot, 0.75, 0.429, 0, -0.155);
  scatterRoomPaperSheets(ctx, root, 4.338, 16.722, 0.2, 1.341, 0.892, 11, "news");
  const benchRoot = composeRoomTransform(root, 3.142, 0.056, 14.706, -1.54);
  for (const p of [-1, 1]) {
    box(benchRoot, "wood0", 11839890, p * 0.681, 0.203, 0, 0.096, 0.403, 0.383);
    box(benchRoot, "wood", 9270613, 0, 0.338, p * 0.163, 1.514, 0.067, 0.041);
  }
  for (let p = 0; p < 5; p++) {
    if (p === 3) continue;
    const m = composeRoomTransform(benchRoot, 0, 0.411, (p - 2) * 0.079, 0, 0, p === 2 ? 0.093 : 0);
    box(m, "wood", 10979164, 0, 0, 0, p === 1 ? 0.976 : 1.524, 0.043, 0.071);
  }
  obstacle(benchRoot, 1.573, 0.436);
  addCrumpledCloth(ctx, benchRoot, -0.412, 0.429, 0.026, 0.067, 0.616, 0.367, 0.146, "denim");
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(benchRoot, 0.354, 0, 0.168),
    0.461,
    0.631,
    0.443,
    0.049,
    "terry",
    11249808,
    true,
  );
  addRoomBucket(
    ctx,
    composeRoomTransform(root, 2.967, 0.143, 13.198, -0.561, ROOM_HALF_PI),
    0.14,
    0.323,
    7833209,
    false,
  );
  addPlankStack(ctx, composeRoomTransform(root, 3.036, 0.016, 11.524, 1.641), 1.853, 0.296, 0.336, 8);
  const shutterRootB = composeRoomTransform(root, 2.875, 0.071, 11.674, -1.55);
  addLouveredDoor(
    ctx,
    composeRoomTransform(shutterRootB, 0, 0, 0, 0, -0.298, -0.086),
    0.807,
    1.615,
    "wood2",
    12,
  );
  obstacle(shutterRootB, 1.043, 0.526, 0.063, -0.193);
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(root, 3.425, 0, 12.941, -ROOM_HALF_PI),
    0.941,
    0.831,
    1.062,
    0.048,
    "canvas",
    12430739,
    true,
  );
  const bucketRoot = composeRoomTransform(root, 3.111, 0.036, 10.384, 0.647);
  addRoomBucket(ctx, bucketRoot, 0.172, 0.34, 10265241);
  obstacle(bucketRoot, 0.351, 0.351);
  rod(bucketRoot, "wood", 12428663, [0, 0.037, 0], [0.368, 1.313, -0.131], 0.017, 8);
  addCrumpledCloth(ctx, root, 3.127, 0.074, 10.604, 0.393, 0.541, 0.492, 0.201, "quilt");
  addRopeCoil(ctx, composeRoomTransform(root, 2.896, 0, 9.686, 0.742), 0.192, 0.042, 3);
  scatterRoomPaperSheets(ctx, root, 2.782, 10.606, 1.6, 2.602, 1.193, 12, "news");
  scatterRoomPaperSheets(ctx, root, 1.893, 15.092, 1.381, 1.66, 1.211, 10, "news");
  const lowerChest = addRoomWoodenCrate(ctx, root, 5.087, 0.009, 7.774, -1.576, 0.799, 0.632, 0.519),
    upperChest = addRoomWoodenCrate(ctx, lowerChest, 0.034, 0.516, 0.041, 0.119, 0.636, 0.568, 0.381, 1);
  obstacle(lowerChest, 0.879, 0.743);
  for (const p of [-1, 1]) box(upperChest, "wood", 11571292, p * 0.193, 0.363, 0, 0.086, 0.687, 0.064);
  addCrumpledCloth(ctx, upperChest, 0, 0.198, 0.064, 0.221, 0.564, 0.473, 0.336, "terry");
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(upperChest, -0.062, 0, 0.264),
    0.471,
    0.994,
    0.417,
    0.044,
    "quilt",
    11772546,
    true,
  );
  const plankRow = composeRoomTransform(root, 4.257, 0.019, 7.179, -0.083);
  for (let p = -1; p <= 1; p++) {
    const m = composeRoomTransform(plankRow, p * 0.129, 0, p * 0.029, 0, -0.022, 0.162 + p * 0.043);
    box(m, "wood" + (p + 2), 13087636, 0, 0.908, 0, 0.117, 1.816, 0.033);
  }
  obstacle(plankRow, 0.656, 0.239, -0.139, 0);
}
function addBicycle(ctx, parent) {
  const { rod: rod, box: box, grid: grid, obstacle: obstacle } = ctx,
    frameColor = 11193018,
    chromeColor = 12696488,
    darkIronColor = 6575430;
  obstacle(parent, 1.694, 0.38, 0, -0.021);
  const bikeRoot = composeRoomTransform(parent, 0, 0.001, 0, 0, -0.081);
  function addRevolvedProfile(M, V, P, _, T = 32, R = ROOM_TAU, C = 0) {
    grid(
      M,
      V,
      P,
      T,
      _.length - 1,
      (E, N, O, X) => {
        const [L, H] = _[X],
          l0 = C + E * R,
          p0 = L * sin(l0);
        return [cos(l0) * L, max(-0.327, p0), H, max(0.436, 1 + min(0, 0.204 + p0) * 3.711)];
      },
      null,
      0.317 * R,
      0.082,
    );
  }
  function addWheel(M, V) {
    addRevolvedProfile(M, "plastic", 3617578, [
      [0.302, -0.019],
      [0.321, -0.017],
      [0.334, -0.009],
      [0.332, 0.008],
      [0.321, 0.017],
      [0.303, 0.021],
      [0.297, 0.009],
      [0.296, -0.01],
      [0.302, -0.019],
    ]);
    addRevolvedProfile(M, "metal", 14537922, [
      [0.303, 0.011],
      [0.288, 0.013],
      [0.283, 0.009],
      [0.283, -0.01],
      [0.288, -0.013],
      [0.303, -0.012],
    ]);
    rod(M, "metal", chromeColor, [0, 0, -0.064], [0, 0, 0.065], 0.029, 9);
    for (const _ of [-1, 1]) {
      rod(M, "iron", 7362628, [0, 0, _ * 0.044], [0, 0, _ * 0.053], 0.039, 8);
      rod(M, "metal", ROOM_IRON_COLOR, [0, 0, _ * 0.061], [0, 0, _ * 0.073], 0.013);
    }
    for (let _ = 0; _ < 24; _++) {
      if (V && (_ === 11 || _ === 13)) continue;
      const T = (ROOM_TAU * _) / 24,
        R = _ % 2 ? 1 : -1,
        C = 0.285 * cos(T),
        E = 0.285 * sin(T),
        N = 0.037 * cos(T + R),
        O = 0.037 * sin(T + R);
      rod(M, "metal", 9731940, [N, O, R * 0.045], [C, E, R * 0.005], 0.00195, 4, false);
    }
    addRevolvedProfile(
      M,
      "gloss",
      14600350,
      [
        [0.344, -0.025],
        [0.355, -0.017],
        [0.357, 0.017],
        [0.344, 0.026],
      ],
      20,
      V ? 2.667 : 3.244,
      V ? 0.781 : -0.24,
    );
    for (const _ of [-1, 1])
      rod(M, "iron", 8547153, [0.001, 0.005, _ * 0.061], [-0.343, 0.028, _ * 0.023], 0.004, 4, false);
  }
  const rearWheel = composeRoomTransform(bikeRoot, -0.516, 0.328, 0),
    frontWheel = composeRoomTransform(bikeRoot, 0.505, 0.328, 0.016, 0.083);
  addWheel(rearWheel, false);
  addWheel(frontWheel, true);
  const bottomBracket = [-0.078, 0.289, 0],
    headTubeTop = [0.317, 0.784, 0],
    seatTubeTop = [-0.195, 0.774, 0];
  for (const [M, V, P] of [
    [bottomBracket, [0.354, 0.631, 0], 0.021],
    [bottomBracket, seatTubeTop, 0.019],
    [seatTubeTop, headTubeTop, 0.017],
    [[0.376, 0.606, 0], [0.302, 0.827, 0], 0.023],
  ]) {
    rod(bikeRoot, "gloss", frameColor, M, V, P, 8);
    for (const _ of [0.069, 0.886]) {
      const T = (R) => M.map((C, E) => C + (V[E] - C) * R);
      rod(bikeRoot, "metal", 13212759, T(_), T(_ + 0.049), P + 0.002, 8, false);
    }
  }
  for (const M of [-1, 1]) {
    const V = [-0.516, 0.328, M * 0.066];
    rod(bikeRoot, "gloss", frameColor, V, bottomBracket, 0.012);
    rod(bikeRoot, "gloss", frameColor, V, seatTubeTop, 0.011);
    rod(bikeRoot, "iron", frameColor, V, [-0.709, 0.728, M * 0.06], 0.006);
    const P = [0.505, 0.328, 0.016 + M * 0.055],
      _ = [0.432, 0.397, 0.007 + M * 0.051];
    rod(bikeRoot, "metal", chromeColor, P, _, 0.011);
    rod(bikeRoot, "gloss", frameColor, _, [0.361, 0.639, M * 0.02], 0.014);
    rod(bikeRoot, "iron", 12036742, [-0.754, 0.731, M * 0.073], [-0.274, 0.731, M * 0.073], 0.007);
    rod(bikeRoot, "iron", frameColor, [-0.279, 0.731, M * 0.071], [-0.19, 0.751, M * 0.021], 0.008);
  }
  for (let M = 0; M < 5; M++) {
    const V = -0.729 + 0.097 * M;
    rod(bikeRoot, "iron", 10457966, [V, 0.73, -0.074], [V, 0.73, 0.074], 0.006);
  }
  const crankRoot = composeRoomTransform(bikeRoot, ...bottomBracket);
  rod(crankRoot, "metal", ROOM_IRON_COLOR, [0, 0, -0.059], [0, 0, 0.086], 0.03, 9);
  addRevolvedProfile(
    composeRoomTransform(crankRoot, 0, 0, 0.059),
    "rust",
    ROOM_RUST_COLOR,
    [
      [0.072, -0.007],
      [0.087, -0.007],
      [0.087, 0.007],
      [0.072, 0.007],
      [0.072, -0.007],
    ],
    17,
  );
  for (let M = 0; M < 5; M++) {
    const V = composeRoomTransform(crankRoot, 0, 0, 0.056, 0, 0, (M * ROOM_TAU) / 5);
    box(V, "metal", 10057550, 0.049, 0, 0, 0.066, 0.013, 0.01);
  }
  rod(rearWheel, "iron", darkIronColor, [0, 0.001, 0.052], [0, 0.001, 0.065], 0.046, 11);
  const rackPoints = [
    [-0.516, 0.376],
    [-0.082, 0.378],
    [-0.296, 0.187],
    [-0.516, 0.279],
  ];
  for (const [M, V] of [
    [0, 1],
    [2, 3],
  ])
    rod(bikeRoot, "iron", darkIronColor, [...rackPoints[M], 0.059], [...rackPoints[V], 0.059], 0.005);
  rod(bikeRoot, "iron", darkIronColor, [...rackPoints[2], 0.059], [-0.061, 0.201, 0.059], 0.005);
  for (const M of [-1, 1]) {
    rod(crankRoot, "metal", ROOM_IRON_COLOR, [0, 0, M * 0.076], [M * 0.101, M * 0.116, M * 0.076], 0.011);
    box(crankRoot, "plastic", 5457466, M * 0.101, M * 0.116, M * 0.129, 0.078, 0.028, 0.101);
    box(crankRoot, "metal", 9334332, M * 0.101, M * 0.117, M * 0.178, 0.061, 0.014, 0.006);
  }
  rod(bikeRoot, "metal", chromeColor, seatTubeTop, [-0.237, 0.891, 0], 0.014, 8);
  const saddleRoot = composeRoomTransform(bikeRoot, -0.198, 0.892, 0);
  grid(
    saddleRoot,
    "fabric",
    6179127,
    12,
    4,
    (M, V, P, _) => {
      const [T, R] = [
          [0.53, -0.021],
          [0.928, -0.006],
          [1, 0.038],
          [0.771, 0.061],
          [0.091, 0.066],
        ][_],
        C = cos(M * ROOM_TAU) * T;
      return [0.141 * C, R - 0.018 * C, -sin(M * ROOM_TAU) * T * (0.073 - 0.043 * C)];
    },
    null,
    0.63,
    0.127,
  );
  rod(bikeRoot, "metal", chromeColor, [0.317, 0.776, 0], [0.266, 0.962, 0], 0.015);
  rod(bikeRoot, "metal", chromeColor, [0.266, 0.962, 0], [0.36, 0.98, 0], 0.014);
  const handlebarRoot = composeRoomTransform(bikeRoot, 0.36, 0.979, 0, -0.216);
  for (const M of [-1, 1]) {
    const V = [-0.022, 0.022, M * 0.146],
      P = [-0.133, 0.083, M * 0.199];
    rod(handlebarRoot, "metal", chromeColor, [0, 0, 0], V, 0.013);
    rod(handlebarRoot, "metal", chromeColor, V, P, 0.012);
    rod(handlebarRoot, "plastic", 5063221, P, [-0.228, 0.091, M * 0.232], 0.019);
    rod(handlebarRoot, "metal", 9404003, P, [-0.138, 0.009, M * 0.18], 0.006);
    const _ = [
      [-0.094, 0.071, 0.168],
      [0.069, -0.019, 0.203],
      [0.105, -0.206, 0.14],
      [0.032, -0.409, 0.049],
    ];
    for (let T = 1; T < _.length; T++) {
      const R = (C) => [_[C][0], _[C][1], _[C][2] * M];
      rod(handlebarRoot, "plastic", 3421743, R(T - 1), R(T), 0.004, 4, false);
    }
  }
  const gripRoot = composeRoomTransform(handlebarRoot, -0.036, 0.036, 0.152),
    gripProfile = [
      [0.011, 0],
      [0.012, 0.013],
      [0.03, 0.019],
      [0.034, 0.029],
      [0.028, 0.042],
      [0.016, 0.052],
      [0.005, 0.054],
    ];
  grid(gripRoot, "metal", chromeColor, 11, 6, (M, V, P, _) => {
    const [T, R] = gripProfile[_];
    return [sin(M * ROOM_TAU) * T, R, cos(M * ROOM_TAU) * T];
  });
  rod(gripRoot, "metal", chromeColor, [0, 0.019, 0], [-0.045, 0.017, 0.007], 0.005);
  box(gripRoot, "plastic", 4536113, -0.046, 0.017, 0.007, 0.023, 0.009, 0.017);
  const rearLampRoot = composeRoomTransform(bikeRoot, -0.736, 0.731, 0);
  box(rearLampRoot, "metal", chromeColor, 0, -0.015, 0, 0.052, 0.041, 0.161);
  rod(rearLampRoot, "metal", chromeColor, [-0.021, -0.011, 0], [-0.036, -0.011, 0], 0.033, 9);
  rod(rearLampRoot, "gloss", 13779496, [-0.034, -0.011, 0], [-0.052, -0.011, 0], 0.027, 9);
  rod(rearLampRoot, "gloss", 15511385, [0.001, -0.014, 0.078], [0.001, -0.014, 0.087], 0.019, 9);
  const bagRoot = composeRoomTransform(bikeRoot, -0.543, 0.391, 0.137, -0.047, -0.093, -0.064);
  grid(bagRoot, "canvas", 14268799, 16, 6, (M, V) => {
    const P = sin(28 * M + 4 * V) + 0.51 * sin(27 * V - 14 * M),
      _ = (R) => Math.sign(R) * abs(R) ** 0.526,
      T = 0.891 + 0.1 * sin(V * PI) + 0.032 * P;
    return [
      0.173 * T * _(sin(M * ROOM_TAU)),
      0.337 * V + 0.005 * P,
      0.075 * T * _(cos(M * ROOM_TAU)),
      0.801 + 0.138 * P,
    ];
  });
  box(bagRoot, "fabric", 8876628, 0, 0.314, 0, 0.304, 0.033, 0.162);
  const bagFlap = composeRoomTransform(bagRoot, 0, 0.34, 0.061);
  grid(bagFlap, "denim", 13020547, 9, 4, (M, V) => {
    const P = sin(15 * M - 2 * V);
    return [(0.5 - M) * 0.341, V * -0.163 - 0.015 * P, 0.032 * sin(V * 1.912) + 0.005 * P, 0.9 - 0.106 * P];
  });
  for (const M of [-1, 1]) {
    box(bagRoot, "fabric", 6046258, M * 0.086, 0.223, 0.097, 0.022, 0.224, 0.014);
    box(bagRoot, "metal", 10192478, M * 0.086, 0.191, 0.107, 0.041, 0.039, 0.009);
    box(bagRoot, "fabric", 6241580, M * 0.086, 0.191, 0.112, 0.021, 0.022, 0.003);
  }
}
function buildWatchRoom(ctx) {
  const { root: root, box: box, rod: rod, obstacle: obstacle } = ctx;
  addBicycle(ctx, composeRoomTransform(root, 1.693, 0, -15.074, 1.553));
  for (const [i, u, b, d, c, f, p] of [
    [1.73, -16.871, 0.781, 1.112, 0.491, 0.049, 14],
    [2.615, -17.227, 0.041, 1.276, 0.456, 0.082, 21],
    [4.526, -17.229, 0.042, 1.244, 0.407, 0.071, 23],
    [5.033, -14.389, 0.217, 0.826, 0.537, 0.094, 18],
    [1.692, -13.802, 1.58, 1.733, 0.521, 0.096, 27],
    [3.012, -13.671, -1.647, 1.426, 0.718, 0.078, 29],
    [1.818, -12.272, 1.147, 1.308, 0.77, 0.053, 14],
  ])
    addRoomRubbleMound(ctx, i, u, b, d, c, f, p);
  const chest = addRoomWoodenCrate(ctx, root, 2.833, 0.037, -17.126, 0.177, 0.558, 0.517, 0.362, 2);
  obstacle(chest, 0.61, 0.523);
  addCrumpledCloth(ctx, chest, 0, 0.129, 0.054, 0.014, 0.457, 0.411, 0.284, "denim");
  const bolsterRoot = composeRoomTransform(chest, 0.035, 0.311, 0.059, 0.183, 0, ROOM_HALF_PI);
  rod(bolsterRoot, "ticking", 12041644, [0, -0.224, 0], [0, 0.246, 0], 0.111, 12);
  for (const i of [-0.141, 0.163])
    rod(bolsterRoot, "fabric", 5787195, [0, i, 0], [0, i + 0.031, 0], 0.114, 12, false);
  addCrumpledCloth(ctx, root, 2.918, 0.014, -16.648, 0.12, 0.424, 0.626, 0.19, "plaid");
  addCrumpledCloth(ctx, root, 2.926, 0.097, -16.702, 0.371, 0.393, 0.448, 0.184, "terry");
  scatterRoomPaperSheets(ctx, root, 2.897, -16.029, 0.13, 1.321, 1.426, 13, "news");
  scatterRoomPaperSheets(ctx, root, 3.988, -14.492, -0.42, 1.132, 0.898, 7, "news");
  const carton = addCardboardBox(ctx, root, 3.066, 0.027, -13.559, -1.182, 0.51, 0.493, 0.393, true, true);
  obstacle(carton, 0.642, 0.621);
  addCrumpledCloth(ctx, carton, -0.021, 0.239, 0.019, -0.161, 0.408, 0.407, 0.241, "poly");
  addCrumpledCloth(ctx, carton, 0.065, 0.331, 0.033, 0.042, 0.328, 0.333, 0.179, "ticking");
  addRoomBucket(
    ctx,
    composeRoomTransform(root, 3.09, 0.141, -12.887, -1.129, ROOM_HALF_PI),
    0.139,
    0.258,
    6913900,
    false,
  );
  const polesRoot = composeRoomTransform(root, 2.979, 0, -12.968, -1.44);
  obstacle(polesRoot, 0.351, 0.493, 0, -0.186);
  for (let i = 0; i < 3; i++) {
    const u = composeRoomTransform(
      polesRoot,
      (i - 1) * 0.067,
      0.006,
      i * -0.049,
      0,
      -0.168,
      -0.067 + i * 0.061,
    );
    box(u, "wood", 9995103, 0, 0.852, 0, 0.04, 1.701, 0.051);
    box(u, "rust", ROOM_RUST_COLOR, 0, 1.661, 0, 0.046, 0.054, 0.056);
  }
}
function buildPromenadeRoom(ctx) {
  const { root: root, box: box, rod: rod, obstacle: obstacle } = ctx;
  for (const [b, d, c, f, p, m, h] of [
    [3.154, 7.828, 1.421, 1.492, 0.735, 0.061, 16],
    [3.261, 6.617, 1.69, 1.706, 0.863, 0.146, 32],
    [3.046, 5.579, 0.838, 0.837, 0.651, 0.044, 16],
    [3.272, 3.988, 1.393, 1.71, 0.864, 0.097, 24],
    [3.089, 2.966, 1.627, 0.912, 0.712, 0.073, 14],
    [3.101, 0.831, 1.735, 1.494, 0.631, 0.086, 21],
    [3.272, -0.451, 1.476, 1.596, 0.786, 0.141, 27],
    [3.192, -1.942, 1.721, 1.584, 0.712, 0.084, 19],
    [3.094, -3.266, 1.377, 1.241, 0.912, 0.106, 19],
    [3.263, -4.614, 1.747, 1.531, 0.761, 0.092, 22],
    [3.227, -6.331, 0.683, 0.921, 0.682, 0.071, 14],
    [3.095, -7.72, 1.608, 1.931, 0.906, 0.169, 39],
    [3.174, -9.207, 1.488, 1.497, 0.777, 0.076, 17],
    [3.111, -11.08, 1.077, 0.977, 0.618, 0.024, 14],
    [1.617, 7.162, 1.634, 2.044, 0.532, 0.136, 23],
    [1.731, 5.004, 1.229, 1.469, 0.557, 0.067, 21],
    [1.589, 2.949, 1.573, 1.915, 0.615, 0.141, 27],
    [1.79, 1.818, 1.192, 1.826, 0.461, 0.058, 21],
    [1.67, -0.358, 1.44, 2.331, 0.591, 0.081, 17],
    [1.722, -2.015, 1.616, 1.469, 0.554, 0.123, 22],
    [1.722, -4.293, 1.55, 2.118, 0.667, 0.131, 22],
    [1.642, -6.22, 1.566, 1.778, 0.533, 0.087, 16],
    [1.769, -8.139, 1.716, 1.844, 0.69, 0.096, 24],
    [1.57, -10.693, 1.53, 1.959, 0.633, 0.128, 22],
  ])
    addRoomRubbleMound(ctx, b, d, c, f, p, m, h);
  const shutterRoot = composeRoomTransform(root, 2.974, 0.032, 6.361, -1.467);
  addLouveredDoor(ctx, composeRoomTransform(shutterRoot, 0, 0, 0, 0, -0.243, 0.055), 0.927, 1.96, "wood2", 6);
  obstacle(shutterRoot, 0.998, 0.493, -0.043, -0.196);
  addPlankStack(ctx, composeRoomTransform(root, 2.969, 0.013, 6.599, 1.729), 1.707, 0.453, 0.268, 6);
  addCrumpledCloth(ctx, root, 3.081, 0.059, 5.647, 0.617, 0.402, 0.577, 0.176, "canvas");
  scatterRoomPaperSheets(ctx, root, 2.793, 6.193, 0.396, 1.392, 1.811, 13, "news");
  const chairRoot = composeRoomTransform(root, 3.203, 0.049, 0.491, -1.961);
  addWoodChair(ctx, chairRoot);
  obstacle(chairRoot, 0.563, 0.578);
  addCrumpledCloth(ctx, chairRoot, 0.004, 0.444, 0.054, 0.096, 0.419, 0.347, 0.187, "denim");
  addCrumpledCloth(ctx, chairRoot, -0.072, 0.541, 0.026, -0.197, 0.381, 0.311, 0.117, "stripe");
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(chairRoot, -0.009, 0, -0.214, PI),
    0.358,
    0.834,
    0.809,
    0.048,
    "ticking",
    12038028,
    true,
  );
  const chestRoot = addRoomWoodenCrate(ctx, root, 3.149, 0.049, -0.292, -1.227, 0.577, 0.473, 0.331, 2);
  obstacle(chestRoot, 0.589, 0.49);
  addCrumpledCloth(ctx, chestRoot, 0.041, 0.163, -0.043, 0.472, 0.447, 0.393, 0.221, "poly");
  addCrumpledCloth(ctx, root, 2.994, 0.055, -0.927, 0.05, 0.668, 0.479, 0.178, "ticking");
  scatterRoomPaperSheets(ctx, root, 2.6, 0.062, 0.157, 1.473, 1.781, 9, "news");
  const ladderRoot = composeRoomTransform(root, 1.823, 0.003, 3.396, 1.592);
  addLadder(ctx, composeRoomTransform(ladderRoot, 0, 0, 0, 0, -0.137), 2.064, false);
  obstacle(ladderRoot, 0.582, 0.514, 0, -0.2);
  addLaundryBin(ctx, root, 3.191, -8.797, -0.183);
  addPlankStack(ctx, composeRoomTransform(root, 3.148, 0.021, -7.258, 1.278), 1.47, 0.366, 0.269, 6);
  addRoomBucket(
    ctx,
    composeRoomTransform(root, 3.058, 0.152, -6.698, -0.12, ROOM_HALF_PI),
    0.142,
    0.29,
    ROOM_IRON_COLOR,
    false,
  );
  addCrumpledCloth(ctx, root, 3.278, 0.076, -9.272, -0.093, 0.568, 0.551, 0.176, "quilt");
  scatterRoomPaperSheets(ctx, root, 2.918, -8.721, 1.423, 2.416, 1.296, 12, "news");
  const polesRoot = composeRoomTransform(root, 2.882, 0.013, -4.156, -1.573);
  for (const [b, d, c, f] of [
    [-0.19, 0.041, 1.611, -0.091],
    [0, 0.024, 2.226, -0.012],
    [0.107, -0.127, 1.823, 0.143],
  ]) {
    const p = composeRoomTransform(polesRoot, b, 0.009, d, f, -0.233, f);
    box(p, "wood1", 11246972, 0, c * 0.5, 0, 0.138, c, 0.047);
    box(p, "rust", ROOM_RUST_COLOR, 0, c * 0.629, 0.029, 0.147, 0.069, 0.015);
  }
  obstacle(polesRoot, 0.664, 0.651, 0, -0.252);
  addPlankStack(ctx, composeRoomTransform(root, 3.011, 0.016, -3.997, 1.482), 1.107, 0.464, 0.237, 4);
  scatterRoomPaperSheets(ctx, root, 2.549, -4.885, 1.194, 1.581, 0.943, 8, "news");
  const bucketRoot = composeRoomTransform(root, 1.686, 0.144, -3.021, 0.123, ROOM_HALF_PI);
  addRoomBucket(ctx, bucketRoot, 0.128, 0.281, 11370601, false);
  addCrumpledCloth(ctx, root, 1.692, 0.016, -2.436, 0.446, 0.483, 0.669, 0.153, "plaid");
  addCrumpledCloth(ctx, root, 1.722, 0.067, 1.046, 0.416, 0.622, 0.691, 0.136, "terry");
  addCrumpledCloth(ctx, root, 2.945, 0.041, 3.622, -0.653, 0.578, 0.732, 0.189, "stripe");
}
function addRoomSuitcase(ctx, parent, isOpen) {
  const { box: box, rod: rod, face: face } = ctx,
    caseWidth = 0.519,
    caseDepth = 0.304,
    caseHeight = 0.139;
  box(parent, "fabric", 8870725, 0, caseHeight * 0.5, 0, caseWidth, caseHeight, caseDepth);
  const lid = composeRoomTransform(parent, 0, caseHeight, -caseDepth * 0.5, 0, isOpen ? -1.226 : 0);
  box(lid, "fabric", 9003335, 0, 0.033, caseDepth * 0.5, caseWidth, 0.064, caseDepth);
  box(lid, "wood", 6113585, 0, 0.004, caseDepth * 0.5, caseWidth + 0.005, 0.011, caseDepth + 0.005);
  if (isOpen) {
    box(lid, "fabric", 12034158, 0, -0.002, caseDepth * 0.5, caseWidth - 0.037, 0.003, caseDepth - 0.032);
    box(parent, "fabric", 4667435, 0, caseHeight + 0.001, 0, caseWidth - 0.027, 0.004, caseDepth - 0.029);
    addCrumpledCloth(ctx, parent, 0.009, caseHeight + 0.002, 0.039, 0.127, 0.477, 0.254, 0.123, "plaid");
    addCrumpledCloth(ctx, parent, 0.146, caseHeight + 0.07, 0.018, -0.077, 0.163, 0.311, 0.097, "canvas");
  }
  for (const d of [-1, 1]) {
    for (const f of [-1, 1]) {
      box(parent, "metal", 9532233, d * 0.239, 0.021, f * 0.132, 0.047, 0.044, 0.047);
      box(lid, "metal", 9532233, d * 0.239, 0.047, caseDepth * 0.5 + f * 0.132, 0.047, 0.044, 0.047);
    }
    const c = d * 0.176;
    box(parent, "fabric", 5584178, c, 0.071, 0.153, 0.042, 0.137, 0.007);
    box(lid, "fabric", 5519405, c, 0.068, caseDepth * 0.5, 0.042, 0.009, caseDepth + 0.004);
    box(lid, "fabric", 5714721, c, 0.039, caseDepth + 0.003, 0.042, 0.064, 0.009);
    box(parent, "metal", 10192473, c, 0.122, 0.163, 0.055, 0.048, 0.009);
    box(parent, "fabric", 6835512, c, 0.121, 0.169, 0.032, 0.031, 0.004);
    rod(parent, "metal", 9534285, [d * 0.069, 0.079, 0.153], [d * 0.071, 0.079, 0.189], 0.01);
  }
  rod(parent, "fabric", 5258024, [-0.072, 0.079, 0.189], [0.072, 0.079, 0.189], 0.014);
  const lidPaper = composeRoomTransform(lid, -0.031, 0.066, 0.164, 0, 0, 0.023);
  face(
    lidPaper,
    "doc4",
    12363140,
    [
      [-0.067, 0, 0.047],
      [0.067, 0, 0.047],
      [0.067, 0, -0.047],
      [-0.067, 0, -0.047],
    ],
    1,
    1,
  );
}
function buildCabinsRoom(ctx) {
  const { root: root, box: box, rod: rod } = ctx,
    cabinAnchor = (l, x = 0) => composeRoomTransform(root, 5.168, 0.444, l + x, -ROOM_HALF_PI);
  addRoomSuitcase(ctx, cabinAnchor(4.75, 0.195), true);
  addCrumpledCloth(ctx, cabinAnchor(4.75, -0.379), 0, 0, 0, -0.06, 0.448, 0.343, 0.142, "terry");
  addCrumpledCloth(ctx, root, 4.657, 0.008, 4.324, 0.889, 0.614, 0.399, 0.22, "ticking");
  scatterRoomPaperSheets(ctx, root, 4.369, 5.017, -0.342, 1.076, 0.619, 8, "news");
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(root, 4.994, 0, 1.767, -ROOM_HALF_PI),
    0.512,
    0.493,
    0.427,
    0.031,
    "terry",
    10457200,
    true,
    true,
  );
  const bucketRoot = cabinAnchor(1.75, 0.466);
  addRoomBucket(ctx, bucketRoot, 0.115, 0.231, ROOM_IRON_COLOR, false);
  addCrumpledCloth(ctx, cabinAnchor(1.75, -0.372), 0, 0.012, 0, -0.317, 0.476, 0.289, 0.136, "plaid");
  addPlankStack(ctx, composeRoomTransform(root, 4.472, 0, 2.214, 0.051), 1.211, 0.419, 0.171, 4);
  addRoomRubbleMound(ctx, 4.663, -5.27, 0.042, 1.021, 0.39, 0.094, 19);
  addCrumpledCloth(ctx, cabinAnchor(-5.75, -0.196), 0, 0.008, 0, -0.13, 0.731, 0.301, 0.121, "quilt");
  addCrumpledCloth(ctx, cabinAnchor(-5.75, -0.163), 0, 0.081, 0, 0.041, 0.568, 0.314, 0.11, "denim");
  scatterRoomPaperSheets(ctx, root, 4.358, -5.916, 0.013, 0.881, 0.917, 9, "news");
  for (let l = 0; l < 3; l++) {
    const x = composeRoomTransform(
      cabinAnchor(-10.25, 0.285),
      0,
      0.029 + l * 0.067,
      0,
      0.1 - 0.087 * l,
      0,
      0,
    );
    box(x, "wood", 11770220, 0, 0.023, 0, 0.642, 0.043, 0.124);
    box(x, "paint", 9676176, 0, 0.057, 0.037, 0.571, 0.024, 0.062);
    rod(x, "metal", 9337156, [0.19, 0.068, 0.041], [0.19, 0.074, 0.041], 0.007);
  }
  addRoomRubbleMound(ctx, 4.954, -10.451, 1.635, 0.901, 0.579, 0.117, 24);
  addCrumpledCloth(ctx, root, 4.607, 0.033, -10.727, 0.211, 0.704, 0.464, 0.16, "stripe");
  addRoomSuitcase(ctx, composeRoomTransform(root, 4.721, 0.006, -12.143, -1.301), false);
  addPlankStack(ctx, composeRoomTransform(root, 4.821, 0.017, -11.401, 0.062), 0.734, 0.33, 0.138, 3);
  scatterRoomPaperSheets(ctx, root, 4.429, -11.694, 0.287, 1.16, 0.884, 9, "news");
}
function addGurney(ctx) {
  const { root: root, box: box, rod: rod, obstacle: obstacle, grid: grid } = ctx,
    gurneyRoot = composeRoomTransform(root, 9.384, 0.002, -7.134, -1.31);
  obstacle(gurneyRoot, 1.112, 0.627);
  for (const i of [-1, 1]) {
    for (const b of [-1, 1]) {
      const d = i * 0.357,
        c = b * 0.21,
        f = i === -1 && b === 1,
        p = composeRoomTransform(gurneyRoot, d, 0, c, f ? 0.894 : 0.149 * b),
        m = composeRoomTransform(p, -0.023, 0.069, 0, 0, f ? 0.531 : 0);
      rod(m, "plastic", 3683888, [0, 0, -0.021], [0, 0, 0.021], 0.067, 11);
      rod(m, "iron", ROOM_IRON_COLOR, [0, 0, -0.023], [0, 0, 0.024], 0.042, 10);
      for (const h of [-1, 1]) {
        const g = composeRoomTransform(m, 0, 0, h * 0.028, 0, 0, -0.169);
        box(g, "iron", ROOM_IRON_COLOR, 0, 0.041, 0, 0.029, 0.103, 0.008);
        rod(g, "rust", ROOM_RUST_COLOR, [0, 0, -0.009], [0, 0, 0.009], 0.013);
      }
      rod(p, "metal", 10389600, [0, 0.149, 0], [0, 0.192, 0], 0.024);
      box(gurneyRoot, "iron", ROOM_IRON_COLOR, d, 0.176, c, 0.084, 0.013, 0.081);
    }
    const u = i * 0.248;
    rod(gurneyRoot, "iron", 9413262, [-0.39, 0.191, u], [0.39, 0.191, u], 0.024);
    rod(gurneyRoot, "iron", 12038030, [-0.42, 0.823, u], [0.43, 0.823, u], 0.023, 8);
    for (const b of [-1, 1]) {
      rod(gurneyRoot, "iron", ROOM_IRON_COLOR, [b * 0.338, 0.198, u], [-b * 0.323, 0.831, u], 0.015);
      rod(gurneyRoot, "metal", 12751199, [0, 0.512, u], [0, 0.512, u + i * 0.037], 0.024);
      rod(gurneyRoot, "iron", 10131063, [b * 0.386, 0.189, u], [b * 0.397, 0.824, u], 0.023);
      rod(gurneyRoot, "rust", ROOM_RUST_COLOR, [b * 0.39, 0.77, u], [b * 0.396, 0.831, u], 0.029);
    }
    rod(gurneyRoot, "iron", ROOM_IRON_COLOR, [0.396, 0.815, u], [0.54, 0.892, u], 0.021);
    for (const b of [0.196, 0.818])
      rod(gurneyRoot, "iron", ROOM_IRON_COLOR, [i * 0.391, b, -0.248], [i * 0.391, b, 0.248], 0.022);
  }
  rod(gurneyRoot, "iron", ROOM_IRON_COLOR, [0.54, 0.892, -0.244], [0.54, 0.892, 0.244], 0.022);
  rod(gurneyRoot, "plastic", 5721657, [0.54, 0.892, -0.181], [0.54, 0.892, 0.181], 0.027, 8);
  box(gurneyRoot, "steel", 7702381, 0, 0.211, 0, 0.824, 0.033, 0.479);
  grid(gurneyRoot, "canvas", 13155476, 28, 8, (i, u) => {
    const b = ROOM_TAU * i,
      d = sin(59 * i - u * 2.7) + 0.561 * cos(81 * i + u * 7.26),
      c = 1 + 0.088 * sin(PI * u) + 0.033 * d,
      f = (p) => Math.sign(p) * abs(p) ** 0.386;
    return [
      0.351 * f(sin(b)) * c,
      0.231 + u * (0.594 - 0.038 * sin(b * 2) ** 2) + 0.014 * d,
      0.207 * f(cos(b)) * c,
      0.62 + 0.259 * u + 0.101 * d,
    ];
  });
  addCrumpledCloth(ctx, gurneyRoot, 0.076, 0.619, 0.012, -0.08, 0.726, 0.469, 0.32, "terry");
  addCrumpledCloth(ctx, gurneyRoot, -0.176, 0.731, -0.011, 0.095, 0.368, 0.437, 0.241, "stripe");
  addCrumpledCloth(ctx, gurneyRoot, 0.122, 0.844, 0.083, 0.32, 0.475, 0.39, 0.206, "terry", 15390904);
  addRoomDrapedCloth(
    ctx,
    composeRoomTransform(gurneyRoot, -0.107, 0, 0.236),
    0.394,
    0.767,
    0.818,
    0.044,
    "quilt",
    13745043,
    true,
  );
  const poleRoot = composeRoomTransform(gurneyRoot, 0.233, 0.324, -0.046, -0.741, -0.226, -0.169);
  rod(poleRoot, "wood", 12559736, [0, 0, 0], [0, 1.29, 0], 0.017, 8);
  rod(poleRoot, "rust", ROOM_RUST_COLOR, [0, 1.226, 0], [0, 1.333, 0], 0.019, 7);
  const linenRoot = composeRoomTransform(gurneyRoot, 0.582, 0, 0.162, 0.249);
  addCrumpledCloth(ctx, linenRoot, -0.091, 0.011, 0.035, 0.568, 0.427, 0.473, 0.229, "ticking");
  addCrumpledCloth(ctx, linenRoot, 0.079, 0.011, 0.211, 0.271, 0.531, 0.39, 0.156, "poly");
  addCrumpledCloth(ctx, root, 9.199, 0.01, -7.71, -0.147, 0.447, 0.416, 0.113, "terry");
}
function addWireWastebasket(ctx) {
  const { root: root, rod: rod, grid: grid, obstacle: obstacle, range: range, pick: pick } = ctx,
    binRoot = composeRoomTransform(root, 8.547, 0.174, 1.378, -2.433),
    basketInner = composeRoomTransform(binRoot, 0, 0, 0, 0, ROOM_HALF_PI - 0.117);
  obstacle(binRoot, 0.338, 0.393, 0, 0.191);
  for (const [b, d] of [
    [0.009, 0.143],
    [0.054, 0.151],
    [0.319, 0.182],
    [0.369, 0.182],
  ])
    grid(
      basketInner,
      "iron",
      7832429,
      15,
      1,
      (c, f) => [d * sin(ROOM_TAU * c), b + 0.025 * f, d * cos(ROOM_TAU * c)],
      null,
      d * ROOM_TAU,
      0.025,
    );
  rod(basketInner, "iron", 8223330, [0, 0.006, 0], [0, 0.023, 0], 0.143, 13);
  for (let b = 0; b < 17; b++) {
    const d = composeRoomTransform(basketInner, 0, 0, 0, (ROOM_TAU * b) / 17);
    for (const c of [-1, 1])
      rod(d, "iron", ROOM_IRON_COLOR, [c * 0.054, 0.008, 0.135], [-c * 0.076, 0.389, 0.166], 0.004, 4, false);
  }
  function addCrumpledPaper(b, d, c, f, p) {
    const m = "doc" + pick([0, 2, 3, 6]),
      h = composeRoomTransform(b, d, c, f, range(-PI, PI)),
      g = range(0, 6.21);
    grid(h, m, pick([15062707, 12366231, 12237985, 13289629]), 7, 5, (y, k, z, w) => {
      const v = ROOM_TAU * y,
        S = (k - 0.5) * 2,
        A = sin(v * 3 + k * 9.41 + g) + 0.44 * sin(v * 2 - k * 12.32),
        M = p * (1 + 0.238 * A) * sqrt(1 - 0.938 * S * S);
      return [M * sin(v), p * (S * 0.89 + 0.106 * A), M * cos(v), 0.758 + 0.19 * A + 0.067 * S];
    });
  }
  for (let b = 0; b < 7; b++)
    addCrumpledPaper(
      basketInner,
      range(-0.092, 0.072),
      range(0.104, 0.354),
      range(-0.082, 0.071),
      range(0.032, 0.077),
    );
  const spillRoot = composeRoomTransform(binRoot, 0, -0.174, 0);
  for (let b = 0; b < 18; b++) {
    const d = range(-0.342, 0.354),
      c = range(0.373, 1.073) + 0.051 * abs(d),
      f = range(0.027, 0.076);
    addCrumpledPaper(spillRoot, d, f * 0.946, c, f);
  }
  scatterRoomPaperSheets(ctx, spillRoot, 0, 0.772, 0.62, 0.891, 1.253, 11, "doc");
  scatterRoomPaperSheets(ctx, root, 8.451, -1.896, -1.927, 1.457, 1.416, 12, "doc");
}
function buildAnnexAndHallRooms(parent, kit) {
  function buildRoom(zone, seed, label, buildFn) {
    const room = createRoomBuilder(kit, zone, seed);
    buildFn(room);
    room.dump(parent, label);
  }
  buildRoom("annex", 7444744, "Vestiaires", populateChangingRoom);
  buildRoom("annex", 471441, "Comptabilité", buildAccountingRoom);
  buildRoom("annex", 153239, "Impressions", buildPrintingRoom);
  buildRoom("hall", 481137, "Palier", buildLandingRoom);
  buildRoom("hall", 604273, "Veille", buildWatchRoom);
  buildRoom("hall", 530735, "Promenoir", buildPromenadeRoom);
  buildRoom("hall", 533306, "Cabines", buildCabinsRoom);
}
const CLAY_COLORS = [15327434, 13745068, 15244931, 12030073, 14075052, 13346714, 16175284, 12889510],
  CONCRETE_COLORS = [12563617, 13615787, 15128252, 11181713, 9010541, 13023139, 15193795],
  PLASTER_COLORS = [15194819, 14866120, 12960168, 12627342, 15788760],
  WIRE_COLORS = [12161128, 9597535, 9993315, 8738102],
  COURTYARD_TILE_COLORS = [15523001, 12697004, 15525836, 4748401, 3369317, 8562585, 1654344, 12098653],
  COLLIDER_RECTS = [
    [-13.32, -16.22, 2.24, 2.39],
    [-13.972, -10.095, 0.726, 1.675],
    [-13.911, -1.757, 1.113, 3.546],
    [-14.286, 7.92, 0.403, 1.912],
    [-10.542, -17.014, 1.958, 0.86],
    [-2.633, -16.93, 3.364, 1.055],
    [4.063, -17.066, 2.356, 0.708],
  ],
  COURTYARD_RUBBLE_MOUNDS = [
    [-13.92, -16.85, 2.02, 2.33, 0.89, -0.21, 39],
    [-13.12, -16.33, 1.51, 1.61, 0.62, -0.52, 33],
    [-13.86, -15.73, 0.91, 1.18, 0.52, 0.33, 18],
    [-14.32, -13.48, 0.76, 1.52, 0.13, 0.22, 6],
    [-14.12, -11.41, 0.97, 1.16, 0.135, -0.54, 8],
    [-14.24, -10.13, 1.29, 1.49, 0.34, -0.53, 19],
    [-13.97, -8.07, 1.24, 0.79, 0.095, -0.21, 5],
    [-14.38, -6.79, 1.33, 1.19, 0.137, 0.11, 11],
    [-14.22, -4.88, 1.46, 1.08, 0.116, -0.42, 8],
    [-14.16, -2.974, 1.833, 1.32, 0.596, 0.16, 39],
    [-13.79, -2.55, 1.543, 0.87, 0.41, 0.42, 19],
    [-14.43, -1.81, 1.88, 1.8, 0.46, -0.19, 16],
    [-14.17, -0.55, 1.652, 1.233, 0.486, 0.19, 32],
    [-14.13, 0.572, 1.33, 0.94, 0.107, -0.54, 6],
    [-14.4, 2.64, 1.159, 0.982, 0.076, 0.24, 7],
    [-14.15, 3.753, 1.46, 0.931, 0.133, 0.45, 11],
    [-13.842, 6.195, 1.089, 1.362, 0.094, -0.53, 7],
    [-14.32, 7.728, 0.819, 1.493, 0.281, 0.34, 13],
    [-14.19, 8.483, 0.922, 1.358, 0.202, -0.57, 9],
    [-14.4, 10.288, 0.857, 0.977, 0.098, 0.47, 8],
    [-14.13, 11.081, 1.286, 0.876, 0.082, -0.34, 6],
    [-11.221, -17.313, 1.39, 1.23, 0.287, 0.15, 9],
    [-10.249, -17.15, 1.494, 1.16, 0.32, 0.23, 13],
    [-8.997, -17.386, 0.972, 0.916, 0.108, -0.49, 8],
    [-3.649, -17.106, 1.23, 1.53, 0.39, -0.08, 13],
    [-2.724, -17.083, 1.717, 1.3, 0.492, 0.19, 17],
    [-1.745, -17.146, 1.69, 1.377, 0.327, -0.36, 14],
    [-0.91, -17.29, 1.735, 1.106, 0.215, 0.38, 9],
    [1.328, -17.154, 1.341, 1.125, 0.122, 0.38, 7],
    [3.724, -17.21, 1.968, 1.04, 0.264, 0.04, 10],
    [4.64, -17.267, 1.36, 1.38, 0.321, 0.34, 8],
    [5.146, -15.908, 1.31, 1.23, 0.145, 0.26, 7],
    [4.635, -14.399, 1.181, 0.791, 0.112, -0.44, 6],
    [1.393, -14.102, 0.896, 0.682, 0.107, 0.52, 3],
    [-3.328, -13.114, 1.081, 0.517, 0.059, 0.24, 2],
    [-8.588, -13.531, 1.519, 0.811, 0.107, 0.28, 4],
  ],
  WEST_FLOOR_BOUNDS = [-14.483, -17.485, -11.842, 12.803],
  MAIN_FLOOR_BOUNDS = [-11.785, -17.485, 5.377, -12.843];
function floorEdgeMargin(x, z) {
  const [minX, minZ, maxX, maxZ] = x < -11.81 ? WEST_FLOOR_BOUNDS : MAIN_FLOOR_BOUNDS;
  return min(x - minX, maxX - x, z - minZ, maxZ - z);
}
function colliderInsetDepth(x, z) {
  let best = -100;
  for (const [centerX, centerZ, width, depth] of COLLIDER_RECTS)
    best = max(best, min(width * 0.5 - abs(centerX - x), depth * 0.5 - abs(centerZ - z)));
  return best;
}
function createRandomHelpers(kit, seed) {
  const rng = kit.rng(seed);
  return {
    rand: rng,
    range: (e, s) => e + (s - e) * rng(),
    pick: (e) => e[floor(rng() * e.length)],
    bell: () => (rng() + rng() + rng() - 1.5) * 0.696,
  };
}
function createMasonryFaceBatcher(parent, kit) {
  const batches = new Map(),
    tmpColor = new Color(),
    materials = {
      ivy: kit.mat("yardLeafIvy", 16777215, {
        map: "/env/yard/ivy.webp",
        side: 2,
        alphaTest: 0.36,
        roughness: 0.88,
      }),
      clay: kit.mat("kilnClay", 16777215, {
        map: "/art/breach-clay.webp",
        normalMap: "/art/breach-clay-n.webp",
        repeat: true,
        size: 0.36,
        roughness: 0.92,
        bump: 0.84,
      }),
      grit: kit.mat("litter-grit", 16777215, {
        map: "/art/litter-grit.webp",
        alphaTest: 0.37,
        roughness: 0.96,
      }),
      mud: kit.mat("litter-mud", 16777215, {
        map: "/art/litter-mud.webp",
        alphaTest: 0.11,
        roughness: 0.63,
        opacity: 0.66,
        transparent: true,
        depthWrite: false,
      }),
      contact: kit.mat("courtyardContact", 591364, {
        map: "/art/courtyard-contact.webp",
        transparent: true,
        opacity: 0.83,
        depthWrite: false,
        roughness: 1,
      }),
      glass: kit.mat("litter-clear", 16777215, {
        map: null,
        side: 2,
        roughness: 0.193,
        opacity: 0.53,
        metalness: 0.07,
        transparent: true,
        depthWrite: false,
      }),
    };
  function addFace(x, r, i, u = 0, uvs = null) {
    const batchKey = x + u;
    if (!batches.has(batchKey))
      batches.set(batchKey, {
        type: x,
        policy: u,
        position: [],
        color: [],
        uv: [],
        index: [],
      });
    const batch = batches.get(batchKey),
      baseIndex = batch.position.length / 3;
    tmpColor.setHex(r);
    let uAxis = 0,
      vAxis = 2;
    if (!uvs) {
      const [h, g, y] = i,
        k = g[0] - h[0],
        z = g[1] - h[1],
        w = g[2] - h[2],
        v = y[0] - h[0],
        S = y[1] - h[1],
        A = y[2] - h[2],
        M = abs(z * A - w * S),
        V = abs(w * v - k * A),
        P = abs(k * S - z * v);
      if (M > V && M > P) {
        uAxis = 2;
        vAxis = 1;
      } else {
        if (P > V) vAxis = 1;
      }
    }
    for (let h = 0; h < i.length; h++) {
      const g = i[h],
        y = g[3] ?? 1;
      batch.position.push(g[0], g[1], g[2]);
      batch.uv.push(uvs ? uvs[h][0] : g[uAxis], uvs ? uvs[h][1] : g[vAxis]);
      batch.color.push(tmpColor.r * y, tmpColor.g * y, tmpColor.b * y);
      if (h > 1) batch.index.push(baseIndex, baseIndex + h - 1, baseIndex + h);
    }
  }
  function finishBatches() {
    for (const x of batches.values()) {
      const r = new BufferGeometry();
      for (const u of ["position", "uv", "color"])
        r.setAttribute(u, new Float32BufferAttribute(x[u], u === "uv" ? 2 : 3));
      r.setIndex(x.index);
      r.computeVertexNormals();
      const i = new Mesh(r, materials[x.type] ?? kit.mat(x.type));
      i.name = "Dislodged masonry · " + x.type;
      i.userData.noBake = x.policy > 0;
      i.userData.noShadow = x.policy > 1;
      parent.add(i);
    }
  }
  return {
    face: addFace,
    finish: finishBatches,
  };
}
function buildRubbleHeightfield(emitFace, bounds, rng) {
  const [minX, minZ, maxX, maxZ] = bounds,
    cellsX = Math.ceil((maxX - minX) / 0.128),
    cellsZ = Math.ceil((maxZ - minZ) / 0.132),
    cellW = (maxX - minX) / cellsX,
    cellD = (maxZ - minZ) / cellsZ,
    heightGrid = Array.from(
      {
        length: cellsZ + 1,
      },
      (d, c) => {
        const f = minZ + c * cellD;
        return Array.from(
          {
            length: cellsX + 1,
          },
          (p, m) => {
            const h = minX + m * cellW;
            let g = 0;
            for (const [k, z, w, v, S, A] of COURTYARD_RUBBLE_MOUNDS) {
              if (abs(h - k) > w) continue;
              const M = (h - k) / w,
                V = (f - z - A * (h - k)) / v,
                P = 1 - sqrt(M * M + V * V);
              if (P > 0) g = max(g, S * P * (1.15 - 0.15 * P));
            }
            const y = sin(21 * h + 13 * f) * sin(31 * f + 7 * h) * 0.079 + 0.09 * cos(9 * h - 8 * f);
            g *= 1 + y + rng.range(-0.093, 0.093);
            g = min(g, 0.092 + max(0, colliderInsetDepth(h, f) + 0.1) * 1.24);
            if ((m === 0 && bounds === MAIN_FLOOR_BOUNDS) || m === cellsX || c === cellsZ) g = 0;
            return [h, g > 0.008 ? g : -0.007, f, rng.range(0.53, 1.04) * (0.46 + min(0.54, g * 6))];
          },
        );
      },
    );
  for (let d = 0; d < cellsZ; d++)
    for (let c = 0; c < cellsX; c++) {
      const f = heightGrid[d][c],
        p = heightGrid[d + 1][c],
        m = heightGrid[d + 1][c + 1],
        h = heightGrid[d][c + 1];
      if (!(max(f[1], p[1], m[1], h[1]) <= 0)) {
        emitFace("screed", 9930100, [f, p, m]);
        emitFace("screed", 9930100, [f, m, h]);
      }
    }
  return (d, c) => {
    const f = min(cellsX - 1e-5, max(0, (d - minX) / cellW)),
      p = min(cellsZ - 1e-5, max(0, (c - minZ) / cellD)),
      m = floor(f),
      h = floor(p),
      g = f - m,
      y = p - h,
      k = heightGrid[h][m][1],
      z = heightGrid[h + 1][m + 1][1],
      w = g > y ? heightGrid[h][m + 1][1] : heightGrid[h + 1][m][1];
    return max(0, k * (1 - max(g, y)) + z * min(g, y) + w * abs(g - y));
  };
}
function createLocalToWorld(posX, posY, posZ, yaw = 0, pitch = 0, roll = 0) {
  const rot = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, roll, "YXZ")).elements;
  return (x, y, z, shade = 1) => [
    posX + rot[0] * x + rot[4] * y + rot[8] * z,
    posY + rot[1] * x + rot[5] * y + rot[9] * z,
    posZ + rot[2] * x + rot[6] * y + rot[10] * z,
    shade,
  ];
}
const UNIT_QUAD_UVS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
function addFloorDecal(addFace, materialType, color, posX, posZ, width, depth, yaw, posY) {
  const toWorld = createLocalToWorld(posX, posY, posZ, yaw),
    halfW = width * 0.5,
    halfD = depth * 0.5,
    corners = [
      toWorld(-halfW, 0, halfD),
      toWorld(halfW, 0, halfD),
      toWorld(halfW, 0, -halfD),
      toWorld(-halfW, 0, -halfD),
    ];
  if (corners.every((c) => floorEdgeMargin(c[0], c[2]) >= 0))
    addFace(materialType, color, corners, 2, UNIT_QUAD_UVS);
}
function addCourtyardRubbleChunk(
  addFace,
  rng,
  toWorld,
  width,
  height,
  depth,
  type,
  color,
  policy = 0,
  capColor = null,
) {
  const { range: range } = rng,
    halfW = width * 0.5,
    halfD = depth * 0.5,
    cuts = Array.from(
      {
        length: 8,
      },
      () => range(0.025, 0.485),
    ),
    outline = [
      [-halfW + halfW * cuts[0], halfD],
      [halfW - halfW * cuts[1], halfD],
      [halfW, halfD - halfD * cuts[2]],
      [halfW, -halfD + halfD * cuts[3]],
      [halfW - halfW * cuts[4], -halfD],
      [-halfW + halfW * cuts[5], -halfD],
      [-halfW, -halfD + halfD * cuts[6]],
      [-halfW, halfD - halfD * cuts[7]],
    ],
    bevel = min(width, depth, height) * range(0.057, 0.142),
    bottomRing = [],
    midRing = [],
    topRing = [];
  for (const [y, k] of outline) {
    bottomRing.push(toWorld(y * range(0.87, 1), -height * 0.5, k * range(0.91, 1), range(0.23, 0.52)));
    midRing.push(toWorld(y, height * 0.5 - bevel * range(0.56, 1.38), k, range(0.61, 0.95)));
    topRing.push(toWorld(y * (1 - bevel / halfW), height * 0.5, k * (1 - bevel / halfD), range(0.83, 1.1)));
  }
  for (let y = 0; y < 8; y++) {
    const k = (y + 1) % 8;
    addFace(type, color, [bottomRing[y], bottomRing[k], midRing[k], midRing[y]], policy);
    addFace(type, color, [midRing[y], midRing[k], topRing[k], topRing[y]], policy);
  }
  addFace(capColor ? "ivory" : type, capColor ?? color, topRing, policy);
  if (policy === 0) addFace(type, color, bottomRing.reverse(), policy);
}
function orientChunkToGround(heightAt, posX, posZ, width, height, depth, yaw, rng) {
  const widthDirX = width * 0.4 * cos(yaw),
    widthDirZ = -width * 0.4 * sin(yaw),
    depthDirX = depth * 0.4 * sin(yaw),
    depthDirZ = depth * 0.4 * cos(yaw),
    slopeAngle = (g, y, k) => atan2(heightAt(posX + g, posZ + y) - heightAt(posX - g, posZ - y), k),
    groundY = heightAt(posX, posZ),
    tiltJitter = groundY > 0.015 ? 0.18 : 0.026,
    roll = slopeAngle(widthDirX, widthDirZ, width) + rng.range(-tiltJitter, tiltJitter),
    pitch = -slopeAngle(depthDirX, depthDirZ, depth) + rng.range(-tiltJitter, tiltJitter),
    embedDepth = min(groundY, height * (0.18 + rng.rand() * 0.29));
  return createLocalToWorld(posX, groundY + height * 0.5 - embedDepth + 7e-4, posZ, yaw, pitch, roll);
}
function scatterCourtyardRubbleChunks(addFace, heightAt, kit) {
  for (const [x, [r, i, u, b, , d, c]] of COURTYARD_RUBBLE_MOUNDS.entries()) {
    const f = createRandomHelpers(kit, 9846785 + x),
      { rand: p, range: m, bell: h, pick: g } = f,
      isBreachMound = abs(r + 14) < 0.85 && abs(i + 1.79) < 2.13,
      clayChance = isBreachMound ? 0.72 : i < -15.1 ? 0.39 : 0.18;
    for (let z = 0; z < 6; z++) {
      const w = r + u * h() * 1.38,
        v = i + b * h() * 1.62 + d * (w - r),
        S = m(0.46, 1.43),
        A = S * m(0.34, 0.91);
      addFloorDecal(
        addFace,
        z % 2 ? "grit" : "mud",
        z % 2 ? 12366236 : 10128757,
        w,
        v,
        S,
        A,
        m(0, PI),
        m(0.0046, 0.0063),
      );
    }
    for (let z = 0; z < c * 17; z++) {
      const w = z < c,
        v = !w && z < c * 6,
        S = w ? 1.18 : v ? 1.55 : 2.08,
        A = r + u * S * h(),
        M = i + b * S * h() + d * (A - r);
      if (floorEdgeMargin(A, M) < 0.017 || (abs(A + 6.4) < 1.76 && M < -15)) continue;
      const terrainY = heightAt(A, M),
        obstacleInset = colliderInsetDepth(A, M),
        isClay = p() < clayChance,
        isTile = !isClay && p() < (isBreachMound ? 0.16 : 0.36),
        material = isClay ? "clay" : isTile ? "ivory" : p() < 0.49 ? "plaster" : "concrete",
        color = g(
          isClay
            ? CLAY_COLORS
            : isTile
              ? COURTYARD_TILE_COLORS
              : material === "plaster"
                ? PLASTER_COLORS
                : CONCRETE_COLORS,
        );
      let chunkWidth = w ? m(0.109, isClay ? 0.266 : 0.371) : v ? m(0.038, 0.148) : m(0.009, 0.051);
      if (obstacleInset < 0.15 && terrainY > 0.071) chunkWidth *= 0.73;
      const chunkDepth = chunkWidth * m(0.37, 0.95);
      if (floorEdgeMargin(A, M) < hypot(chunkWidth, chunkDepth) * 0.58) continue;
      const chunkThickness = isTile ? min(0.037, 0.188 * chunkWidth) : chunkWidth * m(0.216, 0.525),
        chunkYaw = m(0, 2 * PI);
      if (w) {
        const L = orientChunkToGround(heightAt, A, M, chunkWidth, chunkThickness, chunkDepth, chunkYaw, f);
        addCourtyardRubbleChunk(
          addFace,
          f,
          L,
          chunkWidth,
          chunkThickness,
          chunkDepth,
          isTile ? "screed" : material,
          isTile ? 11839120 : color,
          chunkWidth > 0.145 ? 0 : 1,
          isTile ? color : null,
        );
      } else {
        const L = createLocalToWorld(A, max(0, terrainY - chunkThickness * 0.32) + 85e-5, M, chunkYaw),
          isGlass = p() < (isBreachMound ? 0.16 : 0.056),
          chunkType = isGlass ? "glass" : material,
          chunkColor = isGlass ? g([6323564, 10205101, 12638134, 13226696]) : color,
          chunkHeight = isGlass ? chunkThickness * 0.47 : chunkThickness,
          cornerCount = v ? 5 : 3,
          baseRing = [],
          topRing = [];
        for (let z0 = 0; z0 < cornerCount; z0++) {
          const E1 = ((z0 + m(-0.17, 0.17)) * 2 * PI) / cornerCount,
            D1 = cos(E1) * chunkWidth * m(0.31, 0.52),
            F2 = -sin(E1) * chunkDepth * m(0.32, 0.54);
          baseRing.push(L(D1, -min(0.001, terrainY), F2, m(0.19, 0.59)));
          if (v) topRing.push(L(D1 * 0.75, chunkHeight * m(0.59, 1.21), F2 * 0.8, m(0.76, 1.12)));
        }
        const apexPoint = L(chunkWidth * 0.078, chunkHeight, chunkDepth * 0.08, m(0.86, 1.12)),
          policy = chunkWidth > 0.082 && !isGlass ? 1 : 2;
        for (let z0 = 0; z0 < cornerCount; z0++) {
          const E1 = (z0 + 1) % cornerCount,
            D1 = [baseRing[z0], baseRing[E1]];
          if (v) D1.push(topRing[E1], topRing[z0]);
          else D1.push(apexPoint);
          addFace(chunkType, chunkColor, D1, policy);
        }
        if (v) addFace(chunkType, chunkColor, topRing, policy);
      }
      if (chunkWidth > 0.052 && terrainY < 0.012)
        addFloorDecal(
          addFace,
          "contact",
          16777215,
          A,
          M,
          chunkWidth * 1.67,
          chunkDepth * 1.71,
          chunkYaw,
          m(0.0025, 0.0047),
        );
    }
  }
  const dustRng = createRandomHelpers(kit, 628424),
    { range: dustRange, rand: dustRand, pick: dustPick } = dustRng;
  for (const x of [WEST_FLOOR_BOUNDS, MAIN_FLOOR_BOUNDS]) {
    const [r, i, u, b] = x;
    for (let d = 0; d < 1760; d++) {
      const c = dustRange(r + 0.032, u - 0.032),
        f = dustRange(i + 0.032, b - 0.032);
      if (
        abs(c + 6.4) < 1.62 ||
        heightAt(c, f) > 0.003 ||
        sin(c * 14 + f * 2.7) + sin(f * 16 - c * 6.2) + cos(c * 4.3 - f * 3.1) < dustRange(-1.85, 0.89)
      )
        continue;
      const m = dustRange(0.007, 0.032),
        h = createLocalToWorld(c, dustRange(0.0014, 0.0039), f, dustRange(0, PI * 2)),
        g = dustRand() < 0.36;
      addFace(
        g ? "ivory" : "screed",
        dustPick(g ? COURTYARD_TILE_COLORS : CONCRETE_COLORS),
        [
          h(-m * 0.38, 0, 0, 0.62),
          h(m * 0.76, 0, m * 0.26, 0.71),
          h(m * dustRange(-0.18, 0.25), 0.002, -m * dustRange(0.13, 0.73), 1.18),
        ],
        2,
      );
    }
  }
}
function addTransformedGroup(parent, posX, posY, posZ, yaw = 0, pitch = 0, roll = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.set(pitch, yaw, roll, "YXZ");
  parent.add(group);
  return group;
}
function createDebrisPropKit(scene, kit, seed) {
  const rng = createRandomHelpers(kit, seed);
  return {
    scene: scene,
    kit: kit,
    box: (parent, r, i, u, b, d, c, f, p, m = 0) => {
      const h = kit.box(parent, r, i, u, b, d, c, f, p, m);
      h.userData.uvOffset = [rng.rand(), rng.rand()];
      if (c * f * p < 64e-6) h.userData.noBake = true;
      return h;
    },
    wire: (parent, r, i, u = 12094823, b = "rust", d = 5) => {
      const c = r.map((y) => new Vector3(...y)),
        f = new CatmullRomCurve3(c),
        p = new TubeGeometry(f, Math.max(3, r.length * 2 - 2), i, d, false),
        m = p.attributes.uv,
        h = f.getLength();
      for (let y = 0; y < m.count; y++) m.setXY(y, m.getX(y) * h, m.getY(y) * i * PI * 2);
      const g = new Mesh(p, kit.mat(b, u));
      g.userData.uvOffset = [rng.rand(), rng.rand()];
      g.userData.noBake = i < 0.018;
      parent.add(g);
      return g;
    },
    bolt: (parent, r, i, u, b = 0.012, d = 0.009) => {
      const c = kit.rod(parent, "iron", 8615012, [r, i, u], [r, i, u + d], b, 6);
      c.userData.noBake = true;
    },
    ...rng,
  };
}
function addExtrudedPolygon(
  addFace,
  toWorld,
  outline,
  bottomY,
  topY,
  sideType,
  sideColor,
  topType = sideType,
  topColor = sideColor,
) {
  const outline2D = outline.map(([c, f]) => new Vector2(c, f)),
    triangles = ShapeUtils.triangulateShape(outline2D, []),
    bottomVerts = outline.map(([c, f]) => toWorld(c, f, bottomY, 0.51)),
    topVerts = outline.map(([c, f]) => toWorld(c, f, topY, 0.91));
  for (const [c, f, p] of triangles) {
    addFace(topType, topColor, [topVerts[c], topVerts[f], topVerts[p]]);
    addFace(sideType, sideColor, [bottomVerts[p], bottomVerts[f], bottomVerts[c]]);
  }
  for (let c = 0; c < outline.length; c++) {
    const f = (c + 1) % outline.length;
    addFace(sideType, sideColor, [bottomVerts[c], bottomVerts[f], topVerts[f], topVerts[c]]);
  }
}
function addBrickCourseFragment(addFace, props, posX, posY, posZ, yaw, pitch, roll, rows) {
  const group = addTransformedGroup(props.scene, posX, posY, posZ, yaw, pitch, roll),
    toWorld = createLocalToWorld(posX, posY, posZ, yaw, pitch, roll),
    localPoint = (h, g, y) => (k, z, w, v) => toWorld(h + k, g + z, y + w, v),
    rowSpacing = 0.0846,
    firstRowOffset = -rowSpacing * rows.length * 0.5;
  for (const [h, [g, y]] of rows.entries()) {
    const k = firstRowOffset + rowSpacing * (h + 0.5);
    let z = g;
    for (let v = 0; v < y; v++) {
      const isLastBrick = v === y - 1,
        brickLength = isLastBrick ? props.range(0.084, 0.231) : 0.231,
        brickDepth = props.range(0.179, 0.207),
        brickHeight = props.range(0.068, 0.076),
        brickPos = localPoint(z + brickLength * 0.5, k, props.range(-0.005, 0.006));
      addCourtyardRubbleChunk(
        addFace,
        props,
        brickPos,
        brickLength - 0.009,
        brickHeight,
        brickDepth,
        "clay",
        props.pick(CLAY_COLORS),
      );
      if (!isLastBrick)
        props.box(group, "screed", 10193528, z + brickLength, k, 0, 0.022, brickHeight + 0.007, 0.172);
      z += brickLength;
    }
    const w = z - g;
    if (h + 1 < rows.length)
      props.box(group, "screed", 12036756, g + w * 0.5, k + rowSpacing * 0.5, 0, w - 0.044, 0.019, 0.17);
  }
  const slabStartX = rows[1][0],
    slabZ = firstRowOffset + rowSpacing,
    slabOutline = [
      [slabStartX + 0.082, slabZ - 0.013],
      [slabStartX + 0.176, slabZ + 0.003],
      [slabStartX + 0.174, slabZ - 0.018],
      [slabStartX + 0.406, slabZ - 0.043],
      [slabStartX + 0.51, slabZ + 0.037],
      [slabStartX + 0.461, slabZ + 0.069],
      [slabStartX + 0.48, slabZ + 0.091],
      [slabStartX + 0.35, slabZ + 0.101],
      [slabStartX + 0.32, slabZ + 0.164],
      [slabStartX + 0.204, slabZ + 0.169],
      [slabStartX + 0.162, slabZ + 0.125],
      [slabStartX + 0.043, slabZ + 0.081],
    ];
  addExtrudedPolygon(addFace, toWorld, slabOutline, 0.076, 0.114, "screed", 9864567, "plaster", 13746856);
  for (const h of [-1, 1]) {
    const g = rows[1][0] + 0.231 * rows[1][1] * 0.637;
    props.wire(
      group,
      [
        [g, slabZ, 0.089],
        [g + 0.09, slabZ - 0.008, 0.118],
        [g + 0.139, slabZ + 0.075 * h, 0.137],
        [g + 0.24, slabZ + 0.114 * h, 0.143],
        [g + 0.287, slabZ + 0.121 * h, 0.128],
      ],
      0.0065,
      props.pick(WIRE_COLORS),
    );
  }
}
function addBentGrilleCluster(addFace, props) {
  addBrickCourseFragment(addFace, props, -13.862, 0.413, -2.899, 1.321, -0.491, -0.308, [
    [-0.44, 3],
    [-0.321, 3],
    [-0.44, 4],
    [-0.321, 3],
    [-0.217, 2],
  ]);
  addBrickCourseFragment(addFace, props, -13.818, 0.264, -0.777, 1.836, -0.536, 0.284, [
    [-0.313, 3],
    [-0.417, 3],
    [-0.304, 3],
    [-0.187, 2],
  ]);
  const grilleRoot = addTransformedGroup(props.scene, -13.79, 0.511, -0.666, 1.688, -0.819, 0.196);
  buildBrokenWindowWall(grilleRoot, props.kit, {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    width: 0.906,
    height: 0.734,
    cols: 2,
    rows: 2,
    seed: 4920,
    loss: 0.61,
    bent: true,
  });
  const { box: box, wire: wire, bolt: bolt } = props;
  for (const x of [-1, 1]) {
    const r = x * 0.357;
    box(grilleRoot, "iron", 6444102, r, 0.327, 0.055, 0.062, 0.119, 0.018);
    bolt(grilleRoot, r, 0.283, 0.064, 0.009);
    wire(
      grilleRoot,
      [
        [r, 0.357, 0.058],
        [r, 0.38, 0.065],
        [r, 0.376, 0.096],
        [r, 0.342, 0.101],
        [r, 0.336, 0.084],
      ],
      0.012,
      11504737,
      "rust",
      7,
    );
  }
  wire(
    grilleRoot,
    [
      [0.399, 0.157, 0.028],
      [0.377, 0.149, 0.112],
      [0.295, 0.128, 0.145],
      [0.263, 0.084, 0.162],
    ],
    0.011,
  );
  box(grilleRoot, "iron", 6311482, 0.404, 0.125, 0.043, 0.046, 0.128, 0.017);
  for (const x of [-0.04, 0.04]) bolt(grilleRoot, 0.404, 0.119 + x, 0.051, 0.007);
  const wireGroup = addTransformedGroup(props.scene, -13.97, 0.41, -2.969, 1.443, -0.13, -0.25);
  for (const x of [0, 0.151])
    wire(
      wireGroup,
      [
        [-0.33, x + 0.04, 0.07],
        [-0.042, x + 0.037, 0.1],
        [0.29, x, 0.138],
        [0.417, x + 0.067, 0.185],
        [0.49, x + 0.145, 0.17],
        [0.636, x + 0.154, 0.107],
      ],
      0.011,
      props.pick(WIRE_COLORS),
      "rust",
      7,
    );
  for (const x of [0.18, 0.309, 0.402]) {
    const r = x > 0.4 ? 0.057 : 0.007;
    wire(
      wireGroup,
      [
        [x - 0.027, r - 0.05, 0.162],
        [x, r, 0.138],
        [x + 0.037, r + 0.171, 0.141],
        [x + 0.029, r + 0.174, 0.167],
        [x, r + 0.093, 0.197],
        [x - 0.027, r - 0.029, 0.195],
      ],
      0.004,
      9598046,
      "iron",
    );
  }
}
function addBrickArch(addFace, props, posX, posY, posZ, yaw, pitch, roll, stoneCount) {
  const toWorld = createLocalToWorld(posX, posY, posZ, yaw, pitch, roll),
    polarPoint = (c, f) => [c * sin(f), c * cos(f) - 1.51];
  function arcStrip(c, f, p, m) {
    const h = [];
    for (let g = 0; g <= 4; g++) h.push(polarPoint(c, p + ((m - p) * g) / 4));
    for (let g = 4; g >= 0; g--) h.push(polarPoint(f, p + ((m - p) * g) / 4));
    return h;
  }
  const stoneAngle = PI / 19;
  addExtrudedPolygon(
    addFace,
    toWorld,
    arcStrip(1.405, 1.588, -stoneCount * stoneAngle * 0.5, stoneCount * stoneAngle * 0.5),
    -0.11,
    0.016,
    "concrete",
    12430483,
  );
  for (let c = 0; c < stoneCount; c++) {
    const f = (c - 0.5 * stoneCount) * stoneAngle + 0.003,
      p = f + stoneAngle - 0.006,
      m = c === floor(stoneCount * 0.5),
      h = m ? 0.082 : 0.057,
      g = arcStrip(m ? 1.365 : 1.393, m ? 1.647 : 1.576, f, p);
    if (c === 0) {
      g[0][0] += 0.046;
      g[0][1] += 0.051;
    }
    if (c === stoneCount - 1) {
      g[5][0] -= 0.058;
      g[5][1] -= 0.033;
    }
    addExtrudedPolygon(
      addFace,
      toWorld,
      g,
      0.008,
      h,
      "plaster",
      props.pick(PLASTER_COLORS),
      "paint",
      props.pick(PLASTER_COLORS),
    );
    if (c === 0 || props.rand() > 0.18)
      addExtrudedPolygon(
        addFace,
        toWorld,
        arcStrip(1.552, 1.601, f + 0.008, p),
        h - 0.018,
        h + 0.023,
        "paint",
        12102548,
      );
    if (c > 0)
      addExtrudedPolygon(
        addFace,
        toWorld,
        arcStrip(1.423, 1.448, f, p - 0.004),
        h,
        h + 0.012,
        "lagoon",
        10661257,
      );
  }
}
function addRustyTruss(props) {
  const { scene: scene, box: box, wire: wire, bolt: bolt } = props,
    trussRoot = addTransformedGroup(scene, -13.177, 0.726, -16.138, -0.512, -0.564, -0.336);
  for (const r of [-1, 1]) {
    const i = r * 0.19,
      u = r < 0 ? 1.884 : 1.428,
      b = -0.941 + u * 0.5;
    box(trussRoot, "rust", 13415314, b, i, 0, u, 0.016, 0.085);
    box(trussRoot, "iron", 6644569, b, i - 0.023 * r, 0.036, u, 0.062, 0.013);
    box(trussRoot, "iron", 8615528, b, i + 0.007 * r, -0.037, u, 0.021, 0.017);
    for (let d = 0; d < 5; d++) {
      const c = -0.834 + 0.283 * d;
      box(trussRoot, "rust", 12820862, c, i - 0.032 * r, 0.045, 0.112, 0.087, 0.009);
      for (const f of [-0.029, 0.029]) bolt(trussRoot, c + f, i - 0.012 * r, 0.051, 0.009);
    }
  }
  for (let r = 0; r < 5; r++) {
    const i = -0.838 + r * 0.283,
      u = r % 2 === 0 ? 1 : -1,
      b = addTransformedGroup(trussRoot, i + 0.1415, 0, 0.023, 0, 0, atan2(0.343 * u, 0.283));
    box(b, "rust", 11637364, 0, 0, 0, 0.45, 0.041, 0.013);
    box(b, "iron", 7562070, 0, -0.013, -0.012, 0.45, 0.012, 0.022);
    for (const d of [-1, 1]) bolt(b, d * 0.19, 0, 0.008, 0.01);
  }
  const endPlate = addTransformedGroup(trussRoot, -0.812, -0.035, 0.013, 0.047, 0, -0.029);
  box(endPlate, "iron", 6837832, 0, 0, 0.047, 0.165, 0.49, 0.023);
  box(endPlate, "rust", 12815972, 0, 0.187, 0.055, 0.204, 0.039, 0.024);
  for (let r = 0; r < 5; r++)
    for (const i of [-1, 1]) bolt(endPlate, 0.052 * i, -0.196 + r * 0.089, 0.062, 0.012);
  for (const [r, i, u, b] of [
    [0.622, 0.171, -0.279, 0.316],
    [0.807, 0.045, -1.131, 0.38],
    [0.863, -0.061, 0.804, 0.32],
  ]) {
    const d = addTransformedGroup(trussRoot, r, i, 0.005, 0.28, 0, u);
    box(d, "rust", 11766365, 0, 0, 0, b, 0.018, 0.063);
    box(d, "iron", 7692618, 0, 0.011, 0.029, b, 0.037, 0.011);
  }
  const cablePath = [
    [-0.84, 0.203, 0.075],
    [-0.56, 0.092, 0.154],
    [-0.359, -0.084, 0.156],
    [-0.189, -0.144, 0.102],
    [0.186, -0.197, 0.038],
    [0.444, -0.227, 0.092],
    [0.703, -0.375, 0.073],
  ];
  wire(trussRoot, cablePath, 0.011, 3749421, "iron", 7);
  wire(
    trussRoot,
    cablePath.map(([r, i, u]) => [r - 0.025, i * 1.1, u + 0.031]),
    0.006,
    11308645,
  );
}
function addBentGrilleClusterWithArches(addFace, props) {
  addBrickCourseFragment(addFace, props, -13.731, 0.733, -16.592, 0.571, 0.214, -0.421, [
    [-0.48, 4],
    [-0.588, 5],
    [-0.479, 4],
    [-0.366, 4],
    [-0.253, 3],
    [-0.366, 3],
  ]);
  const grilleRoot = addTransformedGroup(props.scene, -13.94, 1.137, -16.272, 1.476, -0.31, -0.139);
  buildBrokenWindowWall(grilleRoot, props.kit, {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    width: 1.784,
    height: 1.693,
    cols: 4,
    rows: 4,
    seed: 1665,
    loss: 0.6,
    bent: true,
  });
  for (const e of [-1, 1]) {
    props.box(grilleRoot, "rust", 12951676, e * 0.85, -0.211, 0.065, 0.132, 0.179, 0.025);
    for (const s of [-1, 1]) props.bolt(grilleRoot, e * 0.85, -0.211 + s * 0.048, 0.077);
    props.wire(
      grilleRoot,
      [
        [e * 0.841, -0.202, 0.078],
        [e * 0.792, -0.214, 0.139],
        [e * 0.698, -0.337, 0.189],
        [e * 0.66, -0.391, 0.127],
      ],
      0.013,
    );
  }
  addRustyTruss(props);
  addBrickArch(addFace, props, -13.19, 0.417, -15.703, 0.189, -0.712, -0.378, 6);
  addBrickArch(addFace, props, -13.137, 0.346, -16.825, -0.42, -0.33, 0.217, 4);
  addBrickCourseFragment(addFace, props, -10.492, 0.248, -17.046, -0.205, -0.395, -0.116, [
    [-0.388, 4],
    [-0.491, 4],
    [-0.378, 4],
    [-0.261, 3],
  ]);
}
function getFloorTilePalette(cellX, cellZ) {
  const centerX = cellX + 0.5,
    centerZ = cellZ + 0.5,
    paletteLight = [15326647, 15655356, 13287584],
    paletteWhite = [14985809, 13736525, 12755044],
    paletteDark = [3163731, 2571335, 3164503],
    paletteMid = [6068365, 5016195, 5079164];
  if (cellZ === 8 || cellZ === -9) return paletteWhite;
  if (cellZ === 7 || cellZ === -8) return paletteDark;
  const waveEdge = centerZ + 2.55 - sin(centerX * 0.364) * 0.98;
  if (waveEdge < 0) return waveEdge < -3 ? paletteDark : waveEdge < -1.05 ? paletteMid : paletteLight;
  const radialDist = hypot(centerX, centerZ + 1.89);
  if (radialDist < 4.2) return paletteWhite;
  if (radialDist < 5.24) return paletteLight;
  if (radialDist < 6.12) return paletteDark;
  const angularBand = sin(atan2(centerZ + 1.89, centerX) * 13);
  return angularBand > 0.24 ? paletteWhite : angularBand > -0.47 ? paletteLight : paletteMid;
}
function addTileFloorPatch(addFace, props, posX, posY, posZ, yaw, pitch, roll, columnOffset, outlineCells) {
  const toWorld = createLocalToWorld(posX, posY, posZ, yaw, pitch, roll),
    outlineMeters = outlineCells.map(([f, p]) => [(f - columnOffset) * 0.037, p * 0.037]);
  addExtrudedPolygon(addFace, toWorld, outlineMeters, -0.101, -0.021, "concrete", 11379085);
  addExtrudedPolygon(addFace, toWorld, outlineMeters, -0.023, 0, "screed", 8418400, "screed", 6248007);
  function insidePolygon(f, p) {
    let m = false;
    for (let h = 0; h < outlineCells.length; h++) {
      const [g, y] = outlineCells[h],
        [k, z] = outlineCells[(h + 1) % outlineCells.length];
      if (y > p != z > p && f < ((k - g) * (p - y)) / (z - y) + g) m = !m;
    }
    return m;
  }
  for (let f = -34; f < 34; f++)
    for (let p = -9; p < 9; p++) {
      if (!insidePolygon(f + 0.5, p + 0.5) || props.rand() < 0.057) continue;
      const m =
        Number(insidePolygon(f, p)) +
        Number(insidePolygon(f + 1, p)) +
        Number(insidePolygon(f, p + 1)) +
        Number(insidePolygon(f + 1, p + 1));
      if (m < 2 || (m < 4 && props.rand() < 0.52)) continue;
      const h = (f - columnOffset + 0.5) * 0.037,
        g = (p + 0.5) * 0.037,
        y = props.range(0.0154, 0.0178),
        k = props.range(0.006, 0.011),
        z = props.range(0.77, 1.095),
        tileColor = props.pick(getFloorTilePalette(f, p)),
        jitterX = props.range(-0.0014, 0.0014),
        jitterZ = props.range(-0.0016, 0.0016),
        bottomRing = [],
        topRing = [],
        tileFootprint = [
          [-y, -y],
          [y, -y],
          [y, y],
          [-y, y],
        ];
      if (props.rand() < 0.092) tileFootprint.splice(2, 1, [y, y * 0.11], [y * 0.25, y]);
      for (const [P, _] of tileFootprint) {
        const T = h + P + (jitterX * _) / y,
          R = g + _ + (jitterZ * P) / y;
        bottomRing.push(toWorld(T, R, -2e-4, 0.42));
        topRing.push(toWorld(T, R, k + props.range(-9e-4, 9e-4), z));
      }
      for (let P = 0; P < tileFootprint.length; P++) {
        const _ = (P + 1) % tileFootprint.length;
        addFace("ivory", tileColor, [bottomRing[P], bottomRing[_], topRing[_], topRing[P]], 2);
      }
      addFace("ivory", tileColor, topRing, 2);
    }
}
function addTilePatchesAndBeam(addFace, props) {
  addTileFloorPatch(addFace, props, -2.631, 0.525, -16.861, -0.121, -0.607, 0.198, 0, [
    [-14, -9],
    [11, -9],
    [11, -7],
    [14, -7],
    [14, -4],
    [17, -3],
    [16, 3],
    [14, 3],
    [14, 7],
    [12, 7],
    [12, 9],
    [-16, 9],
    [-16, 6],
    [-18, 6],
    [-18, 3],
    [-15, 3],
    [-15, -1],
    [-13, -2],
    [-13, -5],
    [-14, -5],
  ]);
  addTileFloorPatch(addFace, props, -3.672, 0.318, -16.959, 0.488, -0.928, -0.293, -25, [
    [-31, -9],
    [-16, -9],
    [-16, -6],
    [-14, -6],
    [-14, -3],
    [-16, -1],
    [-16, 2],
    [-19, 2],
    [-19, 5],
    [-17, 5],
    [-17, 9],
    [-31, 9],
    [-31, 2],
    [-32, 1],
    [-32, -3],
    [-31, -3],
  ]);
  addTileFloorPatch(addFace, props, -1.69, 0.211, -16.663, -0.398, -1.327, 0.146, 24, [
    [18, -6],
    [27, -6],
    [31, -3],
    [31, 6],
    [25, 6],
    [24, 4],
    [19, 4],
    [19, -1],
    [17, -1],
    [17, -3],
  ]);
  const { scene: scene, wire: wire, box: box, bolt: bolt } = props,
    beamRoot = addTransformedGroup(scene, -2.65, 0.371, -17.167, -0.007, -0.317, 0.241);
  box(beamRoot, "paint", 12038028, 0, 0.104, 0, 2.073, 0.164, 0.125);
  box(beamRoot, "lagoon", 10663075, 0, 0.157, 0.068, 2.08, 0.039, 0.043);
  box(beamRoot, "iron", 11835479, 0, 0.113, 0.083, 2.063, 0.017, 0.024);
  for (const x of [-0.911, -0.618, 0.032, 0.694, 0.944]) bolt(beamRoot, x, 0.135, 0.093, 0.008);
  for (const x of [0, 0.101]) {
    const r = [
      [-0.184, 0.114 + x, 0.01],
      [0.227, 0.153 + x, 0.007],
      [0.701, 0.159 + x, 0.018],
      [0.989, 0.184 + x, 0.079],
      [1.124, 0.142 + x, 0.123],
      [1.197, 0.038 + x, 0.073],
    ];
    wire(beamRoot, r, 0.008, 9659716);
  }
  for (const x of [0.904, 1.052])
    wire(
      beamRoot,
      [
        [x, 0.126, 0.041],
        [x + 0.014, 0.163, 0.086],
        [x + 0.015, 0.256, 0.108],
        [x, 0.311, 0.083],
        [x - 0.014, 0.282, 0.069],
      ],
      0.004,
    );
}
function addServiceLabelPlate(
  props,
  parent,
  posX,
  posY,
  posZ,
  plateWidth,
  plateHeight,
  atlasOffsetY,
  rollAngle,
) {
  const plate = addTransformedGroup(parent, posX, posY, posZ, 0, 0, rollAngle);
  props.box(plate, "rust", 13612693, 0, 0, 0, plateWidth + 0.006, plateHeight + 0.006, 0.006);
  const geometry = new PlaneGeometry(plateWidth, plateHeight),
    uvAttr = geometry.attributes.uv;
  for (let c = 0; c < uvAttr.count; c++)
    uvAttr.setXY(
      c,
      (1699 + uvAttr.getX(c) * 346) / 2048,
      1 - (atlasOffsetY + 125 - uvAttr.getY(c) * 122) / 1024,
    );
  const labelMesh = new Mesh(
    geometry,
    props.kit.mat("serviceLabels", 16777215, {
      map: "/art/services.webp",
      roughness: 0.71,
    }),
  );
  labelMesh.position.z = 0.0036;
  labelMesh.userData.noShadow = labelMesh.userData.noBake = true;
  plate.add(labelMesh);
  for (const c of [-1, 1]) props.bolt(plate, c * (plateWidth * 0.5 - 0.005), 0, 0.004, 0.003, 0.003);
}
function addExtractorFan(addFace, props) {
  const { scene: scene, kit: kit, wire: wire, box: box, bolt: bolt } = props,
    pose = [4.266, 0.477, -17.083, -0.166, -0.324, -0.187],
    fanRoot = addTransformedGroup(scene, ...pose),
    toWorld = createLocalToWorld(...pose),
    polarPoint = (c, f, p, m) => toWorld(c * cos(f), c * sin(f), p, m),
    segments = 48;
  for (let c = 0; c < segments; c++) {
    const f = (2 * PI * c) / segments,
      p = (2 * PI * (c + 1)) / segments,
      m = (z) => polarPoint(0.378 / max(abs(cos(z)), abs(sin(z))), z, 0.05, 0.91),
      h = (z, w, v = 1) => [polarPoint(z, f, w, v), polarPoint(z, p, w, v)],
      g = h(0.346, 0.061),
      y = h(0.326, -0.158, 0.44),
      k = h(0.34, 0.094);
    addFace("iron", 9345418, [m(f), m(p), g[1], g[0]]);
    addFace("iron", 6843222, [g[0], g[1], k[1], k[0]]);
    addFace("rust", 12756081, [k[0], k[1], y[1], y[0]]);
    addFace("rust", 7955542, [y[0], y[1], k[1], k[0]]);
    if (c % 4 === 0) bolt(fanRoot, 0.363 * cos(f), 0.363 * sin(f), 0.055, 0.009);
  }
  for (const c of [-1, 1]) {
    box(fanRoot, "rust", 10385494, 0.377 * c, 0, 0.015, 0.013, 0.752, 0.083);
    box(fanRoot, "iron", 9672836, 0, 0.377 * c, 0.019, 0.76, 0.014, 0.083);
    box(fanRoot, "rust", 12290914, 0, 0.369 * c, 0.063, 0.76, 0.016, 0.009);
    for (const f of [-1, 1]) bolt(fanRoot, c * 0.351, f * 0.35, 0.048, 0.014, 0.012);
  }
  addServiceLabelPlate(props, fanRoot, 0.272, 0.314, 0.062, 0.133, 0.046, 0, 0.01);
  for (const [c, f, p, m] of [
    [-0.167, -0.018, 0.116, 4474942],
    [-0.018, 0.017, 0.089, 10261374],
    [0.017, 0.043, 0.071, 10128251],
    [0.038, 0.052, 0.023, 9663053],
  ])
    kit.rod(fanRoot, "iron", m, [0, 0, c], [0, 0, f], p, p < 0.03 ? 6 : 20);
  for (let c = 0; c < 6; c++) {
    const f = (c * PI) / 3 + 0.21,
      p = addTransformedGroup(fanRoot, 0, 0, -0.134, 0, 0, f + 0.21);
    box(p, "iron", 6644307, 0.204, 0, 0, 0.259, 0.041, 0.018);
    bolt(fanRoot, 0.058 * cos(f), 0.058 * sin(f), 0.044, 0.006);
    for (let m = 0; m < (c === 4 ? 2 : 6); m++) {
      const h = (S, A) => {
          const M = S / 6,
            V = 0.068 + M * 0.248,
            P = f - 0.37 * M + A * (0.34 + 0.42 * sin(M * PI * 0.857)),
            _ = (c === 2 ? 0.045 : 0) * M * M;
          return polarPoint(V, P, 0.013 + _ + (0.49 - A) * (0.039 + M * 0.071), 0.61 + M * 0.34);
        },
        g = h(m, 0),
        y = h(m + 1, 0),
        k = h(m + 1, 1),
        z = h(m, 1);
      addFace("iron", 12168337, [g, y, k, z]);
      addFace("iron", 6976102, [z, k, y, g]);
      const w = h(m, 0.067),
        v = h(m + 1, 0.067);
      w[2] += 9e-4;
      v[2] += 9e-4;
      addFace("rust", 15255449, [g, y, v, w]);
    }
  }
  const grillPoint = (c, f) => {
    const p = max(0, cos(c - 2.44) - 0.73) * 0.281,
      m = 0.128 + 0.05 * (1 - f / 0.34) - p;
    return [(f - p * 0.67) * cos(c), f * sin(c), m];
  };
  for (let c = 0; c < 6; c++) {
    const f = 0.071 + c * 0.053,
      p = [];
    for (let m = 0; m <= 24 && !(c === 2 && m > 17); m++) {
      const h = grillPoint(0.01 + (2 * PI * m) / 24, f);
      if (c === 2 && m === 17) h[2] += 0.041;
      p.push(h);
    }
    wire(fanRoot, p, c === 5 ? 0.008 : 0.004, c % 2 ? 10783085 : 10262146, c % 2 ? "rust" : "iron");
  }
  for (let c = 0; c < 10; c++) {
    const f = (c * PI) / 5,
      p = [0.064, 0.132, 0.231, 0.34].map((m) => grillPoint(f, m));
    p.push([0.339 * cos(f), 0.339 * sin(f), 0.084]);
    wire(fanRoot, p, 0.005, props.pick(WIRE_COLORS));
  }
  for (let c = 0; c < 2; c++) {
    const f = c ? 0.104 : -0.09;
    wire(
      fanRoot,
      [
        [f, 0.182, 0.153],
        [f - 0.003, 0.19, 0.178],
        [f - 0.01, 0.184, 0.194],
        [f - 0.017, 0.116, 0.196],
        [f - 0.025, 0.037 - f * 0.213, 0.198],
      ],
      0.002,
      12164467,
      "iron",
    );
  }
  addServiceLabelPlate(props, fanRoot, -0.016, 0.03, 0.199, 0.228, 0.074, 896, -0.219);
  wire(
    scene,
    [
      [3.955, 0.32, -17.076],
      [3.856, 0.218, -16.957],
      [3.833, 0.179, -16.764],
      [3.923, 0.083, -16.542],
      [4.123, 0.023, -16.36],
      [4.44, 0.016, -16.41],
      [4.579, 0.089, -16.557],
      [4.492, 0.176, -16.87],
      [4.476, 0.244, -16.972],
    ],
    0.013,
    3421743,
    "matte",
    8,
  );
}
function addBarGrates(addFace, props) {
  const { scene: scene, box: box, bolt: bolt, wire: wire } = props,
    gratePanelA = addTransformedGroup(scene, -13.968, 0.374, -10.245, 1.399, -0.424, -0.193);
  for (const r of [-1, 1]) {
    const i = r * 0.635;
    box(gratePanelA, "iron", 8687997, i, 0, 0, 0.052, 0.518, 0.063);
    box(gratePanelA, "rust", 12622452, i, 0.008, 0.036, 0.034, 0.518, 0.009);
    box(gratePanelA, "iron", 9476748, 0, 0.237 * r, 0.005, 1.294, 0.047, 0.046);
    box(gratePanelA, "paint", 12170138, 0, 0.251 * r, 0.031, 1.285, 0.012, 0.013);
    for (const u of [-1, 1]) bolt(gratePanelA, i, u * 0.203, 0.044, 0.009);
    wire(
      gratePanelA,
      [
        [i * 0.92, 0.122, -0.096],
        [i * 0.86, 0.081, -0.107],
        [i * 0.844, -0.061, -0.099],
        [i * 0.854, -0.18, -0.116],
        [i * 0.65, -0.21, -0.104],
        [0, -0.201, -0.1],
      ],
      0.017,
    );
  }
  for (let r = 0; r < 27; r++) {
    if (r === 17 || r === 18 || r === 21) continue;
    const i = -0.579 + r * 0.0444,
      u = r === 16 || r === 20 || r === 19,
      b = u ? (r === 19 ? 0.48 : -0.32) : props.range(-0.023, 0.019),
      d = addTransformedGroup(gratePanelA, i, u ? 0.06 : 0, u ? 0.068 : 0.013, 0.314, b, 0.009),
      c = u ? 0.329 : 0.456;
    box(d, r % 6 === 0 ? "rust" : "iron", r % 6 === 0 ? 12757903 : 9937808, 0, 0, 0, 0.029, c, 0.012);
    box(d, "rust", 12427904, 0.013, 0, -0.007, 0.006, c, 0.017);
  }
  addServiceLabelPlate(props, gratePanelA, -0.334, 0.231, 0.042, 0.148, 0.049, 512, 0);
  const gratePanelB = addTransformedGroup(scene, -14.207, 0.404, 7.919, 1.543, -0.122, 0.186);
  for (const r of [-1, 1]) {
    box(gratePanelB, "iron", 5859670, 0, 0.197 * r, 0, 1.484, 0.044, 0.041);
    box(gratePanelB, "rust", 12224349, 0.721 * r, 0, 0.013, 0.042, 0.451, 0.052);
    for (let i = 0; i < 3; i++) bolt(gratePanelB, r * 0.723, i * 0.174 - 0.17, 0.04, 0.011);
  }
  for (let r = 0; r < 9; r++) {
    if (r === 2) continue;
    const i = addTransformedGroup(
        gratePanelB,
        -0.638 + r * 0.16,
        0.004,
        0.002,
        0,
        0,
        r === 3 ? 0.213 : -0.015,
      ),
      u = box(i, "paint", 10727322, 0, 0, 0, 0.135, 0.355, 0.022);
    u.rotation.y = r === 3 ? -0.441 : 0.126;
    box(i, "rust", 12492155, 0.065, 0, 0.011, 0.006, 0.355, 0.013);
  }
  addBrickArch(addFace, props, -14.198, 0.221, 8.118, 1.59, -0.378, 0.174, 4);
}
function scatterWoodPlanks(addFace, heightAt, kit, scene) {
  const rng = createRandomHelpers(kit, 619078),
    clusters = [
      [-13.247, -15.521, 1.161, 0.566, 0.017, 9],
      [-12.494, -15.636, 0.859, 0.461, 0.72, 7],
      [-13.941, -11.295, 0.646, 1.383, 1.498, 5],
      [-13.721, -7.12, 0.463, 0.821, 0.896, 7],
      [-13.463, -3.201, 0.837, 1.012, 1.112, 8],
      [-13.251, -0.283, 0.861, 1.132, 1.714, 8],
      [-13.735, 3.713, 0.597, 1.216, 1.325, 7],
      [-13.625, 6.237, 0.423, 1.094, 0.927, 5],
      [-14.038, 8.219, 0.447, 0.989, 1.572, 5],
      [-13.972, 11.287, 0.669, 1.91, 1.792, 5],
      [-10.718, -16.639, 1.14, 0.704, -0.199, 8],
      [-8.893, -16.894, 0.846, 0.369, 0.221, 7],
      [-2.341, -16.449, 1.381, 0.638, 0.169, 8],
      [-1.222, -16.89, 0.784, 0.641, 0.505, 4],
      [3.284, -16.387, 1.683, 0.381, -0.329, 6],
      [4.852, -14.713, 0.342, 1.384, 1.781, 6],
    ];
  for (const [clusterX, clusterZ, spreadX, spreadZ, clusterAngle, plankCount] of clusters)
    for (let plankIndex = 0; plankIndex < plankCount; plankIndex++) {
      const plankX = clusterX + spreadX * rng.bell(),
        plankZ = clusterZ + spreadZ * rng.bell(),
        plankYaw = clusterAngle + rng.bell() * 0.914,
        plankLength = rng.range(0.074, plankIndex === 0 ? 0.81 : 0.511),
        plankHalfWidth = min(0.105, rng.range(0.11, 0.34) * plankLength) * 0.5,
        cosYaw = cos(plankYaw),
        sinYaw = sin(plankYaw),
        isWide = plankHalfWidth > 0.021;
      if (
        abs(plankX + 11.81) < abs(plankLength * cosYaw) + plankHalfWidth ||
        floorEdgeMargin(plankX, plankZ) < plankHalfWidth ||
        floorEdgeMargin(plankX - plankLength * cosYaw, plankZ + plankLength * sinYaw) < plankHalfWidth ||
        floorEdgeMargin(plankX + plankLength * cosYaw, plankZ - plankLength * sinYaw) < plankHalfWidth
      )
        continue;
      const endHeightA = heightAt(plankX - plankLength * cosYaw, plankZ + plankLength * sinYaw),
        endHeightB = heightAt(plankX + plankLength * cosYaw, plankZ - plankLength * sinYaw),
        lift = min(0.026, max(0, heightAt(plankX, plankZ) - (endHeightA + endHeightB) * 0.5)),
        baseY = 0.0014 + (endHeightA + endHeightB) * 0.5 + lift,
        thickness = rng.range(0.011, 0.026),
        nailLength = rng.range(0.017, 0.077),
        toWorldPoint = (L, H, l0, p0 = 1) => [
          plankX + cosYaw * L - sinYaw * H,
          baseY + (L * (endHeightB - endHeightA)) / (2 * plankLength) + l0,
          plankZ - sinYaw * L - cosYaw * H,
          p0,
        ],
        outline = [
          [-plankLength, -plankHalfWidth],
          [plankLength * 0.91, -plankHalfWidth],
          [plankLength * 0.968, -plankHalfWidth * 0.61],
          [plankLength * 0.81, -plankHalfWidth * 0.426],
          [plankLength, -plankHalfWidth * 0.31],
          [plankLength * 0.687, plankHalfWidth * 0.08],
          [plankLength * 0.91, plankHalfWidth * 0.426],
          [plankLength * 0.89, plankHalfWidth],
          [-plankLength * 0.884, plankHalfWidth],
          [-plankLength * 0.811, plankHalfWidth * 0.2],
          [-plankLength * 0.986, plankHalfWidth * 0.4],
          [-plankLength * 0.926, -plankHalfWidth * 0.46],
        ],
        woodColor = rng.pick([10719860, 12627337, 9993048, 11969675, 13484195]),
        isPainted = rng.rand() > 0.46,
        topColor = isPainted ? rng.pick([11975332, 7243124, 5663079, 13944489]) : woodColor,
        topType = isPainted ? "paint" : "wood",
        topShade = rng.range(0.71, 1.06),
        bottomRing = [],
        topRing = [];
      for (const [L, H] of outline) {
        bottomRing.push(toWorldPoint(L, H, 0, 0.4));
        topRing.push(toWorldPoint(L, H, thickness, topShade));
      }
      const triangles = ShapeUtils.triangulateShape(
        outline.map((L) => new Vector2(...L)),
        [],
      );
      for (const L of triangles)
        addFace(
          topType,
          topColor,
          L.map((H) => topRing[H]),
          1,
          L.map((H) => outline[H]),
        );
      for (let L = 0; L < outline.length; L++) {
        const H = (L + 1) % outline.length;
        addFace("wood", woodColor, [bottomRing[L], bottomRing[H], topRing[H], topRing[L]], 1);
      }
      if (isPainted && isWide) {
        const L = thickness + 8e-4;
        addFace(
          "wood",
          13020547,
          [
            toWorldPoint(-plankLength * 0.768, plankHalfWidth * 0.839, L),
            toWorldPoint(plankLength * 0.124, plankHalfWidth * 0.941, L),
            toWorldPoint(plankLength * 0.63, plankHalfWidth, L),
            toWorldPoint(-plankLength * 0.811, plankHalfWidth, L),
          ],
          2,
        );
        addFace(
          "wood",
          11112817,
          [
            toWorldPoint(-plankLength * 0.67, -plankHalfWidth, L),
            toWorldPoint(plankLength * 0.53, -plankHalfWidth, L),
            toWorldPoint(plankLength * 0.21, -plankHalfWidth * 0.88, L),
          ],
          2,
        );
      }
      if (isWide && rng.rand() < 0.68) {
        const L = plankLength * (plankIndex % 2 ? 0.542 : -0.685),
          H = toWorldPoint(L, 0, thickness + 0.003).slice(0, 3),
          l0 = toWorldPoint(L + nailLength * 0.134, 0.001, thickness + 0.007).slice(0, 3),
          p0 = kit.rod(scene, "rust", 13479048, H, l0, 0.0058, 6);
        p0.userData.noBake = true;
      }
      if (max(endHeightA, endHeightB) < 0.012)
        addFloorDecal(
          addFace,
          "contact",
          16777215,
          plankX,
          plankZ,
          plankLength * 2.7,
          plankHalfWidth * 5.2,
          plankYaw,
          0.0037,
        );
    }
}
function scatterMasonryShards(addFace, heightAt, kit) {
  const rng = createRandomHelpers(kit, 368930),
    clusters = [
      [-12.842, -15.229, 1.082, 1.891, 175],
      [-12.832, -12.52, 1.5, 1.45, 127],
      [-13.263, -10.16, 1.441, 1.13, 146],
      [-13.503, -7.695, 1.663, 2.961, 112],
      [-13.463, -4.052, 1.585, 2.342, 89],
      [-12.818, -1.69, 1.66, 2.051, 218],
      [-13.224, 1.843, 1.607, 2.795, 134],
      [-13.277, 4.157, 1.668, 1.598, 97],
      [-13.34, 6.331, 1.522, 1.929, 109],
      [-12.536, 9.694, 1.577, 2.555, 110],
      [-13.467, 11.186, 1.512, 2.159, 89],
      [-10.621, -16.278, 1.893, 1.571, 178],
      [-9.614, -14.098, 1.761, 1.62, 102],
      [-8.824, -16.901, 1.331, 1.217, 71],
      [-3.071, -16.317, 2.164, 1.781, 173],
      [-2.045, -13.284, 1.771, 1.342, 137],
      [1.124, -14.053, 1.722, 1.304, 98],
      [3.468, -15.907, 2.772, 1.663, 123],
    ];
  for (const [clusterX, clusterZ, spreadX, spreadZ, shardCount] of clusters)
    for (let shardIndex = 0; shardIndex < shardCount; shardIndex++) {
      const shardX = clusterX + spreadX * rng.bell(),
        shardZ = clusterZ + spreadZ * rng.bell(),
        shardSize = 0.009 + rng.rand() ** 2 * 0.079;
      if (floorEdgeMargin(shardX, shardZ) < shardSize * 1.17 || abs(shardX + 6.4) < 1.76) continue;
      const shardYaw = rng.rand() * 2 * PI,
        groundY = heightAt(shardX, shardZ),
        toWorld = createLocalToWorld(shardX, groundY + 0.0017, shardZ, shardYaw),
        shardType = rng.pick(["screed", "concrete", "plaster", "ivory", "ivory"]),
        shardColor = shardType === "ivory" ? rng.pick(COURTYARD_TILE_COLORS) : rng.pick(PLASTER_COLORS),
        shardThickness = shardSize * (shardType === "ivory" ? 0.137 : rng.range(0.18, 0.39)),
        shardHeight = shardSize * rng.range(0.193, 0.674),
        baseVerts = [
          toWorld(-shardSize * 0.686, -groundY * 0.036, shardHeight * 0.093, 0.39),
          toWorld(shardSize * 0.04, 0, shardHeight, 0.46),
          toWorld(shardSize * 0.83, -groundY * 0.052, shardHeight * 0.11, 0.48),
          toWorld(shardSize * 0.226, 0, -shardHeight * 0.86, 0.31),
        ],
        apexA = toWorld(-shardSize * 0.325, shardThickness, shardHeight * 0.09, 0.95),
        apexB = toWorld(shardSize * 0.58, shardThickness * 0.813, shardHeight * 0.03, 1.13);
      addFace(shardType, shardColor, [baseVerts[0], baseVerts[1], apexA], 2);
      addFace(shardType, shardColor, [baseVerts[1], baseVerts[2], apexB, apexA], 2);
      addFace(shardType, shardColor, [baseVerts[2], baseVerts[3], apexB], 2);
      addFace(shardType, shardColor, [baseVerts[3], baseVerts[0], apexA, apexB], 2);
      if (shardSize > 0.054 && groundY < 0.007)
        addFloorDecal(
          addFace,
          "contact",
          16777215,
          shardX,
          shardZ,
          shardSize * 2.46,
          shardHeight * 3.2,
          shardYaw,
          rng.range(0.0026, 0.0044),
        );
    }
}
function addIvyVines(addFace, props) {
  const vinePaths = [
      [
        [-14.392, 1.527, -15.796],
        [-14.187, 1.501, -15.811],
        [-14.012, 1.537, -15.874],
        [-13.937, 1.315, -15.871],
        [-13.883, 1.223, -15.895],
        [-13.796, 0.976, -15.827],
        [-13.668, 0.702, -15.768],
        [-13.604, 0.458, -15.712],
      ],
      [
        [-14.029, 1.536, -15.869],
        [-13.966, 1.525, -15.954],
        [-13.882, 1.415, -16.042],
        [-13.866, 1.133, -16.098],
        [-13.807, 0.831, -16.053],
      ],
      [
        [-13.682, 0.722, -15.792],
        [-13.562, 0.622, -15.692],
        [-13.524, 0.442, -15.541],
        [-13.535, 0.335, -15.393],
        [-13.384, 0.273, -15.335],
      ],
      [
        [-14.329, 1.002, -0.47],
        [-14.224, 0.949, -0.502],
        [-14.066, 0.867, -0.552],
        [-13.859, 0.792, -0.57],
        [-13.706, 0.635, -0.561],
        [-13.561, 0.443, -0.528],
        [-13.466, 0.209, -0.444],
      ],
      [
        [-13.861, 0.801, -0.572],
        [-13.757, 0.735, -0.639],
        [-13.654, 0.457, -0.722],
        [-13.526, 0.263, -0.788],
      ],
      [
        [-14.091, 0.63, -2.987],
        [-13.933, 0.687, -2.978],
        [-13.778, 0.617, -3.02],
        [-13.679, 0.434, -3.088],
        [-13.624, 0.264, -3.067],
        [-13.527, 0.193, -3.122],
      ],
      [
        [-14.309, 1.198, 7.292],
        [-14.273, 0.829, 7.324],
        [-14.224, 0.648, 7.369],
        [-14.148, 0.533, 7.421],
        [-14.146, 0.406, 7.426],
        [-14.171, 0.201, 7.504],
      ],
      [
        [-14.276, 0.838, 7.325],
        [-14.265, 0.783, 7.54],
        [-14.213, 0.707, 7.711],
        [-14.169, 0.622, 7.738],
        [-14.151, 0.467, 7.767],
        [-14.159, 0.314, 7.794],
      ],
    ],
    leafAtlasRects = [
      [2, 589, 522, 1020, 294],
      [578, 578, 995, 1018, 772],
      [1040, 572, 1510, 1022, 1290],
    ];
  for (const [vineIndex, vinePoints] of vinePaths.entries()) {
    const curve = new CatmullRomCurve3(vinePoints.map((leafIndex) => new Vector3(...leafIndex))),
      leafCount = Math.ceil(curve.getLength() / 0.044);
    props.wire(props.scene, vinePoints, vineIndex % 3 === 0 ? 0.005 : 0.0035, 10718049, "wood", 4);
    for (let leafIndex = 0; leafIndex < leafCount; leafIndex++) {
      let leafVertex = function (v, S) {
        const A = (atlasX0 + v * (atlasX1 - atlasX0) - atlasStemX) / (atlasY1 - atlasY0),
          M = leafAnchor
            .clone()
            .addScaledVector(axisA, leafSize * S)
            .addScaledVector(axisB, leafSize * A)
            .addScaledVector(axisC, leafSize * (A * A * 0.546 + S * S * 0.257));
        return [M.x, M.y, M.z, 0.582 + S * 0.411];
      };
      const leafAnchor = curve.getPointAt((leafIndex + 0.5) / leafCount),
        [atlasX0, atlasY0, atlasX1, atlasY1, atlasStemX] = props.pick(leafAtlasRects),
        leafSize =
          props.range(0.056, 0.136) * (1 - (0.421 * leafIndex) / leafCount) * (vineIndex > 5 ? 0.72 : 1),
        leafAngle = (leafIndex % 2 === 0 ? 1 : -1) * props.range(0.32, 1.44),
        axisA = new Vector3(0.371 + props.rand() * 0.29, -cos(leafAngle), sin(leafAngle)).normalize(),
        axisB = new Vector3(0, sin(leafAngle), cos(leafAngle)).applyAxisAngle(
          axisA,
          props.range(-0.61, 0.71),
        ),
        axisC = axisB.clone().cross(axisA).normalize(),
        leafColor = props.pick([10726002, 11186046, 12631690, 9017439, 8691297, 11504204]),
        atlasUv = (v, S) => [
          (atlasX0 + v * (atlasX1 - atlasX0)) / 1536,
          1 - (atlasY0 + S * (atlasY1 - atlasY0)) / 1024,
        ];
      for (const v of [0, 0.5])
        for (const S of [0, 0.5]) {
          const A = [
            leafVertex(v, S),
            leafVertex(v + 0.5, S),
            leafVertex(v + 0.5, S + 0.5),
            leafVertex(v, S + 0.5),
          ];
          addFace("ivy", leafColor, A, 1, [
            atlasUv(v, S),
            atlasUv(v + 0.5, S),
            atlasUv(v + 0.5, S + 0.5),
            atlasUv(v, S + 0.5),
          ]);
        }
    }
  }
}
function buildCourtyardDebris(parent, kit) {
  const { face: addFace, finish: finishBatches } = createMasonryFaceBatcher(parent, kit);
  for (const [x, [r, i, u, b]] of COLLIDER_RECTS.entries()) {
    if (x === 2) kit.block(-13.833, -1.814, 1.325, 3.736);
    else kit.block(r, i + (x === 6 ? 0.036 : 0), u + 0.043, b + (x === 6 ? 0.12 : 0.052));
  }
  const westHeightAt = buildRubbleHeightfield(addFace, WEST_FLOOR_BOUNDS, createRandomHelpers(kit, 73421)),
    mainHeightAt = buildRubbleHeightfield(addFace, MAIN_FLOOR_BOUNDS, createRandomHelpers(kit, 882753)),
    heightAt = (x, r) => (x < -11.81 ? westHeightAt(x, r) : mainHeightAt(x, r));
  scatterCourtyardRubbleChunks(addFace, heightAt, kit);
  addBentGrilleCluster(addFace, createDebrisPropKit(parent, kit, 395530));
  addBentGrilleClusterWithArches(addFace, createDebrisPropKit(parent, kit, 483057));
  addTilePatchesAndBeam(addFace, createDebrisPropKit(parent, kit, 567221));
  addExtractorFan(addFace, createDebrisPropKit(parent, kit, 437892));
  addBarGrates(addFace, createDebrisPropKit(parent, kit, 81635));
  scatterWoodPlanks(addFace, heightAt, kit, parent);
  scatterMasonryShards(addFace, heightAt, kit);
  addIvyVines(addFace, createDebrisPropKit(parent, kit, 70943));
  finishBatches();
}
const yardVec3 = (x, y, z) => new Vector3(x, y, z),
  YARD_UP = yardVec3(0, 1, 0),
  YARD_TAU = Math.PI * 2,
  yardColor = (hex) => new Color(hex),
  yardPolar = (angle, radius, y = 0) => yardVec3(radius * Math.cos(angle), y, radius * Math.sin(angle)),
  yardLerp = (fromVec, toVec, alpha) => fromVec.clone().lerp(toVec, alpha),
  yardPick = (rng, items) => items[Math.floor(rng() * items.length)],
  YARD_RUST_COLORS = [9324587, 8935481, 10316096, 7355684, 11760713],
  YARD_WOOD_COLORS = [7558720, 7625285, 10188632, 5455921, 10191972, 11770227],
  YARD_RUBBLE_COLORS = [10389105, 11180936, 12627342, 6444102, 12496789, 11972257, 7168083],
  YARD_PALE_CONCRETE_COLORS = [13008982, 10377265, 12542015, 9455397, 8210483, 13538918],
  YARD_PAINT_COLORS = [9348504, 4420206, 15193524, 8956587, 6657425, 13221533];
class YardMeshBuilder {
  pos = [];
  uv = [];
  colors = [];
  triangles = [];
  vertex(n, t, e, s, a = 1) {
    this.pos.push(n.x, n.y, n.z);
    this.uv.push(t, e);
    this.colors.push(s.r * a, s.g * a, s.b * a);
    return this.pos.length / 3 - 1;
  }
  quad(n, t, e, s, a, l = 0, x = 1) {
    const r = n.distanceTo(t),
      i = n.distanceTo(s),
      u = this.vertex(n, l, 0.37, a, x);
    this.vertex(t, l + r, 0.37, a, x);
    this.vertex(e, l + r, 0.37 + i, a, x);
    this.vertex(s, l, 0.37 + i, a, x);
    this.triangles.push(u, u + 1, u + 2, u, u + 2, u + 3);
  }
  bridge(n, t, e) {
    for (let s = 0; s < e; s++, n++, t++) this.triangles.push(n, n + 1, t + 1, n, t + 1, t);
  }
  emit(n, t, e) {
    if (!this.pos.length) return;
    const s = new BufferGeometry();
    for (const [l, x, r] of [
      ["position", this.pos, 3],
      ["uv", this.uv, 2],
      ["color", this.colors, 3],
    ])
      s.setAttribute(l, new Float32BufferAttribute(x, r));
    s.setIndex(this.triangles);
    s.computeVertexNormals();
    const a = new Mesh(s, t);
    a.userData.noBake = !e;
    if (t.transparent) a.userData.noShadow = true;
    n.add(a);
  }
}
function createYardBatcher(materials) {
  const batches = new Map();
  function getBatch(s, a = false) {
    const l = s + (a ? "+" : "-");
    if (!batches.has(l))
      batches.set(l, {
        name: s,
        bake: a,
        mesh: new YardMeshBuilder(),
      });
    return batches.get(l).mesh;
  }
  return {
    batch: getBatch,
    done: (s) => {
      const a = new Group();
      a.name = "Les Ormes · dépôt des démolisseurs";
      a.position.y = -1.5;
      for (const { name: l, bake: bake, mesh: builder } of batches.values()) {
        let material;
        if (l === "yardShade")
          material = materials.mat(l, 16777215, {
            map: "/env/yard/shade.webp",
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
            roughness: 1,
            metalness: 1,
            side: 2,
          });
        else {
          if (l === "yardLeafIvy")
            material = materials.mat(l, 16777215, {
              map: "/env/yard/ivy.webp",
              side: 2,
              alphaTest: 0.36,
              roughness: 0.88,
            });
          else {
            if (l === "zinc")
              material = materials.mat("iron", 16777215, {
                side: 2,
              });
            else material = materials.mat(l);
          }
        }
        builder.emit(a, material, bake);
      }
      s.add(a);
    },
  };
}
function yardAxisBasis(start, end, roll = 0) {
  const forward = end.clone().sub(start).normalize(),
    side = (Math.abs(forward.y) > 0.96 ? yardVec3(0, 0, 1) : YARD_UP).clone().cross(forward).normalize();
  if (roll) side.applyAxisAngle(forward, roll);
  return [forward, side, forward.clone().cross(side)];
}
function addYardBox(batcher, materialName, colorHex, start, end, width, height, roll = 0, bake = false) {
  const [, sideAxis, upAxis] = yardAxisBasis(start, end, roll),
    mesh = batcher.batch(materialName, bake),
    color = yardColor(colorHex),
    corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([h, g]) =>
      sideAxis
        .clone()
        .multiplyScalar(h * width * 0.5)
        .addScaledVector(upAxis, g * height * 0.5),
    ),
    startCorners = corners.map((h) => h.clone().add(start)),
    endCorners = corners.map((h) => h.clone().add(end)),
    uvShift = Math.abs(start.x * 0.651 + start.y * 0.928 + start.z * 0.132) % 2.4;
  for (let h = 0; h < 4; h++) {
    const g = (h + 1) % 4;
    mesh.quad(
      startCorners[g],
      endCorners[g],
      endCorners[h],
      startCorners[h],
      color,
      uvShift + 0.19 * h,
      h === 0 ? 0.62 : 0.98,
    );
  }
  mesh.quad(startCorners[3], startCorners[2], startCorners[1], startCorners[0], color, uvShift, 0.76);
  mesh.quad(endCorners[0], endCorners[1], endCorners[2], endCorners[3], color, uvShift, 0.83);
}
function addYardLathe(batcher, materialName, colorHex, origin, axis, profile, segments = 12, bake = false) {
  const [, sideAxis, upAxis] = yardAxisBasis(origin, origin.clone().add(axis)),
    mesh = batcher.batch(materialName, bake),
    color = yardColor(colorHex),
    uvWidth = YARD_TAU * Math.max(...profile.map((f) => f[1]));
  let vAccum = 0;
  for (let f = 0; f < profile.length; f++) {
    const [axialPos, radius, shade = 1] = profile[f],
      baseIndex = mesh.pos.length / 3;
    if (f) vAccum += Math.hypot(axialPos - profile[f - 1][0], radius - profile[f - 1][1]);
    for (let y = 0; y <= segments; y++) {
      const angle = (y / segments) * YARD_TAU,
        point = origin
          .clone()
          .addScaledVector(axis, axialPos)
          .addScaledVector(sideAxis, radius * Math.cos(angle))
          .addScaledVector(upAxis, radius * Math.sin(angle));
      mesh.vertex(point, (uvWidth * y) / segments, vAccum, color, shade);
    }
    if (f) mesh.bridge(baseIndex - segments - 1, baseIndex, segments);
  }
}
function addYardTube(batcher, materialName, colorHex, start, end, radius, segments = 6, bake = false) {
  const axis = end.clone().sub(start),
    length = axis.length();
  addYardLathe(
    batcher,
    materialName,
    colorHex,
    start,
    axis.normalize(),
    [
      [0, radius],
      [length, radius],
    ],
    segments,
    bake,
  );
}
function addYardShadow(batcher, center, width, depth, yaw = 0) {
  const mesh = batcher.batch("yardShade"),
    baseIndex = mesh.pos.length / 3,
    axisU = yardPolar(yaw, width * 0.5),
    axisV = yardPolar(yaw + Math.PI * 0.5, depth * 0.5),
    black = yardColor(0);
  for (const u of [-1, 1])
    for (const b of [-1, 1]) {
      const corner = center.clone().addScaledVector(axisU, u).addScaledVector(axisV, b);
      corner.y = 0.0038;
      mesh.vertex(corner, (u + 1) * 0.5, (b + 1) * 0.5, black);
    }
  mesh.bridge(baseIndex, baseIndex + 2, 1);
}
function addYardChunk(
  batcher,
  rng,
  materialName,
  colorHex,
  center,
  yaw,
  sizeA,
  sizeB,
  height,
  tilt = 0,
  bake = false,
) {
  const mesh = batcher.batch(materialName, bake),
    color = yardColor(colorHex),
    axisA = yardPolar(yaw, sizeA),
    axisB = yardPolar(yaw + 1.57, sizeB),
    slope = (rng() - 0.5) * 0.81,
    sideCount = bake ? 6 : 5,
    topRing = [],
    bottomRing = [];
  for (let z = 0; z < sideCount; z++) {
    const angle = ((z + 0.26 + rng() * 0.25) * YARD_TAU) / sideCount,
      cosPart = Math.cos(angle) * (0.41 + rng() * 0.18),
      sinPart = Math.sin(angle) * (0.41 + rng() * 0.14),
      basePoint = center.clone().addScaledVector(axisA, cosPart).addScaledVector(axisB, sinPart),
      heightOffset = height * (slope * sinPart + tilt * cosPart);
    bottomRing.push(basePoint.clone().add(yardVec3(0, heightOffset - height * 0.39, 0)));
    const topPoint = basePoint.clone().lerp(center, 0.05 + rng() * 0.23);
    topPoint.y += heightOffset + height * (0.46 + 0.33 * rng());
    topRing.push(topPoint);
  }
  const uvShift = rng() * 1.43;
  for (let z = 0; z < sideCount; z++) {
    const angle = (z + 1) % sideCount;
    mesh.quad(
      bottomRing[z],
      topRing[z],
      topRing[angle],
      bottomRing[angle],
      color,
      uvShift,
      0.64 + rng() * 0.21,
    );
  }
  const capBase = mesh.pos.length / 3;
  for (const z of topRing) mesh.vertex(z, z.x + uvShift, z.z + uvShift, color, 0.89 + rng() * 0.25);
  for (let z = 1; z < sideCount - 1; z++) mesh.triangles.push(capBase, capBase + z + 1, capBase + z);
}
function addYardRubbleMound(
  batcher,
  rng,
  centerX,
  centerZ,
  radiusA,
  radiusB,
  height,
  yaw,
  count,
  slabFraction = 0.42,
) {
  const center = yardVec3(centerX, 0, centerZ),
    axisA = yardPolar(yaw, radiusA),
    axisB = yardPolar(yaw + Math.PI * 0.5, radiusB),
    phase = rng() * YARD_TAU,
    moundSurface = (k, z) => {
      const w = 1 + 0.088 * Math.sin(k * 5 + phase) + 0.101 * Math.cos(k * 3 + phase),
        v = center
          .clone()
          .addScaledVector(axisA, z * w * Math.cos(k))
          .addScaledVector(axisB, z * w * Math.sin(k)),
        S = 0.094 * Math.cos(9 * k + 3 * z) * Math.sin(z * Math.PI) + 0.072 * Math.sin(k * 3 + phase) * z;
      v.y = height * Math.max(-0.04, Math.pow(Math.max(0, 1 - z * z), 1.37) + S);
      return v;
    },
    mesh = batcher.batch("concrete", true),
    color = yardColor(slabFraction > 0.53 ? 7819841 : 7562840),
    segments = 17,
    firstTriangle = mesh.triangles.length;
  for (let k = 0; k <= 4; k++) {
    const z = mesh.pos.length / 3;
    for (let w = 0; w <= (k === 4 ? 0 : segments); w++) {
      const v = moundSurface((YARD_TAU * w) / segments, 1 - k * 0.25);
      if (!k) v.y = -0.054;
      mesh.vertex(v, v.x + v.y * 0.55, v.z + v.y * 0.31, color, 0.41 + 0.42 * rng() + k * 0.048);
    }
    if (k === 4) for (let w = z - segments - 1; w < z - 1; w++) mesh.triangles.push(z, w + 1, w);
    else {
      if (k) mesh.bridge(z, z - segments - 1, segments);
    }
  }
  const heightAtXZ = (k) => {
    const z = mesh.pos,
      w = mesh.triangles;
    for (let v = firstTriangle; v < w.length; v += 3) {
      const S = w[v] * 3,
        A = w[v + 1] * 3,
        M = w[v + 2] * 3,
        V = k.x - z[S],
        P = k.z - z[S + 2],
        _ = z[A] - z[S],
        T = z[A + 2] - z[S + 2],
        R = z[M] - z[S],
        C = z[M + 2] - z[S + 2],
        E = _ * C - T * R,
        N = (V * C - P * R) / E,
        O = (P * _ - V * T) / E;
      if (N >= 0 && O >= 0 && N + O <= 1)
        return Math.max(0, (1 - N - O) * z[S + 1] + N * z[A + 1] + O * z[M + 1]);
    }
    return 0;
  };
  addYardShadow(batcher, center, radiusA * 2.83, radiusB * 2.71, yaw);
  for (let k = 0; k < count; k++) {
    const z = rng() * YARD_TAU,
      w = Math.sqrt(rng()) * (k < count * 0.61 ? 0.94 : 1.41),
      v = moundSurface(z, w),
      S = k < Math.ceil(count * 0.089),
      A =
        (S ? 0.34 + rng() * 0.47 : 0.062 + rng() ** 1.7 * 0.293) *
        Math.min(1, radiusA * 1.08, radiusB * 1.51),
      M = height / Math.max(0.4, Math.min(radiusA, radiusB)),
      V = A * (0.32 + 0.67 * rng()),
      P = A * (0.23 + 0.46 * rng());
    v.y = heightAtXZ(v);
    const _ = v.y === 0,
      T = rng() < slabFraction,
      R = yaw + z + (rng() - 0.5) * 1.3;
    if (T && rng() < 0.61) {
      const C = S ? 0.24 + rng() * 0.14 : 0.09 + rng() * 0.16;
      v.y += _ ? 0.028 : 0.014;
      const E = rng() * 0.55 - 0.28 - (w < 1 ? M * 0.13 : 0),
        N = yardPolar(R, C * 0.5, E * C * 0.5);
      addYardBox(
        batcher,
        "concrete",
        yardPick(rng, YARD_PALE_CONCRETE_COLORS),
        v.clone().sub(N),
        v.clone().add(N),
        C * 0.53,
        0.068 + rng() * 0.036,
        (rng() - 0.5) * 1.09,
        false,
      );
    } else {
      v.y += _ ? P * 0.31 : P * 0.072;
      addYardChunk(
        batcher,
        rng,
        "concrete",
        yardPick(rng, T ? YARD_PALE_CONCRETE_COLORS : YARD_RUBBLE_COLORS),
        v,
        R,
        A,
        V,
        P,
        w < 1 ? -0.61 * M * w : 0,
        S,
      );
    }
    if (w > 0.88 && A > 0.12) addYardShadow(batcher, v, A * 1.58, V * 1.68, R);
  }
}
function addYardPlank(batcher, rng, start, end, width, thickness, roll, withHardware = true) {
  const [dirAxis, sideAxis, upAxis] = yardAxisBasis(start, end, roll),
    plankColor = yardPick(rng, YARD_WOOD_COLORS);
  addYardBox(batcher, "wood", plankColor, start, end, width, thickness, roll, true);
  const pointOnPlank = (c, f, p, m) =>
    c
      .clone()
      .addScaledVector(sideAxis, width * f)
      .addScaledVector(upAxis, thickness * p)
      .addScaledVector(dirAxis, m);
  for (const c of [-1, 1]) {
    const f = c > 0 ? end : start;
    for (let h = 0; h < 5; h++) {
      const g = pointOnPlank(f, (rng() - 0.5) * 0.74, (rng() - 0.5) * 0.77, -0.024 * c),
        y = g.clone().addScaledVector(dirAxis, (0.051 + rng() ** 2 * 0.312) * c);
      y.addScaledVector(upAxis, (rng() - 0.5) * 0.068);
      addYardBox(
        batcher,
        "wood",
        yardPick(rng, YARD_WOOD_COLORS),
        g,
        y,
        width * (0.08 + rng() * 0.21),
        thickness * (0.09 + rng() * 0.18),
        roll,
      );
    }
    if (!withHardware) continue;
    for (const h of [-1, 1]) {
      const g = pointOnPlank(f, 0.35 * h, 0.53, -c * (0.067 + rng() * 0.104));
      addYardTube(
        batcher,
        "rust",
        7492673,
        g,
        g.clone().addScaledVector(upAxis, 0.068).addScaledVector(sideAxis, 0.026),
        0.008,
        5,
      );
    }
    const p = start.distanceTo(end) * (0.071 + 0.054 * rng()),
      m = f.clone().addScaledVector(dirAxis, -c * p);
    addYardBox(
      batcher,
      "rust",
      yardPick(rng, YARD_RUST_COLORS),
      m.clone().addScaledVector(dirAxis, -0.069),
      m.clone().addScaledVector(dirAxis, 0.069),
      width + 0.025,
      thickness + 0.025,
      roll,
    );
    for (const h of [-0.21, 0.21]) {
      const g = pointOnPlank(m, h, 0.51, 0);
      addYardTube(batcher, "iron", 8810584, g, g.clone().addScaledVector(upAxis, 0.031), 0.019, 6);
    }
  }
  for (const c of [-1, 1]) {
    const f = (rng() - 0.5) * 0.65;
    addYardBox(
      batcher,
      "wood",
      3484710,
      pointOnPlank(start, f, c * 0.505, 0.094),
      pointOnPlank(end, f + 0.06, c * 0.505, -0.26),
      0.018,
      0.008,
      roll,
    );
  }
}
function addYardCorrugatedSheet(batcher, rng, start, end, width, roll, colorHex) {
  const [lengthAxis, widthAxis, normalAxis] = yardAxisBasis(start, end, roll),
    length = start.distanceTo(end),
    ribCount = Math.ceil(width / 0.051),
    mesh = batcher.batch("zinc", true),
    color = yardColor(colorHex),
    waveAmp = width * 0.074;
  for (let p = 0; p <= 4; p++) {
    const m = p / 4,
      h = mesh.pos.length / 3;
    for (let g = 0; g <= ribCount; g++) {
      const y = g / ribCount,
        k = (y - 0.5) * width,
        z = waveAmp * (0.51 * Math.sin(y * 5.19) - 0.9 * Math.sin(m * 5.71 + y * 2.1)),
        w = (g % 2 ? 0.027 : -0.011) + z,
        v = p === 4 ? -0.024 - 0.28 * rng() ** 6 : p === 0 ? 0.08 * rng() ** 3 : 0,
        S = start
          .clone()
          .addScaledVector(lengthAxis, m * length + v)
          .addScaledVector(widthAxis, k)
          .addScaledVector(normalAxis, w);
      mesh.vertex(S, m * length, k, color, (g % 2 ? 1 : 0.71) * (0.76 + 0.26 * rng()));
    }
    if (p) {
      const g = h - ribCount - 1;
      for (let y = 0; y < ribCount; y++) {
        const k = h + y,
          z = g + y;
        mesh.triangles.push(z, k, k + 1, z, k + 1, z + 1);
      }
    }
  }
}
function makeYardFrame(origin, yaw, pitch = 0, roll = 0) {
  const axisX = yardPolar(yaw, 1),
    axisZ = yardPolar(yaw - Math.PI * 0.5, 1);
  axisX.applyAxisAngle(axisZ, -pitch);
  axisZ.applyAxisAngle(axisX, roll);
  const axisY = axisX.clone().cross(axisZ);
  return {
    x: axisX,
    y: axisY,
    z: axisZ,
    p: (r, i, u) =>
      origin.clone().addScaledVector(axisX, r).addScaledVector(axisY, i).addScaledVector(axisZ, u),
    roll: roll,
  };
}
function addYardRebar(batcher, rng, controlPoints, radius = 0.016, colorHex = 4798e3) {
  const curvePoints = new CatmullRomCurve3(controlPoints).getPoints(controlPoints.length * 3);
  for (let l = 1; l < curvePoints.length; l++) {
    const segStart = curvePoints[l - 1],
      segEnd = curvePoints[l];
    if (l > 1) segStart.lerp(segEnd, -0.052);
    addYardTube(batcher, "iron", rng() < 0.28 ? 6439991 : colorHex, segStart, segEnd, radius, 5);
  }
}
function addYardIvyLeaf(batcher, rng, origin, axisRight, axisOut, scale) {
  const leafVariant = rng() < 0.45 ? 0 : rng() < 0.63 ? 1 : 2,
    [texLeft, texTop, texRight, texBottom] = [
      [17, 3, 513, 551],
      [527, 3, 1012, 570],
      [1191, 3, 1381, 568],
    ][leafVariant],
    mesh = batcher.batch("yardLeafIvy"),
    color = yardColor(yardPick(rng, [11571545, 8425576, 5857610, 9795406, 8948062])),
    skew = rng() * 0.37 - 0.185;
  for (let f = 0; f <= 4; f++) {
    const p = mesh.pos.length / 3,
      m = f * 0.25;
    for (let h = 0; h <= 2; h++) {
      const g = h * 0.5,
        y = origin
          .clone()
          .addScaledVector(
            axisRight,
            scale * (((g - 0.5) * (texRight - texLeft)) / (texBottom - texTop) + m * skew),
          )
          .addScaledVector(axisOut, 0.028 + scale * (0.17 * m * (1 - m) + 0.067 * Math.sin(h + m * 7.9)))
          .addScaledVector(YARD_UP, -scale * m);
      mesh.vertex(
        y,
        (texLeft + g * (texRight - texLeft)) / 1536,
        1 - (texTop + (texBottom - texTop) * m) / 1024,
        color,
      );
    }
    if (f) mesh.bridge(p - 3, p, 2);
  }
}
function addYardSkip(batcher, rng, position, yaw) {
  const { p: localPoint, x: axisX, z: axisZ } = makeYardFrame(position, yaw),
    zincMesh = batcher.batch("zinc", true),
    rustColorHex = 15114830,
    zincColor = yardColor(15640413),
    halfLength = 1.39,
    rimHalfLength = 2.12;
  addYardShadow(batcher, position, 5.63, 3.54, yaw);
  addYardBox(
    batcher,
    "rust",
    6309173,
    localPoint(-halfLength, 0.16, 0),
    localPoint(halfLength, 0.16, 0),
    1.85,
    0.146,
    0,
    true,
  );
  for (const d of [-1, 1]) {
    const c = (m, h, g = 0) => localPoint(m, h, (0.838 + 0.112 * h + g) * d);
    addYardBox(
      batcher,
      "iron",
      6572600,
      localPoint(-halfLength - 0.11, 0.072, 0.67 * d),
      localPoint(halfLength + 0.11, 0.072, 0.67 * d),
      0.125,
      0.144,
      0,
      true,
    );
    const f = [
        [-halfLength, 0.19],
        [-1.95, 1.14],
        [-rimHalfLength, 1.52],
        [1.74, 1.52],
        [rimHalfLength, 0.98],
        [halfLength, 0.19],
      ],
      p = f.map(([m, h]) => c(m, h));
    for (let m = 1; m < 5; m++) {
      const h = zincMesh.pos.length / 3;
      for (const g of [0, m, m + 1]) zincMesh.vertex(p[g], ...f[g], zincColor, 0.46 + f[g][1] * 0.33);
      zincMesh.triangles.push(h, h + 1, h + 2);
    }
    for (let m = 0; m < 6; m++) {
      const h = (m + 1) % 6;
      addYardBox(
        batcher,
        "rust",
        m === 2 ? rustColorHex : 12941618,
        p[m],
        p[h],
        0.104,
        m === 2 ? 0.114 : 0.093,
        0,
        true,
      );
      if (m === 2)
        addYardBox(batcher, "iron", 14066788, c(-rimHalfLength, 1.578), c(1.74, 1.578), 0.133, 0.018);
    }
    for (const m of [-1.23, -0.71, 0.56, 1.21]) {
      const h = c(m * 0.81, 0.187, 0.055),
        g = c(m, 1.498, 0.055);
      addYardBox(batcher, "iron", 12024646, h, g, 0.119, 0.078, 0, true);
      for (const y of [0.23, 1.12, 1.44]) {
        const k = c((0.81 + (0.19 * (y - 0.187)) / 1.31) * m, y, 0.134);
        addYardTube(batcher, "rust", 6965296, k, k.clone().addScaledVector(axisZ, d * 0.032), 0.033, 7);
      }
    }
    for (const m of [-1, 1]) {
      for (let g = 0; g < 5; g++) {
        const y = (1.376 + 0.048 * g) * m,
          k = batcher.batch("paint"),
          z = [
            [y, 0.97],
            [y + m * 0.044, 0.97],
            [y + m * 0.155, 1.405],
            [y + m * 0.109, 1.402],
          ].map(([w, v]) => c(w, v, 0.012));
        if (d === m) z.reverse();
        k.quad(...z, yardColor(g % 2 ? 10630947 : 15718843), rng());
      }
      const h = c(m * 1.15, 1.229, 0.156);
      addYardLathe(
        batcher,
        "rust",
        10316355,
        h,
        axisZ.clone().multiplyScalar(d),
        [
          [-0.067, 0.062],
          [0.091, 0.062],
          [0.095, 0.092],
          [0.133, 0.092],
          [0.135, 0.002],
        ],
        9,
      );
    }
    for (let m = 0; m < 11; m++) {
      const h = rng() * 2.57 - 1.28,
        g = 1.39 - rng() * 0.43,
        y = 0.15 + rng() * 0.58,
        k = 0.012 + rng() * 0.039,
        z = [
          c(h, g, 0.007),
          c(h + k, g, 0.007),
          c(h + k * 0.85, g - y, 0.007),
          c(h + k * 0.45, g - y - 0.054, 0.007),
        ];
      zincMesh.quad(...z, yardColor(yardPick(rng, YARD_RUST_COLORS)), rng());
    }
    for (let m = 0; m < 5; m++)
      addYardIvyLeaf(
        batcher,
        rng,
        c(rng() * 1.04 - 1.52, 1.584, 0.096),
        axisX,
        axisZ.clone().multiplyScalar(d),
        0.52 + rng() * 0.83,
      );
  }
  for (const d of [
    [
      [-halfLength, 0.19],
      [-1.95, 1.14],
      [-rimHalfLength, 1.52],
    ],
    [
      [halfLength, 0.19],
      [rimHalfLength, 0.98],
      [1.74, 1.52],
    ],
  ])
    for (let c = 0; c < 2; c++) {
      const [f, p] = d[c],
        [m, h] = d[c + 1],
        g = 0.838 + 0.112 * p,
        y = 0.838 + 0.112 * h;
      zincMesh.quad(
        localPoint(f, p, -g),
        localPoint(f, p, g),
        localPoint(m, h, y),
        localPoint(m, h, -y),
        zincColor,
        rng(),
      );
      addYardBox(
        batcher,
        "rust",
        rustColorHex,
        localPoint(m, h, y),
        localPoint(m, h, -y),
        0.104,
        0.097,
        0,
        true,
      );
    }
  addYardBox(
    batcher,
    "concrete",
    7361859,
    localPoint(-1.78, 1.284, 0),
    localPoint(1.794, 1.284, 0),
    1.84,
    0.439,
    0,
    true,
  );
  for (let d = 0; d < 137; d++) {
    const c = rng() * 3.32 - 1.66,
      f = rng() * 1.64 - 0.82,
      p = 0.19 + rng() * 0.44,
      m = 1.45 + 0.35 * (1 - c * c * 0.36) * (0.52 + rng() * 0.56) - f * f * 0.17;
    addYardChunk(
      batcher,
      rng,
      "concrete",
      yardPick(rng, rng() < 0.45 ? YARD_PALE_CONCRETE_COLORS : YARD_RUBBLE_COLORS),
      localPoint(c, m, f),
      rng() * YARD_TAU,
      p,
      0.21 + rng() * 0.28,
      0.265,
      rng() - 0.5,
      d < 9,
    );
  }
  addYardPlank(
    batcher,
    rng,
    localPoint(-1.64, 1.61, 0.71),
    localPoint(2.49, 2.77, -0.83),
    0.264,
    0.235,
    0.41,
  );
  addYardPlank(
    batcher,
    rng,
    localPoint(1.12, 1.76, 0.18),
    localPoint(-1.88, 2.96, -0.39),
    0.156,
    0.291,
    -0.23,
  );
  addYardPlank(
    batcher,
    rng,
    localPoint(0.86, 1.36, -0.46),
    localPoint(2.75, 3.68, -0.61),
    0.129,
    0.176,
    0.26,
  );
  addYardCorrugatedSheet(
    batcher,
    rng,
    localPoint(-0.31, 1.47, -0.15),
    localPoint(0.94, 2.85, 0.58),
    1.04,
    -0.42,
    9738361,
  );
  addYardRebar(
    batcher,
    rng,
    [
      localPoint(1.14, 1.22, 1.12),
      localPoint(1.31, 0.53, 1.23),
      localPoint(1.81, 0.033, 1.61),
      localPoint(2.94, 0.035, 1.77),
    ],
    0.027,
  );
}
function addYardTank(batcher, rng, position, yaw, pitch, roll) {
  const { p: localPoint, x: axisX, y: axisY, z: axisZ } = makeYardFrame(position, yaw, pitch, roll),
    ringProfile = [
      [0.01, 0.68, 0.283, 0.28],
      [0.084, 0.751, 0.343, 0.61],
      [0.396, 0.823, 0.38, 0.72],
      [0.422, 0.867, 0.427, 0.84],
      [0.463, 0.873, 0.429, 1],
      [0.479, 0.855, 0.412, 1],
      [0.471, 0.801, 0.357, 0.91],
      [0.434, 0.778, 0.329, 0.84],
      [0.178, 0.683, 0.267, 0.75],
      [0.116, 0.62, 0.222, 0.56],
      [0.103, 0.54, 0.16, 0.47],
      [0.099, 0.02, 0.02, 0.32],
    ],
    ringPoints = [];
  for (let f = 0; f < 32; f++) {
    const p = (-(f + 0.1) / 32) * YARD_TAU,
      m = (h) => Math.sign(h) * Math.pow(Math.abs(h), 0.51);
    ringPoints.push([m(Math.cos(p)), m(Math.sin(p))]);
  }
  ringPoints.push(ringPoints[0]);
  for (let f = 1; f < ringProfile.length; f++) {
    const [p, m, h, g] = ringProfile[f - 1],
      [y, k, z, w] = ringProfile[f],
      v = batcher.batch(f < 3 ? "rust" : "paint", true),
      S = yardColor(f < 3 ? 9070677 : 15655365),
      A = v.pos.length / 3;
    for (const [M, V, P, _] of [
      [p, m, h, g],
      [y, k, z, w],
    ])
      for (let T = 0; T < ringPoints.length; T++) {
        const [R, C] = ringPoints[T],
          E = T === 3 || T === 4 || T === 16;
        v.vertex(
          localPoint(V * R, M - (E && f > 2 && f < 8 ? 0.026 : 0), P * C),
          T * 0.112,
          f * 0.19 + M,
          E && f < 8 ? yardColor(7687220) : S,
          _,
        );
      }
    v.bridge(A, A + ringPoints.length, 32);
  }
  addYardBox(
    batcher,
    "paint",
    6310452,
    localPoint(-0.55, 0.084, 0),
    localPoint(0.55, 0.084, 0),
    0.33,
    0.038,
    roll,
    true,
  );
  const valveOrigin = localPoint(0.571, 0.116, 0);
  addYardLathe(
    batcher,
    "iron",
    8217411,
    valveOrigin,
    axisY,
    [
      [-0.024, 0.053],
      [0.006, 0.053],
      [0.007, 0.036],
      [0.008, 0.004, 0.13],
    ],
    12,
  );
  addYardTube(batcher, "rust", 6967863, localPoint(0.56, 0.13, 0), localPoint(0.56, -0.12, 0), 0.045);
  addYardTube(batcher, "rust", 8215358, localPoint(0.56, -0.1, 0), localPoint(0.56, -0.11, 0.47), 0.049);
  for (const f of [-1, 1]) {
    const p = localPoint(-0.817, 0.469, 0.15 * f);
    addYardLathe(
      batcher,
      "iron",
      12036484,
      p,
      axisY,
      [
        [0, 0.034],
        [0.031, 0.034],
        [0.038, 0.016],
        [0.094, 0.018],
        [0.098, 0.023],
      ],
      8,
    );
    addYardTube(
      batcher,
      "iron",
      11311478,
      localPoint(-0.86, 0.567, 0.15 * f),
      localPoint(-0.768, 0.567, 0.15 * f),
      0.012,
    );
    addYardTube(
      batcher,
      "rust",
      7493694,
      localPoint(-0.816, 0.478, 0.15 * f),
      localPoint(-0.885, 0.13, 0.14 * f),
      0.019,
    );
    for (const m of [-1, 1])
      addYardBox(
        batcher,
        "rust",
        8479550,
        localPoint(m * 0.507, 0.07, 0.224 * f),
        localPoint(m * 0.576, -0.116, 0.269 * f),
        0.073,
        0.057,
      );
  }
  addYardRebar(
    batcher,
    rng,
    [
      localPoint(-0.82, 0.474, 0),
      localPoint(-0.782, 0.594, 0),
      localPoint(-0.692, 0.595, 0),
      localPoint(-0.66, 0.541, 0),
    ],
    0.017,
    9008724,
  );
  const zincMesh = batcher.batch("zinc");
  for (let f = 0; f < 29; f++) {
    const p = rng() * 1.1 - 0.55,
      m = rng() < 0.5 ? -1 : 1,
      h = 0.028 + rng() * 0.084;
    zincMesh.quad(
      localPoint(p, 0.463, 0.428 * m),
      localPoint(p + h, 0.465, 0.431 * m),
      localPoint(p + h * 0.68, 0.48, 0.411 * m),
      localPoint(p - 0.008, 0.485, 0.403 * m),
      yardColor(yardPick(rng, YARD_RUST_COLORS)),
      rng(),
    );
  }
  for (let f = 0; f < 42; f++) {
    const p = (rng() - 0.5) * 0.86,
      m = (rng() - 0.5) * 0.34,
      h = localPoint(p, 0.126 + rng() * 0.144, m),
      g = h
        .clone()
        .addScaledVector(axisX, 0.057 + rng() * 0.192)
        .addScaledVector(axisZ, 0.068)
        .addScaledVector(axisY, 0.051);
    addYardBox(batcher, "paint", yardPick(rng, YARD_PAINT_COLORS), h, g, 0.13, 0.035, (rng() - 0.5) * 1.03);
  }
  for (let f = 0; f < 3; f++)
    addYardIvyLeaf(
      batcher,
      rng,
      localPoint(0.36 + rng() * 0.33, 0.473, 0.411),
      axisX,
      axisZ,
      0.31 + rng() * 0.44,
    );
  addYardShadow(batcher, position, 2.48, 1.31, yaw);
}
function addYardWheel(batcher, center, axis, radius, isBicycle = false) {
  axis.normalize();
  addYardLathe(
    batcher,
    "paint",
    4472118,
    center,
    axis,
    (isBicycle
      ? [
          [-0.042, 0.903],
          [-0.054, 0.973],
          [0, 1.017],
          [0.054, 0.973],
          [0.042, 0.903],
          [0.016, 0.874],
          [-0.042, 0.903],
        ]
      : [
          [-0.22, 0.623, 0.51],
          [-0.32, 0.764, 0.68],
          [-0.292, 0.918],
          [-0.225, 1],
          [0.222, 1],
          [0.286, 0.913],
          [0.308, 0.77],
          [0.224, 0.62],
          [0.16, 0.582, 0.39],
          [-0.16, 0.582, 0.31],
          [-0.22, 0.623, 0.51],
        ]
    ).map(([l, x, r]) => [l * radius, x * radius, r]),
    isBicycle ? 22 : 14,
    !isBicycle,
  );
  if (isBicycle) {
    const [, l, x] = yardAxisBasis(center, center.clone().add(axis));
    addYardLathe(
      batcher,
      "iron",
      9864306,
      center,
      axis,
      [
        [-0.013, 0.917 * radius],
        [-0.013, 0.872 * radius],
        [0.013, 0.869 * radius],
        [0.013, 0.907 * radius],
      ],
      22,
    );
    addYardLathe(
      batcher,
      "iron",
      10128766,
      center,
      axis,
      [
        [-0.079, 0.016],
        [-0.044, 0.023],
        [0.042, 0.023],
        [0.051, 0.012],
        [0.074, 0.009],
      ],
      9,
    );
    for (let r = 0; r < 24; r++) {
      if ([4, 8, 10, 11, 15, 16, 19].includes(r)) continue;
      const i = (r / 24) * YARD_TAU,
        u = center
          .clone()
          .addScaledVector(l, radius * 0.891 * Math.cos(i))
          .addScaledVector(x, radius * 0.891 * Math.sin(i));
      addYardTube(
        batcher,
        "iron",
        9734264,
        center.clone().addScaledVector(axis, r % 2 ? 0.039 : -0.039),
        u,
        0.0036,
        3,
      );
    }
  } else
    for (let l = 0; l < 20; l++) {
      const [, x, r] = yardAxisBasis(center, center.clone().add(axis)),
        i = (u) =>
          center
            .clone()
            .addScaledVector(x, radius * Math.cos((YARD_TAU * (l + u)) / 20))
            .addScaledVector(r, radius * Math.sin((YARD_TAU * (l + u)) / 20))
            .addScaledVector(axis, u * radius * 0.88);
      addYardBox(batcher, "paint", 3551274, i(-0.213), i(0.213), 0.023, 0.018);
    }
}
function addYardGasCylinder(batcher, rng, base, axis, colorHex) {
  axis.normalize();
  const bodyHeight = 0.904;
  addYardLathe(
    batcher,
    "paint",
    colorHex,
    base,
    axis,
    [
      [-0.008, 0.289],
      [0.018, 0.301],
      [0.037, 0.29],
      [0.288, 0.285],
      [0.299, 0.296],
      [0.322, 0.297],
      [0.335, 0.285],
      [0.606, 0.284],
      [0.622, 0.296],
      [0.645, 0.297],
      [0.659, 0.285],
      [0.859, 0.286],
      [0.87, 0.298],
      [0.901, 0.296],
      [0.906, 0.274],
      [0.882, 0.262, 0.63],
      [0.862, 0.255, 0.46],
      [0.862, 0.003, 0.43],
    ],
    13,
    true,
  );
  const [, perpAxisA, perpAxisB] = yardAxisBasis(base, base.clone().add(axis)),
    pointAround = (b, d, c) =>
      base
        .clone()
        .addScaledVector(axis, d)
        .addScaledVector(perpAxisA, c * Math.cos(b))
        .addScaledVector(perpAxisB, c * Math.sin(b));
  addYardLathe(
    batcher,
    "rust",
    8083004,
    base,
    axis,
    [
      [-0.002, 0.003],
      [0, 0.291],
    ],
    13,
  );
  addYardLathe(
    batcher,
    "rust",
    9135695,
    base,
    axis,
    [
      [0.419, 0.287],
      [0.464, 0.288],
    ],
    13,
  );
  const valvePosition = pointAround(1.38, 0.858, 0.174);
  addYardLathe(
    batcher,
    "iron",
    11769976,
    valvePosition,
    axis,
    [
      [0, 0.041],
      [0.024, 0.041],
      [0.031, 0.034],
      [0.01, 0.021, 0.34],
      [0.009, 0.003, 0.14],
    ],
    9,
  );
  for (let b = 0; b < 10; b++) {
    const d = rng() * YARD_TAU,
      c = bodyHeight - rng() * 0.47,
      f = 0.07 + rng() * 0.119,
      p = c - rng() * 0.36;
    batcher
      .batch("zinc")
      .quad(
        pointAround(d, c, 0.293),
        pointAround(d + f, c, 0.293),
        pointAround(d + f * 0.51, p, 0.291),
        pointAround(d, p - 0.071, 0.291),
        yardColor(yardPick(rng, YARD_RUST_COLORS)),
        rng(),
      );
  }
  addYardShadow(
    batcher,
    base.clone().addScaledVector(axis, 0.45),
    0.98 + Math.abs(axis.x),
    0.98 + Math.abs(axis.z),
  );
}
function addYardRadiator(batcher, rng, position, yaw, roll, sectionCount = 14) {
  const { p: localPoint, x: axisX } = makeYardFrame(position, yaw, 0, roll),
    totalWidth = sectionCount * 0.086,
    sectionColor = yardPick(rng, [13220513, 9344636, 10785918]);
  for (const u of [0.12, 0.757]) {
    addYardLathe(
      batcher,
      "rust",
      9860437,
      localPoint(0, u, 0),
      axisX,
      [
        [-totalWidth * 0.56, 0.031],
        [-totalWidth * 0.51, 0.054],
        [totalWidth * 0.51, 0.054],
        [totalWidth * 0.56, 0.038],
      ],
      8,
      true,
    );
    addYardLathe(
      batcher,
      "iron",
      6835518,
      localPoint(totalWidth * 0.54, u, 0),
      axisX,
      [
        [0, 0.036],
        [0.045, 0.036],
        [0.047, 0.018],
        [0.09, 0.017],
      ],
      6,
    );
  }
  for (let u = 0; u < sectionCount; u++) {
    const sectionX = 0.086 * (u + 0.5 - sectionCount * 0.5);
    for (const d of [-1, 1]) {
      const bottomPoint = localPoint(sectionX, 0.075, 0.061 * d),
        columnDir = localPoint(sectionX, 0.875, 0.061 * d)
          .sub(bottomPoint)
          .normalize();
      addYardLathe(
        batcher,
        "paint",
        u === 3 ? 10843466 : sectionColor,
        bottomPoint,
        columnDir,
        [
          [0, 0.026],
          [0.033, 0.043],
          [0.121, 0.036],
          [0.611, 0.031],
          [0.684, 0.043],
          [0.741, 0.021],
        ],
        6,
      );
      addYardBox(
        batcher,
        "rust",
        7753780,
        localPoint(sectionX, 0.044, 0.052 * d),
        localPoint(sectionX, 0.139, 0.048 * d),
        0.041,
        0.051,
      );
    }
    for (const d of [0.114, 0.746])
      addYardBox(
        batcher,
        "paint",
        sectionColor,
        localPoint(sectionX, d, -0.073),
        localPoint(sectionX, d, 0.073),
        0.074,
        0.094,
      );
  }
  for (const u of [-0.39, 0.39])
    addYardTube(
      batcher,
      "rust",
      6309684,
      localPoint(totalWidth * u, 0.15, 0.046),
      localPoint(totalWidth * u, -0.041, 0.072),
      0.03,
    );
  addYardBox(
    batcher,
    "paint",
    6312512,
    localPoint(-totalWidth * 0.48, 0.419, 0),
    localPoint(totalWidth * 0.48, 0.419, 0),
    0.061,
    0.638,
    roll,
    true,
  );
  addYardShadow(batcher, position, 1.81, 0.61, yaw);
}
function addYardLadder(batcher, rng, start, end, width, roll, isWooden = false) {
  const [, sideAxis, upAxis] = yardAxisBasis(start, end, roll),
    length = start.distanceTo(end),
    rungCount = Math.floor(length / 0.26),
    materialName = isWooden ? "wood" : "iron";
  for (const d of [-1, 1]) {
    const c = start.clone().addScaledVector(sideAxis, d * width * 0.5),
      f = end.clone().addScaledVector(sideAxis, d * width * 0.5);
    addYardBox(batcher, materialName, isWooden ? 9860432 : 9672847, c, f, 0.054, 0.082, roll, true);
    if (!isWooden) addYardBox(batcher, "rust", 8212787, c, c.clone().lerp(f, 0.053), 0.069, 0.102, roll);
  }
  for (let d = 0; d < rungCount; d++) {
    const c = yardLerp(start, end, (d + 0.5) / rungCount);
    if (d === 2 || d === rungCount - 3) continue;
    const f = c.clone().addScaledVector(sideAxis, -width * 0.495),
      p = c.clone().addScaledVector(sideAxis, d === rungCount - 4 ? width * 0.13 : width * 0.498);
    p.addScaledVector(upAxis, d === rungCount - 4 ? -0.058 : 0);
    if (isWooden) addYardBox(batcher, "wood", yardPick(rng, YARD_WOOD_COLORS), f, p, 0.054, 0.044);
    else addYardTube(batcher, "iron", 10985616, f, p, 0.018, 6);
    if (d % 3 === 0)
      addYardTube(batcher, "rust", 12097902, f, f.clone().addScaledVector(sideAxis, -0.044), 0.015, 6);
  }
}
function addYardBench(batcher, rng, start, end, width, roll, isLight = false) {
  const [, sideAxis, upAxis] = yardAxisBasis(start, end, roll),
    pointAt = (d, c, f = 0) =>
      yardLerp(start, end, d).addScaledVector(sideAxis, c).addScaledVector(upAxis, f),
    baseColor = isLight ? 11386534 : 4353641,
    slatCount = Math.floor(width / 0.107);
  for (let d = 0; d < slatCount; d++) {
    const c = ((d + 0.5 - slatCount * 0.5) * width) / slatCount,
      f = rng() < 0.22,
      p = f ? rng() * 0.43 + 0.27 : 0.99 - rng() * 0.037,
      m = yardColor(baseColor)
        .multiplyScalar(0.64 + 0.37 * rng())
        .getHex();
    addYardBox(
      batcher,
      "wood",
      m,
      pointAt(0.01, c),
      pointAt(p, c),
      (width / slatCount) * 0.97,
      0.045,
      roll,
      true,
    );
    if (f)
      for (const h of [-0.26, 0, 0.26]) {
        const g = c + (h * width) / slatCount;
        addYardBox(
          batcher,
          "wood",
          yardPick(rng, YARD_WOOD_COLORS),
          pointAt(p, g),
          pointAt(p + 0.036 + rng() * 0.074, g),
          0.019,
          0.03,
          roll,
        );
      }
  }
  for (const d of [-0.48, 0.48])
    addYardBox(
      batcher,
      "wood",
      baseColor,
      pointAt(0, width * d),
      pointAt(1, width * d),
      0.083,
      0.076,
      roll,
      true,
    );
  for (const d of [0.09, 0.78]) {
    addYardBox(
      batcher,
      "wood",
      baseColor,
      pointAt(d, -width * 0.49, 0.043),
      pointAt(d, width * 0.49, 0.043),
      0.051,
      0.109,
    );
    for (const c of [-1, 1])
      addYardTube(
        batcher,
        "rust",
        11828304,
        pointAt(d, c * width * 0.42, 0.067),
        pointAt(d, c * width * 0.42, 0.086),
        0.019,
      );
  }
  addYardBox(
    batcher,
    "wood",
    baseColor,
    pointAt(0.108, -width * 0.346, 0.04),
    pointAt(0.753, width * 0.404, 0.04),
    0.068,
    0.092,
  );
  addYardBox(
    batcher,
    "rust",
    11110755,
    pointAt(0.544, -width * 0.41, 0.055),
    pointAt(0.656, -width * 0.41, 0.055),
    0.056,
    0.022,
    roll,
  );
  addYardTube(
    batcher,
    "iron",
    6308141,
    pointAt(0.592, -width * 0.41, 0.066),
    pointAt(0.592, -width * 0.41, 0.147),
    0.028,
    9,
  );
  addYardTube(
    batcher,
    "iron",
    10190941,
    pointAt(0.592, -width * 0.41, 0.137),
    pointAt(0.592, -width * 0.282, 0.139),
    0.019,
    7,
  );
}
function addYardTrestle(batcher, rng, cornerA, cornerB, cornerC) {
  const joinPoint = yardLerp(cornerA, cornerB, 0.58),
    midAC = yardLerp(cornerA, cornerC, 0.732),
    midBC = yardLerp(cornerB, cornerC, 0.71);
  addYardPlank(batcher, rng, cornerA, cornerB, 0.246, 0.285, 0.085);
  addYardPlank(batcher, rng, cornerA, cornerC, 0.169, 0.228, -0.092);
  addYardPlank(batcher, rng, cornerB, cornerC, 0.162, 0.204, 0.043);
  addYardPlank(batcher, rng, joinPoint, yardLerp(cornerC, joinPoint, 0.138), 0.143, 0.136, 0.02, false);
  for (const u of [midAC, midBC])
    addYardBox(batcher, "wood", 7426877, joinPoint, u, 0.113, 0.103, 0.08, true);
  const planeNormal = cornerB.clone().sub(cornerA).cross(cornerC.clone().sub(cornerA)).normalize();
  if (planeNormal.x < 0) planeNormal.negate();
  for (const u of [joinPoint, cornerC]) {
    const b = u.clone().addScaledVector(planeNormal, 0.116);
    addYardLathe(
      batcher,
      "rust",
      10842187,
      b,
      planeNormal,
      [
        [0, 0.163],
        [0.03, 0.163],
        [0.034, 0.022],
        [0.067, 0.023],
        [0.067, 0.002],
      ],
      7,
    );
  }
  const chainStart = yardLerp(cornerB, cornerC, 0.62);
  addYardRebar(
    batcher,
    rng,
    [
      midAC,
      yardLerp(midAC, chainStart, 0.27).add(yardVec3(0.06, -0.37, 0.102)),
      chainStart,
      chainStart.clone().add(yardVec3(0.09, -0.17, 0.029)),
      chainStart.clone().add(yardVec3(0.103, -0.684, 0.27)),
    ],
    0.019,
  );
}
function addYardDrum(batcher, rng, start, end, radius) {
  const axis = end.clone().sub(start),
    length = axis.length();
  axis.normalize();
  const profile = [
    [0.19 * radius, 0.76 * radius, 0.08],
    [0, 0.82 * radius, 0.51],
    [0, radius],
    [0.091, radius],
    [0.114, radius * 0.92],
    [length - 0.16, radius * 0.92],
    [length - 0.138, 1.08 * radius],
    [length - 0.053, 1.08 * radius],
    [length - 0.03, 1.13 * radius],
    [length, 1.13 * radius],
    [length, 0.79 * radius, 0.61],
    [length - 0.11, 0.776 * radius, 0.27],
    [length - 0.29, 0.776 * radius, 0.05],
    [length - 0.3, 0.007, 0.03],
  ];
  addYardLathe(
    batcher,
    "rust",
    yardPick(rng, YARD_PALE_CONCRETE_COLORS),
    start,
    axis,
    profile,
    11,
    radius > 0.17,
  );
  const midPoint = start.clone().lerp(end, 0.5);
  addYardShadow(batcher, midPoint, length * 1.52, radius * 3.1, Math.atan2(axis.z, axis.x));
}
function addYardBrickPiles(batcher, rng, position, yaw, columnHeights) {
  const { p: localPoint, x: axisX, z: axisZ } = makeYardFrame(position, yaw),
    totalWidth = columnHeights.length * 0.284,
    centerOffset = (columnHeights.length - 1) * 0.142,
    chunkColor = yardColor(11049095);
  for (let b = 0; b < columnHeights.length; b++) {
    const stackHeight = columnHeights[b] * 0.152,
      columnX = b * 0.284 - centerOffset;
    addYardBox(
      batcher,
      "brick",
      10449237,
      localPoint(columnX - 0.142, stackHeight * 0.5, -0.102),
      localPoint(columnX + 0.142, stackHeight * 0.5, -0.102),
      0.303,
      stackHeight,
      0,
      true,
    );
    for (let f = 0; f < columnHeights[b]; f++) {
      if (f < columnHeights[b] - 4 && rng() < 0.34) continue;
      const brickX = columnX + (f % 2 ? 0.089 : -0.029),
        brickY = f * 0.152 + 0.071,
        brickTilt = (rng() - 0.5) * 0.032;
      addYardBox(
        batcher,
        "concrete",
        yardPick(rng, YARD_PALE_CONCRETE_COLORS),
        localPoint(brickX - 0.138, brickY, 0.063),
        localPoint(brickX + 0.136, brickY + brickTilt, 0.063),
        0.099 + rng() * 0.072,
        0.138,
        rng() * 0.13 - 0.061,
      );
    }
    addYardChunk(
      batcher,
      rng,
      "concrete",
      chunkColor,
      localPoint(columnX, stackHeight + 0.015, -0.03),
      yaw,
      0.329,
      0.296,
      0.093,
    );
    if (b % 4 === 0) {
      addYardTube(
        batcher,
        "rust",
        6502690,
        localPoint(columnX, stackHeight - 0.05, 0),
        localPoint(columnX + 0.133, stackHeight + 0.31, 0),
        0.011,
      );
      addYardTube(
        batcher,
        "rust",
        6502690,
        localPoint(columnX + 0.133, stackHeight + 0.31, 0),
        localPoint(columnX + 0.235, stackHeight + 0.36, 0.068),
        0.011,
      );
    }
    if (b % 3)
      addYardIvyLeaf(
        batcher,
        rng,
        localPoint(columnX, stackHeight + 0.063, 0.16),
        axisX,
        axisZ,
        0.56 + rng() * 0.95,
      );
  }
  addYardShadow(batcher, position, totalWidth * 1.27, 1.08, yaw);
}
function addYardWashingMachine(batcher, rng, position, yaw, roll) {
  const { p: localPoint, z: axisZ, x: axisX } = makeYardFrame(position, yaw, 0, roll),
    bodyColor = yardPick(rng, [13289899, 12633272, 11323331]),
    addBoxPart = (d, c, f, p, m, h, g, y, k = false) =>
      addYardBox(batcher, d, c, localPoint(f - h * 0.5, p, m), localPoint(f + h * 0.5, p, m), y, g, roll, k);
  addBoxPart("paint", bodyColor, 0, 0.443, -0.031, 0.754, 0.85, 0.643, true);
  addBoxPart("iron", 5852481, 0, 0.193, 0.294, 0.708, 0.241, 0.021);
  addBoxPart("paint", bodyColor, 0, 0.659, 0.298, 0.727, 0.384, 0.016);
  addBoxPart("rust", 8802619, 0, 0.028, -0.017, 0.675, 0.075, 0.481);
  addBoxPart("iron", 9141096, 0, 0.871, -0.01, 0.771, 0.032, 0.682);
  addBoxPart("paint", bodyColor, 0, 0.896, -0.007, 0.778, 0.034, 0.687);
  addBoxPart("iron", 5525058, 0, 0.787, 0.326, 0.7, 0.121, 0.046);
  addBoxPart("paint", bodyColor, -0.188, 0.788, 0.356, 0.303, 0.096, 0.014);
  addBoxPart("rust", 8544581, -0.191, 0.803, 0.367, 0.258, 0.015, 0.014);
  for (const d of [0.067, 0.269])
    addYardLathe(
      batcher,
      "paint",
      11974825,
      localPoint(d, 0.79, 0.361),
      axisZ,
      [
        [0, 0.049],
        [0.03, 0.047],
        [0.039, 0.038],
        [0.039, 0.001],
      ],
      9,
    );
  const drumCenter = localPoint(0, 0.413, 0.321);
  addYardLathe(
    batcher,
    "iron",
    3683891,
    drumCenter,
    axisZ,
    [
      [-0.024, 0.272],
      [0.061, 0.274],
      [0.089, 0.227],
      [0.064, 0.187],
      [0.04, 0.163, 0.18],
      [0.038, 0.001, 0.04],
    ],
    19,
  );
  addYardLathe(
    batcher,
    "paint",
    15261899,
    drumCenter,
    axisZ,
    [
      [0.064, 0.26],
      [0.092, 0.257],
      [0.098, 0.213],
      [0.077, 0.21],
    ],
    19,
  );
  for (const d of [-1, 1]) {
    addBoxPart("paint", bodyColor, d * 0.342, 0.36, 0.326, 0.059, 0.618, 0.04);
    for (let c = 0; c < 5; c++) {
      const f = d * (0.313 + rng() * 0.042),
        p = 0.621 - rng() * 0.45,
        m = 0.02 + rng() * 0.076;
      addBoxPart("rust", yardPick(rng, YARD_RUST_COLORS), f, p, 0.349, 0.009 + rng() * 0.016, m, 0.009);
    }
  }
  for (const d of [0.147, 0.178, 0.207, 0.237, 0.263])
    addBoxPart("iron", 9600104, -0.009, d, 0.327, 0.614, 0.016, 0.027);
  const cableEnd = position.clone().add(yardVec3(0.52, -position.y + 0.031, -0.23));
  addYardRebar(
    batcher,
    rng,
    [
      localPoint(0.351, 0.71, -0.274),
      localPoint(0.505, 0.62, -0.285),
      localPoint(0.437, 0.216, -0.149),
      cableEnd,
    ],
    0.013,
  );
  addYardIvyLeaf(batcher, rng, localPoint(0.341, 0.91, 0.326), axisX, axisZ, 0.56);
  addYardShadow(batcher, position, 1.19, 1.04, yaw);
}
function buildYardWestSkipCluster(batcher, rng) {
  addYardRubbleMound(batcher, rng, -21.92, 1.92, 2.12, 1.47, 1.39, 1.52, 211, 0.71);
  addYardRubbleMound(batcher, rng, -20.56, 2.49, 1.07, 1.34, 0.66, -0.42, 108, 0.36);
  addYardRubbleMound(batcher, rng, -19.13, 0.345, 0.57, 1.14, 0.28, -0.45, 93, 0.63);
  addYardSkip(batcher, rng, yardVec3(-20.87, 0, 5.84), 1.43);
  addYardCorrugatedSheet(
    batcher,
    rng,
    yardVec3(-20.73, 0.47, 0.45),
    yardVec3(-22.52, 1.662, 2.83),
    1.36,
    -0.16,
    10266529,
  );
  addYardTrestle(
    batcher,
    rng,
    yardVec3(-20.64, 0.225, -0.027),
    yardVec3(-22.6, 1.17, 4.04),
    yardVec3(-22.05, 3.456, 2.26),
  );
  addYardLadder(
    batcher,
    rng,
    yardVec3(-19.126, 0.04, 4.16),
    yardVec3(-20.338, 2.544, 5.42),
    0.521,
    0.39,
    true,
  );
  addYardBench(batcher, rng, yardVec3(-20.72, 0.071, 0.335), yardVec3(-21.122, 1.961, 0.947), 1.006, -0.28);
  addYardPlank(
    batcher,
    rng,
    yardVec3(-19.814, 0.279, -0.258),
    yardVec3(-21.02, 1.52, 3.245),
    0.221,
    0.204,
    0.31,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(-20.64, 1.09, 2.41),
    yardVec3(-18.75, 0.164, 1.437),
    0.114,
    0.144,
    -0.26,
    false,
  );
  addYardTank(batcher, rng, yardVec3(-19.36, 0.588, 2.049), 1.099, 0.546, 0.54);
  addYardRadiator(batcher, rng, yardVec3(-20.313, 0.329, 1.173), 1.033, 0.51, 12);
  addYardGasCylinder(batcher, rng, yardVec3(-19.71, 0.017, 3.244), yardVec3(0.115, 1, -0.059), 6984848);
  addYardDrum(batcher, rng, yardVec3(-19.742, 0.194, 0.113), yardVec3(-18.858, 0.243, -0.774), 0.211);
  addYardDrum(batcher, rng, yardVec3(-19.814, 0.214, 2.928), yardVec3(-18.902, 0.179, 2.211), 0.193);
  addYardWheel(batcher, yardVec3(-19.091, 0.414, 2.404), yardVec3(0.67, 0.491, -0.54), 0.379, true);
  addYardBrickPiles(
    batcher,
    rng,
    yardVec3(-23.111, 0, 8.935),
    1.336,
    [3, 5, 7, 9, 11, 12, 16, 19, 17, 21, 21, 21, 18, 16, 14, 14],
  );
  addYardRubbleMound(batcher, rng, -21.94, 9.26, 1.84, 2.79, 1.351, 0.061, 127, 0.56);
  addYardBench(
    batcher,
    rng,
    yardVec3(-20.741, 0.054, 8.331),
    yardVec3(-22.168, 2.108, 9.51),
    1.11,
    0.244,
    true,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(-20.914, 0.275, 7.648),
    yardVec3(-22.51, 3.09, 11.23),
    0.221,
    0.219,
    -0.08,
  );
  addYardGasCylinder(batcher, rng, yardVec3(-20.058, 0.01, 8.479), yardVec3(-0.01, 1, 0.04), 9468991);
}
function buildYardWestMachineCluster(batcher, rng) {
  addYardBrickPiles(
    batcher,
    rng,
    yardVec3(-22.934, 0, -8.805),
    1.589,
    [11, 14, 17, 17, 21, 22, 22, 19, 18, 14, 11, 12, 11, 7, 5, 4],
  );
  addYardRubbleMound(batcher, rng, -21.618, -8.384, 2.41, 1.46, 1.577, 1.272, 252, 0.703);
  addYardRubbleMound(batcher, rng, -20.296, -6.544, 0.776, 1.141, 0.522, -0.437, 106, 0.47);
  addYardRubbleMound(batcher, rng, -19.79, -9.613, 1.153, 2.368, 0.592, 0.171, 96, 0.31);
  const t = yardVec3(-22.38, 3.512, -9.63);
  addYardPlank(batcher, rng, yardVec3(-20.219, 0.322, -5.911), t, 0.227, 0.324, -0.324);
  addYardPlank(
    batcher,
    rng,
    yardVec3(-19.252, 0.158, -8.43),
    yardVec3(-22.803, 2.771, -8.878),
    0.253,
    0.203,
    0.212,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(-19.164, 0.111, -5.84),
    yardVec3(-21.434, 1.692, -7.24),
    0.146,
    0.149,
    0.372,
    false,
  );
  addYardCorrugatedSheet(
    batcher,
    rng,
    yardVec3(-19.875, 0.27, -8.82),
    yardVec3(-21.75, 2.873, -9.919),
    1.74,
    0.284,
    8225390,
  );
  addYardBench(
    batcher,
    rng,
    yardVec3(-20.642, 0.467, -7.409),
    yardVec3(-21.661, 2.543, -8.036),
    0.944,
    0.267,
    true,
  );
  addYardLadder(batcher, rng, yardVec3(-21.173, 0.505, -6.287), yardVec3(-22.918, 2.71, -8.44), 0.46, 0.21);
  addYardWashingMachine(batcher, rng, yardVec3(-20.406, 0.46, -6.798), 2.01, -0.245);
  addYardGasCylinder(batcher, rng, yardVec3(-20.103, 0.01, -5.928), yardVec3(-0.021, 1, 0.046), 12411974);
  addYardGasCylinder(batcher, rng, yardVec3(-19.508, 0.316, -7.246), yardVec3(-0.074, 0.042, -1), 9742757);
  addYardRadiator(batcher, rng, yardVec3(-19.33, 0.042, -6.518), 1.69, 0.562, 14);
  addYardWheel(batcher, yardVec3(-19.432, 0.328, -5.71), yardVec3(0.611, 0.331, 0.627), 0.344);
  addYardWheel(batcher, yardVec3(-20.981, 0.199, -6.249), yardVec3(0.055, 1, 0.17), 0.337);
  addYardDrum(batcher, rng, yardVec3(-20.36, 0.856, -7.521), yardVec3(-20.039, 0.293, -6.194), 0.184);
  addYardBrickPiles(
    batcher,
    rng,
    yardVec3(-22.162, 0, -14.011),
    1.44,
    [7, 11, 13, 16, 18, 18, 20, 20, 17, 18, 15, 12, 7, 6, 6],
  );
  addYardRubbleMound(batcher, rng, -20.628, -13.887, 1.428, 2.479, 1.249, -0.117, 119, 0.51);
  addYardTrestle(
    batcher,
    rng,
    yardVec3(-19.677, 0.199, -11.72),
    yardVec3(-21.923, 1.09, -16.41),
    yardVec3(-21.562, 3.42, -14.472),
  );
  for (let e = 0; e < 4; e++)
    addYardDrum(
      batcher,
      rng,
      yardVec3(-20.84, 1.004, -12.638 - e * 0.51),
      yardVec3(-19.157, 0.266, -13.064 - e * 0.493),
      0.226,
    );
}
function buildYardWestScatterCluster(batcher, rng) {
  addYardRubbleMound(batcher, rng, -19.424, -3.716, 0.557, 0.881, 0.231, 0.358, 122, 0.53);
  addYardRubbleMound(batcher, rng, -19.105, -1.401, 0.609, 0.584, 0.162, -0.31, 108, 0.29);
  addYardRubbleMound(batcher, rng, -17.176, -3.557, 0.883, 0.498, 0.217, -0.19, 96, 0.49);
  addYardRubbleMound(batcher, rng, -16.211, -4.374, 0.735, 1.331, 0.441, 0.127, 117, 0.61);
  addYardRubbleMound(batcher, rng, -16.455, 1.947, 0.724, 1.201, 0.621, -0.166, 99, 0.58);
  addYardWheel(batcher, yardVec3(-19.3, 0.251, -3.563), yardVec3(0.38, 0.863, 0.225), 0.341, true);
  addYardDrum(batcher, rng, yardVec3(-19.593, 0.167, -1.544), yardVec3(-18.732, 0.143, -1.814), 0.127);
  addYardDrum(batcher, rng, yardVec3(-19.638, 0.166, -3.066), yardVec3(-19.13, 0.108, -3.69), 0.109);
  addYardLadder(
    batcher,
    rng,
    yardVec3(-19.72, 0.109, -4.792),
    yardVec3(-18.079, 0.101, -3.241),
    0.407,
    -0.087,
    true,
  );
  addYardCorrugatedSheet(
    batcher,
    rng,
    yardVec3(-17.841, 0.08, -3.118),
    yardVec3(-15.964, 0.684, -4.195),
    0.851,
    -0.099,
    11973272,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(-17.851, 0.117, -3.206),
    yardVec3(-15.575, 0.65, -4.202),
    0.122,
    0.185,
    -0.286,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(-15.816, 0.864, 1.599),
    yardVec3(-18.434, 0.131, 0.362),
    0.177,
    0.198,
    -0.181,
  );
  addYardGasCylinder(batcher, rng, yardVec3(-16.372, 0.321, -5.196), yardVec3(0.65, 0.011, -0.86), 12223056);
  addYardShadow(batcher, yardVec3(-19.348, 0, -3.418), 1.104, 0.969);
}
function buildYardEastCluster(batcher, rng) {
  addYardBrickPiles(
    batcher,
    rng,
    yardVec3(15.765, 0, -7.855),
    -1.355,
    [6, 9, 12, 16, 20, 21, 19, 21, 21, 17, 16, 10, 9, 9, 6],
  );
  addYardRubbleMound(batcher, rng, 14.689, -7.514, 1.492, 2.418, 1.429, 0.043, 194, 0.69);
  addYardRubbleMound(batcher, rng, 12.668, -6.883, 0.914, 1.293, 0.303, 0.344, 79, 0.24);
  addYardCorrugatedSheet(
    batcher,
    rng,
    yardVec3(13.71, 0.162, -9.333),
    yardVec3(15.371, 2.731, -8.526),
    1.078,
    -0.143,
    9938333,
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(12.006, 0.116, -8.494),
    yardVec3(15.147, 2.281, -7.577),
    0.172,
    0.293,
    0.156,
  );
  addYardLadder(batcher, rng, yardVec3(13.148, 0.096, -5.77), yardVec3(15.604, 2.351, -7.671), 0.481, 0.19);
  addYardTank(batcher, rng, yardVec3(13.788, 0.563, -7.719), -1.017, -0.194, -0.322);
  addYardWashingMachine(batcher, rng, yardVec3(13.491, 0.097, -5.621), -1.76, 0.112);
  addYardRadiator(batcher, rng, yardVec3(13.184, 0.054, -6.188), -1.39, 0.208, 9);
  addYardRubbleMound(batcher, rng, 16.527, 0.037, 2.019, 2.651, 1.046, 0.261, 145, 0.41);
  addYardBench(batcher, rng, yardVec3(14.926, 0.28, 0.249), yardVec3(16.432, 1.829, 0.94), 0.942, 0.115);
  addYardGasCylinder(batcher, rng, yardVec3(14.751, 0.013, -0.536), yardVec3(0.034, 1, 0.011), 11884344);
  addYardGasCylinder(batcher, rng, yardVec3(14.611, 0.013, -1.144), yardVec3(0.022, 1, 0.016), 6654099);
  addYardGasCylinder(batcher, rng, yardVec3(13.659, 0.311, -1.73), yardVec3(0.074, 0.042, 0.965), 9731919);
  for (let t = 0; t < 3; t++)
    addYardWheel(
      batcher,
      yardVec3(13.337 + t * 0.021, 0.103 + 0.192 * t, 1.298 - t * 0.04),
      yardVec3(0.056, 1, 0),
      0.341,
    );
  addYardRubbleMound(batcher, rng, 15.763, 7.41, 1.412, 3.149, 1.18, 0.117, 174, 0.536);
  addYardRubbleMound(batcher, rng, 13.218, 6.38, 1.267, 1.712, 0.473, -0.327, 83, 0.51);
  addYardTrestle(
    batcher,
    rng,
    yardVec3(13.631, 0.202, 4.882),
    yardVec3(15.774, 0.684, 9.867),
    yardVec3(15.221, 3.17, 7.832),
  );
  addYardPlank(
    batcher,
    rng,
    yardVec3(15.27, 1.535, 7.848),
    yardVec3(11.838, 0.126, 7.739),
    0.196,
    0.148,
    -0.168,
  );
  addYardDrum(batcher, rng, yardVec3(14.623, 0.417, 6.953), yardVec3(12.44, 0.317, 6.578), 0.271);
  addYardDrum(batcher, rng, yardVec3(14.443, 0.472, 7.333), yardVec3(12.204, 0.281, 7.194), 0.29);
  addYardBench(
    batcher,
    rng,
    yardVec3(14.177, 0.424, 7.929),
    yardVec3(15.55, 2.131, 8.841),
    1.185,
    -0.037,
    true,
  );
}
function addYardBag(batcher, rng, position, yaw, scale) {
  const { p: localPoint } = makeYardFrame(position, yaw),
    fabricMesh = batcher.batch("fabric"),
    color = yardColor(yardPick(rng, [12824721, 13943972, 12038028, 9995623])),
    ringProfile = [
      [0, 0.71],
      [0.081, 0.94],
      [0.195, 1],
      [0.271, 0.84],
      [0.333, 0.46],
      [0.377, 0.19],
      [0.454, 0.39],
    ],
    ringSegments = 12;
  for (let d = 0; d < ringProfile.length; d++) {
    const [c, f] = ringProfile[d],
      p = fabricMesh.pos.length / 3;
    for (let m = 0; m <= ringSegments; m++) {
      const h = (m / ringSegments) * YARD_TAU,
        g = 1 + 0.103 * Math.sin(h * 5 + c * 8) + 0.067 * Math.cos(3 * h + c * 14),
        y = Math.cos(h) * f * g * 0.329 + Math.max(0, c - 0.23) * 0.71,
        k = -Math.sin(h) * f * g * 0.206,
        z = c + (d ? 0.028 : 0.002) * Math.sin(h * 5 + 2 * d),
        w = 0.71 + 0.219 * Math.cos(h * 5 + c * 9);
      fabricMesh.vertex(localPoint(y * scale, z * scale, k * scale), m * 0.139, c, color, w);
    }
    if (d) fabricMesh.bridge(p - ringSegments - 1, p, ringSegments);
  }
  const rustRingPos = localPoint(0.106 * scale, 0.38 * scale, 0);
  addYardLathe(
    batcher,
    "rust",
    7750956,
    rustRingPos,
    YARD_UP,
    [
      [-0.008, 0.069 * scale],
      [0.007, 0.065 * scale],
    ],
    8,
  );
  const fabricRingPos = localPoint(0.125 * scale, 0.407 * scale, 0);
  addYardLathe(
    batcher,
    "fabric",
    5850932,
    fabricRingPos,
    YARD_UP,
    [
      [0, 0.087 * scale],
      [0, 0.002],
    ],
    9,
  );
  addYardShadow(batcher, position, scale * 1.04, scale * 0.72, yaw);
}
function scatterYardDebrisPatch(batcher, rng, centerX, centerZ, yaw, radiusA, radiusB, count) {
  const center = yardVec3(centerX, 0, centerZ),
    { p: localPoint } = makeYardFrame(center, yaw);
  for (let u = 0; u < count; u++) {
    const angle = rng() * YARD_TAU,
      radiusFactor = Math.sqrt(rng()),
      position = localPoint(
        Math.cos(angle) * radiusA * radiusFactor,
        0.005 + 0.004 * (1 - radiusFactor),
        Math.sin(angle) * radiusB * radiusFactor,
      ),
      size = 0.051 + rng() ** 1.5 * 0.177,
      isPaintChip = rng() < 0.57,
      color = yardPick(rng, isPaintChip ? YARD_PAINT_COLORS : YARD_RUBBLE_COLORS);
    if (u % 5 === 0) {
      const halfLength = yardPolar(yaw + (rng() - 0.5) * 1.57, size * 1.61, 0.017 + rng() * 0.048);
      addYardBox(
        batcher,
        "wood",
        yardPick(rng, YARD_WOOD_COLORS),
        position.clone().sub(halfLength),
        position.clone().add(halfLength),
        0.047,
        0.042,
        rng() * 0.377,
      );
    } else
      addYardChunk(
        batcher,
        rng,
        isPaintChip ? "paint" : "concrete",
        color,
        position,
        rng() * YARD_TAU,
        size,
        size * (0.43 + 0.58 * rng()),
        0.02 + rng() * 0.034,
        rng() - 0.5,
      );
    if (u % 3 === 0) addYardShadow(batcher, position, size * 1.95, size * 1.77, yaw);
  }
}
function buildYardScatterAndFences(batcher, rng) {
  for (const t of [
    [-18.329, -2.941, -0.79, 0.641, 0.441, 79],
    [-19.819, -2.276, 1.61, 0.98, 0.293, 71],
    [-18.898, -0.548, 1.415, 0.993, 0.536, 80],
    [-17.77, -4.42, -0.49, 1.117, 0.616, 91],
    [-17.487, 0.943, 0.19, 0.936, 0.367, 57],
    [-19.135, 3.911, 1.473, 1.337, 0.396, 90],
    [13.443, -4.091, 1.352, 1.137, 1.127, 78],
    [13.931, -9.097, 0.542, 1.937, 1.274, 93],
    [12.93, 0.536, 1.449, 1.846, 0.917, 84],
    [13.963, 8.209, -1.472, 1.081, 1.469, 83],
  ])
    scatterYardDebrisPatch(batcher, rng, ...t);
  for (const [t, e, s, a] of [
    [-18.895, -0.359, 0.321, 0.97],
    [-18.749, -0.698, -0.34, 0.677],
    [-18.133, -3.591, 0.238, 0.77],
    [-19.757, -4.574, 0.557, 0.91],
    [-19.957, -4.982, 0.174, 1.066],
    [-19.863, -5.358, -0.587, 0.87],
    [-19.488, 3.872, 1.286, 1.17],
    [13.661, -4.454, 0.61, 1.08],
    [13.353, -4.11, 0.416, 0.836],
    [13.777, -3.92, -0.248, 1.17],
    [13.668, 0.813, -1.471, 0.97],
  ])
    addYardBag(batcher, rng, yardVec3(t, 0, e), s, a);
  for (const [t, e, s, a, l, x] of [
    [15.233, -3.957, -1.088, 1.79, 1.048, 0.431],
    [15.856, -10.984, -1.821, 2.482, 1.334, -0.541],
  ]) {
    const { p: r, z: i } = makeYardFrame(yardVec3(t, 0, e), s, -0.018, x);
    i.y = 0;
    i.normalize();
    for (const u of [-1, 1]) {
      addYardBox(
        batcher,
        "wood",
        9270618,
        r(a * 0.45 * u, 0, 0),
        r(a * 0.45 * u, l + 0.047, 0),
        0.094,
        0.088,
        0,
        true,
      );
      const b = r(a * 0.45 * u, 0.047, 0);
      b.y = 0.041;
      addYardBox(
        batcher,
        "wood",
        8543296,
        b.clone().addScaledVector(i, -0.389),
        b.clone().addScaledVector(i, 0.439),
        0.071,
        0.083,
        0,
        true,
      );
    }
    for (const u of [0.27, 0.94])
      addYardBox(batcher, "wood", 9930090, r(-a * 0.5, l * u, 0), r(a * 0.5, l * u, 0), 0.077, 0.13, x, true);
    addYardBox(batcher, "rust", 10316099, r(-a * 0.43, 0.182, 0.047), r(a * 0.43, l, 0.047), 0.041, 0.083);
    for (let u = 0; u <= 14; u++) {
      if (u === 4 || u === 7 || u === 8) continue;
      const b = (u / 14 - 0.5) * a * 0.823,
        d = u === 6 || u === 9 ? 0.47 + rng() * 0.28 : 1.04 + rng() * 0.095;
      addYardBox(
        batcher,
        "wood",
        yardPick(rng, YARD_PAINT_COLORS),
        r(b, 0.113, 0.083),
        r(b, l * d, 0.083),
        0.068,
        0.038,
      );
      addYardTube(batcher, "rust", 9718071, r(b, l * 0.27, 0.097), r(b, l * 0.27, 0.131), 0.012, 5);
    }
    addYardShadow(batcher, r(0, 0, 0), a * 1.23, 0.84, s);
  }
}
function buildDemolitionYard(parent, context) {
  const batcher = createYardBatcher(context);
  buildYardWestSkipCluster(batcher, context.rng(367765));
  buildYardWestMachineCluster(batcher, context.rng(38680));
  buildYardWestScatterCluster(batcher, context.rng(32495));
  buildYardEastCluster(batcher, context.rng(91260));
  buildYardScatterAndFences(batcher, context.rng(538861));
  batcher.done(parent);
}
const FULL_TURN = 2 * PI,
  QUARTER_TURN = PI * 0.5,
  clampRange = (value, low = 0, high = 1) => max(low, min(high, value)),
  RUST_COLOR = 8212534,
  METAL_COLOR = 11635281,
  DARK_COLOR = 4077875,
  WOOD_TAN_COLOR = 10186829,
  PAPER_CREAM_COLOR = 14535851,
  LINEN_GRAY_COLOR = 11054494,
  RED_PAINT_COLOR = 8928050,
  TEAL_COLOR = 5338219,
  CARDBOARD_COLORS = [11835757, 12627342, 10059870, 12032114, 12954758],
  FOLDER_COLORS = [9600081, 12098670, 9325110, 5795427, 7826001, 6976624, 13878681],
  LINEN_COLORS = [12365977, 8941920, 9542282, 6902349, 4612956, 6058109, 11763806],
  VESTIGE_TILE_COLORS = [9611424, 13945520, 12893609, 10006956, 7115141, 12433310],
  VESTIGE_TEXTURE_MATERIALS = {
    "annex-letters": {
      map: "/art/annex-letters.webp",
      alphaTest: 0.32,
      roughness: 0.88,
    },
    "squat-printed": {
      map: "/art/ephemera.webp",
      roughness: 0.779,
      side: 2,
    },
    "litter-papers": {
      map: "/art/litter-papers.webp",
      roughness: 0.81,
      side: 2,
    },
    "infirmary-forms": {
      map: "/art/infirmary-forms.webp",
      roughness: 0.86,
      side: 2,
    },
    "infirmary-fieldbook": {
      map: "/art/infirmary-fieldbook.webp",
      roughness: 0.92,
      side: 2,
    },
    "poolprops-tickets": {
      map: "/art/poolprops-tickets.webp",
      roughness: 0.89,
      side: 2,
    },
    recepPapier: {
      map: "/art/graf-foyer.webp",
      roughness: 0.89,
      alphaTest: 0.43,
      side: 2,
    },
    filterPlate: {
      map: "/art/filtration.webp",
      roughness: 0.53,
      metalness: 0.1,
    },
    "gallery-lin": {
      map: "/art/gallery-lin.webp",
      normalMap: "/art/gallery-lin-n.webp",
      roughness: 0.96,
      bump: 0.48,
      side: 2,
    },
    "squat-fabric": {
      map: "/art/upholstery.webp",
      normalMap: "/art/upholstery-n.webp",
      roughness: 0.91,
      bump: 0.67,
      side: 2,
    },
  },
  gridCellUv = (cellIndex, columns, rows = columns, inset = 0.009) => [
    ((cellIndex % columns) + inset) / columns,
    1 - (floor(cellIndex / columns) + inset) / rows,
    (1 - 2 * inset) / columns,
    -(1 - 2 * inset) / rows,
  ];
function resolveDecalRegion(decalKey) {
  if (typeof decalKey == "number") {
    if (decalKey < 9) return ["squat-printed", gridCellUv(decalKey, 3)];
    if (decalKey < 15) return ["litter-papers", gridCellUv(decalKey - 9, 3, 2, 0.014)];
    if (decalKey < 19)
      return [
        "poolprops-tickets",
        [
          (decalKey % 2 === 1 ? 0 : 0.5) + 0.006,
          1 - floor((decalKey - 15) / 2) * 0.25 - 0.006,
          0.488,
          -0.238,
        ],
      ];
    if (decalKey < 23) return ["infirmary-fieldbook", gridCellUv(decalKey - 19, 2)];
    const [a, l, x, r] = [
      [0, 0, 2, 2],
      [2, 0, 2, 2],
      [0, 2, 2, 2],
      [2, 2, 2, 1],
      [2, 3, 1, 1],
      [3, 3, 1, 1],
    ][decalKey - 23];
    return [
      "infirmary-forms",
      [(a + 0.016) * 0.25, 1 - (l + 0.016) * 0.25, (x - 0.032) * 0.25, -(r - 0.032) * 0.25],
    ];
  }
  if (foyerPrintAtlas.cells[decalKey]) {
    const [a, l, x, r] = foyerPrintAtlas.cells[decalKey];
    return [
      "recepPapier",
      [
        a / foyerPrintAtlas.width,
        1 - l / foyerPrintAtlas.height,
        x / foyerPrintAtlas.width,
        -r / foyerPrintAtlas.height,
      ],
    ];
  }
  const plateRect = {
    danger: [837, 768, 286, 180],
    log: [568, 768, 269, 424],
    plan: [0, 768, 568, 424],
    closed: [1123, 768, 413, 424],
    dial: [1312, 0, 224, 224],
    motors: [837, 1092, 286, 100],
    filters: [837, 948, 286, 70],
  }[decalKey];
  if (plateRect) {
    const [a, l, x, r] = plateRect;
    return ["filterPlate", [(a + 2) / 1536, 1 - (l + 2) / 1192, (x - 4) / 1536, -(r - 4) / 1192]];
  }
  const isLargeGlyphSet = KEYCAP_GLYPH_LABELS.includes(decalKey),
    glyphIndex = isLargeGlyphSet
      ? KEYCAP_GLYPH_LABELS.indexOf(decalKey)
      : PAPER_LABEL_TEXTS.indexOf(decalKey);
  if (glyphIndex < 0) throw Error("Missing inscription " + decalKey);
  const glyphColumns = isLargeGlyphSet ? 16 : 4;
  return [
    "annex-letters",
    [
      ((glyphIndex % glyphColumns) + 0.012) / glyphColumns,
      1 - ((isLargeGlyphSet ? 0 : 8) + floor(glyphIndex / glyphColumns) + 0.024) / 16,
      0.976 / glyphColumns,
      -0.952 / 16,
    ],
  ];
}
const TEMP_VEC3 = new Vector3();
class VestigeMeshBatch {
  constructor(n) {
    this.name = n;
    this.pos = [];
    this.uv = [];
    this.rgb = [];
    this.index = [];
    this.color = new Color();
  }
  put(n, [t, e, s, a = 1], l, x) {
    TEMP_VEC3.set(t, e, s).applyMatrix4(n);
    const r = this.pos.length / 3,
      i = this.color;
    this.pos.push(TEMP_VEC3.x, TEMP_VEC3.y, TEMP_VEC3.z);
    this.uv.push(l, x);
    this.rgb.push(i.r * a, i.g * a, i.b * a);
    return r;
  }
  quad(n, t, e, s, a, l) {
    const [x, r, i, u] = l,
      b = this.put(n, t, x, r);
    this.put(n, e, x + i, r);
    this.put(n, s, x + i, r + u);
    this.put(n, a, x, r + u);
    this.index.push(b, b + 3, b + 1, b + 1, b + 3, b + 2);
  }
  finish(n, t, e) {
    const s = new BufferGeometry();
    for (const [l, x, r] of [
      ["position", this.pos, 3],
      ["uv", this.uv, 2],
      ["color", this.rgb, 3],
    ])
      s.setAttribute(l, new Float32BufferAttribute(x, r));
    s.setIndex(this.index);
    s.computeVertexNormals();
    const a = new Mesh(s, t.mat(this.name, 16777215, VESTIGE_TEXTURE_MATERIALS[this.name]));
    a.name = "Vestiges / " + e + " / " + this.name;
    a.userData.sector = e;
    if (VESTIGE_TEXTURE_MATERIALS[this.name] && !this.name.endsWith("lin") && this.name !== "squat-fabric") {
      a.userData.noBake = true;
      a.userData.noShadow = true;
    }
    n.add(a);
  }
}
function runVestigeSector(group, context, sectorName, seed, buildCallback) {
  const rng = context.rng(seed),
    batchByMaterial = new Map(),
    counts = {};
  buildCallback({
    rand: rng,
    between: (i, u) => i + (u - i) * rng(),
    pick: (i) => i[floor(rng() * i.length)],
    count(i, u = 1) {
      counts[i] = (counts[i] || 0) + u;
    },
    material(i, u) {
      if (!batchByMaterial.has(i)) batchByMaterial.set(i, new VestigeMeshBatch(i));
      const b = batchByMaterial.get(i);
      b.color.setHex(u);
      return b;
    },
  });
  for (const i of batchByMaterial.values()) i.finish(group, context, sectorName);
  return counts;
}
function makeTransform(posX = 0, posY = 0, posZ = 0, yaw = 0, pitch = 0, roll = 0, parent) {
  const matrix = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, roll, "YXZ"));
  matrix.setPosition(posX, posY, posZ);
  return parent ? matrix.premultiply(parent) : matrix;
}
const composeVestigeTransform = (parent, x, y, z, yaw = 0, pitch = 0, roll = 0) =>
    makeTransform(x, y, z, yaw, pitch, roll, parent),
  randomUvRect = (context, width, height) => [context.rand() * 1.378, context.rand() * 1.74, width, -height];
function addParametricGrid(context, matrix, materialName, colorHex, segmentsU, segmentsV, surfaceFn, uvRect) {
  const batch = context.material(materialName, colorHex),
    [uOrigin, vOrigin, uSpan, vSpan] = uvRect;
  for (let c = 0; c <= segmentsV; c++)
    for (let f = 0; f <= segmentsU; f++) {
      const fracU = f / segmentsU,
        fracV = c / segmentsV,
        vertexIndex = batch.put(
          matrix,
          surfaceFn(fracU, fracV),
          uOrigin + fracU * uSpan,
          vOrigin + fracV * vSpan,
        );
      if (f && c)
        batch.index.push(
          vertexIndex - segmentsU - 2,
          vertexIndex - 1,
          vertexIndex - segmentsU - 1,
          vertexIndex - segmentsU - 1,
          vertexIndex - 1,
          vertexIndex,
        );
    }
}
function addInscriptionQuad(
  context,
  matrix,
  decalKey,
  centerX,
  centerY,
  depthZ,
  width,
  height,
  colorHex = 15129280,
) {
  const [materialName, uvRect] = resolveDecalRegion(decalKey);
  addParametricGrid(
    context,
    matrix,
    materialName,
    colorHex,
    1,
    1,
    (b, d) => [centerX + (b - 0.5) * width, centerY + (0.5 - d) * height, depthZ],
    uvRect,
  );
}
function addVestigeBox(
  context,
  matrix,
  materialName,
  colorHex,
  centerX,
  centerY,
  centerZ,
  sizeX,
  sizeY,
  sizeZ,
) {
  const batch = context.material(materialName, colorHex),
    minX = centerX - sizeX * 0.5,
    maxX = centerX + sizeX * 0.5,
    maxZ = centerZ + sizeZ * 0.5,
    minZ = centerZ - sizeZ * 0.5,
    minY = centerY - sizeY * 0.5,
    maxY = centerY + sizeY * 0.5,
    bottomShade = sizeY > 0.025 ? 0.58 : 0.81,
    topA = [minX, maxY, maxZ],
    topB = [maxX, maxY, maxZ],
    topC = [maxX, maxY, minZ],
    topD = [minX, maxY, minZ],
    bottomA = [minX, minY, maxZ, bottomShade],
    bottomB = [maxX, minY, maxZ, bottomShade],
    bottomC = [maxX, minY, minZ, bottomShade],
    bottomD = [minX, minY, minZ, bottomShade];
  batch.quad(matrix, topA, topB, bottomB, bottomA, randomUvRect(context, sizeX, sizeY));
  batch.quad(matrix, topB, topC, bottomC, bottomB, randomUvRect(context, sizeZ, sizeY));
  batch.quad(matrix, topC, topD, bottomD, bottomC, randomUvRect(context, sizeX, sizeY));
  batch.quad(matrix, topD, topA, bottomA, bottomD, randomUvRect(context, sizeZ, sizeY));
  batch.quad(matrix, topD, topC, topB, topA, randomUvRect(context, sizeX, sizeZ));
  batch.quad(matrix, bottomA, bottomB, bottomC, bottomD, randomUvRect(context, sizeX, sizeZ));
}
function addVestigeLathe(context, matrix, materialName, colorHex, profile, segments = 12) {
  const batch = context.material(materialName, colorHex),
    uvWidth = max(...profile.map((b) => b[0])) * FULL_TURN;
  let prevRing,
    vCoord = context.rand(),
    uOffset = context.rand();
  for (let b = 0; b < profile.length; b++) {
    const [radius, height, shade = 1] = profile[b];
    if (b) vCoord += hypot(radius - profile[b - 1][0], height - profile[b - 1][1]);
    const ringIndices = [];
    for (let m = 0; m <= segments; m++) {
      const angle = (m * FULL_TURN) / segments;
      ringIndices.push(
        radius || !m
          ? batch.put(
              matrix,
              [sin(angle) * radius, height, cos(angle) * radius, shade],
              uOffset + (m / segments) * uvWidth,
              vCoord,
            )
          : ringIndices[0],
      );
      if (!(!m || !prevRing)) {
        if (profile[b - 1][0]) batch.index.push(prevRing[m - 1], prevRing[m], ringIndices[m - 1]);
        if (radius) batch.index.push(ringIndices[m - 1], prevRing[m], ringIndices[m]);
      }
    }
    prevRing = ringIndices;
  }
}
function addVestigeTubeBetween(
  context,
  matrix,
  materialName,
  colorHex,
  fromPoint,
  toPoint,
  radius,
  segments = 6,
) {
  const startVec = new Vector3(...fromPoint),
    delta = new Vector3(...toPoint).sub(startVec),
    rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.clone().normalize()),
    tubeMatrix = new Matrix4().makeRotationFromQuaternion(rotation).setPosition(startVec).premultiply(matrix);
  addVestigeLathe(
    context,
    tubeMatrix,
    materialName,
    colorHex,
    [
      [radius, 0],
      [radius, delta.length()],
    ],
    segments,
  );
}
function addVestigeCurvedTube(
  context,
  matrix,
  materialName,
  colorHex,
  points,
  radius,
  lengthSegments = 12,
  radialSegments = 5,
) {
  const curve = new CatmullRomCurve3(points.map((b) => new Vector3(...b)));
  curve.arcLengthDivisions = 24;
  const frames = curve.computeFrenetFrames(lengthSegments, false),
    spacedPoints = curve.getSpacedPoints(lengthSegments);
  addParametricGrid(
    context,
    matrix,
    materialName,
    colorHex,
    radialSegments,
    lengthSegments,
    (b, d) => {
      const c = Math.round(d * lengthSegments),
        f = FULL_TURN * b;
      return spacedPoints[c]
        .clone()
        .addScaledVector(frames.normals[c], radius * cos(f))
        .addScaledVector(frames.binormals[c], -radius * sin(f))
        .toArray();
    },
    randomUvRect(context, radius * FULL_TURN, curve.getLength()),
  );
}
function addVestigeRubbleMound(
  context,
  originX,
  originZ,
  width,
  depth,
  yaw,
  height,
  chunkCount,
  kind = "plaster",
) {
  const matrix = makeTransform(originX, 6e-4 + context.rand() * 58e-5, originZ, yaw),
    { rand: nextRand, pick: pickFrom, between: randBetween } = context,
    gridCols = clampRange(Math.round(width * 6), 5, 16),
    gridRows = clampRange(Math.round(depth * 6), 4, 10),
    phase = nextRand() * FULL_TURN,
    isTile = kind === "tile",
    isBrick = kind === "brick",
    isAsh = kind === "ash",
    heightGrid = Array.from(
      {
        length: gridRows + 1,
      },
      (P, _) =>
        Array.from(
          {
            length: gridCols + 1,
          },
          (T, R) => {
            const C = (2 * R) / gridCols - 1,
              E = (2 * _) / gridRows - 1,
              N = (C * C + E * E) * (0.992 + 0.19 * sin(6 * C + phase) * cos(8 * E));
            return max(0, 1.08 - N * 1.416) ** 1.37 * height * randBetween(0.56, 1.04);
          },
        ),
    ),
    sampleHeight = (P, _) => {
      const T = clampRange(P / width + 0.5) * gridCols,
        R = clampRange(_ / depth + 0.5) * gridRows,
        C = min(floor(T), gridCols - 1),
        E = min(floor(R), gridRows - 1),
        N = T - C,
        O = R - E,
        X = heightGrid[E],
        L = heightGrid[E + 1];
      return N + O < 1
        ? (1 - N - O) * X[C] + N * X[C + 1] + O * L[C]
        : (N + O - 1) * L[C + 1] + (1 - N) * L[C] + (1 - O) * X[C + 1];
    },
    dirtColor = isBrick ? 11239778 : isAsh ? 7492933 : 12235937,
    dirtBatch = context.material("dirt", dirtColor),
    indexCache = heightGrid.map((P) => P.map(() => -1)),
    getVertex = (P, _) => {
      if (indexCache[_][P] === -1) {
        const T = P / gridCols,
          R = _ / gridRows,
          C = heightGrid[_][P];
        indexCache[_][P] = dirtBatch.put(
          matrix,
          [width * (T - 0.5), C, depth * (R - 0.5), randBetween(0.5, 1.04)],
          originX + T * width,
          originZ - R * depth,
        );
      }
      return indexCache[_][P];
    };
  for (let P = 1; P <= gridRows; P++)
    for (let _ = 1; _ <= gridCols; _++)
      if (heightGrid[P][_] || heightGrid[P - 1][_ - 1] || heightGrid[P - 1][_] || heightGrid[P][_ - 1]) {
        const T = getVertex(_ - 1, P - 1),
          R = getVertex(_, P - 1),
          C = getVertex(_ - 1, P),
          E = getVertex(_, P);
        dirtBatch.index.push(T, C, R, R, C, E);
      }
  const placed = [],
    chunkColors = isBrick
      ? [12823697, 9921864, 11897448, 7749166]
      : isAsh
        ? [8415572, 5257522, 10060916]
        : [9930613, 12037779, 14866115, 9734524, 9206117, 14603457];
  for (let P = 0; P < chunkCount; P++) {
    const _ = nextRand() * FULL_TURN,
      T = nextRand() ** 0.59,
      R = cos(_) * T * width * 0.42,
      C = sin(_) * T * depth * 0.407,
      E = isTile && nextRand() < 0.61;
    let N = min(
      width * 0.136,
      depth * 0.15,
      randBetween(0.023, 0.043) + nextRand() ** 3 * min(0.17, depth * 0.112),
    );
    if (P < 5) N = min(depth * 0.156, width * 0.111, randBetween(0.093, 0.174));
    for (const [x0, X1, S2] of placed) {
      if ((x0 - R) ** 2 + (X1 - C) ** 2 < (0.562 * (S2 + N)) ** 2) N *= 0.57;
      if (N < 0.022) break;
    }
    N = max(0.022, N);
    if (N > 0.055) placed.push([R, C, N]);
    const O = N,
      X = N * randBetween(0.38, 0.968),
      L = E ? randBetween(0.009, 0.025) : max(0.01, N * randBetween(0.17, 0.48)),
      H = E && nextRand() < 0.6,
      cornerCount = H ? 4 : 3 + floor(nextRand() * 3),
      rotation = phase + nextRand() * 2.9,
      baseHeight = sampleHeight(R, C),
      tiltX = randBetween(-0.18, 0.18),
      tiltZ = randBetween(-0.19, 0.19),
      topRing = [],
      bottomRing = [];
    for (let x0 = 0; x0 < cornerCount; x0++) {
      const X1 = (FULL_TURN * (x0 + randBetween(-0.12, 0.12))) / cornerCount + (H ? 0.785 : 0),
        S2 = cos(X1) * O * randBetween(0.57, 1.01),
        localZ = sin(X1) * X * randBetween(0.69, 1.01),
        rotX = S2 * cos(rotation) - localZ * sin(rotation),
        rotZ = S2 * sin(rotation) + localZ * cos(rotation),
        cornerX = R + rotX,
        cornerZ = C + rotZ,
        cornerGroundY = sampleHeight(cornerX, cornerZ),
        cornerTopY = max(
          cornerGroundY + L * 0.47,
          baseHeight * 0.32 + cornerGroundY * 0.68 + L + tiltX * rotX + tiltZ * rotZ,
        );
      topRing.push([cornerX, cornerTopY, cornerZ, randBetween(0.738, 1.035)]);
      bottomRing.push([R + rotX * 0.945, max(1e-4, cornerGroundY - 0.006), C + rotZ * 0.945, 0.41]);
    }
    const sideBatch = context.material(isAsh ? "rust" : "concrete", E ? 10718061 : pickFrom(chunkColors));
    for (let x0 = 0; x0 < cornerCount; x0++) {
      const X1 = (x0 + 1) % cornerCount;
      sideBatch.quad(
        matrix,
        topRing[X1],
        topRing[x0],
        bottomRing[x0],
        bottomRing[X1],
        randomUvRect(context, O, L),
      );
    }
    const topBatch = context.material(
        E ? "tile" : isBrick && nextRand() < 0.61 ? "brick" : isAsh ? "rust" : "concrete",
        pickFrom(E ? VESTIGE_TILE_COLORS : chunkColors),
      ),
      uvU = nextRand(),
      uvV = nextRand(),
      centerPoint = [R, baseHeight + L * randBetween(1, 1.28), C, randBetween(0.81, 1.15)],
      hasCenterCap = N > 0.064 || cornerCount === 5,
      topBaseIndex = topBatch.pos.length / 3;
    if (hasCenterCap) topBatch.put(matrix, centerPoint, uvU, uvV);
    for (const x0 of topRing) topBatch.put(matrix, x0, uvU + x0[0] - R, uvV - x0[2] + C);
    if (hasCenterCap)
      for (let x0 = 0; x0 < cornerCount; x0++)
        topBatch.index.push(topBaseIndex, topBaseIndex + 1 + ((x0 + 1) % cornerCount), topBaseIndex + 1 + x0);
    else
      for (let x0 = 1; x0 < cornerCount - 1; x0++)
        topBatch.index.push(topBaseIndex, topBaseIndex + x0 + 1, topBaseIndex + x0);
  }
  context.count("loose masonry", chunkCount);
}
function addTileGrid(context, matrix, columns, rows, tileSize) {
  const totalWidth = columns * tileSize,
    totalDepth = rows * tileSize;
  for (let x = 0; x < rows; x++)
    for (let r = 0; r < columns; r++) {
      const tileX = (r + 0.5) * tileSize - totalWidth / 2,
        tileZ = (x + 0.5) * tileSize - totalDepth / 2;
      if (r + x > columns + rows - 4 && context.rand() < 0.54) continue;
      const chance = context.rand();
      addVestigeBox(context, matrix, "concrete", 12430486, tileX, 0.016, tileZ, tileSize, 0.032, tileSize);
      if (chance < 0.23) continue;
      const tileColor = chance < 0.43 ? 9600093 : x === 0 ? 4681579 : context.pick(VESTIGE_TILE_COLORS);
      addVestigeBox(
        context,
        matrix,
        "tile",
        tileColor,
        tileX,
        0.038 + 0.0023 * context.rand(),
        tileZ,
        tileSize - 0.0038,
        0.014,
        tileSize - 0.0038,
      );
      context.count("ceramic squares");
    }
}
function addBrokenTimber(context, matrix, length, depth, thickness, isPainted = false) {
  const color = isPainted ? context.pick([6982775, 11446147, 9336167]) : context.pick(CARDBOARD_COLORS);
  addVestigeBox(
    context,
    matrix,
    isPainted ? "paint" : "wood",
    color,
    0,
    thickness * 0.5,
    0,
    length,
    thickness,
    depth,
  );
  for (let x = 0; x < 5; x++) {
    const r = depth / 5,
      splinterMatrix = composeVestigeTransform(matrix, length * 0.5, thickness * 0.47, (x - 2) * r),
      splinterReach = context.between(0.012, 0.153),
      woodBatch = context.material("wood", context.pick(CARDBOARD_COLORS));
    woodBatch.quad(
      splinterMatrix,
      [0, thickness * 0.5, -r * 0.5],
      [splinterReach, thickness * 0.14, -r * 0.271],
      [splinterReach * 0.68, thickness * 0.11, r * 0.142],
      [0, thickness * 0.47, r * 0.5],
      randomUvRect(context, splinterReach, r),
    );
    woodBatch.quad(
      splinterMatrix,
      [0, thickness * 0.47, r * 0.5],
      [splinterReach * 0.68, thickness * 0.11, r * 0.142],
      [splinterReach * 0.48, -thickness * 0.18, r * 0.27],
      [0, -thickness * 0.45, r * 0.5],
      randomUvRect(context, splinterReach, thickness),
    );
  }
  if (isPainted)
    for (const x of [-0.395, 0.451]) {
      const r = depth * context.between(-0.29, 0.29);
      addVestigeLathe(
        context,
        composeVestigeTransform(matrix, x * length, thickness, r),
        "rust",
        RUST_COLOR,
        [
          [0.005, 0],
          [0.005, 0.004],
          [0, 0.004],
        ],
        6,
      );
    }
  context.count("timbers");
}
function addPaperSheet(context, matrix, decalKey, width, depth, curl = 0.018, subdivisions = 2) {
  const [materialName, uvRect] = resolveDecalRegion(decalKey),
    phase = context.rand() * FULL_TURN,
    flipSign = context.rand() < 0.5 ? 1 : -1,
    paperColor = context.pick([15985100, 16182239, 13877928, 12627342, 14012335, 15130062]);
  addParametricGrid(
    context,
    matrix,
    materialName,
    paperColor,
    subdivisions,
    subdivisions + 1,
    (fracU, fracV) => {
      const offsetU = fracU - 0.5,
        offsetV = fracV - 0.5,
        curlAmount = max(0, (offsetU * flipSign + offsetV - 0.42) / 0.58),
        ripple = sin(phase + fracV * 7 + fracU * 5);
      return [
        width * offsetU - 0.029 * flipSign * curlAmount * curlAmount,
        0.0016 + curl * (curlAmount * curlAmount + 0.223 + 0.22 * ripple),
        depth * offsetV - 0.019 * curlAmount * curlAmount,
        0.885 - 0.136 * ripple - 0.11 * curlAmount,
      ];
    },
    uvRect,
  );
  context.count("sheets");
}
function scatterVestigePaperSheets(context, matrix, count, width, depth, decalKeys, scale = 1) {
  for (let x = 0; x < count; x++) {
    const bias = context.rand() + context.rand() - 1,
      offsetX = bias * width * 0.46,
      offsetZ = (context.rand() + context.rand() - 1) * depth * 0.472,
      sheetMatrix = composeVestigeTransform(
        matrix,
        offsetX,
        x * 64e-5,
        offsetZ,
        context.between(-0.84, 0.93) + bias * 2.39,
      ),
      sheetWidth = context.between(0.124, 0.253) * scale;
    addPaperSheet(
      context,
      sheetMatrix,
      context.pick(decalKeys),
      sheetWidth,
      sheetWidth * context.between(1.09, 1.56),
      context.between(0.005, 0.047),
      x % 4 ? 2 : 3,
    );
  }
}
function addFolderStack(context, matrix, width, depth, count, totalHeight, decalKeys, withStraps = false) {
  const folderHeight = totalHeight / count;
  for (let i = 0; i < count; i++) {
    const u = i * folderHeight,
      folderMatrix = composeVestigeTransform(
        matrix,
        context.between(-0.015, 0.015),
        u,
        context.between(-0.007, 0.007),
        context.between(-0.13, 0.13),
      ),
      folderColor = context.pick(FOLDER_COLORS);
    addVestigeBox(
      context,
      folderMatrix,
      "paper",
      i % 2 === 0 ? folderColor : context.pick(CARDBOARD_COLORS),
      0,
      folderHeight * 0.44,
      0,
      width,
      folderHeight * 0.88,
      depth,
    );
    addVestigeBox(
      context,
      folderMatrix,
      "paper",
      i % 2 === 0 ? 13615768 : 15128497,
      0,
      folderHeight * 0.48,
      depth * 0.5,
      0.92 * width,
      0.67 * folderHeight,
      0.003,
    );
    addVestigeBox(
      context,
      folderMatrix,
      "paper",
      folderColor,
      0,
      folderHeight * 0.94,
      0.001,
      width + 0.014,
      0.119 * folderHeight,
      depth + 0.01,
    );
    if (i === count - 1 && !withStraps)
      addPaperSheet(
        context,
        composeVestigeTransform(folderMatrix, 0, folderHeight, 0),
        context.pick(decalKeys),
        width * 0.959,
        depth * 0.93,
        0.009,
        3,
      );
  }
  if (withStraps)
    for (const i of [-1, 1]) {
      const u = i * width * 0.236;
      addVestigeBox(
        context,
        matrix,
        "fabric",
        12626556,
        u,
        totalHeight + 0.001,
        0,
        0.009,
        0.005,
        depth * 1.11,
      );
      addVestigeBox(
        context,
        matrix,
        "fabric",
        12626556,
        u,
        totalHeight * 0.502,
        depth * 0.549,
        0.009,
        totalHeight,
        0.005,
      );
    }
  context.count("files", count);
}
function addCartonBox(context, matrix, width, depth, height, state = "shut", label = "ARCHIVES") {
  const cardboardColor = context.pick(CARDBOARD_COLORS),
    edgeColor = context.pick([9859654, 7820600, 11570776]),
    isOpen = state !== "shut",
    sagAmount = context.between(0.009, 0.032),
    addWall = (d, c) => {
      const f = (p, m) => [
        c * (p - 0.5),
        height * (1 - m) - (isOpen ? 1 - m : 0) * sagAmount * sin(PI * p),
        0.011 * sin(PI * p) * (0.58 - m) * 2,
        0.533 + 0.438 * (1 - m),
      ];
      addParametricGrid(context, d, "paper", cardboardColor, 4, 2, f, randomUvRect(context, c, height));
      addParametricGrid(
        context,
        d,
        "paper",
        8939851,
        4,
        1,
        (p, m) => {
          const [h, g, y] = f(1 - p, m);
          return [h, g, y - 0.006, m > 0.5 ? 0.34 : 0.88];
        },
        randomUvRect(context, c, height),
      );
      for (const p of [-1, 1]) {
        const m = p * (c * 0.5 - 0.013);
        addVestigeBox(context, d, "paper", edgeColor, m, height * 0.5, 1e-4, 0.017, height, 0.003);
      }
      if (isOpen)
        addParametricGrid(
          context,
          d,
          "paper",
          PAPER_CREAM_COLOR,
          4,
          1,
          (p, m) => {
            const [h, g, y] = f(p, 0);
            return [h, g + 3e-4, y - 0.006 + m * 0.006];
          },
          randomUvRect(context, c, 0.006),
        );
    };
  for (const d of [-1, 1]) {
    addWall(composeVestigeTransform(matrix, 0, 0, (d * depth) / 2, d === 1 ? 0 : PI), width);
    addWall(composeVestigeTransform(matrix, (d * width) / 2, 0, 0, d * QUARTER_TURN), depth);
  }
  addVestigeBox(context, matrix, "paper", WOOD_TAN_COLOR, 0, 0.0055, 0, width, 0.011, depth);
  for (const d of [0, QUARTER_TURN]) {
    const c = composeVestigeTransform(matrix, 0, 0, 0, d),
      f = d ? depth : width,
      p = (d ? width : depth) / 2;
    addVestigeBox(
      context,
      c,
      "paper",
      15259574,
      0,
      height * 0.56,
      p + 0.0032,
      f * 0.547,
      min(0.113, height * 0.412),
      0.004,
    );
    const m = composeVestigeTransform(c, 0, height * 0.56, p + 0.0057, 0, 0, context.between(-0.039, 0.039)),
      h = typeof label == "number" || ["danger", "motors", "filters"].includes(label);
    addInscriptionQuad(
      context,
      m,
      label,
      0,
      0,
      0,
      f * 0.516,
      min(0.092, height * 0.342),
      h ? 15654593 : DARK_COLOR,
    );
    if (d && height > 0.18)
      addVestigeBox(context, m, "matte", DARK_COLOR, 0, height * 0.236, 2e-4, f * 0.289, 0.017, 0.007);
  }
  if (isOpen) {
    for (let d = 0; d < 4; d++) {
      const c = d % 2 ? depth : width,
        f = composeVestigeTransform(matrix, 0, 0, 0, d * QUARTER_TURN),
        p = (d % 2 ? width : depth) * 0.329,
        m = composeVestigeTransform(
          f,
          0,
          height,
          d % 2 ? width * 0.5 : depth * 0.5,
          0,
          state === "tray" ? 1.738 : context.between(0.502, 1.446),
          0,
        ),
        h = context.rand() * 0.026;
      for (const g of [0, 1])
        addParametricGrid(
          context,
          m,
          "paper",
          g ? 10123336 : cardboardColor,
          4,
          2,
          (y, k) => {
            const z = g ? 1 - y : y;
            return [
              (z - 0.5) * c,
              p * (1 - k) - sagAmount * k * sin(PI * z) - h * max(0, (z - k - 0.79) * 4.76),
              0.014 * sin(PI * z) * sin(3.41 * k) - 0.002 * g,
              0.59 + 0.38 * (1 - k),
            ];
          },
          randomUvRect(context, c, p),
        );
    }
    if (state === "files") {
      const d = depth * 0.864,
        c = 11;
      addVestigeBox(context, matrix, "paper", 10784109, 0, height * 0.34, 0, width * 0.9, height * 0.66, d);
      for (let f = 0; f < c; f++) {
        const p = composeVestigeTransform(
            matrix,
            0,
            height * 0.635,
            (f / 10 - 0.5) * d,
            0,
            (f - 5) * 0.021,
            0.067 * sin(f * 4.3),
          ),
          m = context.between(0.342, 0.591) * height,
          h = context.pick(FOLDER_COLORS);
        addVestigeBox(context, p, "paper", h, 0, m * 0.5, 0, width * 0.83, m, depth * 0.074);
        addVestigeBox(
          context,
          p,
          "paper",
          h,
          ((f % 4) - 1.5) * width * 0.17,
          m + 0.009,
          0,
          width * 0.154,
          0.017,
          0.004,
        );
      }
      context.count("files", c);
    }
  } else {
    addVestigeBox(
      context,
      matrix,
      "paper",
      cardboardColor,
      0,
      height - 0.0085,
      0,
      width * 1.029,
      0.026,
      depth * 1.026,
    );
    addVestigeBox(context, matrix, "paper", edgeColor, 0, height + 0.005, 0, width * 1.026, 0.002, 0.048);
    for (const d of [-1, 1])
      addVestigeBox(
        context,
        matrix,
        "paper",
        edgeColor,
        width * 0.513 * d,
        height * 0.848,
        0,
        0.002,
        height * 0.307,
        0.048,
      );
  }
  context.count("cartons");
}
function addWoodCrate(context, matrix, width, depth, height, hasLoosePlank = false) {
  const slatColor = context.pick(CARDBOARD_COLORS);
  addVestigeBox(context, matrix, "wood", WOOD_TAN_COLOR, 0, 0.017, 0, width, 0.034, depth);
  for (const x of [-1, 1]) {
    for (const r of [-1, 1])
      addVestigeBox(
        context,
        matrix,
        "wood",
        WOOD_TAN_COLOR,
        (width / 2 - 0.034) * x,
        height * 0.5,
        (depth / 2 - 0.034) * r,
        0.039,
        height,
        0.039,
      );
    for (let r = 0; r < 3; r++) {
      const i = ((r + 0.597) * height) / 3;
      if (hasLoosePlank && x === 1 && r === 2)
        addBrokenTimber(
          context,
          composeVestigeTransform(matrix, -width * 0.238, i - 0.036, depth / 2 - 0.007, 0, 0, -0.074),
          width * 0.49,
          0.017,
          height * 0.246,
        );
      else
        addVestigeBox(
          context,
          matrix,
          "wood",
          r ? slatColor : WOOD_TAN_COLOR,
          0,
          i,
          x * (depth / 2 - 0.009),
          width,
          height * 0.259,
          0.018,
        );
      addVestigeBox(
        context,
        matrix,
        "wood",
        context.pick(CARDBOARD_COLORS),
        x * (width / 2 - 0.009),
        i,
        0,
        0.018,
        height * 0.24,
        depth - 0.021,
      );
      for (const u of [-1, 1]) {
        const b = (width / 2 - 0.037) * u;
        addVestigeBox(context, matrix, "rust", RUST_COLOR, b, i, depth * x * 0.502, 0.011, 0.011, 0.005);
      }
    }
  }
  context.count("wood crates");
}
function addLinenPad(context, matrix, width, depth, height, variant = 0, color = context.pick(LINEN_COLORS)) {
  const phase = context.rand() * FULL_TURN,
    surfaceFn = (b, d) => {
      const c = b - 0.5,
        f = d - 0.5,
        p = sin(21 * b + phase + 5 * d) + 0.48 * cos(12 * d - 7 * b),
        m = 0.92 - 0.242 * max((c * 2) ** 6, (f * 2) ** 6);
      return [
        width * (c + 0.021 * p),
        height * (m + p * 0.125),
        depth * (f + 0.041 * sin(b * 8 + phase)),
        0.84 + 0.091 * p,
      ];
    },
    materialName = variant % 2 ? "squat-fabric" : "gallery-lin",
    uvRect = gridCellUv(variant % 4, 2, 2, 0.014);
  addParametricGrid(context, matrix, materialName, color, 7, 5, surfaceFn, uvRect);
  for (let b = 0; b < 4; b++)
    addParametricGrid(
      context,
      matrix,
      materialName,
      color,
      7,
      2,
      (d, c) => {
        const [f, p, m] = surfaceFn(
            b === 0 ? d : b === 1 ? 1 : b === 2 ? 1 - d : 0,
            b === 0 ? 1 : b === 1 ? 1 - d : b === 2 ? 0 : d,
          ),
          h = 0.995 - 0.027 * cos(c * FULL_TURN + 2 * d);
        return [f * h, (1 - c) * p, m * h, 0.37 + 0.53 * (1 - c)];
      },
      uvRect,
    );
  context.count("linens");
}
function addHangingCloth(context, matrix, width, points, variant, color) {
  const curve = new CatmullRomCurve3(points.map((i) => new Vector3(...i))),
    rowSegments = 12,
    spacedPoints = curve.getSpacedPoints(rowSegments);
  addParametricGrid(
    context,
    matrix,
    "gallery-lin",
    color,
    8,
    rowSegments,
    (i, u) => {
      const centerPoint = spacedPoints[Math.round(u * rowSegments)],
        wrinkle = 0.56 * sin(i * 23 + u * 1.8) + 0.31 * cos(15 * i + u * 6),
        edgeBend = (i * 2 - 1) ** 6;
      return [
        centerPoint.x + width * (i - 0.5) * (0.873 + 0.132 * u),
        centerPoint.y + 0.017 * wrinkle + 0.038 * u ** 8 * (0.75 + sin(19 * i)) + 0.009 * edgeBend,
        centerPoint.z + 0.021 * wrinkle + edgeBend * 0.01,
        0.797 + wrinkle * 0.21,
      ];
    },
    gridCellUv(variant % 4, 2, 2, 0.022),
  );
  context.count("linens");
}
function addVestigeSuitcase(context, matrix, width, depth, height, color) {
  const ringProfile = [
      [0.895, 0.874, 0, 0.48],
      [1, 1, height * 0.14, 0.83],
      [1, 1, height * 0.835, 0.92],
      [0.936, 0.91, height, 1],
    ],
    ringPoint = (b, d) => {
      const [c, f, p, m] = ringProfile[b],
        h = (d * FULL_TURN) / 12;
      return [
        width * c * 0.5 * Math.sign(cos(h)) * abs(cos(h)) ** 0.476,
        p,
        depth * f * 0.5 * Math.sign(sin(h)) * abs(sin(h)) ** 0.476,
        m,
      ];
    };
  addParametricGrid(
    context,
    matrix,
    "fabric",
    color,
    12,
    3,
    (b, d) => ringPoint(Math.round(d * 3), b * 12),
    randomUvRect(context, 2 * (width + depth), height),
  );
  const topBatch = context.material("fabric", color),
    topCenter = topBatch.put(matrix, [0, height + 0.003, 0], 0.4, 0.4);
  for (let b = 0; b < 12; b++) {
    const d = ringPoint(3, b);
    topBatch.put(matrix, d, 0.4 + d[0], 0.4 - d[2]);
    topBatch.index.push(topCenter, topCenter + 1 + ((b + 1) % 12), topCenter + 1 + b);
  }
  const latchX = width * 0.257;
  for (const b of [-1, 1]) {
    const d = composeVestigeTransform(matrix, b * latchX, 0, 0);
    addVestigeBox(context, d, "wood", DARK_COLOR, 0, height + 0.003, 0, 0.034, 0.007, depth * 0.908);
    for (const c of [-1, 1]) {
      addVestigeBox(
        context,
        d,
        "wood",
        DARK_COLOR,
        0,
        height * 0.5,
        depth * 0.492 * c,
        0.034,
        height * 0.84,
        0.007,
      );
      addVestigeBox(
        context,
        d,
        "metal",
        METAL_COLOR,
        0,
        height * 0.617,
        depth * 0.507 * c,
        0.046,
        0.039,
        0.009,
      );
      addVestigeBox(context, d, "iron", 7692361, 0, height * 0.6, depth * 0.516 * c, 0.023, 0.024, 0.009);
    }
  }
  addVestigeCurvedTube(
    context,
    matrix,
    "wood",
    RUST_COLOR,
    [
      [-0.072, height * 0.626, depth * 0.5],
      [-0.054, height * 0.63, depth * 0.668],
      [0.061, height * 0.64, depth * 0.67],
      [0.079, height * 0.621, depth * 0.501],
    ],
    0.011,
    9,
  );
  addPaperSheet(
    context,
    composeVestigeTransform(matrix, width * 0.035, height + 0.003, 0, 0.162),
    5,
    width * 0.322,
    depth * 0.509,
    0.004,
    2,
  );
  context.count("suitcases");
}
function addPail(context, matrix, radius, height, color, hasEnamelRim = false, decalKey) {
  addVestigeLathe(
    context,
    matrix,
    "paint",
    color,
    [
      [radius * 0.788, 0, 0.54],
      [radius * 0.814, 0.016, 0.69],
      [radius * 0.949, height - 0.043, 0.96],
      [radius, height - 0.038],
      [radius, height - 0.021],
      [radius * 0.968, height - 0.013],
      [radius * 0.968, height],
      [radius * 0.911, height],
      [radius * 0.896, height - 0.016, 0.704],
      [radius * 0.721, 0.024, 0.228],
      [0, 0.024, 0.211],
    ],
    14,
  );
  if (hasEnamelRim)
    addVestigeLathe(
      context,
      matrix,
      "tile",
      11378817,
      [
        [radius, height - 0.008],
        [radius, height + 0.01],
        [radius * 0.889, height + 0.017],
        [0, height + 0.017],
      ],
      14,
    );
  if (decalKey) {
    const [r, i] = resolveDecalRegion(decalKey);
    addParametricGrid(
      context,
      matrix,
      r,
      15128499,
      5,
      1,
      (fracU, fracV) => {
        const labelY = height * (0.72 - 0.374 * fracV),
          labelRadius = (0.814 + (0.135 * (labelY - 0.016)) / (height - 0.059)) * radius + 0.005,
          labelAngle = (fracU - 0.5) * 1.499;
        return [sin(labelAngle) * labelRadius, labelY, cos(labelAngle) * labelRadius];
      },
      i,
    );
  }
  for (const r of [-1, 1])
    addVestigeBox(
      context,
      matrix,
      "iron",
      9668722,
      r * radius * 0.921,
      height * 0.762,
      0,
      0.019,
      0.053,
      0.041,
    );
  addVestigeCurvedTube(
    context,
    matrix,
    "iron",
    8812374,
    [
      [-radius * 0.979, height * 0.763, 0],
      [-radius * 0.938, height * 0.514, radius * 0.526],
      [0, height * 0.294, radius * 0.884],
      [radius * 0.928, height * 0.531, radius * 0.513],
      [radius * 0.976, height * 0.758, 0],
    ],
    0.0048,
    10,
    4,
  );
  context.count("pails");
}
function addPipeSegment(context, matrix, length, radius, color, hasCollars = false) {
  const pipeMatrix = composeVestigeTransform(matrix, 0, 0, 0, 0, 0, -QUARTER_TURN),
    startPos = -length / 2,
    endPos = length / 2;
  addVestigeLathe(
    context,
    pipeMatrix,
    "rust",
    color,
    [
      [radius * 0.795, startPos + 0.091, 0.12],
      [radius * 0.795, startPos, 0.45],
      [radius, startPos, 0.87],
      [radius, endPos, 0.96],
      [radius * 0.795, endPos, 0.53],
      [radius * 0.795, endPos - 0.11, 0.14],
    ],
    10,
  );
  for (const i of [startPos + 0.099, endPos - 0.108])
    addVestigeLathe(
      context,
      composeVestigeTransform(pipeMatrix, 0, i, 0, 0, i < 0 ? PI : 0),
      "iron",
      DARK_COLOR,
      [
        [radius * 0.819, 0],
        [0, 0],
      ],
      10,
    );
  if (hasCollars)
    for (const i of [1, -1]) {
      const u = composeVestigeTransform(pipeMatrix, 0, (endPos - 0.042) * i, 0);
      addVestigeLathe(
        context,
        u,
        "iron",
        11831400,
        [
          [radius, -0.024],
          [radius * 1.23, -0.024],
          [radius * 1.23, 0.022],
          [radius, 0.022],
        ],
        10,
      );
    }
  context.count("pipes");
}
function addPipeStack(context, matrix, bottomCount, length, radius) {
  for (let a = 0; a < 2; a++)
    for (let l = 0; l < bottomCount - a; l++) {
      const jitterX = context.between(-0.091, 0.082),
        offsetZ = (l - (bottomCount - a - 1) * 0.5) * radius * 2.347,
        hasCollars = (l + a) % 3 === 0,
        pipeMatrix = composeVestigeTransform(
          matrix,
          jitterX,
          radius * ((hasCollars ? 1.18 : 0.961) + a * 1.734),
          offsetZ,
          context.between(-0.026, 0.028),
        );
      addPipeSegment(
        context,
        pipeMatrix,
        length * context.between(0.81, 1.08),
        radius,
        context.pick([8874835, 9602682, 6837319, 12095077]),
        hasCollars,
      );
    }
}
function addValveWheel(context, matrix, radius, color = RED_PAINT_COLOR) {
  const wheelMatrix = composeVestigeTransform(matrix, 0, 0.019, 0),
    rimWidth = radius * 0.117;
  addVestigeLathe(
    context,
    wheelMatrix,
    "paint",
    color,
    [
      [radius - rimWidth, 0.014],
      [radius - rimWidth, -0.012],
      [radius, -0.014],
      [radius, 0.013],
      [radius - rimWidth, 0.014],
    ],
    16,
  );
  addVestigeLathe(
    context,
    wheelMatrix,
    "rust",
    9927005,
    [
      [radius * 0.228, -0.017],
      [radius * 0.228, 0.019],
      [radius * 0.094, 0.019],
      [radius * 0.094, -0.017],
    ],
    8,
  );
  for (let l = 0; l < 5; l++) {
    const spokeAngle = (FULL_TURN * l) / 5;
    addVestigeTubeBetween(
      context,
      wheelMatrix,
      "paint",
      color,
      [0, 0, 0],
      [radius * 0.913 * sin(spokeAngle), 0, radius * 0.913 * cos(spokeAngle)],
      radius * 0.064,
      5,
    );
  }
  context.count("valve wheels");
}
function addBottleOrTin(context, matrix, radius, height, color, decalKey, isBottle = false) {
  const bodyHeightRatio = isBottle ? 0.722 : 0.877,
    neckRadiusRatio = isBottle ? 0.421 : 0.937;
  addVestigeLathe(
    context,
    matrix,
    isBottle ? "gloss" : "iron",
    color,
    [
      [0, 0, 0.37],
      [radius * 0.831, 0, 0.36],
      [radius, 0.009, 0.73],
      [radius, height * bodyHeightRatio],
      [radius * neckRadiusRatio, height * (isBottle ? 0.806 : 0.912)],
      [radius * neckRadiusRatio, height * 0.971],
    ],
    9,
  );
  addVestigeLathe(
    context,
    matrix,
    isBottle ? "iron" : "paint",
    isBottle ? 10061408 : 10263436,
    [
      [radius * neckRadiusRatio * 1.05, height * 0.925],
      [radius * neckRadiusRatio * 1.05, height],
      [0, height],
    ],
    9,
  );
  const [labelMaterial, labelUv] = resolveDecalRegion(decalKey);
  addParametricGrid(
    context,
    matrix,
    labelMaterial,
    context.pick([13282438, 15325626, 12102799]),
    6,
    1,
    (fracU, fracV) => {
      const labelAngle = 3.12 * (fracU - 0.5),
        labelRadius = radius + 0.001;
      return [
        sin(labelAngle) * labelRadius,
        (bodyHeightRatio - 0.056 - 0.489 * fracV) * height,
        cos(labelAngle) * labelRadius,
        1 - 0.328 * fracV,
      ];
    },
    labelUv,
  );
  context.count(isBottle ? "bottles" : "stock tins");
}
function addBandageRoll(context, matrix, radius, height, color) {
  const coreRadius = radius * 0.49;
  addVestigeLathe(
    context,
    matrix,
    "fabric",
    color,
    [
      [coreRadius, 0, 0.31],
      [radius * 0.96, 0, 0.54],
      [radius, height * 0.945],
      [radius * 0.913, height],
      [coreRadius, height, 0.81],
      [coreRadius, 0.005, 0.26],
    ],
    11,
  );
  addVestigeLathe(
    context,
    matrix,
    "paper",
    PAPER_CREAM_COLOR,
    [
      [radius * 0.641, height],
      [radius * 0.73, height + 9e-4],
    ],
    11,
  );
  context.count("rolls");
}
function addMedicalKit(context, matrix) {
  const addBoxFrame = (r, i) => {
    addVestigeBox(context, r, "paint", 5334876, 0, 0.0055, 0, 0.426, 0.011, 0.301);
    for (const u of [-1, 1]) {
      addVestigeBox(context, r, "paint", 5334876, u * 0.207, i / 2, 0, 0.012, i, 0.301);
      addVestigeBox(context, r, "paint", 5334876, 0, i / 2, u * 0.1445, 0.40199999999999997, i, 0.012);
      addVestigeBox(context, r, "iron", METAL_COLOR, u * 0.132, i * 0.648, 0.157, 0.041, 0.038, 0.007);
      addVestigeBox(context, r, "metal", 9206867, u * 0.132, i * 0.694, 0.162, 0.024, 0.021, 0.005);
    }
  };
  addBoxFrame(matrix, 0.102);
  const lidMatrix = composeVestigeTransform(matrix, 0, 0.051, -0.292, 0, -0.344);
  addBoxFrame(lidMatrix, 0.029);
  addVestigeBox(context, lidMatrix, "paper", PAPER_CREAM_COLOR, 0, 0.012, 0, 0.368, 0.004, 0.241);
  addVestigeBox(context, lidMatrix, "paint", RED_PAINT_COLOR, -0.091, 0.0146, 0, 0.049, 0.001, 0.171);
  addVestigeBox(context, lidMatrix, "paint", RED_PAINT_COLOR, -0.091, 0.0152, 0, 0.164, 0.001, 0.049);
  addPaperSheet(
    context,
    composeVestigeTransform(lidMatrix, 0.1, 0.014, -0.001, 0.031),
    24,
    0.144,
    0.203,
    0.009,
  );
  for (const r of [-1, 1])
    addVestigeTubeBetween(
      context,
      matrix,
      "metal",
      METAL_COLOR,
      [r * 0.088, 0.102, -0.153],
      [r * 0.137, 0.102, -0.153],
      0.007,
    );
  for (let r = 0; r < 3; r++)
    addBottleOrTin(
      context,
      composeVestigeTransform(matrix, 0.139, 0.011, 0.078 - 0.083 * r, context.between(-0.75, 0.413)),
      0.037,
      0.109 + 0.013 * (r % 2),
      7026972,
      27,
      true,
    );
  addLinenPad(
    context,
    composeVestigeTransform(matrix, -0.054, 0.011, -0.065, 0.044),
    0.266,
    0.121,
    0.093,
    1,
    PAPER_CREAM_COLOR,
  );
  for (let r = 0; r < 3; r++)
    addBandageRoll(
      context,
      composeVestigeTransform(matrix, -0.143 + r * 0.092, 0.011, 0.068),
      0.044,
      0.086,
      PAPER_CREAM_COLOR,
    );
  for (const r of [-1, 1])
    addVestigeBox(context, matrix, "iron", METAL_COLOR, r * 0.062, 0.072, 0.155, 0.026, 0.031, 0.011);
  addVestigeCurvedTube(
    context,
    matrix,
    "fabric",
    DARK_COLOR,
    [
      [-0.067, 0.067, 0.153],
      [-0.046, 0.058, 0.202],
      [0.045, 0.058, 0.205],
      [0.062, 0.07, 0.155],
    ],
    0.009,
    8,
  );
  context.count("medical kits");
}
function addSwimFin(context, matrix, color) {
  const finSurface = (s, a) => {
    const l = s * 2 - 1,
      x = 0.069 + 0.036 * max(0, (a - 0.288) / 0.712);
    return [
      l * x,
      0.005 + (l * l * 0.017 + 0.006 * sin(PI * a)) * (0.55 + 0.45 * a),
      a * 0.426 - 0.209 - 0.031 * a ** 7 * l * l,
    ];
  };
  addParametricGrid(context, matrix, "fabric", color, 6, 6, finSurface, randomUvRect(context, 0.22, 0.426));
  for (const s of [0.035, 0.964, 0.282, 0.711]) {
    const a = Array.from(
      {
        length: 5,
      },
      (l, x) => finSurface(s, 0.318 + x * 0.169),
    );
    addVestigeCurvedTube(context, matrix, "matte", color, a, s < 0.14 || s > 0.849 ? 0.007 : 0.003, 5, 4);
  }
  addParametricGrid(
    context,
    matrix,
    "matte",
    color,
    8,
    4,
    (s, a) => {
      const l = cos(PI * (1 - s)),
        x = sin(PI * s);
      return [0.069 * l, 0.009 + 0.067 * x * (1 - a ** 3 * 0.887), -0.203 + 0.151 * a + 0.032 * x * (1 - a)];
    },
    randomUvRect(context, 0.157, 0.162),
  );
  addVestigeCurvedTube(
    context,
    matrix,
    "iron",
    DARK_COLOR,
    [
      [-0.066, 0.022, -0.159],
      [-0.07, 0.015, -0.228],
      [0, 0.016, -0.274],
      [0.07, 0.015, -0.229],
      [0.063, 0.022, -0.154],
    ],
    0.009,
    8,
  );
  context.count("swim fins");
}
function addLaundryRack(ctx, parent, width, depth, clothCount, height) {
  addVestigeBox(ctx, parent, "wood", 9070674, 0, 0.019, 0, width, 0.038, depth);
  const usableHeight = height - 0.039;
  for (const i of [-1, 1]) {
    for (const u of [0.041, height * 0.52, height]) {
      addVestigeTubeBetween(
        ctx,
        parent,
        "iron",
        10786681,
        [-width / 2, u, (i * depth) / 2],
        [width / 2, u, (i * depth) / 2],
        0.009,
        5,
      );
      addVestigeTubeBetween(
        ctx,
        parent,
        "iron",
        10786681,
        [(i * width) / 2, u, -depth / 2],
        [(i * width) / 2, u, depth / 2],
        0.009,
        5,
      );
    }
    for (let u = 0; u <= 7; u++) {
      const b = width * (u / 7 - 0.5),
        d = depth * (u / 7 - 0.5);
      addVestigeTubeBetween(
        ctx,
        parent,
        "iron",
        10786681,
        [b, 0.032, (i * depth) / 2],
        [b, height, (i * depth) / 2],
        u === 0 || u === 7 ? 0.008 : 0.004,
        5,
      );
      if (u && u < 7)
        addVestigeTubeBetween(
          ctx,
          parent,
          "iron",
          10786681,
          [(i * width) / 2, 0.032, d],
          [(i * width) / 2, height, d],
          0.005,
          5,
        );
    }
  }
  for (let i = 0; i < clothCount; i++) {
    const u = composeVestigeTransform(
      parent,
      ctx.between(-0.014, 0.016),
      0.036 + (usableHeight * i) / clothCount,
      0,
      ctx.between(-0.104, 0.097),
    );
    addLinenPad(
      ctx,
      u,
      width * 0.87,
      depth * 0.866,
      (usableHeight * 1.373) / clothCount,
      i,
      ctx.pick([PAPER_CREAM_COLOR, 12627342, 9537134, 10853509]),
    );
  }
  ctx.count("laundry racks");
}
function furnishFoyer(ctx) {
  const paperKindsA = ["recettes", "tarifs", "recettes", 12, 10],
    paperKindsB = ["breche", "breche", "bains", 13],
    deskHeight = 2.7225;
  for (const [l, x, r, i, u, b, d] of [
    [-8.456, -24.051, 0.032, 0.491, 0.422, 0.343, "JAN. 1987"],
    [-7.843, -24.061, -0.028, 0.596, 0.417, 0.289, "MARS 1991"],
    [-7.624, -23.565, 1.435, 0.377, 0.383, 0.339, "VENTES 94"],
    [-8.357, -23.483, 0.096, 0.579, 0.448, 0.273, "CAISSE 3"],
  ])
    addCartonBox(ctx, makeTransform(l, deskHeight, x, r), i, u, b, "shut", d);
  addCartonBox(
    ctx,
    makeTransform(-8.455, deskHeight + 0.349, -24.028, -0.071),
    0.449,
    0.36,
    0.289,
    "shut",
    "OCT. 1989",
  );
  addFolderStack(
    ctx,
    makeTransform(-7.805, deskHeight + 0.294, -24.048, 1.769),
    0.283,
    0.366,
    7,
    0.319,
    paperKindsA,
    true,
  );
  addFolderStack(
    ctx,
    makeTransform(-8.467, deskHeight + 0.279, -23.447, 0.146),
    0.236,
    0.321,
    5,
    0.165,
    paperKindsA,
    true,
  );
  addCartonBox(
    ctx,
    makeTransform(-7.615, deskHeight + 0.345, -23.558, 1.722),
    0.305,
    0.274,
    0.261,
    "files",
    "JUIL. 1993",
  );
  addFolderStack(ctx, makeTransform(-7.675, deskHeight, -23.094, 1.124), 0.239, 0.302, 4, 0.199, paperKindsA);
  const archiveBoxPose = makeTransform(-4.301, 0, -19.377, -1.494);
  addCartonBox(ctx, archiveBoxPose, 0.481, 0.328, 0.202, "shut", "DÉCLARÉS");
  addLinenPad(
    ctx,
    composeVestigeTransform(archiveBoxPose, -0.029, 0.208, 0.031, 0.067),
    0.394,
    0.321,
    0.093,
    1,
    12627342,
  );
  addSwimFin(ctx, makeTransform(-4.842, 0.002, -19.074, -2.337), TEAL_COLOR);
  addSwimFin(ctx, makeTransform(-4.861, 0.002, -19.357, -1.728), 4613977);
  const trayBoxPose = makeTransform(-8.378, 0, -22.154, 0.12);
  addCartonBox(ctx, trayBoxPose, 0.491, 0.351, 0.138, "tray", "BONS 1990");
  addFolderStack(
    ctx,
    composeVestigeTransform(trayBoxPose, -0.079, 0.012, 0.014, -0.119),
    0.233,
    0.298,
    4,
    0.124,
    paperKindsA,
  );
  for (let l = 0; l < 8; l++)
    addPaperSheet(
      ctx,
      composeVestigeTransform(trayBoxPose, 0.116, 0.015 + 0.004 * l, 0.094 - 0.028 * l, -0.063 + 0.172 * l),
      16 + (l % 3),
      0.12,
      0.064,
      0.012,
    );
  scatterVestigePaperSheets(ctx, makeTransform(-7.823, 0.001, -21.953, 0.306), 20, 1.442, 0.654, paperKindsA);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-7.363, 0.001, -21.609, 0.096),
    13,
    0.943,
    0.674,
    paperKindsB,
    0.85,
  );
  addFolderStack(
    ctx,
    makeTransform(-7.774, 0.001, -22.223, -0.356),
    0.166,
    0.212,
    5,
    0.137,
    paperKindsA,
    true,
  );
  for (let l = 0; l < 27; l++) {
    const x = ctx.rand();
    addPaperSheet(
      ctx,
      makeTransform(
        -7.756 + 0.994 * x,
        0.0016 + 0.003 * ctx.rand(),
        -22.321 + x * 1.268 + 0.159 * sin(l * 1.6),
        ctx.rand() * 6,
      ),
      15 + (l % 4),
      0.096,
      0.048,
      0.012,
    );
  }
  addFolderStack(ctx, makeTransform(-4.68, 0.001, -23.418, 0.46), 0.183, 0.232, 3, 0.076, paperKindsA);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-4.649, 0, -23.184, -0.68),
    15,
    0.813,
    0.633,
    paperKindsA,
    0.873,
  );
  scatterVestigePaperSheets(ctx, makeTransform(-5.033, 0.001, -22.813, 0.892), 16, 1.174, 0.743, paperKindsB);
  addFolderStack(
    ctx,
    makeTransform(-4.269, 0, -22.812, -QUARTER_TURN),
    0.214,
    0.274,
    4,
    0.156,
    paperKindsA,
    true,
  );
  addVestigeRubbleMound(ctx, -7.788, -19.748, 1.318, 1.434, 0.339, 0.121, 97);
  addVestigeRubbleMound(ctx, -7.099, -20.214, 0.911, 0.819, 0.605, 0.057, 38);
  addVestigeRubbleMound(ctx, -8.179, -18.814, 1.212, 0.772, -0.481, 0.107, 47, "brick");
  addVestigeRubbleMound(ctx, -5.074, -19.995, 1.593, 0.788, -0.468, 0.095, 74, "tile");
  addVestigeRubbleMound(ctx, -4.647, -18.394, 1.024, 0.667, 0.064, 0.103, 45);
  addVestigeRubbleMound(ctx, -4.361, -22.343, 0.728, 0.801, -0.047, 0.096, 27, "tile");
  addVestigeRubbleMound(ctx, -5.748, -22.379, 1.141, 0.694, 0.223, 0.071, 41);
  addVestigeRubbleMound(ctx, -5.407, -20.696, 1.263, 0.623, 0.14, 0.035, 28);
  addTileGrid(ctx, makeTransform(-5.104, 0.026, -20.297, -0.17, 0.085, 0.025), 3, 3, 0.117);
  addTileGrid(ctx, makeTransform(-8.152, 0.046, -19.374, 1.238, -0.074, 0.136), 2, 3, 0.116);
  addBrokenTimber(ctx, makeTransform(-7.642, 0.073, -19.663, 0.898, 0, 0.087), 1.661, 0.109, 0.029, true);
  addBrokenTimber(ctx, makeTransform(-7.615, 0.053, -19.228, 0.734, 0, 0.083), 1.236, 0.064, 0.026);
  addBrokenTimber(ctx, makeTransform(-7.958, 0.014, -18.687, 0.596, 0, 0.041), 0.635, 0.12, 0.031);
  addBrokenTimber(ctx, makeTransform(-4.937, 0.044, -19.978, -2.878, 0, 0.096), 0.896, 0.09, 0.024, true);
  addBrokenTimber(ctx, makeTransform(-5.297, 0.018, -18.455, -0.593, 0, 0.045), 0.754, 0.057, 0.024);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-4.896, 0.001, -18.954, -0.162),
    12,
    1.076,
    0.705,
    paperKindsB,
    0.878,
  );
  scatterVestigePaperSheets(ctx, makeTransform(-6.257, 0.001, -19.997, 0.288), 8, 1.376, 0.857, paperKindsA);
}
function furnishInfirmary(ctx) {
  const paperKindsA = [19, 20, 21, 22, 22, "breche"],
    paperKindsB = [23, 23, 24, 25, 26, 27],
    deskPose = makeTransform(-6.343, 0, -30.944);
  addCartonBox(
    ctx,
    composeVestigeTransform(deskPose, -0.738, 0, 0.031, 0.076),
    0.49,
    0.373,
    0.279,
    "shut",
    "FACTURES",
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(deskPose, -0.742, 0.285, 0.056, -0.06),
    0.43,
    0.358,
    0.229,
    "shut",
    "JUIL. 1993",
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(deskPose, -0.308, 0, 0.052, 0.034),
    0.24,
    0.317,
    9,
    0.354,
    paperKindsB,
    true,
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(deskPose, 0.709, 0, 0.03, -0.112),
    0.416,
    0.321,
    0.259,
    "files",
    "ARCHIVES",
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(deskPose, 0.324, 0, 0.094, -0.177),
    0.187,
    0.201,
    4,
    0.132,
    paperKindsA,
  );
  addFolderStack(ctx, makeTransform(-5.823, 0.002, -30.433, -0.286), 0.231, 0.301, 3, 0.103, paperKindsA);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-5.919, 0.001, -30.218, -0.244),
    18,
    1.347,
    1.112,
    paperKindsA,
    0.829,
  );
  scatterVestigePaperSheets(ctx, makeTransform(-7.573, 0.001, -30.222, 0.323), 14, 1.534, 0.758, paperKindsB);
  scatterVestigePaperSheets(ctx, makeTransform(-7.308, 0.001, -29.761, 0.323), 9, 0.862, 0.491, paperKindsA);
  const ledgeHeight = 2.2065;
  addCartonBox(
    ctx,
    makeTransform(-4.178, ledgeHeight, -27.69, -1.658),
    0.379,
    0.319,
    0.264,
    "shut",
    "MARS 1991",
  );
  addFolderStack(
    ctx,
    makeTransform(-4.187, ledgeHeight + 0.27, -27.69, -1.349),
    0.22,
    0.264,
    5,
    0.147,
    paperKindsB,
    true,
  );
  addFolderStack(
    ctx,
    makeTransform(-4.193, ledgeHeight, -26.769, -1.669),
    0.314,
    0.333,
    6,
    0.303,
    paperKindsB,
    true,
  );
  addBottleOrTin(ctx, makeTransform(-4.089, ledgeHeight, -27.186, -1.38), 0.072, 0.22, 6832158, 27, true);
  addVestigeSuitcase(ctx, makeTransform(-8.001, 0, -26.552, 1.415), 0.711, 0.431, 0.229, 8802872);
  addLinenPad(ctx, makeTransform(-7.998, 0.233, -26.591, 1.489), 0.546, 0.356, 0.106, 3, PAPER_CREAM_COLOR);
  addLinenPad(ctx, makeTransform(-7.941, 0.337, -26.544, 1.722), 0.469, 0.362, 0.084, 2, 10988432);
  addCartonBox(ctx, makeTransform(-8.122, 0.001, -25.893, 1.605), 0.39, 0.33, 0.222, "shut", "DÉPÔT 05");
  const shelfPose = makeTransform(-5.077, 0.001, -26.368, -1.152);
  addMedicalKit(ctx, shelfPose);
  addBandageRoll(ctx, composeVestigeTransform(shelfPose, -0.296, 0, 0.089), 0.059, 0.064, PAPER_CREAM_COLOR);
  addBandageRoll(ctx, composeVestigeTransform(shelfPose, -0.366, 0, 0.264), 0.048, 0.074, 14339506);
  addBottleOrTin(
    ctx,
    composeVestigeTransform(shelfPose, 0.162, 0.042, 0.298, 0.87, 0, -QUARTER_TURN),
    0.041,
    0.159,
    7421990,
    28,
    true,
  );
  const clothPose = composeVestigeTransform(shelfPose, -0.312, 0, 0.133);
  addParametricGrid(
    ctx,
    clothPose,
    "fabric",
    14406068,
    2,
    17,
    (x, r) => {
      const i = sin(r * 9.39);
      return [
        (x - 0.5) * 0.069 + 0.193 * sin(r * 6.831),
        0.003 + 0.0165 * (1 - r) + 0.014 * (0.5 + 0.5 * cos(r * 27 + x * 1.63)) * i * i,
        0.702 * r,
      ];
    },
    randomUvRect(ctx, 0.071, 0.824),
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-4.943, 0.002, -27.276, 0.004),
    19,
    0.944,
    0.979,
    paperKindsB,
    0.851,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-5.376, 0.002, -25.924, 0.263),
    8,
    0.885,
    0.707,
    paperKindsB,
    0.878,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-7.329, 0.001, -26.425, 0.173),
    10,
    0.799,
    1.624,
    paperKindsA,
    0.775,
  );
  addBottleOrTin(
    ctx,
    makeTransform(-5.124, 0.043, -27.33, -0.638, 0, QUARTER_TURN),
    0.043,
    0.156,
    6698781,
    27,
    true,
  );
  addBottleOrTin(ctx, makeTransform(-4.807, 0.001, -27.512, -0.25), 0.037, 0.105, 9600105, 28);
  addVestigeRubbleMound(ctx, -7.158, -30.198, 0.864, 0.779, -0.174, 0.075, 36);
  addVestigeRubbleMound(ctx, -8.354, -29.997, 0.9, 0.697, 0.23, 0.093, 43, "brick");
  addVestigeRubbleMound(ctx, -4.613, -29.918, 1.311, 0.874, 0.082, 0.115, 69);
  addVestigeRubbleMound(ctx, -4.495, -28.237, 0.765, 0.759, -0.684, 0.086, 33, "tile");
  addVestigeRubbleMound(ctx, -7.992, -28.183, 0.936, 0.942, 0.353, 0.128, 58);
  addVestigeRubbleMound(ctx, -7.245, -26.978, 1.074, 0.635, 1.272, 0.071, 39);
  addVestigeRubbleMound(ctx, -4.922, -25.543, 1.074, 0.863, 0.678, 0.102, 55, "tile");
  addVestigeRubbleMound(ctx, -7.037, -25.121, 0.653, 0.517, -0.14, 0.055, 24);
  addBrokenTimber(ctx, makeTransform(-4.896, 0.052, -29.98, 2.973, 0, 0.077), 1.302, 0.069, 0.021, true);
  addBrokenTimber(ctx, makeTransform(-4.766, 0.019, -29.892, 2.661, 0, 0.046), 0.795, 0.104, 0.026);
  addTileGrid(ctx, makeTransform(-4.885, 0.03, -28.332, -0.35, 0.052, -0.066), 4, 2, 0.093);
  addTileGrid(ctx, makeTransform(-4.929, 0.034, -25.52, 1.54, 0.073, 0.091), 2, 3, 0.116);
}
function addPorcelainShard(ctx, parent, radius, startAngle, endAngle, heightScale = 1) {
  const shardHeight = radius * heightScale,
    outlineProfile = [
      [0.207, 0, 0.49],
      [0.397, 0.017, 0.64],
      [0.567, 0.104, 0.75],
      [0.749, 0.292, 0.822],
      [0.897, 0.424],
      [1, 0.473],
      [1, 0.536],
      [0.856, 0.528],
      [0.693, 0.353, 0.93],
      [0.584, 0.244, 0.72],
      [0.331, 0.132, 0.52],
      [0.196, 0.13, 0.43],
      [0.207, 0, 0.49],
    ],
    arcSegments = 2 + Math.round((endAngle - startAngle) * radius * 15),
    outlinePoint = (b, d) => {
      d %= 12;
      const [c, f, p] = outlineProfile[d],
        m = sin(d * 3.393 + b * 1.774),
        h =
          startAngle +
          ((endAngle - startAngle) * b) / arcSegments +
          (b === 0 || b === arcSegments ? 0.068 * m : 0);
      return [sin(h) * c * radius, shardHeight * f, cos(h) * c * radius * 0.774, p ?? 1];
    };
  addParametricGrid(
    ctx,
    parent,
    "tile",
    14537400,
    arcSegments,
    12,
    (b, d) => outlinePoint(Math.round(b * arcSegments), 12 - Math.round(d * 12)),
    randomUvRect(ctx, radius * (endAngle - startAngle), radius * 0.908),
  );
  const brokenEdgeMaterial = ctx.material("concrete", 13413249);
  for (const b of [0, arcSegments])
    for (let d = 0; d < 5; d++) {
      const c = outlinePoint(b, d),
        f = outlinePoint(b, d + 1),
        p = outlinePoint(b, 11 - d),
        m = outlinePoint(b, 10 - d);
      if (b === 0) brokenEdgeMaterial.quad(parent, c, p, m, f, randomUvRect(ctx, 0.078, 0.05));
      else brokenEdgeMaterial.quad(parent, p, c, f, m, randomUvRect(ctx, 0.078, 0.05));
    }
  ctx.count("porcelain fragments");
}
function addDuckboardOrGrate(ctx, parent, width, depth, slatCount, isWooden = false) {
  const materialName = isWooden ? "wood" : "rust";
  for (const x of [-1, 1]) {
    addVestigeBox(
      ctx,
      parent,
      materialName,
      WOOD_TAN_COLOR,
      x * width * 0.361,
      0.012,
      0,
      0.053,
      0.024,
      depth,
    );
    if (!isWooden)
      addVestigeBox(ctx, parent, "iron", 9207137, 0, 0.034, x * depth * 0.478, width, 0.034, 0.027);
  }
  for (let x = 0; x < slatCount; x++) {
    if (x === 2 || x === slatCount - 3) continue;
    const slatZ = depth * ((x + 0.5) / slatCount - 0.5),
      slatColor = ctx.pick(isWooden ? CARDBOARD_COLORS : [10979172, 8414285, 9991506, 11376506]);
    if (isWooden && x === 3)
      addBrokenTimber(
        ctx,
        composeVestigeTransform(parent, -width * 0.202, 0.024, slatZ),
        width * 0.596,
        (depth / slatCount) * 0.827,
        0.021,
      );
    else {
      const slatTilt = x === slatCount - 4 ? -0.07 : 0.016 * sin(x * 3.28),
        slatPose = composeVestigeTransform(parent, 0, 0.024, slatZ, slatTilt);
      addVestigeBox(
        ctx,
        slatPose,
        materialName,
        slatColor,
        0,
        0.011,
        0,
        width,
        0.022,
        (depth / slatCount) * (isWooden ? 0.73 : 0.513),
      );
      if (isWooden)
        for (const d of [-1, 1])
          addVestigeBox(ctx, slatPose, "iron", 7361859, width * 0.361 * d, 0.022, 0, 0.008, 0.003, 0.008);
    }
  }
  ctx.count(isWooden ? "duckboards" : "grates");
}
function furnishShowers(ctx) {
  const rackPose = makeTransform(-12.851, 0, -18.298, 3.073);
  addLaundryRack(ctx, rackPose, 0.673, 0.428, 3, 0.328);
  addHangingCloth(
    ctx,
    rackPose,
    0.329,
    [
      [0.064, 0.353, -0.171],
      [0.066, 0.389, -0.031],
      [0.025, 0.364, 0.194],
      [0.018, 0.308, 0.248],
      [0.006, 0.097, 0.252],
    ],
    0,
    PAPER_CREAM_COLOR,
  );
  addPail(ctx, makeTransform(-11.249, 0, -18.278, -2.889), 0.179, 0.313, 12627342, false);
  addPail(ctx, makeTransform(-10.828, 0, -18.246, 2.967), 0.153, 0.29, TEAL_COLOR, true);
  addBottleOrTin(ctx, makeTransform(-11.512, 0, -18.373, -3.04), 0.059, 0.208, 6504225, 7, true);
  addBandageRoll(ctx, makeTransform(-12.237, 0, -18.358), 0.091, 0.163, 10918789);
  addBandageRoll(ctx, makeTransform(-12.231, 0.163, -18.349), 0.09, 0.149, PAPER_CREAM_COLOR);
  const deskPose = makeTransform(-9.374, 0, -19.072, -1.521);
  addWoodCrate(ctx, deskPose, 0.557, 0.336, 0.239, true);
  addLinenPad(ctx, composeVestigeTransform(deskPose, 0, 0.033, 0), 0.472, 0.299, 0.135, 3);
  addLinenPad(
    ctx,
    composeVestigeTransform(deskPose, 0.03, 0.146, 0.019, 0.106),
    0.456,
    0.274,
    0.138,
    0,
    PAPER_CREAM_COLOR,
  );
  addPail(ctx, makeTransform(-9.393, 0.001, -18.596, -1.248), 0.139, 0.238, 12233872);
  addBottleOrTin(ctx, makeTransform(-9.454, 0.001, -19.484, -1.712), 0.058, 0.159, 9335381, 2);
  addBottleOrTin(ctx, makeTransform(-9.327, 0.001, -19.507, -1.635), 0.049, 0.214, 4271394, 4, true);
  addSwimFin(ctx, makeTransform(-9.822, 0.002, -19.146, 0.422), 6964791);
  addSwimFin(ctx, makeTransform(-10.086, 0.006, -19.177, 0.522), 8472889);
  addPorcelainShard(ctx, makeTransform(-13.204, 0.001, -19.516, 0.627), 0.284, 0.19, 4.637);
  addPorcelainShard(ctx, makeTransform(-13.346, 0.001, -19.362, 0.947), 0.265, 4.794, 6.12);
  addPipeSegment(ctx, makeTransform(-13.86, 0.043, -19.037, -1.033), 0.602, 0.036, 11833961, true);
  addDuckboardOrGrate(ctx, makeTransform(-13.836, 0.004, -19.732, 1.465), 0.619, 0.416, 10);
  addVestigeRubbleMound(ctx, -13.751, -19.36, 0.741, 1.523, -0.355, 0.087, 74, "tile");
  addVestigeRubbleMound(ctx, -13.151, -18.883, 1.694, 0.603, -0.036, 0.084, 73, "tile");
  addVestigeRubbleMound(ctx, -11.564, -19.151, 1.568, 1.162, -0.292, 0.11, 88);
  addVestigeRubbleMound(ctx, -10.492, -18.775, 0.93, 0.694, 0.142, 0.056, 39);
  addVestigeRubbleMound(ctx, -9.957, -19.931, 1.316, 0.748, -0.238, 0.092, 51, "tile");
  addVestigeRubbleMound(ctx, -9.877, -20.398, 1.03, 0.718, 0.547, 0.051, 35);
  addBrokenTimber(ctx, makeTransform(-11.559, 0.064, -19.145, 0.268, 0, 0.081), 1.565, 0.101, 0.027, true);
  addBrokenTimber(ctx, makeTransform(-11.499, 0.031, -19.384, 0.094, 0, 0.052), 1.197, 0.064, 0.021);
  addBrokenTimber(ctx, makeTransform(-10.848, 0.009, -19.313, -0.251, 0, 0.029), 0.576, 0.077, 0.022);
  addTileGrid(ctx, makeTransform(-11.473, 0.033, -18.941, 0.284, 0.162, 0.062), 3, 2, 0.128);
  addTileGrid(ctx, makeTransform(-13.212, 0.019, -18.938, -0.383, 0.074, 0.025), 3, 2, 0.117);
  addHangingCloth(
    ctx,
    makeTransform(-13.38, 1.962, -22.575, 0.012),
    0.508,
    [
      [0.03, -0.573, -0.123],
      [0.01, -0.245, -0.124],
      [0, -0.013, -0.118],
      [0, 0.032, -0.032],
      [0.01, 0.022, 0.059],
      [0, -0.021, 0.111],
      [0, -0.193, 0.128],
      [0.03, -0.706, 0.127],
    ],
    1,
    9279894,
  );
  addHangingCloth(
    ctx,
    makeTransform(-13.021, 1.965, -27.975, PI),
    0.363,
    [
      [0.04, -0.453, -0.123],
      [0, -0.061, -0.113],
      [0, 0.019, -0.064],
      [0.02, 0.024, 0.094],
      [0.03, -0.196, 0.128],
      [0.017, -0.743, 0.112],
    ],
    3,
    12490093,
  );
  addBottleOrTin(ctx, makeTransform(-12.994, 1.9795, -22.577, 0.34), 0.043, 0.133, 6701351, 0, true);
  addBottleOrTin(ctx, makeTransform(-13.882, 1.9795, -27.979, 0.76), 0.053, 0.146, 7170383, 3);
  addVestigeRubbleMound(ctx, -13.937, -22.061, 0.907, 0.653, 0.319, 0.121, 48, "tile");
  addVestigeRubbleMound(ctx, -13.007, -22.246, 1.34, 0.546, -0.107, 0.087, 67);
  addVestigeRubbleMound(ctx, -11.786, -22.321, 0.985, 0.713, -0.295, 0.055, 36, "tile");
  addVestigeRubbleMound(ctx, -13.936, -23.682, 0.851, 0.411, -0.135, 0.045, 29, "tile");
  addVestigeRubbleMound(ctx, -12.631, -23.668, 0.727, 0.51, -0.18, 0.039, 23);
  addVestigeRubbleMound(ctx, -13.774, -24.873, 1.13, 0.732, -0.084, 0.093, 62, "tile");
  addVestigeRubbleMound(ctx, -12.406, -24.885, 1.334, 0.858, -0.33, 0.142, 94, "tile");
  addVestigeRubbleMound(ctx, -11.827, -25.648, 0.765, 1.395, 0.602, 0.119, 83, "tile");
  addVestigeRubbleMound(ctx, -11.674, -26.448, 0.957, 0.773, 0.013, 0.079, 49);
  addVestigeRubbleMound(ctx, -13.911, -25.984, 0.895, 0.876, 0.285, 0.096, 54, "tile");
  addVestigeRubbleMound(ctx, -13.512, -27.031, 1.325, 0.66, 0.013, 0.085, 60, "tile");
  addVestigeRubbleMound(ctx, -12.353, -27.472, 1.549, 0.845, -0.061, 0.122, 85, "tile");
  addTileGrid(ctx, makeTransform(-12.244, 0.031, -24.817, -0.471, 0.101, -0.053), 4, 3, 0.146);
  addTileGrid(ctx, makeTransform(-12.047, 0.031, -25.504, -0.276, 0.082, 0.043), 3, 3, 0.12);
  addTileGrid(ctx, makeTransform(-13.514, 0.019, -24.888, 0.238, 0.084, 0.013), 2, 3, 0.119);
  addTileGrid(ctx, makeTransform(-11.58, 0.024, -25.042, 0.947, 0.011, 0.077), 2, 3, 0.112);
  addTileGrid(ctx, makeTransform(-11.985, 0.018, -27.734, 0.872, 0.034, 0.057), 3, 2, 0.114);
  addTileGrid(ctx, makeTransform(-12.133, 0.012, -22.052, 0.187, 0.043, 0.033), 3, 2, 0.098);
  addPipeStack(ctx, makeTransform(-13.474, 0.001, -24.322, -0.047), 3, 1.251, 0.039);
  addPipeSegment(ctx, makeTransform(-12.463, 0.051, -24.37, 0.213), 1.086, 0.041, 12692099, true);
  addValveWheel(ctx, makeTransform(-11.788, 0.001, -24.547), 0.106, TEAL_COLOR);
  addValveWheel(ctx, makeTransform(-13.675, 0.0145, -27.562), 0.099, 11969150);
  addDuckboardOrGrate(ctx, makeTransform(-12.739, 0.019, -22.214, 0.153, 0.045, -0.012), 0.682, 0.354, 11);
  addDuckboardOrGrate(ctx, makeTransform(-12.985, 0.024, -27.579, -0.173, 0, -0.037), 0.897, 0.419, 8, true);
  addDuckboardOrGrate(ctx, makeTransform(-12.049, 0.021, -25.973, 0.634, 0.061, -0.027), 0.593, 0.337, 9);
  addVestigeRubbleMound(ctx, -9.861, -22.513, 1.077, 0.793, 0.35, 0.093, 55);
  addVestigeRubbleMound(ctx, -9.922, -23.922, 1.227, 0.992, 0.253, 0.066, 57, "tile");
  addVestigeRubbleMound(ctx, -9.688, -25.349, 0.819, 1.31, -0.091, 0.12, 76, "tile");
  addVestigeRubbleMound(ctx, -9.809, -26.886, 0.827, 1.402, 0.239, 0.072, 60);
  addVestigeRubbleMound(ctx, -9.717, -27.869, 0.827, 0.735, -0.123, 0.092, 44, "tile");
  addTileGrid(ctx, makeTransform(-9.884, 0.034, -25.456, 0.037, -0.126, 0.049), 3, 3, 0.102);
  addPipeSegment(ctx, makeTransform(-9.803, 0.037, -26.486, 1.371), 1.371, 0.03, 10121043, true);
  addPipeSegment(ctx, makeTransform(-9.658, 0.035, -26.552, 1.348), 1.258, 0.035, 9141090);
  addValveWheel(ctx, makeTransform(-9.45, 0.003, -26.155), 0.089);
  addBrokenTimber(ctx, makeTransform(-9.911, 0.026, -24.144, 1.38, 0, 0.038), 1.279, 0.133, 0.023, true);
  const cornerPose = makeTransform(-12.102, 0, -30.699, -0.023);
  addDuckboardOrGrate(
    ctx,
    composeVestigeTransform(cornerPose, 0.311, 0.706, 0.01, 0.054),
    0.459,
    1.028,
    9,
    true,
  );
  addLinenPad(
    ctx,
    composeVestigeTransform(cornerPose, 0.315, 0.752, -0.119, -0.112),
    0.411,
    0.47,
    0.12,
    2,
    PAPER_CREAM_COLOR,
  );
  addLinenPad(
    ctx,
    composeVestigeTransform(cornerPose, 0.341, 0.855, -0.159, 0.022),
    0.363,
    0.314,
    0.118,
    1,
    LINEN_GRAY_COLOR,
  );
  addBandageRoll(
    ctx,
    composeVestigeTransform(cornerPose, 0.204, 0.752, 0.296),
    0.092,
    0.147,
    PAPER_CREAM_COLOR,
  );
  addBottleOrTin(
    ctx,
    composeVestigeTransform(cornerPose, 0.389, 0.752, 0.346, 0.397),
    0.054,
    0.211,
    8214825,
    0,
    true,
  );
  addBottleOrTin(
    ctx,
    composeVestigeTransform(cornerPose, 0.484, 0.752, 0.444, -0.043),
    0.047,
    0.151,
    7889471,
    6,
    true,
  );
  addPail(ctx, composeVestigeTransform(cornerPose, -0.213, 0, 0.102, 0.018), 0.139, 0.178, 12230273);
  addVestigeRubbleMound(ctx, -13.315, -28.405, 1.731, 0.608, 0.046, 0.09, 76, "tile");
  addVestigeRubbleMound(ctx, -11.947, -28.368, 1.195, 0.632, -0.37, 0.075, 58);
  addVestigeRubbleMound(ctx, -13.392, -30.682, 0.692, 1.105, 0.161, 0.119, 59, "brick");
  addVestigeRubbleMound(ctx, -11.611, -29.957, 1.127, 0.661, -0.084, 0.069, 40, "tile");
  addVestigeRubbleMound(ctx, -10.281, -30.323, 1.116, 1.323, 0.319, 0.103, 88, "brick");
  addVestigeRubbleMound(ctx, -9.585, -30.672, 0.702, 0.808, -0.131, 0.103, 44);
  addTileGrid(ctx, makeTransform(-13.359, 0.018, -28.444, 0.024, 0.017, 0.024), 4, 2, 0.126);
  addPorcelainShard(ctx, makeTransform(-11.743, 0.001, -29.896, -1.296), 0.222, 0.042, 3.755);
  addDuckboardOrGrate(ctx, makeTransform(-10.352, 0.027, -30.49, 0.511, 0.03, 0.042), 0.623, 0.417, 11);
  addBrokenTimber(ctx, makeTransform(-10.044, 0.076, -30.453, 0.731, 0, 0.107), 1.309, 0.102, 0.036, true);
  addBrokenTimber(ctx, makeTransform(-9.98, 0.036, -30.648, 0.366, 0, 0.067), 1.004, 0.06, 0.02);
}
function addKitBag(ctx, parent, width, depth, height, color) {
  const phase = ctx.rand() * FULL_TURN,
    bagPoint = (u, b) => {
      const d = FULL_TURN * (u - 0.5),
        c = 0.698 + 0.245 * sin(b * PI) ** 0.327,
        f = 0.025 * sin(b * 7 + u * 52 + phase) + 0.019 * cos(b * 9 + u * 14),
        p = Math.sign(sin(d)) * abs(sin(d)) ** 0.61,
        m = Math.sign(cos(d)) * abs(cos(d)) ** 0.73;
      return [
        width * 0.5 * p * (c + f),
        height * b * (0.93 + 0.047 * sin(4 * d + phase)),
        depth * 0.5 * m * (c + 0.034 * sin(16 * u + b) + f),
        0.41 + 0.427 * b + 0.19 * sin(32 * u) ** 2,
      ];
    };
  addParametricGrid(
    ctx,
    parent,
    "fabric",
    color,
    16,
    5,
    (u, b) => bagPoint(u, 1 - b),
    randomUvRect(ctx, 2 * (width + depth), height),
  );
  const fabricMaterial = ctx.material("fabric", color),
    centerIndex = fabricMaterial.put(parent, [0, height * 0.872, 0], 0.4, 0.4);
  for (let u = 0; u < 16; u++) {
    const b = bagPoint(u / 16, 1);
    fabricMaterial.put(parent, b, 0.4 + b[0], 0.4 - b[2]);
    fabricMaterial.index.push(centerIndex, centerIndex + 1 + u, centerIndex + 1 + ((u + 1) % 16));
  }
  addVestigeCurvedTube(
    ctx,
    parent,
    "iron",
    9467747,
    [
      [-0.359 * width, 0.91 * height, 0],
      [-0.171 * width, 0.947 * height, -0.013],
      [0, 0.894 * height, 0],
      [0.203 * width, 0.952 * height, 0.011],
      [0.358 * width, 0.921 * height, 0.002],
    ],
    0.006,
    9,
    4,
  );
  for (const u of [-1, 1]) {
    const b = u * width * 0.236,
      d = ctx.pick([12430220, 10720115]);
    for (const f of [-1, 1]) {
      const p = (m) => f * depth * m;
      addVestigeCurvedTube(
        ctx,
        parent,
        "fabric",
        d,
        [
          [b, 0.023, p(0.359)],
          [b, height * 0.371, p(0.46)],
          [b, height * 0.69, p(0.425)],
          [b, height * 0.935, p(0.248)],
        ],
        0.013,
        5,
        4,
      );
      addVestigeBox(ctx, parent, "metal", METAL_COLOR, b, height * 0.551, p(0.448), 0.038, 0.029, 0.012);
    }
    const c = u;
    addVestigeCurvedTube(
      ctx,
      parent,
      "fabric",
      DARK_COLOR,
      [
        [-0.231 * width, height * 0.917, c * depth * 0.251],
        [-0.127 * width, height * 1.152, c * depth * 0.209],
        [0.023, height * 1.238, c * depth * 0.148],
        [0.158 * width, height * 1.134, c * depth * 0.157],
        [0.239 * width, height * 0.934, c * depth * 0.224],
      ],
      0.012,
      8,
    );
  }
  ctx.count("kit bags");
}
function addLifeRing(ctx, parent, radius) {
  const tubeRadius = 0.189 * radius;
  for (let s = 0; s < 8; s++) {
    const a = s % 2 === 0 ? 13943195 : 11490611;
    addParametricGrid(
      ctx,
      parent,
      "paint",
      a,
      s % 2 === 0 ? 2 : 5,
      6,
      (l, x) => {
        const r =
            (s % 2 === 0 ? 0.418 * l : 0.418 + l * (QUARTER_TURN - 0.418)) + floor(s / 2) * QUARTER_TURN,
          i = -FULL_TURN * x,
          u = radius - tubeRadius + tubeRadius * cos(i);
        return [sin(r) * u, tubeRadius * (1 + sin(i)), cos(r) * u, 0.761 + 0.223 * sin(i)];
      },
      randomUvRect(ctx, radius * (s % 2 === 0 ? 0.412 : 1.16), tubeRadius * FULL_TURN),
    );
  }
  for (let s = 0; s < 4; s++) {
    const a = s * QUARTER_TURN + 0.21,
      l = composeVestigeTransform(parent, 0, tubeRadius, 0, a);
    addVestigeCurvedTube(
      ctx,
      l,
      "fabric",
      12034426,
      [
        [0, 0, radius * 0.98],
        [radius * 0.508, -tubeRadius * 0.415, radius * 1.003],
        [radius * 0.859, -tubeRadius * 0.79, radius * 0.785],
        [radius * 1.035, -tubeRadius * 0.228, radius * 0.378],
        [radius, 0, 0],
      ],
      0.007,
      7,
      4,
    );
    addVestigeTubeBetween(
      ctx,
      l,
      "iron",
      METAL_COLOR,
      [-0.021, 0, radius + 0.001],
      [0.021, 0, radius + 0.001],
      0.012,
      5,
    );
  }
  ctx.count("life rings");
}
function furnishLockerRoom(ctx) {
  const paperKindsA = ["bains", 10, "breche", 3, 4, 9],
    paperKindsB = ["tarifs", 9, 11, 0, 4],
    raisedFloorY = 0.1575,
    upperLevelY = 1.9475,
    leftClusterPose = makeTransform(-0.94, upperLevelY, -22.39, -QUARTER_TURN),
    middleClusterPose = makeTransform(1.65, upperLevelY, -19.83, -QUARTER_TURN),
    rightClusterPose = makeTransform(5.246, upperLevelY, -22.75, -QUARTER_TURN),
    deskPose = composeVestigeTransform(leftClusterPose, -1.386, 0, 0.129, -0.042);
  addCartonBox(ctx, deskPose, 0.607, 0.487, 0.38, "shut", "DÉCLARÉS");
  addCartonBox(
    ctx,
    composeVestigeTransform(deskPose, 0.004, 0.386, 0.033, 0.158),
    0.511,
    0.378,
    0.285,
    "shut",
    "DÉPÔT 05",
  );
  addLinenPad(
    ctx,
    composeVestigeTransform(deskPose, -0.024, 0.677, 0.009, -0.187),
    0.391,
    0.321,
    0.137,
    2,
    PAPER_CREAM_COLOR,
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(leftClusterPose, -0.732, 0, 0.178, 0.076),
    0.529,
    0.412,
    0.311,
    "shut",
    "MARS 1983",
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(leftClusterPose, -0.683, 0.317, 0.194, -0.163),
    0.486,
    0.348,
    0.258,
    "shut",
    "LYON  1962",
  );
  addVestigeSuitcase(
    ctx,
    composeVestigeTransform(leftClusterPose, -0.871, 0, -0.246, -3.101),
    0.774,
    0.369,
    0.239,
    7946028,
  );
  addHangingCloth(
    ctx,
    composeVestigeTransform(leftClusterPose, -0.193, 0, 0.482),
    0.411,
    [
      [0.06, 0.017, -0.407],
      [0.01, 0.021, -0.251],
      [0, 0.029, -0.071],
      [0.01, -0.003, 0.061],
      [0.023, -0.226, 0.078],
      [0.018, -0.647, 0.093],
      [-0.028, -0.963, 0.107],
    ],
    0,
    12098676,
  );
  addKitBag(
    ctx,
    composeVestigeTransform(leftClusterPose, -0.137, 0.015, 0.151, 0.353),
    0.537,
    0.33,
    0.264,
    9719867,
  );
  addLifeRing(ctx, composeVestigeTransform(leftClusterPose, 0.511, 0, -0.094), 0.361);
  addVestigeSuitcase(
    ctx,
    composeVestigeTransform(leftClusterPose, 1.235, 0, 0.086, 0.173),
    0.668,
    0.457,
    0.249,
    7688507,
  );
  addKitBag(
    ctx,
    composeVestigeTransform(leftClusterPose, 1.227, 0.254, 0.106, -0.13),
    0.619,
    0.337,
    0.248,
    3429712,
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(leftClusterPose, 1.408, 0, -0.294, 3.027),
    0.222,
    0.271,
    5,
    0.172,
    paperKindsB,
    true,
  );
  addLinenPad(ctx, makeTransform(-1.177, raisedFloorY, -23.068, -1.723), 0.341, 0.292, 0.115, 1);
  addLinenPad(ctx, makeTransform(-1.179, raisedFloorY + 0.098, -23.076, -1.452), 0.312, 0.297, 0.095, 0);
  addCartonBox(
    ctx,
    makeTransform(-1.193, raisedFloorY, -22.607, -1.511),
    0.341,
    0.362,
    0.224,
    "shut",
    "DÉPÔT 05",
  );
  addBottleOrTin(
    ctx,
    makeTransform(-1.239, raisedFloorY + 0.229, -22.571, -1.83),
    0.046,
    0.202,
    4402468,
    4,
    true,
  );
  addKitBag(ctx, makeTransform(-1.184, raisedFloorY, -21.258, -1.592), 0.383, 0.312, 0.202, 7825739);
  addFolderStack(
    ctx,
    makeTransform(-0.705, raisedFloorY, -21.704, 1.714),
    0.257,
    0.334,
    5,
    0.16,
    paperKindsB,
  );
  addLinenPad(ctx, makeTransform(-0.681, raisedFloorY, -23.972, 1.443), 0.369, 0.313, 0.118, 1, 9465687);
  addBandageRoll(ctx, makeTransform(-0.641, 1.578, -23.968), 0.08, 0.14, PAPER_CREAM_COLOR);
  addBottleOrTin(ctx, makeTransform(-0.614, 1.578, -23.844, 1.437), 0.043, 0.184, 6568486, 7, true);
  const tablePose = composeVestigeTransform(middleClusterPose, -1.128, 0, 0.117, 0.124);
  addWoodCrate(ctx, tablePose, 0.593, 0.432, 0.28, true);
  for (let d = 0; d < 4; d++)
    for (let c = 0; c < 2; c++) {
      const f = d + c === 3,
        p = composeVestigeTransform(
          tablePose,
          (d - 1.5) * 0.117,
          0.034,
          (c - 0.5) * 0.16,
          ctx.between(-1.057, 0.86),
        );
      addBottleOrTin(ctx, p, 0.053, f ? 0.263 : 0.306, f ? 8808516 : 4995617, [4, 7, 0, 4][d], true);
    }
  addLinenPad(
    ctx,
    composeVestigeTransform(middleClusterPose, -0.582, 0, 0.162, 0.178),
    0.379,
    0.374,
    0.133,
    0,
    PAPER_CREAM_COLOR,
  );
  addLinenPad(
    ctx,
    composeVestigeTransform(middleClusterPose, -0.574, 0.109, 0.171, -0.162),
    0.368,
    0.326,
    0.103,
    2,
    11118224,
  );
  addLinenPad(
    ctx,
    composeVestigeTransform(middleClusterPose, -0.519, 0.202, 0.163, -0.079),
    0.333,
    0.338,
    0.096,
    3,
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(middleClusterPose, -0.599, 0, -0.245, -3.069),
    0.643,
    0.372,
    0.398,
    "shut",
    "PORCELAINE",
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(middleClusterPose, -0.571, 0.404, -0.259, 3.192),
    0.286,
    0.29,
    5,
    0.219,
    paperKindsB,
    true,
  );
  const cabinetPose = composeVestigeTransform(middleClusterPose, 0.126, 0, -0.069, -0.041);
  addVestigeSuitcase(ctx, cabinetPose, 0.671, 0.421, 0.214, 8874818);
  addVestigeSuitcase(
    ctx,
    composeVestigeTransform(cabinetPose, -0.024, 0.22, 0.031, 0.236),
    0.608,
    0.393,
    0.197,
    6768696,
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(cabinetPose, -0.037, 0.423, 0.064, -0.065),
    0.453,
    0.361,
    0.244,
    "shut",
    "SÉRIE 120",
  );
  const rackPose = composeVestigeTransform(middleClusterPose, 1.082, 0, 0.136, -0.144);
  addLaundryRack(ctx, rackPose, 0.674, 0.465, 3, 0.342);
  addHangingCloth(
    ctx,
    rackPose,
    0.373,
    [
      [0.064, 0.351, -0.113],
      [0.059, 0.407, 0.066],
      [0.025, 0.358, 0.23],
      [0.015, 0.273, 0.295],
      [0.039, 0.044, 0.282],
      [0.051, -0.203, 0.292],
    ],
    2,
    11443063,
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(middleClusterPose, 1.182, 0, -0.241, -3.036),
    0.235,
    0.296,
    4,
    0.196,
    paperKindsB,
    true,
  );
  addLinenPad(ctx, makeTransform(1.425, raisedFloorY, -20.274, -1.707), 0.307, 0.319, 0.121, 2);
  addFolderStack(
    ctx,
    makeTransform(1.435, raisedFloorY, -18.462, -1.633),
    0.208,
    0.225,
    5,
    0.205,
    paperKindsA,
  );
  addLinenPad(ctx, makeTransform(1.925, raisedFloorY, -20.735, 1.615), 0.352, 0.331, 0.143, 1);
  addBandageRoll(ctx, makeTransform(1.962, raisedFloorY, -19.417), 0.086, 0.164, 12825234);
  addCartonBox(
    ctx,
    composeVestigeTransform(rightClusterPose, -1.238, 0, 0.023, 0.091),
    0.48,
    0.346,
    0.308,
    "shut",
    "CAISSE 3",
  );
  addFolderStack(
    ctx,
    composeVestigeTransform(rightClusterPose, -1.221, 0.314, 0.03, 0.021),
    0.271,
    0.286,
    4,
    0.121,
    paperKindsA,
  );
  addHangingCloth(
    ctx,
    composeVestigeTransform(rightClusterPose, -0.452, 0, 0.24),
    0.426,
    [
      [0.004, 0.013, -0.356],
      [0.026, 0.018, -0.162],
      [0.041, 0.014, -0.041],
      [0.016, -0.024, 0.076],
      [0.013, -0.283, 0.072],
      [0.001, -0.591, 0.085],
    ],
    3,
    7439232,
  );
  addKitBag(
    ctx,
    composeVestigeTransform(rightClusterPose, -0.481, 0.018, 0.044, 0.136),
    0.662,
    0.327,
    0.265,
    6768182,
  );
  addVestigeSuitcase(
    ctx,
    composeVestigeTransform(rightClusterPose, 0.347, 0, 0.021, -0.012),
    0.713,
    0.383,
    0.262,
    6769206,
  );
  addCartonBox(
    ctx,
    composeVestigeTransform(rightClusterPose, 0.862, 0, 0, 0.12),
    0.265,
    0.312,
    0.234,
    "shut",
    "RÉF. 9535",
  );
  addLinenPad(ctx, makeTransform(5.255, raisedFloorY, -23.649, -1.656), 0.322, 0.302, 0.163, 1);
  addCartonBox(
    ctx,
    makeTransform(5.226, raisedFloorY, -23.207, -1.608),
    0.322,
    0.31,
    0.248,
    "shut",
    "SÉRIE 120",
  );
  addFolderStack(
    ctx,
    makeTransform(5.22, raisedFloorY + 0.254, -23.213, -1.697),
    0.214,
    0.263,
    4,
    0.138,
    paperKindsA,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-2.569, 0.001, -22.345, 0.652),
    21,
    1.469,
    0.827,
    paperKindsA,
    0.918,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-2.207, 0.002, -22.993, -0.522),
    13,
    0.881,
    0.858,
    paperKindsB,
    0.794,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-1.219, 0.001, -20.16, 0.172),
    19,
    1.644,
    0.922,
    paperKindsB,
    0.912,
  );
  scatterVestigePaperSheets(ctx, makeTransform(0.973, 0.001, -21.521, 0.892), 16, 1.454, 0.765, paperKindsA);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(4.524, 0.001, -22.641, 0.132),
    14,
    0.961,
    1.194,
    paperKindsB,
    0.918,
  );
  scatterVestigePaperSheets(
    ctx,
    makeTransform(3.895, 0.001, -19.313, -0.429),
    16,
    1.373,
    1.275,
    paperKindsA,
    0.873,
  );
  addFolderStack(ctx, makeTransform(-1.772, 0.003, -22.468, 0.716), 0.226, 0.307, 3, 0.089, paperKindsB);
  addFolderStack(
    ctx,
    makeTransform(-1.299, 0.002, -20.217, -0.413),
    0.239,
    0.305,
    4,
    0.123,
    paperKindsB,
    true,
  );
  addFolderStack(ctx, makeTransform(4.629, 0.001, -22.895, -1.656), 0.177, 0.256, 4, 0.113, paperKindsA);
  addCartonBox(ctx, makeTransform(4.33, 0.001, -21.587, -1.08), 0.459, 0.306, 0.138, "tray", "DÉPÔT 05");
  addLinenPad(ctx, makeTransform(4.325, 0.012, -21.596, -1.062), 0.379, 0.262, 0.111, 0, PAPER_CREAM_COLOR);
  addSwimFin(ctx, makeTransform(3.945, 0.004, -21.926, 1.182), 4612957);
  addSwimFin(ctx, makeTransform(3.786, 0.001, -21.659, 1.155), TEAL_COLOR);
  addLifeRing(ctx, makeTransform(-2.309, 0.001, -23.676, 0.379), 0.309);
  addLinenPad(ctx, makeTransform(-1.398, 0.001, -18.878, -0.344), 0.578, 0.331, 0.106, 2);
  addKitBag(ctx, makeTransform(-0.302, 0.001, -18.337, -3.113), 0.542, 0.316, 0.242, 6902078);
  addCartonBox(ctx, makeTransform(-1.959, 0.002, -18.298, -3.137), 0.49, 0.329, 0.262, "shut", "SÉRIE 120");
  addVestigeRubbleMound(ctx, -2.974, -23.496, 0.793, 1.018, -0.162, 0.094, 53, "brick");
  addVestigeRubbleMound(ctx, -2.849, -21.928, 1.213, 0.783, -0.052, 0.071, 43);
  addVestigeRubbleMound(ctx, -2.998, -20.431, 1.012, 0.817, 0.262, 0.114, 51);
  addVestigeRubbleMound(ctx, -1.132, -20.357, 1.172, 0.707, 0.119, 0.053, 46, "tile");
  addVestigeRubbleMound(ctx, -2.177, -18.899, 1.172, 0.671, -0.067, 0.083, 44);
  addVestigeRubbleMound(ctx, -0.534, -18.94, 0.938, 0.624, -0.119, 0.071, 38, "brick");
  addVestigeRubbleMound(ctx, 1.088, -18.371, 0.878, 0.618, -0.315, 0.096, 39);
  addVestigeRubbleMound(ctx, 0.928, -20.854, 0.919, 1.055, -0.119, 0.067, 42);
  addVestigeRubbleMound(ctx, 0.417, -23.456, 1.356, 0.949, 0.141, 0.116, 66);
  addVestigeRubbleMound(ctx, 1.681, -23.51, 1.557, 1.134, -0.126, 0.083, 81, "brick");
  addVestigeRubbleMound(ctx, 2.597, -24.073, 1.151, 0.638, 0.086, 0.099, 47, "brick");
  addVestigeRubbleMound(ctx, 4.158, -23.869, 1.224, 0.801, -0.412, 0.124, 75);
  addVestigeRubbleMound(ctx, 4.06, -23.408, 1.034, 0.718, 0.682, 0.067, 40, "tile");
  addVestigeRubbleMound(ctx, 2.013, -21.692, 1.224, 0.777, -0.175, 0.075, 55);
  addVestigeRubbleMound(ctx, 4.536, -22.039, 0.811, 0.617, -0.433, 0.064, 32);
  addVestigeRubbleMound(ctx, 4.56, -20.45, 0.836, 0.863, 0.311, 0.097, 42, "ash");
  addVestigeRubbleMound(ctx, 3.453, -18.697, 1.153, 0.701, -0.214, 0.07, 52, "ash");
  addTileGrid(ctx, makeTransform(-1.056, 0.017, -20.395, -0.016, 0.031, 0.048), 3, 3, 0.113);
  addTileGrid(ctx, makeTransform(3.863, 0.025, -23.401, -0.276, 0.091, -0.049), 2, 3, 0.114);
  addBrokenTimber(ctx, makeTransform(0.283, 0.071, -23.639, -0.276, 0, 0.079), 1.691, 0.084, 0.026, true);
  addBrokenTimber(ctx, makeTransform(0.517, 0.069, -23.651, -0.162, 0, 0.059), 2.263, 0.08, 0.019);
  addBrokenTimber(ctx, makeTransform(1.427, 0.081, -23.299, 2.989, 0, 0.087), 1.833, 0.149, 0.032, true);
  addBrokenTimber(ctx, makeTransform(1.342, 0.052, -23.742, 2.868, 0, 0.066), 1.478, 0.088, 0.028);
  addBrokenTimber(ctx, makeTransform(-2.702, 0.037, -20.515, -3.037, 0, 0.061), 1.16, 0.107, 0.041, true);
  addDuckboardOrGrate(ctx, makeTransform(2.162, 0.021, -21.771, -0.222, 0.044, -0.016), 0.798, 0.38, 8, true);
}
function addPipeFlange(ctx, parent, radius, color, ironBolts = false) {
  const hubRadius = radius * 0.504;
  addVestigeLathe(
    ctx,
    parent,
    "rust",
    color,
    [
      [hubRadius, 0, 0.26],
      [radius * 0.955, 0, 0.55],
      [radius, 0.009],
      [radius, 0.041],
      [radius * 0.946, 0.049],
      [hubRadius, 0.049, 0.79],
      [hubRadius, 0.013, 0.342],
    ],
    12,
  );
  for (let l = 0; l < 6; l++) {
    const boltAngle = (FULL_TURN * (l + 0.061)) / 6,
      boltPose = composeVestigeTransform(
        parent,
        radius * 0.754 * sin(boltAngle),
        0.049,
        radius * 0.754 * cos(boltAngle),
      );
    if (ironBolts)
      addVestigeLathe(
        ctx,
        boltPose,
        "iron",
        8544581,
        [
          [0.019, 0],
          [0.019, 0.021],
          [0, 0.021],
        ],
        6,
      );
    else
      addVestigeLathe(
        ctx,
        boltPose,
        "matte",
        3154199,
        [
          [0.013, 0.001],
          [0, 0.001],
        ],
        6,
      );
  }
  ctx.count("flanges");
}
function addPressureGauge(ctx, parent, radius) {
  addVestigeLathe(
    ctx,
    parent,
    "iron",
    10325352,
    [
      [radius * 0.784, 0, 0.53],
      [radius * 0.966, 0.011],
      [radius, 0.067],
      [radius * 0.913, 0.081],
      [radius * 0.837, 0.079],
      [radius * 0.829, 0.06, 0.47],
    ],
    14,
  );
  addVestigeTubeBetween(
    ctx,
    parent,
    "metal",
    METAL_COLOR,
    [0, 0.034, radius * 0.881],
    [0, 0.034, radius + 0.085],
    0.021,
    6,
  );
  const [dialMaterialName, [dialU, dialV, dialW, dialH]] = resolveDecalRegion("dial"),
    dialMaterial = ctx.material(dialMaterialName, 13548435),
    dialCenterIndex = dialMaterial.put(parent, [0, 0.067, 0], dialU + 0.5 * dialW, dialV + 0.5 * dialH);
  for (let u = 0; u < 16; u++) {
    const angle = (FULL_TURN * u) / 16,
      sinAngle = sin(angle),
      cosAngle = cos(angle);
    dialMaterial.put(
      parent,
      [radius * 0.877 * sinAngle, 0.067, radius * 0.877 * cosAngle],
      dialU + dialW * (0.5 + 0.5 * sinAngle),
      dialV + dialH * (0.5 + 0.5 * cosAngle),
    );
    dialMaterial.index.push(dialCenterIndex, dialCenterIndex + 1 + u, dialCenterIndex + 1 + ((u + 1) % 16));
  }
  ctx.count("pressure gauges");
}
function furnishFiltrationRoom(ctx) {
  const benchPose = makeTransform(-3.321, 0, -25.938, 1.486);
  addWoodCrate(ctx, benchPose, 0.642, 0.448, 0.275, true);
  for (let e = 0; e < 2; e++)
    for (let s = 0; s < 4; s++) {
      const a = composeVestigeTransform(
          benchPose,
          (s - 1.5) * 0.136,
          0.034,
          (e - 0.5) * 0.156,
          ctx.between(-0.71, 0.332),
        ),
        l = ctx.between(0.226, 0.329);
      addBottleOrTin(ctx, a, 0.057, l, 6504742, s === 3 ? "danger" : 4, true);
    }
  addCartonBox(ctx, makeTransform(-3.366, 0.001, -27.254, 1.495), 0.439, 0.411, 0.254, "shut", "COMMANDES");
  addCartonBox(ctx, makeTransform(-3.344, 0.261, -27.252, 1.651), 0.404, 0.371, 0.21, "shut", "BONS 1990");
  addPail(ctx, makeTransform(-3.269, 0.001, -26.374, 1.75), 0.148, 0.306, 11310708);
  for (const [e, s, a, l, x, r] of [
    [2.109, -27.472, 0.173, 0.337, 2.833, 13747363],
    [1.71, -27.482, 0.167, 0.336, 3.346, 11249808],
    [1.283, -27.458, 0.157, 0.304, 2.485, 13813679],
    [-1.635, -27.483, 0.154, 0.291, -2.631, 12627342],
  ])
    addPail(ctx, makeTransform(e, 0.001, s, x), a, l, r, true, "danger");
  addPail(ctx, makeTransform(2.119, 0.355, -27.484, 2.777), 0.146, 0.312, 13615005, false, "danger");
  addPail(ctx, makeTransform(1.751, 0.354, -27.477, -3.094), 0.16, 0.299, 9213826, true, "danger");
  addHangingCloth(
    ctx,
    makeTransform(1.724, 0.685, -27.535, 3.01),
    0.191,
    [
      [0, 0.013, -0.089],
      [0.034, 0.019, 0.053],
      [0.006, 0.004, 0.093],
      [-0.008, -0.068, 0.155],
      [0.003, -0.209, 0.16],
    ],
    3,
    8943203,
  );
  for (let e = 0; e < 3; e++)
    addPipeFlange(ctx, makeTransform(0.957, 0.001 + 0.049 * e, -27.499, e * 0.19), 0.147, 9927005, e === 2);
  addValveWheel(ctx, makeTransform(0.567, 0.001, -27.498), 0.151);
  addPipeFlange(ctx, makeTransform(0.292, 0.001, -27.552, 0.126), 0.113, 11175786, true);
  const motorBenchPose = makeTransform(4.79, 0.001, -27.969, -1.554);
  addWoodCrate(ctx, motorBenchPose, 0.395, 0.621, 0.256);
  for (let e = 0; e < 3; e++) {
    const s = composeVestigeTransform(motorBenchPose, 0.073, 0.034, 0.165 - 0.17 * e, 0.196 * sin(e));
    addBottleOrTin(ctx, s, 0.072, 0.301 - 0.058 * e, 8811087, "motors");
    addBottleOrTin(ctx, composeVestigeTransform(s, -0.148, 0, 0), 0.059, 0.282 + 0.035 * e, 5848366, 7, true);
  }
  addPipeFlange(ctx, makeTransform(4.307, 0.001, -27.926, 0.081), 0.138, 10846815);
  addPipeFlange(ctx, makeTransform(4.318, 0.05, -27.923, 0.36), 0.138, 8874838, true);
  addPipeStack(ctx, makeTransform(-0.17, 0.001, -30.928, 0.014), 3, 1.754, 0.06);
  addPipeStack(ctx, makeTransform(2.158, 0.001, -30.956, -0.019), 3, 1.684, 0.057);
  addPipeStack(ctx, makeTransform(3.887, 0.001, -30.899, 0.024), 2, 1.157, 0.068);
  for (let e = 0; e < 4; e++)
    addPipeFlange(ctx, makeTransform(1.013, 0.001 + 0.049 * e, -30.957, 0.343 * e), 0.171, 9598047, e === 3);
  for (const [e, s] of [
    [-0.616, -30.365],
    [-0.186, -30.468],
    [0.334, -30.266],
  ])
    addPipeSegment(ctx, makeTransform(e, 0.06, s, -0.11), 0.514, 0.051, 9924433, true);
  addValveWheel(ctx, makeTransform(-1.224, 0.001, -30.819), 0.172);
  addValveWheel(ctx, makeTransform(-1.321, 0.001, -30.499), 0.112, 10972226);
  addPressureGauge(ctx, makeTransform(-0.951, 0.002, -30.256, 0.718), 0.112);
  addPressureGauge(ctx, makeTransform(1.529, 0.003, -30.453, -0.963), 0.13);
  addPipeFlange(ctx, makeTransform(1.828, 0.001, -30.319, 0.426), 0.133, 8414028);
  addPipeFlange(ctx, makeTransform(2.126, 0.001, -30.264, 0.27), 0.137, 9989196, true);
  addValveWheel(ctx, makeTransform(2.197, 0.002, -29.968), 0.119, TEAL_COLOR);
  addValveWheel(ctx, makeTransform(3.814, 0.001, -28.687), 0.121, 10056281);
  addPipeSegment(ctx, makeTransform(3.868, 0.048, -26.945, 1.585), 1.509, 0.04, 13153420, true);
  addPipeSegment(ctx, makeTransform(3.987, 0.046, -27.123, 1.522), 1.307, 0.046, 11305054);
  addPipeSegment(ctx, makeTransform(3.752, 0.037, -27.286, 1.477), 1.084, 0.031, 8742479, true);
  addDuckboardOrGrate(ctx, makeTransform(0.382, 0.015, -29.918, -0.043, 0.038, -0.012), 1.261, 0.353, 13);
  addDuckboardOrGrate(ctx, makeTransform(-2.774, 0.011, -27.81, 1.188, 0.02, 0.018), 0.692, 0.339, 9);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-2.936, 0.002, -26.196, -0.36),
    19,
    0.743,
    1.254,
    ["log", 10, 11, 13],
    0.89,
  );
  scatterVestigePaperSheets(ctx, makeTransform(-2.474, 0.001, -27.349, 0.328), 13, 0.979, 1.071, [
    "log",
    "plan",
    9,
    "closed",
  ]);
  scatterVestigePaperSheets(
    ctx,
    makeTransform(-2.224, 0.002, -30.097, -0.061),
    12,
    1.054,
    0.653,
    ["log", 9, 11],
    0.781,
  );
  addFolderStack(ctx, makeTransform(-2.775, 0.001, -25.753, 0.415), 0.172, 0.24, 3, 0.112, ["log"]);
  addPaperSheet(ctx, makeTransform(-2.376, 0.003, -26.096, 0.295), "plan", 0.477, 0.353, 0.039, 4);
  addPaperSheet(ctx, makeTransform(2.522, 0.002, -29.919, -1.14), "plan", 0.431, 0.324, 0.033, 4);
  addVestigeRubbleMound(ctx, -1.364, -30.067, 1.65, 0.772, 0.028, 0.098, 82, "brick");
  addVestigeRubbleMound(ctx, 0.611, -30.342, 1.472, 0.904, 0.088, 0.071, 67, "ash");
  addVestigeRubbleMound(ctx, 2.952, -30.256, 1.397, 0.879, 0.04, 0.109, 66, "ash");
  addVestigeRubbleMound(ctx, 3.637, -29.806, 0.795, 1.117, 0.179, 0.093, 45, "brick");
  addVestigeRubbleMound(ctx, 3.855, -28.09, 0.748, 0.964, 0.339, 0.088, 47, "ash");
  addVestigeRubbleMound(ctx, 3.906, -26.417, 0.726, 1.072, 0.081, 0.087, 44, "ash");
  addVestigeRubbleMound(ctx, 4.355, -25.172, 1.261, 0.633, -0.044, 0.096, 65);
  addVestigeRubbleMound(ctx, 5.048, -25.456, 0.73, 0.754, -0.138, 0.079, 32, "brick");
  addVestigeRubbleMound(ctx, 1.846, -27.908, 1.214, 0.643, -0.068, 0.072, 48, "ash");
  addVestigeRubbleMound(ctx, -1.701, -27.604, 0.928, 0.546, 0.111, 0.063, 37, "brick");
  addVestigeRubbleMound(ctx, -2.437, -25.492, 0.717, 0.853, -0.319, 0.069, 34, "ash");
  addVestigeRubbleMound(ctx, -3.067, -25.126, 0.982, 0.663, -0.052, 0.07, 49);
  addVestigeRubbleMound(ctx, -2.846, -28.086, 1.016, 0.674, 0.412, 0.092, 51, "brick");
  addTileGrid(ctx, makeTransform(-1.126, 0.023, -29.842, 0.229, 0.056, 0.055), 4, 2, 0.114);
  addTileGrid(ctx, makeTransform(4.331, 0.012, -25.131, -0.073, -0.018, 0.039), 3, 3, 0.106);
  addBrokenTimber(ctx, makeTransform(4.651, 0.034, -25.103, 0.238, 0, 0.067), 0.956, 0.09, 0.024, true);
  addBrokenTimber(ctx, makeTransform(-2.573, 0.041, -28.048, -2.919, 0, 0.071), 1.076, 0.12, 0.021);
}
function buildInteriorRooms(group, world) {
  return {
    foyer: runVestigeSector(group, world, "foyer", 1930071, furnishFoyer),
    infirmary: runVestigeSector(group, world, "infirmary", 870201, furnishInfirmary),
    showers: runVestigeSector(group, world, "showers", 28196, furnishShowers),
    lockers: runVestigeSector(group, world, "lockers", 630411, furnishLockerRoom),
    filtration: runVestigeSector(group, world, "filtration", 732094, furnishFiltrationRoom),
  };
}
const { exp } = Math,
  TAU = 2 * PI,
  clampUnit = (value) => min(1, max(0, value)),
  lerpNumber = (fromValue, toValue, t) => fromValue + (toValue - fromValue) * t,
  gaussianBump = (x) => exp(-x * x),
  arrayToVector3 = (point) => new Vector3(point[0], point[1], point[2]),
  offsetPoint3 = (point, offsetX, offsetY, offsetZ) => [
    point[0] + offsetX,
    point[1] + offsetY,
    point[2] + offsetZ,
  ],
  IDENTITY_MATRIX = new Matrix4();
function composeMatrix(parent, x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0) {
  return new Matrix4()
    .makeRotationFromEuler(new Euler(pitch, yaw, roll, "YXZ"))
    .setPosition(x, y, z)
    .premultiply(parent);
}
function composeGroundedMatrix(parent, posX, posZ, width, height, depth, yaw = 0, pitch = 0, roll = 0) {
  const restMatrix = composeMatrix(IDENTITY_MATRIX, posX, 0, posZ, yaw, pitch, roll),
    elements = restMatrix.elements;
  elements[13] = (abs(elements[1]) * width + abs(elements[5]) * height + abs(elements[9]) * depth) * 0.5;
  return restMatrix.premultiply(parent);
}
function transformPoint3(matrix, point) {
  const elements = matrix.elements,
    pointX = point[0],
    pointY = point[1],
    pointZ = point[2];
  return [
    elements[0] * pointX + elements[4] * pointY + elements[8] * pointZ + elements[12],
    elements[1] * pointX + elements[5] * pointY + elements[9] * pointZ + elements[13],
    elements[2] * pointX + elements[6] * pointY + elements[10] * pointZ + elements[14],
  ];
}
const atlasRectUv = (originU, originV, sizeU, sizeV) => (u, v) => [
    originU + sizeU * u,
    1 - (originV + sizeV * v),
  ],
  insetAtlasRectUv = (originU, originV, sizeU, sizeV, inset = 0.012) =>
    atlasRectUv(
      originU + sizeU * inset,
      originV + sizeV * inset,
      sizeU * (1 - 2 * inset),
      sizeV * (1 - 2 * inset),
    ),
  atlas2x2Uv = (index) => insetAtlasRectUv((index % 2) * 0.5, floor(index / 2) * 0.5, 0.5, 0.5),
  atlas3x3Uv = (index) => insetAtlasRectUv((index % 3) / 3, floor(index / 3) / 3, 1 / 3, 1 / 3),
  atlas3x2Uv = (index) => insetAtlasRectUv((index % 3) / 3, floor(index / 3) / 2, 1 / 3, 0.5),
  tiledUv =
    (scaleU, scaleV, offsetU = 0, offsetV = 0) =>
    (u, v) => [offsetU + scaleU * u, offsetV + scaleV * (1 - v)],
  SQUAT_WHITE = 16777215,
  SQUAT_BRASS = 11502676,
  SQUAT_IRON = 10196095,
  SQUAT_RUST = 11567968,
  SQUAT_DARK_MATTE = 3157288,
  MIRROR_SIGNS = [-1, 1],
  SQUAT_EARTH_TONES = [11573624, 12627342, 9598802, 9532498, 12362884, 9003589],
  SQUAT_UPHOLSTERY_TONES = [12231783, 10248801, 6059124, 10987157, 13546390, 12021836];
class MaterialMeshBatch {
  constructor(n) {
    this.material = n;
    this.pos = [];
    this.uv = [];
    this.tint = [];
    this.index = [];
    this.pairs = [];
  }
  vertex(n, t, e, s) {
    const a = this.pos.length / 3,
      l = e[3] ?? 1;
    this.pos.push(...transformPoint3(n, e));
    this.tint.push(t.r * l, t.g * l, t.b * l);
    this.uv.push(...s);
    return a;
  }
  mount(n) {
    const t = new BufferGeometry();
    t.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    t.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    t.setAttribute("color", new Float32BufferAttribute(this.tint, 3));
    t.setIndex(this.index);
    t.computeVertexNormals();
    const e = t.attributes.normal,
      s = new Vector3(),
      a = new Vector3();
    for (let x = 0; x < this.pairs.length; x += 2) {
      const r = this.pairs[x],
        i = this.pairs[x + 1];
      s.fromBufferAttribute(e, r).add(a.fromBufferAttribute(e, i));
      if (!(s.lengthSq() < 0.05)) {
        s.normalize();
        e.setXYZ(r, s.x, s.y, s.z);
        e.setXYZ(i, s.x, s.y, s.z);
      }
    }
    const l = new Mesh(t, this.material);
    l.name = "East & south deck · " + this.material.name;
    n.add(l);
  }
}
function createSquatKit(world) {
  const materialSpecs = {
      print: [
        "squat-printed",
        "ephemera",
        {
          roughness: 0.779,
          side: 2,
        },
      ],
      photo: [
        "gallery-argentique",
        "gallery-argentique",
        {
          roughness: 0.472,
        },
      ],
      fabricScan: [
        "squat-fabric",
        "upholstery",
        {
          normalMap: "/art/upholstery-n.webp",
          roughness: 0.91,
          bump: 0.67,
          side: 2,
        },
      ],
      hide: [
        "squat-hide",
        "upholstery",
        {
          normalMap: "/art/upholstery-n.webp",
          roughness: 0.576,
          bump: 0.86,
          side: 2,
        },
      ],
      rag: [
        "litter-rags",
        "litter-rags",
        {
          roughness: 0.72,
          side: 2,
        },
      ],
      wrap: [
        "litter-packaging",
        "litter-packaging",
        {
          roughness: 0.49,
          metalness: 0.07,
          side: 2,
        },
      ],
      news: [
        "litter-papers",
        "litter-papers",
        {
          roughness: 0.81,
          side: 2,
        },
      ],
      label: [
        "poolprops-tickets",
        "poolprops-tickets",
        {
          roughness: 0.89,
          side: 2,
        },
      ],
      canvas: [
        "poolprops-canvas",
        "poolprops-surfaces",
        {
          normalMap: "/art/poolprops-surfaces-n.webp",
          roughness: 0.85,
          bump: 0.56,
          side: 2,
        },
      ],
      enamel: [
        "poolprops-rust",
        "poolprops-rust",
        {
          normalMap: "/art/poolprops-rust-n.webp",
          size: 0.74,
          repeat: true,
          roughness: 0.58,
          metalness: 0.37,
          bump: 1.04,
          side: 2,
        },
      ],
    },
    stocks = new Map(),
    colors = new Map();
  function useStock(x, r = SQUAT_WHITE) {
    if (!stocks.has(x)) {
      let i;
      if (x === "polyfilm")
        i = world.mat("polyfilm", SQUAT_WHITE, {
          map: "/surface/polyfilm.webp",
          normalMap: "/surface/polyfilm-n.webp",
          roughness: 0.36,
          metalness: 0,
          bump: 0.89,
          side: 2,
          repeat: true,
        });
      else if (materialSpecs[x]) {
        const [u, b, d] = materialSpecs[x];
        i = world.mat(u, SQUAT_WHITE, {
          map: "/art/" + b + ".webp",
          ...d,
        });
      } else
        i = world.mat(
          x,
          SQUAT_WHITE,
          x === "fabric"
            ? {
                side: 2,
              }
            : {},
        );
      stocks.set(x, new MaterialMeshBatch(i));
    }
    if (!colors.has(r)) colors.set(r, new Color(r));
    return {
      stock: stocks.get(x),
      col: colors.get(r),
    };
  }
  function registerBlock(x, r, i, u = 0, b = 0) {
    const [d, , c] = transformPoint3(x, [u, 0, b]),
      f = x.elements;
    world.block(d, c, r, i, Math.atan2(f[8], f[10]));
  }
  function mountAll(x) {
    for (const r of stocks.values()) {
      if (r.index.length) r.mount(x);
    }
  }
  return {
    use: useStock,
    finish: mountAll,
    block: registerBlock,
    rng: world.rng,
    bank: stocks,
  };
}
function addGridSurface(matrix, swatch, segU, segV, positionAt, uvAt, flipWinding = false, weldSeam = false) {
  const { stock: stock, col: color } = swatch;
  for (let u = 0; u <= segV; u++)
    for (let b = 0; b <= segU; b++) {
      const fracU = b / segU,
        fracV = u / segV,
        vertexIndex = stock.vertex(matrix, color, positionAt(fracU, fracV, b, u), uvAt(fracU, fracV, b, u));
      if (b === segU && weldSeam) stock.pairs.push(vertexIndex - segU, vertexIndex);
      if (b === segU || u === segV) continue;
      const nextRowIndex = vertexIndex + segU + 1;
      if (flipWinding)
        stock.index.push(
          vertexIndex,
          vertexIndex + 1,
          nextRowIndex,
          nextRowIndex,
          vertexIndex + 1,
          nextRowIndex + 1,
        );
      else
        stock.index.push(
          vertexIndex,
          nextRowIndex,
          vertexIndex + 1,
          nextRowIndex,
          nextRowIndex + 1,
          vertexIndex + 1,
        );
    }
}
function addPolygonFan(matrix, { stock: stock, col: color }, positions, uvs) {
  const firstIndex = stock.vertex(matrix, color, positions[0], uvs[0]);
  for (let l = 1; l < positions.length; l++) {
    const vertexIndex = stock.vertex(matrix, color, positions[l], uvs[l]);
    if (l > 1) stock.index.push(firstIndex, vertexIndex - 1, vertexIndex);
  }
}
function addStockBox(
  matrix,
  swatch,
  centerX,
  centerY,
  centerZ,
  sizeX,
  sizeY,
  sizeZ,
  yaw = 0,
  pitch = 0,
  roll = 0,
) {
  const boxMatrix = composeMatrix(matrix, centerX, centerY, centerZ, yaw, pitch, roll),
    uvOffsetU = 0.37 * centerX - 0.527 * centerY + 0.192 * centerZ + 0.365 * sizeX,
    uvOffsetV = 0.31 * centerY - 0.158 * centerX + 0.754 * centerZ + 0.59 * sizeZ;
  for (const mirror of MIRROR_SIGNS) {
    const halfX = sizeX * 0.5,
      halfY = sizeY * 0.5,
      halfZ = sizeZ * 0.5,
      quadUv = (y, k) => [
        [uvOffsetU, uvOffsetV],
        [uvOffsetU + y, uvOffsetV],
        [uvOffsetU + y, uvOffsetV + k],
        [uvOffsetU, uvOffsetV + k],
      ];
    addPolygonFan(
      boxMatrix,
      swatch,
      [
        [-mirror * halfX, -halfY, mirror * halfZ],
        [mirror * halfX, -halfY, mirror * halfZ],
        [mirror * halfX, halfY, mirror * halfZ],
        [-mirror * halfX, halfY, mirror * halfZ],
      ],
      quadUv(sizeX, sizeY),
    );
    addPolygonFan(
      boxMatrix,
      swatch,
      [
        [mirror * halfX, -halfY, mirror * halfZ],
        [mirror * halfX, -halfY, -mirror * halfZ],
        [mirror * halfX, halfY, -mirror * halfZ],
        [mirror * halfX, halfY, mirror * halfZ],
      ],
      quadUv(sizeZ, sizeY),
    );
    addPolygonFan(
      boxMatrix,
      swatch,
      [
        [-halfX, mirror * halfY, mirror * halfZ],
        [halfX, mirror * halfY, mirror * halfZ],
        [halfX, mirror * halfY, -mirror * halfZ],
        [-halfX, mirror * halfY, -mirror * halfZ],
      ],
      quadUv(sizeX, sizeZ),
    );
  }
}
function addStockDisc(matrix, swatch, centerX, planeY, centerZ, radius, segments, reverse = true) {
  const ring = [],
    ringUv = [];
  for (let u = 0; u < segments; u++) {
    const angle = (TAU * (reverse ? -u : u)) / segments,
      offsetX = radius * cos(angle),
      offsetZ = radius * sin(angle);
    ring.push([centerX + offsetX, planeY, centerZ + offsetZ]);
    ringUv.push([centerX + offsetX, centerZ - offsetZ]);
  }
  addPolygonFan(matrix, swatch, ring, ringUv);
}
function addStockLathe(matrix, swatch, profile, segments = 12, uvFn = null) {
  const maxRadius = max(...profile.map((x) => x[0])),
    arcLength = [0];
  for (let x = 1; x < profile.length; x++) {
    const r = profile[x - 1],
      i = profile[x];
    arcLength.push(arcLength.at(-1) + hypot(r[0] - i[0], r[1] - i[1]));
  }
  addGridSurface(
    matrix,
    swatch,
    segments,
    profile.length - 1,
    (x, r, i, u) => {
      const [b, d, c] = profile[u];
      return [b * cos(TAU * x), d, -b * sin(TAU * x), c];
    },
    uvFn ?? ((x, r, i, u) => [x * TAU * maxRadius, arcLength[u]]),
    true,
    true,
  );
}
function addStockCylinder(matrix, swatch, centerX, centerY, centerZ, radius, height, segments = 10) {
  const cylinderMatrix = composeMatrix(matrix, centerX, centerY, centerZ);
  addStockLathe(
    cylinderMatrix,
    swatch,
    [
      [radius, -height * 0.5],
      [radius, height * 0.5],
    ],
    segments,
  );
  addStockDisc(cylinderMatrix, swatch, 0, -height * 0.5, 0, radius, segments, false);
  addStockDisc(cylinderMatrix, swatch, 0, height * 0.5, 0, radius, segments, true);
}
function addStockPathTube(matrix, swatch, points, radius, sides = 5) {
  const frames = [],
    rotation = new Quaternion();
  let pathLength = 0;
  for (let r = 0; r < points.length; r++) {
    const i = arrayToVector3(points[r]),
      u = frames.at(-1),
      b = arrayToVector3(points[min(points.length - 1, r + 1)])
        .sub(arrayToVector3(points[max(0, r - 1)]))
        .normalize(),
      d = u
        ? u.axis.clone().applyQuaternion(rotation.setFromUnitVectors(u.tangent, b))
        : b
            .clone()
            .cross(abs(b.y) > 0.94 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0))
            .normalize();
    if (u) pathLength += i.distanceTo(u.p);
    frames.push({
      p: i,
      tangent: b,
      axis: d,
      y: b.clone().cross(d),
      len: pathLength,
    });
  }
  addGridSurface(
    matrix,
    swatch,
    sides,
    points.length - 1,
    (r, i, u, b) => {
      const { p: d, axis: c, y: f } = frames[b];
      return d
        .clone()
        .addScaledVector(c, radius * cos(TAU * r))
        .addScaledVector(f, radius * sin(TAU * r))
        .toArray();
    },
    (r, i, u, b) => [r * TAU * radius, frames[b].len],
    true,
    true,
  );
}
function addStockSplineTube(matrix, swatch, points, radius, samples, sides = 5) {
  const curve = new CatmullRomCurve3(points.map(arrayToVector3));
  addStockPathTube(
    matrix,
    swatch,
    curve.getPoints(samples).map((x) => x.toArray()),
    radius,
    sides,
  );
}
function addStockRingTube(
  matrix,
  swatch,
  centerX,
  planeY,
  centerZ,
  ringRadius,
  tubeRadius,
  segments = 16,
  sides = 5,
) {
  addStockPathTube(
    matrix,
    swatch,
    Array.from(
      {
        length: segments + 1,
      },
      (i, u) => [
        centerX + ringRadius * cos((TAU * u) / segments),
        planeY,
        centerZ + ringRadius * sin((TAU * u) / segments),
      ],
    ),
    tubeRadius,
    sides,
  );
}
function addStockQuad(matrix, swatch, posX, posY, posZ, width, height, uvFn, yaw = 0) {
  const quadMatrix = composeMatrix(matrix, posX, posY, posZ, 0, 0, yaw);
  addGridSurface(quadMatrix, swatch, 1, 1, (u, b) => [(u - 0.5) * width, (0.5 - b) * height, 0], uvFn);
}
function addStockWrinkledSheet(
  matrix,
  swatch,
  posX,
  posY,
  posZ,
  width,
  depth,
  yaw,
  uvFn,
  wrinkleHeight = 0.008,
) {
  const sheetMatrix = composeMatrix(matrix, posX, posY, posZ, yaw);
  addGridSurface(
    sheetMatrix,
    swatch,
    5,
    4,
    (b, d) => {
      const c = gaussianBump(17 * (b - 0.59 - 0.22 * d)) + 0.45 * gaussianBump(13 * d - 4 * b - 3),
        f = (b * 2 - 1) ** 6,
        p = wrinkleHeight * (0.87 * c + 0.73 * f + 0.41 * cos(4 * b - 9 * d) * f + 0.19);
      return [(b - 0.5) * width + wrinkleHeight * 0.39 * sin(16 * d) * f, p, (d - 0.5) * depth];
    },
    uvFn,
  );
}
function addSquatDrapedCloth(
  matrix,
  swatch,
  spinePoints,
  clothWidth,
  uvFn,
  phase,
  crossSegs = 16,
  lengthSegs = 22,
  fringeSwatch = 0,
) {
  crossSegs += 7;
  lengthSegs += 3;
  const spine = new CatmullRomCurve3(spinePoints.map(arrayToVector3));
  spine.arcLengthDivisions = lengthSegs * 4;
  const grid = [],
    refAxis = new Vector3(1, 0, 0);
  for (let c = 0; c <= lengthSegs; c++) {
    const f = c / lengthSegs,
      p = spine.getPointAt(f),
      m = spine.getTangentAt(f),
      h = m.clone().cross(refAxis).normalize(),
      g = h.clone().cross(m),
      y = spine.getTangentAt(min(1, f + 0.04)).dot(spine.getTangentAt(max(0, f - 0.04))),
      k = 0.43 + 0.57 * clampUnit(0.5 + 0.5 * y),
      z = 0.5 * clothWidth * (0.872 + 0.099 * sin(5 * f + phase) + 0.062 * cos(9 * f));
    for (let w = 0; w <= crossSegs; w++) {
      const v = w / crossSegs,
        S = 2 * v - 1,
        A = sin(16 * v + phase + 1.59 * cos(f * 4.702 - v * 0.714)),
        M = v - 0.421 + 0.12 * cos(phase + 3.46 * f),
        V = gaussianBump(15 * M) - 0.58 * gaussianBump(14 * M - 1.742),
        P = gaussianBump(16 * (f + 0.25 * v - 0.886)) + gaussianBump(17 * (f - 0.376 * v - 0.174)),
        _ = sin(29 * v + 4 * f + phase + 0.411 * cos(8 * f)),
        T = 0.037 * A + 0.018 * _ - 0.026 * V + 0.014 * P + 0.009 * sin(9 * v + 22 * f + phase),
        R = 0.031 * cos(f * 13 + 1.83 * v) + 0.021 * sin(10 * v - 7 * f) * f * f,
        C =
          sin(7.21 * v + phase) * 0.052 + 0.021 * cos(19 * v + phase) + 0.015 * +!!fringeSwatch * cos(37 * v),
        E = gaussianBump(16 * (abs(S) - 0.9)),
        N = S * z + clothWidth * (R + 0.009 * A),
        O = clothWidth * k * (T + 0.029 * S ** 6) + E * 0.0028,
        X = p
          .clone()
          .addScaledVector(g, N)
          .addScaledVector(h, O)
          .addScaledVector(m, clothWidth * C * f ** 5),
        L = 0.003 + 0.5 * (X.y + sqrt(X.y * X.y + 29e-6)),
        H =
          0.846 +
          0.093 * A +
          0.051 * _ +
          0.063 * sin(v * 6 + phase) -
          0.155 * gaussianBump(7 * f - 6.64) -
          0.137 * V -
          0.068 * P +
          0.074 * E;
      grid.push([X.x, L, X.z, H, h, g]);
    }
  }
  const gridAt = (c, f) => grid[f * (crossSegs + 1) + c];
  addGridSurface(matrix, swatch, crossSegs, lengthSegs, (c, f, p, m) => gridAt(p, m), uvFn);
  for (const c of [0, crossSegs])
    addGridSurface(
      matrix,
      swatch,
      2,
      lengthSegs,
      (p, m, h, g) => {
        const [y, k, z, w, v, S] = gridAt(c, g),
          A = new Vector3(y, k, z);
        A.addScaledVector(S, (c / crossSegs - 0.5) * 0.0037 * sin(PI * p));
        A.addScaledVector(v, -p * 0.0053);
        return [A.x, max(0.001, A.y), A.z, w * (1 - 0.511 * p)];
      },
      (p, m) => uvFn((c === 0 ? 0.016 : 0.984) + 0.009 * p, m),
    );
  addGridSurface(
    matrix,
    swatch,
    crossSegs,
    2,
    (c, f, p, m) => {
      const [h, g, y, k, z] = gridAt(p, lengthSegs),
        w = -0.0043 * f;
      return [h + w * z.x, max(0.001, g + w * z.y), y + w * z.z + 0.003 * sin(PI * f), k * (1 - 0.53 * f)];
    },
    (c, f) => uvFn(c, 0.971 + 0.026 * f),
  );
  if (fringeSwatch)
    for (let c = 0; c <= crossSegs; c++) {
      const f = gridAt(c, lengthSegs),
        p = 0.02 + 0.024 * sin(c * 14 + phase) ** 2,
        m = offsetPoint3(f, 0.012 * cos(c * 4), 0, p);
      m[1] = max(0.0017, m[1] - p * 0.749);
      const h = offsetPoint3(f, 0.004, max(-0.012, -f[1] + 0.002), 0.013);
      addStockPathTube(matrix, fringeSwatch, [f, h, m], 0.00134, 3);
    }
}
const PILLOW_OUTLINE_DETAILED = [
    [0.021, 0.013],
    [0.319, 0.027],
    [0.443, 0.093],
    [0.49, 0.192],
    [0.493, 0.308],
    [0.457, 0.409],
    [0.365, 0.443],
    [0.436, 0.49],
    [0.474, 0.587],
    [0.468, 0.742],
    [0.415, 0.874],
    [0.32, 0.953],
    [0.208, 0.994],
    [0.096, 0.978],
    [-0.019, 0.972],
    [-0.154, 0.992],
    [-0.274, 0.952],
    [-0.374, 0.896],
    [-0.438, 0.823],
    [-0.477, 0.714],
    [-0.459, 0.566],
    [-0.393, 0.492],
    [-0.311, 0.464],
    [-0.449, 0.404],
    [-0.498, 0.276],
    [-0.491, 0.156],
    [-0.436, 0.078],
    [-0.246, 0.026],
  ],
  PILLOW_OUTLINE_SIMPLE = [
    [0, 0.013],
    [0.251, 0.024],
    [0.369, 0.063],
    [0.441, 0.143],
    [0.476, 0.218],
    [0.499, 0.37],
    [0.493, 0.545],
    [0.461, 0.694],
    [0.373, 0.827],
    [0.284, 0.928],
    [0.161, 0.972],
    [0.037, 0.986],
    [-0.109, 0.974],
    [-0.258, 0.921],
    [-0.367, 0.825],
    [-0.447, 0.686],
    [-0.502, 0.493],
    [-0.471, 0.29],
    [-0.415, 0.177],
    [-0.301, 0.084],
    [-0.17, 0.029],
  ];
function addCushion(matrix, swatch, width, height, depth, phase, uvFn, detailed = false) {
  const outline = detailed ? PILLOW_OUTLINE_DETAILED : PILLOW_OUTLINE_SIMPLE,
    outlineCount = outline.length,
    ringCount = detailed ? 19 : 16,
    pillowPoint = (d, c, f, p) => {
      const [m, h] = outline[f % outlineCount],
        g = min(p, ringCount - p),
        y = [0.044, 0.514, 0.786, 0.951][g] ?? 1,
        k = [0.497, 0.493, 0.479, 0.456][g] ?? 0.456 - (0.912 * (g - 3)) / (ringCount - 6),
        z = c <= 0.5 ? -k : k,
        w = TAU * d,
        v = z * 2,
        S = gaussianBump(12 * (h - 0.466)),
        A = sin(v * 5 + phase + m * 2.7) * 0.082 + cos(6 * m - phase + 1.6 * v) * 0.071,
        M = gaussianBump(8 * (v - 0.327 * m - 0.461 * cos(phase + 2 * m))),
        V = gaussianBump(13 * (v + 0.34 * m - 0.393 * sin(phase))),
        P = sin(10 * v + phase - 0.044 + 4 * m) + 0.389 * cos(17 * v - 7 * m),
        _ = cos(3 * w + phase + 2.25 * v) * 0.026 + 0.017 * sin(6 * w - phase - 1.42 * v),
        T = h < 0.463,
        R = detailed ? 0.025 * S : 0,
        C = 0.049 * sin(phase) * sin(2.97 * w) * y,
        E = z - v * R * y + C + y * 0.021 * sin(4 * w + phase + v),
        N =
          0.477 +
          (h - 0.477) * y +
          y * h * (A + 0.047 * P - 0.088 * M + 0.054 * V + 0.032 * sin(3 * w + phase)),
        O =
          m * y +
          y * (0.039 * sin(3 * v + phase) + 0.019 * sin(9 * v + 2 * w) + _) +
          (T ? -0.03 : 0.03) * y * cos(phase),
        X = (0.433 + 0.491 * h + 0.068 * P - 0.152 * M - 0.112 * S) * (0.683 + 0.317 * y);
      return [width * E, max(0.001, height * N), depth * O, X];
    };
  addGridSurface(matrix, swatch, outlineCount, ringCount, pillowPoint, (d, c) => uvFn(c, 1 - d), false, true);
  for (const d of [0, ringCount]) {
    const c = outline.map((f, p) => pillowPoint(p / outlineCount, d / ringCount, p, d));
    if (d === ringCount) c.reverse();
    addPolygonFan(
      matrix,
      swatch,
      c,
      c.map(([f, p, m]) => uvFn(0.5 + m / depth, 0.54 - (p * 0.92) / height)),
    );
  }
}
function addCushionVariant(matrix, kit, variant, phase, color = 15064529) {
  const materialName = variant < 3 ? "rag" : "fabricScan";
  addCushion(
    matrix,
    kit.use(materialName, color),
    0.323,
    0.126,
    0.211,
    phase,
    atlas2x2Uv([3, 2, 1, 2, 3][variant]),
    true,
  );
}
function addSodaCan(matrix, kit, posX, posY, posZ, yaw, labelIndex, lying = false) {
  const metalSwatch = kit.use("metal", 10327431),
    labelSwatch = kit.use("wrap", 15260612),
    canMatrix = composeMatrix(matrix, posX, posY + (lying ? 0.033 : 0), posZ, yaw, lying ? PI / 2 : 0),
    labelUv = insetAtlasRectUv(0.5 * (labelIndex % 2), 0.5 + 0.25 * floor(labelIndex / 2), 0.5, 0.25),
    radiusAt = (c, f) =>
      0.0324 -
      0.0129 * (gaussianBump(6 * f - 3.49) * gaussianBump(2.777 * sin(c * 0.5 - 0.319))) +
      0.00167 * sin(7 * c - 5 * f) * sin(PI * f);
  addGridSurface(
    canMatrix,
    labelSwatch,
    11,
    4,
    (c, f) => {
      const p = TAU * (c - 0.25),
        m = radiusAt(p, f);
      return [m * cos(p), 0.13 - 0.118 * f, -m * sin(p)];
    },
    labelUv,
    false,
    true,
  );
  addStockLathe(
    canMatrix,
    metalSwatch,
    [
      [0.028, 0.002],
      [0.0324, 0.012],
    ],
    10,
  );
  addStockLathe(
    canMatrix,
    metalSwatch,
    [
      [0.0324, 0.13],
      [0.028, 0.14],
      [0.028, 0.143],
    ],
    10,
  );
  addStockDisc(canMatrix, metalSwatch, 0, 0.142, 0, 0.028, 10);
  addStockDisc(canMatrix, kit.use("matte", 2366745), 0, 0.1426, 0.011, 0.008, 7);
  addStockBox(canMatrix, metalSwatch, 0, 0.1434, -0.004, 0.012, 0.002, 0.023, 0.24);
}
function addBottle(matrix, kit, posX, posY, posZ, yaw, variant = 0, lying = false) {
  const bodyRadius = variant === 2 ? 0.039 : 0.032,
    bodyHeight = [0.224, 0.251, 0.303][variant],
    bottleMatrix = composeMatrix(
      matrix,
      posX,
      posY + (lying ? bodyRadius : 0),
      posZ,
      yaw,
      lying ? PI / 2 : 0,
    ),
    glassSwatch = kit.use("gloss", [3743500, 2699544, 2240548][variant]);
  addStockLathe(
    bottleMatrix,
    glassSwatch,
    [
      [bodyRadius * 0.859, 0],
      [bodyRadius, 0.007],
      [bodyRadius, 0.57 * bodyHeight],
      [bodyRadius * 0.89, 0.64 * bodyHeight],
      [0.013, 0.718 * bodyHeight],
      [0.011, bodyHeight - 0.018],
      [0.014, bodyHeight - 0.014],
      [0.014, bodyHeight - 0.002],
      [0.011, bodyHeight],
    ],
    9,
  );
  addStockDisc(bottleMatrix, kit.use("matte", 1249293), 0, bodyHeight - 0.0012, 0, 0.0109, 8);
  const labelUv = atlas3x3Uv(variant === 2 ? 2 : 0);
  addGridSurface(
    bottleMatrix,
    kit.use("print", variant ? 14800824 : 15323820),
    6,
    1,
    (c, f) => {
      const p = (c - 0.5) * 3.664;
      return [(bodyRadius + 9e-4) * sin(p), bodyHeight * (0.556 - 0.372 * f), (bodyRadius + 9e-4) * cos(p)];
    },
    labelUv,
  );
  if (variant === 2)
    addStockLathe(
      bottleMatrix,
      kit.use("iron", 7615787),
      [
        [0.014, bodyHeight - 0.058],
        [0.014, bodyHeight - 0.017],
      ],
      9,
    );
}
function buildArmchair(kit) {
  const { use: useStock } = kit,
    chairMatrix = composeMatrix(IDENTITY_MATRIX, 2.098, 0, 2.112, -1.298),
    hideSwatch = useStock("hide", 13019793),
    fabricSwatch = useStock("fabric", 6833203),
    metalSwatch = useStock("metal", SQUAT_BRASS),
    liningSwatch = useStock("fabric", 7638673),
    roundedRectPoint = (u, b, d, c, f = 0) => {
      const p = min(3, floor(u * 4)),
        m = u * 4 - p,
        h = PI * 0.5 * (p + min(1, m * 1.33333)),
        g = (p === 0 || p === 3 ? 1 : -1) * (0.5 * b - c),
        y = (p < 2 ? 1 : -1) * (0.5 * d - c),
        k = max(0, 4 * m - 3),
        z = g * (p % 2 ? 1 : 1 - 2 * k),
        w = y * (p % 2 ? 1 - 2 * k : 1);
      return [z + (c - f) * cos(h), -w - (c - f) * sin(h)];
    };
  function buildCushionBlock(u, b, d) {
    const p = (g, y) => {
        const [k, z] = roundedRectPoint(g, 0.842, 0.511, 0.065, 0.016 * (1 - y) ** 3);
        return [k, y * b, z, 0.524 + 0.451 * y];
      },
      m = Array.from(
        {
          length: 16,
        },
        (g, y) => p(y / 16, 0),
      );
    addPolygonFan(
      u,
      hideSwatch,
      m.slice().reverse(),
      m.map(([g, y, k]) => atlas2x2Uv(1)(g + 0.5, k + 0.5)).reverse(),
    );
    addGridSurface(u, hideSwatch, 16, 5, p, (g, y) => atlas2x2Uv(1)(g, 0.786 - 0.623 * y), true, true);
    for (const g of [0.154, 0.949])
      addStockPathTube(
        u,
        fabricSwatch,
        Array.from(
          {
            length: 17,
          },
          (y, k) => p(k / 16, g),
        ),
        0.0052,
        5,
      );
    addGridSurface(
      u,
      fabricSwatch,
      16,
      1,
      (g, y) => {
        const [k, z] = roundedRectPoint(g, 0.842, 0.511, 0.065, y * 0.017);
        return [k, b, z];
      },
      tiledUv(2.47, 0.017),
      true,
      true,
    );
    addGridSurface(
      u,
      liningSwatch,
      16,
      1,
      (g, y) => {
        const [k, z] = roundedRectPoint(g, 0.842, 0.511, 0.065, 0.017);
        return [k, b - y * (b - 0.016), z, 1 - 0.46 * y];
      },
      tiledUv(2.47, 0.13),
      true,
      true,
    );
    const h = Array.from(
      {
        length: 16,
      },
      (g, y) => {
        const [k, z] = roundedRectPoint(y / 16, 0.842, 0.511, 0.065, 0.017);
        return [k, 0.016, z, 0.836];
      },
    );
    addPolygonFan(
      u,
      liningSwatch,
      h,
      h.map(([g, y, k]) => [g, k]),
    );
    for (const g of MIRROR_SIGNS)
      for (const y of MIRROR_SIGNS) {
        const k = g * 0.374,
          z = y * 0.218;
        addStockBox(u, metalSwatch, k, b * 0.118, z, 0.074, 0.024, 0.054, 0.271 * g * y);
        addStockCylinder(u, metalSwatch, k, b * 0.13, z, 0.013, 0.028, 7);
      }
    if (d) {
      const g = (y, k) => [
        (y - 0.5) * 0.719,
        0.024 + 0.074 * (1 - (2 * y - 1) ** 6) * k + 0.013 * k * sin(41 * y + 3 * k),
        0.223 - 0.212 * k - 0.037 * k * cos(7 * y),
        0.76 + 0.15 * sin(31 * y),
      ];
      addGridSurface(u, liningSwatch, 26, 9, g, tiledUv(0.85, 0.364));
      addStockPathTube(
        u,
        fabricSwatch,
        Array.from(
          {
            length: 27,
          },
          (y, k) => g(k / 26, 1),
        ),
        0.0055,
        4,
      );
      for (const [y, k, z, w] of [
        [-0.19, -0.064, -0.09, 0],
        [0.097, -0.061, 0.12, 3],
        [0.171, -0.028, -0.26, 5],
      ]) {
        const v = composeMatrix(u, y, 0.043 + 0.008 * w, k, z);
        addStockBox(v, useStock("paper", 12036746), 0, 0, 0, 0.194, 0.003, 0.218);
        addGridSurface(
          v,
          useStock(w === 3 ? "news" : "photo"),
          1,
          1,
          (S, A) => [(S - 0.5) * 0.179, 0.0023, (A - 0.5) * 0.198],
          atlas3x2Uv(w),
        );
      }
    }
  }
  buildCushionBlock(chairMatrix, 0.168, false);
  const backMatrix = composeMatrix(chairMatrix, 0, 0.412, -0.333, 0, 1.243);
  buildCushionBlock(backMatrix, 0.078, true);
  for (const u of MIRROR_SIGNS) {
    addStockBox(chairMatrix, metalSwatch, u * 0.289, 0.164, -0.247, 0.064, 0.043, 0.018);
    addStockBox(chairMatrix, metalSwatch, u * 0.244, 0.126, 0.252, 0.071, 0.061, 0.018);
    addStockBox(chairMatrix, useStock("iron", 9334856), u * 0.244, 0.133, 0.261, 0.038, 0.036, 0.009);
    for (const b of MIRROR_SIGNS)
      addStockBox(chairMatrix, metalSwatch, u * 0.244 + b * 0.023, 0.126, 0.263, 0.004, 0.006, 0.003);
    addStockPathTube(
      chairMatrix,
      fabricSwatch,
      [
        [u * 0.39, 0.152, -0.036],
        [u * 0.397, 0.243, -0.13],
        [u * 0.398, 0.384, -0.19],
      ],
      0.009,
      5,
    );
  }
  addStockSplineTube(
    chairMatrix,
    fabricSwatch,
    [
      [-0.119, 0.092, 0.259],
      [-0.107, 0.046, 0.319],
      [-0.064, 0.043, 0.347],
      [0.078, 0.045, 0.346],
      [0.114, 0.059, 0.322],
      [0.121, 0.092, 0.259],
    ],
    0.014,
    15,
    7,
  );
  for (const [u, [b, d, c, f, p]] of [
    [-0.18, 0.023, -0.108, -0.13, 0],
    [0.188, 0.02, 0.094, 0.267, 3],
    [-0.205, 0.017, 0.089, 0.42, 4],
    [0.178, 0.041, -0.115, 0.012, 4],
    [-0.167, 0.098, -0.04, 0.331, 2],
    [0.153, 0.108, 0.042, -0.16, 1],
  ].entries())
    addCushionVariant(composeMatrix(chairMatrix, b, d, c, f), kit, p, u * 1.44);
  addSquatDrapedCloth(
    composeMatrix(chairMatrix, -0.181, 0, 0.043, -0.196),
    useStock("rag", 14669759),
    [
      [-0.091, 0.204, -0.172],
      [0, 0.248, 0.019],
      [0.017, 0.204, 0.186],
      [0.008, 0.141, 0.242],
      [-0.018, 0.051, 0.281],
      [-0.009, 0.028, 0.394],
      [0.071, 0.019, 0.517],
      [0.136, 0.012, 0.682],
    ],
    0.354,
    atlas2x2Uv(2),
    4,
    22,
    32,
    useStock("fabric", 10064762),
  );
  addSquatDrapedCloth(
    composeMatrix(chairMatrix, 0.139, 0, 0.092, 0.211),
    useStock("rag", 13420713),
    [
      [0.021, 0.203, -0.093],
      [-0.018, 0.251, 0.037],
      [0.019, 0.211, 0.165],
      [0.036, 0.134, 0.211],
      [0.033, 0.048, 0.253],
      [0.089, 0.023, 0.371],
      [0.145, 0.012, 0.44],
    ],
    0.186,
    atlas2x2Uv(3),
    2.71,
    14,
    24,
  );
  for (const [u, [b, d, c]] of [
    [0.512, 0.123, -0.183],
    [0.57, 0.246, 0.197],
    [0.623, 0.231, 0.771],
    [-0.148, 0.863, 0.543],
  ].entries()) {
    const f = composeMatrix(chairMatrix, b, 0.002 + 0.003 * u, d, c);
    addStockBox(f, useStock("paper", 13747364), 0, 0, 0, 0.137, 0.0017, 0.099);
    addGridSurface(
      f,
      useStock("photo"),
      1,
      1,
      (p, m) => [0.124 * (p - 0.5), 0.0014, 0.086 * (m - 0.5)],
      atlas3x2Uv(u + 1),
    );
  }
  addStockWrinkledSheet(
    chairMatrix,
    useStock("news"),
    0.347,
    0.002,
    0.668,
    0.189,
    0.218,
    -0.223,
    atlas3x2Uv(4),
  );
  kit.block(chairMatrix, 0.881, 0.642, 0, -0.071);
}
function addDuffelBag(matrix, kit, phase, bagLength = 0.67, bagHeight = 0.334, bagDepth = 0.446) {
  const { use: useStock } = kit,
    canvasSwatch = useStock("canvas", 15254441),
    fabricSwatch = useStock("fabric", 12757636),
    threadSwatch = useStock("fabric", 5849135),
    lengthSegs = 42,
    girthSegs = 38,
    bagPoint = (c, f) => {
      const p = 2 * c - 1,
        m = 0.233 + 1.29 * gaussianBump(2.281 * p + 0.38) + 0.126 * sin(11 * c + phase),
        h = 0.144 + 0.516 * gaussianBump(2 * p - 0.237) - 0.093 * cos(11 * c),
        g = lerpNumber(m, TAU - h, f),
        y = sin(14 * c + 1.346 * cos(17 * f) + phase),
        k =
          (1 - 0.169 * p ** 6) *
          (0.492 + 0.037 * y + 0.018 * cos(26 * c + 8 * f) + 0.019 * sin(41 * f - 4 * c)),
        z = 0.516 + 0.043 * cos(4 * c - 3 * f),
        w = bagHeight * (z + (k + 0.071) * cos(g)),
        v = bagLength * (0.5 * p + 0.014 * sin(4 * g + 3 * c) * p),
        S = bagDepth * k * sin(g) + 0.02 * sin(5 * c + 0.621 * f),
        A = 0.629 + 0.316 * clampUnit((w * 4) / bagHeight) + 0.087 * y - 0.141 * gaussianBump(9 * c - 3.63);
      return [v, max(abs(p) > 0.93 ? 0.0063 : 0.0021, w), S, A];
    };
  addGridSurface(matrix, canvasSwatch, lengthSegs, girthSegs, bagPoint, atlas2x2Uv(3));
  for (const c of [0, 1]) {
    const f = Array.from(
      {
        length: lengthSegs + 1,
      },
      (S, A) => bagPoint(A / lengthSegs, c),
    );
    addStockPathTube(matrix, threadSwatch, f, 0.0057, 5);
    addGridSurface(
      matrix,
      fabricSwatch,
      lengthSegs,
      1,
      (S, A) => {
        const [M, V, P, _] = bagPoint(S, c);
        return [M, V + 0.004 + A * 0.009, P + 0.007 * A * (c ? 1 : -1), _];
      },
      tiledUv(0.691, 0.021),
    );
    for (let S = 0; S < 38; S++) {
      if (c === 0 && S > 8 && S < 19) continue;
      const A = (S + 0.45) / 38,
        [M, V, P] = bagPoint(A, c);
      addStockBox(
        matrix,
        useStock("metal", SQUAT_BRASS),
        M,
        V + 0.014,
        P + (c ? 0.007 : -0.007),
        0.009,
        0.004,
        0.004,
        0,
        0.393,
      );
    }
    const p = Array.from(
        {
          length: girthSegs + 1,
        },
        (S, A) => bagPoint(c, A / girthSegs),
      ),
      m = useStock("canvas", 12035469),
      h = c ? 1 : -1,
      g = [(c - 0.5) * bagLength, bagHeight * 0.477, 0],
      y = p[0].map((S, A) => (S + p.at(-1)[A]) * 0.5);
    y[1] += 0.008;
    p.push(y, p[0]);
    const k = (S, A, M) => {
        const V = 0.024 + 0.976 * A,
          [P, _, T, R] = p[M],
          C =
            0.019 * sin(PI * A) * (1 + 0.347 * sin(4 * TAU * S + phase)) -
            0.017 * gaussianBump(7 * S - 0.33) * A * (1 - A);
        return [lerpNumber(g[0], P, V) + h * C, lerpNumber(g[1], _, V), T * V, lerpNumber(0.841, R, V)];
      },
      z = ([S, A, M]) => atlas2x2Uv(3)(0.492 + M / (bagDepth * 1.17), 0.947 - A / (bagHeight * 1.27));
    addGridSurface(matrix, m, girthSegs + 2, 8, k, (S, A, M) => z(k(S, A, M)), !c, true);
    const w = p.slice(1).map((S, A) => k(A / (girthSegs + 2), 0, A));
    if (!c) w.reverse();
    addPolygonFan(matrix, m, w, w.map(z));
    addStockPathTube(matrix, threadSwatch, p, 0.0062, 5);
    const v = composeMatrix(matrix, h * bagLength * 0.524, bagHeight * 0.613, 0, 0, 0, h * 0.056);
    addStockBox(v, fabricSwatch, 0, 0, 0, 0.009, 0.085, 0.064);
    addStockRingTube(
      composeMatrix(v, 0, 0.056, 0, 0, 0, PI / 2),
      useStock("metal", SQUAT_BRASS),
      0,
      0,
      0,
      0.027,
      0.004,
      12,
      4,
    );
  }
  for (const c of [0.216, 0.789])
    addGridSurface(
      matrix,
      threadSwatch,
      3,
      girthSegs,
      (f, p) => {
        const [m, h, g, y] = bagPoint(c + 0.059 * (f - 0.5), p);
        return [m, h * 1.013, g * 1.028, y];
      },
      tiledUv(0.045, 0.943),
    );
  addStockSplineTube(
    matrix,
    threadSwatch,
    [
      bagPoint(0.216, 1),
      [-0.17, 0.392, -0.201],
      [-0.016, 0.366, -0.263],
      [0.126, 0.372, -0.211],
      bagPoint(0.789, 1),
    ],
    0.014,
    19,
    6,
  );
  addStockSplineTube(
    matrix,
    threadSwatch,
    [
      bagPoint(0.216, 0),
      [-0.176, 0.153, 0.244],
      [-0.071, 0.071, 0.285],
      [0.038, 0.081, 0.271],
      [0.188, 0.196, 0.222],
      bagPoint(0.789, 0),
    ],
    0.015,
    21,
    6,
  );
  for (let c = 0; c < 17; c++) {
    const f = bagPoint(0.25 + 0.011 * c, 0);
    addStockPathTube(
      matrix,
      c % 2 ? fabricSwatch : threadSwatch,
      [
        f,
        offsetPoint3(f, 0.008, -0.019, 0.015),
        offsetPoint3(f, 0.016 * sin(c), -0.041 - 0.022 * sin(13 * c), 0.024),
      ],
      0.0014,
      3,
    );
  }
  addCushionVariant(composeMatrix(matrix, -0.116, 0.122, 0.009, 0.251), kit, 3, phase);
  addCushionVariant(composeMatrix(matrix, 0.12, 0.17, -0.014, -0.156), kit, 1, phase + 1);
  addCushionVariant(composeMatrix(matrix, 0.067, 0.227, -0.038, -0.27), kit, 2, phase + 3);
}
function addBuntingGarland(matrix, kit, points, spacing, flagLength, phaseOffset) {
  const curve = new CatmullRomCurve3(points.map(arrayToVector3)),
    curveLength = curve.getLength(),
    flagCount = floor(curveLength / spacing),
    samplePoints = curve.getPoints(flagCount * 3).map((u) => u.toArray());
  addStockPathTube(matrix, kit.use("fabric", 9532502), samplePoints, 0.0067, 5);
  for (let u = 0; u < flagCount; u++) {
    if ((u + phaseOffset) % 9 === 3) continue;
    const along = (u + 0.492) / flagCount,
      position = curve.getPointAt(along),
      tangent = curve.getTangentAt(along),
      flagMatrix = composeMatrix(matrix, position.x, position.y, position.z),
      rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), tangent);
    flagMatrix.multiply(new Matrix4().makeRotationFromQuaternion(rotation));
    const flagColor = [13214323, 14140827, 9847596, 10766382, 4350042][(u + phaseOffset) % 5],
      halfWidth = spacing * 0.414;
    addStockLathe(
      flagMatrix,
      kit.use("paint", flagColor),
      [
        [0.006, -halfWidth, 0.58],
        [flagLength * 0.73, -halfWidth],
        [flagLength, -halfWidth * 0.66],
        [flagLength, halfWidth * 0.63],
        [flagLength * 0.78, halfWidth],
        [0.006, halfWidth, 0.57],
      ],
      9,
    );
    if (u % 3 === 0)
      addStockLathe(
        flagMatrix,
        kit.use("rust", 12558968),
        [
          [0.013, halfWidth - 0.005],
          [0.013, halfWidth + 0.006],
        ],
        7,
      );
  }
}
function addBook(matrix, kit, color, width, height, damaged = false) {
  const outline = [
    [-0.48, -0.5],
    [-0.151, -0.423],
    [0.117, -0.421],
    [0.454, -0.494],
    [0.499, -0.429],
    [0.5, 0.211],
    [0.471, 0.337],
    [0.359, 0.438],
    [0.187, 0.491],
    [0, 0.501],
    [-0.18, 0.489],
    [-0.347, 0.438],
    [-0.469, 0.331],
    [-0.495, 0.214],
  ];
  if (damaged)
    outline.splice(
      5,
      0,
      [0.493, -0.259],
      [0.4, -0.228],
      [0.46, -0.193],
      [0.329, -0.17],
      [0.478, -0.119],
      [0.425, -0.075],
      [0.5, -0.05],
    );
  const coverSwatch = kit.use("paint", color),
    pointCount = outline.length,
    outlineVertex = (u, b) => {
      const [d, c] = outline[u % pointCount],
        f = b === 1 || b === 2 ? 1 : 0.966;
      return [width * d * f, height * c * f, [0.019, 0.014, -0.014, -0.019][b], b < 2 ? 0.92 : 0.69];
    };
  for (const u of [0, 3])
    for (let b = 0; b < pointCount; b++) {
      const d = [[0, 0, u === 0 ? 0.019 : -0.019], outlineVertex(b, u), outlineVertex(b + 1, u)];
      if (u) d.reverse();
      addPolygonFan(
        matrix,
        coverSwatch,
        d,
        d.map(([c, f]) => [c, f]),
      );
    }
  addGridSurface(
    matrix,
    coverSwatch,
    pointCount,
    3,
    (u, b, d, c) => outlineVertex(d, c),
    tiledUv(width + height, 0.059),
    true,
  );
  for (const u of [0.037, 0.081])
    addStockQuad(
      matrix,
      kit.use("paper", 13220762),
      0,
      u,
      0.0196,
      width * 0.954,
      0.021,
      tiledUv(width, 0.04),
    );
}
function addSquatWoodenCrate(matrix, kit, width, depth, height, color, brokenSlat = false) {
  const slatSwatch = kit.use("wood", color),
    postSwatch = kit.use("wood", 9203789),
    halfWidth = width * 0.5,
    halfDepth = depth * 0.5;
  for (const b of MIRROR_SIGNS) {
    for (const d of MIRROR_SIGNS)
      addStockBox(
        matrix,
        postSwatch,
        b * (halfWidth - 0.036),
        height * 0.5,
        d * (halfDepth - 0.036),
        0.037,
        height,
        0.035,
      );
    for (let d = 0; d < 3; d++) {
      const c = height * (0.166 + 0.331 * d),
        f = brokenSlat && b === 1 && d === 2;
      addStockBox(matrix, slatSwatch, b * (halfWidth - 0.008), c, 0, 0.015, height * 0.28, depth - 0.041);
      if (!f) addStockBox(matrix, slatSwatch, 0, c, b * (halfDepth - 0.008), width, height * 0.282, 0.015);
      else
        for (const p of MIRROR_SIGNS) {
          const m = composeMatrix(
            matrix,
            p * (halfWidth - 0.015),
            c,
            b * (halfDepth - 0.008),
            0,
            0,
            p > 0 ? 0.236 : 0.038,
          );
          addStockBox(m, slatSwatch, -p * (0.259 * width), 0, 0, 0.487 * width, height * 0.284, 0.015);
          for (let h = 0; h < 5; h++)
            addStockBox(
              m,
              postSwatch,
              -p * width * (0.49 + 0.041 * cos(h * 13)),
              height * (h - 2) * 0.049,
              0,
              0.039 + 0.026 * sin(9 * h),
              0.007,
              0.014,
              0,
              0,
              0.17 * sin(h),
            );
        }
      for (const p of MIRROR_SIGNS)
        addStockBox(
          matrix,
          kit.use("iron", 6373683),
          p * (halfWidth - 0.029),
          c,
          b * halfDepth,
          0.009,
          0.009,
          0.004,
        );
    }
  }
  for (let b = 0; b < 4; b++)
    addStockBox(matrix, slatSwatch, 0, 0.009, depth * (b - 1.5) * 0.229, width - 0.045, 0.017, depth * 0.216);
}
function buildCrateAndDuffelCorner(kit) {
  const { use: useStock } = kit,
    duffelMatrix = composeMatrix(IDENTITY_MATRIX, -5.578, 0, 13.651, -0.162);
  addDuffelBag(duffelMatrix, kit, 0.627);
  kit.block(duffelMatrix, 0.692, 0.409);
  const blanketMatrix = composeMatrix(duffelMatrix, -0.139, 0, 0.027, 0.044);
  addSquatDrapedCloth(
    blanketMatrix,
    useStock("rag", 13416596),
    [
      [0.031, 0.315, -0.123],
      [-0.002, 0.277, -0.024],
      [-0.046, 0.224, 0.128],
      [-0.067, 0.181, 0.235],
      [-0.14, 0.063, 0.309],
      [-0.155, 0.017, 0.427],
      [-0.12, 0.013, 0.591],
    ],
    0.236,
    atlas2x2Uv(2),
    0.347,
    15,
    23,
    useStock("fabric", 8549976),
  );
  addBuntingGarland(
    duffelMatrix,
    kit,
    [
      [0.036, 0.353, -0.084],
      [0.204, 0.338, -0.097],
      [0.3, 0.292, 0.039],
      [0.346, 0.161, 0.128],
      [0.413, 0.059, 0.142],
      [0.574, 0.046, 0.112],
      [0.837, 0.044, 0.159],
      [1.054, 0.044, 0.117],
      [1.193, 0.044, -0.022],
      [1.203, 0.045, -0.265],
      [1.036, 0.045, -0.434],
      [0.867, 0.046, -0.571],
      [0.829, 0.044, -0.749],
    ],
    0.138,
    0.043,
    2,
  );
  const cordSwatch = useStock("fabric", 6965296);
  addStockSplineTube(
    duffelMatrix,
    cordSwatch,
    [
      [-0.331, 0.226, 0.003],
      [-0.379, 0.163, -0.081],
      [-0.425, 0.027, -0.088],
      [-0.541, 0.021, 0.021],
      [-0.52, 0.014, 0.151],
      [-0.399, 0.016, 0.261],
      [-0.307, 0.073, 0.331],
    ],
    0.009,
    31,
    5,
  );
  const crateMatrix = composeMatrix(IDENTITY_MATRIX, -8.187, 0, 13.417, 0.392);
  addSquatWoodenCrate(crateMatrix, kit, 0.724, 0.512, 0.347, 10253912, true);
  kit.block(crateMatrix, 0.711, 0.523);
  for (const [i, u, b, d, c] of [
    [-0.132, -0.097, 11096113, -0.139, 0.166],
    [0.133, -0.021, 14202739, -0.213, -0.238],
    [-0.077, 0.123, 4158840, 0.162, -0.24],
  ])
    addBook(composeMatrix(crateMatrix, i, 0.328, u, 0.063, d, c), kit, b, 0.311, 0.531, b === 4158840);
  addSquatDrapedCloth(
    composeMatrix(crateMatrix, 0.199, 0, 0.076, 0.147),
    useStock("rag", 15261646),
    [
      [0, 0.333, -0.011],
      [0, 0.404, 0.18],
      [0.019, 0.298, 0.257],
      [0.005, 0.047, 0.31],
      [-0.075, 0.012, 0.416],
      [-0.128, 0.01, 0.58],
    ],
    0.284,
    atlas2x2Uv(3),
    1.498,
    15,
    21,
  );
  const bookMatrix = composeMatrix(IDENTITY_MATRIX, -7.49, 0.024, 13.318, 0.46, -PI / 2);
  addBook(bookMatrix, kit, 14270339, 0.28, 0.489, true);
  addSodaCan(IDENTITY_MATRIX, kit, -7.751, 0, 13.915, 1.63, 2, true);
  addSodaCan(IDENTITY_MATRIX, kit, -7.391, 0, 13.662, 2.911, 3);
  const cushionMatrix = composeMatrix(IDENTITY_MATRIX, -3.434, 0, 13.139, -0.223);
  addCushion(cushionMatrix, useStock("hide", 9924946), 0.387, 0.17, 0.274, 1.71, atlas2x2Uv(1));
  const padMatrix = composeMatrix(cushionMatrix, 0.027, 0.134, 0.023, 0, 0.271);
  addStockBox(padMatrix, useStock("fabric", 5453349), 0, 0, 0.071, 0.263, 0.017, 0.147);
  addStockBox(cushionMatrix, useStock("metal", SQUAT_BRASS), 0.026, 0.091, 0.143, 0.041, 0.046, 0.006);
  addStockSplineTube(
    cushionMatrix,
    cordSwatch,
    [
      [-0.17, 0.097, 0],
      [-0.233, 0.024, -0.167],
      [-0.12, 0.011, -0.204],
      [0.184, 0.011, -0.17],
      [0.293, 0.012, 0.027],
      [0.353, 0.012, 0.142],
      [0.224, 0.013, 0.188],
      [0.169, 0.08, 0.056],
    ],
    0.008,
    27,
    5,
  );
  for (const [i, [u, b, d]] of [
    [0.171, 0.229, -0.185],
    [0.25, 0.236, -0.579],
    [0.273, 0.15, 0.247],
  ].entries()) {
    const c = composeMatrix(cushionMatrix, u, 0.0015 + 0.003 * i, b, d);
    addStockBox(c, useStock("paper", 14996136), 0, 0, 0, 0.148, 0.002, 0.111);
    addGridSurface(
      c,
      useStock("photo"),
      1,
      1,
      (f, p) => [(f - 0.5) * 0.134, 0.0017, (p - 0.5) * 0.091],
      atlas3x2Uv(i + 1),
    );
  }
}
function addBrokenPlank(matrix, kit, plankLength, thickness, width, color, seed) {
  const plankSwatch = kit.use("wood", color),
    endSwatch = kit.use("wood", 15255443),
    endOffsets = Array.from(
      {
        length: 11,
      },
      (u, b) => plankLength * 0.5 - 0.013 - 0.091 * abs(sin(b * 11 + seed)) ** 3,
    );
  for (const u of MIRROR_SIGNS) {
    addGridSurface(
      matrix,
      plankSwatch,
      1,
      10,
      (d, c, f, p) => [
        lerpNumber(-plankLength * 0.5, endOffsets[p], d),
        thickness * u * 0.5,
        width * (c - 0.5),
      ],
      tiledUv(plankLength, width, 0.53 * seed),
      u < 0,
    );
    const b = endOffsets[u === 1 ? 10 : 0] + plankLength * 0.5;
    addGridSurface(
      matrix,
      plankSwatch,
      1,
      1,
      (d, c) => [b * d - plankLength * 0.5, (0.5 - c) * thickness, width * u * 0.5],
      tiledUv(b, thickness),
      u < 0,
    );
  }
  addGridSurface(
    matrix,
    endSwatch,
    1,
    1,
    (u, b) => [-plankLength * 0.5, (0.5 - b) * thickness, width * (u - 0.5)],
    tiledUv(width, thickness),
  );
  addGridSurface(
    matrix,
    endSwatch,
    10,
    1,
    (u, b, d) => [endOffsets[d], (0.5 - b) * thickness, width * (u - 0.5)],
    tiledUv(width, thickness),
    true,
  );
  for (const u of [1, 4, 8])
    addStockBox(
      matrix,
      endSwatch,
      endOffsets[u] + 0.014,
      0,
      width * (u / 10 - 0.5),
      0.041 + 0.042 * abs(cos(u + seed)),
      0.007,
      0.006,
      0,
      0,
      0.178 * sin(u),
    );
}
function addSquatBucket(matrix, kit, radius, height, color, lying = false) {
  const { use: useStock } = kit,
    ironSwatch = useStock("iron", 10196095),
    rustSwatch = useStock("rust", 12554847),
    bucketMatrix = composeMatrix(matrix, 0, lying ? radius + 0.005 : 0, 0, 0, lying ? PI / 2 : 0);
  addStockLathe(
    bucketMatrix,
    ironSwatch,
    [
      [radius - 0.005, 0],
      [radius, 0.019],
      [radius, height - 0.014],
      [radius + 0.003, height - 0.007],
      [radius + 0.003, height],
      [radius - 0.005, height],
      [radius - 0.006, height * 0.517, 0.317],
      [radius - 0.006, 0.015, 0.243],
    ],
    16,
  );
  addStockDisc(bucketMatrix, ironSwatch, 0, 0, 0, radius - 0.005, 14, false);
  addStockDisc(bucketMatrix, useStock("paint", color), 0, height * 0.176, 0, radius - 0.0059, 16);
  addStockLathe(
    bucketMatrix,
    rustSwatch,
    [
      [radius + 0.001, height * 0.059],
      [radius + 0.001, height * 0.102],
    ],
    16,
  );
  addStockLathe(
    bucketMatrix,
    useStock("paint", color),
    [
      [radius + 0.001, height * 0.483],
      [radius + 0.001, height * 0.628],
    ],
    16,
  );
  const labelMatrix = composeMatrix(bucketMatrix, 0, height * 0.341, 0);
  addGridSurface(
    labelMatrix,
    useStock("news", 12692610),
    6,
    1,
    (d, c) => {
      const f = 1.42 * (d - 0.5);
      return [(radius + 0.003) * sin(f), height * (0.12 - 0.25 * c), (radius + 0.003) * cos(f)];
    },
    atlas3x2Uv(1),
  );
  const handlePoints = [];
  for (let d = 0; d <= 12; d++) {
    const c = (PI * d) / 12;
    handlePoints.push([
      (radius + 0.011) * cos(c),
      height * 0.747 - 0.712 * radius * sin(c),
      (lying ? -1 : 1) * radius * 1.151 * sin(c),
    ]);
  }
  addStockPathTube(bucketMatrix, rustSwatch, handlePoints, 0.004, 5);
  for (let d = 0; d < 7; d++) {
    const c = 0.43 * d - 0.813,
      f = height * (0.123 + 0.312 * abs(sin(9 * d + radius * 71)));
    addGridSurface(
      bucketMatrix,
      useStock("paper", color),
      1,
      3,
      (p, m) => {
        const h = c + 0.093 * (p - 0.5) * (1 - 0.751 * m) + 0.019 * sin(m * 7 + d);
        return [(radius + 0.0037) * sin(h), height - f * m, (radius + 0.0037) * cos(h)];
      },
      tiledUv(0.011, f),
    );
  }
}
function addBrokenGlazedDoor(matrix, kit, width, height, cols, rows) {
  const { use: useStock } = kit,
    frameSwatch = useStock("paint", 7376001),
    trimSwatch = useStock("wood", 13217409);
  for (const d of MIRROR_SIGNS) {
    addStockBox(matrix, frameSwatch, (width - 0.071) * 0.5 * d, 0, 0, 0.072, height, 0.079);
    addStockBox(matrix, frameSwatch, 0, (height - 0.079) * 0.5 * d, 0, width - 0.141, 0.078, 0.079);
    addStockBox(matrix, trimSwatch, (width - 0.129) * 0.5 * d, 0, 0.039, 0.011, height - 0.119, 0.014);
  }
  const cellWidth = (width - 0.14) / cols,
    cellHeight = (height - 0.152) / rows;
  for (let d = 1; d < rows; d++)
    addStockBox(matrix, frameSwatch, 0, cellHeight * (d - 0.5 * rows), 0, width - 0.142, 0.032, 0.048);
  for (let d = 1; d < cols; d++) {
    const c = cellWidth * (d - 0.5 * cols);
    if (d === 1) {
      addStockBox(matrix, frameSwatch, c, -cellHeight * 0.5, 0, 0.031, height - 0.156 - cellHeight, 0.043);
      addStockBox(
        matrix,
        trimSwatch,
        c + 0.039,
        0.5 * (height - cellHeight) - 0.018,
        0.006,
        0.02,
        cellHeight * 0.764,
        0.032,
        0,
        0,
        -0.224,
      );
    } else addStockBox(matrix, frameSwatch, c, 0, 0, 0.03, height - 0.156, 0.047);
  }
  const random = kit.rng(9172);
  for (let d = 0; d < rows; d++)
    for (let c = 0; c < cols; c++) {
      if (d === rows - 1 && c === 0) continue;
      const f = composeMatrix(
        matrix,
        cellWidth * (c - (cols - 1) / 2),
        cellHeight * (d - (rows - 1) / 2),
        0.006,
      );
      if (c === cols - 1 && d === 0) {
        addStockQuad(
          f,
          useStock("glass", 8227971),
          0,
          0,
          0,
          cellWidth - 0.014,
          cellHeight - 0.014,
          tiledUv(cellWidth, cellHeight),
        );
        continue;
      }
      const p = cellWidth * 0.496,
        m = cellHeight * 0.496;
      for (const h of MIRROR_SIGNS) {
        const g = p * h,
          y = m * h,
          k = [g, y - (0.067 + 0.458 * random()) * cellHeight * h, 0],
          z = [g - (0.227 + 0.334 * random()) * cellWidth * h, y, 0],
          w = [k, [g - 0.057 * h, y - 0.131 * h, 0.002], [g - 0.121 * h, y - 0.058 * h, 0], z];
        for (let v = 0; v < 3; v++) {
          const S = [[g, y, 0], w[v], w[v + 1]];
          addPolygonFan(
            f,
            useStock("glass", 9873305),
            S,
            S.map(([A, M]) => [A, M]),
          );
        }
        addStockPathTube(f, useStock("metal", 9608851), w, 0.0019, 4);
      }
    }
  for (const d of MIRROR_SIGNS) {
    const c = composeMatrix(matrix, -width * 0.5, height * 0.321 * d, 0.035);
    addStockBox(c, useStock("iron", 9602146), 0.023, 0, 0, 0.075, 0.119, 0.009);
    addStockCylinder(c, useStock("rust", SQUAT_RUST), -0.013, 0, 0.007, 0.013, 0.126, 7);
  }
}
function buildMakeshiftKitchen(kit) {
  const { use: useStock } = kit,
    rootMatrix = composeMatrix(IDENTITY_MATRIX, 4.412, 0, 13.928, -PI / 2),
    tableHeight = 0.718,
    tableTilt = -0.212,
    tableMatrix = composeMatrix(rootMatrix, 0, tableHeight, 0, 0, 0, tableTilt),
    rustSwatch = useStock("rust", 9860177),
    woodSwatch = useStock("wood", 8741440);
  for (let h = 0; h < 6; h++) {
    const g = composeMatrix(tableMatrix, 0.014 * sin(7 * h), 0, 0.136 * (h - 2.5));
    if (h === 4 || h === 5)
      addBrokenPlank(g, kit, h === 4 ? 2.505 : 2.328, 0.064, 0.131, SQUAT_EARTH_TONES[h], h);
    else addStockBox(g, useStock("wood", SQUAT_EARTH_TONES[h]), 0, 0, 0, 2.489, 0.064, 0.131);
    for (const y of MIRROR_SIGNS) addStockCylinder(g, rustSwatch, y * 1.034, 0.033, 0, 0.008, 0.004, 7);
  }
  for (const h of MIRROR_SIGNS) {
    const g = h * 1.047;
    for (const y of MIRROR_SIGNS) {
      const k = y * 0.311,
        z = (tableHeight + (g + 0.047) * sin(tableTilt)) / cos(tableTilt) - 0.034;
      if (h > 0 && y > 0) {
        const w = composeMatrix(tableMatrix, g, -0.156, k, 0, 0, -PI * 0.5);
        addBrokenPlank(w, kit, 0.274, 0.087, 0.094, 7755072, 3.8);
        continue;
      }
      addStockBox(tableMatrix, woodSwatch, g, -0.034 - z * 0.5, k, 0.094, z, 0.095);
      addStockBox(tableMatrix, rustSwatch, g, -0.009 - z, k, 0.104, 0.047, 0.104);
      addStockBox(tableMatrix, useStock("iron", SQUAT_IRON), g, -0.154, k + y * 0.049, 0.055, 0.18, 0.009);
    }
    addStockBox(tableMatrix, woodSwatch, g, -0.148, 0, 0.07, 0.131, 0.699);
    addStockBox(tableMatrix, woodSwatch, 0, -0.102, h * 0.323, 2.091, 0.119, 0.071);
    addStockBox(tableMatrix, rustSwatch, g, -0.144, 0.362, 0.084, 0.093, 0.017);
    addStockBox(tableMatrix, useStock("iron", 6511430), g, -0.129, 0.373, 0.025, 0.024, 0.016);
  }
  addStockBox(tableMatrix, woodSwatch, 0, -0.354, -0.312, 2.087, 0.071, 0.061);
  const boardMatrix = composeMatrix(rootMatrix, 1.031, 0.057, 0.581, 0.76);
  addBrokenPlank(boardMatrix, kit, 0.338, 0.11, 0.082, 9333061, 0.78);
  for (const [h, [g, y]] of [
    [-0.66, 0.653],
    [0.02, 0.413],
  ].entries()) {
    const k = composeMatrix(tableMatrix, g, -0.224, y);
    addStockBox(k, woodSwatch, 0, -0.067, -0.218, 0.593, 0.018, 0.461);
    for (const z of MIRROR_SIGNS) addStockBox(k, woodSwatch, 0.285 * z, 0, -0.226, 0.022, 0.129, 0.444);
    addStockBox(k, useStock("paint", 8560262), 0, 0, 0, 0.623, 0.153, 0.031);
    addStockPathTube(
      k,
      rustSwatch,
      [
        [-0.089, 0, 0.014],
        [-0.086, 0, 0.073],
        [0.091, 0, 0.073],
        [0.09, 0, 0.014],
      ],
      0.011,
      6,
    );
    if (h === 0)
      for (let z = 0; z < 7; z++)
        addStockWrinkledSheet(
          k,
          useStock("news"),
          0.036 * sin(z),
          -0.042 + z * 0.013,
          -0.156,
          0.375,
          0.214,
          0.073 * z - 0.22,
          atlas3x2Uv(z % 3),
          0.007,
        );
  }
  const crateMatrix = composeMatrix(rootMatrix, 0.726, 0.002, 0.121, 0.093);
  addSquatWoodenCrate(crateMatrix, kit, 0.599, 0.514, 0.368, 11373157);
  const slabMatrix = composeMatrix(rootMatrix, 0.734, 0.421, 0.084, 0.084, 0, tableTilt);
  addStockBox(slabMatrix, woodSwatch, 0, 0, 0, 0.502, 0.076, 0.552);
  const bucketMatrix = composeMatrix(tableMatrix, 0.53, 0.034, -0.157, -0.418);
  addSquatBucket(bucketMatrix, kit, 0.128, 0.213, 4222304);
  addSquatBucket(composeMatrix(tableMatrix, 0.861, 0.035, 0.114, 0.427), kit, 0.091, 0.178, 11248232);
  addSquatBucket(composeMatrix(tableMatrix, 0.024, 0.036, 0.023, 1.572), kit, 0.084, 0.156, 9322282, true);
  const shelfMatrix = composeMatrix(tableMatrix, -0.603, 0.078, 0.072, 0.077);
  addBrokenPlank(shelfMatrix, kit, 1.146, 0.089, 0.147, 10984067, 0.471);
  addBrokenPlank(
    composeMatrix(tableMatrix, -0.557, 0.151, 0.087, -0.281),
    kit,
    1.047,
    0.063,
    0.071,
    9731425,
    1.7,
  );
  const stoveMatrix = composeMatrix(tableMatrix, -0.824, 0.036, 0.315),
    stoveSwatch = useStock("paint", 5469045);
  addStockCylinder(stoveMatrix, rustSwatch, 0, 0.018, 0, 0.136, 0.036, 12);
  addStockCylinder(stoveMatrix, stoveSwatch, 0, 0.052, 0, 0.104, 0.043, 12);
  for (const h of MIRROR_SIGNS) {
    addStockBox(stoveMatrix, stoveSwatch, 0, 0.136, 0.057 + h * 0.093, 0.152, 0.153, 0.077);
    addStockBox(stoveMatrix, useStock("iron", SQUAT_IRON), 0, 0.212, 0.057 + h * 0.093, 0.17, 0.041, 0.086);
  }
  addStockBox(stoveMatrix, stoveSwatch, 0, 0.094, 0.133, 0.105, 0.067, 0.384);
  const pipeMatrix = composeMatrix(stoveMatrix, 0, 0.099, 0.311, 0, PI / 2);
  addStockCylinder(pipeMatrix, rustSwatch, 0, 0, 0, 0.027, 0.154, 12);
  addStockCylinder(pipeMatrix, useStock("iron", SQUAT_IRON), 0, 0.057, 0, 0.04, 0.043, 12);
  addStockPathTube(
    stoveMatrix,
    useStock("metal", 9667689),
    [
      [0.029, 0.184, 0.372],
      [-0.084, -0.141, 0.372],
    ],
    0.009,
    7,
  );
  const doorMatrix = composeGroundedMatrix(
    rootMatrix,
    0.218,
    -0.731,
    1.531,
    2.037,
    0.08,
    0.077,
    -0.164,
    -0.026,
  );
  addBrokenGlazedDoor(doorMatrix, kit, 1.531, 2.037, 3, 4);
  for (let h = 0; h < 6; h++) {
    const g = 1.304 + 0.142 * h,
      y = composeGroundedMatrix(
        rootMatrix,
        0.981 + 0.086 * h,
        -0.488 + 0.052 * h,
        0.094,
        g,
        0.072,
        0.025,
        -0.271,
        0.084 * (h - 2),
      );
    addStockBox(y, useStock("wood", SQUAT_EARTH_TONES[h]), 0, 0, 0, 0.094, g, 0.072);
  }
  addStockSplineTube(
    rootMatrix,
    useStock("plastic", 7617574),
    [
      [-0.482, 0.661, 0.571],
      [-0.516, 0.514, 0.739],
      [-0.416, 0.059, 0.854],
      [-0.379, 0.017, 1.076],
      [-0.66, 0.018, 1.269],
      [-0.811, 0.018, 1.122],
      [-0.659, 0.016, 0.944],
      [-0.411, 0.038, 1.163],
      [-0.203, 0.021, 1.428],
      [0.097, 0.017, 1.372],
      [0.278, 0.018, 1.272],
      [0.337, 0.017, 1.517],
      [0.534, 0.018, 1.573],
      [0.861, 0.021, 1.287],
      [1.121, 0.019, 1.39],
    ],
    0.009,
    52,
    5,
  );
  addSquatBucket(composeMatrix(rootMatrix, -0.049, 0, 0.809, 0.831), kit, 0.144, 0.247, 5796967);
  addSquatBucket(composeMatrix(rootMatrix, 0.341, 0, 0.704, 0.097), kit, 0.134, 0.26, 13416596, true);
  addStockRingTube(rootMatrix, rustSwatch, 0.071, 0.011, 1.108, 0.131, 0.008, 18, 5);
  addStockDisc(rootMatrix, useStock("paint", 5993320), 0.071, 0.009, 1.108, 0.131, 18);
  addBrokenPlank(
    composeMatrix(rootMatrix, -0.31, 0.044, 0.427, 0.186),
    kit,
    1.317,
    0.086,
    0.102,
    12032623,
    0.2,
  );
  addBrokenPlank(
    composeMatrix(rootMatrix, -0.358, 0.117, 0.448, -0.388, 0.013),
    kit,
    1.173,
    0.063,
    0.168,
    11113327,
    3.67,
  );
  addSquatDrapedCloth(
    composeMatrix(rootMatrix, 0.838, 0, 0.103, -0.301),
    useStock("rag", 12037514),
    [
      [-0.024, 0.642, -0.276],
      [0.044, 0.627, -0.063],
      [0.139, 0.592, 0.244],
      [0.08, 0.444, 0.327],
      [0.027, 0.23, 0.382],
      [0.09, 0.043, 0.423],
      [0.052, 0.011, 0.688],
    ],
    0.381,
    atlas2x2Uv(1),
    5.24,
    17,
    25,
  );
}
function addSquatRubbleChunk(matrix, swatch, width, height, depth, random) {
  const basePoints = [];
  for (let u = 0; u < 5; u++) {
    const b = (TAU * (u + random() * 0.329)) / 5;
    basePoints.push([
      width * (0.421 + 0.144 * random()) * cos(b),
      0,
      depth * (0.437 + 0.172 * random()) * sin(b),
      0.581,
    ]);
  }
  const topPoints = basePoints.map(([u, b, d]) => [
      0.76 * u + 0.052 * width,
      height * (0.42 + 0.59 * random()),
      d * 0.761 + 0.02 * depth,
      0.914,
    ]),
    uvOffsetU = random(),
    uvOffsetV = random();
  addPolygonFan(
    matrix,
    swatch,
    topPoints.slice().reverse(),
    topPoints.map(([u, b, d]) => [u + uvOffsetU, d + uvOffsetV]).reverse(),
  );
  for (let u = 0; u < basePoints.length; u++) {
    const b = (u + 1) % basePoints.length;
    addPolygonFan(
      matrix,
      swatch,
      [basePoints[u], topPoints[u], topPoints[b], basePoints[b]],
      [
        [uvOffsetU, uvOffsetV],
        [uvOffsetU, uvOffsetV + height],
        [uvOffsetU + width, uvOffsetV + height],
        [uvOffsetU + width, uvOffsetV],
      ],
    );
  }
}
function buildRagBundle(parent, ctx, phase, spilled) {
  const ragMat = ctx.use("rag", 13745043),
    segments = 34,
    bundlePoint = (r, i) => {
      const u = TAU * r,
        b = sin(5 * u + 3.156 * i + phase),
        d = 1 - 0.554 * (2 * i - 1) ** 6,
        c = gaussianBump(18 * (i - 0.32 - 0.123 * sin(u * 2 + phase))),
        f = d * (1 + 0.063 * b + 0.049 * sin(u * 7 - i * 14 + phase) * cos(u * 3 + 9 * i) - 0.066 * c),
        p = spilled ? 0.113 * max(0, i - 0.624) * sin(u * 6 + phase) : 0.008 * cos(6 * u + phase),
        m = (i - 0.5) * 0.665 + p * i ** 4,
        h = clampUnit(0.632 + 0.357 * cos(u)),
        g = 0.112 + f * 0.116 * cos(u) + 0.012 * sin(u * 3 + phase + i * 18) + 0.009 * b;
      return [m, max(0.002, g), f * 0.191 * sin(u) + 0.014 * b, 0.543 + 0.422 * h + 0.068 * b - 0.145 * c];
    };
  addGridSurface(parent, ragMat, segments, 17, bundlePoint, atlas2x2Uv(0), true, true);
  const fabricMat = ctx.use("fabric", 12756098);
  for (const r of [0, 1]) {
    const i = Array.from(
      {
        length: segments + 1,
      },
      (u, b) => bundlePoint(b / segments, r),
    );
    if (!r || !spilled) {
      const u = [(r - 0.5) * 0.665, 0.116, 0];
      for (let b = 0; b < segments; b++) {
        const d = [u, i[b], i[b + 1]];
        addPolygonFan(
          parent,
          fabricMat,
          d,
          d.map(([c, f, p]) => [p + 0.18, f]),
        );
      }
    } else
      for (let u = 0; u < segments; u += 3) {
        const [b, d, c] = i[u];
        addStockPathTube(
          parent,
          fabricMat,
          [
            [b, d, c],
            [b + 0.017, d - 0.006, c + 0.008],
            [b + 0.04, max(0.007, d - 0.03), c],
          ],
          0.0024,
          4,
        );
      }
    addStockPathTube(parent, fabricMat, i, 0.0036, 4);
  }
  if (spilled) {
    const r = ctx.rng(231 + phase * 31);
    for (let i = 0; i < 21; i++) {
      const u = r(),
        b = 0.299 + u * u * 0.503,
        d = (r() - 0.5) * (0.193 + 0.283 * u);
      addSquatRubbleChunk(
        composeMatrix(parent, b, 0, d, r() * TAU),
        ctx.use("concrete", 13415316),
        0.032 + 0.121 * (1 - u),
        0.122 * (1 - u) ** 2 + 0.017,
        0.032 + 0.113 * (1 - u),
        r,
      );
    }
  }
}
function addWheelbarrowScene(ctx) {
  const { use: useMat } = ctx,
    rng = ctx.rng(571),
    barrow = composeMatrix(IDENTITY_MATRIX, 3.319, 0, 11.311, -0.189);
  ctx.block(barrow, 0.748, 1.779, 0, -0.013);
  const rustMat = useMat("rust", 12296584),
    fabricMat = useMat("fabric", 3616554),
    wheel = composeMatrix(barrow, 0, 0.218, -0.688, 0, 0, PI / 2);
  addStockCylinder(wheel, useMat("iron", 9861208), 0, 0, 0, 0.024, 0.313, 10);
  const tyreMat = useMat("matte", 2959653);
  addStockLathe(
    wheel,
    tyreMat,
    [
      [0.139, -0.04],
      [0.189, -0.056],
      [0.213, -0.034],
      [0.216, 0.026],
      [0.19, 0.055],
      [0.14, 0.043],
      [0.139, -0.04],
    ],
    23,
  );
  for (let f = 0; f < 22; f++) {
    const p = (TAU * f) / 22,
      m = composeMatrix(wheel, 0.214 * cos(p), 0, -0.214 * sin(p), p);
    addStockBox(m, fabricMat, 0, 0, 0, 0.007, 0.063, 0.017, 0, 0.351);
  }
  addStockCylinder(wheel, useMat("paint", 12094295), 0, 0, 0, 0.145, 0.081, 19);
  addStockCylinder(wheel, rustMat, 0, 0, 0, 0.076, 0.098, 15);
  addStockCylinder(wheel, useMat("iron", SQUAT_IRON), 0, 0, 0, 0.037, 0.113, 8);
  for (const f of MIRROR_SIGNS) {
    addStockPathTube(
      barrow,
      rustMat,
      [
        [f * 0.092, 0.218, -0.722],
        [f * 0.114, 0.231, -0.566],
        [f * 0.212, 0.318, -0.257],
        [f * 0.254, 0.371, 0.188],
        [f * 0.294, 0.499, 0.672],
        [f * 0.317, 0.582, 1.038],
      ],
      0.022,
      8,
    );
    addStockPathTube(
      barrow,
      fabricMat,
      [
        [f * 0.302, 0.549, 0.854],
        [f * 0.317, 0.582, 1.038],
        [f * 0.318, 0.585, 1.056],
      ],
      0.028,
      9,
    );
    addStockPathTube(
      barrow,
      rustMat,
      [
        [f * 0.209, 0.314, -0.223],
        [f * 0.243, 0.025, 0.237],
        [f * 0.249, 0.017, 0.302],
        [f * 0.256, 0.041, 0.356],
        [f * 0.254, 0.388, 0.396],
      ],
      0.015,
      6,
    );
    addStockBox(barrow, rustMat, f * 0.249, 0.006, 0.283, 0.064, 0.012, 0.196);
    addStockPathTube(
      barrow,
      rustMat,
      [
        [f * 0.115, 0.22, -0.663],
        [f * 0.242, 0.494, -0.587],
      ],
      0.013,
      7,
    );
    for (let p = 0; p < 6; p++) {
      const m = (TAU * p) / 6;
      addStockCylinder(
        wheel,
        useMat("metal", SQUAT_IRON),
        0.053 * sin(m),
        f * 0.053,
        0.052 * cos(m),
        0.007,
        0.014,
        6,
      );
    }
  }
  addStockPathTube(
    barrow,
    rustMat,
    [
      [-0.243, 0.146, 0.11],
      [0.243, 0.146, 0.11],
    ],
    0.015,
    6,
  );
  const trayPoint = (f, p) => {
    const m = TAU * f,
      h = Math.sign(cos(m)) * abs(cos(m)) ** 0.578,
      g = Math.sign(sin(m)) * abs(sin(m)) ** 0.574,
      y = 0.049 * gaussianBump(7 * (m - 2.74)) * p,
      k = 0.318 + 0.321 * p - 0.031 * g + 0.007 * sin(4 * m),
      z = 0.077 * gaussianBump(4 * (m - 2.75)) + 0.043 * gaussianBump(6 * (m - 5.327));
    return [
      (lerpNumber(0.194, 0.367, p) - y) * h,
      k - z * p ** 4,
      0.05 + g * lerpNumber(0.339, 0.584, p),
      0.47 + 0.498 * p + 0.034 * sin(17 * m),
    ];
  };
  addGridSurface(barrow, useMat("enamel", 6328704), 27, 6, trayPoint, tiledUv(3.13, 0.446), false, true);
  const trayRimPoints = Array.from(
    {
      length: 28,
    },
    (f, p) => trayPoint(p / 27, 1),
  );
  addStockPathTube(barrow, rustMat, trayRimPoints, 0.012, 6);
  const trayFloorPoints = Array.from(
    {
      length: 27,
    },
    (f, p) => trayPoint(p / 27, 0),
  );
  addPolygonFan(
    barrow,
    useMat("iron", 6714729),
    trayFloorPoints,
    trayFloorPoints.map(([f, p, m]) => [f, m]),
  );
  const dirtMat = useMat("dirt", 12297864),
    dirtSurface = (f, p) => {
      const m = trayPoint(f, 0.631),
        h = 0.023 + (1 - p) * 0.954;
      return [
        h * m[0],
        0.614 - 0.109 * h * h + 0.046 * sin(13 * f + 2 * p) * h,
        0.052 + (m[2] - 0.052) * h,
        0.597 + 0.42 * p,
      ];
    };
  addGridSurface(
    barrow,
    dirtMat,
    27,
    6,
    dirtSurface,
    (f, p) => {
      const [m, , h] = dirtSurface(f, p);
      return [m, h];
    },
    false,
    true,
  );
  const dirtRimPoints = Array.from(
    {
      length: 27,
    },
    (f, p) => dirtSurface(p / 27, 1),
  ).reverse();
  addPolygonFan(
    barrow,
    dirtMat,
    dirtRimPoints,
    dirtRimPoints.map(([f, p, m]) => [f, m]),
  );
  for (let f = 0; f < 55; f++) {
    const p = rng(),
      m = rng() * TAU,
      h = 0.265 * p * cos(m),
      g = 0.422 * p * sin(m),
      y = 0.563 - 0.096 * p * p,
      k = composeMatrix(barrow, h, y, g + 0.05, m),
      z = useMat(f % 3 ? "concrete" : "brick", SQUAT_EARTH_TONES[f % 6]);
    addSquatRubbleChunk(k, z, 0.078 + 0.16 * rng(), 0.053 + 0.131 * rng(), 0.061 + 0.157 * rng(), rng);
  }
  addBrokenPlank(
    composeMatrix(barrow, -0.065, 0.704, -0.154, 0.858, 0.216, -0.131),
    ctx,
    0.774,
    0.051,
    0.101,
    11372380,
    4.14,
  );
  addBrokenPlank(
    composeMatrix(barrow, 0.054, 0.732, 0.048, -1.088, -0.131, 0.077),
    ctx,
    0.693,
    0.044,
    0.093,
    9532502,
    10,
  );
  addSquatDrapedCloth(
    composeMatrix(barrow, -0.188, 0, 0.145, -PI / 2),
    useMat("rag", 12032386),
    [
      [-0.073, 0.712, -0.256],
      [-0.031, 0.733, -0.066],
      [0.02, 0.704, 0.127],
      [0.015, 0.602, 0.223],
      [0.012, 0.471, 0.231],
      [0.084, 0.316, 0.257],
    ],
    0.281,
    atlas2x2Uv(2),
    7.36,
    13,
    16,
    useMat("fabric", 9798509),
  );
  buildRagBundle(composeMatrix(IDENTITY_MATRIX, 3.976, 0, 10.802, 0.66), ctx, 3, false);
  buildRagBundle(composeMatrix(IDENTITY_MATRIX, 4.521, 0, 11.219, -0.441), ctx, 1, false);
  buildRagBundle(composeMatrix(IDENTITY_MATRIX, 4.205, 0.139, 10.984, -0.822), ctx, 2, false);
  buildRagBundle(composeMatrix(IDENTITY_MATRIX, 2.921, 0, 9.713, 2.807), ctx, 9, true);
  addSquatBucket(composeMatrix(IDENTITY_MATRIX, 3.204, 0, 9.271, -1.263), ctx, 0.113, 0.161, 12286798, true);
  for (let f = 0; f < 5; f++) {
    const p = composeGroundedMatrix(
      barrow,
      0.983 + 0.053 * f,
      -0.41 + 0.214 * f,
      0.682,
      0.157,
      0.073,
      0.267 * f,
      0.047,
      0.16,
    );
    addStockBox(p, useMat("wood", SQUAT_EARTH_TONES[f]), 0, 0, 0, 0.682, 0.157, 0.073);
  }
}
function addBedFrameScene(ctx) {
  const { use: useMat } = ctx,
    rng = ctx.rng(63038),
    bed = composeMatrix(IDENTITY_MATRIX, -6.887, 0, 16.584, PI + 0.05),
    enamelMat = useMat("enamel", 15263191),
    rustMat = useMat("rust", SQUAT_RUST),
    fabricMat = useMat("fabric", 12759947),
    darkFabricMat = useMat("fabric", 7430981),
    halfWidth = 1.458,
    headHeight = 1.121;
  ctx.block(bed, 3.012, 0.817, 0, -0.331);
  const frameHeightAt = (y) => headHeight - 0.163 * y - 0.083 * gaussianBump(7 * y - 4.9),
    frameCurvePoint = (y) => [halfWidth * (2 * y - 1), frameHeightAt(y), 0.012 * sin(8 * y)];
  addStockPathTube(
    bed,
    enamelMat,
    Array.from(
      {
        length: 21,
      },
      (y, k) => frameCurvePoint(k / 20),
    ),
    0.044,
    10,
  );
  addStockPathTube(
    bed,
    rustMat,
    [
      [-halfWidth, 0.067, -0.69],
      [0.51, 0.068, -0.679],
      [halfWidth, 0.07, -0.669],
    ],
    0.028,
    9,
  );
  for (const y of MIRROR_SIGNS) {
    const k = y * halfWidth,
      z = frameHeightAt((y + 1) / 2);
    addStockPathTube(
      bed,
      enamelMat,
      [
        [k, 0.045, 0],
        [k, 0.183, 0.017],
        [k, z + 0.026, 0],
      ],
      0.045,
      11,
    );
    addStockCylinder(bed, rustMat, k, 0.069, 0, 0.062, 0.1, 10);
    addStockCylinder(bed, rustMat, k, z, 0, 0.051, 0.113, 10);
    addStockCylinder(bed, useMat("paint", 9520429), k, 0.226, 0.016, 0.047, 0.096, 10);
    addStockCylinder(bed, useMat("paint", 9520429), k, 0.376, 0.013, 0.047, 0.063, 10);
    addStockPathTube(
      bed,
      rustMat,
      [
        [k, 0.067, 0],
        [k, 0.067, -0.66],
        [k, z - 0.087, 0],
      ],
      0.029,
      9,
    );
    addStockPathTube(
      bed,
      rustMat,
      [
        [k, 0.069, -0.686],
        [k, 0.543, -0.589],
        [k, z, -0.217],
        [k, z, 0],
      ],
      0.017,
      8,
    );
    for (const v of [0, -0.675]) {
      addStockBox(bed, rustMat, k, 0.018, v, 0.189, 0.031, 0.169);
      for (const S of MIRROR_SIGNS)
        addStockCylinder(bed, useMat("iron", SQUAT_IRON), k + S * 0.073, 0.041, v, 0.011, 0.024, 6);
    }
    const w = (v, S) => {
      const A = 1 - (v * 0.44 + 0.48 * v * v);
      return [k + 0.051 * y * sin(PI * S) * sin(v * PI), 0.076 + S * (z - 0.094) * A, -0.67 * v];
    };
    for (let v = 1; v < 6; v++) {
      if (!(y < 0 && v === 4)) {
        addStockPathTube(
          bed,
          fabricMat,
          Array.from(
            {
              length: 7,
            },
            (S, A) => w(v / 6, A / 6),
          ),
          0.0045,
          4,
        );
        addStockPathTube(
          bed,
          fabricMat,
          Array.from(
            {
              length: 7,
            },
            (S, A) => w(A / 6, v / 6),
          ),
          0.0045,
          4,
        );
      }
    }
  }
  const gridCols = 24,
    gridRows = 9,
    springGrid = Array.from(
      {
        length: gridCols + 1,
      },
      (y, k) =>
        Array.from(
          {
            length: gridRows + 1,
          },
          (z, w) => {
            const v = k / gridCols,
              S = w / gridRows,
              A = sin(S * PI),
              M = sin(PI * v),
              V = gaussianBump(5.1 * v - 1.566) * gaussianBump(2.51 * S - 1.61),
              P = frameHeightAt(v) - 0.06;
            return [
              halfWidth * (2 * v - 1) + A * M * (0.046 * sin(8 * v + 5 * S) + 0.024 * (rng() - 0.5)),
              max(0.029, 0.073 + P * S - 0.163 * A * V - 0.079 * M * A + 0.019 * A * (rng() - 0.5)),
              -0.666 * (1 - S) - 0.218 * A - 0.083 * M * A + 0.121 * V * A + 0.029 * A * (rng() - 0.5),
            ];
          },
        ),
    ),
    isSpringCell = (y, k) =>
      (y - 7.5) ** 2 * 0.112 + (k - 6) ** 2 * 0.188 > 1.18 && !(y > 16 && y < 21 && k === 1);
  for (const y of [false, true])
    for (let k = 1; k < (y ? gridCols : gridRows); k++) {
      const z = y ? gridRows : gridCols;
      let w = [];
      const v = () => {
        if (w.length > 1) addStockPathTube(bed, k % 7 ? fabricMat : darkFabricMat, w, 0.00425, 4);
        w = [];
      };
      for (let S = 0; S <= z; S++) {
        const [A, M] = y ? [k, S] : [S, k];
        if (isSpringCell(A, M)) w.push(springGrid[A][M]);
        else {
          if (w.length > 1) {
            const V = w.at(-1),
              P = min(V[1] - 0.011, 0.058 + 0.142 * rng());
            w.push(offsetPoint3(V, -0.021, -0.45 * P, 0.034), offsetPoint3(V, 0.018, -P, 0.071));
          }
          v();
        }
      }
      v();
    }
  addSquatDrapedCloth(
    composeMatrix(bed, -0.897, 0, 0),
    useMat("rag", 15324590),
    [
      [-0.09, 0.801, -0.286],
      [-0.016, 1.083, -0.091],
      [0, 1.173, 0.005],
      [0.009, 1.087, 0.097],
      [0.03, 0.681, 0.094],
      [0.044, 0.356, 0.108],
      [0.012, 0.247, 0.165],
    ],
    0.437,
    atlas2x2Uv(2),
    9.416,
    18,
    24,
    fabricMat,
  );
  for (const [y, k, z, w, v] of [
    [0.612, -0.389, 0.118, 0.911, 0.514],
    [0.284, 0.279, 0.117, 0.556, 0.321],
    [-1.473, 0.568, 0.116, 0.967, -0.634],
    [2.091, 0.403, 0.118, 0.71, 2.185],
  ])
    buildCushion(composeMatrix(bed, y, 0, k, v), ctx, z, w);
  const crate = composeMatrix(bed, 0.834, 0, 0.012, 0.311);
  addSquatWoodenCrate(crate, ctx, 0.621, 0.471, 0.314, 9600093, true);
  ctx.block(crate, 0.62, 0.472);
  for (let y = 0; y < 5; y++) {
    const k = y % 3;
    buildCushion(
      composeMatrix(crate, (k - 1) * 0.178, 0.019 + 0.145 * floor(y / 3), y > 2 ? 0.052 : -0.048, y * 1.713),
      ctx,
      0.101,
      0.946,
    );
  }
  const coilGroup = composeMatrix(bed, 0.119, 0, -0.025),
    coilPoints = Array.from(
      {
        length: 64,
      },
      (y, k) => {
        const z = k / 63,
          w = z * TAU * 3.272;
        return [
          -0.53 - 0.36 * cos(w) + 0.082 * z,
          0.009 + 0.019 * z + 0.017 * abs(sin(w + z * 5)),
          0.193 * sin(w) + 0.028,
        ];
      },
    );
  addStockPathTube(coilGroup, darkFabricMat, coilPoints, 0.009, 5);
}
function buildCushion(parent, ctx, radius, squash) {
  const cushionPoint = (a, l) => {
    const x = TAU * a,
      r = (l - 0.5) * 3.065,
      i = gaussianBump(3.41 * (a - 0.671)) * gaussianBump(6 * l - 4.156),
      u = radius * (1 - (1 - squash) * 1.201 * i) * (1 + 0.026 * cos(6 * x) * cos(r)),
      b = 0.0023 + radius * squash * (1 + sin(r)) - 0.169 * radius * i;
    return [u * cos(r) * cos(x), b, -u * cos(r) * sin(x), 0.413 + 0.56 * l - 0.153 * i];
  };
  addGridSurface(parent, ctx.use("paint", 13084228), 14, 9, cushionPoint, tiledUv(0.7, 0.369), true, true);
  for (const a of [0.071, 0.455, 0.782]) {
    const l = Array.from(
      {
        length: 10,
      },
      (x, r) => cushionPoint(a + 0.11 * sin(r * 0.631), r / 9),
    );
    addStockPathTube(parent, ctx.use("fabric", 4470304), l, 0.0022, 3);
  }
  addStockDisc(parent, ctx.use("fabric", 6506023), 0, 0.0023 + radius * squash * 2, 0, radius * 0.073, 7);
}
function buildDeckchair(parent, ctx, variant) {
  const { use: useMat } = ctx,
    woodMat = useMat("wood", SQUAT_EARTH_TONES[(variant + 2) % 6]),
    rustMat = useMat("rust", SQUAT_RUST),
    legSegments = [
      [
        [0, 0, -0.409],
        [0, 0.625, 0.371],
      ],
      [
        [0, 0, 0.382],
        [0, 0.663, -0.271],
      ],
    ];
  for (const u of MIRROR_SIGNS) {
    const b = u * 0.314;
    for (const [c, [f, p]] of legSegments.entries()) {
      const m = p[1] - f[1],
        h = p[2] - f[2];
      addStockBox(
        parent,
        woodMat,
        b + u * c * 0.033,
        0.329,
        (f[2] + p[2]) * 0.5,
        0.034,
        hypot(m, h),
        0.046,
        0,
        Math.atan2(h, m),
      );
    }
    addStockBox(parent, woodMat, b, 0.68, -0.303, 0.042, 1.271, 0.048, 0, -0.348);
    addStockBox(parent, woodMat, b, 0.663, 0.011, 0.054, 0.03, 0.644, 0, 0.058);
    const d = composeMatrix(parent, b, 0.342, 0.011, 0, 0, PI / 2);
    addStockCylinder(d, rustMat, 0, 0, 0, 0.025, 0.113, 9);
    for (const c of [-0.24, 0.249])
      addStockCylinder(parent, rustMat, b, 0.685 - 0.056 * c, c, 0.007, 0.012, 6);
  }
  for (const u of [-0.274, 0.28]) addStockBox(parent, woodMat, 0, 0.448, u, 0.653, 0.062, 0.047);
  for (const u of [0.688, 1.267])
    addStockBox(parent, woodMat, 0, u, -0.302 - 0.364 * (u - 0.68), 0.66, 0.047, 0.038);
  const slingMat = useMat("rag", variant === 0 ? 12696488 : 10333866),
    slingCurve = new CatmullRomCurve3(
      [
        [0, 1.231, -0.48],
        [0, 1.12, -0.401],
        [0, 0.713, -0.224],
        [0, 0.464, -0.213],
        [0, 0.429, -0.029],
        [0, 0.471, 0.291],
        [0, 0.376, 0.32],
      ].map(arrayToVector3),
    ),
    slingPoint = (u, b) => {
      const d = slingCurve.getPointAt(b),
        c = slingCurve.getTangentAt(b),
        p = (0.075 * (1 - (2 * u - 1) ** 2) + 0.015 * sin(23 * u + 3 * b)) * sin(b * PI);
      return [0.602 * (u - 0.5), d.y - c.z * p, d.z + c.y * p, 0.763 + 0.121 * sin(23 * u)];
    };
  addGridSurface(parent, slingMat, 18, 19, slingPoint, atlas2x2Uv(variant === 0 ? 2 : 1));
  for (const u of [0, 1])
    addStockPathTube(
      parent,
      useMat("fabric", 9663055),
      Array.from(
        {
          length: 20,
        },
        (b, d) => slingPoint(u, d / 19),
      ),
      0.004,
      4,
    );
}
function buildGroundedProp(parent, ctx, buildFn, baseY = 0) {
  const prevCounts = new Map();
  for (const batch of ctx.bank.values()) prevCounts.set(batch, batch.pos.length);
  buildFn(parent);
  let minY = 1 / 0;
  for (const batch of ctx.bank.values())
    for (let vertexIndex = (prevCounts.get(batch) ?? 0) + 1; vertexIndex < batch.pos.length; vertexIndex += 3)
      minY = min(minY, batch.pos[vertexIndex]);
  for (const batch of ctx.bank.values())
    for (let vertexIndex = (prevCounts.get(batch) ?? 0) + 1; vertexIndex < batch.pos.length; vertexIndex += 3)
      batch.pos[vertexIndex] += baseY - minY;
}
function buildRolledTowel(parent, mat, uvFn, radius, length, phase) {
  const rollPoint = (x, sideSign) => {
    const i = TAU * x,
      u = gaussianBump(17 * (x - 0.502 - 0.031 * sin(sideSign * 4 + phase))),
      b = 0.036 * cos(i * 3 + phase) + 0.019 * sin(5 * i + phase + 5 * sideSign),
      d = 1 - 0.094 * (2 * sideSign - 1) ** 6,
      c = radius * d * (1 + b - 0.031 * u),
      f = 0.031 * sin(i * 3 + phase + 1.6 * sideSign) + 0.014 * cos(i * 7 - sideSign * 4);
    return [
      c * cos(i),
      length * (sideSign - 0.5 + f * (2 * sideSign - 1) ** 6),
      -c * sin(i),
      0.866 + b - 0.128 * u,
    ];
  };
  addGridSurface(parent, mat, 22, 9, rollPoint, uvFn, true, true);
  for (const x of [0, 1]) {
    const sideSign = 2 * x - 1;
    addGridSurface(
      parent,
      mat,
      46,
      2,
      (i, u) => {
        const b = 2.633 * (i - 1),
          [d, c, f, p] = rollPoint(b - floor(b), x),
          m = 0.079 + 0.946 * i - 0.332 * min(0.965, i * 2.57 + 0.137) * u;
        return [
          m * d,
          c + sideSign * radius * (0.117 * sin(u * PI) - 0.211 * (1 - i)),
          m * f,
          p * (0.397 + 0.556 * i - 0.121 * u),
        ];
      },
      (i, u) => uvFn(i, 0.03 + 0.908 * x + 0.031 * u),
    );
  }
}
function addDeckchairCorner(ctx) {
  const deckchairA = composeMatrix(IDENTITY_MATRIX, -3.716, 0, 16.492, -0.183, 0, PI / 2 - 0.117);
  buildGroundedProp(deckchairA, ctx, (a) => buildDeckchair(a, ctx, 0), 0.004);
  ctx.block(composeMatrix(IDENTITY_MATRIX, -4.417, 0, 16.391, -0.183), 1.248, 0.895);
  const deckchairB = composeMatrix(IDENTITY_MATRIX, -2.671, 0, 16.736, -2.678, 0.12, -0.033);
  buildGroundedProp(deckchairB, ctx, (a) => buildDeckchair(a, ctx, 1), 0.072);
  ctx.block(deckchairB, 0.722, 0.867, 0, -0.046);
  const crate = composeMatrix(IDENTITY_MATRIX, -1.288, 0, 16.872, 2.741);
  addSquatWoodenCrate(crate, ctx, 0.761, 0.472, 0.368, 11309676, true);
  ctx.block(crate, 0.738, 0.468);
  for (let a = 0; a < 4; a++) {
    const l = 0.157 * sin(7 * a) + 0.287,
      x = composeMatrix(
        crate,
        -0.246 + a * 0.153,
        0.204,
        -0.061 + 0.071 * sin(4 * a),
        l,
        PI / 2 + 0.102 * sin(a),
      );
    buildRolledTowel(
      x,
      ctx.use("fabric", SQUAT_UPHOLSTERY_TONES[a]),
      tiledUv(0.47, 0.322),
      0.076,
      0.316,
      a * 2.015,
    );
  }
  addSquatDrapedCloth(
    composeMatrix(crate, 0.156, 0, 0.015, 0.1),
    ctx.use("fabricScan", 12038293),
    [
      [0, 0.252, -0.092],
      [0.024, 0.328, 0.055],
      [0.019, 0.411, 0.212],
      [0, 0.293, 0.311],
      [0.006, 0.082, 0.351],
      [0.061, 0.014, 0.426],
    ],
    0.321,
    atlas2x2Uv(2),
    34,
    11,
    17,
  );
  const ragSpot = composeMatrix(IDENTITY_MATRIX, -12.226, 0, 15.736, -0.853);
  addSquatDrapedCloth(
    ragSpot,
    ctx.use("rag", 12430548),
    [
      [0, 0.039, -0.237],
      [0, 0.114, -0.143],
      [0.054, 0.159, -0.03],
      [0.115, 0.074, 0.11],
      [0.014, 0.042, 0.213],
      [-0.056, 0.017, 0.278],
    ],
    0.409,
    atlas2x2Uv(3),
    2.71,
    14,
    18,
  );
  addBottle(ragSpot, ctx, 0.379, 0.0012, 0.118, 1.264, 1, true);
  addBottle(ragSpot, ctx, 0.295, 0, 0.279, 0.736, 0);
  addStockWrinkledSheet(ragSpot, ctx.use("news"), 0.391, 0.001, -0.118, 0.218, 0.314, 0.717, atlas3x2Uv(0));
}
function addSunLoungerScene(ctx) {
  const { use: useMat } = ctx,
    rng = ctx.rng(397045),
    lounger = composeMatrix(IDENTITY_MATRIX, 4.598, 0, -12.909, -1.34),
    enamelMat = useMat("enamel", 12833740),
    rustMat = useMat("rust", 12028769),
    ironMat = useMat("iron", SQUAT_IRON),
    halfLength = 0.844,
    halfWidth = 0.386;
  ctx.block(lounger, 1.759, 0.885, 0, 0.033);
  addStockBox(lounger, rustMat, 0, 0.17, 0, 1.764, 0.039, 0.791);
  for (const p of MIRROR_SIGNS) {
    for (const h of MIRROR_SIGNS) {
      const g = p * halfLength,
        y = h * halfWidth;
      addStockPathTube(
        lounger,
        enamelMat,
        [
          [g, 0.164, y],
          [g, 0.891, y],
          [g * (p < 0 ? 0.98 : 1), 1.031, y - 0.009],
        ],
        0.018,
        8,
      );
      addStockBox(lounger, ironMat, g * 0.939, 0.137, y * 0.871, 0.115, 0.039, 0.084);
      const k = composeMatrix(lounger, g * 0.939, 0.064, y * 0.871, rng() * 1.34 - 0.82, 0, PI / 2);
      addStockLathe(
        k,
        useMat("matte", 2959653),
        [
          [0.029, -0.021],
          [0.055, -0.021],
          [0.064, -0.015],
          [0.064, 0.015],
          [0.055, 0.021],
          [0.029, 0.021],
        ],
        10,
      );
      addStockCylinder(k, rustMat, 0, 0, 0, 0.034, 0.057, 9);
      addStockCylinder(k, ironMat, 0, 0, 0, 0.012, 0.079, 6);
    }
    const m = p * halfLength;
    for (const h of [0.191, 1.016])
      addStockBox(lounger, enamelMat, m, h, 0, 0.034, 0.031, halfWidth * 2 + 0.024);
    for (let h = 1; h < 9; h++) {
      const g = halfWidth * (h / 4 - 1),
        y = 0.194 + h * 0.091;
      addStockPathTube(
        lounger,
        rustMat,
        [
          [m, 0.191, g],
          [m + 0.017 * p, 0.692, g],
          [m, 1.016, g],
        ],
        0.0048,
        4,
      );
      addStockPathTube(
        lounger,
        rustMat,
        [
          [m, y, -halfWidth],
          [m + p * 0.011, y, halfWidth],
        ],
        0.0046,
        4,
      );
    }
    addStockPathTube(
      lounger,
      enamelMat,
      [
        [m, 0.739, -halfWidth],
        [m, 0.935, -0.441],
        [m, 1.244, -0.436],
        [m, 1.297, -0.394],
        [m, 1.296, 0.413],
        [m, 1.237, 0.45],
        [m, 0.964, halfWidth],
      ],
      0.016,
      7,
    );
    if (p > 0)
      addStockPathTube(
        lounger,
        useMat("matte", SQUAT_DARK_MATTE),
        [
          [m, 1.297, -0.256],
          [m, 1.297, 0.254],
        ],
        0.023,
        8,
      );
  }
  for (const p of [0.192, 0.521, 1.012])
    addStockBox(lounger, enamelMat, 0, p, -halfWidth, 1.736, 0.032, 0.031);
  for (let p = 1; p < 13; p++) {
    const m = halfLength * (p / 6.5 - 1);
    addStockPathTube(
      lounger,
      rustMat,
      [
        [m, 0.168, -halfWidth],
        [m, 1.019, -halfWidth],
      ],
      0.005,
      4,
    );
  }
  const backPoint = (p, m) => {
    const h = gaussianBump(3.2 * (p - 0.719)) * m;
    return [
      halfLength * (2 * p - 1) + 0.031 * sin(11 * p + 3 * m) * h,
      0.19 + 0.816 * m - 0.511 * h + 0.044 * sin(7 * p) * m,
      halfWidth + 0.381 * h * m + 0.015 * sin(8 * p),
    ];
  };
  for (let p = 0; p <= 8; p++) {
    const m = Array.from(
      {
        length: 13,
      },
      (h, g) => backPoint(g / 12, p / 8),
    );
    addStockPathTube(lounger, p === 8 ? enamelMat : rustMat, m, p === 8 ? 0.014 : 0.0048, p === 8 ? 7 : 4);
  }
  for (let p = 1; p < 17; p++) {
    const m = Array.from(
      {
        length: 5,
      },
      (h, g) => backPoint(p / 17, g * 0.25),
    );
    if (p === 12 || p === 13) m[4] = offsetPoint3(m[3], 0.043, -0.021, 0.067);
    addStockPathTube(lounger, rustMat, m, 0.0048, 4);
  }
  for (let p = 0; p < 3; p++) {
    const m = composeMatrix(
        lounger,
        -0.693 + p * 0.096,
        0.192,
        -0.209 + p * 0.038,
        0.016,
        -0.072 + 0.054 * p,
        0.091 + 0.046 * p,
      ),
      h = [1.824, 2.104, 1.573][p];
    addStockCylinder(m, ironMat, 0, h * 0.5, 0, 0.019, h, 8);
    addStockCylinder(m, rustMat, 0, h - 0.065, 0, 0.024, 0.143, 8);
    if (p === 1)
      addStockSplineTube(
        m,
        rustMat,
        [
          [0, h, 0],
          [0.03, h + 0.099, 0],
          [0.115, h + 0.144, 0.008],
          [0.229, h + 0.116, 0.031],
          [0.266, h + 0.013, 0.031],
        ],
        0.013,
        9,
      );
    else {
      addStockBox(m, useMat("paint", SQUAT_UPHOLSTERY_TONES[p + 1]), 0, h, 0, 0.069, 0.061, 0.398);
      for (let g = 0; g < 15; g++)
        addStockBox(
          m,
          useMat("fabric", SQUAT_EARTH_TONES[g % 6]),
          0,
          h + 0.062,
          (g - 7) * 0.025,
          0.049,
          0.079 + 0.012 * rng(),
          0.023,
          0,
          0.08 * sin(g),
        );
    }
  }
  const noodleColors = [11358269, 12752710, 4484709, 12420178, 7970977, 10043692];
  for (let p = 0; p < 6; p++) {
    const m = -0.397 + 0.148 * p,
      h = -0.268 + 0.048 * (p % 3),
      g = 1.582 + 0.293 * cos(14 * p),
      y = (p - 2.37) * 0.073,
      k = [
        [m, 0.192, h],
        [m + y * 0.42, 0.786, h - 0.02],
        [m + y, 1.181, h + 0.045],
        [m + y * 1.78, g, 0.118 + 0.154 * cos(p * 2)],
      ],
      z = useMat("paint", noodleColors[p]);
    addStockSplineTube(lounger, z, k, 0.051, 11, 8);
    const w = arrayToVector3(k.at(-1)),
      v = w
        .clone()
        .sub(arrayToVector3(k.at(-2)))
        .normalize(),
      S = composeMatrix(lounger, w.x, w.y, w.z).multiply(
        new Matrix4().makeRotationFromQuaternion(
          new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v),
        ),
      );
    addStockLathe(
      S,
      z,
      [
        [0.051, -0.02],
        [0.051, 0.004],
        [0.044, 0.009],
        [0.015, 0.009],
        [0.013, -0.024, 0.134],
      ],
      9,
    );
    addStockDisc(S, useMat("matte", SQUAT_DARK_MATTE), 0, -0.021, 0, 0.014, 9);
  }
  for (let p = 0; p < 6; p++) {
    const m = composeMatrix(
      lounger,
      -0.604 + 0.19 * (p % 2) + 0.378 * floor(p / 2),
      0,
      0.03 + 0.129 * (p % 2),
      -0.079,
      0.277 + 0.17 * (p % 2),
      0.139 - 0.059 * p,
    );
    buildGroundedProp(m, ctx, (h) => addBook(h, ctx, noodleColors[p], 0.307, 0.512, p === 5), 0.1895);
  }
  buildCushion(composeMatrix(lounger, 0.612, 0.192, 0.173, 0.679), ctx, 0.119, 0.861);
  buildCushion(composeMatrix(lounger, 0.432, 0.192, 0.026, 1.293), ctx, 0.121, 0.576);
  addSquatDrapedCloth(
    composeMatrix(lounger, 0.427, 0, 0.016, 0.034),
    useMat("rag", 12099966),
    [
      [-0.026, 0.651, -0.232],
      [0, 0.721, 0.084],
      [0.034, 0.698, 0.372],
      [0.044, 0.579, 0.678],
      [0.019, 0.47, 0.797],
      [-0.086, 0.164, 0.811],
      [-0.059, 0.046, 0.875],
      [-0.017, 0.009, 1.14],
    ],
    0.505,
    atlas2x2Uv(2),
    14.734,
    17,
    24,
    useMat("fabric", 12097893),
  );
  for (let p = 0; p < 3; p++) {
    const m = composeMatrix(
      lounger,
      -0.728 + 0.21 * p,
      0,
      0.742 + 0.057 * p,
      0.68 + 0.64 * p,
      PI / 2 + (p === 0 ? 0 : 0.081),
      -0.021 * p,
    );
    buildGroundedProp(
      m,
      ctx,
      (h) => addBook(h, ctx, noodleColors[p + 1], 0.317, 0.518, p === 1),
      [0, 0.016, 0.035][p],
    );
  }
  const ropeGroup = composeMatrix(lounger, -0.389, 0, 1.221, 0.367);
  addBuntingGarland(
    ropeGroup,
    ctx,
    [
      [-0.871, 0.052, -0.323],
      [-0.569, 0.054, -0.193],
      [-0.42, 0.053, -0.011],
      [-0.126, 0.054, -0.047],
      [0.242, 0.052, 0.044],
      [0.585, 0.052, -0.042],
      [0.716, 0.053, -0.219],
      [0.601, 0.052, -0.418],
    ],
    0.148,
    0.048,
    2,
  );
  const ropePoints = Array.from(
    {
      length: 66,
    },
    (p, m) => {
      const h = m / 65,
        g = TAU * h * 3.271;
      return [
        0.556 - 0.346 * cos(g) + 0.082 * h,
        0.009 + 0.019 * h + 0.017 * abs(sin(g + h * 5)),
        0.193 * sin(g) + 0.312,
      ];
    },
  );
  addStockPathTube(ropeGroup, useMat("fabric", 11568724), ropePoints, 0.009, 5);
  const tubeGroup = composeMatrix(lounger, 0.907, 0.052, 0.294, 0.817),
    tubePath = [
      [0, 0, -0.464],
      [0.118, 0, -0.204],
      [0.242, 0, -0.049],
      [0.366, 0, 0.164],
      [0.556, 0, 0.581],
    ];
  addStockSplineTube(tubeGroup, useMat("paint", 11955014), tubePath, 0.052, 15, 8);
  buildCushion(composeMatrix(lounger, 1.342, 0, 0.468, 1.268), ctx, 0.119, 0.473);
}
function buildSpeakerCabinet(parent, ctx, damaged) {
  const { use: useMat } = ctx,
    woodMat = useMat("wood", 8937793),
    fabricMat = useMat("fabric", 3222563),
    ironMat = useMat("iron", 12234644),
    matteMat = useMat("matte", 2696736);
  addStockBox(parent, fabricMat, 0, 0, -0.019, 0.418, 0.756, 0.305);
  for (const r of MIRROR_SIGNS) {
    addStockBox(parent, woodMat, r * 0.218, 0, 0, 0.022, 0.791, 0.366);
    addStockBox(parent, woodMat, 0, r * 0.385, 0, 0.421, 0.022, 0.366);
    addStockBox(parent, useMat("wood", 12290905), r * 0.219, 0, 0.183, 0.022, 0.787, 0.005);
  }
  for (const [r, [i, u, b]] of [
    [0.013, -0.156, 0.168],
    [-0.045, 0.158, 0.087],
    [0.114, 0.246, 0.049],
  ].entries()) {
    const d = composeMatrix(parent, i, u, 0.164, 0, PI / 2);
    addStockLathe(
      d,
      ironMat,
      [
        [b, -0.017],
        [b, 0.005],
        [b * 0.961, 0.011],
        [b * 0.881, 0.011],
        [b * 0.816, -0.003],
      ],
      16,
    );
    addStockLathe(
      d,
      matteMat,
      [
        [b * 0.848, -0.005],
        [b * 0.781, 0.015],
        [b * 0.674, 0.009],
        [b * 0.623, -0.004],
      ],
      16,
    );
    const c = useMat("fabric", r === 1 ? 5392185 : 4274990),
      f = damaged && r === 0;
    addGridSurface(
      d,
      c,
      14,
      3,
      (m, h) => {
        const g = (f ? 0.393 + 0.811 * m : m) * TAU,
          y = f ? 0.026 * cos(h * 12) * (gaussianBump(m * 24) + gaussianBump(24 * m - 24)) : 0,
          k = b * (0.651 - 0.406 * h) + y;
        return [cos(g) * k, -0.003 - 0.021 * h + y, -sin(g) * k, 1 - 0.42 * h];
      },
      tiledUv(0.358, 0.095),
      true,
    );
    addStockDisc(d, useMat("matte", 1512463), 0, -0.025, 0, b * 0.806, 15);
    addStockLathe(
      d,
      matteMat,
      [
        [b * 0.264, -0.013],
        [b * 0.246, 0.006],
        [b * 0.161, 0.015],
        [b * 0.061, 0.024],
      ],
      10,
    );
    addStockDisc(d, matteMat, 0, 0.024, 0, b * 0.062, 10);
    if (r === 0)
      for (let m = 0; m < 8; m++) {
        const h = (TAU * m) / 8;
        addStockCylinder(
          d,
          useMat("rust", SQUAT_RUST),
          0.925 * b * cos(h),
          0.012,
          0.925 * b * sin(h),
          0.004,
          0.004,
          5,
        );
      }
  }
  addStockBox(parent, useMat("iron", SQUAT_BRASS), 0.079, 0.316, 0.159, 0.124, 0.026, 0.004);
  for (let r = 0; r < 5; r++)
    addStockBox(parent, matteMat, 0.05 + r * 0.013, 0.316, 0.161, 0.008, 0.017, 0.002, 0, 0, 0.29);
  if (damaged) {
    addStockSplineTube(
      parent,
      useMat("metal", 10185030),
      [
        [0.074, -0.068, 0.15],
        [0.114, -0.142, 0.232],
        [0.058, -0.214, 0.196],
        [0.176, -0.266, 0.276],
        [0.195, -0.232, 0.274],
      ],
      0.0033,
      10,
    );
    addStockBox(parent, woodMat, -0.059, 0.014, -0.183, 0.339, 0.735, 0.019, 0, 0.075, 0.011);
  }
}
function buildVinylRecord(parent, ctx, labelColor, grooveBands) {
  const glossMat = ctx.use("gloss", 2170910);
  addStockLathe(
    parent,
    glossMat,
    [
      [0.15, 0],
      [0.15, 0.003],
      [0.135, 0.002],
      [0.051, 0.002],
    ],
    18,
  );
  for (let l = 0; l < grooveBands; l++) {
    const x = 0.061 + (0.075 * l) / grooveBands;
    addStockLathe(
      parent,
      ctx.use("plastic", 2959654),
      [
        [x + 0.002, 0.0028],
        [x, 0.0028],
      ],
      19,
    );
  }
  addStockLathe(
    parent,
    ctx.use("paper", labelColor),
    [
      [0.051, 0.003],
      [0.044, 0.0031],
      [0.006, 0.0031],
    ],
    17,
  );
  addStockDisc(parent, ctx.use("matte", 2301460), 0, 0.003, 0, 0.006, 7);
  const paperMat = ctx.use("paper", 5846586);
  for (let l = 0; l < 3; l++)
    addStockBox(parent, paperMat, 0, 0.0033, -0.033 + l * 0.005, 0.027 + 0.01 * sin(l * 1.71), 4e-4, 0.002);
}
function buildTurntable(parent, ctx) {
  const { use: useMat } = ctx,
    metalMat = useMat("metal", 12627342),
    plasticMat = useMat("plastic", SQUAT_DARK_MATTE);
  addStockBox(parent, useMat("wood", 10188632), 0, 0.049, 0, 0.472, 0.093, 0.37);
  addStockBox(parent, plasticMat, 0, 0.105, 0, 0.47, 0.019, 0.369);
  addStockCylinder(parent, metalMat, -0.053, 0.118, 0, 0.157, 0.021, 19);
  addStockCylinder(parent, plasticMat, -0.053, 0.128, 0, 0.154, 0.009, 19);
  addStockCylinder(parent, metalMat, -0.053, 0.139, 0, 0.004, 0.03, 6);
  buildVinylRecord(composeMatrix(parent, -0.053, 0.134, 0, -0.537), ctx, 12161379, 7);
  addStockCylinder(parent, metalMat, 0.165, 0.141, -0.126, 0.04, 0.063, 10);
  addStockCylinder(parent, plasticMat, 0.165, 0.183, -0.126, 0.029, 0.026, 10);
  addStockPathTube(
    parent,
    metalMat,
    [
      [0.18, 0.201, -0.16],
      [0.162, 0.193, -0.111],
      [0.13, 0.184, -0.011],
      [0.099, 0.177, 0.045],
      [0.051, 0.168, 0.075],
    ],
    0.006,
    6,
  );
  addStockBox(parent, plasticMat, 0.055, 0.161, 0.075, 0.021, 0.022, 0.058, -0.872);
  for (let a = 0; a < 4; a++)
    addStockBox(
      parent,
      useMat("iron", a === 3 ? 10898997 : 11577490),
      0.199 - 0.028 * a,
      0.128,
      0.153,
      0.022,
      0.02,
      0.026,
    );
  for (const a of MIRROR_SIGNS)
    addStockBox(parent, metalMat, a * 0.16, 0.131, -0.182, 0.041, 0.045, 0.009, 0, -0.197 * a);
}
function addMusicCorner(ctx) {
  const { use: useMat } = ctx,
    speakerGroup = composeMatrix(IDENTITY_MATRIX, 4.822, 0.396, -5.408, -1.994);
  ctx.block(speakerGroup, 0.452, 0.381);
  buildSpeakerCabinet(speakerGroup, ctx, false);
  const tableGroup = composeMatrix(IDENTITY_MATRIX, 4.071, 0, -5.466, -1.234);
  addSquatWoodenCrate(tableGroup, ctx, 0.602, 0.455, 0.303, 7755838);
  ctx.block(tableGroup, 0.597, 0.447);
  addStockBox(tableGroup, useMat("wood", SQUAT_EARTH_TONES[3]), 0, 0.315, 0, 0.628, 0.026, 0.432, 0.076);
  buildTurntable(composeMatrix(tableGroup, 0.023, 0.329, 0.017, 0.021), ctx);
  const plasticMat = useMat("plastic", 2826779);
  addStockSplineTube(
    tableGroup,
    plasticMat,
    [
      [0.175, 0.404, -0.169],
      [0.296, 0.324, -0.282],
      [0.396, 0.061, -0.269],
      [0.286, 0.018, -0.508],
      [0.041, 0.014, -0.545],
      [-0.163, 0.057, -0.504],
      [-0.162, 0.141, -0.684],
    ],
    0.007,
    19,
    5,
  );
  addSodaCan(tableGroup, ctx, -0.311, 0, 0.429, 1.91, 2, true);
  addBottle(tableGroup, ctx, 0.179, 0, 0.374, -0.063, 1);
  const lyingSpeakerGroup = composeMatrix(IDENTITY_MATRIX, 3.291, 0, -1.635, -0.215);
  buildSpeakerCabinet(composeMatrix(lyingSpeakerGroup, 0, 0.23, 0, 0, 0, -PI / 2), ctx, true);
  ctx.block(lyingSpeakerGroup, 0.773, 0.386);
  addStockSplineTube(
    lyingSpeakerGroup,
    plasticMat,
    [
      [0.203, 0.256, -0.149],
      [0.412, 0.182, -0.22],
      [0.457, 0.114, -0.2],
      [0.534, 0.025, -0.11],
      [0.476, 0.016, 0.218],
      [0.171, 0.01, 0.401],
      [0.096, 0.013, 0.294],
      [0.164, 0.029, 0.389],
      [0.416, 0.014, 0.579],
      [0.584, 0.013, 0.522],
      [0.479, 0.017, 0.334],
      [0.637, 0.01, 0.172],
      [0.746, 0.01, 0.144],
      [0.821, 0.02, 0.323],
      [1.031, 0.017, 0.369],
    ],
    0.007,
    45,
    5,
  );
  const plugGroup = composeMatrix(lyingSpeakerGroup, 1.059, 0.022, 0.374, 1.397, PI / 2);
  addStockCylinder(plugGroup, plasticMat, 0, 0, 0, 0.019, 0.064, 8);
  for (const i of MIRROR_SIGNS)
    addStockCylinder(plugGroup, useMat("metal", 11378048), i * 0.009, 0.046, 0, 0.002, 0.023, 6);
  const recordsGroup = composeMatrix(IDENTITY_MATRIX, 2.426, 0, -1.714, 0.195);
  for (let i = 0; i < 8; i++) {
    const u = composeMatrix(
        recordsGroup,
        0.113 * sin(i * 0.88),
        0.003 + i * 0.005,
        0.052 * sin(i * 2),
        i * 0.255 - 0.64,
      ),
      b = useMat("paper", i % 2 ? 10523510 : 6900274);
    addStockBox(u, b, 0, 0, 0, 0.323, 0.004, 0.324);
    addGridSurface(
      u,
      useMat("photo", i % 2 ? 14588286 : 14271371),
      1,
      1,
      (d, c) => [(d - 0.5) * 0.291, 0.0023, (c - 0.5) * 0.276],
      atlas3x2Uv(i % 6),
    );
    if (i === 4) buildVinylRecord(composeMatrix(u, -0.218, 0.003, -0.007), ctx, 9851186, 5);
  }
  buildVinylRecord(composeMatrix(recordsGroup, -0.312, 0, 0.317, 2.12), ctx, 11757379, 7);
  const newspaperSpot = composeMatrix(IDENTITY_MATRIX, 4.524, 0, -1.259, -0.281);
  addStockWrinkledSheet(
    newspaperSpot,
    useMat("news"),
    0.136,
    0.002,
    -0.009,
    0.276,
    0.371,
    -0.081,
    atlas3x2Uv(3),
  );
  addBottle(newspaperSpot, ctx, -0.077, 0.0012, 0.047, -1.447, 1, true);
  addSodaCan(newspaperSpot, ctx, 0.286, 0, 0.161, 1.419, 3);
  addSodaCan(newspaperSpot, ctx, 0.349, 0, 0.087, 0.367, 0, true);
  addStockWrinkledSheet(
    lyingSpeakerGroup,
    useMat("print"),
    0.04,
    0.461,
    0,
    0.177,
    0.231,
    -0.266,
    atlas3x3Uv(4),
    0.011,
  );
  addBottle(lyingSpeakerGroup, ctx, -0.229, 0.459, -0.017, -0.181, 2);
  addSodaCan(lyingSpeakerGroup, ctx, -0.321, 0.459, -0.047, 0.481, 0);
}
function buildTinCan(parent, ctx, lidAngle) {
  const ironMat = ctx.use("iron", 12038039);
  addStockLathe(
    parent,
    ironMat,
    [
      [0.048, 0.001],
      [0.048, 0.005],
      [0.046, 0.008],
      [0.046, 0.105],
      [0.048, 0.107],
      [0.048, 0.112],
      [0.043, 0.112],
      [0.045, 0.04, 0.295],
    ],
    11,
  );
  addStockDisc(parent, ctx.use("matte", 3417370), 0, 0.074, 0, 0.044, 11);
  addGridSurface(
    parent,
    ctx.use("print", 14602670),
    11,
    1,
    (s, a) => {
      const l = TAU * (s - 0.5);
      return [0.0467 * sin(l), 0.101 - 0.089 * a, 0.0467 * cos(l)];
    },
    atlas3x3Uv(8),
  );
  if (lidAngle) {
    const s = composeMatrix(parent, 0, 0.112, -0.046, 0, -lidAngle);
    addStockDisc(s, ironMat, 0, 0, 0.044, 0.044, 11);
    addStockDisc(s, ironMat, 0, -8e-4, 0.044, 0.044, 11, false);
    addStockRingTube(s, ironMat, 0, 0, 0.044, 0.042, 0.0014, 12, 4);
  }
}
function addCampfireCookingSpot(ctx) {
  const { use: useMat } = ctx,
    rng = ctx.rng(34192),
    fireGroup = composeMatrix(IDENTITY_MATRIX, 3.535, 0, 5.449, -0.41);
  ctx.block(fireGroup, 0.677, 0.538);
  const concreteMat = useMat("concrete", 8418400),
    rustMat = useMat("rust", 8214337),
    woodMat = useMat("wood", 3418918),
    concreteMat2 = useMat("concrete", 8288107);
  for (const p of MIRROR_SIGNS) {
    const m = composeMatrix(fireGroup, 0.239 * p, 0, 0.016 * p, 0.058 * p);
    for (const h of MIRROR_SIGNS) addStockBox(m, concreteMat, 0, 0.096 + h * 0.078, 0, 0.179, 0.036, 0.448);
    for (const h of [-1, 0, 1]) addStockBox(m, concreteMat, 0, 0.096, 0.201 * h, 0.181, 0.126, 0.041);
    for (let h = 0; h < 11; h++)
      addSquatRubbleChunk(
        composeMatrix(m, 0.084 * p, 0.071, rng() * 0.439 - 0.219, rng()),
        concreteMat,
        0.011 + 0.022 * rng(),
        0.053 * rng(),
        0.024,
        rng,
      );
  }
  for (const p of MIRROR_SIGNS) {
    addStockPathTube(
      fireGroup,
      rustMat,
      [
        [-0.359, 0.208, p * 0.193],
        [-0.018, 0.197, p * 0.193],
        [0.348, 0.208, p * 0.193],
      ],
      0.011,
      6,
    );
    addStockPathTube(
      fireGroup,
      rustMat,
      [
        [p * 0.331, 0.208, -0.201],
        [p * 0.331, 0.208, 0.201],
      ],
      0.011,
      6,
    );
  }
  for (let p = -6; p <= 6; p++) {
    const m = p * 0.046;
    if (p === -5) continue;
    const h = 0.212 - 0.011 * (1 - abs(m) * 3);
    addStockPathTube(
      fireGroup,
      rustMat,
      [
        [m, h, -0.197],
        [m + 0.015 * sin(p), h - 0.003, 0.014],
        [m, h, 0.199],
      ],
      0.006,
      5,
    );
  }
  for (let p = 0; p < 71; p++) {
    const m = composeMatrix(fireGroup, (rng() - 0.5) * 0.291, 0, rng() * 0.616 - 0.235, rng() * TAU);
    addSquatRubbleChunk(
      m,
      p % 3 ? woodMat : concreteMat2,
      0.038 + 0.059 * rng(),
      0.022 + 0.068 * rng(),
      0.026 + 0.104 * rng(),
      rng,
    );
  }
  for (let p = 0; p < 5; p++) {
    const m = composeMatrix(
      fireGroup,
      0.112 * sin(p * 7),
      0.059 + 0.012 * p,
      -0.023 + 0.026 * p,
      1.368 + 0.611 * sin(p),
    );
    addBrokenPlank(m, ctx, 0.329, 0.038, 0.045, p % 2 ? 4207400 : 2959137, p);
  }
  const paintMat = useMat("paint", 12039832),
    ironMat = useMat("iron", 9208434),
    darkIronMat = useMat("iron", 3682600),
    potGroup = composeMatrix(fireGroup, -0.029, 0.208, 0.039, 0.19);
  addStockLathe(
    potGroup,
    darkIronMat,
    [
      [0.107, 0],
      [0.128, 0.01],
      [0.138, 0.061],
    ],
    15,
  );
  addStockLathe(
    potGroup,
    paintMat,
    [
      [0.138, 0.06, 0.427],
      [0.14, 0.114, 0.839],
      [0.144, 0.188],
      [0.144, 0.196],
      [0.137, 0.195],
      [0.133, 0.096, 0.427],
      [0.124, 0.039, 0.217],
    ],
    17,
  );
  addStockDisc(potGroup, darkIronMat, 0, 0.037, 0, 0.125, 16);
  addStockRingTube(potGroup, darkIronMat, 0, 0.196, 0, 0.141, 0.005, 16, 6);
  for (const p of MIRROR_SIGNS) {
    const m = p * 0.137;
    addStockPathTube(
      potGroup,
      darkIronMat,
      [
        [m, 0.152, -0.041],
        [m + p * 0.059, 0.166, -0.044],
        [m + p * 0.072, 0.173, 0.013],
        [m + p * 0.052, 0.169, 0.049],
        [m, 0.152, 0.036],
      ],
      0.011,
      6,
    );
  }
  const lidGroup = composeMatrix(fireGroup, 0.368, 0.011, 0.327, -0.966);
  addStockLathe(
    lidGroup,
    paintMat,
    [
      [0.143, -0.005],
      [0.148, 0.003],
      [0.146, 0.008],
      [0.123, 0.011],
      [0.049, 0.037],
      [0.012, 0.041],
    ],
    15,
  );
  addStockRingTube(lidGroup, darkIronMat, 0, 0.007, 0, 0.143, 0.004, 16, 5);
  addStockCylinder(lidGroup, ironMat, 0, 0.044, 0, 0.015, 0.013, 8);
  addStockCylinder(lidGroup, darkIronMat, 0, 0.058, 0, 0.036, 0.021, 10);
  const smallPotGroup = composeMatrix(IDENTITY_MATRIX, 3.096, 0.004, 6.094, 1.726);
  addStockLathe(
    smallPotGroup,
    darkIronMat,
    [
      [0.111, 0],
      [0.127, 0.011],
      [0.147, 0.064],
      [0.141, 0.07],
      [0.119, 0.022],
      [0.112, 0.015],
    ],
    13,
  );
  addStockDisc(smallPotGroup, useMat("rust", 6965298), 0, 0.016, 0, 0.113, 13);
  addStockBox(smallPotGroup, ironMat, 0, 0.065, 0.187, 0.041, 0.013, 0.126, 0, -0.14);
  addStockBox(smallPotGroup, useMat("wood", 4339494), 0, 0.078, 0.304, 0.044, 0.029, 0.168, 0, -0.14);
  buildTinCan(composeMatrix(fireGroup, -0.457, 0, -0.147, 0.957), ctx, 1.396);
  buildTinCan(composeMatrix(fireGroup, -0.423, 0, 0.124, -1.597), ctx, 0);
  buildTinCan(composeMatrix(fireGroup, -0.511, 0.049, 0.356, -1.526, PI / 2), ctx, 0);
  addBottle(fireGroup, ctx, 0.034, 0.002, 0.537, 1.406, 0, true);
  addBottle(fireGroup, ctx, -0.239, 0, 0.427, -0.367, 1);
  const woodCrateGroup = composeMatrix(IDENTITY_MATRIX, 4.676, 0, 5.669, -0.812);
  ctx.block(woodCrateGroup, 0.647, 0.471);
  addSquatWoodenCrate(woodCrateGroup, ctx, 0.683, 0.481, 0.229, 9598041, true);
  for (let p = 0; p < 12; p++) {
    const m = 0.059 + 0.064 * floor(p / 3),
      h = composeMatrix(
        woodCrateGroup,
        -0.039 + 0.073 * rng(),
        m,
        ((p % 3) - 1) * 0.112,
        0.361 * (rng() - 0.5),
        0,
        0.161 * (rng() - 0.5),
      );
    addBrokenPlank(h, ctx, 0.456 + 0.098 * rng(), 0.056, 0.082, SQUAT_EARTH_TONES[p % 6], p);
  }
  addBrokenPlank(
    composeMatrix(woodCrateGroup, -0.037, 0.317, 0.135, -0.581, 0.018, -0.133),
    ctx,
    0.782,
    0.067,
    0.071,
    7360568,
    2,
  );
  addBrokenPlank(
    composeMatrix(woodCrateGroup, 0.107, 0.353, 0.067, -0.491, -0.06, 0.282),
    ctx,
    0.779,
    0.052,
    0.045,
    9597524,
    3,
  );
  addStockWrinkledSheet(
    woodCrateGroup,
    useMat("news", 13483161),
    0.206,
    0.001,
    0.426,
    0.329,
    0.319,
    -0.33,
    atlas3x2Uv(2),
  );
  addSodaCan(woodCrateGroup, ctx, -0.031, 0, 0.449, 1.236, 3);
  buildTinCan(composeMatrix(woodCrateGroup, 0.376, 0, -0.14, 0.37), ctx, 2.127);
}
function buildPlasticBag(parent, ctx, phase, scale, spread, variant) {
  const filmMat = ctx.use("polyfilm"),
    lengthRows = variant === 2 ? 28 : 22,
    aroundSegments = variant === 2 ? 128 : 96,
    tailRows = 7,
    twistOffset = 0.137 * sin(phase),
    foldBump = (g, y) => gaussianBump(2 * y * sin(g * 0.5)),
    bagPoint = (g, y, k = 0) => {
      const z = TAU * (g - 0.5),
        w = 1 - exp(-14 * y),
        v = foldBump(z - twistOffset, 1.58),
        S = cos(z),
        A = foldBump(z + 1.91 - 0.293 * cos(phase), 2.07),
        M = foldBump(z - 2.37 + 0.228 * sin(phase), 2.83),
        V = 0.071 * sin(3 * z - phase + y * 2) + 0.028 * cos(5 * z + 2 * y + phase),
        P = 0.53 + 0.47 * sin(2 * z + phase + y),
        _ =
          0.748 -
          0.083 * S +
          0.061 * cos(2 * z + 0.72 * phase) +
          0.062 * sin(3 * z + phase) +
          0.033 * cos(5 * z - phase) +
          0.177 * A +
          0.114 * M,
        T = 1 - 0.821 * v,
        R = spread * _ * T,
        C = gaussianBump(4.6 * y - 1.785),
        E = 0.156 * sin(z * 3 + phase + 2 * y) + 0.104 * cos(z * 5 + phase - 4.1 * y) * y,
        N = 9 * z + phase + 0.77 * E + 1.45 * sin(4 * y + z * 2 - phase),
        O = cos(N),
        X = gaussianBump(1.59 * (O + 0.817)) - 0.299,
        L = sin(14 * z - phase - 3.1 * y + 1.271 * sin(6 * y - z * 2)),
        H = (0.029 * O - 0.039 * X + 0.017 * L) * (0.54 + 0.56 * y + 0.417 * P),
        l0 =
          0.016 * sin(7 * z - 18 * y + phase + 1.27 * cos(z * 3 + y * 4)) +
          0.011 * cos(11 * z + 21 * y + phase) * (0.27 + 0.73 * P),
        p0 = gaussianBump(17 * (y - 0.217 - 0.038 * sin(4 * z + phase))) * (0.33 + 0.67 * P),
        k0 = 0.519 + 0.493 * (1 - exp(-9 * y)) - 0.307 * y * y + 0.052 * C,
        $0 = y * y * (0.537 * v - 0.178 * A - 0.181 * M),
        N0 = scale * (k0 + $0 + V + (H + l0 - 0.05 * p0) * (0.343 + 0.657 * w)),
        P0 = A + M,
        b1 = 0.023 * sin(6 * z + phase + 2.35 * sin(y * 4)) + 0.012 * cos(11 * z - phase) + 0.008 * L,
        p1 =
          0.002 +
          R * (y - 0.067 * w * (1 - y) + b1 * y * y + 0.011 * sin(4 * z - 7 * y + phase) * y * (1 - y)),
        z0 = sin(PI * y * 0.84),
        E1 = (0.022 * cos(z * 4 + phase) * z0 + 0.017 * sin(7 * z - 4 * y) * y * y) * (1 - 0.9 * v),
        D1 = (-0.036 * y * y + 0.014 * sin(5 * y + phase) * z0) * (1 - 0.85 * v),
        F2 = (-0.019 * y + 0.012 * cos(3 * y + phase) * z0) * (1 - 0.68 * v),
        C2 = k * (PI + 0.419 + 0.398 * cos(4 * z + phase) - 1.96 * v),
        Y1 = scale * (0.055 + 0.009 * sin(5 * z + phase) + 0.012 * P),
        x0 = Y1 * (1 - cos(C2)) + 0.039 * v * k,
        X1 = Y1 * sin(C2) - k ** 3 * (0.033 + 0.016 * sin(7 * z + phase) + 0.014 * L) * (1 - 0.91 * v),
        S2 = z + E1 + k * 0.014 * cos(9 * z + phase),
        k3 =
          0.753 +
          0.18 * w +
          0.057 * O -
          0.102 * X +
          0.031 * L -
          0.118 * p0 -
          0.087 * P0 -
          0.099 * k ** 3 +
          0.044 * sin(C2);
      return [D1 + (N0 + x0) * sin(S2), p1 + X1, F2 + (N0 + x0) * cos(S2), k3];
    },
    bagSurface = (g, y, k, z) => bagPoint(g, min(1, z / lengthRows), max(0, (z - lengthRows) / tailRows)),
    bagUv = (g, y, k, z) => {
      const w = z <= lengthRows ? (0.893 * z) / lengthRows : 0.893 + (0.107 * (z - lengthRows)) / tailRows;
      return [
        3 * g + phase * 0.31 + 0.032 * sin(TAU * g + phase + w * 3),
        w + 0.026 * sin(TAU * 3 * g + phase) * sin(PI * w),
      ];
    };
  addGridSurface(parent, filmMat, aroundSegments, lengthRows + tailRows, bagSurface, bagUv, true, true);
  const tieParam = 0.255 + 0.017 * cos(phase),
    tieMat = ctx.use("fabric", variant === 1 ? 11246718 : 10839363);
  addGridSurface(
    parent,
    tieMat,
    2,
    23,
    (g, y) => {
      const k = sin(PI * y),
        z = tieParam + 0.027 * y - 0.013 * sin(TAU * y) * k,
        w = bagPoint(z, 1 - 0.357 * k),
        v = bagPoint(z, 1, 0.62),
        S = TAU * (z - 0.5),
        A = 0.021 * sin(PI * y) + 0.014 * sin(3 * PI * y),
        M = 0.022 + 0.036 * k,
        V = lerpNumber(v[0], w[0] + sin(S) * M, k),
        P = v[1] - (0.151 + 0.034 * sin(phase)) * k + 0.0033 * cos(6 * y) * k,
        _ = lerpNumber(v[2], w[2] + cos(S) * M, k),
        T = 0.013 * (g - 0.5);
      return [
        V + T * sin(7 * y + phase),
        P + 0.003 * cos(4 * y) * T,
        _ + T * cos(7 * y + phase) + A,
        0.62 + 0.24 * k,
      ];
    },
    tiledUv(0.014, 0.336),
  );
  for (const g of MIRROR_SIGNS) {
    const y = 0.5 + twistOffset / TAU + 0.053 * g;
    addGridSurface(
      parent,
      filmMat,
      4,
      9,
      (k, z) => {
        const w = y + 0.017 * (k - 0.5) * (1 - 0.68 * z) + g * 0.011 * z,
          v = bagPoint(w, 1, 0.985),
          S = (0.046 + 0.023 * cos(2 * phase + g)) * (0.811 + 0.163 * cos(5 * k));
        return [
          v[0] - 0.009 * z,
          v[1] - S * z,
          v[2] + z * (0.014 + 0.019 * sin(z * 5 + k)),
          v[3] - 0.084 * z,
        ];
      },
      (k, z) => [3 * (y + 0.017 * (k - 0.5)) + phase * 0.31, 0.997 - 0.078 * z],
    );
  }
}
function buildShirt(parent, ctx) {
  const clothMat = ctx.use("fabricScan", 15985621),
    fabricMat = ctx.use("fabric", 11179898),
    uvPreset = atlas2x2Uv(3),
    buttonBandEdge = (c) => 0.437 + 0.058 * sin(6.5 * c - 2.67),
    bodyPoint = (c, f) => {
      const p = 2 * c - 1,
        m = 2 * f - 1,
        h = gaussianBump(9 * (p - 0.534 + 0.231 * cos(4.1 * f))),
        g = sin(21 * c + 1.84 * cos(6 * f + c)) * 0.006 + 0.003 * cos(33 * c + 5 * f),
        y = gaussianBump(21 * (c - buttonBandEdge(f))),
        k = gaussianBump(21 * (f + 0.522 * c - 0.658)) - 0.68 * gaussianBump(19 * (f + 0.457 * c - 0.693)),
        z = gaussianBump(18 * (f - 0.217 * c - 0.562)) - 0.79 * gaussianBump(17 * (f - 0.21 * c - 0.617)),
        w = hypot((c - 0.459) / 0.186, (f - 0.302) / 0.131),
        v = gaussianBump(w * 1.548),
        S =
          (0.119 + 0.017 * sin(7 * f)) * p + 0.026 * sin(5 * f - 1.6) + 0.012 * cos(11 * f + 3 * c) * p ** 4,
        A =
          0.046 -
          0.041 * p ** 4 -
          0.057 * m ** 6 +
          0.014 * sin(3 * c + 4 * f) +
          g -
          0.018 * k -
          0.014 * z -
          0.018 * h -
          0.026 * v,
        M = 0.127 * m + 0.012 * cos(8 * c - 3 * f) + 0.013 * sin(12 * c + 2.3 * f) * m ** 4 + 0.013 * p * m,
        V =
          (0.923 + 5 * g - 0.209 * h - 0.127 * z - 0.088 * y - 0.152 * k) *
          (1 - 0.69 * v) *
          (0.61 + 0.39 * clampUnit(14 * A + 0.272));
      return [S, A, M, V];
    };
  addGridSurface(parent, clothMat, 31, 26, bodyPoint, uvPreset);
  const placketPoint = (c, f) => {
    const p = 0.428 + f * 0.559,
      [m, h, g] = bodyPoint(buttonBandEdge(p) + 0.084 * (c - 0.5), p);
    return [m, h + 0.004 + 0.0021 * sin(PI * c), g, 0.932 - 0.144 * (2 * c - 1) ** 6];
  };
  addGridSurface(parent, clothMat, 5, 21, placketPoint, insetAtlasRectUv(0.62, 0.563, 0.043, 0.384));
  for (const c of [0.071, 0.94])
    addStockPathTube(
      parent,
      fabricMat,
      Array.from(
        {
          length: 19,
        },
        (f, p) => placketPoint(c, p / 18),
      ),
      76e-5,
      3,
    );
  function sewButton(c, f, p) {
    const m = arrayToVector3(c(f, p)),
      g = arrayToVector3(c(f, p + 0.005))
        .sub(m)
        .cross(arrayToVector3(c(f + 0.005, p)).sub(m))
        .normalize(),
      y = composeMatrix(parent, m.x, m.y, m.z).multiply(
        new Matrix4().makeRotationFromQuaternion(
          new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), g),
        ),
      );
    addStockCylinder(y, ctx.use("plastic", 13876888), 0, 0.0015, 0, 0.0056, 0.0028, 10);
    for (const k of MIRROR_SIGNS)
      addStockDisc(y, ctx.use("fabric", 6310968), k * 0.0015, 0.0031, 0, 91e-5, 5);
  }
  for (const c of [0.26, 0.524, 0.814]) sewButton(placketPoint, 0.477, c);
  const collarPoint = (c, f) => {
    const p = 0.192 + (TAU - 0.42) * c,
      m = min(c, 1 - c),
      h = (0.52 + 0.22 * c) * gaussianBump(26 * (m - 0.049)) + 0.129 * gaussianBump(8 * m),
      g = sin(2.943 * f),
      y = 0.825 + 0.232 * f + 0.271 * f * f + f ** 3 * h,
      [k, z, w] = bodyPoint(0.459 + 0.179 * sin(p) * y, 0.302 + 0.123 * cos(p) * y);
    return [
      k,
      z + 0.003 + 0.021 * g + 0.011 * g * cos(2 * p + 2) + 0.004 * f * f,
      w,
      0.405 + 0.573 * clampUnit(2.45 * f) - 0.078 * cos(4 * p + 2),
    ];
  };
  addGridSurface(parent, clothMat, 48, 8, collarPoint, insetAtlasRectUv(0.527, 0.551, 0.438, 0.116));
  addStockPathTube(
    parent,
    fabricMat,
    Array.from(
      {
        length: 49,
      },
      (c, f) => collarPoint(f / 48, 0.968),
    ),
    0.001,
    4,
  );
  const sleeveCurve = new CatmullRomCurve3(
      [
        [-0.077, -0.019, -0.097],
        [-0.114, -0.008, -0.064],
        [-0.136, -0.004, 0.017],
        [-0.137, 0.013, 0.079],
        [-0.108, 0.021, 0.113],
        [-0.042, 0.051, 0.128],
        [0.028, 0.051, 0.128],
        [0.065, 0.036, 0.118],
      ].map(arrayToVector3),
    ),
    sleeveFrames = [];
  for (let c = 0; c <= 26; c++) {
    const f = c / 26,
      p = sleeveCurve.getTangentAt(f),
      m = sleeveFrames.at(-1),
      h = m
        ? m.cross.clone().applyQuaternion(new Quaternion().setFromUnitVectors(m.axis, p))
        : new Vector3(0, 1, 0).cross(p).normalize();
    sleeveFrames.push({
      center: sleeveCurve.getPointAt(f),
      axis: p,
      cross: h,
      up: p.clone().cross(h),
    });
  }
  const sleevePoint = (c, f, p, m) => {
    const h = TAU * c,
      { center: g, cross: y, up: k } = sleeveFrames[m],
      z = gaussianBump(6 * f - 2.94),
      w = clampUnit(26 * f - 21),
      v = sin(5 * h + 11 * f) * 0.0037 + 0.005 * cos(24 * f + 3 * h) * z,
      S = 0.048 - 0.016 * f + 0.007 * w,
      A = cos(h) * (S + v),
      M = sin(h) * (0.019 - 0.012 * f + 0.005 * w + v),
      V = g.clone().addScaledVector(y, A).addScaledVector(k, M);
    return [V.x, V.y, V.z, 0.803 + 0.141 * sin(h) + v * 14 - 0.217 * gaussianBump((f - 0.815) * 35)];
  };
  addGridSurface(parent, clothMat, 19, 26, sleevePoint, uvPreset, true, true);
  for (const c of [21, 26]) {
    const f = Array.from(
      {
        length: 20,
      },
      (p, m) => sleevePoint(m / 19, c / 26, m, c),
    );
    addStockPathTube(parent, fabricMat, f, 0.0015, 4);
    if (c === 26) {
      const p = sleeveFrames[c].center.clone().addScaledVector(sleeveFrames[c].axis, -0.009).toArray();
      for (let m = 0; m < 19; m++) {
        const h = (m / 19) * TAU,
          g = ((m + 1) / 19) * TAU;
        addPolygonFan(
          parent,
          ctx.use("fabric", 6115387),
          [p, f[m], f[m + 1]],
          [
            [0, 0],
            [0.04 * cos(h), 0.019 * sin(h)],
            [0.04 * cos(g), 0.019 * sin(g)],
          ],
        );
      }
    }
  }
  addStockPathTube(
    parent,
    fabricMat,
    sleeveFrames.map((c, f) => sleevePoint(0.526, f / 26, 10, f)),
    0.001,
    3,
  );
  addSquatDrapedCloth(
    composeMatrix(parent, 0.087, -0.114, -0.008, -0.464),
    clothMat,
    [
      [0, 0.093, -0.074],
      [0.05, 0.132, -0.036],
      [0.064, 0.15, 0.016],
      [0.031, 0.132, 0.066],
      [0, 0.121, 0.092],
      [-0.017, 0.094, 0.108],
    ],
    0.123,
    uvPreset,
    5.43,
    11,
    15,
  );
}
function buildCrumpledNewspaper(parent, ctx, width, depth, height, phase, uvVariant) {
  const wadPoint = (r, i) => {
    const u = 2 * r - 1,
      b = 2 * i - 1,
      d = gaussianBump(12 * (i + 0.319 * r - 0.611 - 0.128 * sin(phase))),
      c = 0.151 * sin(13 * r + phase + 4 * i) + 0.112 * cos(11 * i + 3 * r + phase),
      f = sin(26 * r + phase) + 0.35 * cos(41 * r + phase),
      p = height * (0.573 - 0.507 * b ** 4 - 0.368 * u ** 4 + c + 0.211 * d + 0.134 * cos(9 * r - 14 * i));
    return [
      0.5 * width * (u + 0.193 * sin(4 * i + phase)) + 0.013 * sin(17 * i) * u ** 4,
      p,
      depth * (0.5 * b + 0.091 * sin(5 * r + phase)) + 0.014 * f * b ** 6,
      0.798 + 0.37 * c - 0.19 * d,
    ];
  };
  addGridSurface(parent, ctx.use("news", 14339245), 14, 11, wadPoint, atlas3x2Uv(uvVariant));
}
function addBagPile(parent, ctx, phase, scale, spread, variant) {
  const { use: useMat } = ctx;
  buildPlasticBag(parent, ctx, phase, scale, spread, variant);
  addCushion(
    composeMatrix(parent, 0, 0.001, -0.034),
    useMat("rag", 8813679),
    1.216 * scale,
    spread * 0.529,
    1.138 * scale,
    phase,
    atlas2x2Uv(1),
  );
  if (variant === 0) {
    buildCrumpledNewspaper(
      composeMatrix(parent, -0.034, 0.16, -0.093, -0.388),
      ctx,
      0.372,
      0.189,
      0.154,
      phase,
      0,
    );
    buildCrumpledNewspaper(
      composeMatrix(parent, -0.127, 0.148, 0.096, 0.127),
      ctx,
      0.192,
      0.197,
      0.107,
      phase + 2,
      3,
    );
    const canPlacements = [
      [-0.127, 0.178, -0.054, -0.157, 0.266, 0.193, 0],
      [0.019, 0.18, -0.116, 1.09, 0.289, -0.428, 2],
      [0.119, 0.139, 0.058, -0.563, 0.487, -0.097, 0],
      [-0.086, 0.16, 0.018, -0.638, 1.136, -0.302, 1],
      [0.027, 0.092, 0.146, 0.436, 1.169, 0.243, 3],
    ];
    for (const [r, i, u, b, d, c, f] of canPlacements)
      addSodaCan(composeMatrix(parent, r, i, u, b, d, c), ctx, 0, 0, 0, 0, f);
    buildCrumpledNewspaper(
      composeMatrix(parent, 0.009, 0.202, 0.019, -0.421),
      ctx,
      0.196,
      0.181,
      0.103,
      phase,
      5,
    );
    buildCrumpledNewspaper(
      composeMatrix(parent, -0.101, 0.103, 0.188, -0.774, 0.473),
      ctx,
      0.179,
      0.146,
      0.068,
      phase + 5,
      4,
    );
    addBottle(parent, ctx, -0.203, 0.002, 0.327, -0.119, 1, true);
    addSodaCan(parent, ctx, 0.219, 0.001, 0.361, 1.399, 2, true);
  } else {
    if (variant === 1) {
      buildCrumpledNewspaper(
        composeMatrix(parent, -0.046, 0.164, -0.083, -0.261),
        ctx,
        0.277,
        0.189,
        0.128,
        phase,
        5,
      );
      buildCrumpledNewspaper(
        composeMatrix(parent, -0.092, 0.147, 0.027, 0.169),
        ctx,
        0.173,
        0.257,
        0.081,
        phase + 1,
        2,
      );
      buildCrumpledNewspaper(
        composeMatrix(parent, 0.038, 0.128, 0.097, -0.478, 0.163),
        ctx,
        0.254,
        0.179,
        0.096,
        phase + 2,
        3,
      );
      buildCrumpledNewspaper(
        composeMatrix(parent, -0.009, 0.095, 0.189, 0.214, 0.431),
        ctx,
        0.217,
        0.151,
        0.078,
        phase + 4,
        0,
      );
      buildTinCan(composeMatrix(parent, 0.069, 0.174, -0.031, 0.127, 0.271, -0.336), ctx, 2.834);
      addSodaCan(composeMatrix(parent, -0.114, 0.137, 0.005, -0.433, 0.27, 0.198), ctx, 0, 0, 0, 0.343, 3);
      addBottle(parent, ctx, 0.216, 0.001, 0.226, 2.11, 0, true);
      addStockWrinkledSheet(
        parent,
        useMat("news"),
        0.119,
        0.002,
        0.451,
        0.221,
        0.173,
        0.914,
        atlas3x2Uv(1),
        0.027,
      );
    } else {
      addSquatDrapedCloth(
        composeMatrix(parent, -0.082, 0, 0.064, 0.043),
        useMat("fabricScan", 13283222),
        [
          [0.006, 0.263, -0.094],
          [0, 0.242, 0.051],
          [-0.023, 0.166, 0.127],
          [-0.032, 0.094, 0.16],
          [0, 0.061, 0.274],
        ],
        0.148,
        atlas2x2Uv(2),
        phase + 0.917,
        10,
        12,
      );
      addCushionVariant(composeMatrix(parent, -0.013, 0.216, 0.035, 0.238), ctx, 0, phase, 13287851);
      buildShirt(composeMatrix(parent, -0.014, 0.343, -0.049, -0.604), ctx);
      addSquatDrapedCloth(
        composeMatrix(parent, 0.047, 0, 0.055, -0.057),
        useMat("rag", 14995373),
        [
          [0.031, 0.312, -0.064],
          [0.066, 0.341, 0.003],
          [0.035, 0.323, 0.085],
          [0.023, 0.256, 0.153],
          [0.03, 0.187, 0.227],
          [0.014, 0.102, 0.308],
          [-0.016, 0.087, 0.399],
          [-0.032, 0.021, 0.496],
          [0.008, 0.009, 0.603],
        ],
        0.224,
        atlas2x2Uv(2),
        phase,
        20,
        28,
        useMat("fabric", 12425061),
      );
      addSodaCan(parent, ctx, 0.198, 0.002, 0.272, -0.364, 1, true);
    }
  }
  ctx.block(parent, scale * 1.673, scale * 1.754);
}
function buildUnrolledRoll(parent, ctx) {
  const { use: useMat } = ctx,
    stripSegments = 21,
    coilSteps = 76,
    tailSteps = 17,
    totalSteps = coilSteps + tailSteps,
    ragMat = useMat("rag", 14206633),
    fabricMat = useMat("fabric", 11708037),
    tailCurve = new CatmullRomCurve3(
      [
        [-0.049, 0.216, 0],
        [-0.086, 0.183, 0],
        [-0.117, 0.123, 0],
        [-0.138, 0.054, 0],
        [-0.176, 0.023, 0.004],
        [-0.227, 0.012, 0.017],
        [-0.278, 0.009, 0.012],
      ].map(arrayToVector3),
    ),
    gridPoints = [],
    edgePoints = [];
  for (let p = 0; p <= totalSteps; p++) {
    const m = min(1, p / coilSteps),
      h = max(0, (p - coilSteps) / tailSteps),
      g = 2.276 + TAU * 2.844 * (m - 1),
      y = tailCurve.getPointAt(h),
      k = tailCurve.getTangentAt(h),
      z = h === 0 ? cos(g) : k.y,
      w = h === 0 ? sin(g) : -k.x;
    for (let v = 0; v <= stripSegments; v++) {
      const S = v / stripSegments,
        A = 2 * S - 1,
        M = sin(S * 7.2 + 1.18 + 0.238 * sin(g)),
        V = sin(14 * S - 0.37 * cos(g) + 2 * h),
        P = 0.009 + 0.067 * m + m * (0.0043 * M + 0.002 * cos(4 * g - 6 * S) + 0.0023 * V),
        _ = -0.014 + 0.014 * M + 0.004 * m * cos(9 * S + g) + 0.005 * m * sin(4 * g),
        T = 0.173 + 0.006 * cos(6 * S) + 0.014 * (1 - A * A),
        inTail = h === 0 ? 0 : 1,
        tailBlend = sqrt(h),
        E = 0.009 * cos(16 * S + 9 * h) + 0.006 * sin(22 * S - 5 * h),
        N = 0.009 * sin(3 * g + S) + 0.007 * cos(g - S) + 0.005 * V,
        O = _ * (1 - tailBlend) + (inTail ? y.x : P * cos(g)) - 0.02 * h * h * sin(7 * S),
        X =
          (inTail
            ? y.y + 0.01 * M + 0.005 * V + E * tailBlend
            : T + P * 0.84 * sin(g) + 0.002 * cos(2 * g - 4 * S)) + 0.002,
        L = A * (0.107 + 0.012 * sin(2 * g) + 0.006 * M) + N + y.z + 0.011 * h * V,
        H = 0.497 + 0.396 * m + 0.058 * V - 0.145 * gaussianBump(17 * h - 16.5),
        vertex = [O, 0.003 + 0.5 * (X + sqrt(X * X + 41e-6)), L, H];
      gridPoints.push(vertex);
      if (v === 0 || v === stripSegments) edgePoints.push([vertex, z, w]);
    }
  }
  const gridAt = (p, m) => gridPoints[m * (stripSegments + 1) + p],
    uvFn = atlas2x2Uv(2);
  addGridSurface(
    parent,
    ragMat,
    stripSegments,
    totalSteps,
    (p, m, h, g) => gridAt(h, g),
    (p, m, h, g) => {
      const y = min(1, g / coilSteps);
      return uvFn(p, 0.694 * (0.21 * y + 0.79 * y * y) + 0.306 * max(0, (g - coilSteps) / tailSteps));
    },
  );
  for (const p of [0, 1]) {
    const m = (h, g, y, k) => {
      const [[z, w, v, S], A, M] = edgePoints[2 * k + p],
        V =
          0.015 *
          (0.67 + 0.26 * sin(g * 9) + 0.13 * cos(g * 17)) *
          (1 - 0.79 * max(0, (k - coilSteps) / tailSteps));
      return [
        z - h * V * A,
        max(0.001, w - h * V * M),
        v + (2 * p - 1) * 0.0015 * sin(h * PI),
        S * (1 - 0.64 * h),
      ];
    };
    addGridSurface(parent, ragMat, 2, totalSteps, m, (h, g) =>
      uvFn(0.015 + 0.97 * p + (p ? -0.016 : 0.016) * h, g),
    );
    addStockPathTube(
      parent,
      fabricMat,
      Array.from(
        {
          length: totalSteps + 1,
        },
        (h, g) => m(0.12, g / totalSteps, 0, g),
      ),
      0.0011,
      4,
    );
  }
  const endRowPoints = Array.from(
    {
      length: stripSegments + 1,
    },
    (p, m) => gridAt(m, totalSteps),
  );
  addStockPathTube(parent, fabricMat, endRowPoints, 0.0016, 4);
  for (const [p, m] of endRowPoints.entries()) {
    const [h, g, y] = m,
      k = 0.017 + 0.008 * cos(p * 7);
    addStockPathTube(
      parent,
      fabricMat,
      [
        m,
        [h - 0.009, max(0.002, g - 0.007), y + 0.003 * sin(p * 8)],
        [h - k, 0.002, y + 0.005 * cos(7 * p)],
        [h - k - 0.005, 0.002, y + 0.004 * sin(p * 4)],
      ],
      95e-5,
      3,
    );
  }
}
function addBagPileScenes(ctx) {
  const { use: useMat } = ctx,
    firstPile = composeMatrix(IDENTITY_MATRIX, 1.396, 0, 9.694, -1.137);
  addBagPile(firstPile, ctx, 2.41, 0.295, 0.411, 0);
  addStockWrinkledSheet(
    firstPile,
    useMat("news"),
    -0.188,
    0.001,
    0.343,
    0.383,
    0.226,
    -0.59,
    atlas3x2Uv(0),
    0.018,
  );
  addSodaCan(firstPile, ctx, 0.068, 0.001, 0.577, -0.369, 0, true);
  addSodaCan(firstPile, ctx, -0.367, 0.001, 0.226, -0.714, 3, true);
  addBottle(firstPile, ctx, -0.361, 0, 0.039, 1.617, 0);
  const secondPile = composeMatrix(IDENTITY_MATRIX, 1.373, 0, -1.134, -0.694);
  addBagPile(secondPile, ctx, 6.312, 0.272, 0.379, 1);
  buildTinCan(composeMatrix(secondPile, -0.213, 0.049, 0.307, 0.141, PI / 2), ctx, 0);
  addStockWrinkledSheet(
    secondPile,
    useMat("news"),
    -0.306,
    0.002,
    -0.182,
    0.297,
    0.21,
    -0.117,
    atlas3x2Uv(4),
    0.017,
  );
  const thirdPile = composeMatrix(IDENTITY_MATRIX, -10.397, 0, 13.419, 1.484);
  addBagPile(thirdPile, ctx, 4.163, 0.347, 0.552, 2);
  const rollSpot = composeMatrix(IDENTITY_MATRIX, -10.94, 0, 13.367, 0.381);
  addCushionVariant(rollSpot, ctx, 3, 8.243);
  buildUnrolledRoll(composeMatrix(rollSpot, -0.017, 0, 0.003, -0.639), ctx);
  addBottle(rollSpot, ctx, -0.317, 0.001, 0.28, 2.965, 2, true);
  addStockWrinkledSheet(
    rollSpot,
    useMat("news"),
    0.188,
    0.003,
    0.411,
    0.262,
    0.241,
    0.791,
    atlas3x2Uv(3),
    0.015,
  );
}
function addFallenLadderScene(ctx) {
  const { use: useMat } = ctx,
    ladder = composeMatrix(IDENTITY_MATRIX, -0.895, 0, 5.576, 0.013),
    rustMat = useMat("rust", 14858121),
    woodMat = useMat("wood", 12030309),
    paintMat = useMat("paint", 6586490);
  for (const p of MIRROR_SIGNS) {
    const m = p * 0.193;
    if (p > 0) addStockBox(ladder, paintMat, m, 0.046, 0, 0.056, 0.091, 3.257);
    else {
      addBrokenPlank(composeMatrix(ladder, m, 0.053, -0.329, -PI / 2), ctx, 2.597, 0.089, 0.056, 9791046, 1);
      addBrokenPlank(
        composeMatrix(ladder, m + 0.046, 0.05, 1.343, 1.463),
        ctx,
        0.681,
        0.09,
        0.056,
        11766363,
        2,
      );
    }
    for (const h of [-1.57, 1.589])
      addStockBox(ladder, rustMat, m + (p < 0 && h > 0 ? 0.067 : 0), 0.052, h, 0.064, 0.101, 0.082);
    for (const h of [-1.179, 0.801]) {
      addStockBox(ladder, rustMat, m, 0.051, h, 0.059, 0.096, 0.056);
      addStockCylinder(ladder, useMat("metal", SQUAT_IRON), m, 0.104, h, 0.009, 0.012, 6);
    }
  }
  for (let p = 0; p < 10; p++) {
    const m = (p - 4.5) * 0.303;
    if (p === 7 || p === 8) {
      addBrokenPlank(
        composeMatrix(ladder, 0.103, 0.057, m + 0.02, PI + 0.382),
        ctx,
        0.211,
        0.041,
        0.046,
        8742471,
        3,
      );
      continue;
    }
    addStockPathTube(
      ladder,
      woodMat,
      [
        [-0.183, 0.057, m],
        [0.176, 0.057, m + 0.009],
      ],
      0.021,
      8,
    );
    for (const h of MIRROR_SIGNS) {
      const g = composeMatrix(ladder, 0.225 * h, 0.057, m, 0, 0, PI / 2);
      addStockCylinder(g, rustMat, 0, 0, 0, 0.015, 0.013, 6);
    }
  }
  const coilPoints = Array.from(
    {
      length: 52,
    },
    (p, m) => {
      const h = m / 51,
        g = 2.724 * TAU * h;
      return [0.145 * cos(g) + 0.045 * h, 0.085 + 0.039 * h + 0.016 * sin(g * 2), 0.469 * sin(g) - 0.281];
    },
  );
  addStockPathTube(ladder, useMat("fabric", 12954744), coilPoints, 0.012, 6);
  addStockSplineTube(
    ladder,
    useMat("fabric", 9925958),
    [
      coilPoints[0],
      [0.128, 0.104, -0.409],
      [0.179, 0.121, -0.881],
      [0.031, 0.099, -0.966],
      [-0.045, 0.076, -0.894],
      [-0.126, 0.04, -1.167],
      [-0.118, 0.023, -1.499],
      [-0.124, 0.016, -1.709],
      [0.021, 0.028, -1.778],
      [0.156, 0.027, -1.614],
      [0.187, 0.026, -1.919],
    ],
    0.011,
    31,
    5,
  );
  addSquatDrapedCloth(
    composeMatrix(ladder, 0, 0, 0.717, 0.11),
    useMat("rag", 12228980),
    [
      [-0.006, 0.087, -0.487],
      [0.011, 0.124, -0.313],
      [-0.023, 0.139, -0.159],
      [-0.024, 0.108, -0.056],
      [0.021, 0.095, 0.073],
      [0.031, 0.076, 0.25],
      [0.061, 0.014, 0.417],
    ],
    0.379,
    atlas2x2Uv(0),
    11.38,
    14,
    18,
  );
  const broomGroup = composeMatrix(IDENTITY_MATRIX, -0.896, 0, -4.455, -0.046),
    handleGroup = composeMatrix(broomGroup, 0, 0.044, -0.1, 0, 1.58);
  addStockCylinder(handleGroup, woodMat, 0, 0, 0, 0.016, 1.725, 9);
  addStockCylinder(handleGroup, useMat("fabric", 5389871), 0, -0.753, 0, 0.022, 0.171, 8);
  addStockCylinder(handleGroup, rustMat, 0, 0.844, 0, 0.026, 0.13, 9);
  addStockBox(broomGroup, paintMat, 0, 0.066, 0.829, 0.426, 0.048, 0.095, 0.186);
  for (let p = 0; p < 19; p++)
    addStockBox(
      broomGroup,
      useMat("fabric", SQUAT_EARTH_TONES[p % 6]),
      (p - 9) * 0.021,
      0.029,
      0.829 - (p - 9) * 0.004,
      0.022,
      0.052,
      0.077,
      0,
      0.074 * sin(p),
    );
  const bucketGroup = composeMatrix(IDENTITY_MATRIX, -0.886, 0, -3.035, 0.407),
    ironMat = useMat("iron", 12101513);
  addStockLathe(
    bucketGroup,
    ironMat,
    [
      [0.114, 0],
      [0.126, 0.026],
      [0.163, 0.286],
      [0.168, 0.291],
      [0.164, 0.303],
      [0.156, 0.299],
      [0.155, 0.281],
      [0.12, 0.042, 0.267],
    ],
    16,
  );
  addStockDisc(bucketGroup, useMat("rust", 7754045), 0, 0.05, 0, 0.121, 15);
  addStockRingTube(bucketGroup, ironMat, 0, 0.076, 0, 0.137, 0.004, 16, 5);
  const handlePoints = Array.from(
    {
      length: 15,
    },
    (p, m) => [0.165 * cos((m * PI) / 14), 0.226 - 0.083 * sin((m * PI) / 14), 0.181 * sin((m * PI) / 14)],
  );
  addStockPathTube(bucketGroup, rustMat, handlePoints, 0.004, 5);
  addSquatDrapedCloth(
    bucketGroup,
    useMat("rag", 11901297),
    [
      [0.007, 0.122, -0.07],
      [0.018, 0.228, 0.039],
      [0.014, 0.327, 0.122],
      [0.003, 0.269, 0.183],
      [0.012, 0.094, 0.211],
      [0.003, 0.014, 0.249],
    ],
    0.22,
    atlas2x2Uv(1),
    5.41,
    11,
    13,
  );
  const boardsGroup = composeMatrix(IDENTITY_MATRIX, -0.881, 0, 11.488, -0.189);
  addBook(composeMatrix(boardsGroup, 0.041, 0.021, 0.022, 0, PI / 2), ctx, 12624724, 0.321, 0.52, true);
  addBook(
    composeMatrix(boardsGroup, -0.017, 0.067, -0.057, 0.356, PI / 2 + 0.011),
    ctx,
    4812911,
    0.312,
    0.493,
  );
  const towelRollGroup = composeMatrix(boardsGroup, -0.091, 0.127, 0.057, 0.003, PI / 2);
  buildRolledTowel(towelRollGroup, useMat("canvas"), atlas2x2Uv(3), 0.045, 0.457, 2.4);
  addSodaCan(boardsGroup, ctx, 0.163, 0.001, 0.419, -0.419, 0, true);
  const ragGroup = composeMatrix(IDENTITY_MATRIX, -0.873, 0, -11.804, -0.089);
  addSquatDrapedCloth(
    ragGroup,
    useMat("fabricScan", 12038025),
    [
      [-0.029, 0.026, -0.411],
      [-0.061, 0.09, -0.24],
      [-0.024, 0.109, -0.067],
      [0.089, 0.043, 0.15],
      [0.056, 0.073, 0.301],
      [0.017, 0.022, 0.468],
    ],
    0.305,
    atlas2x2Uv(2),
    7.249,
    13,
    16,
  );
  addBottle(ragGroup, ctx, 0.067, 0.002, -0.481, 2.96, 2, true);
  addStockWrinkledSheet(
    ragGroup,
    useMat("label"),
    -0.02,
    0.001,
    0.68,
    0.193,
    0.227,
    -0.03,
    insetAtlasRectUv(0, 0.5, 0.5, 0.5),
  );
}
function addHandCartScene(ctx) {
  const { use: useMat } = ctx,
    cart = composeMatrix(IDENTITY_MATRIX, 1.377, 0, -13.183, -0.236),
    rustMat = useMat("rust", 12554846),
    paintMat = useMat("paint", 5206116),
    axleGroup = composeMatrix(cart, 0, 0.151, -0.026, 0, 0, PI / 2);
  addStockCylinder(axleGroup, rustMat, 0, 0, 0, 0.028, 0.743, 10);
  for (const i of MIRROR_SIGNS) {
    const u = composeMatrix(axleGroup, 0, 0.317 * i, 0);
    addStockLathe(
      u,
      useMat("matte", 3551527),
      [
        [0.082, -0.034],
        [0.139, -0.031],
        [0.151, -0.023],
        [0.151, 0.024],
        [0.137, 0.034],
        [0.079, 0.034],
      ],
      14,
    );
    addStockCylinder(u, paintMat, 0, 0, 0, 0.102, 0.049, 12);
    addStockCylinder(u, rustMat, 0, 0, 0, 0.048, 0.083, 9);
    for (let b = 0; b < 5; b++)
      addStockCylinder(
        u,
        rustMat,
        0.071 * sin((b * TAU) / 5),
        i * 0.027,
        0.071 * cos((b * TAU) / 5),
        0.008,
        0.013,
        6,
      );
    addStockBox(cart, rustMat, i * 0.238, 0.163, 0.012, 0.071, 0.091, 0.192);
  }
  const frameGroup = composeMatrix(cart, 0, 0.061, 0.112, 0, -0.203);
  for (const i of MIRROR_SIGNS) {
    const u = i * 0.232;
    addStockPathTube(
      frameGroup,
      paintMat,
      [
        [u, 0, 0],
        [u, 1.021, 0],
        [u, 1.209, -0.017],
        [u, 1.267, -0.056],
        [u, 1.299, -0.129],
        [u, 1.299, -0.255],
      ],
      0.025,
      8,
    );
    addStockPathTube(
      frameGroup,
      useMat("matte", SQUAT_DARK_MATTE),
      [
        [u, 1.299, -0.125],
        [u, 1.299, -0.263],
      ],
      0.034,
      9,
    );
    addStockBox(frameGroup, rustMat, u, 0.481, -0.042, 0.022, 0.941, 0.024);
  }
  for (const i of [0.018, 0.26, 0.623, 0.927, 1.203])
    addStockBox(frameGroup, paintMat, 0, i, -0.024, 0.462, 0.056, 0.031);
  addStockBox(frameGroup, rustMat, 0, 0.018, 0.193, 0.591, 0.033, 0.419);
  for (let i = 0; i < 2; i++) {
    const u = composeMatrix(frameGroup, i ? -0.02 : 0, 0.035 + 0.31 * i, 0.286, i ? 0.071 : -0.021);
    addSquatWoodenCrate(u, ctx, 0.604, 0.467, 0.31, [10319698, 11175780][i]);
    addStockQuad(
      u,
      useMat("news", 13286044),
      0.036,
      0.159,
      0.235,
      0.141,
      0.069,
      atlas3x2Uv(i === 0 ? 4 : 1),
      0.063,
    );
    for (const b of MIRROR_SIGNS) addStockBox(u, rustMat, b * 0.267, 0.166, 0.237, 0.016, 0.274, 0.006);
    if (i > 0)
      for (let b = 0; b < 6; b++)
        addBottle(u, ctx, 0.153 * ((b % 3) - 1), 0.027, 0.179 * (floor(b / 3) - 0.5), -0.525 + b * 0.278, 2);
  }
  const fabricMat = useMat("fabric", 11368258);
  for (const i of MIRROR_SIGNS) {
    const u = i * 0.16;
    addStockPathTube(
      frameGroup,
      fabricMat,
      [
        [u, 0.014, -0.02],
        [u, 0.007, 0.432],
        [u, 0.051, 0.512],
        [u, 0.649, 0.547],
        [u, 0.686, 0.41],
        [u, 0.708, 0.095],
        [u, 0.668, -0.026],
        [u, 0.019, -0.044],
      ],
      0.011,
      5,
    );
    addStockBox(frameGroup, rustMat, u, 0.414, 0.542, 0.048, 0.076, 0.018);
  }
  addStockSplineTube(
    frameGroup,
    fabricMat,
    [
      [-0.156, 0.423, 0.542],
      [-0.118, 0.302, 0.621],
      [-0.043, 0.161, 0.583],
      [0.031, 0.024, 0.662],
      [-0.054, -0.153, 0.829],
      [-0.202, -0.242, 0.959],
      [-0.223, -0.253, 1.043],
    ],
    0.007,
    19,
    5,
  );
  ctx.block(cart, 0.694, 0.997, 0, 0.211);
  const toppledCrateGroup = composeMatrix(IDENTITY_MATRIX, 1.662, 0, -11.919, -1.92, 0, PI / 2 + 0.065);
  buildGroundedProp(toppledCrateGroup, ctx, (i) =>
    addSquatWoodenCrate(i, ctx, 0.643, 0.469, 0.32, 11373154, true),
  );
  ctx.block(composeMatrix(IDENTITY_MATRIX, 1.711, 0, -11.762, -1.92), 0.337, 0.478);
  for (const [i, u, b, d, c] of [
    [1.207, -11.787, -1.621, 1, true],
    [1.442, -11.419, 1.038, 0, true],
    [1.777, -11.416, 0.638, 2, false],
    [1.101, -11.816, -0.347, 0, false],
    [0.976, -11.335, -0.671, 2, true],
    [2.019, -11.885, -0.007, 0, false],
    [1.113, -12.09, -1.916, 0, true],
  ])
    addBottle(IDENTITY_MATRIX, ctx, i, c ? 0.0012 : 0, u, b, d, c);
  addStockWrinkledSheet(
    IDENTITY_MATRIX,
    useMat("news"),
    1.296,
    0.002,
    -11.142,
    0.268,
    0.298,
    0.631,
    atlas3x2Uv(5),
  );
}
function addFallenBenchScene(ctx) {
  const { use: useMat } = ctx,
    bench = composeMatrix(IDENTITY_MATRIX, 4.35, 0, -9.613, -1.352),
    enamelMat = useMat("enamel", 12696220),
    rustMat = useMat("rust", 11173710),
    tippedGroup = composeMatrix(bench, 0, 0, 0, 0, -1.249, 0.121);
  buildGroundedProp(tippedGroup, ctx, (x) => {
    for (const r of MIRROR_SIGNS) {
      const i = 0.813 * r;
      addStockPathTube(
        x,
        enamelMat,
        [
          [i, 0.016, 0.239],
          [i, 0.016, 0.173],
          [i, 0.339, 0.157],
          [i, 0.403, 0.108],
          [i, 0.409, -0.132],
          [i, 0.346, -0.163],
          [i, 0.036, -0.184],
          [i, 0.021, -0.245],
        ],
        0.019,
        7,
      );
      addStockBox(x, rustMat, i, 0.408, 0, 0.066, 0.029, 0.481);
      for (const u of MIRROR_SIGNS) addStockBox(x, rustMat, i, 0.018, 0.214 * u, 0.106, 0.017, 0.136);
    }
    for (const r of MIRROR_SIGNS)
      addStockPathTube(
        x,
        enamelMat,
        [
          [-0.824, 0.158, 0.17 * r],
          [0.06, 0.153, 0.177 * r],
          [0.826, 0.161, 0.173 * r],
        ],
        0.016,
        6,
      );
    for (let r = 0; r < 4; r++) {
      const i = (r - 1.5) * 0.117;
      if (r === 2) {
        addBrokenPlank(composeMatrix(x, -0.596, 0.437, i), ctx, 0.944, 0.036, 0.106, SQUAT_EARTH_TONES[1], 1);
        addBrokenPlank(
          composeMatrix(x, 0.687, 0.441, i, PI + 0.018),
          ctx,
          0.77,
          0.038,
          0.101,
          SQUAT_EARTH_TONES[3],
          3,
        );
      } else {
        const u = [6586478, 8556918, 9861199, 5993586][r];
        addStockBox(x, useMat("paint", u), 0, 0.441, i, 2.127, 0.039, 0.106);
      }
      for (const u of MIRROR_SIGNS) addStockCylinder(x, rustMat, 0.814 * u, 0.461, i, 0.008, 0.006, 6);
    }
  });
  ctx.block(bench, 2.064, 0.596, 0, -0.189);
  const brokenPlankGroup = composeMatrix(bench, -0.131, 0, 0.238, -0.074);
  addBrokenPlank(
    composeMatrix(brokenPlankGroup, 0, 0.023, 0.013, 0.043),
    ctx,
    1.294,
    0.046,
    0.138,
    12361849,
    3,
  );
  addBrokenPlank(
    composeMatrix(brokenPlankGroup, -0.018, 0.069, 0.021, -0.173),
    ctx,
    1.379,
    0.053,
    0.041,
    9600098,
    2,
  );
  addSquatDrapedCloth(
    composeMatrix(brokenPlankGroup, -0.417, 0, 0.016),
    useMat("rag", 12425081),
    [
      [-0.02, 0.049, -0.229],
      [0, 0.306, -0.179],
      [0.021, 0.39, -0.089],
      [0.034, 0.261, 0.052],
      [0.049, 0.117, 0.146],
      [0.063, 0.041, 0.271],
      [0.042, 0.019, 0.372],
    ],
    0.413,
    atlas2x2Uv(3),
    6.381,
    14,
    18,
    useMat("fabric", SQUAT_EARTH_TONES[2]),
  );
  addSodaCan(bench, ctx, 0.094, 0, 0.428, 1.347, 1);
  addSodaCan(bench, ctx, 0.233, 0.001, 0.479, 0.875, 2, true);
  addBottle(bench, ctx, -0.046, 0.001, 0.751, -1.217, 0, true);
  buildCushion(composeMatrix(bench, 0.838, 0, 0.257, -0.56), ctx, 0.115, 0.674);
}
function addLeaningLockerScene(ctx) {
  const { use: useMat } = ctx,
    rng = ctx.rng(913025),
    locker = composeMatrix(IDENTITY_MATRIX, 1.501, 0, 13.567, -2.962),
    rustMat = useMat("rust", 11759432),
    paintMat = useMat("paint", 11905925),
    leaningFrame = composeGroundedMatrix(locker, 0, 0.137, 0.821, 1.986, 0.063, 0.078, -0.178, 0.026);
  for (const c of MIRROR_SIGNS) {
    addStockBox(leaningFrame, paintMat, c * 0.362, 0, 0, 0.097, 1.986, 0.061);
    addStockBox(leaningFrame, paintMat, 0, c * 0.922, 0, 0.664, 0.142, 0.061);
    addStockBox(leaningFrame, rustMat, c * 0.353, 0.418, 0.041, 0.092, 0.259, 0.017);
    for (const f of MIRROR_SIGNS)
      addStockCylinder(
        composeMatrix(leaningFrame, 0.352 * c, 0.418 + f * 0.094, 0.054, 0, PI / 2),
        rustMat,
        0,
        0,
        0,
        0.012,
        0.014,
        7,
      );
  }
  addStockBox(leaningFrame, paintMat, 0, -0.013, 0, 0.663, 0.147, 0.058);
  for (const c of MIRROR_SIGNS) {
    const f = c * 0.455;
    addStockBox(leaningFrame, useMat("paint", c === 1 ? 8886920 : 10266504), 0, f, 0, 0.652, 0.833, 0.019);
    for (const p of MIRROR_SIGNS) {
      addStockBox(leaningFrame, paintMat, p * 0.306, f, 0.027, 0.02, 0.807, 0.029);
      addStockBox(leaningFrame, paintMat, 0, f + p * 0.386, 0.027, 0.616, 0.026, 0.031);
    }
  }
  const latchGroup = composeMatrix(leaningFrame, 0.366, -0.069, 0.046);
  addStockBox(latchGroup, useMat("iron", SQUAT_BRASS), 0, 0, 0, 0.071, 0.192, 0.019);
  addStockPathTube(
    latchGroup,
    rustMat,
    [
      [0, 0.039, 0],
      [0, 0.039, 0.037],
      [-0.021, 0.031, 0.067],
      [-0.142, 0.006, 0.071],
    ],
    0.012,
    7,
  );
  const tileCrateGroup = composeMatrix(locker, 0, 0, 0.586, 0.086);
  ctx.block(locker, 0.804, 1.012, 0, 0.434);
  addSquatWoodenCrate(tileCrateGroup, ctx, 0.728, 0.436, 0.297, 11241312, true);
  const tileColors = [5014390, 12632488, 7248536, 12562833, 12499884];
  for (let c = 0; c < 30; c++) {
    const f = composeMatrix(
      tileCrateGroup,
      (c - 15) * 0.019,
      0.164,
      0.027 + 0.007 * rng(),
      0.025,
      -0.03,
      0.024 + (0.196 * max(0, c - 18)) / 12,
    );
    addStockBox(f, useMat("tile", tileColors[c % 5]), 0, 0, 0, 0.014, 0.283, 0.264);
    addStockBox(f, useMat("concrete", 13415308), 0.009, 0, 0, 0.004, 0.279, 0.262);
  }
  for (const [c, f, p, m] of [
    [-0.508, 0.273, 7, 0.412],
    [-0.644, 0.027, 13, 0.157],
    [0.521, 0.046, 4, -0.431],
    [0.267, 0.522, 3, 1.123],
  ])
    for (let h = 0; h < p; h++) {
      const g = composeMatrix(
        tileCrateGroup,
        c + 0.021 * rng(),
        h * 0.016,
        f + 0.041 * rng(),
        m + 0.32 * rng(),
      );
      addStockBox(g, useMat("tile", tileColors[h % 5]), 0, 0.008, 0, 0.265, 0.015, 0.263);
    }
  const poleRustMat = useMat("rust", 11568215);
  for (let c = 0; c < 4; c++) {
    const f = 1.179 + 0.231 * c,
      p = composeMatrix(locker, -0.521 - c * 0.069, 0.011, 0.405, -0.016, -0.205, -0.18);
    addStockLathe(
      p,
      poleRustMat,
      [
        [0.031, 0],
        [0.031, f - 0.069],
        [0.041, f - 0.067],
        [0.041, f],
        [0.034, f],
        [0.026, f - 0.08, 0.371],
      ],
      9,
    );
    addStockDisc(p, useMat("matte", 3418138), 0, f - 0.065, 0, 0.029, 9);
  }
  const poleGroup = composeMatrix(locker, -0.373, 0.041, 1.179, 0.191);
  for (let c = 0; c < 3; c++) {
    const f = composeMatrix(
        poleGroup,
        -0.089 * c,
        c === 2 ? 0.069 : 0,
        (c === 2 ? 0.5 : c) * 0.102,
        0.021,
        0,
        PI / 2,
      ),
      p = 0.577 + 0.139 * c;
    addStockLathe(
      f,
      poleRustMat,
      [
        [0.031, -p],
        [0.041, -p],
        [0.041, 0.051 - p],
        [0.036, 0.051 - p],
        [0.036, p],
        [0.026, p],
        [0.021, p - 0.077, 0.331],
      ],
      10,
    );
    addStockDisc(f, useMat("matte", 3481622), 0, p - 0.054, 0, 0.029, 10);
  }
  const hosePoints = Array.from(
    {
      length: 51,
    },
    (c, f) => {
      const p = f / 50,
        m = p * TAU * 3.061;
      return [
        0.374 + 0.108 * p + 0.167 * cos(m),
        0.018 + 0.027 * p + 0.009 * cos(m * 3 + p),
        1.138 + 0.264 * sin(m),
      ];
    },
  );
  addStockPathTube(locker, useMat("plastic", 3351323), hosePoints, 0.011, 5);
  addSquatBucket(composeMatrix(locker, 0.488, 0, 0.898, -0.173), ctx, 0.105, 0.167, 7568744);
  addSquatBucket(composeMatrix(locker, -0.827, 0, 0.615, 2.638), ctx, 0.112, 0.187, 13745043, true);
  addStockWrinkledSheet(
    locker,
    useMat("news"),
    0.021,
    0.002,
    0.965,
    0.201,
    0.179,
    0.331,
    atlas3x2Uv(1),
    0.012,
  );
}
function addCardboardBoxScene(ctx) {
  const { use: useMat } = ctx;
  for (const [boxIndex, [boxX, boxZ, boxYaw]] of [
    [1.301, -6.189, -0.996],
    [1.226, 4.331, -1.416],
  ].entries()) {
    const boxGroup = composeMatrix(IDENTITY_MATRIX, boxX, 0, boxZ, boxYaw),
      boxPaperMat = useMat("paper", boxIndex ? 12164203 : 9727305);
    ctx.block(boxGroup, 0.483, 0.362);
    addStockBox(boxGroup, boxPaperMat, 0, 0.005, 0, 0.501, 0.01, 0.367);
    for (const r of MIRROR_SIGNS) {
      addStockBox(boxGroup, boxPaperMat, 0.244 * r, 0.152, 0, 0.009, 0.303, 0.357);
      addStockBox(boxGroup, boxPaperMat, 0, 0.149, 0.181 * r, 0.494, 0.291, 0.009);
      const i = composeMatrix(boxGroup, 0, 0.291, 0.181 * r, r === 1 ? 0 : PI);
      addGridSurface(
        i,
        useMat("news", 10978388),
        6,
        4,
        (b, d) => [
          (b - 0.5) * 0.49,
          0.056 * d - 0.129 * d * d + 0.029 * sin(7 * b + 3 * d) * d,
          (0.112 + 0.012 * cos(5 * b)) * d,
          0.67 + 0.14 * d,
        ],
        atlas3x2Uv(4),
      );
      const u = r !== 2 * boxIndex - 1;
      addStockBox(
        boxGroup,
        boxPaperMat,
        r * (u ? 0.293 : 0.166),
        0.303,
        0,
        0.009,
        u ? 0.139 : 0.168,
        0.354,
        0,
        0,
        r * (u ? -2.36 : 1.324),
      );
    }
    for (let r = 0; r < 13; r++) {
      const i = composeMatrix(
        boxGroup,
        0.016 * sin(r),
        0.023 + 0.022 * r,
        0.006 * cos(r * 3),
        0.119 * sin(r * 7),
      );
      addStockBox(i, useMat("paper", SQUAT_EARTH_TONES[r % 6]), 0, 0, 0, 0.386, 0.02, 0.25);
      addStockWrinkledSheet(
        i,
        useMat("news"),
        0,
        0.011,
        0,
        0.387,
        0.256,
        0.013,
        atlas3x2Uv((r + boxIndex) % 6),
        0.007,
      );
    }
    if (boxIndex) {
      addSodaCan(boxGroup, ctx, -0.089, 0.306, 0.009, -0.61, 1);
      addStockWrinkledSheet(
        boxGroup,
        useMat("label"),
        0.113,
        0.317,
        0.061,
        0.163,
        0.211,
        0.174,
        insetAtlasRectUv(0, 0.5, 0.5, 0.5),
      );
    } else {
      addBottle(boxGroup, ctx, -0.123, 0.308, 0.038, 1.463, 2, true);
      addBottle(boxGroup, ctx, -0.32, 0.002, 0.067, -0.942, 0, true);
    }
    for (let r = 0; r < 5; r++) {
      const i = composeMatrix(
        boxGroup,
        -0.42 + 0.103 * r,
        0.002 + 0.003 * r,
        0.278 + 0.109 * sin(7 * r),
        r * 0.46 - 0.63,
      );
      addStockWrinkledSheet(
        i,
        useMat("news"),
        0,
        0,
        0,
        0.237,
        0.199,
        0.067,
        atlas3x2Uv((r + boxIndex) % 6),
        0.016,
      );
    }
  }
}
function buildClutterScene(target, options) {
  const ctx = createSquatKit(options);
  buildArmchair(ctx);
  buildCrateAndDuffelCorner(ctx);
  buildMakeshiftKitchen(ctx);
  addWheelbarrowScene(ctx);
  addBedFrameScene(ctx);
  addDeckchairCorner(ctx);
  addSunLoungerScene(ctx);
  addMusicCorner(ctx);
  addCampfireCookingSpot(ctx);
  addBagPileScenes(ctx);
  addFallenLadderScene(ctx);
  addHandCartScene(ctx);
  addFallenBenchScene(ctx);
  addLeaningLockerScene(ctx);
  addCardboardBoxScene(ctx);
  ctx.finish(target);
}
export {
  buildInteriorRooms,
  buildClutterScene,
  buildCourtyardDebris,
  buildAnnexAndHallRooms,
  buildBasinCollapse,
  buildDemolitionYard,
};
