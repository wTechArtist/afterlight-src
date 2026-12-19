import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Uint16BufferAttribute,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { surfaceLattice } from "../data/textiles.js";
const remapHallTriangleToAnnexSector = (sectorName, centroidX, centroidY, centroidZ) =>
  sectorName === "hall" && centroidX > 5.85 && centroidY < 3.51 && Math.abs(centroidZ) < 10.5
    ? "annex"
    : sectorName;
function computeIndexRangeBounds(positionAttr, indexArray, rangeStart, rangeEnd) {
  const boundsBox = new Box3(),
    tmpPoint = new Vector3();
  for (let x = rangeStart; x < rangeEnd; x++)
    boundsBox.expandByPoint(tmpPoint.fromBufferAttribute(positionAttr, indexArray[x]));
  return boundsBox;
}
function splitDrawRangesBySector(geometry, ranges) {
  const positionAttr = geometry.attributes.position,
    positionArray = positionAttr.array,
    indexArray = geometry.index.array,
    sortedIndexArray = new indexArray.constructor(indexArray.length),
    sectorRanges = [];
  for (const rangeItem of ranges) {
    const { sector: sectorName, start: rangeStart, end: rangeEnd } = rangeItem;
    if (rangeStart === rangeEnd) continue;
    if (rangeEnd - rangeStart < 3600 && sectorName !== "hall") {
      sectorRanges.push({
        sector: sectorName,
        start: rangeStart,
        end: rangeEnd,
        box: computeIndexRangeBounds(positionAttr, indexArray, rangeStart, rangeEnd),
      });
      continue;
    }
    const cellByKey = new Map(),
      cellIdOfTriangle = new Uint32Array((rangeEnd - rangeStart) / 3),
      cellList = [],
      cellScale = 1 / (3 * (sectorName === "yard" ? 8 : 5.5)),
      useCellGrid = rangeEnd - rangeStart > 6300;
    for (let w = rangeStart, g = 0; w < rangeEnd; w += 3, g++) {
      const y = 3 * indexArray[w],
        M = 3 * indexArray[w + 1],
        z = 3 * indexArray[w + 2],
        sumX = positionArray[y] + positionArray[M] + positionArray[z],
        sumY = positionArray[y + 1] + positionArray[M + 1] + positionArray[z + 1],
        sumZ = positionArray[y + 2] + positionArray[M + 2] + positionArray[z + 2],
        triangleSector = remapHallTriangleToAnnexSector(sectorName, sumX / 3, sumY / 3, sumZ / 3),
        cellKey =
          (useCellGrid
            ? Math.floor(sumX * cellScale) +
              Math.floor(sumZ * cellScale) * 256 +
              Math.floor(sumY * cellScale) * 65536
            : 0) + (triangleSector === sectorName ? 0 : 16777216);
      let cellEntry = cellByKey.get(cellKey);
      if (!cellEntry) {
        cellEntry = {
          count: 0,
          id: cellList.length,
          sector: triangleSector,
          key: cellKey,
        };
        cellByKey.set(cellKey, cellEntry);
        cellList.push(cellEntry);
      }
      cellIdOfTriangle[g] = cellEntry.id;
      cellEntry.count += 3;
    }
    if (cellList.length === 1) {
      sectorRanges.push({
        sector: cellList[0].sector,
        start: rangeStart,
        end: rangeEnd,
        box: computeIndexRangeBounds(positionAttr, indexArray, rangeStart, rangeEnd),
      });
      continue;
    }
    const sortedCells = cellList.slice().sort((w, g) => w.key - g.key);
    let writeCursor = rangeStart;
    for (const w of sortedCells) {
      w.start = w.next = writeCursor;
      writeCursor += w.count;
    }
    for (let w = rangeStart, g = 0; w < rangeEnd; w += 3, g++) {
      const y = cellList[cellIdOfTriangle[g]],
        M = y.next;
      sortedIndexArray[M] = indexArray[w];
      sortedIndexArray[M + 1] = indexArray[w + 1];
      sortedIndexArray[M + 2] = indexArray[w + 2];
      y.next = M + 3;
    }
    indexArray.set(sortedIndexArray.subarray(rangeStart, rangeEnd), rangeStart);
    for (const w of sortedCells) {
      const g = computeIndexRangeBounds(positionAttr, indexArray, w.start, w.next);
      sectorRanges.push({
        sector: w.sector,
        start: w.start,
        end: w.next,
        box: g,
      });
    }
  }
  return sectorRanges;
}
const LIGHT_VOLUME_GRID = {
    size: [92, 52, 173],
    corner: [-14.95, -2.91, -31.9],
    spacing: 0.29,
  },
  SUN_POWER_RGB = [15.8, 8.29, 3.48],
  LIGHT_PROBE_CENTERS = [
    [-6.5, -0.51, -9],
    [-6.5, -0.51, -3],
    [-6.5, -0.51, 3],
    [-6.5, -0.51, 9],
    [-5.1, 2.14, -12],
    [-5.1, 2.14, -4],
    [-5.1, 2.14, 4],
    [-5.1, 2.14, 12],
    [2.28, 5.97, -0.6],
    [7.6, 1.66, -7],
    [7.6, 1.66, 0],
    [7.6, 1.66, 7],
    [-6.45, 1.62, -21.24],
    [-6.49, 1.62, -28.27],
    [-10.84, 1.7, -20.56],
    [-10.84, 1.7, -28.54],
    [0.36, 1.64, -21.28],
    [0.1, 1.67, -29.17],
    [-17.2, 2.32, -1.69],
    [12.15, 2.38, 0.22],
  ],
  GARDEN_LIGHT_GRID = {
    size: [128, 32, 112],
    corner: [-38.5, -1.394, -35.9],
    spacing: 0.52,
  },
  COURT_LIGHTMAP_RECTS = [
    {
      x: -14.8,
      z: -18.5,
      width: 22.3,
      length: 37,
      density: 19,
    },
    {
      x: 25.5,
      z: -12,
      width: 15.05,
      length: 24,
      density: 13,
    },
  ],
  POOL_WATER_SURFACE_Y = -2.645,
  poolFloorYAtZ = (zPos) => Math.min(-1.12, Math.max(-2.72, -2.72 + (zPos + 6.5) * (1.6 / 12)));
function buildPoolBasin(poolGroup, kit) {
  const rngNext = kit.rng(662631);
  function addPoolBox(n, e, s, c, i, p, b, h, m, w = 0) {
    const boxMesh = kit.box(poolGroup, n, 16777215, e, s, c, i, p, b);
    Object.assign(boxMesh.userData, {
      chart: m,
      coating: h,
      wet: w,
      uvOffset: [rngNext(), rngNext()],
    });
    return boxMesh;
  }
  for (const [n, e, s, c] of [
    [-13.16, 0, 2.68, 35],
    [2.16, 0, 6.68, 35],
    [-6.5, -15.16, 10.64, 4.68],
    [-6.5, 15.16, 10.64, 4.68],
  ]) {
    const i = addPoolBox("deck", n, -0.124, e, s, 0.248, c, 0, [2], 1);
    i.userData.density = 25;
  }
  addPoolBox("floor", 8.05, -0.1, 0, 4.51, 0.2, 21, 0, [2], 1).userData.sector = "annex";
  addPoolBox("concrete", 5.6475, -0.1, 0, 0.295, 0.2, 21, 0, [2]).userData.sector = "shell";
  const rampAngle = Math.atan(1.6 / 12),
    addRamp = (n, e, s, c = 0) => {
      const i = addPoolBox(
        "ivory",
        -6.5,
        e - 0.085 * Math.cos(c),
        n + 0.085 * Math.sin(c),
        10,
        0.17,
        s,
        6,
        [2],
        2,
      );
      i.rotation.x = -c;
      i.userData.density = 34;
    };
  addRamp(-9.5, -2.72, 6);
  addRamp(-0.5, -1.92, Math.hypot(1.6, 12), rampAngle);
  addRamp(9, -1.12, 7);
  const addLagoonWall = (n, e, s, c, i) => {
    const p = addPoolBox("lagoon", n, -1.43, e, s, 2.69, c, 5, [i]);
    p.userData.density = 32;
  };
  addLagoonWall(-11.66, 0, 0.32, 25, 0);
  addLagoonWall(-1.34, 0, 0.32, 25, 1);
  addLagoonWall(-6.5, -12.66, 10.64, 0.32, 4);
  addLagoonWall(-6.5, 12.66, 10.64, 0.32, 5);
  for (let n = 0; n < 6; n++) {
    const e = -0.16 * (n + 1),
      s = 12.5 - 0.34 * (n + 0.5),
      c = addPoolBox("ivory", -6.5, e - 0.087, s, 5.2, 0.174, 0.34, 7, [2, 5, 0, 1]);
    c.userData.density = 35;
    for (let i = 0; i < 20; i++) {
      if (rngNext() < 0.055) continue;
      const p = kit.box(
        poolGroup,
        "lagoon",
        rngNext() > 0.14 ? 2970968 : 11844531,
        -9.1 + (i + 0.5) * 0.26,
        e + 0.0017,
        s - 0.139,
        0.256,
        0.004,
        0.057,
      );
      p.userData.uvOffset = [rngNext(), rngNext()];
    }
    if (n < 5)
      for (const i of [-9.04, -3.96])
        addPoolBox("lagoon", i, (e - 0.174 - 1.12) * 0.5, s, 0.12, e + 1.12 - 0.174, 0.34, 5, [0, 1, 5]);
  }
  const waterEdgeZ = -6.5 + (POOL_WATER_SURFACE_Y + 2.72) * 7.5,
    waterSurface = new Mesh(
      new PlaneGeometry(9.998, waterEdgeZ + 12.499),
      kit.mat("blackwater", 16777215, {
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        roughness: 0.08,
      }),
    );
  waterSurface.rotation.x = -Math.PI * 0.5;
  waterSurface.position.set(-6.5, POOL_WATER_SURFACE_Y, (waterEdgeZ - 12.499) / 2);
  waterSurface.renderOrder = 9;
  Object.assign(waterSurface.userData, {
    wet: 3,
    noShadow: true,
    noBake: true,
  });
  poolGroup.add(waterSurface);
  buildPoolWallTileBands(poolGroup, kit, rngNext);
  buildPoolWallDrainRings(poolGroup, kit, rngNext);
  scatterLooseTilesInPool(poolGroup, kit, rngNext);
}
function buildPoolWallTileBands(poolGroup, kit, rngNext) {
  function makeTileGeometry(d) {
    const u = new RoundedBoxGeometry(d, 0.099, 0.324, 1, 0.018),
      { position: x, uv: l } = u.attributes;
    for (let a = 0; a < x.count; a++) {
      const n = x.getY(a),
        e = x.getZ(a);
      l.setXY(a, x.getX(a) + d * 0.5 + Math.abs(e) * 0.17, n + e * 0.89);
    }
    return u;
  }
  for (const [d, u, x, l, a] of [
    [-11.5, 0, Math.PI / 2, 25, 50],
    [-1.5, 0, -Math.PI / 2, 25, 50],
    [-6.5, -12.5, 0, 10.64, 22],
    [-6.5, 12.5, Math.PI, 10.64, 22],
  ]) {
    const n = new Group();
    n.rotation.y = x;
    n.position.set(d, 0, u);
    poolGroup.add(n);
    const e = l / a,
      tileGeometry = makeTileGeometry(e - 0.006);
    kit.box(n, "screed", 8813421, 0, -0.071, -0.161, l, 0.038, 0.317);
    for (let c = 0; c < a; c++) {
      const tileX = e * (c + 0.5) - l * 0.5,
        isLooseTile = rngNext() < 0.085;
      if (!isLooseTile || rngNext() < 0.58) {
        const h = new Mesh(tileGeometry, kit.mat("ivory", rngNext() < 0.73 ? 14605004 : 12366496));
        h.position.set(tileX, -0.039 - (isLooseTile ? 0.027 : 0), -0.144);
        h.rotation.z = (rngNext() - 0.5) * (isLooseTile ? 0.116 : 0.012);
        h.rotation.x = (rngNext() - 0.5) * (isLooseTile ? 0.22 : 0.008);
        h.userData.uvOffset = [rngNext() * 1.5, rngNext()];
        n.add(h);
        if (!isLooseTile && rngNext() > 0.18)
          kit
            .box(n, "lagoon", 7776418, tileX, h.position.y + 0.047, -0.209, e - 0.009, 0.008, 0.036)
            .rotation.copy(h.rotation);
      } else
        for (let h = 0; h < 3; h++)
          kit.box(
            n,
            "concrete",
            13416084,
            tileX + (h - 1) * 0.153,
            -0.049,
            -0.152,
            0.136,
            0.05 + rngNext() * 0.028,
            0.235,
            rngNext() * 0.12,
          );
      const jitteredX = tileX + (rngNext() - 0.5) * 0.013;
      kit.box(n, "iron", 2630943, tileX, 8e-4, -0.393, e, 0.003, 0.117);
      if (!(rngNext() < 0.06)) {
        for (const h of [-1, 1])
          kit.box(n, "iron", 8681311, jitteredX, 0.0055, -0.393 + h * 0.049, e - 0.006, 0.007, 0.012);
        for (let h = 0; h < 11; h++) {
          if (rngNext() < 0.039) continue;
          const m = jitteredX + ((h + 0.5) / 11 - 0.5) * e,
            w = kit.box(
              n,
              "iron",
              rngNext() > 0.23 ? 11315355 : 7558214,
              m,
              0.005,
              -0.393,
              0.014,
              0.009,
              0.094,
            );
          w.rotation.y = (rngNext() - 0.5) * 0.11;
        }
      }
    }
  }
}
function buildPoolWallDrainRings(poolGroup, kit, rngNext) {
  for (const f of [0, 1])
    for (let d = 0; d < 8; d++) {
      const fixtureZ = -10.89 + d * 3.13,
        fixtureGroup = new Group();
      fixtureGroup.rotation.y = f ? -Math.PI / 2 : Math.PI / 2;
      fixtureGroup.position.set(
        f ? -1.5 : -11.5,
        d % 2 ? -0.68 : Math.max(-1.23, poolFloorYAtZ(fixtureZ) + 0.37),
        fixtureZ,
      );
      poolGroup.add(fixtureGroup);
      const ringRadius = d % 2 ? 0.064 : 0.139,
        addTorusRing = (n, e, s, c = "iron") => {
          const i = new Mesh(new TorusGeometry(n, e, 6, 22), kit.mat(c, s));
          i.position.z = 0.013;
          fixtureGroup.add(i);
        };
      kit.rod(fixtureGroup, "matte", 2696736, [0, 0, -0.01], [0, 0, 0.012], ringRadius, 24);
      addTorusRing(ringRadius, 0.012, 7755589, "rust");
      addTorusRing(ringRadius * 0.834, 0.009, 12627342);
      if (d % 2)
        for (let n = -2; n <= 2; n++)
          kit.box(fixtureGroup, "iron", 8674627, 0, 0.017 * n, 0.018, 0.099 - 0.008 * n * n, 0.006, 0.008);
      else if (rngNext() < 0.73) {
        const n = kit.rod(fixtureGroup, "gloss", 9213831, [0, 0, 0.011], [0, 0, 0.024], 0.106, 24);
        n.userData.noShadow = true;
        for (let e = 0; e < 8; e++) {
          const s = ringRadius * Math.cos((e * Math.PI) / 4),
            c = ringRadius * Math.sin((e * Math.PI) / 4);
          kit.rod(fixtureGroup, "iron", 5848613, [s, c, 0.024], [s, c, 0.031], 0.008, 6);
        }
      }
    }
  for (const f of [-4.6, -8.4]) {
    kit.box(poolGroup, "iron", 3683888, f, -2.714, -10.22, 0.73, 0.011, 0.73);
    for (let d = 0; d < 21; d++)
      kit.box(poolGroup, "iron", 7690313, f + (d - 10) * 0.034, -2.7, -10.22, 0.014, 0.019, 0.73);
  }
}
function scatterLooseTilesInPool(poolGroup, kit, rngNext) {
  for (let f = 0; f < 37; f++) {
    const clusterZ = rngNext() * 22.7 - 11.9,
      clusterX = rngNext() < 0.74 ? (rngNext() < 0.5 ? -11.38 : -1.62) : -10.9 + rngNext() * 8.9;
    for (let x = 0; x < 4 + rngNext() * 17; x++) {
      let tileX = clusterX + (rngNext() + rngNext() - 1) * 0.74,
        tileZ = clusterZ + (rngNext() + rngNext() - 1) * 1.13;
      if (tileX < -11.42 || tileX > -1.58 || tileZ < -12.4 || tileZ > 10.15) continue;
      const onSlope = tileZ > -6.5 && tileZ < 5.5,
        tileSize = 0.028 + rngNext() * 0.071,
        tileThickness = 0.008 + rngNext() * 0.006,
        tileMesh = kit.box(
          poolGroup,
          rngNext() < 0.43 ? "lagoon" : "ivory",
          rngNext() > 0.22 ? 14669766 : 10001807,
          tileX,
          poolFloorYAtZ(tileZ) + tileThickness * 0.54,
          tileZ,
          tileSize,
          tileThickness,
          0.021 + 0.077 * rngNext(),
        );
      tileMesh.rotation.order = "XYZ";
      tileMesh.rotation.x = onSlope ? -Math.atan(1.6 / 12) : 0;
      tileMesh.rotation.y = rngNext() * 6.28;
      if (rngNext() < 0.16) {
        tileMesh.rotation.z = (rngNext() - 0.5) * 0.34;
        tileMesh.position.y += Math.abs(tileMesh.rotation.z) * tileSize * 0.5;
      }
      tileMesh.userData.uvOffset = [rngNext(), rngNext()];
    }
  }
}
function buildBrokenWindowWall(
  parentGroup,
  kit,
  {
    x: posX,
    y: posY,
    z: posZ,
    yaw: yawAngle,
    width: paneWidth,
    height: paneHeight,
    cols: colCount,
    rows: rowCount,
    seed: seedValue,
    loss: lossFraction = 0.34,
    bent: isBent = false,
  },
) {
  const windowGroup = new Group();
  windowGroup.position.set(posX, posY, posZ);
  windowGroup.rotation.y = yawAngle;
  parentGroup.add(windowGroup);
  const rngNext = kit.rng(seedValue),
    leftX = -paneWidth / 2,
    bottomY = -paneHeight / 2,
    cellWidth = paneWidth / colCount,
    cellHeight = paneHeight / rowCount,
    frameColors = [5589048, 4473668, 5064256, 6314064],
    addFrameBar = (Y, V, I, C, $, B = 0, Z = false) => {
      const E = frameColors[Math.floor(rngNext() * frameColors.length)];
      return kit.box(windowGroup, Z ? "rust" : "iron", Z ? 10261124 : E, Y, V, B, I, C, $);
    };
  for (let Y = 0; Y <= colCount; Y++) {
    const V = leftX + Y * cellWidth,
      I = !Y || Y === colCount,
      C = I || Y % 3 === 0,
      $ = I ? 0.055 : C ? 0.032 : 0.015;
    if (isBent && Y === colCount - 1) {
      addFrameBar(V - 0.058, 0.16, $, paneHeight - 0.26, 0.045).rotation.z = 0.041;
      addFrameBar(V, -paneHeight * 0.5 + 0.091, $, 0.18, 0.045, 0.02, true).rotation.x = 0.31;
    } else {
      addFrameBar(V, 0, $, paneHeight, C ? 0.071 : 0.038);
      if (C) addFrameBar(V, 0, $ + 0.017, paneHeight, 0.011, 0.036, true);
    }
    if (Y === 0 || Y === colCount || C)
      for (const Z of [1, rowCount - 1]) {
        addFrameBar(V, bottomY + Z * cellHeight, 0.055, 0.094, 0.019, 0.042);
        kit.rod(
          windowGroup,
          "iron",
          6967878,
          [V, bottomY + Z * cellHeight, 0.05],
          [V, bottomY + Z * cellHeight, 0.065],
          0.013,
          6,
        );
      }
  }
  for (let Y = 0; Y <= rowCount; Y++) {
    const V = bottomY + Y * cellHeight,
      I = !Y || Y === rowCount,
      C = Y === rowCount - 2 || Y === 2;
    addFrameBar(0, V, paneWidth, I ? 0.054 : C ? 0.033 : 0.018, C || I ? 0.068 : 0.039, -0.002);
    addFrameBar(0, V + 0.007, paneWidth, 0.009, 0.009, C || I ? 0.034 : 0.02, rngNext() < 0.61);
  }
  const paneVerts = [],
    paneUvs = [],
    paneColors = [],
    glintVerts = [],
    glintUvs = [],
    crackVerts = [],
    crackUvs = [],
    crackColors = [];
  function addShardPolygon(Y, V, I, C, $) {
    const [B, Z] = Y,
      E = V.map(
        ([G, _]) =>
          new Vector2(
            B + Math.max(0.003, Math.min(0.997, G)) * cellWidth,
            Z + Math.max(0.003, Math.min(0.997, _)) * cellHeight,
          ),
      ),
      F = ShapeUtils.triangulateShape(E, []),
      N = 0.45 + rngNext() * 0.45,
      W = rngNext() * (1 - N),
      R = rngNext() * (1 - N);
    for (const G of F)
      for (const _ of G) {
        const J = E[_];
        paneVerts.push(J.x, J.y, -0.003);
        paneUvs.push(W + (N * (J.x - B)) / cellWidth, R + (N * (J.y - Z)) / cellHeight);
        paneColors.push(I * 0.89, I, I * 0.98);
      }
    for (let G = C; G < $; G++) {
      const _ = E[G],
        J = E[G + 1],
        k = J.clone().sub(_).normalize(),
        y0 = new Vector2(-k.y, k.x).multiplyScalar(0.0018 + rngNext() * 0.0016);
      for (const [v0, c0] of [
        [_, 0],
        [J, 0],
        [_, 1],
        [J, 0],
        [J, 1],
        [_, 1],
      ]) {
        glintVerts.push(v0.x + y0.x * c0, v0.y + y0.y * c0, -0.002 + 0.003 * c0);
        glintUvs.push(v0.x, v0.y);
      }
    }
  }
  for (let Y = 0; Y < colCount; Y++)
    for (let V = 0; V < rowCount; V++) {
      const I = [leftX + Y * cellWidth, bottomY + V * cellHeight],
        C = rngNext();
      if (C < lossFraction * 0.55 || (isBent && Y >= colCount - 2 && V < rowCount - 2)) continue;
      const $ = V / rowCount;
      if (C > 0.75 + 0.48 * lossFraction - 0.34 * $) {
        addShardPolygon(
          I,
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          0.5 + rngNext() * 0.5,
          0,
          0,
        );
        continue;
      }
      if (rngNext() < 0.68) {
        const Z = Math.floor(rngNext() * 9),
          E = rngNext() > 0.5,
          F = Math.floor(rngNext() * 4),
          N = 0.51 + rngNext() * 0.46;
        for (const [W, R] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          let G = E ? 1 - W : W,
            _ = R;
          for (let J = 0; J < F; J++) [G, _] = [_, 1 - G];
          crackVerts.push(I[0] + W * cellWidth, I[1] + R * cellHeight, -0.004);
          crackUvs.push(((Z % 3) + 0.009 + G * 0.982) / 3, (Math.floor(Z / 3) + 0.009 + _ * 0.982) / 3);
          crackColors.push(N * 0.89, N, N * 0.94);
        }
        continue;
      }
      const B = Math.floor(rngNext() * 4);
      for (let Z = 0; Z < 4; Z++) {
        if (Z !== B && rngNext() < 0.72) continue;
        const E = (Z + B) % 4,
          F = Z === B ? 0.17 + rngNext() * 0.54 : 0.1 + rngNext() * 0.22,
          N = 0.28 + rngNext() * 0.72,
          W = rngNext() < 0.56 ? 0 : 1 - N,
          R = [
            [W, 0],
            [W + N, 0],
          ],
          G = 3 + Math.floor(rngNext() * 6),
          _ = 1 + Math.floor(rngNext() * (G - 1));
        for (let J = 0; J <= G; J++) {
          const k = J / G,
            y0 = J === 0 || J === G ? 0.07 : Math.pow(rngNext(), 3) * 0.51 + 0.055;
          R.push([W + N * (1 - k), Math.min(0.84, F * (J === _ ? 1 : y0) * (0.7 + rngNext() * 0.6))]);
        }
        for (const J of R) for (let k = 0; k < E; k++) [J[0], J[1]] = [1 - J[1], J[0]];
        addShardPolygon(I, R, 0.59 + rngNext() * 0.4, 2, R.length - 1);
      }
    }
  function addGlassMesh(Y, V, I, C) {
    if (!Y.length) return;
    const $ = new BufferGeometry();
    $.setAttribute("position", new Float32BufferAttribute(Y, 3));
    $.setAttribute("uv", new Float32BufferAttribute(V, 2));
    if (I) $.setAttribute("color", new Float32BufferAttribute(I, 3));
    $.computeVertexNormals();
    const B = new Mesh($, C);
    B.userData.noShadow = B.userData.noBake = true;
    B.renderOrder = 5;
    windowGroup.add(B);
  }
  addGlassMesh(
    crackVerts,
    crackUvs,
    crackColors,
    kit.mat("paneBroken", 16777215, {
      map: "/surface/glassbreak.webp",
      side: 2,
      transparent: true,
      depthWrite: false,
      roughness: 0.36,
    }),
  );
  addGlassMesh(
    paneVerts,
    paneUvs,
    paneColors,
    kit.mat("pane", 16777215, {
      map: "/surface/glass.webp",
      side: 2,
      transparent: true,
      depthWrite: false,
      roughness: 0.31,
    }),
  );
  addGlassMesh(
    glintVerts,
    glintUvs,
    null,
    kit.mat("glint", 14084319, {
      side: 2,
      roughness: 0.15,
    }),
  );
  const latchY = bottomY + cellHeight * Math.max(1, Math.floor(rowCount * 0.42)),
    latchX = leftX + cellWidth * Math.floor(colCount * 0.5);
  if (rowCount >= 3) {
    addFrameBar(latchX, latchY, 0.04, 0.119, 0.044, 0.047, true);
    kit.rod(windowGroup, "iron", 6375224, [latchX, latchY, 0.04], [latchX, latchY, 0.12], 0.013);
    kit.rod(
      windowGroup,
      "iron",
      6768954,
      [latchX, latchY, 0.12],
      [latchX + 0.096, latchY - 0.036, 0.13],
      0.017,
      10,
    );
  }
  return windowGroup;
}
const GRAFFITI_PIECE_ATLAS_RECTS = {
    mural: [16, 16, 1888, 786],
    silver: [16, 834, 1730, 865],
    wine: [16, 1731, 1710, 712],
    scrawl: [16, 2475, 1720, 700],
  },
  GRAFFITI_SCRAP_ATLAS_RECTS = {};
function registerGraffitiScrapRects(
  keyPrefix,
  count,
  columnCount,
  originX,
  originY,
  cellWidth,
  cellHeight,
  strideX,
  strideY,
) {
  for (let n = 0; n < count; n++)
    GRAFFITI_SCRAP_ATLAS_RECTS[keyPrefix + (n + 1)] = [
      originX + (n % columnCount) * strideX,
      originY + Math.floor(n / columnCount) * strideY,
      cellWidth,
      cellHeight,
    ];
}
registerGraffitiScrapRects("post", 4, 2, 14, 14, 468, 580, 496, 604);
registerGraffitiScrapRects("p", 5, 5, 14, 1218, 171, 810, 198, 0);
registerGraffitiScrapRects("t", 12, 3, 1015, 15, 320, 270, 340, 294);
registerGraffitiScrapRects("m", 6, 3, 1015, 1194, 320, 401, 340, 425);
const GRAFFITI_ATLAS_TABLE = {
  pieces: {
    width: 1920,
    height: 3200,
    rects: GRAFFITI_PIECE_ATLAS_RECTS,
  },
  scraps: {
    width: 2048,
    height: 2048,
    rects: GRAFFITI_SCRAP_ATLAS_RECTS,
  },
};
function placeGraffitiDecal(
  parentGroup,
  kit,
  rectKey,
  posX,
  posY,
  posZ,
  yawAngle,
  decalWidth,
  decalHeight,
  rollAngle = 0,
) {
  const isPieceRect = !!GRAFFITI_PIECE_ATLAS_RECTS[rectKey],
    isPostRect = rectKey.startsWith("post"),
    atlasName = isPieceRect ? "pieces" : "scraps",
    { width: atlasWidth, height: atlasHeight, rects: atlasRects } = GRAFFITI_ATLAS_TABLE[atlasName],
    [rectX, rectY, rectW, rectH] = atlasRects[rectKey],
    planeGeo = new PlaneGeometry(decalWidth, decalHeight),
    { uv: uvAttr } = planeGeo.attributes;
  for (let S = 0; S < uvAttr.count; S++)
    uvAttr.setXY(
      S,
      (rectX + uvAttr.getX(S) * rectW) / atlasWidth,
      1 - (rectY + (1 - uvAttr.getY(S)) * rectH) / atlasHeight,
    );
  const layerIndex = isPieceRect ? 1 : isPostRect ? 2 : 3,
    decalMaterial = kit.mat("graf" + layerIndex, 16777215, {
      map: "/art/graf-" + atlasName + ".webp",
      roughness: 0.92,
      alphaTest: 0.02,
      opacity: isPieceRect ? 0.91 : isPostRect ? 0.98 : 0.89,
      transparent: true,
      depthWrite: false,
    }),
    decalMesh = new Mesh(planeGeo, decalMaterial);
  decalMesh.name = "graffiti/" + rectKey;
  const zOffset = 0.00135 + 55e-5 * layerIndex;
  decalMesh.position.set(posX + Math.sin(yawAngle) * zOffset, posY, posZ + Math.cos(yawAngle) * zOffset);
  decalMesh.rotation.set(0, yawAngle, rollAngle);
  decalMesh.userData.noShadow = decalMesh.userData.noBake = true;
  decalMesh.renderOrder = layerIndex;
  parentGroup.add(decalMesh);
  return decalMesh;
}
function placeHallWallGraffiti(parentGroup, kit) {
  const placeOnWall = (d, u, x, l, a, n) =>
    placeGraffitiDecal(parentGroup, kit, d, 5.5, x, u, -Math.PI / 2, l, a, n);
  placeOnWall("m2", -5.05, 2.38, 1.32, 0.9);
  placeOnWall("t11", -9.76, 1.11, 1.01, 0.66, -0.13);
  placeOnWall("wine", -3.72, 1.4, 3.98, 1.85, -0.03);
  placeOnWall("t4", -9.07, 1.77, 1.32, 0.82, 0.07);
  placeOnWall("m6", -1.96, 1.14, 1.19, 1.14, 0.06);
  placeOnWall("silver", 3.48, 1.28, 4.14, 2.03, -0.02);
  placeOnWall("t8", 4.42, 2.19, 1.72, 0.8, 0.14);
  placeOnWall("t12", 1.81, 1.03, 1.08, 0.74, -0.08);
  placeOnWall("post1", 2.19, 1.85, 0.43, 0.56, -0.11);
  const placeAroundColumn = (d, u, x, l, a, n, e) => {
    const columnAngle = (x * Math.PI) / 2;
    placeGraffitiDecal(
      parentGroup,
      kit,
      d,
      1.35 + 0.22 * Math.sin(columnAngle),
      l,
      u + 0.22 * Math.cos(columnAngle),
      columnAngle,
      a,
      n,
      e,
    );
  };
  placeAroundColumn("p1", 7, 0, 1.77, 0.33, 1.38, 0.014);
  placeAroundColumn("m3", 7, 2, 1.29, 0.4, 0.54);
  placeAroundColumn("t6", 7, -1, 0.95, 0.39, 0.3, -0.04);
  placeAroundColumn("p3", 3.5, -1, 1.46, 0.32, 1.02, -0.056);
  placeAroundColumn("p2", 3.5, 0, 1.91, 0.37, 1.23, 0.008);
  placeAroundColumn("p5", 0, -1, 0.85, 0.31, 1.08, -0.03);
  placeAroundColumn("p4", -3.5, 0, 1.41, 0.36, 1.37, 0.007);
  placeAroundColumn("t11", -3.5, 1, 1.31, 0.37, 0.29, 0.1);
  placeAroundColumn("t7", -7, -1, 1.59, 0.41, 0.37, 0.03);
}
const MATH_PI = Math.PI,
  { sin, cos, abs, pow } = Math,
  vec3FromArray = (components) => new Vector3(...components);
function addYawGroup(parentGroup, posX = 0, posY = 0, posZ = 0, yawAngle = 0) {
  const yawGroup = new Group();
  yawGroup.position.set(posX, posY, posZ);
  yawGroup.rotation.set(0, yawAngle, 0, "YXZ");
  parentGroup.add(yawGroup);
  return yawGroup;
}
function remapGeometryUvRect(geometry, uOffset, vOffset, uScale, vScale) {
  const uvAttr = geometry.attributes.uv;
  for (let x = 0; x < uvAttr.count; x++)
    uvAttr.setXY(x, uOffset + uScale * uvAttr.getX(x), vOffset + vScale * uvAttr.getY(x));
  return geometry;
}
const ANNEX_TEXTURE_ATLAS_CELLS = {
  mirror: ["surfaces", 2, 2, 0, 0.39, 0.48],
  enamel: ["surfaces", 2, 2, 1, 0.54, 0.06],
  steel: ["surfaces", 2, 2, 2, 0.68, 0.18],
  ink: ["surfaces", 2, 2, 3, 0.8, 0],
};
for (let r = 0; r < 8; r++) ANNEX_TEXTURE_ATLAS_CELLS["doc" + r] = ["papers", 4, 2, r, 0.94, 0];
for (let r = 0; r < 4; r++) ANNEX_TEXTURE_ATLAS_CELLS["print" + r] = ["atelier", 4, 1, r, 0.96, 0];
function createAnnexKitHelpers(kit, kitSeed) {
  const { rod: rodFn, box: boxFn, block: blockFn } = kit,
    rngNext = kit.rng(kitSeed),
    randBetween = (h, m) => h + (m - h) * rngNext(),
    randPick = (h) => h[Math.floor(h.length * rngNext())];
  function placeMesh(h, m, w, g, y, M, z, v = false) {
    const A = ANNEX_TEXTURE_ATLAS_CELLS[w];
    let j;
    if (A) {
      const [D, P, L, T, X, q] = A,
        Y = T % P,
        V = L - 1 - Math.floor(T / P),
        I = 0.009,
        C = 0.008;
      remapGeometryUvRect(m, (Y + I) / P, (V + C) / L, (1 - 2 * I) / P, (1 - 2 * C) / L);
      const $ = D === "surfaces" ? w : D;
      j = kit.mat("annex-" + $, g, {
        map: "/art/annex-" + D + ".webp",
        roughness: X,
        metalness: q,
        side: DoubleSide,
      });
    } else
      j = v
        ? kit.mat(w, g, {
            side: DoubleSide,
          })
        : kit.mat(w, g);
    const S = new Mesh(m, j);
    S.position.set(y, M, z);
    h.add(S);
    return S;
  }
  function flagNoBake(h) {
    const m = h.material.name;
    if (h.material.transparent || m === "annex-papers" || m === "gloss" || m === "matte")
      h.userData.noBake = h.userData.noShadow = true;
    return h;
  }
  function addSlab(h, m, w, g, y, M, z, v, A, j = 0) {
    if (!j && !ANNEX_TEXTURE_ATLAS_CELLS[m]) return boxFn(h, m, w, g, y, M, z, v, A);
    const S = j ? new RoundedBoxGeometry(z, v, A, 1, j) : new BoxGeometry(z, v, A);
    if (ANNEX_TEXTURE_ATLAS_CELLS[m]) {
      if (["steel", "ink"].includes(m)) {
        const D = Math.min(1, 0.23 + Math.max(z, A) * 0.85),
          P = Math.min(1, 0.23 + Math.max(A, v) * 0.72);
        remapGeometryUvRect(S, rngNext() * (1 - D), rngNext() * (1 - P), D, P);
      }
    } else {
      const D = S.attributes.uv;
      for (let P = 0; P < D.count; P++) {
        const L = Math.floor((3 * P) / D.count);
        D.setXY(P, D.getX(P) * (L === 0 ? A : z), D.getY(P) * (L === 1 ? A : v));
      }
    }
    return placeMesh(h, S, m, w, g, y, M);
  }
  function addTube(h, m, w, g, y, M = 16, z = 6) {
    const v = new CatmullRomCurve3(g.map(vec3FromArray)),
      A = new TubeGeometry(v, M, y, z, false);
    remapGeometryUvRect(A, rngNext(), rngNext(), v.getLength(), y * 2 * MATH_PI);
    return placeMesh(h, A, m, w, 0, 0, 0);
  }
  function addLathe(h, m, w, g, y, M, z, v = 14) {
    const A = new LatheGeometry(
      z.map(([j, S]) => new Vector2(j, S)),
      v,
    );
    if (!ANNEX_TEXTURE_ATLAS_CELLS[m]) {
      const j = z.map((D) => D[0]),
        S = z.map((D) => D[1]);
      remapGeometryUvRect(
        A,
        rngNext(),
        rngNext(),
        Math.max(...j) * 2 * MATH_PI,
        Math.max(...S) - Math.min(...S),
      );
    }
    return placeMesh(h, A, m, w, g, y, M);
  }
  function addOrb(h, m, w, g, y, M, z, v, A) {
    const j = new SphereGeometry(1, 10, 6);
    j.scale(z, v, A);
    return placeMesh(h, j, m, w, g, y, M);
  }
  function addSheet(h, m, w, g, y, M, z = 1, v = 1) {
    const A = new PlaneGeometry(1, 1, g, y),
      { position: j, uv: S } = A.attributes;
    for (let D = 0; D < j.count; D++) {
      const P = S.getX(D),
        L = S.getY(D);
      j.setXYZ(D, ...M(P, L));
      S.setXY(D, P * z, L * v);
    }
    A.computeVertexNormals();
    return placeMesh(h, A, m, w, 0, 0, 0, m === "fabric" || m === "paint");
  }
  function addFootprint(h, m, w, g, y) {
    h.updateWorldMatrix(true, false);
    const M = new Vector3(m, 0, w).applyMatrix4(h.matrixWorld),
      z = h.matrixWorld.elements;
    blockFn(M.x, M.z, g, y, Math.atan2(z[8], z[10]));
  }
  return {
    kit: kit,
    rand: rngNext,
    between: randBetween,
    pick: randPick,
    place: placeMesh,
    detail: flagNoBake,
    slab: addSlab,
    box: boxFn,
    rod: rodFn,
    tube: addTube,
    lathe: addLathe,
    orb: addOrb,
    sheet: addSheet,
    footprint: addFootprint,
  };
}
const KEYCAP_GLYPH_LABELS = [
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,;:/-+*<>=#@%?!^ùàèé&Å",
    "←",
    "→",
    "↑",
    "↓",
    "↵",
    "↹",
    "Ç",
    "Alt",
    "Esc",
    "Fin",
    "Ins",
    "Sup",
    "Vér",
    "Déf",
    ...Array.from(
      {
        length: 12,
      },
      (r, o) => "F" + (o + 1),
    ),
    "12",
    "16",
    "18",
    "19",
  ],
  PAPER_LABEL_TEXTS = [
    "JAN. 1987",
    "JUIL. 1993",
    "MARS 1991",
    "OCT. 1989",
    "DÉPÔT 05",
    "ÉMAUX 92",
    "CAISSE 3",
    "PORCELAINE",
    "RÉF. 9535",
    "ATELIER 4",
    "BONS 1990",
    "FACTURES",
    "ARCHIVES",
    "VENTES 94",
    "DÉCLARÉS",
    "COMMANDES",
    "SÉRIE 120",
    "220 V  MONO",
    "DÉBIT 8 L",
    "2400 W",
    "TL 14  RVB",
    "F.D.O.  07",
    "LYON  1962",
    "N° 04372",
    "TERRE",
    "NOIR",
    "SANGUINE",
    "VERNIS",
    "05  1979",
    "MARS 1983",
    "14  1985",
    "BRUT",
  ];
function placeLetterLabelQuad(
  kit,
  parentGroup,
  labelText,
  posX,
  posY,
  posZ,
  quadWidth,
  quadHeight,
  colorHex,
  lieFlat = false,
) {
  const glyphKeyIndex = KEYCAP_GLYPH_LABELS.indexOf(labelText),
    glyphIndex = glyphKeyIndex >= 0 ? glyphKeyIndex : PAPER_LABEL_TEXTS.indexOf(labelText);
  if (glyphIndex < 0) throw new Error("Unmapped control label " + labelText);
  const atlasColumns = glyphKeyIndex >= 0 ? 16 : 4,
    atlasRowOffset = glyphKeyIndex >= 0 ? 0 : 8,
    labelGeometry = remapGeometryUvRect(
      new PlaneGeometry(quadWidth, quadHeight),
      ((glyphIndex % atlasColumns) + 0.012) / atlasColumns,
      1 - (atlasRowOffset + Math.floor(glyphIndex / atlasColumns) + 0.976) / 16,
      0.976 / atlasColumns,
      0.952 / 16,
    ),
    labelMesh = new Mesh(
      labelGeometry,
      kit.kit.mat("annex-letters", colorHex, {
        map: "/art/annex-letters.webp",
        alphaTest: 0.32,
        roughness: 0.88,
      }),
    );
  labelMesh.position.set(posX, posY, posZ);
  if (lieFlat) labelMesh.rotation.x = -MATH_PI / 2;
  labelMesh.userData.noShadow = labelMesh.userData.noBake = true;
  parentGroup.add(labelMesh);
  return labelMesh;
}
const KEYBOARD_KEY_ROWS = [
  [
    "Esc",
    "",
    "",
    "F1",
    "F2",
    "F3",
    "F4",
    "",
    "F5",
    "F6",
    "F7",
    "",
    "F8",
    "F9",
    "F10",
    "F11",
    "F12",
    "Ins",
    "Sup",
    "Fin",
    "Déf",
  ],
  [..."<&é34è67ù9à-=", "←", "Ins", "↑", "Fin", "Vér", "/", "*", "-"],
  ["↹", ..."AZERTYUIOP", "^", "=", "↵", "←", "↓", "→", ..."789+"],
  ["↑", ..."QSDFGHJKLM", "ù", "%", "↵", "", "", "", ..."456+"],
  ["↑", "<", ..."WXCVBN", ",", ";", ":", "!", "↑", "", "", "↑", "", ..."123", "↵"],
  ["", "", "Alt", "", "", "", "", "", "", "", "", "Alt", "", "", "←", "↓", "→", "0", "0", ".", "↵"],
];
function buildPinnedPaperSheet(
  kit,
  parentGroup,
  docIndex,
  posX,
  posY,
  posZ,
  sheetWidth,
  sheetHeight,
  rotationAngle,
  layFlat = false,
  curlAmount = 0.012,
  colorHex = 16777215,
) {
  const sheetGroup = addYawGroup(parentGroup, posX, posY, posZ);
  if (layFlat) sheetGroup.rotation.set(-MATH_PI / 2, rotationAngle, 0, "YXZ");
  else sheetGroup.rotation.z = rotationAngle;
  const skewFactor = kit.between(-1, 1);
  kit.detail(
    kit.sheet(sheetGroup, "doc" + docIndex, colorHex, 6, 6, (p, b) => {
      const h = pow(Math.max(0, 0.66 - b + (p - 0.5) * skewFactor), 3),
        m = 8e-4 * (1 + sin(12 * p + 2 * b + skewFactor) * cos(15 * b + skewFactor));
      return [(p - 0.5) * sheetWidth, (b - 0.5) * sheetHeight + h * curlAmount * 0.32, m + h * curlAmount];
    }),
  );
  return sheetGroup;
}
function buildHangingClothDrape(
  kit,
  parentGroup,
  posX,
  posY,
  posZ,
  drapeWidth,
  dropLength,
  colorHex,
  phaseOffset = 0,
) {
  const drapeGroup = addYawGroup(parentGroup, posX, posY, posZ),
    drapeSurface = (s, c) => {
      const i = 1 - c,
        p =
          sin(27 * s + phaseOffset + 0.7 * c) +
          0.58 * sin(53 * s + phaseOffset - c * 2.7) +
          0.23 * sin(85 * s + c);
      return [
        (s - 0.5) * drapeWidth * (0.5 + i * 0.55) + drapeWidth * 0.045 * sin(c * 6 + phaseOffset),
        -0.033 -
          dropLength * i +
          0.017 * sin(17 * s + phaseOffset) * i * i +
          drapeWidth * 0.15 * pow(abs(s - 0.5) * 2, 2) * i,
        drapeWidth * (0.061 * p + 0.15 * sin(i * 4.4 + phaseOffset) * i + 0.032 * sin(15 * i + s * 7) * i) +
          0.015,
      ];
    };
  kit.sheet(drapeGroup, "fabric", colorHex, 29, 12, drapeSurface, drapeWidth, dropLength);
  kit.sheet(
    drapeGroup,
    "fabric",
    15256999,
    29,
    1,
    (s, c) => {
      const [i, p, b] = drapeSurface(s, 0.067 + c * 0.025);
      return [i, p, b + 0.001];
    },
    drapeWidth,
    0.018,
  );
  for (const s of [0.1, 0.9])
    kit.rod(drapeGroup, "fabric", colorHex, [0, 0.005, 0], drapeSurface(s, 1), 0.012, 5);
  return drapeGroup;
}
function buildHangingStripLight(
  kit,
  parentGroup,
  posX,
  posZ,
  fixtureWidth,
  dropLength,
  yawAngle = 0,
  hasCord = false,
) {
  const lightGroup = addYawGroup(parentGroup, posX, 3.44, posZ, yawAngle),
    { box: addBox, rod: addRod, tube: addTube, slab: addSlab } = kit;
  for (const p of [-1, 1]) {
    const b = p * fixtureWidth * 0.33;
    addBox(lightGroup, "rust", 13611416, b, 0, 0, 0.065, 0.016, 0.06);
    addRod(lightGroup, "metal", 6311488, [b, 0, 0], [b, -dropLength, 0], 0.0045, 5);
  }
  addTube(
    lightGroup,
    "plastic",
    3946804,
    [
      [-0.4, 0, 0.03],
      [-0.39, -0.14, 0.02],
      [-0.27, -dropLength - 0.09, 0.06],
      [0.01, -dropLength, 0.01],
    ],
    0.007,
    12,
  );
  const lampBody = addYawGroup(lightGroup, 0, -dropLength, 0);
  addSlab(lampBody, "steel", 13028807, 0, -0.025, 0, fixtureWidth, 0.05, 0.17, 0.008);
  addBox(lampBody, "iron", 6840409, 0, -0.054, 0, fixtureWidth - 0.03, 0.01, 0.155);
  for (const p of [-1, 1]) {
    const b = addBox(lampBody, "paint", 12041653, 0, -0.064, p * 0.091, fixtureWidth, 0.068, 0.008);
    b.rotation.x = -p * 0.33;
    const h = p * 0.039;
    for (const m of [-1, 1])
      addBox(lampBody, "plastic", 6709070, m * (fixtureWidth / 2 - 0.022), -0.08, h, 0.032, 0.073, 0.038);
    if (!hasCord || p === -1)
      addRod(
        lampBody,
        "gloss",
        12236197,
        [-fixtureWidth / 2 + 0.033, -0.092, h],
        [fixtureWidth / 2 - 0.033, -0.092, h],
        0.015,
        10,
      );
  }
  if (hasCord) {
    addTube(
      lampBody,
      "plastic",
      4536113,
      [
        [fixtureWidth * 0.4, -0.055, 0.03],
        [fixtureWidth * 0.46, -0.23, 0.035],
        [fixtureWidth * 0.39, -0.42, 0.09],
        [fixtureWidth * 0.38, -0.54, 0.06],
      ],
      0.004,
      10,
    );
    addBox(lampBody, "plastic", 10784888, fixtureWidth * 0.38, -0.555, 0.06, 0.025, 0.048, 0.03).rotation.z =
      -0.16;
  }
}
function buildEnamelWashbasin(kit, parentGroup, posX, variantIndex) {
  const basinGroup = addYawGroup(parentGroup, posX, 0, 0.33),
    { rod: addRod, box: addBox, tube: addTube, slab: addSlab, orb: addOrb, lathe: addLathe } = kit,
    bodyProfile = [
      [0.042, 0.041, 0.575, 0.09],
      [0.21, 0.133, 0.603, 0.11],
      [0.264, 0.196, 0.655, 0.24],
      [0.293, 0.225, 0.755, 0.57],
      [0.297, 0.231, 0.803, 0.7],
      [0.315, 0.245, 0.817, 0.76],
      [0.323, 0.253, 0.835, 0.89],
      [0.319, 0.25, 0.852, 0.95],
      [0.306, 0.24, 0.857, 0.99],
      [0.278, 0.187, 0.855, 0.94],
      [0.263, 0.178, 0.842, 0.8],
      [0.259, 0.174, 0.824, 0.75],
      [0.235, 0.162, 0.713, 0.28],
      [0.204, 0.126, 0.666, 0.13],
      [0.128, 0.074, 0.637, 0.04],
      [0.04, 0.04, 0.62, 0.01],
      [0.034, 0.034, 0.615, 0],
    ],
    vertexPositions = [],
    vertexUvs = [],
    triangleIndices = [],
    ringSegments = 40,
    signedPow = (y, M) => Math.sign(y) * pow(abs(y), M);
  bodyProfile.forEach(([y, M, z, v], A) => {
    const j = A === 0 || A > 13 ? 0.98 : 0.53;
    for (let S = 0; S <= ringSegments; S++) {
      const D = (S / ringSegments) * 2 * MATH_PI - MATH_PI,
        P = signedPow(sin(D), j),
        L = signedPow(cos(D), j),
        T = variantIndex === 2 && S === 23 ? Math.max(0, 0.058 - 0.015 * abs(A - 8)) : 0;
      vertexPositions.push(y * P, z - T, M * L + (A > 8 ? 0.019 : 0));
      const X = 0.052 + v * (variantIndex === 2 ? 0.352 : 0.432);
      vertexUvs.push(
        0.5 + X * P * (variantIndex === 1 ? -1 : 1),
        0.5 + L * X * (variantIndex === 0 ? -1 : 1),
      );
      const q = A * (ringSegments + 1) + S;
      if (A > 0 && S > 0)
        triangleIndices.push(q - ringSegments - 2, q - ringSegments - 1, q, q - ringSegments - 2, q, q - 1);
    }
  });
  const basinGeometry = new BufferGeometry();
  basinGeometry.setAttribute("position", new Float32BufferAttribute(vertexPositions, 3));
  basinGeometry.setAttribute("uv", new Float32BufferAttribute(vertexUvs, 2));
  basinGeometry.setIndex(triangleIndices);
  basinGeometry.computeVertexNormals();
  kit.place(basinGroup, basinGeometry, "enamel", [16775664, 14669250, 16248033][variantIndex], 0, 0, 0);
  addRod(basinGroup, "metal", 4669751, [0, 0.608, 0.019], [0, 0.625, 0.019], 0.04, 18);
  addRod(basinGroup, "matte", 1644308, [0, 0.624, 0.019], [0, 0.626, 0.019], 0.031, 14);
  for (const y of [-1, 1])
    addBox(basinGroup, "iron", 12039586, 0, 0.627, 0.019, 0.062, 0.003, 0.004, y * 0.7);
  const tapColor = variantIndex === 2 ? 9535849 : 10722435,
    tapGroup = addYawGroup(basinGroup, 0, 0.855, -0.202, variantIndex === 0 ? 0.09 : -0.24);
  addLathe(
    tapGroup,
    "metal",
    tapColor,
    0,
    0,
    0,
    [
      [0.036, 0],
      [0.036, 0.01],
      [0.022, 0.02],
      [0.019, 0.082],
      [0.024, 0.087],
      [0.024, 0.117],
      [0.014, 0.125],
      [0.013, 0.152],
    ],
    12,
  );
  if (variantIndex !== 2) {
    addTube(
      tapGroup,
      "metal",
      tapColor,
      [
        [0, 0.087, 0],
        [0, 0.088, 0.053],
        [0, 0.08, 0.134],
        [0, 0.063, 0.149],
        [0, 0.041, 0.15],
      ],
      0.013,
      10,
      9,
    );
    addRod(tapGroup, "rust", 15254160, [0, 0.033, 0.15], [0, 0.049, 0.15], 0.018);
    addRod(tapGroup, "matte", 3221272, [0, 0.031, 0.15], [0, 0.034, 0.15], 0.014);
    for (const y of [0, MATH_PI / 2]) {
      const M = 0.049 * cos(y + 0.4),
        z = 0.049 * sin(y + 0.4);
      addRod(tapGroup, "metal", tapColor, [-M, 0.148, -z], [M, 0.148, z], 0.007);
      for (const v of [-1, 1]) addOrb(tapGroup, "metal", tapColor, M * v, 0.148, z * v, 0.009, 0.009, 0.009);
    }
    addRod(tapGroup, "gloss", 8230035, [0, 0.156, 0], [0, 0.161, 0], 0.011);
  } else {
    addRod(tapGroup, "rust", 13482655, [0, 0.132, 0], [0.01, 0.161, 0], 0.012, 6);
    addRod(tapGroup, "matte", 2431254, [0, 0.085, 0.011], [0, 0.085, 0.025], 0.013);
    addTube(
      basinGroup,
      "metal",
      6772796,
      [
        [0, 0.844, -0.155],
        [0.13, 0.704, -0.102],
        [0.14, 0.654, 0.02],
        [0.08, 0.63, 0.03],
      ],
      0.002,
      11,
      4,
    );
  }
  for (const y of [-1, 1]) {
    const M = y * 0.202;
    addBox(basinGroup, "iron", 13867896, M, 0.601, -0.282, 0.037, 0.315, 0.026);
    addRod(basinGroup, "rust", 12165521, [M, 0.474, -0.283], [M, 0.68, 0.107], 0.016, 6);
    addBox(basinGroup, "iron", 9930615, M, 0.672, -0.081, 0.029, 0.026, 0.39);
    addRod(basinGroup, "rust", 13087379, [M, 0.53, -0.284], [M, 0.532, -0.254], 0.014, 6);
  }
  addLathe(
    basinGroup,
    "iron",
    13877420,
    0,
    0.37,
    0.017,
    [
      [0.031, 0],
      [0.035, 0.014],
      [0.037, 0.1],
      [0.044, 0.11],
      [0.044, 0.125],
      [0.027, 0.137],
      [0.027, 0.21],
      [0.04, 0.22],
      [0.04, 0.245],
    ],
    12,
  );
  addTube(
    basinGroup,
    "rust",
    12826539,
    [
      [0, 0.45, 0.008],
      [0, 0.37, 0.01],
      [0, 0.337, -0.057],
      [0, 0.36, -0.122],
      [0, 0.44, -0.167],
      [0, 0.448, -0.289],
    ],
    0.024,
    14,
    9,
  );
  addRod(basinGroup, "iron", 13545615, [0, 0.448, -0.275], [0, 0.448, -0.226], 0.039);
  addTube(
    basinGroup,
    "metal",
    tapColor,
    [
      [0, 0.825, -0.198],
      [0, 0.55, -0.2],
      [0, 0.31, -0.23],
      [0.091, 0.267, -0.23],
    ],
    0.009,
    10,
  );
}
function buildBasinMirrorCabinet(kit, parentGroup, posX, variantIndex) {
  const cabinetGroup = addYawGroup(parentGroup, posX, 1.598, 0.04),
    { box: addBox, rod: addRod, between: randBetween, detail: markDetail, slab: addSlab } = kit,
    halfWidth = 0.307,
    halfHeight = 0.387;
  addBox(cabinetGroup, "rust", 11309691, 0, 0, 0.007, halfWidth * 2 + 0.032, halfHeight * 2 + 0.032, 0.031);
  addSlab(cabinetGroup, "steel", 6837062, 0, 0, 0.023, halfWidth * 2, halfHeight * 2, 0.016);
  for (const h of [-1, 1]) {
    addBox(
      cabinetGroup,
      "metal",
      9534825,
      h * (halfWidth + 0.006),
      0,
      0.031,
      0.013,
      halfHeight * 2 + 0.026,
      0.018,
    );
    addBox(cabinetGroup, "metal", 7693392, 0, h * (halfHeight + 0.006), 0.031, halfWidth * 2, 0.014, 0.017);
    for (const m of [-0.314, 0.314])
      addRod(
        cabinetGroup,
        "metal",
        4799538,
        [h * (halfWidth + 0.005), m, 0.038],
        [h * (halfWidth + 0.005), m, 0.045],
        0.006,
        6,
      );
  }
  const originX = variantIndex === 1 ? 0.091 : -0.091,
    originY = variantIndex === 1 ? -0.027 : 0.073,
    shardAngles = [];
  for (const h of [-1, 1])
    for (const m of [-1, 1]) shardAngles.push(Math.atan2(m * halfHeight - originY, h * halfWidth - originX));
  for (let h = 0; h < 15; h++) shardAngles.push(-MATH_PI + ((h + randBetween(0.1, 0.9)) * MATH_PI * 2) / 15);
  shardAngles.sort((h, m) => h - m);
  const shardEdges = shardAngles.map((h) => {
    const m = cos(h),
      w = sin(h),
      g = Math.min((Math.sign(m) * halfWidth - originX) / m, (Math.sign(w) * halfHeight - originY) / w),
      y = variantIndex === 0 ? 0 : variantIndex === 1 ? randBetween(0.075, 0.35) : randBetween(0.4, 0.96);
    return [
      [originX + m * g, originY + w * g],
      [originX + m * g * y, originY + w * g * y],
    ];
  });
  if (variantIndex === 2) {
    for (let h = 0; h < 5; h++) {
      const m = (h - 2) * 0.11;
      markDetail(
        kit.tube(
          cabinetGroup,
          "concrete",
          12036758,
          [
            [m + 0.03, -0.31, 0.031],
            [m - 0.003, -0.13, 0.027],
            [m + 0.023, 0.131, 0.028],
            [m, 0.312, 0.032],
          ],
          0.009,
          11,
          5,
        ),
      );
    }
    for (const h of [-1, 1])
      markDetail(
        addRod(cabinetGroup, "iron", 6309940, [0.054, h * 0.22, 0.029], [0.054, h * 0.22, 0.036], 0.014, 6),
      );
  }
  if (variantIndex === 0)
    kit.place(
      cabinetGroup,
      new PlaneGeometry(2 * halfWidth, 2 * halfHeight),
      "mirror",
      12040109,
      0,
      0,
      0.036,
    );
  else
    for (let h = 0; h < shardEdges.length; h++) {
      if (variantIndex === 2 && (h < 4 || h === 9 || h === 13)) continue;
      const [m, w] = shardEdges[h],
        [g, y] = shardEdges[(h + 1) % shardEdges.length],
        M = [m, g, y, w],
        z = M.reduce(([S, D], [P, L]) => [S + P * 0.25, D + L * 0.25], [0, 0]),
        v = new BufferGeometry(),
        A = randBetween(0.969, 0.996),
        j = randBetween(0.001, 0.009);
      v.setAttribute(
        "position",
        new Float32BufferAttribute(
          M.flatMap(([S, D], P) => [S * A + z[0] * (1 - A), D * A + z[1] * (1 - A), P > 1 ? j : 0]),
          3,
        ),
      );
      v.setAttribute(
        "uv",
        new Float32BufferAttribute(
          M.flatMap(([S, D]) => [S / (2 * halfWidth) + 0.5, D / (2 * halfHeight) + 0.5]),
          2,
        ),
      );
      v.setIndex([0, 1, 2, 2, 3, 0]);
      v.computeVertexNormals();
      markDetail(
        kit.place(cabinetGroup, v, "mirror", kit.pick([16182498, 13750983, 12044233, 9016987]), 0, 0, 0.036),
      );
      markDetail(addRod(cabinetGroup, "gloss", 11379345, [...w, 0.036 + j], [...y, 0.036 + j], 0.0015, 4));
    }
  addSlab(cabinetGroup, "enamel", 15129033, 0, -0.441, 0.072, 0.67, 0.031, 0.17, 0.011);
  for (const h of [-0.21, 0.21])
    addBox(cabinetGroup, "rust", 10189921, h, -0.485, 0.041, 0.031, 0.091, 0.022);
}
function buildSlatBench(kit, parentGroup, posX, posZ, yawAngle, slatCount) {
  const { box: addBox, rod: addRod, slab: addSlab, tube: addTube, footprint: addFootprint } = kit,
    benchGroup = addYawGroup(parentGroup, posX, 0, posZ, yawAngle),
    benchWidth = slatCount * 0.072;
  for (const i of [0.205, 0.739]) {
    addRod(
      benchGroup,
      "rust",
      13088656,
      [-benchWidth / 2 - 0.056, i, 0.157],
      [benchWidth / 2 + 0.056, i, 0.157],
      0.034,
    );
    for (const p of [-1, 1]) {
      addRod(
        benchGroup,
        "metal",
        7695963,
        [(p * benchWidth) / 2, i, 0.157],
        [p * (benchWidth / 2 + 0.03), i, 0.157],
        0.05,
        6,
      );
      addBox(benchGroup, "rust", 12562058, p * benchWidth * 0.34, i, 0.064, 0.043, 0.045, 0.112);
    }
  }
  for (let i = 0; i < slatCount; i++) {
    const p = (i - slatCount / 2 + 0.5) * 0.072,
      b = i === 3 || i === slatCount - 2 ? "rust" : "paint";
    for (const h of [-1, 1])
      addSlab(benchGroup, b, 11053728, p, 0.472, 0.157 + 0.05 * h, 0.056, 0.643, 0.064, 0.023);
    for (const h of [0.201, 0.744]) addBox(benchGroup, "iron", 9536356, p, h, 0.157, 0.052, 0.086, 0.084);
  }
  for (const i of [-1, 1]) {
    const p = i * (benchWidth / 2 + 0.174),
      b = i === -1 ? 0.739 : 0.205;
    addTube(
      benchGroup,
      "iron",
      13679539,
      [
        [p, 0.005, 0.157],
        [p, b - 0.045, 0.157],
        [p - 0.018 * i, b, 0.157],
        [i * (benchWidth / 2 + 0.038), b, 0.157],
      ],
      0.015,
      10,
    );
    addRod(
      benchGroup,
      "metal",
      8349504,
      [p - 0.044 * i, b, 0.157],
      [p - 0.044 * i, b + 0.052, 0.157],
      0.018,
      6,
    );
    addRod(
      benchGroup,
      "plastic",
      5391416,
      [p - 0.044 * i, b + 0.042, 0.157],
      [p - 0.044 * i, b + 0.078, 0.157],
      0.031,
      10,
    );
  }
  addFootprint(benchGroup, 0, 0.153, benchWidth + 0.32, 0.225);
}
function buildLockerBank(kit, parentGroup) {
  const { rod: addRod, box: addBox, slab: addSlab, footprint: addFootprint } = kit,
    bankGroup = addYawGroup(parentGroup, 9.34, 0, -3.69, MATH_PI);
  addFootprint(bankGroup, 0, 0.263, 1.66, 0.53);
  for (const l of [-1, 1])
    for (const a of [0.054, 0.475])
      addBox(bankGroup, "rust", 9660736, l * 0.748, 0.069, a, 0.049, 0.138, 0.052);
  addBox(bankGroup, "iron", 4999233, 0, 0.988, 0.033, 1.65, 1.786, 0.03);
  for (const l of [0.135, 1.531, 1.887])
    addSlab(bankGroup, "steel", 8359556, 0, l, 0.27, 1.666, 0.05, 0.537, 0.006);
  for (let l = 0; l <= 4; l++)
    addSlab(bankGroup, "steel", 11911090, (l - 2) * 0.409, 0.995, 0.256, 0.023, 1.79, 0.511);
  for (let l = 0; l < 4; l++) {
    const a = (l - 1.5) * 0.409;
    addRod(bankGroup, "rust", 9991764, [a - 0.2, 1.411, 0.251], [a + 0.2, 1.411, 0.251], 0.011);
    if (l === 1) {
      buildHangingClothDrape(kit, bankGroup, a, 1.411, 0.267, 0.304, 1.102, 6713967, 0.4);
      addSlab(bankGroup, "wood", 11839107, a, 1.613, 0.27, 0.325, 0.111, 0.307).rotation.y = -0.088;
      for (let c = 0; c < 3; c++)
        addSlab(
          bankGroup,
          "paper",
          11646386,
          a + 0.028,
          1.676 + c * 0.017,
          0.284,
          0.253,
          0.017,
          0.302,
        ).rotation.y = 0.14 - c * 0.115;
      continue;
    }
    const doorAngle = [0, 0, 0.139, 0.846][l],
      doorGroup = addYawGroup(bankGroup, a - 0.197, 0, 0.529, -doorAngle),
      doorColor = l === 0 ? 10135966 : l === 2 ? 7575183 : 7768194;
    addSlab(doorGroup, "steel", doorColor, 0.198, 1.006, 0, 0.394, 1.696, 0.032, 0.006);
    if (doorAngle) addFootprint(doorGroup, 0.194, 0, 0.402, 0.045);
    for (const c of [0.289, 1.54])
      for (let i = 0; i < 6; i++) {
        const p = c + i * 0.028;
        addBox(doorGroup, "matte", 2960164, 0.196, p, 0.016, 0.233, 0.014, 0.002);
        addBox(doorGroup, "iron", doorColor, 0.196, p + 0.006, 0.021, 0.241, 0.011, 0.014).rotation.x = 0.423;
      }
    addBox(doorGroup, "metal", 7694681, 0.198, 1.412, 0.019, 0.127, 0.067, 0.012);
    addBox(doorGroup, "paper", 11836293, 0.198, 1.411, 0.026, 0.11, 0.043, 0.004);
    placeLetterLabelQuad(kit, doorGroup, String(16 + l), 0.198, 1.411, 0.0286, 0.049, 0.043, 4469545);
    addSlab(doorGroup, "iron", 6971736, 0.324, 1.054, 0.02, 0.061, 0.17, 0.025, 0.008);
    for (const c of [1.01, 1.114])
      addRod(doorGroup, "metal", 6837316, [0.326, c, 0.024], [0.326, c, 0.066], 0.009, 6);
    addRod(doorGroup, "metal", 8550247, [0.326, 1.01, 0.066], [0.326, 1.114, 0.066], 0.012);
    for (const c of [0.354, 0.997, 1.681])
      addRod(doorGroup, "metal", 9733751, [0, c - 0.045, 0.023], [0, c + 0.045, 0.023], 0.012);
  }
}
function buildTiledWallBand(kit, parentGroup, wallWidth, bottomY, topY, tileColor, holeCells, seedIndex) {
  const uvShiftU = ((seedIndex * 3) % 7) * 0.18,
    uvShiftV = ((seedIndex * 2) % 9) * 0.18 + (bottomY === 0 ? 0.07 : 0),
    addTilePiece = (i, p, b, h) => {
      if (p - i < 0.002 || h - b < 0.002) return;
      const m = kit.box(
        parentGroup,
        "tile",
        tileColor,
        (i + p - wallWidth) / 2,
        (b + h) / 2,
        0.016,
        p - i,
        h - b,
        0.032,
      );
      m.userData.uvOffset = [uvShiftU + i, uvShiftV + b - bottomY];
      m.userData.coating = 10;
      m.userData.chart = [4];
    },
    holesByRow = new Map();
  for (const [i, p] of holeCells) {
    const b = bottomY + p * 0.18 - (bottomY === 0 ? 0.07 : 0);
    if (!(b < bottomY || b + 0.18 > topY || i * 0.18 + 0.18 > wallWidth)) {
      if (!holesByRow.has(b)) holesByRow.set(b, []);
      holesByRow.get(b).push(i * 0.18);
    }
  }
  let rowCursorY = bottomY;
  for (const [i, p] of [...holesByRow].sort((b, h) => b[0] - h[0])) {
    addTilePiece(0, wallWidth, rowCursorY, i);
    let b = 0;
    for (const h of p.sort((m, w) => m - w)) {
      addTilePiece(b, h, i, i + 0.18);
      const m = h - wallWidth / 2,
        w = kit.box(parentGroup, "concrete", 9336163, m + 0.09, i + 0.09, 0.009, 0.18, 0.18, 0.018);
      w.userData.uvOffset = [kit.rand() * 1.8, kit.rand() * 1.8];
      w.userData.chart = [4];
      for (let v = 0; v < 4; v++) {
        const A = m + 0.027 + 0.041 * v,
          j = kit.box(
            parentGroup,
            "concrete",
            10191980,
            A,
            i + 0.078,
            0.018,
            0.021,
            kit.between(0.045, 0.126),
            0.006,
          );
        j.rotation.z = 0.139;
        j.userData.uvOffset = [kit.rand(), kit.rand()];
      }
      const g = new Shape(),
        y = kit.between(0.043, 0.16),
        M = kit.between(0.028, 0.12);
      g.moveTo(0, 0);
      g.lineTo(y, 0);
      g.lineTo(y * 0.57, M * 0.34);
      g.lineTo(y * 0.37, M * 0.312);
      g.lineTo(0, M);
      g.closePath();
      const z = new ExtrudeGeometry(g, {
        depth: 0.012,
        bevelEnabled: false,
      });
      remapGeometryUvRect(z, 0.007, 0.006, 1, 1);
      if (kit.rand() < 0.5) kit.place(parentGroup, z, "tile", tileColor, m + 0.001, i + 0.001, 0.021);
      else kit.place(parentGroup, z, "tile", tileColor, m + 0.179, i + 0.179, 0.021).rotation.z = MATH_PI;
      b = h + 0.18;
    }
    addTilePiece(b, wallWidth, i, i + 0.18);
    rowCursorY = i + 0.18;
  }
  addTilePiece(0, wallWidth, rowCursorY, topY);
}
function buildVestiairesRoom(roomGroup, kit) {
  roomGroup.name = "Vestiaires";
  const { box: addBox, rod: addRod, slab: addSlab, tube: addTube, footprint: addFootprint } = kit;
  let tiledBandCounter = 0;
  function addWallSection(i, p, b, h, m = [], w = [], g = 2.27) {
    const y = addYawGroup(roomGroup, i, 0, p, h),
      M = Math.min(1.19, g);
    buildTiledWallBand(kit, y, b, 0, M, 9349025, m, tiledBandCounter++);
    if (g > M) buildTiledWallBand(kit, y, b, M, g, 15196885, w, tiledBandCounter++);
    addBox(y, "iron", 6382425, 0, M - 0.021, 0.031, b, 0.041, 0.017);
    addBox(y, "concrete", 7499881, 0, 0.057, 0.027, b, 0.11, 0.037);
    addBox(y, "paint", 12040097, 0, g, 0.024, b, 0.026, 0.044);
  }
  addWallSection(
    8.05,
    -10.5,
    4.496,
    0,
    [
      [6, 2],
      [6, 3],
      [7, 3],
      [11, 4],
      [12, 4],
      [17, 1],
      [18, 1],
      [18, 2],
      [21, 5],
    ],
    [
      [19, 4],
      [20, 4],
      [20, 3],
      [7, 5],
    ],
  );
  addWallSection(
    5.8,
    -9.285,
    2.351,
    MATH_PI / 2,
    [
      [2, 1],
      [2, 2],
      [3, 2],
      [4, 2],
      [8, 5],
    ],
    [[2, 3]],
  );
  addWallSection(5.8, -4.485, 1.532, MATH_PI / 2, [
    [4, 2],
    [4, 3],
    [5, 3],
    [5, 4],
  ]);
  addWallSection(6.281, -3.65, 0.897, MATH_PI);
  addWallSection(
    9.348,
    -3.65,
    1.814,
    MATH_PI,
    [],
    [
      [1, 4],
      [2, 4],
      [3, 4],
    ],
  );
  addWallSection(
    10.3,
    -9.632,
    1.648,
    -MATH_PI / 2,
    [
      [4, 2],
      [5, 2],
      [6, 3],
    ],
    [[1, 4]],
  );
  addWallSection(
    10.3,
    -7,
    3.616,
    -MATH_PI / 2,
    [
      [2, 3],
      [2, 4],
      [3, 4],
    ],
    [],
    0.91,
  );
  addWallSection(
    10.3,
    -4.464,
    1.453,
    -MATH_PI / 2,
    [
      [4, 3],
      [5, 3],
    ],
    [
      [1, 1],
      [2, 0],
      [2, 1],
      [3, 1],
      [2, 2],
    ],
  );
  const sinkBayGroup = addYawGroup(roomGroup, 8.36, 0, -10.5);
  addFootprint(sinkBayGroup, 0, 0.315, 2.37, 0.593);
  addFootprint(sinkBayGroup, 1.626, 0.163, 0.281, 0.325);
  addFootprint(sinkBayGroup, -1.421, 0.105, 0.208, 0.213);
  for (const [i, p] of [-0.797, 0, 0.797].entries()) {
    buildEnamelWashbasin(kit, sinkBayGroup, p, i);
    buildBasinMirrorCabinet(kit, sinkBayGroup, p, [1, 0, 2][i]);
  }
  addTube(
    sinkBayGroup,
    "rust",
    13286301,
    [
      [-1.898, 0.267, 0.024],
      [-1.89, 0.267, 0.091],
      [-1.8, 0.267, 0.1],
      [1.57, 0.267, 0.1],
    ],
    0.017,
    12,
  );
  for (const i of [-1.89, -1.31, -0.444, 0.44, 1.321])
    addBox(sinkBayGroup, "iron", 12760747, i, 0.267, 0.066, 0.029, 0.045, 0.089);
  for (const i of [0.13, 0.248]) {
    const p = i < 0.2 ? 1.562 : 1.689;
    addRod(sinkBayGroup, "rust", 13546127, [p, 0.001, i], [p, 3.45, i], 0.041, 12);
    for (const b of [0.16, 0.831, 1.635, 2.822]) {
      addRod(sinkBayGroup, "iron", 10391418, [p, b - 0.032, i], [p, b + 0.032, i], 0.057, 10);
      addBox(sinkBayGroup, "iron", 8087637, p, b, i * 0.5, 0.087, 0.038, i);
    }
  }
  addTube(
    sinkBayGroup,
    "iron",
    12099720,
    [
      [1.65, 0.269, 0.101],
      [1.72, 0.269, 0.103],
      [1.72, 0.45, 0.113],
      [1.689, 0.54, 0.248],
    ],
    0.022,
    10,
  );
  const applianceX = -1.421;
  addSlab(sinkBayGroup, "enamel", 13155998, applianceX, 1.335, 0.119, 0.201, 0.341, 0.169, 0.028);
  addBox(sinkBayGroup, "plastic", 8679750, applianceX, 1.381, 0.206, 0.042, 0.152, 0.008);
  addBox(sinkBayGroup, "metal", 4274992, applianceX, 1.191, 0.206, 0.178, 0.036, 0.009);
  addRod(sinkBayGroup, "metal", 7889751, [applianceX, 1.13, 0.164], [applianceX, 1.19, 0.164], 0.02);
  buildPinnedPaperSheet(kit, sinkBayGroup, 6, -1.994, 1.614, 0.035, 0.614, 0.864, 0.027);
  const s = addSlab(sinkBayGroup, "matte", 10721125, -0.102, 1.193, 0.134, 0.09, 0.033, 0.06, 0.015);
  s.rotation.y = -0.23;
  addRod(sinkBayGroup, "iron", 12430999, [0.998, 1.084, 0.146], [1.352, 1.084, 0.146], 0.011);
  for (const i of [0.998, 1.352])
    addRod(sinkBayGroup, "rust", 11313027, [i, 1.084, 0.146], [i, 1.084, 0.033], 0.014);
  buildHangingClothDrape(kit, sinkBayGroup, 1.238, 1.084, 0.146, 0.299, 0.631, 9596513, 1.83);
  const heaterGroup = addYawGroup(roomGroup, 5.8, 0, -9.528, MATH_PI / 2);
  addFootprint(heaterGroup, 0, 0.311, 0.558, 0.541);
  kit.lathe(
    heaterGroup,
    "enamel",
    15986139,
    0,
    1.17,
    0.329,
    [
      [0.001, 0],
      [0.105, 0.01],
      [0.196, 0.03],
      [0.246, 0.077],
      [0.257, 0.118],
      [0.257, 1.073],
      [0.239, 1.114],
      [0.207, 1.132],
      [0.136, 1.147],
      [0.001, 1.153],
    ],
    24,
  );
  addSlab(heaterGroup, "steel", 13024680, 0, 1.811, 0.585, 0.149, 0.143, 0.016, 0.005);
  placeLetterLabelQuad(kit, heaterGroup, "SÉRIE 120", 0, 1.848, 0.594, 0.133, 0.037, 3688515);
  placeLetterLabelQuad(kit, heaterGroup, "220 V  MONO", 0, 1.803, 0.594, 0.123, 0.031, 5587761);
  placeLetterLabelQuad(kit, heaterGroup, "2400 W", 0, 1.766, 0.594, 0.091, 0.022, 5587761);
  addRod(heaterGroup, "iron", 6838088, [0, 1.989, 0.57], [0, 1.989, 0.598], 0.054, 20);
  addRod(heaterGroup, "paper", 13284503, [0, 1.989, 0.598], [0, 1.989, 0.601], 0.045, 20);
  addBox(heaterGroup, "iron", 6697779, 0.008, 2.001, 0.602, 0.004, 0.043, 0.002).rotation.z = -0.588;
  for (const i of [1.424, 2.086]) {
    addRod(heaterGroup, "iron", 7695713, [0, i, 0.329], [0, i + 0.032, 0.329], 0.261, 24);
    addBox(heaterGroup, "rust", 10060391, 0, i, 0.089, 0.34, 0.087, 0.156);
  }
  for (const i of [-1, 1]) {
    const p = i * 0.094;
    addTube(
      heaterGroup,
      "rust",
      11375213,
      [
        [p, 1.222, 0.32],
        [p, 1.001, 0.32],
        [p, 0.939, 0.15],
        [p, 0.875, 0.111],
        [p, 0.006, 0.111],
      ],
      0.019,
      15,
    );
    addRod(heaterGroup, "iron", 11242346, [p, 1.04, 0.316], [p, 1.106, 0.316], 0.034, 6);
    addRod(heaterGroup, "metal", 8612179, [p, 1.073, 0.32], [p, 1.073, 0.421], 0.01);
    addRod(
      heaterGroup,
      "iron",
      i === 1 ? 7440523 : 10111289,
      [p, 1.073, 0.411],
      [p, 1.073, 0.435],
      0.047,
      12,
    );
  }
  for (let i = 0; i < 2; i++) {
    const p = 2.67 + i * 0.21;
    addRod(roomGroup, "rust", 13152152, [5.935, p, -10.397], [10.297, p, -10.397], 0.044, 10);
    addRod(roomGroup, "iron", 10590855, [5.92, p, -10.496], [5.92, p, -3.653], 0.051, 10);
    for (let b = 0; b < 5; b++) {
      const h = -10.001 + b * 1.453;
      addRod(roomGroup, "rust", 10983300, [5.92, p, h], [5.92, p, h + 0.072], 0.063);
      addBox(roomGroup, "iron", 9208437, 5.86, p, h + 0.035, 0.12, 0.038, 0.06);
    }
  }
  buildLockerBank(kit, roomGroup);
  buildSlatBench(kit, roomGroup, 10.3, -7.314, -MATH_PI / 2, 18);
  buildHangingStripLight(kit, roomGroup, 8.01, -8.712, 1.589, 0.32, 0.021, true);
  buildHangingStripLight(kit, roomGroup, 8.01, -5.337, 1.589, 0.32);
  buildBucketMopAndFloorShards(kit, roomGroup);
}
function buildHangingGarmentRows(kit, parentGroup) {
  const {
    rod: addRod,
    box: addBox,
    tube: addTube,
    sheet: addSheet,
    between: randBetween,
    detail: markDetail,
    slab: addSlab,
  } = kit;
  for (const side of [-1, 1]) {
    const railGroup = addYawGroup(parentGroup, 10.3, 0, side * 0.901, -MATH_PI / 2),
      garmentCount = side === 1 ? 34 : 19;
    if (side === 1) kit.footprint(railGroup, 0.476, 0.201, 0.821, 0.377);
    const railLength = 1.768;
    addSlab(railGroup, "steel", 13157042, 0, 3.051, 0.109, railLength, 0.081, 0.082, 0.009);
    for (const h of [-0.792, 0.792]) addBox(railGroup, "rust", 15256999, h, 3.057, 0.05, 0.077, 0.117, 0.088);
    const sagOffsetFn = (h, m) => 0.121 * h * pow(m / garmentCount, 1.9) * (side === 1 ? -0.61 : 1),
      wobbleFn = (h, m) => 0.025 * sin(m * 0.36 + h * 4.2) * h * h + 0.016 * sin(3.2 * h) * h * h;
    for (let h = 0; h < garmentCount; h++) {
      if ((h === 23 || h === 32) && side === 1) continue;
      const m =
          (side === 1 && [16, 17, 29, 30, 31, 33].includes(h)) || (side === -1 && [14, 15, 18].includes(h)),
        w = randBetween(0.56, 0.74),
        g = h === 31 || h === 18 ? 0.264 : 0.049,
        y = kit.pick([13749439, 13289920, 12564905, 13619139]);
      addSheet(
        railGroup,
        "paint",
        y,
        m ? 18 : 9,
        2,
        (M, z) => {
          const v = M * 2 - 1,
            A = z - 0.5,
            j = m ? pow(Math.max(0, 0.86 - (v - 0.38) * 2), 2) : 0,
            S = m ? Math.max(0, 1 - abs(v - 0.37) * 2.7) * 0.087 : 0,
            D = w + (m ? Math.sin(4 * v) * 0.8 : 0),
            P = m ? g * pow(Math.max(0, v + 0.19), 2) : 0;
          return [
            v * railLength * 0.5 - P * 0.19 - S * 0.05,
            2.98 -
              h * 0.044 +
              sagOffsetFn(v, h) +
              0.059 * A * sin(D) +
              v * v * 0.006 +
              wobbleFn(v, h) * 0.3 -
              P +
              S,
            0.11 +
              0.059 * A * cos(D) -
              0.01 * A * A +
              0.009 * sin(2.2 * h) * v * v +
              P * 0.6 +
              j * 0.002 -
              S * 0.28,
          ];
        },
        railLength,
        0.061,
      );
    }
    for (const h of [-0.774, 0.713]) {
      const m = h * railLength * 0.5,
        w = 2.98 - (garmentCount - 0.5) * 0.044 + sagOffsetFn(h, garmentCount);
      for (const g of [-0.025, 0.025]) {
        const M =
          side === 1 && h > 0
            ? [
                [m, 3.049, 0.11 + g],
                [m, 2.38, 0.11 + g],
                [m + 0.085, 2.049, 0.164 + g],
                [m + 0.036, 1.715, 0.206 + g],
                [m - 0.113, 1.061, 0.199 + g],
              ]
            : [
                [m, 3.049, 0.11 + g],
                [m, w, 0.11 + g],
              ];
        if (M.length === 2) markDetail(addRod(railGroup, "fabric", 10786674, ...M, 0.005, 4));
        else markDetail(addTube(railGroup, "fabric", 10786674, M, 0.005, 15, 4));
      }
    }
    const hemX = side === 1 ? 0.846 : -0.842;
    addTube(
      railGroup,
      "fabric",
      13351320,
      [
        [hemX, 3.034, 0.112],
        [hemX - 0.006, 2.407, 0.114],
        [hemX - 0.012, 1.931, 0.144],
        [hemX - 0.032, 1.866, 0.174],
        [hemX - 0.047, 1.943, 0.168],
        [hemX - 0.052, 3.027, 0.149],
      ],
      0.0033,
      22,
      4,
    );
    addRod(railGroup, "wood", 14401696, [hemX - 0.032, 1.816, 0.172], [hemX - 0.032, 1.898, 0.172], 0.009, 6);
  }
}
function buildDrawerLabelPull(kit, drawerFront, posX, posY, posZ, pullWidth = 0.143) {
  const { box: addBox, rod: addRod, tube: addTube, detail: markDetail } = kit;
  addBox(drawerFront, "metal", 6445135, posX, posY + 0.03, posZ, 0.128, 0.057, 0.006);
  addBox(
    drawerFront,
    "paper",
    kit.pick([12497818, 13943198, 9671039]),
    posX,
    posY + 0.03,
    posZ + 0.004,
    0.109,
    0.034,
    0.002,
  );
  const labelIndex =
    Math.abs(Math.round(drawerFront.position.y * 163 + drawerFront.position.z * 207 + posX * 37)) % 16;
  placeLetterLabelQuad(
    kit,
    drawerFront,
    PAPER_LABEL_TEXTS[labelIndex],
    posX,
    posY + 0.03,
    posZ + 0.0056,
    0.096,
    0.027,
    4997941,
  );
  for (const c of [-1, 1])
    markDetail(
      addRod(
        drawerFront,
        "metal",
        7564133,
        [posX + c * pullWidth * 0.5, posY - 0.029, posZ],
        [posX + c * pullWidth * 0.5, posY - 0.029, posZ + 0.01],
        0.015,
        6,
      ),
    );
  const halfWidth = pullWidth * 0.5;
  addTube(
    drawerFront,
    "metal",
    10852997,
    [
      [posX - halfWidth, posY - 0.03, posZ],
      [posX - halfWidth, posY - 0.03, posZ + 0.029],
      [posX - halfWidth + 0.013, posY - 0.03, posZ + 0.043],
      [posX + halfWidth - 0.013, posY - 0.03, posZ + 0.043],
      [posX + halfWidth, posY - 0.03, posZ + 0.029],
      [posX + halfWidth, posY - 0.03, posZ],
    ],
    0.007,
    10,
    6,
  );
}
function buildFilingCabinet(kit, parentGroup, posX, posZ, yawAngle, drawerCount, drawerPullOuts, steelColor) {
  const { box: addBox, slab: addSlab, footprint: addFootprint, pick: pickOne, between: randBetween } = kit,
    cabinetGroup = addYawGroup(parentGroup, posX, 0, posZ, yawAngle),
    cabinetWidth = 0.498,
    cabinetDepth = 0.626,
    cabinetHeight = 0.101 + 0.31 * drawerCount,
    maxPullOut = Math.max(...drawerPullOuts);
  addFootprint(cabinetGroup, 0, maxPullOut * 0.5, cabinetWidth, cabinetDepth + 0.03 + maxPullOut);
  addBox(cabinetGroup, "iron", 6314055, 0, 0.048, 0, cabinetWidth - 0.048, 0.094, cabinetDepth - 0.048);
  addSlab(
    cabinetGroup,
    "steel",
    steelColor,
    0,
    cabinetHeight - 0.018,
    0,
    cabinetWidth,
    0.036,
    cabinetDepth,
    0.006,
  );
  for (const w of [-1, 1])
    addSlab(
      cabinetGroup,
      "steel",
      steelColor,
      w * (cabinetWidth / 2 - 0.012),
      cabinetHeight / 2 + 0.033,
      0,
      0.024,
      cabinetHeight - 0.087,
      cabinetDepth,
      0.005,
    );
  addSlab(
    cabinetGroup,
    "steel",
    8682608,
    0,
    cabinetHeight / 2 + 0.032,
    -cabinetDepth / 2 + 0.017,
    cabinetWidth - 0.023,
    cabinetHeight - 0.096,
    0.034,
  );
  addBox(
    cabinetGroup,
    "matte",
    1907480,
    0,
    (cabinetHeight + 0.061) / 2,
    -0.228,
    cabinetWidth - 0.041,
    cabinetHeight - 0.104,
    0.112,
  );
  for (let w = 0; w < drawerCount; w++) {
    const drawerBaseY = 0.224 + w * 0.31,
      drawerGroup = addYawGroup(cabinetGroup, 0, drawerBaseY, 0.307 + drawerPullOuts[w]);
    addBox(cabinetGroup, "metal", 4341299, 0, drawerBaseY - 0.152, 0.055, cabinetWidth - 0.034, 0.019, 0.517);
    if (
      !(w === 2 && !drawerPullOuts[w] && drawerCount === 5) &&
      (addSlab(drawerGroup, "steel", steelColor, 0, 0, 0.007, cabinetWidth - 0.04, 0.292, 0.034, 0.006),
      buildDrawerLabelPull(kit, drawerGroup, 0, 0.034, 0.026, 0.172),
      drawerPullOuts[w] > 0.014)
    ) {
      addSlab(drawerGroup, "iron", 6051146, 0, -0.116, -0.255, cabinetWidth - 0.07, 0.023, 0.498);
      for (const M of [-1, 1]) {
        addSlab(drawerGroup, "steel", 8550504, M * 0.203, -0.027, -0.26, 0.019, 0.206, 0.51);
        addBox(drawerGroup, "iron", 8485225, M * 0.218, -0.044, -0.247, 0.018, 0.024, 0.487);
      }
      if (w !== 3 || drawerCount === 4) {
        const M = Math.floor(randBetween(5, 13));
        for (let z = 0; z < M; z++) {
          const paperColor = pickOne([13812106, 9873041, 12027492, 14203272, 9860712]),
            paperGroup = addYawGroup(drawerGroup, randBetween(-0.008, 0.011), -0.091, -0.042 - z * 0.027);
          paperGroup.rotation.x = -0.088 - 0.032 * z;
          const paperHeight = randBetween(0.178, 0.23);
          addBox(paperGroup, "paper", paperColor, 0, paperHeight / 2, 0, 0.366, paperHeight, 0.025);
          addBox(paperGroup, "paper", 12893609, 0, paperHeight - 0.007, 0, 0.356, 0.027, 0.014);
          addBox(
            paperGroup,
            "paper",
            paperColor,
            randBetween(-0.125, 0.125),
            paperHeight + 0.009,
            0.009,
            0.087,
            0.027,
            0.004,
          );
        }
      }
    }
  }
  return addYawGroup(cabinetGroup, 0, cabinetHeight, 0);
}
function buildCrtComputerStation(kit, deskGroup) {
  const {
      slab: addSlab,
      rod: addRod,
      box: addBox,
      lathe: addLathe,
      tube: addTube,
      sheet: addSheet,
      detail: markDetail,
      orb: addOrb,
    } = kit,
    bezelColor = 15195327;
  addSlab(deskGroup, "steel", 14801867, 0, 0.092, 0, 0.488, 0.164, 0.461, 0.009);
  addSlab(deskGroup, "steel", 15985625, 0, 0.092, 0.225, 0.491, 0.161, 0.037, 0.008);
  for (const h of [-0.166, 0.164])
    for (const m of [-0.154, 0.154]) addBox(deskGroup, "plastic", 2696478, h, 0.008, m, 0.041, 0.016, 0.045);
  for (const h of [0.071, 0.127]) {
    addBox(deskGroup, "matte", 4538164, 0.107, h, 0.244, 0.203, 0.049, 0.006);
    addBox(deskGroup, "plastic", 10852484, 0.107, h, 0.247, 0.199, 0.043, 0.005);
    addBox(deskGroup, "matte", 2433822, 0.099, h + 0.003, 0.251, 0.161, 0.01, 0.004);
    addBox(deskGroup, "plastic", 9206889, 0.179, h - 0.012, 0.254, 0.032, 0.011, 0.009);
  }
  for (let h = 0; h < 13; h++)
    markDetail(addBox(deskGroup, "matte", 5326905, -0.208 + 0.013 * h, 0.051, 0.244, 0.005, 0.041, 0.002));
  addSlab(deskGroup, "plastic", 6443840, -0.188, 0.129, 0.247, 0.046, 0.032, 0.009, 0.003);
  addBox(deskGroup, "plastic", 10055995, -0.092, 0.129, 0.247, 0.017, 0.007, 0.004);
  const monitorBaseGroup = addYawGroup(deskGroup, 0.007, 0.174, 0.008, -0.064);
  addLathe(
    monitorBaseGroup,
    "plastic",
    9274230,
    0,
    0,
    0,
    [
      [0.153, 0.001],
      [0.152, 0.02],
      [0.134, 0.028],
      [0.122, 0.048],
      [0.118, 0.071],
    ],
    16,
  );
  const monitorGroup = addYawGroup(monitorBaseGroup, 0, 0.211, 0.005);
  monitorGroup.rotation.x = -0.058;
  addSlab(monitorGroup, "steel", 14800828, 0, 0, 0.079, 0.394, 0.326, 0.219, 0.017);
  addSlab(monitorGroup, "plastic", 9733743, 0, 0.005, -0.078, 0.337, 0.27, 0.198, 0.022);
  addSlab(monitorGroup, "plastic", 7497818, 0, 0.004, -0.163, 0.262, 0.19, 0.078, 0.018);
  for (let h = -1; h <= 1; h += 2) {
    for (let m = 0; m < 13; m++)
      markDetail(
        addBox(monitorGroup, "matte", 4208686, h * 0.169, 0.073 - m * 0.0115, -0.102, 0.003, 0.004, 0.094),
      );
    for (let m = 0; m < 9; m++)
      markDetail(
        addBox(monitorGroup, "matte", 5327422, h * 0.101, 0.163, 0.016 + m * 0.009, 0.091, 0.002, 0.003),
      );
  }
  addSlab(monitorGroup, "plastic", 12036748, 0, 0, 0.164, 0.4, 0.331, 0.093, 0.017);
  addSlab(monitorGroup, "matte", 6248009, 0, 0.013, 0.21, 0.349, 0.264, 0.05, 0.012);
  for (const h of [-1, 1]) {
    addSlab(monitorGroup, "steel", bezelColor, h * 0.181, 0.012, 0.22, 0.036, 0.275, 0.048, 0.009);
    addSlab(monitorGroup, "steel", bezelColor, 0, h * 0.142 + 0.012, 0.22, 0.392, 0.034, 0.048, 0.009);
  }
  addSlab(monitorGroup, "steel", 16183260, 0, -0.141, 0.225, 0.378, 0.043, 0.048, 0.007);
  const screenCurveFn = (h, m) => {
    const w = h - 0.5,
      g = m - 0.5;
    return [0.329 * w, 0.013 + 0.249 * g, 0.251 - 0.031 * (w * w + g * g)];
  };
  addSheet(monitorGroup, "mirror", 5068374, 18, 14, screenCurveFn);
  for (let h = 0; h < 7; h++) {
    const m = (h * 2 * MATH_PI) / 7 + 0.082,
      w = [];
    for (let g = 0; g < 4; g++) {
      const y = g * 0.043,
        M = 0.723 + y * cos(m),
        z = 0.206 + y * sin(m) * 1.23 + kit.between(-0.01, 0.01),
        [v, A, j] = screenCurveFn(M, z);
      w.push([v, A, j + 8e-4]);
    }
    markDetail(addTube(monitorGroup, "matte", h % 2 === 0 ? 1513493 : 4868931, w, 68e-5, 4, 3));
  }
  for (let h = 0; h < 3; h++)
    addBox(monitorGroup, "plastic", 6839884, 0.054 + 0.024 * h, -0.141, 0.251, 0.017, 0.008, 0.007);
  addBox(monitorGroup, "plastic", 6315601, 0.148, -0.14, 0.254, 0.043, 0.021, 0.014);
  addBox(monitorGroup, "plastic", 5595449, 0.122, -0.139, 0.25, 0.006, 0.007, 0.004);
  addBox(monitorGroup, "iron", 7826007, -0.116, -0.139, 0.251, 0.092, 0.019, 0.003);
  placeLetterLabelQuad(kit, monitorGroup, "TL 14  RVB", -0.116, -0.139, 0.253, 0.08, 0.019, 12826782);
  addBox(deskGroup, "paper", 12234129, -0.071, 0.098, 0.244, 0.082, 0.021, 0.002);
  placeLetterLabelQuad(kit, deskGroup, "F.D.O.  07", -0.071, 0.098, 0.2454, 0.076, 0.018, 4537904);
  const keyboardGroup = addYawGroup(deskGroup, -0.04, 0.023, 0.392, -0.075);
  keyboardGroup.rotation.x = 0.066;
  addSlab(keyboardGroup, "plastic", 12235164, 0, 0, 0, 0.474, 0.033, 0.17, 0.011);
  addBox(keyboardGroup, "matte", 3354409, 0, 0.016, 0, 0.452, 0.006, 0.15);
  for (let h = 0; h < 6; h++)
    for (let m = 0; m < 21; m++) {
      if (
        (h === 0 && (m === 2 || m === 7 || m === 11)) ||
        (m === 9 && h === 3) ||
        (h === 4 && m === 5) ||
        (h === 5 && m > 3 && m < 11) ||
        (h === 3 && m === 16)
      )
        continue;
      const w = -0.212 + m * 0.0213,
        g = -0.063 + h * 0.0246,
        y = kit.pick([12233100, 11707785, 13220767, 12365464]);
      markDetail(
        addBox(keyboardGroup, "plastic", m === 16 || h === 0 ? 9536623 : y, w, 0.025, g, 0.019, 0.014, 0.021),
      );
      if (KEYBOARD_KEY_ROWS[h][m])
        placeLetterLabelQuad(
          kit,
          keyboardGroup,
          KEYBOARD_KEY_ROWS[h][m],
          w,
          0.0324,
          g - 0.001,
          0.015,
          0.013,
          5918525,
          true,
        );
    }
  addBox(keyboardGroup, "plastic", 12300698, -0.063, 0.026, 0.06, 0.165, 0.016, 0.021);
  const mouseGroup = addYawGroup(deskGroup, 0.284, 0, 0.371, 0.36);
  addOrb(mouseGroup, "plastic", 11379085, 0, 0.018, 0, 0.034, 0.017, 0.052);
  addBox(mouseGroup, "plastic", 4472115, 0, 0.031, -0.018, 0.003, 0.004, 0.032);
  addTube(
    deskGroup,
    "plastic",
    5326910,
    [
      [0.288, 0.018, 0.34],
      [0.263, 0.007, 0.284],
      [0.346, 0.006, 0.207],
      [0.364, 0.006, 0.03],
      [0.292, 0.009, -0.058],
      [0.277, 0.004, -0.214],
      [0.198, 0.011, -0.275],
      [0.14, 0.064, -0.237],
    ],
    0.0036,
    28,
  );
  addTube(
    deskGroup,
    "plastic",
    5130558,
    [
      [-0.128, 0.027, 0.321],
      [-0.217, 0.007, 0.282],
      [-0.29, 0.005, 0.102],
      [-0.272, 0.005, -0.153],
      [-0.17, 0.006, -0.284],
      [-0.129, 0.097, -0.231],
    ],
    0.0045,
    24,
  );
}
function buildSwivelOfficeChair(kit, parentGroup, posX, posZ) {
  const {
      rod: addRod,
      box: addBox,
      slab: addSlab,
      lathe: addLathe,
      tube: addTube,
      footprint: addFootprint,
    } = kit,
    chairGroup = addYawGroup(parentGroup, posX, 0, posZ, 2.13);
  addFootprint(chairGroup, 0, -0.045, 0.54, 0.597);
  for (let c = 0; c < 5; c++) {
    const i = addYawGroup(chairGroup, 0, 0, 0, (c * 2 * MATH_PI) / 5);
    addBox(i, "iron", 5328452, 0, 0.109, 0.141, 0.04, 0.031, 0.308).rotation.x = 0.174;
    addRod(i, "plastic", 3551274, [0, 0.034, 0.282], [0, 0.093, 0.282], 0.018);
    for (const p of [-1, 1])
      addRod(i, "plastic", 2564641, [p * 0.004, 0.032, 0.293], [p * 0.022, 0.032, 0.293], 0.032, 10);
  }
  addLathe(
    chairGroup,
    "iron",
    7959664,
    0,
    0.075,
    0,
    [
      [0.037, 0.002],
      [0.042, 0.029],
      [0.037, 0.086],
      [0.033, 0.207],
      [0.029, 0.225],
      [0.025, 0.307],
      [0.053, 0.326],
    ],
    12,
  );
  addSlab(chairGroup, "plastic", 3616810, 0, 0.388, 0, 0.452, 0.062, 0.445, 0.024);
  addSlab(chairGroup, "fabric", 7172455, 0, 0.439, 0.01, 0.47, 0.093, 0.446, 0.044);
  const backrestGroup = addYawGroup(chairGroup, 0, 0.71, -0.274, -0.11);
  backrestGroup.rotation.x = -0.121;
  addTube(
    chairGroup,
    "metal",
    7102806,
    [
      [0, 0.364, -0.104],
      [0, 0.357, -0.24],
      [0, 0.415, -0.319],
      [0, 0.659, -0.321],
      [0, 0.706, -0.295],
    ],
    0.024,
    14,
  );
  addSlab(backrestGroup, "plastic", 3616554, 0, 0, -0.021, 0.441, 0.332, 0.043, 0.021);
  addSlab(backrestGroup, "fabric", 6908760, 0, 0, 0.021, 0.44, 0.331, 0.075, 0.035);
  for (const c of [0.366, 0.476])
    addRod(chairGroup, "metal", 5129789, [-0.019, c, -0.294], [0.019, c, -0.294], 0.012, 6);
  addRod(chairGroup, "metal", 8221022, [0, 0.344, 0.014], [0.289, 0.321, 0.046], 0.009, 6);
  addSlab(chairGroup, "plastic", 3682090, 0.27, 0.322, 0.042, 0.093, 0.027, 0.032, 0.011);
}
function buildCardboardArchiveBox(kit, parentGroup, posX, posY, posZ, yawAngle, isOpen = false) {
  const { box: addBox, slab: addSlab, between: randBetween } = kit,
    boxGroup = addYawGroup(parentGroup, posX, posY, posZ, yawAngle),
    cardboardColor = kit.pick([12426099, 9600099, 11574656, 12627342]);
  if (isOpen) {
    addBox(boxGroup, "paper", cardboardColor, 0, 0.009, 0, 0.359, 0.018, 0.375);
    for (const c of [-1, 1]) {
      addBox(boxGroup, "paper", cardboardColor, c * 0.177, 0.124, 0, 0.007, 0.248, 0.373);
      addBox(boxGroup, "paper", cardboardColor, 0, 0.124, c * 0.183, 0.351, 0.248, 0.007);
      addBox(boxGroup, "paper", cardboardColor, c * 0.24, 0.287, 0, 0.147, 0.008, 0.37).rotation.z =
        c * 0.533;
    }
    for (let c = 0; c < 9; c++)
      addBox(
        boxGroup,
        "paper",
        kit.pick([13286311, 14405038, 9865328]),
        randBetween(-0.011, 0.011),
        0.149,
        -0.148 + c * 0.036,
        0.294,
        randBetween(0.22, 0.268),
        0.034,
      );
  } else {
    addSlab(boxGroup, "paper", cardboardColor, 0, 0.122, 0, 0.36, 0.244, 0.367, 0.005);
    addSlab(boxGroup, "paper", 11968385, 0, 0.241, 0, 0.368, 0.042, 0.376, 0.004);
    addBox(boxGroup, "paper", 11639412, 0, 0.262, 0, 0.061, 0.001, 0.377);
  }
  addBox(boxGroup, "matte", 3418138, 0, 0.179, 0.187, 0.117, 0.037, 0.006);
  addBox(boxGroup, "paper", 15261901, 0, 0.091, 0.188, 0.144, 0.082, 0.003);
  for (let c = 0; c < 3; c++)
    addBox(
      boxGroup,
      "matte",
      7234135,
      -0.018,
      0.111 - c * 0.014,
      0.19,
      randBetween(0.041, 0.096),
      0.003,
      0.001,
    );
}
function buildArchiveShelvingUnit(kit, parentGroup) {
  const {
      box: addBox,
      rod: addRod,
      slab: addSlab,
      pick: pickOne,
      between: randBetween,
      footprint: addFootprint,
    } = kit,
    shelfGroup = addYawGroup(parentGroup, 5.803, 0, 2.179, MATH_PI / 2);
  addFootprint(shelfGroup, 0, 0.234, 1.678, 0.445);
  for (const n of [-1, 1]) {
    for (const e of [0.036, 0.431]) {
      addBox(shelfGroup, "iron", 8484711, n * 0.817, 1.008, e, 0.035, 2.016, 0.031);
      addBox(shelfGroup, "rust", 12363411, n * 0.817, 0.023, e, 0.065, 0.044, 0.058);
      if (e > 0.2)
        for (let s = 0; s < 18; s++)
          kit.detail(
            addBox(shelfGroup, "matte", 3419946, n * 0.817, 0.177 + s * 0.1, e + 0.016, 0.008, 0.022, 0.002),
          );
    }
    addRod(shelfGroup, "rust", 11773839, [n * 0.813, 0.073, 0.02], [-n * 0.813, 1.889, 0.02], 0.011, 5);
  }
  for (const n of [0.08, 0.53, 0.968, 1.392, 1.854])
    addSlab(shelfGroup, "steel", 9542031, 0, n, 0.235, 1.658, 0.035, 0.424, 0.004);
  for (const [n, e, s, c] of [
    [-0.521, 0.098, 0.237, 0.01],
    [0.521, 0.098, 0.227, -0.042],
    [0.037, 0.098, 0.206, 0.11],
    [-0.568, 0.548, 0.21, 0.122],
    [0.189, 0.548, 0.223, -0.036],
    [0.54, 1.41, 0.22, 0.07],
  ])
    buildCardboardArchiveBox(kit, shelfGroup, n, e, s, c);
  for (const [n, e, s] of [
    [-0.729, 0.985, 10],
    [0.311, 0.985, 5],
    [-0.734, 1.41, 7],
  ])
    for (let c = 0; c < s; c++) {
      const i = c === s - 1 ? -0.243 : c === s - 2 ? -0.143 : 0,
        folderGroup = addYawGroup(
          shelfGroup,
          n + c * 0.076,
          e,
          randBetween(0.081, 0.123),
          randBetween(-0.027, 0.023),
        );
      folderGroup.rotation.z = i;
      const folderColor = pickOne([5454890, 5002576, 4868929, 6833721, 6645088, 5591108]);
      addBox(folderGroup, "paper", 11445141, 0, 0.158, 0.121, 0.064, 0.308, 0.231);
      for (const h of [-1, 1])
        addBox(folderGroup, "paper", folderColor, h * 0.034, 0.162, 0.126, 0.005, 0.324, 0.252);
      addSlab(folderGroup, "fabric", folderColor, 0, 0.162, 0.253, 0.073, 0.324, 0.018, 0.006);
      addBox(
        folderGroup,
        "paper",
        pickOne([16770758, 13093042, 11908243]),
        0,
        0.212,
        0.263,
        0.052,
        0.164,
        0.003,
      );
      placeLetterLabelQuad(
        kit,
        folderGroup,
        PAPER_LABEL_TEXTS[(Math.round(e * 18) + c) % 16],
        0,
        0.212,
        0.265,
        0.133,
        0.037,
        5786429,
      ).rotation.z = MATH_PI / 2;
      addRod(folderGroup, "metal", 11511441, [0, 0.066, 0.26], [0, 0.066, 0.267], 0.018);
      addRod(folderGroup, "matte", 2104856, [0, 0.066, 0.267], [0, 0.066, 0.268], 0.013);
    }
  buildCardboardArchiveBox(kit, shelfGroup, 0.014, 1.872, 0.224, -0.06, true);
  buildCardboardArchiveBox(kit, shelfGroup, -0.53, 1.872, 0.252, 0.032);
  for (let n = 0; n < 7; n++)
    addBox(
      shelfGroup,
      "paper",
      pickOne([11181700, 13351834, 11313031]),
      0.451,
      1.886 + n * 0.028,
      0.248,
      0.308,
      0.028,
      0.274,
      randBetween(-0.13, 0.061),
    );
}
function buildNoticeBoardAndClock(kit, parentGroup) {
  const { box: addBox, rod: addRod, between: randBetween } = kit,
    boardGroup = addYawGroup(parentGroup, 5.8, 1.636, -2.208, MATH_PI / 2);
  addBox(boardGroup, "wood", 12034435, 0, 0, 0.024, 1.819, 1.151, 0.046);
  addBox(boardGroup, "paper", 11967351, 0, 0, 0.049, 1.8, 1.136, 0.008);
  for (const l of [-1, 1]) {
    addBox(boardGroup, "iron", 7760993, l * 0.903, 0, 0.045, 0.032, 1.168, 0.045);
    addBox(boardGroup, "iron", 7760993, 0, l * 0.563, 0.045, 1.806, 0.03, 0.045);
  }
  for (const [l, a, n, e, s, c] of [
    [5, -0.596, 0.102, 0.434, 0.634, -0.051],
    [0, -0.335, -0.263, 0.225, 0.311, 0.082],
    [2, -0.037, 0.179, 0.487, 0.547, -0.029],
    [7, 0.527, 0.053, 0.537, 0.759, 0.057],
    [1, 0.178, -0.261, 0.214, 0.296, -0.176],
    [3, -0.033, -0.126, 0.261, 0.313, 0.161],
  ]) {
    const i = 0.059 + 0.003 * l,
      p = buildPinnedPaperSheet(kit, boardGroup, l, a, n, i, e, s, c, false, 0.013);
    for (const b of [-1, 1])
      addRod(
        p,
        "plastic",
        kit.pick([7350306, 11573088, 5534316]),
        [b * e * 0.429, s * 0.418, -0.009],
        [b * e * 0.429, s * 0.418, 0.01],
        0.007,
      );
  }
  for (let l = 0; l < 11; l++) {
    const a = randBetween(-0.83, 0.744),
      n = randBetween(-0.502, 0.498);
    addRod(boardGroup, "metal", 12298609, [a, n, 0.051], [a, n, 0.071], 0.004);
  }
  const clockGroup = addYawGroup(parentGroup, 5.82, 2.867, 0.162, MATH_PI / 2);
  addRod(clockGroup, "iron", 5457468, [0, 0, 0], [0, 0, 0.08], 0.235, 32);
  addRod(clockGroup, "paper", 14866108, [0, 0, 0.076], [0, 0, 0.083], 0.211, 32);
  for (let l = 0; l < 12; l++) {
    const a = (MATH_PI * l) / 6;
    addBox(
      clockGroup,
      "matte",
      4406840,
      sin(a) * 0.177,
      cos(a) * 0.177,
      0.085,
      0.011,
      0.036,
      0.004,
    ).rotation.z = -a;
    if (l % 3 === 0)
      placeLetterLabelQuad(
        kit,
        clockGroup,
        String(l || 12),
        sin(a) * 0.128,
        cos(a) * 0.128,
        0.085,
        0.049,
        0.048,
        4668982,
      );
  }
  for (const [l, a] of [
    [1.347, 0.12],
    [4.574, 0.178],
  ])
    addBox(
      clockGroup,
      "iron",
      5522487,
      sin(l) * a * 0.5,
      cos(l) * a * 0.5,
      0.087,
      0.013,
      a,
      0.006,
    ).rotation.z = -l;
  addRod(clockGroup, "metal", 6444107, [0, 0, 0.081], [0, 0, 0.092], 0.017, 10);
}
function clampTubeVerticesAboveFloor(tubeMesh) {
  const positionAttr = tubeMesh.geometry.attributes.position;
  for (let t = 0; t < positionAttr.count; t++) {
    if (positionAttr.getY(t) < 0.001) positionAttr.setY(t, 0.001);
  }
}
function buildAccountingDesk(kit, parentGroup) {
  const { slab: addSlab, box: addBox, rod: addRod, tube: addTube, footprint: addFootprint } = kit,
    deskGroup = addYawGroup(parentGroup, 9.127, 0, -1.978, -0.356);
  addFootprint(deskGroup, 0, 0, 1.814, 0.896);
  addSlab(deskGroup, "wood", 8942947, 0, 0.737, 0, 1.807, 0.051, 0.907, 0.014);
  addBox(deskGroup, "iron", 5260350, 0, 0.696, 0, 1.761, 0.046, 0.855);
  addBox(deskGroup, "paint", 8225143, 0, 0.471, -0.372, 1.687, 0.398, 0.028);
  for (const s of [-1, 1]) {
    const c = s * 0.808;
    for (const i of [-0.365, 0.371]) {
      addSlab(deskGroup, "steel", 6910830, c, 0.354, i, 0.054, 0.662, 0.054, 0.005);
      addBox(deskGroup, "plastic", 3353636, c, 0.016, i, 0.062, 0.032, 0.062);
    }
    addBox(deskGroup, "iron", 5921362, c, 0.179, 0, 0.045, 0.068, 0.731);
  }
  addSlab(deskGroup, "steel", 7767932, 0.569, 0.417, 0.027, 0.421, 0.539, 0.694, 0.008);
  for (let s = 0; s < 3; s++) {
    const c = 0.247 + s * 0.171,
      i = s === 1 ? 0.548 : 0.371;
    addBox(deskGroup, "matte", 3681568, 0.569, c, 0.369, 0.393, 0.159, 0.024);
    addBox(deskGroup, "wood", 10258546, 0.569, c - 0.011, 0.224, 0.348, 0.12, (i - 0.224) * 2);
    addSlab(deskGroup, "steel", 10068113, 0.569, c, i, 0.39, 0.158, 0.033, 0.007);
    buildDrawerLabelPull(kit, deskGroup, 0.569, c, i + 0.016);
  }
  const deskTopGroup = addYawGroup(deskGroup, 0, 0.763, 0);
  buildDeskTelephone(kit, deskTopGroup);
  const computerGroup = addYawGroup(deskTopGroup, -0.163, 0, -0.113, -0.035);
  buildCrtComputerStation(kit, computerGroup);
  buildPinnedPaperSheet(kit, deskTopGroup, 0, 0.528, 0.001, 0.08, 0.223, 0.318, -0.121, true);
  buildPinnedPaperSheet(kit, deskTopGroup, 1, 0.628, 0.006, 0.134, 0.224, 0.304, 0.19, true);
  buildPinnedPaperSheet(kit, deskTopGroup, 3, -0.627, 0.002, 0.048, 0.326, 0.422, -0.124, true);
  buildPinnedPaperSheet(kit, deskTopGroup, 2, -0.61, 0.008, 0.116, 0.232, 0.297, 0.171, true);
  const cupGroup = addYawGroup(deskTopGroup, 0.462, 0, -0.231);
  kit.lathe(
    cupGroup,
    "enamel",
    15192747,
    0,
    0,
    0,
    [
      [0.032, 0],
      [0.04, 0.008],
      [0.043, 0.098],
      [0.041, 0.103],
      [0.036, 0.1],
      [0.034, 0.009],
      [0.002, 0.007],
    ],
    18,
  );
  addTube(
    cupGroup,
    "gloss",
    11708807,
    [
      [0.042, 0.083, 0],
      [0.072, 0.083, 0],
      [0.076, 0.046, 0],
      [0.043, 0.028, 0],
    ],
    0.006,
    9,
  );
  addRod(cupGroup, "matte", 4535590, [0, 0.034, 0], [0, 0.037, 0], 0.035);
  for (const [s, c, i] of [
    [0.352, -0.071, 0.63],
    [0.337, 0.071, -0.142],
    [0.409, 0.043, 0.039],
  ]) {
    const p = addYawGroup(deskTopGroup, s, 0.006, c, i);
    addRod(p, "plastic", 4146500, [0, 0, -0.069], [0, 0, 0.071], 0.005, 6);
    addRod(p, "metal", 12035201, [0, 0, 0.071], [0, 0, 0.08], 0.003, 6);
  }
  for (let s = 0; s < 2; s++) {
    const c = addYawGroup(
      deskTopGroup,
      0.692 + 0.037 * s,
      0.004 + 0.008 * s,
      -0.197 - 0.029 * s,
      0.21 - s * 0.431,
    );
    addBox(c, "plastic", 4274994, 0, 0, 0, 0.088, 0.005, 0.093);
    addBox(c, "paper", 12825237, 0, 0.003, 0.014, 0.078, 0.001, 0.049);
    addBox(c, "metal", 9933195, 0, 0.003, -0.029, 0.056, 0.001, 0.036);
  }
  for (let s = 0; s < 2; s++) {
    const c = s ? 0.186 : -0.345,
      i = addTube(
        deskGroup,
        "plastic",
        s ? 4933698 : 7957590,
        [
          [c * 0.45, 0.872, -0.326],
          [c * 0.72, 0.86, -0.47],
          [c, 0.452, -0.526],
          [c * 0.784, 0.103, -0.633],
          [0.14 + c * 0.88, 0.013, -0.67],
          [0.543 + c, 0.012, -0.671],
          [0.717, 0.015, -0.853],
          [0.666, 0.041, -0.817 - 0.093 * s],
        ],
        0.007,
        27,
      );
    clampTubeVerticesAboveFloor(i);
    const p = addSlab(
      deskGroup,
      "plastic",
      6050116,
      0.666,
      0.044,
      -0.817 - 0.093 * s,
      0.061,
      0.038,
      0.06,
      0.006,
    );
    p.rotation.y = 0.048;
  }
  addSlab(deskGroup, "plastic", 10655618, 0.666, 0.015, -0.81, 0.088, 0.028, 0.412, 0.009);
  buildSwivelOfficeChair(kit, parentGroup, 8.678, -0.878);
}
function buildComptabiliteRoom(roomGroup, kit) {
  roomGroup.name = "Comptabilité";
  const {
    box: addBox,
    rod: addRod,
    slab: addSlab,
    tube: addTube,
    between: randBetween,
    footprint: addFootprint,
  } = kit;
  buildHangingGarmentRows(kit, roomGroup);
  buildNoticeBoardAndClock(kit, roomGroup);
  buildArchiveShelvingUnit(kit, roomGroup);
  buildAccountingDesk(kit, roomGroup);
  buildSlatBench(kit, roomGroup, 10.3, 0.238, -MATH_PI / 2, 15);
  const tallFilingCabinet = buildFilingCabinet(
      kit,
      roomGroup,
      9.836,
      2.861,
      MATH_PI + 0.056,
      5,
      [0.244, 0, 0, 0.297, 0],
      8491911,
    ),
    midFilingCabinet = buildFilingCabinet(
      kit,
      roomGroup,
      9.294,
      2.867,
      MATH_PI - 0.018,
      4,
      [0, 0.306, 0.103, 0],
      10922649,
    );
  buildFilingCabinet(kit, roomGroup, 8.751, 2.817, MATH_PI + 0.09, 4, [0.048, 0, 0, 0.236], 8948351);
  buildCardboardArchiveBox(kit, tallFilingCabinet, 0, 0, -0.036, 0.151);
  buildCardboardArchiveBox(kit, midFilingCabinet, 0, 0, 0, -0.14);
  for (const e of [8.681, 9.329, 9.631, 10.042]) {
    addBox(roomGroup, "iron", 9208179, e, 0.347, -3.324, 0.11, 0.103, 0.051);
    for (const s of [-1, 1])
      addRod(
        roomGroup,
        "plastic",
        4340016,
        [e + s * 0.019, 0.349, -3.3],
        [e + s * 0.019, 0.349, -3.288],
        0.006,
      );
  }
  addBox(roomGroup, "paint", 9668470, 9.327, 0.344, -3.328, 1.769, 0.079, 0.04);
  clampTubeVerticesAboveFloor(
    addTube(
      roomGroup,
      "plastic",
      4734512,
      [
        [9.631, 0.343, -3.288],
        [9.636, 0.218, -3.201],
        [9.641, 0.014, -3.127],
        [9.928, 0.014, -2.987],
        [10.149, 0.013, -2.701],
        [10.1, 0.015, -2.688],
      ],
      0.008,
      28,
    ),
  );
  buildPinnedPaperSheet(kit, roomGroup, 4, 9.536, 1.768, -3.347, 0.579, 0.839, 0.057);
  for (const [e, s, c, i] of [
    [1, 9.43, 2.031, -0.89],
    [0, 9.495, 1.604, 0.238],
    [0, 9.792, 1.915, -0.247],
    [2, 8.579, 1.768, -0.311],
    [7, 9.243, 1.393, 0.918],
    [2, 8.451, 1.116, 1.271],
    [0, 6.937, 1.636, 0.311],
    [1, 6.431, 2.613, 0.122],
    [0, 6.579, 2.684, -0.332],
    [1, 8.071, -1.604, 0.766],
    [3, 7.624, -0.63, -1.192],
    [0, 7.887, -2.178, 0.832],
  ])
    buildPinnedPaperSheet(
      kit,
      roomGroup,
      e,
      s,
      randBetween(0.004, 0.012),
      c,
      0.226,
      0.307,
      i,
      true,
      randBetween(0.01, 0.056),
      11773845,
    );
  buildCardboardArchiveBox(kit, roomGroup, 6.391, 0, 1.711, -0.198);
  buildCardboardArchiveBox(kit, roomGroup, 6.453, 0.262, 1.73, 0.074, true);
  addFootprint(roomGroup, 6.391, 1.711, 0.469, 0.475);
  buildHangingStripLight(kit, roomGroup, 8.172, 0.023, 1.415, 0.45, MATH_PI / 2, true);
  buildLeaningPaperSorter(kit, roomGroup);
}
function buildPrintDryingLine(kit, parentGroup) {
  const {
      rod: addRod,
      slab: addSlab,
      sheet: addSheet,
      tube: addTube,
      box: addBox,
      footprint: addFootprint,
    } = kit,
    lineGroup = addYawGroup(parentGroup, 9.832, 0, 7.075, -MATH_PI / 2),
    lineHalfSpan = 3.407,
    sagHeightFn = (p) => 2.854 - 0.329 * (1 - (p / lineHalfSpan) ** 2),
    depthOffsetFn = (p) => 0.061 * sin(p * 0.911) * (1 - (p / lineHalfSpan) ** 2);
  for (const p of [-1, 1]) {
    const b = p * lineHalfSpan;
    addSlab(lineGroup, "rust", 12031076, b, 2.857, 0, 0.033, 0.154, 0.118, 0.008);
    addRod(lineGroup, "iron", 9862493, [b, 2.854, 0], [b - 0.094 * p, 2.854, 0], 0.014);
  }
  addTube(
    lineGroup,
    "fabric",
    12757623,
    Array.from(
      {
        length: 17,
      },
      (p, b) => {
        const h = (b / 8 - 1) * lineHalfSpan;
        return [h, sagHeightFn(h), depthOffsetFn(h)];
      },
    ),
    0.008,
    42,
    6,
  );
  function addClothespin(p) {
    const b = addYawGroup(lineGroup, p, sagHeightFn(p), depthOffsetFn(p), 0.229 * sin(p * 3));
    b.rotation.z = kit.between(-0.081, 0.063);
    for (const h of [-1, 1])
      addBox(b, "wood", 14532757, 0, 0.018, h * 0.012, 0.019, 0.106, 0.011).rotation.x = 0.137 * h;
    addRod(b, "metal", 8551539, [-0.013, 0.018, 0], [0.013, 0.018, 0], 0.009, 8);
  }
  function addHungSheet(p, b, h, m, w, g) {
    const M = (v, A) => {
        const j = 1 - A,
          S = p + b * (v - 0.5),
          D = sin(v * 18 + m + j * 2) + 0.55 * sin(v * 36 + m * 1.17 - j * 1.3) + 0.19 * sin(v * 92 + j * 6),
          P = j ** 4,
          L = 0.033 * sin(v * 6 + m) * j * j + 0.03 * sin(5 * j + m) * j,
          T = w === 3 ? 0.045 * pow(abs(sin(53 * v) * cos(8 * v)), 8) : 0;
        return [
          S + L - 0.049 * j * j,
          sagHeightFn(S) -
            h * j +
            (0.032 * sin(15 * v + m) + 0.055 * cos(5.2 * v + m) + 0.006 * sin(91 * v) + T) * P -
            0.016 * sin(v * 3.14),
          depthOffsetFn(S) +
            D * (0.003 + b * (0.022 * j + 0.016 * sin(j * MATH_PI))) +
            0.133 * sin(3.2 * j + v * 1.2 + m) * j +
            0.063 * sin(5.1 * v + m) * j,
        ];
      },
      z = w >= 0 ? "print" + w : "fabric";
    addSheet(lineGroup, z, g, 31, 21, M, w >= 0 ? 1 : b, w >= 0 ? 1 : h);
    if (w < 0)
      addSheet(
        lineGroup,
        "fabric",
        11377522,
        31,
        1,
        (v, A) => {
          const [j, S, D] = M(v, 0.043 + 0.012 * A);
          return [j, S, D + 0.0015];
        },
        b,
        0.021,
      );
    for (const v of [-1, 1]) addClothespin(p + v * b * 0.432);
    addFootprint(lineGroup, p, 0, b, 0.192);
  }
  addHungSheet(-2.346, 0.499, 1.116, 2.16, -1, 9007970);
  addHungSheet(-1.438, 0.914, 1.785, 1.3, 1, 16116703);
  addHungSheet(-0.024, 0.99, 1.923, 4.6, 0, 16776436);
  addHungSheet(1.224, 0.873, 1.696, 3.54, 2, 16313827);
  addHungSheet(2.338, 0.63, 1.245, 0.84, -1, 7696225);
  for (const p of [-2.888, -0.845, 0.721, 1.952, 3.016]) addClothespin(p);
}
function buildInkPot(kit, parentGroup, posX, posY, posZ, potRadius, potHeight, inkColor, isSolidInk = false) {
  const { lathe: addLathe, rod: addRod, box: addBox, tube: addTube, slab: addSlab, detail: markDetail } = kit,
    potGroup = addYawGroup(parentGroup, posX, posY, posZ, kit.between(-0.88, 0.914));
  addLathe(
    potGroup,
    "steel",
    kit.pick([13614225, 9605764, 9667173]),
    0,
    0,
    0,
    [
      [potRadius * 0.93, 0.002],
      [potRadius, 0.006],
      [potRadius, 0.013],
      [potRadius * 0.961, 0.02],
      [potRadius * 0.961, potHeight - 0.012],
      [potRadius, potHeight - 0.009],
      [potRadius, potHeight],
      [potRadius * 0.907, potHeight],
      [potRadius * 0.89, potHeight - 0.008],
      [potRadius * 0.927, 0.018],
    ],
    18,
  );
  addRod(
    potGroup,
    "metal",
    6378041,
    [0, potHeight - 0.006, 0],
    [0, potHeight - 0.002, 0],
    potRadius * 0.931,
    20,
  );
  if (isSolidInk) {
    addRod(
      potGroup,
      "iron",
      8942433,
      [0, potHeight - 0.002, 0],
      [0, potHeight + 0.006, 0],
      potRadius * 0.929,
      20,
    );
    addRod(
      potGroup,
      "gloss",
      inkColor,
      [0.004, potHeight + 0.005, 0],
      [0.004, potHeight + 0.007, 0],
      potRadius * 0.551,
      15,
    );
  } else {
    addRod(
      potGroup,
      "gloss",
      inkColor,
      [0, potHeight - 0.014, 0],
      [0, potHeight + 3e-4, 0],
      potRadius * 0.897,
      20,
    );
    for (let h = 0; h < 5; h++) {
      const m = kit.between(-1.7, 1.7),
        w = addYawGroup(potGroup, 0, potHeight, 0, m),
        g = kit.between(0.03, potHeight * 0.8),
        y = kit.sheet(w, "gloss", inkColor, 2, 6, (M, z) => {
          const v =
            (M - 0.5) * 0.021 * (0.2 + 0.76 * pow(z, 4) + 0.138 * cos(z * 5.2)) + 0.002 * sin(z * 7 + h);
          return [v, (z - 1) * g + 0.001, potRadius * (0.969 + 0.035 * z ** 6) - (v * v) / (2 * potRadius)];
        });
      markDetail(y);
      markDetail(kit.orb(w, "gloss", inkColor, 0, -g, potRadius * 0.964, 0.004, 0.006, 0.003));
    }
  }
  if (potRadius > 0.087) {
    for (const m of [-1, 1])
      addBox(potGroup, "iron", 6641219, m * potRadius, potHeight * 0.801, 0, 0.019, 0.043, 0.039);
    const h = Array.from(
      {
        length: 15,
      },
      (m, w) => {
        const g = (w * MATH_PI) / 14;
        return [
          cos(g) * (potRadius + 0.008),
          potHeight * 0.801 - sin(g) * potRadius * 0.666,
          sin(g) * potRadius * 1.031,
        ];
      },
    );
    addTube(potGroup, "metal", 6314062, h, 0.0038, 17, 5);
    addSlab(
      potGroup,
      "plastic",
      3156515,
      0,
      potHeight * 0.801 - potRadius * 0.65,
      potRadius * 1.028,
      0.08,
      0.019,
      0.021,
      0.009,
    );
  }
  return potGroup;
}
function buildInkRoller(kit, parentGroup, posX, posZ, yawAngle, rollerColor) {
  const { rod: addRod, box: addBox, slab: addSlab } = kit,
    rollerGroup = addYawGroup(parentGroup, posX, 0, posZ, yawAngle);
  addRod(rollerGroup, "gloss", rollerColor, [-0.089, 0.029, 0], [0.089, 0.029, 0], 0.029, 16);
  addRod(rollerGroup, "metal", 8613979, [-0.115, 0.029, 0], [0.115, 0.029, 0], 0.007);
  for (const e of [-1, 1]) {
    addRod(rollerGroup, "iron", 9996402, [0.101 * e, 0.029, 0], [0.081 * e, 0.021, 0.07], 0.006, 5);
    addRod(rollerGroup, "metal", 7430475, [0.101 * e, 0.029, 0], [0.111 * e, 0.029, 0], 0.012, 6);
  }
  addBox(rollerGroup, "iron", 8089946, 0, 0.022, 0.069, 0.174, 0.017, 0.018);
  addSlab(rollerGroup, "wood", 9462855, 0, 0.019, 0.144, 0.035, 0.038, 0.139, 0.017);
  addRod(rollerGroup, "metal", 7695962, [0, 0.019, 0.076], [0, 0.019, 0.108], 0.02, 9);
}
function buildEtchingPress(kit, parentGroup) {
  const {
      rod: addRod,
      box: addBox,
      slab: addSlab,
      tube: addTube,
      lathe: addLathe,
      footprint: addFootprint,
      sheet: addSheet,
    } = kit,
    pressGroup = addYawGroup(parentGroup, 8.981, 0, 5.121, -0.203),
    frameColor = 6521210;
  addFootprint(pressGroup, 0, 0, 1.107, 1.454);
  addFootprint(pressGroup, -0.716, 0, 0.302, 0.916);
  for (const i of [-1, 1]) {
    for (const h of [-1, 1]) {
      const m = addYawGroup(pressGroup, i * 0.418, 0.362, h * 0.407);
      m.rotation.x = -h * 0.137;
      m.rotation.z = i * 0.045;
      addSlab(m, "steel", frameColor, 0, 0, 0, 0.085, 0.671, 0.091, 0.012);
      addBox(m, "iron", 5403242, -i * 0.032, 0, -h * 0.056, 0.054, 0.662, 0.042);
      addSlab(pressGroup, "rust", 13084548, i * 0.435, 0.019, h * 0.454, 0.155, 0.037, 0.183, 0.01);
      for (const w of [-1, 1])
        addRod(
          pressGroup,
          "iron",
          9994849,
          [i * 0.435, 0.031, h * 0.454 + w * 0.068],
          [i * 0.435, 0.049, h * 0.454 + w * 0.068],
          0.011,
          6,
        );
    }
    addBox(pressGroup, "iron", frameColor, 0, 0.34, i * 0.425, 0.836, 0.074, 0.054);
    addSlab(pressGroup, "steel", frameColor, i * 0.424, 0.692, 0, 0.12, 0.154, 1.188, 0.013);
    addBox(pressGroup, "iron", 6912872, i * 0.426, 0.319, 0, 0.067, 0.077, 0.862);
    for (const h of [-1, 1]) {
      addTube(
        pressGroup,
        "iron",
        6454131,
        [
          [i * 0.438, 0.398, h * 0.414],
          [i * 0.438, 0.498, h * 0.276],
          [i * 0.438, 0.621, h * 0.247],
        ],
        0.023,
        8,
      );
      addRod(
        pressGroup,
        "metal",
        6641735,
        [i * 0.322, 0.774, h * 0.521],
        [i * 0.438, 0.774, h * 0.521],
        0.035,
        12,
      );
    }
    const p = i * 0.427;
    for (const h of [-1, 1]) {
      addSlab(pressGroup, "steel", frameColor, p, 0.937, h * 0.132, 0.129, 0.474, 0.074, 0.013);
      addBox(pressGroup, "iron", 7826265, p, 0.921, h * 0.101, 0.094, 0.418, 0.031);
      const m = addBox(pressGroup, "iron", 6453103, p, 0.831, h * 0.206, 0.049, 0.223, 0.071);
      m.rotation.x = -0.57 * h;
    }
    addSlab(pressGroup, "steel", frameColor, p, 1.178, 0, 0.157, 0.093, 0.341, 0.015);
    addSlab(pressGroup, "steel", 6185817, p, 0.953, 0, 0.122, 0.138, 0.191, 0.011);
    addLathe(
      pressGroup,
      "iron",
      10918789,
      p,
      0.99,
      0,
      [
        [0.024, 0],
        [0.024, 0.256],
        [0.046, 0.263],
        [0.049, 0.293],
        [0.02, 0.302],
        [0.02, 0.338],
      ],
      12,
    );
    for (let h = 0; h < 12; h++)
      addRod(pressGroup, "metal", 4668725, [p, 1.021 + h * 0.008, 0], [p, 1.024 + h * 0.008, 0], 0.027, 10);
    const b = addYawGroup(pressGroup, p, 1.32, 0, i * 0.394);
    addRod(b, "metal", 9599334, [-0.173, 0, 0], [0.167, 0, 0], 0.011, 9);
    for (const h of [-1, 1]) kit.orb(b, "iron", 6574656, 0.164 * h, 0, 0, 0.022, 0.022, 0.022);
    for (const h of [0.738, 0.94]) {
      addRod(pressGroup, "iron", 4274994, [i * 0.449, h, 0], [i * 0.513, h, 0], 0.061, 15);
      addRod(pressGroup, "metal", 9600870, [i * 0.512, h, 0], [i * 0.549, h, 0], 0.038, 10);
      addRod(pressGroup, "metal", 6902077, [i * 0.547, h, 0], [i * 0.56, h, 0], 0.026, 6);
    }
  }
  for (const i of [0.738, 0.94]) {
    addRod(pressGroup, "metal", i < 0.8 ? 6643543 : 10194553, [-0.377, i, 0], [0.377, i, 0], 0.085, 24);
    for (const p of [-1, 1]) {
      addRod(pressGroup, "iron", 7825751, [p * 0.306, i, 0], [p * 0.336, i, 0], 0.086, 20);
      for (let b = 0; b < 2; b++)
        addRod(
          pressGroup,
          "metal",
          4668210,
          [p * (0.274 + b * 0.018), i, 0],
          [p * (0.28 + b * 0.018), i, 0],
          0.0854,
          20,
        );
    }
  }
  addSlab(pressGroup, "steel", 9604735, 0, 0.831, 0.036, 0.687, 0.021, 1.448, 0.006);
  addSlab(pressGroup, "ink", 9340023, 0, 0.845, 0.273, 0.568, 0.008, 0.933);
  addSheet(pressGroup, "print3", 14669757, 9, 13, (i, p) => {
    const b = pow(1 - p, 5) * pow(i, 3);
    return [(i - 0.5) * 0.417, 0.85 + b * 0.089, 0.739 - 0.857 * p - 0.042 * b];
  });
  addSlab(pressGroup, "metal", 9136712, 0, 0.343, 0.453, 0.183, 0.072, 0.005, 0.002);
  placeLetterLabelQuad(kit, pressGroup, "LYON  1962", 0, 0.359, 0.456, 0.144, 0.031, 2696477);
  placeLetterLabelQuad(kit, pressGroup, "N° 04372", 0, 0.329, 0.456, 0.119, 0.026, 3549984);
  for (const i of [-1, 1])
    addRod(pressGroup, "iron", 6576197, [i * 0.077, 0.343, 0.455], [i * 0.077, 0.343, 0.458], 0.005, 6);
  const wheelGroup = addYawGroup(pressGroup, -0.629, 0.738, 0, -MATH_PI / 2);
  addRod(wheelGroup, "metal", 6708301, [0, 0, -0.116], [0, 0, 0.044], 0.029, 12);
  addRod(wheelGroup, "rust", 10058585, [0, 0, -0.034], [0, 0, 0.029], 0.078, 16);
  addRod(wheelGroup, "metal", 7364420, [0, 0, 0.025], [0, 0, 0.059], 0.046, 6);
  const wheelRingGeo = new TorusGeometry(0.396, 0.022, 9, 54);
  remapGeometryUvRect(wheelRingGeo, 0, 0, 2.49, 0.136);
  kit.place(wheelGroup, wheelRingGeo, "iron", 6573370, 0, 0, 0);
  for (let i = 0; i < 6; i++) {
    const p = addYawGroup(wheelGroup);
    p.rotation.z = (i * MATH_PI) / 3 + 0.263;
    addTube(
      p,
      "iron",
      7231554,
      [
        [0.031, 0, 0],
        [0.193, 0.035, 0],
        [0.348, 0.028, 0],
        [0.396, 0, 0],
      ],
      0.014,
      7,
    );
    if (i === 2) {
      addRod(p, "metal", 9596742, [0.333, 0.027, -0.023], [0.333, 0.027, 0.169], 0.012, 9);
      addRod(p, "wood", 9465425, [0.333, 0.027, 0.042], [0.333, 0.027, 0.163], 0.028, 12);
      addRod(p, "metal", 7691070, [0.333, 0.027, 0.163], [0.333, 0.027, 0.174], 0.02, 6);
    }
  }
}
function buildImpressionsRoom(roomGroup, kit) {
  roomGroup.name = "Impressions";
  buildPrintDryingLine(kit, roomGroup);
  buildEtchingPress(kit, roomGroup);
  buildInkingWorktable(kit, roomGroup);
  buildPaperRackAndRollBin(kit, roomGroup);
  buildInkBottleShelves(kit, roomGroup);
  buildHangingStripLight(kit, roomGroup, 8.088, 7.225, 1.512, 0.37, MATH_PI / 2);
  buildPrintShopFloorClutter(kit, roomGroup);
}
function buildArticulatedDeskLamp(kit, parentGroup, posX, posZ, yawAngle) {
  const { rod: addRod, box: addBox, lathe: addLathe, tube: addTube, orb: addOrb } = kit,
    lampGroup = addYawGroup(parentGroup, posX, 0, posZ, yawAngle),
    metalColor = 7902856;
  addLathe(
    lampGroup,
    "steel",
    metalColor,
    0,
    0,
    0,
    [
      [0.111, 0],
      [0.111, 0.019],
      [0.099, 0.034],
      [0.073, 0.043],
      [0.032, 0.046],
      [0.024, 0.072],
    ],
    20,
  );
  const jointPoints = [
    [0, 0.073],
    [-0.127, 0.386],
    [0.196, 0.539],
    [0.217, 0.481],
  ];
  for (let p = 0; p < 3; p++) {
    const [b, h] = jointPoints[p],
      [m, w] = jointPoints[p + 1];
    for (const g of [-1, 1]) {
      addRod(lampGroup, "metal", 9469025, [b, h, g * 0.019], [m, w, g * 0.019], 0.008, 6);
      if (p < 2)
        addRod(
          lampGroup,
          "iron",
          8881264,
          [b + 0.029, h - 0.013, g * 0.011],
          [m + 0.024, w - 0.011, g * 0.011],
          0.005,
          6,
        );
      addRod(lampGroup, "metal", 7890513, [b, h, g * 0.024], [b, h, g * 0.032], 0.01, 6);
    }
    addRod(lampGroup, "iron", metalColor, [b, h, -0.024], [b, h, 0.024], 0.022, 10);
  }
  addTube(
    lampGroup,
    "plastic",
    2104856,
    [
      [0.017, 0.034, 0.013],
      [0.057, 0.128, 0.021],
      [-0.141, 0.406, 0.003],
      [0.034, 0.499, 0.013],
      [0.174, 0.556, 0.012],
      [0.237, 0.522, 0],
    ],
    0.004,
    22,
  );
  const lampHeadGroup = addYawGroup(lampGroup, 0.267, 0.372, 0);
  lampHeadGroup.rotation.z = 0.408;
  addLathe(
    lampHeadGroup,
    "steel",
    metalColor,
    0,
    0,
    0,
    [
      [0.101, 0],
      [0.105, 0.007],
      [0.096, 0.036],
      [0.084, 0.062],
      [0.057, 0.082],
      [0.036, 0.093],
      [0.033, 0.144],
      [0.027, 0.158],
      [0.003, 0.161],
    ],
    22,
  );
  addLathe(
    lampHeadGroup,
    "paint",
    12039323,
    0,
    0.001,
    0,
    [
      [0.099, 0],
      [0.094, 0.035],
      [0.081, 0.059],
      [0.032, 0.081],
    ],
    18,
  );
  addRod(lampHeadGroup, "metal", 9996405, [0, 0.034, 0], [0, 0.091, 0], 0.014);
  addOrb(lampHeadGroup, "gloss", 11446941, 0, 0.018, 0, 0.031, 0.042, 0.031);
  addBox(lampHeadGroup, "plastic", 2697509, 0, 0.162, 0, 0.016, 0.018, 0.02);
}
function buildInkingWorktable(kit, parentGroup) {
  const {
      slab: addSlab,
      box: addBox,
      rod: addRod,
      tube: addTube,
      lathe: addLathe,
      footprint: addFootprint,
      sheet: addSheet,
      between: randBetween,
      pick: pickOne,
    } = kit,
    tableGroup = addYawGroup(parentGroup, 8.118, 0, 9.643, MATH_PI - 0.064);
  addFootprint(tableGroup, 0, 0, 2.52, 1.083);
  for (const w of [-1, 1]) {
    const g = w * 0.931,
      y = addYawGroup(tableGroup, g, 0, 0, w * 0.035);
    for (const M of [-1, 1]) {
      const z = addYawGroup(y, 0, 0.393, M * 0.241);
      z.rotation.x = -M * 0.454;
      addSlab(z, "wood", 11640451, 0, 0, 0, 0.082, 0.831, 0.081, 0.006);
      addBox(z, "rust", 13611153, 0, -0.331, 0, 0.089, 0.061, 0.084);
      addRod(y, "metal", 6574654, [-0.061, 0.692, M * 0.099], [0.061, 0.692, M * 0.099], 0.014, 6);
    }
    addBox(y, "wood", 13741709, 0, 0.246, 0, 0.069, 0.083, 0.695);
    addSlab(y, "wood", 11769715, 0, 0.729, 0, 0.139, 0.085, 0.961, 0.007);
    for (const M of [-1, 1]) {
      const z = addBox(y, "iron", 10718309, M * 0.044, 0.442, 0, 0.01, 0.039, 0.461);
      z.rotation.x = -w * 0.183;
    }
  }
  addBox(tableGroup, "wood", 10126180, 0, 0.222, 0.085, 1.886, 0.086, 0.099);
  addBox(tableGroup, "wood", 6969669, 0, 0.774, 0, 2.528, 0.038, 1.079);
  addSlab(tableGroup, "ink", 15261646, 0, 0.801, 0, 2.539, 0.029, 1.074, 0.006);
  const tabletopGroup = addYawGroup(tableGroup, 0, 0.816, 0);
  addSlab(tabletopGroup, "wood", 11835258, -0.087, 0.014, 0.017, 0.736, 0.027, 0.819, 0.005);
  addSlab(tabletopGroup, "ink", 13155481, -0.091, 0.028, 0.026, 0.655, 0.008, 0.737);
  addSheet(tabletopGroup, "print2", 13618369, 13, 16, (w, g) => {
    const y = pow(1 - w, 7) * pow(g, 4);
    return [
      -0.268 + w * 0.396 + y * 0.017,
      0.036 + 0.083 * y + 0.003 * sin(w * 8) * g,
      0.405 - g * 0.707 + y * 0.042,
    ];
  });
  for (const w of [-1, 1])
    addBox(
      tabletopGroup,
      "paper",
      13086848,
      -0.073 + w * 0.191,
      0.035,
      0.398,
      0.098,
      0.002,
      0.033,
      w * 0.682,
    );
  buildInkRoller(kit, tabletopGroup, 0.352, 0.143, 0.264, 2564127);
  buildInkRoller(kit, tabletopGroup, -0.617, 0.159, -0.459, 8665387);
  buildArticulatedDeskLamp(kit, tabletopGroup, -0.81, -0.281, -0.483);
  addTube(
    tabletopGroup,
    "plastic",
    2432537,
    [
      [-0.871, 0.024, -0.293],
      [-1.064, 0.006, -0.459],
      [-1.103, 0.002, -0.543],
      [-1.102, -0.019, -0.573],
      [-0.996, -0.521, -0.625],
      [-0.981, -0.784, -0.713],
    ],
    0.005,
    22,
  );
  buildInkPot(kit, tabletopGroup, 0.661, 0, -0.219, 0.099, 0.149, 2104603);
  buildInkPot(kit, tabletopGroup, 0.936, 0, -0.289, 0.117, 0.198, 8794663, true);
  buildInkPot(kit, tabletopGroup, 0.849, 0, 0.019, 0.073, 0.131, 6892581);
  buildInkPot(kit, tabletopGroup, 1.107, 0, 0.001, 0.067, 0.135, 12037268, true);
  buildInkPot(kit, tabletopGroup, -0.602, 0, -0.121, 0.064, 0.071, 2760990);
  const pencilCupGroup = addYawGroup(tabletopGroup, -1.071, 0, 0.044);
  addLathe(
    pencilCupGroup,
    "ink",
    11178368,
    0,
    0,
    0,
    [
      [0.061, 0],
      [0.061, 0.141],
      [0.056, 0.145],
      [0.054, 0.013],
    ],
    15,
  );
  for (let w = 0; w < 11; w++) {
    const g = (w * 2 * MATH_PI) / 11,
      y = addYawGroup(pencilCupGroup, 0.009 * sin(g), 0.009, 0.009 * cos(g), g);
    y.rotation.x = randBetween(0.097, 0.307);
    const M = randBetween(0.196, 0.317);
    addRod(y, "wood", pickOne([10582360, 11836279, 8414292]), [0, 0, 0], [0, M, 0], 0.005, 6);
    addBox(y, "metal", 9735029, 0, M + 0.009, 0, 0.018, 0.024, 0.009);
    addBox(y, "fabric", pickOne([3944488, 4664870, 6693145, 12035469]), 0, M + 0.033, 0, 0.017, 0.029, 0.008);
  }
  for (const w of [-1, 1]) {
    const g = addYawGroup(tabletopGroup, w * 0.981, 0.018, 0.383, -0.093);
    addBox(g, "iron", 6378567, 0, 0, 0, 0.267, 0.038, 0.031);
    addBox(g, "wood", 10716248, 0, 0.031, 0, 0.253, 0.03, 0.063);
    for (const y of [-1, 1])
      addRod(g, "metal", 11114104, [y * 0.091, 0.045, 0], [y * 0.091, 0.051, 0], 0.007, 6);
  }
  const inkSpillGroup = addYawGroup(tabletopGroup, 0.631, 0.0014, 0.192, 0.209);
  for (let w = 0; w < 19; w++) {
    const g = randBetween(0.003, 0.024),
      y = kit.orb(
        inkSpillGroup,
        "gloss",
        2630432,
        randBetween(-0.092, 0.062),
        0,
        randBetween(-0.138, 0.102),
        g,
        0.0016,
        g * 0.81,
      );
    kit.detail(y);
  }
  const tapeRollGroup = addYawGroup(tabletopGroup, 0.417, 0, -0.246);
  addLathe(
    tapeRollGroup,
    "paper",
    13548176,
    0,
    0,
    0,
    [
      [0.054, 0],
      [0.054, 0.034],
      [0.038, 0.034],
      [0.038, 0],
    ],
    18,
  );
  addSheet(
    tapeRollGroup,
    "paper",
    12954759,
    9,
    1,
    (w, g) => [0.054 + 0.123 * w, 0.002 + g * 0.032, 0.017 * sin(6 * w)],
    0.133,
    0.033,
  );
  buildInkPot(kit, tableGroup, -0.593, 0, 0.208, 0.161, 0.303, 6767915, true);
  buildInkPot(kit, tableGroup, -0.226, 0, 0.431, 0.129, 0.232, 2366748);
  addSheet(
    tableGroup,
    "fabric",
    6118483,
    29,
    25,
    (w, g) => {
      const y = 1 - g,
        M = 0.287 + Math.min(y, 0.518) * 0.479,
        z = sin(21 * w + 1.6 * g) + 0.43 * sin(35 * w + g) + 0.23 * sin(62 * w - 3 * g);
      return [
        0.71 + (w - 0.5) * 0.331 + 0.022 * sin(5 * y + w * 2),
        0.826 - Math.max(0, y - 0.507) * 0.752 + (y > 0.518 ? 0.017 * cos(17 * w) * y : 0.004 * z),
        M + (y > 0.518 ? 0.012 * z + 0.024 + 0.038 * sin(4 * y + w) : 0),
      ];
    },
    0.335,
    0.642,
  );
  const stoolGroup = addYawGroup(parentGroup, 7.574, 0, 8.523, -0.498);
  addFootprint(stoolGroup, 0, 0, 0.423, 0.423);
  for (let w = 0; w < 4; w++) {
    const g = addYawGroup(stoolGroup, 0, 0, 0, (w * MATH_PI) / 2);
    addRod(g, "iron", 6905935, [0.193, 0.012, 0], [0.113, 0.587, 0], 0.015);
    addRod(g, "plastic", 2564637, [0.193, 0.001, 0], [0.191, 0.038, 0], 0.021);
    addRod(g, "rust", 12361076, [0.165, 0.194, 0], [0, 0.194, 0.165], 0.009, 6);
  }
  addRod(stoolGroup, "wood", 9465670, [0, 0.579, 0], [0, 0.619, 0], 0.197, 24);
  addLathe(
    stoolGroup,
    "ink",
    13150858,
    0,
    0.617,
    0,
    [
      [0.198, 0],
      [0.187, 0.016],
      [0.001, 0.018],
    ],
    24,
  );
}
function buildPaperRackAndRollBin(kit, parentGroup) {
  const { box: addBox, slab: addSlab, footprint: addFootprint, sheet: addSheet } = kit,
    rackGroup = addYawGroup(parentGroup, 5.804, 0, 9.238, MATH_PI / 2);
  addFootprint(rackGroup, 0, 0.266, 1.79, 0.587);
  for (const [a, n, e, s, c, i] of [
    [-0.267, 0.286, 0.991, 1.929, -0.118, "fabric"],
    [0.389, 0.379, 0.876, 1.457, -0.174, "paper"],
    [-0.381, 0.506, 0.851, 1.707, -0.183, "print3"],
    [0.349, 0.596, 0.725, 1.013, -0.238, "ink"],
  ]) {
    const p = addYawGroup(rackGroup, a, 0.004, n);
    p.rotation.x = c;
    for (const m of [-1, 1]) {
      addBox(p, "wood", 12953214, m * (e - 0.045) * 0.5, s * 0.5, 0, 0.045, s, 0.027);
      addBox(p, "wood", 13677193, 0, m === 1 ? s - 0.027 : 0.027, 0, e - 0.089, 0.054, 0.029);
    }
    if (i === "paper") {
      addBox(p, "wood", 11835249, 0, s * 0.5, 0, e - 0.088, 0.062, 0.025);
      continue;
    }
    addSheet(
      p,
      i,
      i === "ink" ? 9602151 : 14273465,
      4,
      8,
      (m, w) => [
        (m - 0.5) * (e - 0.018),
        w * (s - 0.018) + 0.009,
        0.018 - 0.007 * sin(m * MATH_PI) * sin(w * MATH_PI),
      ],
      i === "fabric" ? e : 1,
      i === "fabric" ? s : 1,
    );
  }
  const rollBinGroup = addYawGroup(parentGroup, 6.536, 0, 9.486, -0.129);
  for (let a = 0; a < 11; a++) {
    const n = ((a % 4) - 0.94) * 0.077,
      e = (Math.floor(a / 4) - 1) * 0.083,
      s = kit.between(0.025, 0.037),
      c = kit.between(0.391, 1.053),
      i = addYawGroup(rollBinGroup, n, 0, e);
    i.rotation.x = e * 0.542;
    i.rotation.z = n * 0.361;
    kit.lathe(
      i,
      "paper",
      kit.pick([10059871, 9930097, 15390904, 12490616]),
      0,
      0.004,
      0,
      [
        [s, 0],
        [s, c],
        [s - 0.006, c],
        [s - 0.006, c - 0.199],
      ],
      12,
    );
  }
  for (const a of [-1, 1]) {
    addBox(rollBinGroup, "wood", 9924424, 0, 0.169, a * 0.15, 0.38, 0.338, 0.018);
    addBox(rollBinGroup, "wood", 9992018, a * 0.182, 0.169, 0, 0.018, 0.338, 0.295);
  }
  addFootprint(rollBinGroup, 0, 0, 0.382, 0.338);
}
function buildInkBottleShelves(kit, parentGroup) {
  const {
      rod: addRod,
      box: addBox,
      slab: addSlab,
      footprint: addFootprint,
      tube: addTube,
      between: randBetween,
      pick: pickOne,
    } = kit,
    shelfGroup = addYawGroup(parentGroup, 6.81, 0, 10.496, MATH_PI);
  for (const [c, i, p] of [
    [-1.602, 1.47, 1.39],
    [-2.288, 2.112, 1.643],
  ]) {
    addBox(shelfGroup, "wood", 11769713, c, i, 0.14, p, 0.036, 0.274);
    for (const b of [-1, 1]) {
      const h = c + b * p * 0.408;
      addBox(shelfGroup, "iron", 9204830, h, i - 0.126, 0.033, 0.045, 0.243, 0.054);
      addRod(shelfGroup, "iron", 8218971, [h, i - 0.225, 0.048], [h, i - 0.024, 0.223], 0.014, 6);
    }
    for (let b = 0; b < 7; b++) {
      const h = c + (b - 3.1) * 0.161,
        m = randBetween(0.048, 0.072),
        w = randBetween(0.129, 0.184);
      if (b === 4 || b === 6) {
        buildInkPot(kit, shelfGroup, h, i + 0.018, 0.161, m, w, pickOne([6042410, 3221540, 9073740]), true);
        continue;
      }
      const g = addYawGroup(shelfGroup, h, i + 0.018, 0.116, randBetween(-0.09, 0.146));
      kit.lathe(
        g,
        "gloss",
        pickOne([6707004, 6049070, 4341297, 11769965]),
        0,
        0,
        0,
        [
          [m * 0.62, 0],
          [m * 0.71, 0.01],
          [m * 0.71, w * 0.86],
          [m * 0.47, w * 0.94],
          [m * 0.37, w],
          [m * 0.37, w * 1.13],
        ],
        12,
      );
      addRod(g, "metal", 8877399, [0, w * 1.08, 0], [0, w * 1.19, 0], m * 0.439, 10);
      if (b % 2 !== 0) addRod(g, "paper", 12563866, [0, w * 0.216, 0], [0, w * 0.669, 0], m * 0.722, 12);
    }
  }
  const hangingRailGroup = addYawGroup(parentGroup, 5.805, 1.794, 4.876, MATH_PI / 2);
  addSlab(hangingRailGroup, "wood", 9269836, 0, 0, 0.017, 1.612, 0.102, 0.034, 0.005);
  for (let c = 0; c < 5; c++) {
    const i = (c - 2) * 0.311;
    addTube(
      hangingRailGroup,
      "rust",
      12293745,
      [
        [i, 0, 0.03],
        [i, -0.031, 0.076],
        [i, -0.011, 0.142],
        [i, 0.023, 0.163],
      ],
      0.009,
      7,
    );
  }
  buildHangingClothDrape(kit, hangingRailGroup, -0.544, -0.01, 0.119, 0.45, 1.126, 9336911, 2.21);
  buildHangingClothDrape(kit, hangingRailGroup, 0.386, -0.013, 0.126, 0.547, 1.283, 6780281, 3.55);
  const tableGroup = addYawGroup(parentGroup, 6.352, 0, 4.837, 0.137);
  addFootprint(tableGroup, 0, 0, 0.893, 0.743);
  for (let c = 0; c < 2; c++) {
    const i = addYawGroup(tableGroup, 0, 0.224 * c, 0, c === 0 ? 0.025 : -0.184);
    for (const p of [-1, 1]) {
      for (let b = 0; b < 2; b++) {
        const h = 0.051 + 0.113 * b;
        addBox(i, "wood", 11044190, p * 0.411, h, 0, 0.035, 0.099, 0.577);
        addBox(i, "wood", 12357995, 0, h, p * 0.295, 0.806, 0.098, 0.036);
      }
      for (const b of [-1, 1]) addBox(i, "wood", 10188111, p * 0.366, 0.112, b * 0.248, 0.059, 0.224, 0.059);
    }
    for (let p = 0; p < 5; p++) addBox(i, "wood", 12292712, (p - 2) * 0.152, 0.206, 0, 0.143, 0.032, 0.554);
  }
  buildInkPot(kit, tableGroup, -0.185, 0.446, -0.031, 0.155, 0.258, 3288101, true);
  buildInkPot(kit, tableGroup, 0.142, 0.446, 0.013, 0.141, 0.217, 3548707);
  buildInkPot(kit, parentGroup, 6.929, 0, 4.057, 0.132, 0.224, 8338219, true);
}
function scatterFloorStainBlobs(
  kit,
  parentGroup,
  posX,
  posZ,
  yawAngle,
  radiusX,
  radiusZ,
  colorHex,
  blobCount,
) {
  const stainGroup = addYawGroup(parentGroup, posX, 0, posZ, yawAngle),
    { rand: rngNext, between: randBetween } = kit;
  for (let c = 0; c < blobCount; c++) {
    const blobAngle = rngNext() * 2 * MATH_PI,
      blobDistance = c ? randBetween(0.38, 1.66) : 0,
      blobRadius = c ? 0.018 + pow(rngNext(), 3) * 0.249 : 0.95,
      blobShape = new Shape(),
      pointCount = c ? 9 : 73,
      phaseOffset = rngNext() * MATH_PI * 2;
    for (let M = 0; M < pointCount; M++) {
      const z = (M * 2 * MATH_PI) / pointCount,
        v =
          blobRadius *
          (0.81 +
            0.12 * sin(5 * z + phaseOffset) +
            0.057 * sin(12 * z + phaseOffset) +
            0.08 * cos(4 * z + phaseOffset) +
            0.103 * rngNext()),
        A = radiusX * v * cos(z),
        j = radiusZ * v * sin(z);
      if (M === 0) blobShape.moveTo(A, j);
      else blobShape.lineTo(A, j);
    }
    blobShape.closePath();
    const blobGeometry = new ShapeGeometry(blobShape);
    remapGeometryUvRect(blobGeometry, rngNext(), rngNext(), 2, 2);
    const stainMesh = kit.place(
      stainGroup,
      blobGeometry,
      "concrete",
      colorHex,
      blobDistance * radiusX * cos(blobAngle),
      0.0011 + c * 52e-6,
      blobDistance * radiusZ * sin(blobAngle),
    );
    stainMesh.rotation.x = -MATH_PI / 2;
    stainMesh.material = kit.kit.mat("concrete", colorHex, {
      transparent: true,
      opacity: 0.699,
      depthWrite: false,
    });
    stainMesh.renderOrder = 1;
    kit.detail(stainMesh);
  }
}
function buildBucketMopAndFloorShards(kit, parentGroup) {
  const {
      box: addBox,
      rod: addRod,
      tube: addTube,
      lathe: addLathe,
      between: randBetween,
      pick: pickOne,
      detail: markDetail,
    } = kit,
    trayGroup = addYawGroup(parentGroup, 8.448, 0, -8.887, 0.042);
  scatterFloorStainBlobs(kit, parentGroup, 8.462, -9.491, 0.146, 0.293, 0.51, 6575161, 21);
  scatterFloorStainBlobs(kit, parentGroup, 8.448, -8.887, 0.11, 0.342, 0.314, 5456686, 19);
  scatterFloorStainBlobs(kit, parentGroup, 9.485, -10.111, -0.201, 0.318, 0.183, 5523251, 14);
  markDetail(addBox(trayGroup, "iron", 5785916, 0, 0.005, 0, 0.333, 0.009, 0.328));
  markDetail(addBox(trayGroup, "matte", 2169875, 0, 0.009, 0, 0.299, 0.004, 0.293));
  for (let s = -6; s <= 6; s++) {
    if (s === 2 || s === 3) continue;
    const c = markDetail(addBox(trayGroup, "rust", 12822673, s * 0.022, 0.013, 0, 0.013, 0.012, 0.301));
    if (s === 1) c.rotation.y = 0.041;
  }
  for (const s of [-1, 1]) {
    markDetail(addBox(trayGroup, "iron", 6705986, 0, 0.011, s * 0.151, 0.313, 0.017, 0.024));
    markDetail(addBox(trayGroup, "iron", 6508610, s * 0.151, 0.011, 0, 0.024, 0.017, 0.289));
    for (const c of [-1, 1])
      markDetail(
        addRod(
          trayGroup,
          "metal",
          6574906,
          [s * 0.151, 0.019, c * 0.147],
          [s * 0.151, 0.023, c * 0.147],
          0.008,
          6,
        ),
      );
  }
  for (const [s, c, i, p] of [
    [6.945, -10.016, 0.402, 0],
    [7.54, -9.655, 0.36, 1],
    [9.219, -9.937, 0.546, 1],
    [9.953, -4.903, 0.263, 0],
    [6.152, -4.622, 0.248, 0],
  ])
    for (let b = 0; b < 21; b++) {
      const h = randBetween(-1, 1) * i,
        m = randBetween(-1, 1) * i * 0.626,
        w = 0.009 + pow(kit.rand(), 2) * 0.082,
        g = new Shape();
      g.moveTo(-w * 0.754, -w * 0.7);
      g.lineTo(w * 0.66, -w * 0.705);
      g.lineTo(w * 0.38, w * 0.061);
      g.lineTo(w * 0.543, w * 0.192);
      g.lineTo(w * 0.103, w * 0.719);
      g.lineTo(-w * randBetween(0.3, 0.88), w * randBetween(0.073, 0.551));
      g.closePath();
      const y = p && kit.rand() < 0.534,
        M = y ? 0.004 : 0.01,
        z = addYawGroup(parentGroup, s + h, randBetween(7e-4, 0.002), c + m, kit.rand() * MATH_PI * 2);
      z.rotation.x = -MATH_PI / 2;
      const v = new ExtrudeGeometry(g, {
        depth: M,
        bevelEnabled: false,
      });
      markDetail(kit.place(z, v, y ? "metal" : "concrete", y ? 5787205 : 11836285, 0, 0, 0));
      const A = new ShapeGeometry(g);
      remapGeometryUvRect(A, y ? 0.47 : 0.004, y ? 0.47 : 0.004, y ? 3 : 1, y ? 3 : 1);
      markDetail(
        kit.place(
          z,
          A,
          y ? "mirror" : "tile",
          y ? 13952220 : pickOne([9675417, 15525850, 12038558]),
          0,
          0,
          M + 3e-4,
        ),
      );
    }
  const bucketGroup = addYawGroup(parentGroup, 6.237, 0, -8.793, -0.133);
  addLathe(
    bucketGroup,
    "steel",
    9344655,
    0,
    0.002,
    0,
    [
      [0.121, 0.002],
      [0.126, 0.008],
      [0.123, 0.013],
      [0.148, 0.244],
      [0.149, 0.27],
      [0.158, 0.272],
      [0.16, 0.282],
      [0.152, 0.287],
      [0.144, 0.282],
      [0.143, 0.267],
      [0.119, 0.014],
      [0.002, 0.013],
    ],
    22,
  );
  addRod(bucketGroup, "gloss", 3485475, [0, 0.039, 0], [0, 0.041, 0], 0.123, 21);
  for (const s of [-1, 1])
    addRod(bucketGroup, "iron", 8877654, [s * 0.138, 0.228, 0], [s * 0.164, 0.228, 0], 0.018);
  addTube(
    bucketGroup,
    "rust",
    11116943,
    Array.from(
      {
        length: 13,
      },
      (s, c) => {
        const i = (MATH_PI * c) / 12;
        return [0.159 * cos(i), 0.228 - 0.126 * sin(i), 0.151 * sin(i)];
      },
    ),
    0.004,
    19,
    6,
  );
  addRod(bucketGroup, "wood", 12034678, [0, 0.124, 0.007], [-0.377, 1.441, 0.086], 0.014, 9);
  addRod(bucketGroup, "iron", 9209458, [0, 0.093, 0.003], [-0.024, 0.209, 0.013], 0.026);
  for (let s = 0; s < 18; s++) {
    const c = (s * 2 * MATH_PI) / 18,
      i = randBetween(0.143, 0.212),
      p = [
        [0, 0.127, 0.013],
        [0.071 * sin(c), 0.082, 0.066 * cos(c)],
        [0.092 * sin(c), 0.048, 0.095 * cos(c)],
      ];
    if (s < 5)
      p.splice(
        1,
        2,
        [0.088 * sin(c), 0.196, 0.08 * cos(c)],
        [0.153 * sin(c), 0.313, 0.154 * cos(c)],
        [0.179 * sin(c), 0.261, 0.186 * cos(c)],
        [0.184 * sin(c), i, 0.178 * cos(c)],
      );
    addTube(bucketGroup, "fabric", pickOne([8681820, 6908760, 11771770]), p, 0.014, s < 5 ? 12 : 5, 5);
  }
  kit.footprint(bucketGroup, -0.146, 0.025, 0.541, 0.338);
}
function buildDeskTelephone(kit, parentGroup) {
  const { rod: addRod, slab: addSlab, box: addBox, tube: addTube, detail: markDetail } = kit,
    phoneGroup = addYawGroup(parentGroup, -0.643, 0, -0.276, 0.237);
  addSlab(phoneGroup, "plastic", 2959652, 0, 0.023, 0, 0.236, 0.044, 0.208, 0.011);
  const keypadBaseGroup = addYawGroup(phoneGroup, 0, 0.061, 0);
  keypadBaseGroup.rotation.x = 0.187;
  addSlab(keypadBaseGroup, "steel", 6840148, 0, 0, 0, 0.231, 0.063, 0.196, 0.013);
  addSlab(keypadBaseGroup, "plastic", 4275765, 0, 0.029, 0.031, 0.122, 0.014, 0.112, 0.006);
  for (let s = -1; s <= 1; s++)
    for (let c = 0; c < 4; c++) {
      const i = s * 0.028,
        p = -0.009 + c * 0.024;
      markDetail(
        addSlab(
          keypadBaseGroup,
          "plastic",
          c === 3 && s !== 0 ? 7426626 : 12102548,
          i,
          0.042,
          p,
          0.025,
          0.014,
          0.021,
          0.003,
        ),
      );
      placeLetterLabelQuad(
        kit,
        keypadBaseGroup,
        "123456789*0#"[c * 3 + s + 1],
        i,
        0.0496,
        p,
        0.016,
        0.016,
        4405553,
        true,
      );
    }
  const cradleGroup = addYawGroup(keypadBaseGroup, -0.009, 0.061, -0.054, -0.116);
  for (const s of [-1, 1]) {
    addSlab(keypadBaseGroup, "plastic", 2565151, s * 0.067, 0.04, -0.061, 0.014, 0.042, 0.062, 0.007);
    addSlab(cradleGroup, "plastic", 2499617, s * 0.093, 0, 0, 0.064, 0.046, 0.069, 0.021);
    addRod(cradleGroup, "plastic", 1446672, [s * 0.093, -0.025, 0], [s * 0.093, -0.018, 0], 0.029, 14);
  }
  addSlab(cradleGroup, "plastic", 3157288, 0, 0.021, 0, 0.207, 0.022, 0.031, 0.01);
  addTube(
    phoneGroup,
    "plastic",
    2433822,
    [
      [-0.091, 0.084, -0.057],
      [-0.138, 0.102, -0.043],
      [-0.153, 0.056, 0.029],
      [-0.155, 0.008, 0.072],
    ],
    0.0033,
    10,
  );
  const coilPoints = Array.from(
    {
      length: 73,
    },
    (s, c) => {
      const i = c / 72;
      return [
        -0.155 - 0.021 * sin(i * MATH_PI) + 0.008 * sin((c * MATH_PI) / 3),
        0.011 + 0.008 * cos((c * MATH_PI) / 3),
        0.072 + 0.239 * i,
      ];
    },
  );
  markDetail(addTube(phoneGroup, "plastic", 2959653, coilPoints, 0.0025, 76, 4));
  addTube(
    phoneGroup,
    "plastic",
    2433822,
    [
      [-0.155, 0.012, 0.311],
      [-0.18, 0.006, 0.329],
      [-0.202, 0.005, 0.258],
      [-0.196, 0.008, 0.119],
      [-0.127, 0.024, 0.044],
    ],
    0.0033,
    16,
  );
}
function buildLeaningPaperSorter(kit, parentGroup) {
  const { box: addBox, slab: addSlab, between: randBetween, pick: pickOne } = kit,
    sorterGroup = addYawGroup(parentGroup, 9.688, 0, 1.179, -1.876);
  addSlab(sorterGroup, "steel", 8886929, 0, 0.149, -0.257, 0.458, 0.297, 0.031, 0.005);
  const labelGroup = addYawGroup(sorterGroup, 0, 0.172, -0.272, MATH_PI);
  buildDrawerLabelPull(kit, labelGroup, 0, 0, 0);
  for (const e of [-1, 1]) addSlab(sorterGroup, "steel", 8619379, e * 0.204, 0.093, 0, 0.013, 0.183, 0.504);
  addBox(sorterGroup, "iron", 9140838, 0, 0.013, 0, 0.398, 0.018, 0.492);
  for (let e = 0; e < 7; e++) {
    const s = addYawGroup(sorterGroup, 0, 0.025, -0.199 + e * 0.047, randBetween(-0.043, 0.061));
    s.rotation.x = 0.339 + e * 0.094;
    const c = randBetween(0.187, 0.244);
    addBox(s, "paper", pickOne([13940362, 10266008, 11175780]), 0, c * 0.5, 0, 0.358, c, 0.019);
    addBox(s, "paper", 11772810, 0, c, 0.001, 0.322, 0.036, 0.014);
  }
  for (const [e, s, c, i, p] of [
    [0, 9.259, 1.078, 0.003, -0.407],
    [1, 9.197, 0.975, 0.006, -0.239],
    [0, 9.094, 0.862, 0.008, -0.15],
    [2, 8.943, 0.978, 0.012, 0.097],
    [1, 8.863, 0.919, 0.017, 0.207],
    [7, 8.796, 0.78, 0.024, 0.446],
    [3, 9.142, 0.594, 0.003, 0.935],
    [1, 8.42, 0.621, 0.004, 0.944],
  ])
    buildPinnedPaperSheet(kit, parentGroup, e, s, i, c, 0.198, 0.287, p, true, 0.021, 11511195);
  const papersGroup = addYawGroup(parentGroup, 8.493, 0, 1.572, 0.438);
  addSlab(papersGroup, "paper", 7493443, 0, 0.036, 0, 0.248, 0.067, 0.325, 0.008);
  addBox(papersGroup, "paper", 11510152, 0, 0.069, 0, 0.239, 0.018, 0.301);
  buildPinnedPaperSheet(kit, papersGroup, 0, 0, 0.079, 0, 0.223, 0.299, -0.031, true);
  const foldedPaper = addBox(papersGroup, "paper", 6965299, -0.229, 0.042, 0, 0.223, 0.008, 0.317);
  foldedPaper.rotation.z = 0.352;
}
function buildPrintShopFloorClutter(kit, parentGroup) {
  const { sheet: addSheet, rod: addRod, between: randBetween } = kit;
  scatterFloorStainBlobs(kit, parentGroup, 8.632, 8.921, -0.27, 0.241, 0.374, 2499104, 39);
  scatterFloorStainBlobs(kit, parentGroup, 8.246, 8.93, 1.244, 0.238, 0.116, 3417892, 22);
  scatterFloorStainBlobs(kit, parentGroup, 8.348, 5.171, 0.067, 0.174, 0.465, 3288362, 19);
  scatterFloorStainBlobs(kit, parentGroup, 6.627, 4.982, 0.821, 0.331, 0.182, 3748143, 15);
  scatterFloorStainBlobs(kit, parentGroup, 9.65, 7.248, 0, 0.071, 0.392, 3681831, 17);
  const canGroup = addYawGroup(parentGroup, 8.974, 0.088, 8.883, 0.762);
  canGroup.rotation.z = MATH_PI / 2;
  kit.lathe(
    canGroup,
    "steel",
    9472376,
    0,
    0,
    0,
    [
      [0.001, 0],
      [0.087, 0.002],
      [0.087, 0.012],
      [0.082, 0.019],
      [0.084, 0.144],
      [0.088, 0.151],
      [0.088, 0.162],
      [0.077, 0.161],
      [0.079, 0.024],
      [0.001, 0.016],
    ],
    16,
  );
  addRod(canGroup, "gloss", 3090722, [0, 0.019, 0], [0, 0.02, 0], 0.078, 16);
  const printSheetGroup = addYawGroup(parentGroup, 8.994, 0, 8.315, 0.264);
  addSheet(printSheetGroup, "print1", 9407361, 10, 14, (l, a) => {
    const n = pow(l, 7) * pow(a, 4);
    return [
      (l - 0.5) * 0.291 - 0.033 * n,
      0.004 + 0.092 * n + 0.0013 * cos(a * 21 + l * 4),
      (0.5 - a) * 0.537 + 0.022 * n,
    ];
  });
  for (let l = 0; l < 6; l++) {
    const a = randBetween(0.016, 0.039),
      n = randBetween(7.668, 8.518),
      e = randBetween(9.263, 9.863),
      s = addYawGroup(parentGroup, n, a, e, randBetween(1.12, 2.52));
    s.rotation.x = MATH_PI / 2;
    const c = randBetween(0.267, 0.426);
    kit.lathe(
      s,
      "paper",
      10260859,
      0,
      -c / 2,
      0,
      [
        [a, 0],
        [a, c],
        [a * 0.75, c],
        [a * 0.75, 0],
      ],
      10,
    );
    addRod(s, "matte", 2695446, [0, 0.017, 0], [0, 0.018, 0], a * 0.747, 10);
  }
}
function buildMarquesGraffitiSet(roomGroup, kit) {
  roomGroup.name = "Marques";
  const yawQuarterNeg = -MATH_PI / 2,
    yawQuarterPos = MATH_PI / 2;
  placeGraffitiDecal(roomGroup, kit, "t1", 5.832, 1.678, -4.801, yawQuarterPos, 1.213, 0.711, 0.123);
  placeGraffitiDecal(roomGroup, kit, "t12", 6.437, 0.734, -10.468, 0, 0.677, 0.416, -0.146);
  placeGraffitiDecal(roomGroup, kit, "t4", 10.268, 1.491, -9.471, yawQuarterNeg, 1.152, 0.593, -0.075);
  placeGraffitiDecal(roomGroup, kit, "p3", 6.253, 1.267, -3.682, MATH_PI, 0.281, 1.694, 0.028);
  placeGraffitiDecal(roomGroup, kit, "t6", 6.329, 1.471, -3.35, 0, 0.797, 0.561, -0.072);
  placeGraffitiDecal(roomGroup, kit, "t3", 10.3, 1.617, 2.62, yawQuarterNeg, 1.117, 0.661, 0.119);
  placeGraffitiDecal(roomGroup, kit, "t8", 8.796, 0.991, -3.35, 0, 0.584, 0.411, -0.112);
  placeGraffitiDecal(roomGroup, kit, "t11", 9.222, 1.868, 3.65, 0, 1.461, 0.866, 0.067);
  placeGraffitiDecal(roomGroup, kit, "t2", 8.79, 1.533, 3.65, 0, 0.663, 0.41, -0.163);
  placeGraffitiDecal(roomGroup, kit, "t7", 6.991, 1.701, 10.5, MATH_PI, 1.365, 0.738, -0.017);
  placeGraffitiDecal(roomGroup, kit, "p4", 6.23, 1.307, 3.65, 0, 0.322, 1.516, -0.04);
  placeGraffitiDecal(roomGroup, kit, "m1", 5.8, 1.428, 9.481, yawQuarterPos, 1.709, 1.376, 0.051);
}
function buildAnnexRooms(parentGroup, kit) {
  buildVestiairesRoom(addYawGroup(parentGroup), createAnnexKitHelpers(kit, 86645123));
  buildComptabiliteRoom(addYawGroup(parentGroup), createAnnexKitHelpers(kit, 109833762));
  buildImpressionsRoom(addYawGroup(parentGroup), createAnnexKitHelpers(kit, 19221698));
  buildMarquesGraffitiSet(addYawGroup(parentGroup), kit);
}
const { PI, min } = Math,
  TWO_PI_METALWORK = 2 * PI,
  vec3FromTuple = (coords) => new Vector3(...coords);
function addGroupAtYaw(holder, posX = 0, posY = 0, posZ = 0, yaw = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.y = yaw;
  holder.add(group);
  return group;
}
function addMeshAtOffset(holder, geometry, material, posX = 0, posY = 0, posZ = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(posX, posY, posZ);
  holder.add(mesh);
  return mesh;
}
function restObjectOnSlopedFloor(object, posX, posY, posZ, yaw, roll, slope, pivotOffset) {
  object.updateMatrixWorld(true);
  const worldVerts = [],
    scratchVec = new Vector3();
  object.traverse((m) => {
    if (!m.isMesh) return;
    const w = m.geometry.attributes.position;
    for (let g = 0; g < w.count; g++) {
      scratchVec.fromBufferAttribute(w, g).applyMatrix4(m.matrixWorld).sub(pivotOffset);
      worldVerts.push(scratchVec.x, scratchVec.y, scratchVec.z);
    }
  });
  const localUp = new Vector3(),
    scratchQuat = new Quaternion();
  function lowestHeightFor(m) {
    localUp.set(0, 1, 0).applyQuaternion(scratchQuat.copy(m).invert());
    let w = 1 / 0;
    for (let g = 0; g < worldVerts.length; g += 3)
      w = min(w, worldVerts[g] * localUp.x + worldVerts[g + 1] * localUp.y + worldVerts[g + 2] * localUp.z);
    return -w;
  }
  const tiltQuat = new Quaternion().setFromEuler(new Euler(0, yaw, roll, "YXZ"));
  let bestLowest = lowestHeightFor(tiltQuat);
  const trialQuat = new Quaternion();
  for (let m = 0.069; m > 24e-5; m *= 0.42)
    for (let w = 0; w < 10; w++) {
      let g = false;
      for (const [pitchStep, rollStep] of [
        [m, 0],
        [-m, 0],
        [0, m],
        [0, -m],
      ]) {
        trialQuat.setFromEuler(new Euler(pitchStep, 0, rollStep)).multiply(tiltQuat);
        const trialLowest = lowestHeightFor(trialQuat);
        if (trialLowest < bestLowest - 1e-7) {
          bestLowest = trialLowest;
          tiltQuat.copy(trialQuat);
          g = true;
        }
      }
      if (!g) break;
    }
  const slopeAngle = -Math.atan(slope);
  object.quaternion.setFromAxisAngle(vec3FromTuple([1, 0, 0]), slopeAngle).multiply(tiltQuat);
  object.position
    .set(posX, posY + (bestLowest - 0.001) / cos(slopeAngle), posZ)
    .sub(pivotOffset.clone().applyQuaternion(object.quaternion));
}
function createMetalworkKit(baseKit, seed) {
  const rand = baseKit.rng(seed),
    ironPalette = [13218971, 12038045, 13287597, 13877926, 13219228];
  function pickRodSpec() {
    return rand() < 0.28
      ? ["rust", 13611413]
      : ["iron", ironPalette[Math.floor(rand() * ironPalette.length)]];
  }
  function addBar(l, a, n, e = 0.003, s = 6, c = pickRodSpec()) {
    const i = baseKit.rod(l, ...c, a, n, e, s);
    i.userData.uvOffset = [rand(), rand()];
    if (e < 0.012) i.userData.noBake = true;
  }
  function addBend(l, a, n, e, s = pickRodSpec(), c = false, i = 6) {
    const curve = new CatmullRomCurve3(a.map(vec3FromTuple), c),
      tubeGeom = new TubeGeometry(curve, e, n, i, c),
      uvAttr = tubeGeom.attributes.uv,
      curveLen = curve.getLength(),
      uShift = rand(),
      vShift = rand();
    for (let M = 0; M < uvAttr.count; M++)
      uvAttr.setXY(M, uShift + uvAttr.getX(M) * curveLen, vShift + uvAttr.getY(M) * n * TWO_PI_METALWORK);
    const tubeMesh = addMeshAtOffset(l, tubeGeom, baseKit.mat(...s));
    if (n < 0.012) tubeMesh.userData.noBake = true;
    return tubeMesh;
  }
  return {
    ...baseKit,
    rand: rand,
    bar: addBar,
    bend: addBend,
  };
}
function addTrolleyCaster(holder, kit, posX, posZ, yaw, wheelMissing = false) {
  const { bar: bar, bend: bend, box: box, mat: mat } = kit,
    casterGroup = addGroupAtYaw(holder, posX, 0, posZ, yaw),
    ironSpec = ["iron", 12037016],
    metalSpec = ["metal", 8812905];
  bar(casterGroup, [0, 0.118, 0], [0, 0.176, 0], 0.014, 10, metalSpec);
  bar(casterGroup, [0, 0.127, 0], [0, 0.142, 0], 0.031, 12, ironSpec);
  bar(casterGroup, [0, 0.122, 0], [0, 0.129, 0], 0.026, 12, ["rust", 11766365]);
  for (const side of [-1, 1]) {
    const b = box(casterGroup, "iron", 9865078, side * 0.018, 0.094, 0.018, 0.004, 0.079, 0.031);
    b.rotation.x = -0.494;
    if (wheelMissing && side === 1) b.rotation.z = 0.42;
  }
  bar(casterGroup, [-0.027, 0.058, 0.037], [0.027, 0.058, 0.037], 0.006, 9, metalSpec);
  if (wheelMissing) {
    bend(
      casterGroup,
      [
        [0.015, 0.057, 0.032],
        [0.049, 0.039, 0.061],
        [0.068, 0.015, 0.057],
        [0.098, 0.013, 0.064],
      ],
      0.0033,
      8,
    );
    return;
  }
  const wheelMesh = addMeshAtOffset(
    casterGroup,
    new TorusGeometry(0.045, 0.012, 8, 17),
    mat("matte", 3288876),
    0,
    0.058,
    0.037,
  );
  wheelMesh.rotation.y = PI / 2;
  bar(casterGroup, [-0.012, 0.058, 0.037], [0.012, 0.058, 0.037], 0.043, 14, ["plastic", 7432023]);
  bar(casterGroup, [-0.016, 0.058, 0.037], [0.016, 0.058, 0.037], 0.014, 10, ironSpec);
  for (const side of [-1, 1]) {
    const b = side * 0.013;
    for (let h = 0; h < 5; h++) {
      const m = (TWO_PI_METALWORK * h) / 5;
      bar(
        casterGroup,
        [b, 0.058, 0.037],
        [b, 0.058 + 0.039 * cos(m), 0.037 + 0.039 * sin(m)],
        0.0025,
        5,
        ironSpec,
      );
    }
  }
}
function addAbandonedTrolley(holder, kit, terrainHeightAt) {
  const tools = createMetalworkKit(kit, 5643),
    { bar: bar, bend: bend, box: box, rand: rand } = tools,
    trolleyGroup = addGroupAtYaw(holder);
  trolleyGroup.name = "Abandoned market trolley";
  const ironSpec = ["iron", 12101513],
    plasticSpecA = ["plastic", 8204323],
    plasticSpecB = ["plastic", 6104864],
    rustSpec = ["rust", 8150597];
  function basketPoint(g, y, M) {
    const z = g === 1 ? Math.exp(-((y - 0.34) ** 2 * 54 + (M - 0.75) ** 2 * 14)) : 0,
      v = 0.181 + 0.052 * y + 0.042 * M - 0.063 * z,
      A = 0.526 - 0.143 * y + M * (0.337 + 0.131 * y) - 0.032 * z,
      j = -0.416 + y * 0.709 + M * (y * 0.088 - 0.067);
    return [g * v, A, j];
  }
  function addBasketWire(g, y, M) {
    const z = [];
    for (const v of [1, -1]) {
      for (let D = 0; D <= 10; D++) z.push(basketPoint(v, v === 1 ? D * 0.1 : 1 - D * 0.1, g));
      const [A, j, S] = basketPoint(v, v === 1 ? 1 : 0, g);
      z.push([A - v * 0.034, j, S + v * 0.003], [-A + v * 0.034, j, S + v * 0.003]);
    }
    bend(trolleyGroup, z, y, M, ironSpec, true);
  }
  addBasketWire(1, 0.0065, 68);
  addBasketWire(0.78, 0.0037, 58);
  addBasketWire(0.46, 0.0037, 58);
  addBasketWire(0.16, 0.0036, 58);
  addBasketWire(0, 0.0063, 64);
  for (const g of [-1, 1]) {
    for (let v = 0; v < 23; v++) {
      const A = v / 22,
        j = basketPoint(g, A, 0),
        S = basketPoint(g, A, 1);
      if (g === 1 && v >= 5 && v <= 10)
        bend(trolleyGroup, [j, basketPoint(g, A, 0.46), basketPoint(g, A, 0.78), S], 0.0023, 6);
      else bar(trolleyGroup, j, S, v === 0 || v === 22 ? 0.005 : 0.0024);
    }
    bend(
      trolleyGroup,
      [
        [g * 0.18, 0.163, -0.43],
        [g * 0.18, 0.163, -0.34],
        [g * 0.212, 0.164, 0.14],
        [g * 0.216, 0.165, 0.33],
        [g * 0.222, 0.171, 0.39],
        [g * 0.223, 0.221, 0.393],
        [g * 0.251, 0.814, 0.379],
        [g * 0.251, 0.916, 0.396],
        [g * 0.232, 0.941, 0.421],
        [g * 0.196, 0.942, 0.424],
      ],
      0.014,
      26,
      ironSpec,
      false,
      9,
    );
    bend(
      trolleyGroup,
      [
        [g * 0.216, 0.174, 0.298],
        [g * 0.213, 0.22, 0.262],
        [g * 0.19, 0.461, -0.261],
        [g * 0.184, 0.519, -0.401],
      ],
      0.011,
      12,
      ironSpec,
    );
    bar(trolleyGroup, [g * 0.18, 0.514, -0.403], [g * 0.233, 0.371, 0.305], 0.009, 8);
    bar(trolleyGroup, [g * 0.212, 0.169, 0.034], [g * 0.232, 0.392, 0.264], 0.008, 8, rustSpec);
    bar(trolleyGroup, [g * 0.221, 0.322, 0.389], [g * 0.242, 0.611, 0.382], 0.019, 9, plasticSpecB);
    bar(trolleyGroup, [g * 0.226, 0.873, 0.387], [g * 0.275, 0.873, 0.387], 0.025, 10, plasticSpecA);
    bar(trolleyGroup, [g * 0.224, 0.873, 0.387], [g * 0.28, 0.873, 0.387], 0.011, 8);
    const [y, M, z] = basketPoint(g, 0, 1);
    bar(trolleyGroup, [y, M - 0.057, z + 0.012], [y, M + 0.004, z], 0.011, 8, plasticSpecB);
    addTrolleyCaster(trolleyGroup, tools, g * 0.181, -0.382, g === 1 ? 1.24 : -0.43, g === 1);
    addTrolleyCaster(trolleyGroup, tools, g * 0.216, 0.336, g === 1 ? -0.78 : 0.12);
  }
  for (let g = 0; g <= 20; g++) {
    const y = g / 20,
      M = basketPoint(-1, y, 0),
      z = basketPoint(1, y, 0);
    bar(trolleyGroup, M, z, 0.0027);
  }
  for (let g = -6; g <= 6; g++) {
    const y = g / 6;
    bar(trolleyGroup, [y * 0.18, 0.525, -0.416], [y * 0.223, 0.862, -0.483], 0.0024);
    bar(trolleyGroup, [y * 0.18, 0.525, -0.416], [y * 0.233, 0.383, 0.293], 0.0023);
    bar(trolleyGroup, [y * 0.233, 0.383, 0.293], [y * 0.275, 0.85, 0.314], 0.0027);
  }
  for (const g of [-0.411, 0.326])
    bar(trolleyGroup, [-0.199, 0.166, g], [0.199, 0.166, g], 0.011, 8, ironSpec);
  for (const g of [-0.16, -0.08, 0, 0.08, 0.16])
    bar(trolleyGroup, [g, 0.163, -0.402], [g, 0.163, 0.311], 0.0042);
  const seatFlap = addGroupAtYaw(trolleyGroup, 0, 0.641, 0.29);
  seatFlap.rotation.x = 0.417;
  box(seatFlap, "plastic", 7549221, 0, 0, -0.077, 0.368, 0.014, 0.194);
  bend(
    seatFlap,
    [
      [-0.189, 0.002, -0.006],
      [-0.185, 0.002, -0.164],
      [-0.168, 0.002, -0.178],
      [0.168, 0.002, -0.178],
      [0.185, 0.002, -0.164],
      [0.189, 0.002, -0.006],
    ],
    0.008,
    17,
    ironSpec,
  );
  for (let g = -5; g <= 5; g++) bar(seatFlap, [g * 0.032, 0.004, -0.178], [g * 0.032, 0.17, -0.113], 0.0027);
  bar(seatFlap, [-0.171, 0.17, -0.113], [0.171, 0.17, -0.113], 0.006);
  bar(trolleyGroup, [-0.231, 0.942, 0.423], [0.231, 0.942, 0.423], 0.016, 12, ironSpec);
  bar(trolleyGroup, [-0.22, 0.942, 0.423], [0.138, 0.942, 0.423], 0.019, 12, plasticSpecA);
  bar(trolleyGroup, [0.165, 0.942, 0.423], [0.221, 0.942, 0.423], 0.019, 12, plasticSpecA);
  for (const g of [-0.21, -0.202, -0.194, -0.186, 0.104, 0.112, 0.12, 0.128])
    bar(trolleyGroup, [g, 0.942, 0.423], [g + 0.003, 0.942, 0.423], 0.02, 10, plasticSpecB);
  box(trolleyGroup, "plastic", 5721408, -0.186, 0.944, 0.395, 0.071, 0.051, 0.056);
  box(trolleyGroup, "metal", 9732460, -0.186, 0.944, 0.364, 0.044, 0.009, 0.006);
  for (let g = 0; g < 9; g++) {
    const y = -0.145 + 0.0165 * g,
      M = addMeshAtOffset(
        trolleyGroup,
        new TorusGeometry(0.0065, 0.0018, 4, 8),
        kit.mat("iron", 9205850),
        y,
        0.943 - 0.003 * rand(),
        0.386 - 0.003 * rand(),
      );
    M.scale.x = 1.56;
    M.rotation.x = g % 2 ? PI / 2 : 0.13;
    M.userData.noBake = true;
  }
  const parkX = -9.28,
    parkZ = 4.51,
    parkYaw = -0.26;
  restObjectOnSlopedFloor(
    trolleyGroup,
    parkX,
    terrainHeightAt(parkX, parkZ),
    parkZ,
    parkYaw,
    -PI / 2,
    1.6 / 12,
    vec3FromTuple([0, 0.446, 0.016]),
  );
  kit.block(parkX, parkZ, 1.03, 1.06, parkYaw, -3.2, -0.25);
}
function addTrolleyAndLockers(holder, kit, terrainHeightAt) {
  addAbandonedTrolley(holder, kit, terrainHeightAt);
  addLockerBanks(holder, kit);
  addDetachedLockerFront(holder, kit, terrainHeightAt);
}
const LOCKER_DOOR_COLORS = [9610642, 12038042, 7767690, 7973023],
  LOCKER_RUST_SPEC = ["rust", 12558205],
  LOCKER_STEEL_SPEC = ["metal", 9795146];
function addDentedLockerDoor(lockerGroup, tools, doorIndex, doorYaw) {
  const { box: box, bar: bar, bend: bend, mat: mat } = tools,
    hingeGroup = addGroupAtYaw(lockerGroup, -0.181, 0.929, 0.258, doorYaw);
  if (doorIndex === 1) hingeGroup.rotation.z = -0.048;
  const doorGroup = addGroupAtYaw(hingeGroup, 0.181),
    doorColor = LOCKER_DOOR_COLORS[doorIndex],
    doorWidth = 0.361,
    doorHeight = 1.617,
    doorGeometry = new PlaneGeometry(doorWidth, doorHeight, 11, 30),
    { position: posAttr, uv: uvAttr } = doorGeometry.attributes;
  for (let w = 0; w < posAttr.count; w++) {
    const g = uvAttr.getX(w),
      y = uvAttr.getY(w),
      M = sin(PI * g) * sin(PI * y),
      z = Math.exp(-((g - 0.71) ** 2 * 17 + (y - 0.41) ** 2 * 67));
    posAttr.setZ(w, 0.008 + M * (0.004 * cos(y * 27 + g * 4) - z * (doorIndex === 2 ? 0.049 : 0.009)));
    uvAttr.setXY(w, (doorIndex + 0.012 + 0.976 * g) / 4, 0.006 + 0.988 * y);
  }
  doorGeometry.computeVertexNormals();
  const doorMesh = addMeshAtOffset(
    doorGroup,
    doorGeometry,
    mat("litter-doors", 16513005, {
      map: "/art/litter-doors.webp",
      side: DoubleSide,
      roughness: 0.71,
      metalness: 0.27,
    }),
  );
  doorMesh.name = "Dent in door " + (doorIndex + 6);
  for (const w of [-1, 1]) {
    box(doorGroup, "iron", doorColor, w * doorWidth * 0.5, 0, -0.005, 0.006, doorHeight, 0.026);
    box(doorGroup, "iron", doorColor, w * (doorWidth * 0.5 - 0.007), 0, -0.016, 0.016, doorHeight, 0.005);
    box(doorGroup, "rust", 10255443, 0, w * doorHeight * 0.5, -0.004, doorWidth, 0.009, 0.026);
    for (let g = 0; g < 5; g++) {
      const y = w * (0.492 + g * 0.036);
      box(doorGroup, "matte", 2433822, 0, y, 0.013, 0.222, 0.019, 0.005);
      if (doorIndex === 1 && g === 2 && w === -1) continue;
      const z = box(
        doorGroup,
        (g + doorIndex) % 4 === 0 ? "rust" : "iron",
        doorColor,
        0,
        y + 0.004,
        0.021,
        0.229,
        0.018,
        0.012,
      );
      z.rotation.x = -0.41;
      z.rotation.z = doorIndex === 2 && w === -1 && g === 3 ? -0.061 : 0.004;
      box(doorGroup, "rust", 12036496, 0, y - 0.003, 0.029, 0.225, 0.003, 0.004);
    }
  }
  for (const w of [-0.67, 0.66]) {
    bar(doorGroup, [-0.182, w - 0.067, 0.005], [-0.182, w + 0.066, 0.005], 0.009, 10, LOCKER_RUST_SPEC);
    bar(doorGroup, [-0.182, w - 0.022, 0.005], [-0.182, w + 0.022, 0.005], 0.011, 10);
    box(doorGroup, "rust", 11903618, -0.159, w, 0.013, 0.041, 0.045, 0.009);
    for (const g of [-0.012, 0.012])
      bar(doorGroup, [-0.143, w + g, 0.016], [-0.143, w + g, 0.02], 0.004, 6, LOCKER_STEEL_SPEC);
  }
  const handleGroup = addGroupAtYaw(doorGroup, 0.119, 0.021, 0.013);
  handleGroup.rotation.z = doorIndex === 1 ? -0.116 : 0.023;
  box(handleGroup, "iron", 9931118, 0, 0, 0, 0.063, 0.17, 0.011);
  for (const w of [-1, 1]) {
    bar(handleGroup, [0, w * 0.072, 0.006], [0, w * 0.072, 0.009], 0.0045, 7, LOCKER_STEEL_SPEC);
    box(handleGroup, "rust", 15254673, 0, w * 0.072, 0.009, 0.006, 0.001, 0.001);
  }
  bar(handleGroup, [0, 0.037, 0.005], [0, 0.037, 0.023], 0.019, 12, LOCKER_STEEL_SPEC);
  bar(handleGroup, [0, 0.037, 0.023], [0, 0.037, 0.027], 0.014, 12, ["metal", 13153161]);
  box(handleGroup, "matte", 2169880, 0, 0.037, 0.028, 0.004, 0.014, 0.002);
  bend(
    handleGroup,
    [
      [0, 0.003, 0],
      [0, 0.002, 0.023],
      [0, -0.007, 0.035],
      [0, -0.044, 0.035],
      [0, -0.054, 0.024],
      [0, -0.054, 0.002],
    ],
    0.0057,
    15,
    ["iron", 12960428],
  );
  for (const w of [-0.001, -0.054])
    bar(handleGroup, [0, w, 0.005], [0, w, 0.011], 0.011, 8, LOCKER_RUST_SPEC);
  for (const w of [-1, 1]) {
    box(doorGroup, "iron", doorColor, 0, w * 0.562, -0.012, 0.277, 0.189, 0.009);
    for (let g = 0; g < 5; g++)
      box(doorGroup, "matte", 1644562, 0, w * (0.49 + g * 0.036), -0.018, 0.221, 0.013, 0.006);
  }
}
function addLockerCabinet(lockerGroup, tools, doorIndex, doorYaw) {
  const { box: box, bar: bar, bend: bend } = tools,
    doorColor = LOCKER_DOOR_COLORS[doorIndex];
  for (const n of [-1, 1]) {
    box(lockerGroup, "iron", doorColor, 0.205 * n, 0.928, 0, 0.012, 1.743, 0.49);
    box(lockerGroup, "iron", doorColor, 0.194 * n, 0.928, 0.242, 0.029, 1.705, 0.026);
    box(lockerGroup, "rust", 13021593, 0.188 * n, 0.928, 0.257, 0.008, 1.661, 0.004);
    for (const e of [0.137, 1.747])
      bar(lockerGroup, [0.193 * n, e, 0.25], [0.193 * n, e, 0.263], 0.0053, 7, LOCKER_STEEL_SPEC);
    for (const e of [-1, 1]) {
      box(lockerGroup, "rust", 11769207, 0.179 * n, 0.035, 0.206 * e, 0.044, 0.069, 0.056);
      box(lockerGroup, "iron", 6641228, 0.179 * n, 0.004, 0.206 * e, 0.052, 0.008, 0.062);
    }
  }
  box(lockerGroup, "iron", doorColor, 0, 0.93, -0.243, 0.411, 1.76, 0.013);
  box(lockerGroup, "iron", doorColor, 0, 1.79, 0, 0.418, 0.031, 0.507);
  box(lockerGroup, "iron", doorColor, 0, 0.082, 0, 0.416, 0.062, 0.507);
  box(lockerGroup, "rust", 10784115, 0, 0.128, 0.241, 0.374, 0.013, 0.018);
  for (const n of [1.737, 0.124]) box(lockerGroup, "iron", doorColor, 0, n, 0.225, 0.364, 0.023, 0.051);
  const upperShelf = addGroupAtYaw(lockerGroup, 0, 1.453, -0.009);
  if (doorIndex === 1) upperShelf.rotation.x = 0.12;
  box(upperShelf, "iron", doorColor, 0, 0, 0, 0.404, 0.013, 0.461);
  box(upperShelf, "iron", 13089183, 0, -0.009, 0.229, 0.407, 0.031, 0.013);
  bar(upperShelf, [-0.202, -0.054, -0.02], [0.202, -0.054, -0.02], 0.011, 9, ["iron", 11117202]);
  if (doorIndex === 1) {
    const n = addGroupAtYaw(upperShelf, -0.033, -0.054, -0.029, -1.23);
    bend(
      n,
      [
        [0.024, -0.023, 0],
        [0.019, 0.011, 0],
        [0.003, 0.022, 0],
        [-0.015, 0.009, 0],
        [-0.011, -0.024, 0],
        [0, -0.062, 0],
        [-0.052, -0.079, 0],
        [-0.154, -0.113, 0],
        [-0.171, -0.133, 0],
        [-0.154, -0.143, 0],
        [0.178, -0.146, 0],
        [0.186, -0.126, 0],
        [0.152, -0.116, 0],
        [0, -0.067, 0],
      ],
      0.0026,
      38,
      LOCKER_RUST_SPEC,
    );
    const e = box(lockerGroup, "rust", 11441010, 0, 0.25, 0.006, 0.389, 0.021, 0.419);
    e.rotation.z = 0.24;
    e.rotation.x = -0.251;
  }
  if (doorYaw !== null) addDentedLockerDoor(lockerGroup, tools, doorIndex, doorYaw);
}
function addLockerBanks(holder, kit) {
  const tools = createMetalworkKit(kit, 36112),
    rowYaw = PI - 0.026,
    bankGroup = addGroupAtYaw(holder, -11.08, 0, 17.063, rowYaw);
  bankGroup.name = "Casiers 06–08";
  for (const [bankIndex, doorYaw] of [
    [0, -0.054],
    [1, -1.28],
    [2, -0.198],
  ]) {
    const lockerGroup = addGroupAtYaw(bankGroup, (bankIndex - 1) * 0.426);
    addLockerCabinet(lockerGroup, tools, bankIndex, doorYaw);
  }
  kit.block(-11.08, 17.063, 1.28, 0.56, rowYaw);
  kit.block(-10.985, 16.62, 0.414, 0.046, rowYaw - 1.28);
  const loneLocker = addGroupAtYaw(holder);
  loneLocker.name = "Casier 09";
  addLockerCabinet(loneLocker, tools, 3, null);
  const loneX = -10.03,
    loneZ = 15.99,
    loneAngle = 0.27;
  restObjectOnSlopedFloor(loneLocker, loneX, 0, loneZ, PI / 2, -PI / 2, 0, vec3FromTuple([0, 0.899, 0]));
  const yawQuat = new Quaternion().setFromAxisAngle(vec3FromTuple([0, 1, 0]), loneAngle - PI / 2),
    pivotPoint = vec3FromTuple([loneX, 0, loneZ]);
  loneLocker.position.sub(pivotPoint).applyQuaternion(yawQuat).add(pivotPoint);
  loneLocker.quaternion.premultiply(yawQuat);
  kit.block(loneX, loneZ, 1.836, 0.524, loneAngle);
}
function addDetachedLockerFront(holder, kit, terrainHeightAt) {
  const tools = createMetalworkKit(kit, 2144),
    dropX = -2.86,
    dropZ = -1.31,
    frontGroup = addGroupAtYaw(holder);
  frontGroup.name = "Detached locker front";
  const hingeGroup = addGroupAtYaw(frontGroup, 0, -0.929, -0.258);
  addDentedLockerDoor(hingeGroup, tools, 3, 0);
  const wrapGroup = addGroupAtYaw(holder);
  wrapGroup.add(frontGroup);
  frontGroup.rotation.x = -PI / 2;
  restObjectOnSlopedFloor(
    wrapGroup,
    dropX,
    terrainHeightAt(dropX, dropZ),
    dropZ,
    -0.24,
    0,
    1.6 / 12,
    vec3FromTuple([0, 0, 0]),
  );
}
const { max, sqrt, floor } = Math,
  TWO_PI_RUBBLE = 2 * PI,
  COLOR_WHITE_HEX = 16777215,
  LITTER_MATERIAL_OVERRIDES = {
    squalor: {
      alphaTest: 0.39,
      roughness: 0.88,
    },
    kraft: {
      map: "/surface/kraft.webp",
      normalMap: "/surface/kraft-n.webp",
      roughness: 0.86,
      metalness: 0,
      bump: 0.62,
    },
    leaves: {
      alphaTest: 0.35,
      roughness: 0.61,
    },
    mud: {
      alphaTest: 0.11,
      roughness: 0.63,
      opacity: 0.66,
      transparent: true,
      depthWrite: false,
    },
    clear: {
      side: DoubleSide,
      roughness: 0.193,
      opacity: 0.53,
      metalness: 0.07,
      transparent: true,
      depthWrite: false,
      map: null,
    },
    film: {
      side: DoubleSide,
      roughness: 0.34,
      map: "/art/litter-rags.webp",
    },
    polyfilm: {
      side: DoubleSide,
      map: "/surface/polyfilm.webp",
      normalMap: "/surface/polyfilm-n.webp",
      roughness: 0.36,
      metalness: 0,
      bump: 0.89,
      repeat: true,
    },
    rags: {
      side: DoubleSide,
      roughness: 0.72,
    },
    sweepings: {
      alphaTest: 0.39,
      roughness: 0.96,
    },
    grit: {
      alphaTest: 0.37,
      roughness: 0.96,
    },
    papers: {
      side: DoubleSide,
      roughness: 0.81,
    },
    packaging: {
      side: DoubleSide,
      roughness: 0.49,
      metalness: 0.07,
    },
  };
function createLitterSampler(kit, seedOffset) {
  const rand = kit.rng(1930255900 ^ seedOffset);
  return {
    rand: rand,
    range: (x, l) => x + rand() * (l - x),
    pick: (x) => x[floor(rand() * x.length)],
    scatter: () => (rand() + rand() + rand() + rand() - 2) * 0.5,
  };
}
class DebrisMeshBuilder {
  constructor(o) {
    this.altitude = o;
    this.position = [];
    this.uv = [];
    this.color = [];
    this.index = [];
    this.tint = new Color();
  }
  vertex(o) {
    const t = this.position.length / 3,
      f = o[5] ?? 1;
    this.position.push(o[0], o[1] + this.altitude(o[0], o[2]), o[2]);
    this.uv.push(o[3], o[4]);
    this.color.push(this.tint.r * f, this.tint.g * f, this.tint.b * f);
    return t;
  }
  polygon(o) {
    const t = this.vertex(o[0]);
    this.vertex(o[1]);
    for (let f = 2; f < o.length; f++) {
      const d = this.vertex(o[f]);
      this.index.push(t, d - 1, d);
    }
  }
  link(o, t) {
    for (let f = 1; f < o.length; f++) this.index.push(t[f - 1], o[f - 1], o[f], o[f], t[f], t[f - 1]);
  }
  geometry() {
    const o = new BufferGeometry();
    for (const [t, f] of [
      ["position", 3],
      ["uv", 2],
      ["color", 3],
    ])
      o.setAttribute(t, new Float32BufferAttribute(this[t], f));
    o.setIndex(this.index);
    o.computeVertexNormals();
    if (this.seams) {
      const t = o.attributes.normal,
        f = new Vector3(),
        d = new Vector3();
      for (const [u, x] of this.seams) {
        f.fromBufferAttribute(t, u).add(d.fromBufferAttribute(t, x)).normalize();
        t.setXYZ(u, f.x, f.y, f.z);
        t.setXYZ(x, f.x, f.y, f.z);
      }
    }
    return o;
  }
}
function createDebrisBatcher(holder, kit, altitudeFn = poolFloorHeightAt) {
  const builders = new Map();
  function useBuilder(x, l = COLOR_WHITE_HEX, a = 0) {
    const n = x + a;
    let e = builders.get(n);
    if (!e) {
      e = new DebrisMeshBuilder(altitudeFn);
      e.type = x;
      e.policy = a;
      builders.set(n, e);
    }
    e.tint.setHex(l);
    return e;
  }
  function finishBuilders() {
    for (const x of builders.values()) {
      if (!x.index.length) continue;
      const l = x.type,
        a = LITTER_MATERIAL_OVERRIDES[l]
          ? kit.mat("litter-" + l, COLOR_WHITE_HEX, {
              map: "/art/litter-" + l + ".webp",
              ...LITTER_MATERIAL_OVERRIDES[l],
            })
          : kit.mat(l),
        n = new Mesh(x.geometry(), a);
      n.name = "Floor debris · " + l;
      if (x.policy >= 1) n.userData.noBake = true;
      if (x.policy >= 2) n.userData.noShadow = true;
      holder.add(n);
    }
  }
  return {
    use: useBuilder,
    finish: finishBuilders,
  };
}
const POOL_DEEP_FLOOR_Y = -2.645;
function isInsidePoolBasin(posX, posZ) {
  return posX > -11.5 && posX < -1.5 && abs(posZ) < 12.5;
}
function poolFloorHeightAt(posX, posZ) {
  return isInsidePoolBasin(posX, posZ)
    ? posZ > 10.12 && posX > -9.1 && posX < -3.9
      ? -0.16 * (1 + floor((12.5 - posZ) / 0.34))
      : -1.12 - (5.5 - min(5.5, max(-6.5, posZ))) * (1.6 / 12)
    : 0;
}
const DIRT_MOUND_SPECS = [
  [-14.45, -1.92, 1.81, 1.63, 0.43, -0.16],
  [-14.12, -2.62, 1.48, 0.96, 0.31, 0.25],
  [-14.47, -0.82, 1.57, 0.85, 0.25, 0.49],
  [-14.51, 7.07, 0.91, 1.17, 0.145, -0.2],
  [-13.84, 17.52, 1.69, 1.17, 0.23, 0.11],
  [4.81, -17.51, 1.86, 1.25, 0.25, -0.2],
  [-13.62, -17.58, 2.38, 1.29, 0.29, 0.13],
  [-11.48, -1.59, 1.38, 1.54, 0.21, 0.38],
  [-11.42, 3.36, 0.74, 1.55, 0.14, -0.27],
  [-10.49, 12.49, 1.02, 1.12, 0.19, 0.15],
  [-1.52, 1.73, 0.63, 2.34, 0.097, -0.12],
  [-2.26, 12.45, 1.18, 1.04, 0.154, 0.24],
  [-1.62, -11.89, 1.5, 2.01, 0.26, 0.18],
  [-11.43, -11.96, 2.49, 1.73, 0.31, 0.1],
  [-3.02, 17.42, 2.75, 0.95, 0.18, 0.13],
  [-0.95, -17.45, 2.69, 0.75, 0.22, -0.13],
  [-0.71, 10.36, 0.59, 1.07, 0.136, 0.07],
  [5.43, -11.64, 0.77, 2.21, 0.11, 0.21],
];
function dirtMoundHeightAt(posX, posZ) {
  let height = 0;
  for (const [centerX, centerZ, radiusX, radiusZ, mountPeak, skewZ] of DIRT_MOUND_SPECS) {
    const normX = (posX - centerX) / radiusX,
      normZ = (posZ - centerZ - skewZ * (posX - centerX)) / radiusZ;
    if (abs(normX) > 1 || abs(normZ) > 1) continue;
    const dist = sqrt(normX * normX + normZ * normZ);
    height = max(height, mountPeak * (1 - dist) * (1 - 0.34 * dist));
  }
  return (
    height *
    (1 + 0.14 * sin(16 * posX + 3 * posZ) * sin(11 * posZ - 5 * posX) + 0.09 * cos(23 * posX - 38 * posZ))
  );
}
function isNearBrokenPlate(posX, posZ, margin) {
  return (
    Math.hypot(posX - 2.37, posZ + 9.22) < 0.29 + margin ||
    Math.hypot(posX - 2.93, posZ + 8.79) < 0.21 + margin ||
    Math.hypot(posX + 12.55, posZ + 8.99) < 0.28 + margin ||
    Math.hypot(posX + 3.46, posZ - 6.04) < 0.27 + margin ||
    Math.hypot(posX - 2.11, posZ + 1.13) < 0.18 + margin
  );
}
function isNearPoolOutline(posX, posZ, margin) {
  const distX = abs(posX + 6.5),
    distZ = abs(posZ);
  return distX < 5 + margin && distZ < 12.5 + margin && (distX > 5 - margin || distZ > 12.5 - margin)
    ? true
    : distX < 2.6 + margin && posZ > 10.12 - margin && posZ < 12.5 + margin;
}
function isBlockedByStructure(posX, posZ, margin = 0) {
  return posX - margin < -14.49 ||
    posX + margin > 10.29 ||
    abs(posZ) + margin > 17.49 ||
    (posX > 5.5 && abs(posZ) + margin > 10.49) ||
    (posX + margin > 5.5 &&
      posX - margin < 5.8 &&
      (abs(posZ) > 8 || abs(posZ - 7 * Math.round(posZ / 7)) + margin > 0.97)) ||
    (posX > 5.5 && abs(abs(posZ) - 3.5) < 0.15 + margin && abs(posX - 7.6) + margin > 0.71) ||
    (abs(posX - 1.35) < 0.26 + margin &&
      abs(posZ - 3.5 * Math.round(posZ / 3.5)) < 0.26 + margin &&
      abs(posZ) < 15) ||
    (posZ > 8.38 && posZ < 15.84 && posX > 3.46 && posX < 5.5)
    ? true
    : isNearPoolOutline(posX, posZ, margin);
}
function isInsideLargeProp(posX, posZ) {
  return (
    (posX > 1.94 && posX < 5.28 && ((posZ > 1.61 && posZ < 5.45) || (posZ < -1.61 && posZ > -5.4))) ||
    (abs(posX + 9) < 0.33 && abs(posZ + 1.05) < 0.34) ||
    (abs(posX + 9.28) < 0.71 && abs(posZ - 4.64) < 0.61) ||
    (abs(posX + 2.86) < 0.47 && abs(posZ + 1.34) < 1.17)
  );
}
function createDirtMounds(kit, useBuilder) {
  const { range: randRange } = createLitterSampler(kit, 87),
    dirtBuilder = useBuilder("dirt", 14538185),
    patches = [];
  for (const [u, x, l, a] of [
    [-14.505, -3.83, -12.41, 0.29],
    [-14.505, 5.51, -13.51, 8.52],
    [-14.505, 15.92, -11.91, 17.505],
    [2.91, -17.505, 5.505, -15.91],
    [-14.505, -17.505, -10.93, -15.81],
    [-11.499, -3.66, -9.91, 0.56],
    [-11.499, 1.36, -10.61, 5.32],
    [-11.499, 10.96, -9.27, 12.499],
    [-2.35, -0.84, -1.501, 4.52],
    [-3.61, 10.92, -1.501, 12.499],
    [-3.29, -12.499, -1.501, -9.21],
    [-11.499, -12.499, -8.56, -9.76],
    [-6.06, 16.18, -0.07, 17.505],
    [-3.99, -17.505, 1.98, -16.39],
    [-1.42, 8.96, 0.14, 11.74],
    [4.51, -14.16, 5.505, -9.2],
  ]) {
    let i = function (p) {
      if (c[p] === -1) {
        const b = u + ((l - u) * (p % (n + 1))) / n,
          h = x + ((a - x) * floor(p / (n + 1))) / e;
        c[p] = dirtBuilder.vertex([b, s[p], h, b * 1.54, h * 1.54, randRange(0.62, 1)]);
      }
      return c[p];
    };
    const n = Math.ceil((l - u) / 0.096),
      e = Math.ceil((a - x) / 0.096),
      s = new Float32Array((n + 1) * (e + 1)),
      c = new Int32Array(s.length).fill(-1);
    for (let p = 0; p <= e; p++)
      for (let b = 0; b <= n; b++) {
        const h = dirtMoundHeightAt(u + ((l - u) * b) / n, x + ((a - x) * p) / e),
          m = p * (n + 1) + b,
          w = m - n - 1;
        s[m] = h - 0.008 + min(h, 0.08) * randRange(-0.16, 0.16);
        if (!(!b || !p || max(s[m], s[m - 1], s[w], s[w - 1]) <= 0))
          dirtBuilder.index.push(i(w - 1), i(m - 1), i(m), i(m), i(w), i(w - 1));
      }
    patches.push({
      x0: u,
      z0: x,
      x1: l,
      z1: a,
      nx: n,
      nz: e,
      heights: s,
    });
  }
  kit.block(-13.97, -1.82, 1.05, 2.77);
  return (u, x) => {
    for (const l of patches) {
      if (u < l.x0 || u >= l.x1 || x < l.z0 || x >= l.z1) continue;
      const { x0: a, z0: n, x1: e, z1: s, nx: c, nz: i, heights: p } = l,
        b = (c * (u - a)) / (e - a),
        h = (i * (x - n)) / (s - n),
        m = b - floor(b),
        w = h - floor(h),
        g = floor(b) + (c + 1) * floor(h);
      return max(
        0,
        p[g] * (1 - max(m, w)) + p[g + c + 2] * min(m, w) + p[g + (m > w ? 1 : c + 1)] * abs(m - w),
      );
    }
    return 0;
  };
}
function clipPolygonToHalfPlane(polygon, axis, limit, side) {
  const out = [];
  let prevPoint = polygon.at(-1);
  for (const curPoint of polygon) {
    const prevInside = (prevPoint[axis] - limit) * side >= 0,
      curInside = (curPoint[axis] - limit) * side >= 0;
    if (prevInside !== curInside) {
      const fraction = (limit - prevPoint[axis]) / (curPoint[axis] - prevPoint[axis]);
      if (fraction > 1e-7 && fraction < 0.9999999)
        out.push(prevPoint.map((e, s) => e + fraction * (curPoint[s] - e)));
    }
    if (curInside) out.push(curPoint);
    prevPoint = curPoint;
  }
  return out;
}
const LITTER_CLIP_RECTS_YARD = [
    [-14.51, -17.51, -11.501, 17.51],
    [-1.499, -17.51, 5.51, 17.51],
    [-11.501, -17.51, -1.499, -12.501],
    [-11.501, 12.501, -1.499, 17.51],
  ],
  LITTER_CLIP_RECTS_BASIN = [
    [-11.499, -12.499, -1.501, -6.5],
    [-11.499, -6.5, -1.501, 5.5],
    [-11.499, 5.5, -1.501, 10.119],
    [-11.499, 10.119, -9.101, 12.499],
    [-3.899, 10.119, -1.501, 12.499],
  ];
for (let r = 0; r < 6; r++)
  LITTER_CLIP_RECTS_BASIN.push([-9.099, 12.161 - 0.34 * r, -3.901, 12.499 - 0.34 * r]);
const LITTER_CLIP_RECTS_DEEP_END = [[-11.499, -12.499, -1.501, -5.956]],
  LITTER_CLIP_RECTS_ANNEX = [[5.79, -10.51, 10.31, 10.51]];
function addGroundLitterPatch(
  useBuilder,
  rng,
  centerX,
  centerZ,
  halfW,
  halfD,
  yaw,
  kind,
  layerStep = 0,
  deepEndOnly = false,
) {
  const cosYaw = cos(yaw),
    sinYaw = sin(yaw),
    isSkewedQuad = kind !== "grit" && kind !== "mud",
    thickness = 75e-5 + layerStep * 71e-5 + rng.range(0, 48e-5),
    brightness = kind === "mud" ? 0.74 : rng.range(0.47, 0.98),
    flipUv = rng.rand() < 0.5,
    corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([w, g]) => {
      const y = halfW * (isSkewedQuad ? w + g - 1 : w - 0.5),
        M = halfD * (isSkewedQuad ? w - g : 0.5 - g);
      return [
        centerX + cosYaw * y + sinYaw * M,
        thickness,
        centerZ + cosYaw * M - sinYaw * y,
        flipUv ? 1 - w : w,
        flipUv ? 1 - g : g,
        brightness * rng.range(0.8, 1),
      ];
    }),
    clipRects = deepEndOnly
      ? LITTER_CLIP_RECTS_DEEP_END
      : isInsidePoolBasin(centerX, centerZ)
        ? LITTER_CLIP_RECTS_BASIN
        : centerX > 5.51
          ? LITTER_CLIP_RECTS_ANNEX
          : LITTER_CLIP_RECTS_YARD;
  for (const [w, g, y, M] of clipRects) {
    if (
      centerX + halfW + halfD < w ||
      centerX - halfW - halfD > y ||
      centerZ + halfW + halfD < g ||
      centerZ - halfW - halfD > M
    )
      continue;
    let z = clipPolygonToHalfPlane(corners, 0, w, 1);
    z = clipPolygonToHalfPlane(z, 0, y, -1);
    z = clipPolygonToHalfPlane(z, 2, g, 1);
    z = clipPolygonToHalfPlane(z, 2, M, -1);
    if (z.length >= 3) useBuilder(kind, COLOR_WHITE_HEX, 2).polygon(z);
  }
}
function createLitterZones(kit) {
  const rng = createLitterSampler(kit, 34),
    zones = [
      [-13.81, -1.86, 2.1, 1.22, 1.62, 2.41, "fall"],
      [-13.05, -2.66, 1.46, 0.65, 0.25, 1.15, "fall"],
      [-13.22, -1.08, 1.4, 0.74, -0.46, 1.17, "fall"],
      [-11.84, -1.68, 1.36, 0.45, -0.08, 0.61, "fall"],
      [-11.15, -1.65, 1.72, 0.87, 1.23, 1.05, "fall"],
      [-13.67, 7.04, 1.72, 0.53, 0.26, 0.73, "window"],
      [-13.21, 6.53, 1.46, 0.63, 0.36, 0.33, "window"],
      [-13.12, -6.11, 1.35, 0.8, 0.38, 0.32, "window"],
      [-13.26, 16.81, 1.76, 0.94, 0.33, 0.79, "edge"],
      [-13.41, -16.93, 2.25, 0.84, -0.23, 1.04, "edge"],
      [4.37, -16.92, 1.85, 0.78, 0.36, 0.92, "edge"],
      [1.74, 5.76, 1.46, 0.82, 0.37, 0.45, "trash"],
      [1.94, -4.56, 1.83, 0.77, 1.1, 0.48, "trash"],
      [3.56, 1.33, 1.31, 0.53, -0.17, 0.23, "trash"],
      [0.17, 6.32, 1.26, 0.71, 0.24, 0.21, "trash"],
      [-0.86, -4.05, 1.27, 0.55, 0.37, 0.24, "trail"],
      [-1.02, 5.55, 1.44, 0.48, -0.16, 0.29, "trail"],
      [3.81, -7.41, 1.14, 0.74, 0.12, 0.19, "trail"],
      [0.55, -8.01, 1.66, 0.66, -0.18, 0.23, "trail"],
      [-11.41, 16.56, 2.49, 0.89, 0.1, 0.76, "trash"],
      [-3.72, 16.86, 2.57, 0.82, -0.21, 0.98, "edge"],
      [0.33, -16.95, 2.67, 0.63, 0.12, 0.93, "edge"],
      [-2.15, 13.36, 2.12, 0.77, 0.24, 0.63, "trash"],
      [-8.94, 14.18, 1.72, 0.95, -0.47, 0.33, "trash"],
      [-0.72, 10.31, 1.26, 0.91, -1.25, 0.79, "edge"],
      [4.81, -11.33, 2.21, 0.77, 1.34, 0.63, "edge"],
      [-9.44, 4.52, 1.78, 1.07, 0.45, 0.6, "trash"],
      [-2.11, 12.07, 1.25, 1.07, 0.36, 0.72, "edge"],
      [-10.59, 12.17, 1.38, 0.95, 0.07, 0.87, "edge"],
      [-10.39, -11.98, 2.35, 0.91, 0.41, 0.83, "edge"],
      [-2.01, -11.71, 1.75, 1.25, -0.32, 0.81, "edge"],
      [-9.14, -1.06, 1.61, 0.62, 1.08, 0.53, "trash"],
      [-2.85, -1.22, 2.04, 0.93, 1.41, 0.63, "trash"],
      [-5.64, 4.03, 1.77, 0.67, 1.14, 0.31, "trail"],
      [-8.86, 8.52, 1.65, 0.64, 0.04, 0.48, "trash"],
      [-3.98, 8.96, 2.44, 0.49, -1.18, 0.39, "trash"],
      [-6.46, 2.16, 1.9, 0.45, -0.43, 0.22, "trail"],
      [-5.92, -3.11, 2.51, 0.74, -0.12, 0.31, "trail"],
      [-8.19, -4.76, 2.27, 0.49, 1.31, 0.34, "trash"],
      [1.91, -9.47, 1.54, 0.86, 0.27, 0.54, "trash"],
    ];
  for (let f = -5; f < 5; f++) {
    const d = (f + 0.5) * 3.5;
    zones.push([-14.22, d, 2.51, rng.range(0.39, 0.79), PI / 2, rng.range(0.49, 0.85), "window"]);
    for (const x of [-1, 1]) {
      zones.push([
        -4.5 + d * 0.55,
        x * 17.24,
        1.46,
        0.61,
        rng.range(-0.16, 0.16),
        rng.range(0.22, 0.44),
        "edge",
      ]);
      if (f === -3 || f === 2) zones.push([x === 1 ? 10 : 6.14, d, 1.8, 0.4, PI / 2, 0.27, "annex"]);
    }
    if (f === -5) continue;
    const u = f * 3.5;
    zones.push([
      1.13,
      u + rng.range(-0.25, 0.25),
      1.16,
      1.23,
      rng.range(0, PI),
      rng.range(0.35, 0.68),
      "column",
    ]);
  }
  for (const f of [-11.21, -1.79, -11.82, -1.17]) {
    const d = isInsidePoolBasin(f, 0);
    for (let u = 0; u < 9; u++) {
      const x = -11.66 + u * 2.85 + rng.range(-0.44, 0.44),
        l = rng.range(1.47, 2.38),
        a = d ? rng.range(0.49, 1.28) : rng.range(0.24, 0.62),
        n = d ? rng.range(0.41, 0.69) : rng.range(0.14, 0.41);
      zones.push([f, x, l, a, PI / 2 + rng.range(-0.14, 0.14), n, d ? "tiles" : "rim"]);
    }
  }
  for (const f of [-14.41, -9.52, -5.51, -1.44, 1.48, 5.51])
    zones.push([5.29, f, 0.77, 0.56, PI / 2, 0.28, "edge"]);
  for (const f of [-7, 0, 7]) {
    const d = f === 0 ? -1 : 1;
    zones.push([6.18, f - 0.77, 1.42, 0.51, -0.19, 0.25, "annex"]);
    zones.push([9.84, f + d * 1.14, 1.64, 0.62, PI / 2, 0.23, "annex"]);
    zones.push([8.91, f - d * 2.85, 1.36, 0.47, 0.12, 0.21, "annex"]);
  }
  return zones;
}
function scatterGroundLitterPatches(kit, useBuilder, zones) {
  for (const [u, [x, l, a, n, e, s, c]] of zones.entries()) {
    const zoneRng = createLitterSampler(kit, 3100 + u),
      isHeavyZone = c === "trash" || c === "tiles";
    if (c !== "trail" && (s > 0.34 || zoneRng.rand() < 0.58))
      addGroundLitterPatch(
        useBuilder,
        zoneRng,
        x,
        l,
        a * zoneRng.range(0.51, 0.89),
        n * zoneRng.range(0.92, 1.84),
        e + zoneRng.range(-0.24, 0.24),
        isHeavyZone ? "squalor" : "sweepings",
        2 + (u % 2),
      );
    if (s >= 0.29 || zoneRng.rand() < 0.72)
      addGroundLitterPatch(
        useBuilder,
        zoneRng,
        x,
        l,
        min(3.21, a * 1.46),
        min(2.42, n * 2.64),
        e + zoneRng.range(-0.51, 0.51),
        "grit",
        1 + (u % 2),
      );
    if (isHeavyZone || c === "fall" || zoneRng.rand() < 0.44)
      addGroundLitterPatch(
        useBuilder,
        zoneRng,
        x,
        l,
        a * zoneRng.range(1.41, 2.44),
        n * zoneRng.range(1.75, 2.9),
        e + zoneRng.range(-0.26, 0.26),
        "mud",
      );
    if (isHeavyZone || c === "window")
      addGroundLitterPatch(
        useBuilder,
        zoneRng,
        x + zoneRng.scatter() * 0.67,
        l + zoneRng.scatter() * 0.77,
        a * 0.53,
        n * 0.87,
        e + zoneRng.range(-0.74, 0.74),
        "leaves",
        3,
      );
  }
  const lineRng = createLitterSampler(kit, 221);
  for (const [u, x] of [
    [-14.14, 17.24],
    [-11.14, 12.23],
    [-1.77, 12.23],
  ])
    for (let l = -x; l < x; l += lineRng.range(0.47, 1.22)) {
      if (u > -11.5 && l < -6.39) continue;
      const a = lineRng.pick(["sweepings", "squalor", "leaves", "leaves"]);
      addGroundLitterPatch(
        useBuilder,
        lineRng,
        u + lineRng.scatter() * 0.51,
        l,
        lineRng.range(0.54, 1.23),
        lineRng.range(0.36, 0.88),
        PI / 2 + lineRng.range(-0.47, 0.47),
        a,
        3,
      );
    }
  for (let u = 0; u < 7; u++)
    addGroundLitterPatch(
      useBuilder,
      lineRng,
      -14.37 + 0.45 * u,
      7.49 + lineRng.scatter() * 0.25,
      lineRng.range(0.59, 1.12),
      lineRng.range(0.32, 0.68),
      lineRng.range(-0.22, 0.27),
      "leaves",
      3 + (u % 2),
    );
  const randomRng = createLitterSampler(kit, 4401);
  for (let u = 0; u < 280; u++) {
    const x = randomRng.range(-14.35, 10.25),
      l = randomRng.range(-17.35, 17.35);
    if (isBlockedByStructure(x, l, 0.19) || (x > 5.5 && randomRng.rand() < 0.52)) continue;
    const a = randomRng.pick(["grit", "grit", "grit", "mud", "mud", "leaves"]),
      n = a === "mud" ? randomRng.range(1.34, 3.55) : randomRng.range(0.64, 1.83);
    addGroundLitterPatch(
      useBuilder,
      randomRng,
      x,
      l,
      n,
      n * randomRng.range(0.56, 1.2),
      randomRng.range(0, TWO_PI_RUBBLE),
      a,
      a === "mud" ? 0 : 1 + (u % 2),
    );
  }
}
const BRICK_TINTS = [14723725, 13407092, 11895146, 12095102, 13081218, 14391928, 12749684],
  PLASTER_TINTS = [9809567, 8230799, 5340283, 13223607, 14538953, 13483172, 11709344, 15722969],
  CONCRETE_DARK_TINTS = [8483686, 10064002, 10390903, 7169367, 6904396, 10065034, 5656393],
  CONCRETE_LIGHT_TINTS = [15260612, 14930877, 10458248, 11709088, 12365468, 12696756, 16116695];
function createChunkOutline(rng, sides, squarish) {
  if (squarish) {
    const d = () => rng.range(0.05, 0.46);
    return [
      [-1 + d(), -1],
      [-1, -1 + d()],
      [-1, 1 - d()],
      [-1 + d(), 1],
      [1 - d(), 1],
      [1, 1 - d()],
      [1, -1 + d()],
      [1 - d(), -1],
    ];
  }
  const outline = [];
  for (let d = 0; d < sides; d++) {
    const angle = (TWO_PI_RUBBLE * (d + rng.range(-0.21, 0.21))) / sides,
      radius = rng.range(0.67, 1.12);
    outline.push([radius * cos(angle), -radius * sin(angle)]);
  }
  return outline;
}
function addRubbleChunk(useBuilder, altitudeFn, rng, centerX, centerZ, kind, isHeavy = false) {
  const isBrick = kind === "brick",
    isGlass = kind === "glass",
    isFlake = kind === "flake",
    isTile = kind === "tile",
    isPlasterLike = kind === "plaster" || isFlake || isGlass || isTile,
    size = isTile
      ? rng.range(0.041, 0.114)
      : isHeavy
        ? rng.range(0.105, 0.288)
        : isGlass
          ? 0.023 + 0.137 * rng.rand() ** 2
          : isFlake
            ? 0.009 + 0.049 * rng.rand() ** 3
            : isPlasterLike
              ? 0.038 + 0.129 * rng.rand() ** 2
              : 0.019 + 0.066 * rng.rand() ** 2,
    thickness = isTile
      ? 0.012
      : isBrick
        ? rng.range(0.036, 0.073)
        : isGlass
          ? 0.003
          : isFlake
            ? 0.001
            : size * (isPlasterLike ? rng.range(0.064, 0.17) : rng.range(0.17, 0.43)),
    sides = isBrick
      ? 8
      : isHeavy
        ? rng.pick([5, 6, 6, 7])
        : isGlass
          ? rng.pick([3, 3, 3, 4, 4, 5])
          : rng.pick([3, 3, 4, 4, 4, 5]),
    halfLong = size / 2,
    halfShort = halfLong * (isBrick ? rng.range(0.39, 0.75) : rng.range(0.47, 1)),
    rotation = rng.range(0, TWO_PI_RUBBLE),
    cosRot = cos(rotation),
    sinRot = sin(rotation),
    uvOffsetU = rng.range(0.1, 2.4),
    uvOffsetV = rng.range(0.1, 2.4),
    tintHex = isBrick
      ? rng.pick(BRICK_TINTS)
      : isGlass
        ? rng.pick([9946818, 7511456, 11785926])
        : isPlasterLike
          ? rng.pick(PLASTER_TINTS)
          : rng.pick(isHeavy || rng.rand() > 0.34 ? CONCRETE_LIGHT_TINTS : CONCRETE_DARK_TINTS),
    bakePolicy = isFlake || isGlass ? 2 : isHeavy || isBrick ? 0 : 1,
    materialName = isTile
      ? rng.pick(["ivory", "ivory", "lagoon"])
      : isGlass
        ? "clear"
        : isFlake
          ? "paper"
          : isPlasterLike
            ? "paint"
            : "concrete",
    brightness = rng.range(0.61, 1.18) * (isFlake ? 0.76 : 1),
    topRing = [],
    midRing = [],
    baseRing = [],
    tiltA = rng.range(-0.45, 0.45),
    tiltB = rng.range(-0.29, 0.29),
    outline = createChunkOutline(rng, sides, isBrick);
  for (const [I, C] of outline) {
    const $ = I * halfLong * cosRot + C * halfShort * sinRot,
      B = C * halfShort * cosRot - I * halfLong * sinRot,
      Z = altitudeFn(centerX + $, centerZ + B),
      E = thickness * (1 + tiltA * I + tiltB * C + rng.range(-0.18, 0.18)),
      F = Z + (isFlake ? (topRing.length ? rng.range(0.0017, 0.004) : 83e-5) : max(0.0016, E)),
      N = isHeavy || isBrick ? rng.range(0.64, 0.98) : 1;
    topRing.push([
      centerX + $ * N,
      F,
      centerZ + B * N,
      uvOffsetU + I * halfLong * 1.76,
      uvOffsetV - C * halfShort * 1.76,
      brightness * rng.range(0.8, 1.03),
    ]);
    if (isFlake) continue;
    midRing.push([
      centerX + $,
      F - thickness * rng.range(0.08, 0.31),
      centerZ + B,
      uvOffsetU + I * halfLong,
      uvOffsetV - C * halfShort,
      brightness * 0.81,
    ]);
    const W = isGlass ? 1 : rng.range(0.91, 1.23);
    baseRing.push([
      centerX + $ * W,
      Z - (Z > 0 ? 0.021 : 9e-4),
      centerZ + B * W,
      uvOffsetU + I * halfLong,
      uvOffsetV - C * halfShort,
      brightness * 0.34,
    ]);
  }
  const plasterCap = isBrick && rng.rand() < 0.41,
    topBuilder = useBuilder(
      plasterCap ? "plaster" : materialName,
      plasterCap ? 13943982 : tintHex,
      bakePolicy,
    );
  if (isHeavy) {
    const I = topBuilder.vertex([
        centerX,
        altitudeFn(centerX, centerZ) + thickness * 1.15,
        centerZ,
        uvOffsetU,
        uvOffsetV,
        brightness,
      ]),
      C = topRing.map(($) => topBuilder.vertex($));
    for (let $ = 0; $ < sides; $++) topBuilder.index.push(I, C[$], C[($ + 1) % sides]);
  } else topBuilder.polygon(topRing);
  if (isFlake) return;
  const sideBuilder = useBuilder(
    isGlass ? "gloss" : "concrete",
    isGlass ? 7374721 : isPlasterLike ? 15655368 : tintHex,
    bakePolicy,
  );
  for (let I = 0; I < sides; I++) {
    const C = (I + 1) % sides,
      $ = topRing[I],
      B = topRing[C],
      Z = baseRing[I],
      E = baseRing[C];
    if (isHeavy || isBrick) sideBuilder.polygon([$, midRing[I], midRing[C], B]);
    const F = isHeavy || isBrick ? midRing[I] : $,
      N = isHeavy || isBrick ? midRing[C] : B,
      W = uvOffsetU + Math.hypot(N[0] - F[0], N[2] - F[2]) * 1.44;
    sideBuilder.polygon([
      [F[0], F[1], F[2], uvOffsetU, uvOffsetV + thickness, F[5]],
      [Z[0], Z[1], Z[2], uvOffsetU, uvOffsetV, Z[5]],
      [E[0], E[1], E[2], W, uvOffsetV, E[5]],
      [N[0], N[1], N[2], W, uvOffsetV + thickness, N[5]],
    ]);
  }
}
function addWoodSplinter(
  useBuilder,
  altitudeFn,
  rng,
  centerX,
  centerZ,
  plankLength,
  plankWidth,
  yaw,
  thickness,
) {
  const cosYaw = cos(yaw),
    sinYaw = sin(yaw),
    uvU = rng.range(0.1, 1.2),
    uvV = rng.range(0.1, 1.2),
    leftEdge = [],
    rightEdge = [],
    woodTint = rng.pick([13939865, 10457212, 9601393, 15390385, 12038050]),
    woodBuilder = useBuilder("wood", woodTint, plankLength < 0.45 ? 1 : 0),
    segments = plankWidth > 0.055 ? 6 : 3,
    bowTilt = rng.range(-0.5, 0.5),
    dropEdge = (A) => [A[0], A[1] - thickness * 2.7, A[2], A[3], A[4] - thickness, 0.37];
  for (let A = 0; A <= segments; A++) {
    const j = plankWidth * (A / segments - 0.5);
    for (const S of [-1, 1]) {
      const D = S * (plankLength * 0.5 - min(0.22 * plankLength, 0.14) * rng.rand() ** 1.36),
        P = centerX + D * cosYaw + j * sinYaw,
        L = centerZ + j * cosYaw - D * sinYaw,
        T = altitudeFn(P, L) + thickness * (1 + bowTilt * (A / segments - 0.5)),
        X = [P, T, L, uvU + D, uvV - j, rng.range(0.61, 0.91)],
        q = S < 0 ? leftEdge : rightEdge;
      if (A) {
        const Y = q[A - 1];
        woodBuilder.polygon(S < 0 ? [Y, dropEdge(Y), dropEdge(X), X] : [X, dropEdge(X), dropEdge(Y), Y]);
      }
      q.push(X);
    }
    if (A) woodBuilder.polygon([leftEdge[A - 1], leftEdge[A], rightEdge[A], rightEdge[A - 1]]);
  }
  const firstLeft = leftEdge[0],
    firstRight = rightEdge[0],
    lastLeft = leftEdge[segments],
    lastRight = rightEdge[segments];
  woodBuilder.polygon([firstRight, dropEdge(firstRight), dropEdge(firstLeft), firstLeft]);
  woodBuilder.polygon([lastLeft, dropEdge(lastLeft), dropEdge(lastRight), lastRight]);
}
function scatterRubbleChunks(kit, useBuilder, zones, moundHeightAt) {
  for (const [u, [x, l, a, n, e, s, c]] of zones.entries()) {
    const zoneRng = createLitterSampler(kit, 1167 + u),
      isFallZone = c === "fall",
      isEdgeZone = c === "edge",
      isWindowZone = c === "window",
      isGroundZone = c === "trash" || c === "annex" || c === "trail" || c === "rim",
      isTileZone = c === "tiles",
      cosYaw = cos(e),
      sinYaw = sin(e),
      materialCounts = [
        ["brick", isFallZone ? (x < -12 ? 31 : 9) : isWindowZone || isEdgeZone ? 3 : 0],
        ["stone", isFallZone ? 25 : isEdgeZone || isWindowZone ? 6 : 1],
        ["plaster", isGroundZone ? 7 : isFallZone ? 33 : 16],
        ["tile", isTileZone ? 43 : isGroundZone ? 4 : 11],
        ["gravel", isGroundZone ? 29 : 54],
        ["flake", 114],
        ["glass", isFallZone || isWindowZone ? 32 : isGroundZone ? 2 : 7],
        ["wood", isFallZone ? 5 : isEdgeZone || isWindowZone ? 3 : 1],
      ];
    for (const [z, v] of materialCounts) {
      const isMasonry = z === "stone" || z === "brick",
        chunkCount = Math.round(v * s);
      for (let S = 0; S < chunkCount; S++) {
        const D = zoneRng.rand() < 0.19 ? 1.92 : isMasonry ? 0.88 : 1,
          P = zoneRng.scatter() * a * D,
          L = zoneRng.scatter() * n * D,
          chunkX = x + cosYaw * P + sinYaw * L,
          chunkZ = l + cosYaw * L - sinYaw * P;
        if (!(
          isBlockedByStructure(
            chunkX,
            chunkZ,
            isMasonry ? 0.243 : z === "wood" ? 0.31 : z === "flake" ? 0.046 : 0.137,
          ) ||
          isNearBrokenPlate(chunkX, chunkZ, isMasonry ? 0.133 : 0.013) ||
          (isInsidePoolBasin(chunkX, chunkZ) &&
            chunkZ < -6.03 &&
            abs(chunkX + 6.5) < 3.2 &&
            chunkZ > -11.37) ||
          (isInsideLargeProp(chunkX, chunkZ) && (isMasonry || zoneRng.rand() > 0.21)) ||
          (isMasonry &&
            abs(chunkZ) < 11.65 &&
            (isGroundZone || isTileZone || (chunkX > -12.68 && !isFallZone && abs(chunkX - 1.35) > 0.68)))
        )) {
          if (z === "wood")
            addWoodSplinter(
              useBuilder,
              moundHeightAt,
              zoneRng,
              chunkX,
              chunkZ,
              zoneRng.range(0.14, 0.57),
              zoneRng.range(0.016, 0.052),
              e + zoneRng.range(-0.88, 0.88),
              zoneRng.range(0.008, 0.023),
            );
          else addRubbleChunk(useBuilder, moundHeightAt, zoneRng, chunkX, chunkZ, z, isMasonry);
        }
      }
    }
  }
  const bulkRng = createLitterSampler(kit, 2394);
  for (const [u, x, l, a, n] of [
    [-13.21, -1.84, 1.68, 0.084, 0.56],
    [-13.32, -1.62, 1.02, 0.051, 0.23],
    [-13.82, -0.67, 1.34, 0.054, -0.41],
    [-12.39, -2.36, 1.09, 0.071, 1.14],
    [-13.76, 3.8, 1.09, 0.065, -0.14],
    [-13.88, 4.52, 0.98, 0.061, 1.44],
    [-13.41, 6.42, 1.78, 0.07, 0.35],
    [-13.81, 6.84, 1.03, 0.094, -0.17],
    [-12.88, 15.33, 1.92, 0.109, 0.74],
    [-13.33, 15.56, 1.62, 0.107, 0.63],
    [-12.63, -16.41, 1.57, 0.081, 0.22],
    [-13.28, -16.31, 1.08, 0.094, -0.62],
    [1.73, 8.29, 1.61, 0.084, 1.11],
    [2.45, 8.89, 0.83, 0.068, -0.24],
    [3.89, -9.2, 1.77, 0.091, -0.26],
    [1.24, -3.02, 1.05, 0.076, 0.25],
    [-10.49, -1.13, 1.44, 0.082, -0.21],
    [-10.69, -1.17, 1.49, 0.067, 0.37],
    [-9.66, -2.03, 1.33, 0.087, -0.37],
    [-2.17, 1.15, 0.88, 0.056, -1.19],
    [-3.86, 8.93, 1.38, 0.054, -0.14],
    [-5.46, 6.68, 1.15, 0.078, 1.04],
    [-10.16, 10.33, 1.25, 0.091, 0.2],
    [-8.75, 7.88, 1.12, 0.071, 0.38],
    [-7.32, 3.1, 0.84, 0.075, 0.22],
    [-6.93, 2.7, 0.71, 0.051, 0.31],
    [-3.02, 10.66, 1.19, 0.084, 1.23],
    [-0.44, 12.24, 1.46, 0.092, 1.14],
    [-3.29, 13.58, 1.72, 0.071, -0.64],
    [-4.48, 14.61, 1.14, 0.085, 0.31],
  ])
    addWoodSplinter(useBuilder, moundHeightAt, bulkRng, u, x, l, a, n, bulkRng.range(0.015, 0.031));
  for (let u = 0; u < 2450; u++) {
    const x = bulkRng.range(-14.35, 10.26),
      l = bulkRng.range(-17.44, 17.44);
    if (!(isBlockedByStructure(x, l, 0.13) || isInsideLargeProp(x, l) || isNearBrokenPlate(x, l, 0.013)))
      addRubbleChunk(
        useBuilder,
        moundHeightAt,
        bulkRng,
        x,
        l,
        bulkRng.pick(["flake", "flake", "flake", "flake", "gravel", "glass"]),
      );
  }
}
function addCrumpledPaperSheet(
  useBuilder,
  altitudeFn,
  rng,
  centerX,
  centerZ,
  sizeW,
  sizeH,
  yaw,
  cellIndex,
  randomCrop = false,
) {
  const builder = useBuilder("papers", rng.pick([16775920, 15263198, 13945273, 12630189, 14734793]), 1),
    cosYaw = cos(yaw),
    sinYaw = sin(yaw),
    isBump = cellIndex === 2,
    gridX = sizeW > 0.19 ? 12 : sizeW > 0.11 ? 6 : 3,
    gridY = sizeW > 0.19 ? 16 : sizeW > 0.11 ? 7 : 3,
    cornerJitter = randomCrop ? 0.25 : cellIndex === 4 ? 0.021 : 0.045,
    curlAmount = rng.range(0.12, 0.37),
    noisePhase = rng.range(0, TWO_PI_RUBBLE),
    curlSignX = rng.pick([-1, 1]),
    curlSignZ = rng.pick([-1, 1]),
    uvSpanU = randomCrop ? rng.range(0.24, 0.91) : 0.962,
    uvSpanV = randomCrop ? rng.range(0.27, 0.75) : 0.968,
    uvOriginU = ((cellIndex % 3) + 0.017 + rng.rand() * (0.963 - uvSpanU)) / 3,
    uvOriginV = (1 - floor(cellIndex / 3) + 0.014 + rng.rand() * (0.969 - uvSpanV)) / 2;
  let prevRow;
  for (let S = 0; S <= gridY; S++) {
    const D = [];
    for (let P = 0; P <= gridX; P++) {
      let L = P / gridX,
        T = S / gridY;
      if (!P || P === gridX) L += (P ? -1 : 1) * min(cornerJitter * rng.rand() ** 2, 0.89 / gridX);
      if (!S || S === gridY) T += (S ? -1 : 1) * min(cornerJitter * rng.rand() ** 2, 0.88 / gridY);
      const X = max(0, (L - 0.5) * curlSignX + (T - 0.5) * curlSignZ - 0.61),
        q = X * X * curlAmount * 4,
        Y = sizeW * (L - 0.5 - curlSignX * q * 0.59),
        V = sizeH * (0.5 - T + curlSignZ * q * 0.61),
        I = centerX + cosYaw * Y + sinYaw * V,
        C = centerZ + cosYaw * V - sinYaw * Y,
        $ = sin(L * 18 + T * 7 + noisePhase) * cos(T * 20 + L * 4 + noisePhase),
        B = isBump ? 0.22 * (1 - abs(L * 2 - 1)) * (1 - abs(T * 2 - 1)) : 0,
        Z = max(
          0,
          0.01 +
            $ * 0.012 +
            rng.range(-0.012, 0.013) +
            q +
            B +
            (isBump ? 0.06 : 0.021) * (1 - abs(L * 2 - 1)) * max(0, sin(T * 13 + noisePhase)),
        ),
        E = altitudeFn(I, C) + 0.00118 + sizeW * Z,
        F = !P || !S || P === gridX || S === gridY ? 0.69 : 1,
        N = (0.85 + 0.08 * $ + rng.range(-0.12, 0.09)) * F;
      D.push(builder.vertex([I, E, C, uvOriginU + (L * uvSpanU) / 3, uvOriginV + (T * uvSpanV) / 2, N]));
      if (P && S) builder.index.push(prevRow[P - 1], prevRow[P], D[P], D[P], D[P - 1], prevRow[P - 1]);
    }
    prevRow = D;
  }
}
function scatterPaperSheets(kit, useBuilder, moundHeightAt, zones) {
  const rng = createLitterSampler(kit, 741);
  for (const [u, x, l, a, n] of [
    [0.19, 5.29, 0.306, -0.31, 0],
    [-4.22, 5.65, 0.174, 0.37, 4],
    [-4.84, 6.12, 0.246, 0.94, 3],
    [-1.18, 5.49, 0.123, 1.05, 2],
    [-2.84, 7.44, 0.182, -0.22, 5],
    [1.24, 6.45, 0.125, 0.86, 2],
    [1.73, 4.14, 0.238, -0.43, 3],
    [2.67, 1.49, 0.146, -0.52, 4],
    [1.63, -1.69, 0.144, 1.03, 5],
    [2.48, -5.47, 0.144, -1.1, 2],
    [3.8, -6.84, 0.198, 0.84, 1],
    [-3.13, -4.91, 0.158, 1.43, 4],
    [-0.86, -6.51, 0.196, -0.84, 3],
    [-12.81, -9.41, 0.181, 1.62, 1],
    [-4.45, 8.36, 0.184, 1.83, 1],
    [2, 11.81, 0.192, -0.66, 5],
    [-7.83, 14.41, 0.216, 0.12, 3],
    [-5.56, 13.21, 0.171, 1.26, 1],
    [-2.37, 14.43, 0.166, 0.32, 4],
    [-3.39, 13.33, 0.173, 2.24, 2],
    [-5.86, 6.87, 0.194, 0.77, 5],
    [-10.25, -2.57, 0.175, -0.79, 4],
    [-12.35, 10.27, 0.197, -0.72, 1],
    [-13.22, 1.67, 0.212, 1.13, 3],
    [5.82, -0.26, 0.162, 0.72, 1],
    [6.36, 8.62, 0.224, 0.38, 3],
    [8.73, -2.14, 0.143, 0.88, 4],
  ])
    addCrumpledPaperSheet(useBuilder, moundHeightAt, rng, u, x, l, l * rng.range(1.34, 1.56), a, n);
  for (const [u, [x, l, a, n, e, s, c]] of zones.entries()) {
    const zoneRng = createLitterSampler(kit, 6123 + u),
      cosYaw = cos(e),
      sinYaw = sin(e);
    for (let h = 0; h < Math.round(s * (c === "trash" ? 17 : c === "fall" ? 1 : 4.7)); h++) {
      const m = zoneRng.scatter() * a,
        w = zoneRng.scatter() * n,
        g = x + cosYaw * m + sinYaw * w,
        y = l + cosYaw * w - sinYaw * m;
      if (
        isBlockedByStructure(g, y, 0.169) ||
        isInsideLargeProp(g, y) ||
        isNearBrokenPlate(g, y, 0.063) ||
        moundHeightAt(g, y) > 0.01
      )
        continue;
      const M = zoneRng.pick([0, 1, 1, 2, 3, 3, 3, 4, 4, 4, 5]),
        z = zoneRng.range(0.034, 0.144);
      addCrumpledPaperSheet(
        useBuilder,
        moundHeightAt,
        zoneRng,
        g,
        y,
        z,
        z * zoneRng.range(0.48, 1.81),
        e + zoneRng.range(-1.6, 1.6),
        M,
        true,
      );
    }
  }
}
function createLocalFrameMapper(originX, originY, originZ, yaw = 0, lying = false) {
  const cosYaw = cos(yaw),
    sinYaw = sin(yaw);
  return (localX, localY, localZ) => {
    const axisCoord = lying ? localY : localX;
    return [
      originX + cosYaw * axisCoord + sinYaw * localZ,
      originY + (lying ? -localX : localY),
      originZ - sinYaw * axisCoord + cosYaw * localZ,
    ];
  };
}
function addEllipseCapPolygon(
  builder,
  mapper,
  baseY,
  radius,
  segments,
  clockwise = true,
  offsetX = 0,
  offsetZ = 0,
  squashZ = 1,
  brightness = 1,
) {
  const ring = [];
  for (let s = 0; s < segments; s++) {
    const angle = (TWO_PI_RUBBLE * s) / segments,
      deltaX = radius * cos(angle),
      deltaZ = (clockwise ? -1 : 1) * radius * sin(angle) * squashZ;
    ring.push([...mapper(offsetX + deltaX, baseY, offsetZ + deltaZ), deltaX, deltaZ, brightness]);
  }
  builder.polygon(ring);
}
function addRevolvedSurface(builder, mapper, segments, rows, uvRect = [0, 0, 1, 1], phase = 0, radiusFn) {
  let prevRing;
  for (let a = 0; a < rows.length; a++) {
    const [height, radius, vParam, brightness = 1] = rows[a],
      ring = [];
    for (let p = 0; p <= segments; p++) {
      const frac = p / segments,
        angle = TWO_PI_RUBBLE * frac + phase,
        finalRadius = radiusFn ? radiusFn(height, angle, radius) : radius;
      ring.push(
        builder.vertex([
          ...mapper(finalRadius * cos(angle), height, -finalRadius * sin(angle)),
          uvRect[0] + frac * uvRect[2],
          uvRect[1] + vParam * uvRect[3],
          brightness,
        ]),
      );
    }
    if (a) builder.link(prevRing, ring);
    prevRing = ring;
  }
}
function packagingLabelUvRect(cell) {
  return [0.007 + (cell % 2) * 0.5, 0.007 + (1 - floor(cell / 2)) * 0.25, 0.486, 0.236];
}
function addCrushedCan(useBuilder, rng, centerX, centerZ, yaw, labelCell, lying = true, crush = 0) {
  const canLength = rng.range(0.111, 0.148),
    labelTwist = rng.range(-1.35, 1.35),
    crushPhase = rng.range(0, TWO_PI_RUBBLE),
    mapper = createLocalFrameMapper(centerX, lying ? 0.0325 : 3e-4, centerZ, yaw, lying),
    crushedMapper = (h, m, w) => {
      const g = m / canLength,
        y = m * (1 - 0.37 * crush) - crush * 0.009 * g * cos(crushPhase);
      return mapper(h + crush * 0.019 * sin(g * PI) * max(0, -h / 0.033), y, w + 0.012 * g * crush);
    },
    radiusWarp = (h, m, w) => {
      const g = h / canLength,
        y = crush * max(0, 1 - abs(g - 0.49 + 0.12 * cos(m * 3 + crushPhase)) * 2);
      return w * (1 + y * (0.26 * sin(5 * m + crushPhase + g * 7) - 0.11));
    },
    labelBuilder = useBuilder("packaging", 15259846, 1);
  addRevolvedSurface(
    labelBuilder,
    crushedMapper,
    14,
    [
      [0.003, 0.027, 0, 0.54],
      [0.009, 0.033, 0.055, 0.9],
      [canLength * 0.29, 0.033, 0.29, 0.88],
      [canLength * 0.48, 0.033, 0.48, 0.92],
      [canLength * 0.61, 0.033, 0.61, 0.89],
      [canLength - 0.011, 0.033, 0.93, 0.97],
      [canLength - 0.004, 0.026, 1, 0.91],
    ],
    packagingLabelUvRect(labelCell),
    labelTwist,
    radiusWarp,
  );
  const metalBuilder = useBuilder("metal", 13090222, 1);
  addRevolvedSurface(metalBuilder, crushedMapper, 14, [
    [0.004, 0.022, 0, 0.63],
    [0.001, 0.024, 0.21, 0.76],
    [0, 0.025, 0.3],
    [0, 0.026, 0.44],
    [0.001, 0.0275, 0.76],
    [0.003, 0.027, 1],
  ]);
  addRevolvedSurface(metalBuilder, crushedMapper, 14, [
    [canLength - 0.004, 0.026, 0],
    [canLength - 0.002, 0.027, 0.31],
    [canLength, 0.027, 0.48],
    [canLength, 0.0255, 0.75],
    [canLength - 0.002, 0.025, 1],
  ]);
  addEllipseCapPolygon(metalBuilder, crushedMapper, 0.004, 0.022, 14, false, 0, 0, 1, 0.55);
  addRevolvedSurface(metalBuilder, crushedMapper, 14, [
    [canLength - 0.002, 0.025, 0, 0.88],
    [canLength - 0.004, 0.022, 0.2, 0.3],
    [canLength - 0.002, 0.021, 0.5, 0.75],
    [canLength - 0.002, 0.019, 1, 0.73],
  ]);
  addEllipseCapPolygon(metalBuilder, crushedMapper, canLength - 0.002, 0.019, 14, true, 0, 0, 1, 0.77);
  addEllipseCapPolygon(
    useBuilder("matte", 1513241, 1),
    crushedMapper,
    canLength - 0.00168,
    0.0072,
    10,
    true,
    -0.0125,
    0,
    0.8,
  );
  addRevolvedSurface(
    useBuilder("metal", 14075576, 1),
    (h, m, w) => crushedMapper(h + 0.003, m, w * 0.49),
    10,
    [
      [canLength - 0.0018, 0.011, 0],
      [canLength - 9e-4, 0.011, 0.36],
      [canLength - 7e-4, 0.009, 1],
    ],
  );
  addEllipseCapPolygon(
    useBuilder("metal", 15194313, 1),
    crushedMapper,
    canLength - 7e-4,
    0.009,
    10,
    true,
    0.003,
    0,
    0.49,
  );
  addEllipseCapPolygon(
    useBuilder("matte", 5721668, 1),
    crushedMapper,
    canLength - 46e-5,
    0.005,
    8,
    true,
    0.007,
    0,
    0.53,
  );
}
function addDiscardedBottle(useBuilder, rng, centerX, centerZ, yaw, labelCell, lying, isPlastic) {
  const mapper = createLocalFrameMapper(
      centerX,
      lying ? (isPlastic ? 0.038 : 0.033) : 3e-4,
      centerZ,
      yaw,
      lying,
    ),
    segments = 14,
    bottleLength = isPlastic ? 0.284 : 0.227,
    glassTint = rng.pick([5058595, 3752484, 4536350, 2440482]),
    bodyBuilder = isPlastic ? useBuilder("clear", 12243400, 1) : useBuilder("gloss", glassTint),
    profile = isPlastic
      ? [
          [0, 0.029, 0],
          [0.009, 0.039, 0.05],
          [0.031, 0.039, 0.08],
          [0.035, 0.035, 0.11],
          [0.039, 0.039, 0.13],
          [0.052, 0.039, 0.2],
          [0.056, 0.035, 0.22],
          [0.061, 0.039, 0.24],
          [0.084, 0.038, 0.29],
          [0.093, 0.035, 0.32],
          [0.175, 0.035, 0.64],
          [0.182, 0.039, 0.67],
          [0.194, 0.039, 0.72],
          [0.199, 0.035, 0.74],
          [0.204, 0.039, 0.77],
          [0.224, 0.037, 0.81],
          [0.245, 0.024, 0.88],
          [0.251, 0.015, 0.92],
          [bottleLength, 0.014, 1],
        ]
      : [
          [0, 0.027, 0],
          [0.005, 0.032, 0.024],
          [0.011, 0.033, 0.04],
          [0.114, 0.033, 0.45],
          [0.126, 0.031, 0.51],
          [0.148, 0.018, 0.73],
          [0.168, 0.014, 0.84],
          [bottleLength - 0.018, 0.0115, 0.91],
          [bottleLength - 0.012, 0.014, 0.95],
          [bottleLength - 0.007, 0.013, 0.97],
          [bottleLength - 0.004, 0.0145, 0.98],
          [bottleLength, 0.014, 1],
        ];
  addRevolvedSurface(bodyBuilder, mapper, segments, profile);
  addEllipseCapPolygon(bodyBuilder, mapper, 3e-4, 0.027, segments, false);
  const labelEnd = isPlastic ? 0.176 : 0.104,
    labelStart = isPlastic ? 0.092 : 0.03,
    labelRadius = isPlastic ? 0.0369 : 0.03368;
  addRevolvedSurface(
    useBuilder("packaging", 11973535, 1),
    mapper,
    segments,
    [
      [labelStart, labelRadius, 0],
      [labelEnd, labelRadius, 1],
    ],
    packagingLabelUvRect(labelCell),
    rng.range(-1.14, 1.42),
  );
  if (isPlastic) {
    const capBuilder = useBuilder("plastic", rng.pick([2639472, 9188131, 4286555]));
    addRevolvedSurface(capBuilder, mapper, segments, [
      [bottleLength - 0.017, 0.015, 0],
      [bottleLength - 0.016, 0.016, 0.1],
      [bottleLength, 0.016, 0.88],
      [bottleLength + 0.001, 0.015, 1],
    ]);
    addEllipseCapPolygon(capBuilder, mapper, bottleLength + 0.001, 0.015, segments);
  } else {
    addRevolvedSurface(bodyBuilder, mapper, segments, [
      [bottleLength, 0.014, 0],
      [bottleLength, 0.009, 0.29],
      [bottleLength - 0.018, 0.009, 0.98],
    ]);
    addEllipseCapPolygon(useBuilder("matte", 855560, 1), mapper, bottleLength - 0.017, 0.009, segments);
  }
}
function scatterCansAndBottles(kit, useBuilder) {
  const rng = createLitterSampler(kit, 8692);
  for (const [f, d, u, x, l] of [
    [0.51, 6.14, 1, 0.74],
    [1.82, 5.3, 0, 0.09, 1],
    [1.57, 5.72, 0, 0.62],
    [1.69, 5.84, 0, 0.88],
    [2.38, 1.42, 2, 0.56],
    [1.34, 1.13, 3, 0.87],
    [3.11, -5.39, 1, 0.23, 1],
    [2.04, -3.87, 1, 0.04],
    [1.06, -3.01, 2, 0.92],
    [-1.6, -4.37, 3, 0.56],
    [-4.47, -5.71, 0, 0.15],
    [-4.66, 5.28, 3, 0.38],
    [-3.13, 6.83, 1, 0.89],
    [-4.8, 8.43, 2, 0.92],
    [-11.41, 15.97, 0, 0.63],
    [-10.62, 16.35, 0, 0.47],
    [-12.16, 16.16, 1, 0.88],
    [-2.46, 14.56, 0, 0.73],
    [-3.42, 13.34, 1, 0.28],
    [-3.55, 13.72, 1, 0.71],
    [-5.14, 15.04, 3, 0.48],
    [-8.71, 7.9, 0, 0.31],
    [-6.88, 6.92, 1, 0.21],
    [-4.19, 7.52, 2, 0.56],
    [-3.88, 8.12, 2, 0.87],
    [-3.57, 9.34, 1, 0.76],
    [-9.75, -1.06, 1, 0.25],
    [-2.34, -2.57, 2, 0.21],
    [-5.13, 2.41, 3, 0.84],
    [-10.24, 8.48, 0, 0.37],
    [-12.43, 6.64, 1, 0.75],
    [-13.34, 11.97, 2, 0.62],
    [1.73, -9.73, 2, 0.27],
    [0.78, -9.5, 2, 0.65],
    [6.33, 1.12, 3, 0.72],
    [9.46, 6.15, 0, 0.77],
  ])
    addCrushedCan(useBuilder, rng, f, d, rng.range(0, TWO_PI_RUBBLE), u, !l, x);
  for (const [f, d, u, x, l] of [
    [1.97, 4.42, 1, 1, 1],
    [1.88, 4.26, 2, 1],
    [2.02, 4.02, 2],
    [1.15, 5.52, 0, 0, 1],
    [-2.91, 5.15, 3, 0, 1],
    [-4.09, 6.87, 2],
    [-4.41, -5.17, 0],
    [1.6, -3.07, 0, 1],
    [2.05, -2.58, 2, 1],
    [2.17, -2.37, 0],
    [1.04, -1.51, 0, 0, 1],
    [4.12, -6.14, 0],
    [-2.05, 13.33, 1, 1, 1],
    [-2.32, 13.11, 1],
    [-2.04, 13.81, 0],
    [-8.71, 15.27, 3, 0, 1],
    [-6.31, 8.84, 1, 0, 1],
    [-10.22, 3.28, 1],
    [-3.19, 5.56, 0, 0, 1],
    [-8.93, -0.33, 2],
    [-10.21, 16.32, 2],
    [-1.4, -9.72, 2],
    [6.91, -8.25, 1, 0, 1],
  ])
    addDiscardedBottle(useBuilder, rng, f, d, rng.range(0, TWO_PI_RUBBLE), u, !x, l);
}
const PLASTIC_SACK_PROFILE = [
  [0, 0.643],
  [0.003, 0.776],
  [0.011, 0.872],
  [0.026, 0.937],
  [0.055, 0.979],
  [0.092, 0.988],
  [0.142, 0.985],
  [0.195, 0.998],
  [0.246, 1],
  [0.302, 0.999],
  [0.349, 0.994],
  [0.397, 0.985],
  [0.446, 0.968],
  [0.491, 0.946],
  [0.537, 0.918],
  [0.582, 0.878],
  [0.625, 0.828],
  [0.665, 0.764],
  [0.701, 0.695],
  [0.736, 0.617],
  [0.767, 0.529],
  [0.793, 0.436],
  [0.813, 0.345],
  [0.832, 0.255],
  [0.85, 0.178],
  [0.865, 0.126],
  [0.88, 0.097],
  [0.891, 0.087],
  [0.904, 0.08],
];
function addPlasticSack(useBuilder, rng, centerX, centerZ, bagWidth, bagLength, yaw) {
  const builder = useBuilder("polyfilm", rng.pick([16186111, 16776437, 15922676, 16777215])),
    phase = rng.range(0, TWO_PI_RUBBLE),
    twist = rng.range(-0.65, 0.96),
    skew = rng.range(-0.69, 0.69),
    squash = rng.range(0.73, 1.08),
    randA = rng.rand(),
    randB = rng.rand(),
    phaseB = rng.range(0, TWO_PI_RUBBLE),
    mapper = createLocalFrameMapper(centerX, 0, centerZ, yaw),
    seams = (builder.seams ??= []),
    nearWall = centerX < -13.6 && centerZ > 12 && centerZ < 13,
    wallShift = nearWall ? max(0, bagWidth * 0.5 - (centerX + 14.054)) : 0,
    wallBulge = min(1, (2.1 * wallShift) / bagWidth + max(0, bagLength / bagWidth - 0.92) * 0.27);
  function clampToWallMap(T, X, q) {
    const Y = mapper(T, X, q);
    if (nearWall) {
      const V = Y[0] + 14.054 + wallShift * (0.749 + (0.09 * X) / bagLength);
      Y[0] = -14.054 + 0.5 * (V + sqrt(V * V + 36e-5));
    }
    return Y;
  }
  function addGridPatch(T, X, q, Y, V) {
    let I, C;
    for (let $ = 0; $ <= X; $++) {
      const B = [];
      for (let Z = 0; Z <= T; Z++) B.push(builder.vertex(V(Z / T, $ / X, $)));
      if (q) seams.push([B[0], B[T]]);
      if ($ === 0) I = B;
      else builder.link(C, B);
      C = B;
    }
    if (Y) for (let $ = 0; $ <= T; $++) seams.push([I[$], C[$]]);
  }
  const curveX = (T) => bagWidth * (skew * 0.31 * T * T + 0.029 * sin(4 * T + phase) * T),
    curveZ = (T) => bagWidth * 0.057 * T * cos(3 * T + phase),
    creaseTable = Array.from(
      {
        length: 6,
      },
      (T, X) => {
        const q = phase + (X * TWO_PI_RUBBLE) / 6;
        return [
          q + 0.207 * cos(3 * q + randB),
          0.158 + 0.032 * cos(5 * q + phaseB),
          0.39 + 0.19 * sin(2 * q + phase),
          0.95 + 0.19 * cos(q * 3 + phase),
        ];
      },
    ),
    rippleTable = Array.from(
      {
        length: 4,
      },
      (T, X) => {
        const q = phase + 2.42 * X + randB;
        return [
          q,
          0.34 + 0.184 * sin(2 * q + phaseB),
          0.385 + 0.081 * cos(q + phase),
          0.168 + 0.068 * sin(q + twist),
          0.13 + 0.042 * cos(3 * q - phaseB),
        ];
      },
    );
  addGridPatch(56, PLASTIC_SACK_PROFILE.length - 1, true, false, (T, X, q) => {
    const [Y, V] = PLASTIC_SACK_PROFILE[q],
      I = TWO_PI_RUBBLE * T,
      C = I + twist * Y * Y,
      $ = Y / 0.904,
      B = 4 * $ * (1 - $),
      Z = (Y * Y) / (Y * Y + 0.005);
    let E = 0;
    for (const [u0, Y0, n0, m0] of creaseTable) {
      const F0 = C - u0 + 0.16 * sin(4 * Y + u0) + 0.052 * sin(11 * Y + phase + u0),
        G0 = max(0, (Y - n0) / (0.904 - n0));
      E += m0 * G0 * Math.exp((cos(F0) - 1) / (Y0 * Y0));
    }
    let F = 0,
      N = 0,
      W = 0;
    for (const [u0, Y0, n0, m0, F0] of rippleTable) {
      const G0 = (Y - Y0) / m0,
        f1 = (1 - cos(I - u0 + 0.21 * G0)) / (n0 * n0) + G0 * G0;
      F += F0 * Math.exp(-f1);
    }
    for (const u0 of [-1, 1]) {
      const Y0 = C - phase - u0 * PI * 0.5 + 0.227 * sin(4 * Y + phaseB + u0) - 0.24 * skew,
        n0 = Z * Z * (1 - 0.74 * $ ** 4) * (0.83 + u0 * 0.19 * twist + 0.19 * sin(7 * Y + u0));
      N += n0 * Math.exp((cos(Y0) - 1) / 0.034);
      W += n0 * Math.exp((cos(Y0 + 0.343 * u0) - 1) / 0.059);
    }
    const R =
        0.073 * sin(3 * I + 3 * Y + phase) +
        0.058 * cos(2 * C - 4 * Y - phase) +
        0.032 * sin(4 * I - 3 * Y + phaseB),
      G = Math.exp(-18 * Y * Y),
      _ = 0.194 + 0.068 * sin(2 * I + phase) + 0.038 * cos(3 * I + phaseB),
      J = (Y - _) / 0.063,
      k = Math.exp(-J * J) * (0.61 + 0.39 * cos(I + phaseB)),
      v0 =
        (0.5 + 0.5 * cos(25 * Y + 1.48 * sin(2 * I + phase) + 2.4 * sin(I + 3 * Y + phaseB))) ** 3 *
        (1 - $) *
        (0.59 + 0.41 * sin(3 * I - 8 * Y + phase)),
      c0 = sin(7 * C + phase + 1.16 * sin(2 * I - 7 * Y)) + 0.53 * cos(9 * I - 12 * Y + phaseB),
      V0 =
        1 +
        R +
        0.163 * (randA - 0.5) * B +
        F -
        0.049 * B -
        0.194 * N +
        0.085 * W -
        0.127 * k +
        0.058 * G * wallBulge -
        0.181 * E -
        0.109 * v0 +
        (0.012 + 0.026 * $ * $) * c0,
      p0 = 0.5 * bagWidth * V * V0,
      a1 =
        0.057 * sin(2 * I + phase) +
        0.035 * cos(3 * I - phaseB) -
        0.052 * E -
        0.019 * v0 -
        0.048 * N -
        0.019 * k +
        0.137 * F,
      U = bagLength * (Y + B * (0.072 * (randA - 0.5) + Z * (0.31 + 0.69 * $) * a1)),
      x0 = (0.16 + 0.84 * Z) * (1 - 0.41 * E - 0.24 * v0 - 0.37 * N - 0.31 * k + 0.043 * c0),
      l0 = squash + (1 - squash) * wallBulge * G * 0.92;
    return [
      ...clampToWallMap(curveX(Y) + p0 * cos(I), U, curveZ(Y) - p0 * sin(I) * l0),
      randB + T,
      X,
      max(0.15, x0),
    ];
  });
  const handleU = 0.904,
    handleSize = min(bagWidth, bagLength * 1.12),
    handleMapper = createLocalFrameMapper(curveX(handleU), bagLength * 0.892, curveZ(handleU), phaseB),
    handleWorldMapper = (T, X, q) =>
      clampToWallMap(
        ...handleMapper(bagWidth * (T + 0.28 * skew * X), handleSize * X, bagWidth * (q + 0.21 * twist * X)),
      );
  addEllipseCapPolygon(builder, handleWorldMapper, 0.011, 0.054, 12, true, 0, 0, 1, 0.43);
  addGridPatch(28, 8, true, true, (T, X) => {
    const q = T * TWO_PI_RUBBLE,
      Y = X * TWO_PI_RUBBLE,
      V = 0.023 * sin(q + phase) + 0.006 * cos(2 * q + phaseB),
      I = 0.056 + 0.024 * cos(Y) + 0.0027 * sin(3 * Y + 2 * q);
    return [
      ...handleWorldMapper(I * cos(q), V + 0.024 * sin(Y), -I * sin(q) * 0.91),
      randB + 0.19 * T,
      0.68 + 0.101 * X,
      0.78 + 0.19 * cos(Y) + 0.046 * sin(q),
    ];
  });
  addGridPatch(8, 10, true, false, (T, X) => {
    const q = T * TWO_PI_RUBBLE,
      Y = X * PI,
      V = 0.046 + 0.022 * cos(q) + 0.003 * cos(3 * q + 2 * Y);
    return [
      ...handleWorldMapper(-V * cos(Y), 0.012 + V * sin(Y), 0.031 * sin(q) + 0.012 * cos(Y + phase)),
      randB + 0.093 * T,
      0.43 + 0.109 * X,
      0.67 + 0.24 * sin(Y) + 0.083 * cos(q),
    ];
  });
  for (const T of [-1, 1]) {
    const X = T === 1,
      q = 0.5 + 0.5 * sin(phase),
      Y = X ? 0.242 + 0.066 * cos(phaseB - 1) : 0.159 + 0.043 * cos(phaseB + 2) - 0.024 * q,
      V = T * 0.51 + twist * 0.31;
    addGridPatch(9, 9, false, false, (I, C) => {
      const $ = I - 0.5,
        B = C * (2 - C),
        Z = sin(11 * $ + phase + T * 2 * C) + 0.45 * sin(6 * $ - 3 * C + phaseB),
        E = 0.034 + B * (0.116 + 0.027 * cos(5 * C + phaseB)),
        F = $ * 0.052 + 0.009 * cos(7 * $ + phase),
        N = 0.014 + (Y + F) * C + (X ? 0 : 0.006 * sin(PI * C)),
        W = (Y * C * C * bagLength) / handleSize,
        G =
          (X
            ? 0.022 + 0.052 * sin(PI * C) - 0.57 * W
            : 0.022 + 0.031 * sin(PI * C) + 0.086 * q * C - 0.59 * W * (1 - q)) +
          0.019 * Z * B +
          0.059 * $ * sin(4 * C + phase),
        _ = 0.014 * sin(4 * C) + $ * E + C * C * 0.018 * cos(phase);
      return [
        ...handleWorldMapper(T * N * cos(V) - _ * sin(V), G, T * N * sin(V) + _ * cos(V)),
        randB + 0.087 * I,
        0.54 + 0.21 * C,
        0.68 + 0.173 * B + 0.084 * Z,
      ];
    });
  }
}
function scatterPlasticSacks(kit, useBuilder) {
  const rng = createLitterSampler(kit, 412);
  for (const [centerX, centerZ, sizeA, sizeB, yaw] of [
    [-12.68, 16.84, 0.59, 0.62, 0.24],
    [-12.18, 16.67, 0.48, 0.33, -0.76],
    [-12.62, 16.41, 0.41, 0.42, 0.49],
    [-1.97, 13.98, 0.47, 0.36, 0.78],
    [-2.11, 14.37, 0.39, 0.33, 0.23],
    [-10.89, 8.42, 0.51, 0.42, 0.34],
    [-10.44, 8.41, 0.49, 0.28, 0.84],
    [-2.03, 4.78, 0.36, 0.28, 0.22],
    [-10.83, -3.07, 0.33, 0.25, 0.19],
    [-13.81, 12.84, 0.47, 0.44, 0.47],
    [3.17, -16.78, 0.64, 0.59, 0.22],
    [1.01, -10.07, 0.58, 0.67, 0.67],
    [1.41, -9.93, 0.41, 0.356, -0.51],
    [2.28, 5.63, 0.406, 0.33, -0.46],
    [1.99, -4.88, 0.37, 0.31, 0.49],
    [-14.05, 12.34, 0.37, 0.45, 0.25],
  ]) {
    addPlasticSack(useBuilder, rng, centerX, centerZ, sizeA, sizeB, yaw);
    if (sizeB > 0.34) {
      if (isInsidePoolBasin(centerX, centerZ))
        kit.block(centerX, centerZ, sizeA * 0.76, sizeA * 0.68, yaw, -3.2, -0.25);
      else kit.block(centerX, centerZ, sizeA * 0.76, sizeA * 0.68, yaw);
    }
  }
}
function addCigaretteButt(useBuilder, rng, centerX, baseY, centerZ, yaw) {
  const mapper = createLocalFrameMapper(centerX, baseY + 0.0037, centerZ, yaw, true),
    segments = 6,
    filterLen = rng.range(0.012, 0.019),
    paperLen = filterLen + rng.range(0.004, 0.016),
    filterBuilder = useBuilder("matte", rng.pick([12552529, 10121031, 13869915]), 1);
  addRevolvedSurface(filterBuilder, mapper, segments, [
    [0, 0.0036, 0, 0.7],
    [filterLen, 0.004, 1],
  ]);
  addEllipseCapPolygon(filterBuilder, mapper, 0, 0.0036, segments, false);
  addRevolvedSurface(useBuilder("matte", 14075561, 1), mapper, segments, [
    [filterLen, 0.004, 0, 0.8],
    [paperLen, 0.0037, 1, 0.48],
  ]);
  const tipBuilder = useBuilder("matte", 5787205, 1);
  addRevolvedSurface(tipBuilder, mapper, segments, [
    [paperLen, 0.0037, 0],
    [paperLen + 0.002, 0.0031, 1],
  ]);
  addEllipseCapPolygon(tipBuilder, mapper, paperLen + 0.002, 0.0031, segments);
}
function addAshBucketWithButts(kit, useBuilder) {
  const rng = createLitterSampler(kit, 1024),
    centerX = 2.023,
    centerZ = 4.94,
    mapper = createLocalFrameMapper(centerX, 1e-4, centerZ),
    bucketBuilder = useBuilder("iron", 9998468);
  addRevolvedSurface(
    bucketBuilder,
    mapper,
    26,
    [
      [0, 0.061, 0, 0.55],
      [0.002, 0.066, 0.007, 0.73],
      [0.023, 0.074, 0.025],
      [0.025, 0.078, 0.028],
      [0.027, 0.077, 0.037],
      [0.026, 0.072, 0.04],
      [0.022, 0.069, 0.046],
      [0.007, 0.06, 0.062, 0.5],
    ],
    [0.23, 0.54, 0.43, 1],
  );
  addEllipseCapPolygon(useBuilder("dirt", 8222576), mapper, 0.008, 0.061, 27);
  for (let l = 0; l < 14; l++)
    addCigaretteButt(
      useBuilder,
      rng,
      centerX + rng.scatter() * 0.069,
      0.008,
      centerZ + rng.scatter() * 0.066,
      rng.range(0, TWO_PI_RUBBLE),
    );
  for (const [l, a, n] of [
    [centerX, centerZ, 16],
    [0.89, -3.04, 7],
    [-3.94, 14.19, 6],
    [1.68, 5.67, 6],
    [2.12, -2.61, 8],
  ])
    for (let e = 0; e < n; e++) {
      const s = rng.range(0, TWO_PI_RUBBLE),
        c = rng.range(0.086, 0.39);
      addCigaretteButt(useBuilder, rng, l + c * cos(s), 0, a + c * sin(s), rng.range(0, TWO_PI_RUBBLE));
    }
}
function addBrokenPlate(useBuilder, rng, centerX, centerZ, radius, pieceCount, maxOffset) {
  const scale = radius / 0.126,
    startAngle = rng.range(0, TWO_PI_RUBBLE),
    rimColor = rng.pick([3823982, 3493445, 4547699]),
    profile = [
      [0.014, 0.008, 0],
      [0.056, 0.008, 0],
      [0.082, 0.011, 0],
      [0.096, 0.019, 0],
      [0.108, 0.025, 1],
      [0.111, 0.026, 0],
      [0.116, 0.027, 1],
      [0.118, 0.027, 0],
      [0.125, 0.026, 0],
      [0.126, 0.024, 0],
      [0.124, 0.021, 0],
      [0.112, 0.021, 0],
      [0.094, 0.014, 0],
      [0.079, 0.006, 0],
      [0.063, 0.004, 0],
      [0.061, 4e-4, 0],
      [0.056, 4e-4, 0],
      [0.055, 0.004, 0],
      [0.014, 0.004, 0],
      [0.014, 0.008, 0],
    ];
  let arcStart = startAngle;
  for (let c = 0; c < pieceCount; c++) {
    const arcEnd =
        startAngle +
        (TWO_PI_RUBBLE * (c + 1 + (c + 1 === pieceCount ? 0 : rng.range(-0.29, 0.29)))) / pieceCount,
      arcMid = (arcEnd + arcStart) * 0.5,
      shardOffset = rng.range(0.022, maxOffset),
      shardTilt = rng.range(-0.42, 0.43),
      mapper = createLocalFrameMapper(
        centerX + shardOffset * cos(arcMid),
        0,
        centerZ - shardOffset * sin(arcMid),
        shardTilt,
      ),
      arcSteps = max(3, Math.ceil((arcEnd - arcStart) * 5)),
      glazeTint = rng.pick([15591638, 16116694, 14605263, 15526367]);
    let prevRow;
    const edgeRows = [[], []];
    for (const [v, [A, j]] of profile.entries()) {
      const S = [],
        D = A * 1.17;
      for (let P = 0; P <= arcSteps; P++) {
        const L =
            arcStart +
            ((arcEnd - arcStart) * P) / arcSteps +
            D * (P / arcSteps - 0.5) +
            0.061 * sin(75 * A + (3 * P) / arcSteps),
          T = A * cos(L) * scale,
          X = -A * sin(L) * scale,
          q = 0.508 - 0.65 * j,
          Y = [
            ...mapper(T, j * scale, X),
            0.18 * (c + 0.5) + T * q,
            0.18 * (((c * 3 + 2) % 9) + 0.5) + X * q,
            max(0.38, 0.93 - (0.015 - j) * 21 + 0.08 * sin(P * 1.6 + v * 0.4)),
          ];
        if (P === 0) edgeRows[0].push(Y);
        if (P === arcSteps) edgeRows[1].push(Y);
        S.push(Y);
      }
      if (prevRow) {
        const P = useBuilder("tile", profile[v - 1][2] ? rimColor : glazeTint, 1);
        for (let L = 0; L < arcSteps; L++) P.polygon([prevRow[L], S[L], S[L + 1], prevRow[L + 1]]);
      }
      prevRow = S;
    }
    const cutBuilder = useBuilder("concrete", 15255199, 1);
    for (const [v, A] of edgeRows.entries())
      for (const [j, S] of [
        [0, 17],
        [1, 14],
        [2, 13],
        [3, 12],
        [4, 11],
        [5, 11],
        [6, 11],
        [7, 10],
        [8, 9],
      ]) {
        const D = j + 1,
          P = [14, 13, 12, 11, 11, 11, 10, 9, 9][j],
          L = [j, D];
        if (P !== D && P !== S) L.push(P);
        if (S !== D) L.push(S);
        if (v === 0) L.reverse();
        if (L.length >= 3)
          cutBuilder.polygon(
            L.map((T) => {
              const X = A[T];
              return [X[0], X[1], X[2], profile[T][0], profile[T][1], 0.81];
            }),
          );
      }
    arcStart = arcEnd;
  }
}
function addCollapsedCardboardBox(useBuilder, rng, centerX, centerZ, yaw, boxWidth, boxDepth, boxHeight) {
  const mapper = createLocalFrameMapper(centerX, 0, centerZ, yaw),
    baseCorners = [
      [-boxWidth / 2, -boxDepth / 2],
      [-boxWidth / 2, boxDepth / 2],
      [boxWidth / 2, boxDepth / 2],
      [boxWidth / 2, -boxDepth / 2],
    ],
    topCorners = baseCorners.map(([L, T]) => [
      L + rng.range(-0.033, 0.013),
      boxHeight * rng.range(0.65, 1.04),
      T + rng.range(-0.024, 0.027),
    ]),
    cornerRands = baseCorners.map(() =>
      Array.from(
        {
          length: 22,
        },
        rng.rand,
      ),
    ),
    cardThickness = 0.0046 + 0.0011 * cornerRands[0][2],
    boxBuilder = useBuilder("kraft", [16776698, 16776435, 16184814][floor(cornerRands[1][2] * 3)]),
    lerpNum = (L, T, X) => L + (T - L) * X,
    lerpArray = (L, T, X) => L.map((q, Y) => lerpNum(q, T[Y], X)),
    hashNoise = (L) => {
      const T = sin(L * 76.343 + centerZ * 13.9 + centerX * 3.1) * 851.219;
      return T - floor(T);
    },
    insidePoolEdge = isInsidePoolBasin(centerX, centerZ) && centerX < -10;
  function emitPoint(L, T, X, q, Y, V) {
    if (insidePoolEdge) {
      const I = max(0, min(1, (0.031 - L) / 0.117, (L + 0.426) / 0.143));
      X -= 0.045 * I * max(0, (X - 0.056) / 0.164);
    }
    return [...mapper(L, T, X), q, Y, V];
  }
  function stitchRows(L, T, X = false) {
    let q;
    for (const Y of T) {
      const V = Y.map((I) => L.vertex(I));
      if (q)
        for (let I = 1; I < V.length; I++) {
          const C = q[I - 1],
            $ = q[I],
            B = V[I],
            Z = V[I - 1];
          if (X) L.index.push(C, B, $, C, Z, B);
          else L.index.push(C, $, B, C, B, Z);
        }
      q = V;
    }
  }
  function addEdgeStrip(L, T, X, q = false) {
    const Y = q
        ? max(1, Math.round(Math.hypot(L[0][0] - T[0][0], L[0][1] - T[0][1], L[0][2] - T[0][2]) / 0.0068))
        : 1,
      V = [],
      I = [];
    for (let C = 0; C <= Y; C++) {
      const $ = lerpArray(L[0], T[0], C / Y),
        B = lerpArray(L[1], T[1], C / Y),
        Z = q ? (C % 2 ? 0.54 : 1.41) : 0.993;
      $[4] += 0.01;
      $[5] = 0.556 * Z;
      B[5] = 1.431 * Z;
      V.push($);
      I.push(B);
    }
    stitchRows(boxBuilder, [V, I], X);
  }
  function stitchTopAndBottom(L) {
    stitchRows(
      boxBuilder,
      L.map((T) => T.map((X) => X[0])),
    );
    stitchRows(
      boxBuilder,
      L.map((T) => T.map((X) => X[1])),
      true,
    );
  }
  function sampleFlapSurface(L, T, X, q, Y) {
    const V = min(L[0].length - 2, floor(X)),
      I = min(L.length - 2, floor(q)),
      C = X - V,
      $ = q - I;
    function B(N, W) {
      const R = L[W][N];
      return lerpArray(R[T], R[1 - T], -Y / cardThickness);
    }
    const Z = B(V, I),
      E = C > $ ? B(V + 1, I) : B(V, I + 1),
      F = B(V + 1, I + 1);
    return Z.map((N, W) => N * (1 - max(C, $)) + E[W] * abs(C - $) + F[W] * min(C, $));
  }
  function projectDecal(L, T, X, q, Y, V, I, C, $) {
    const B = V * I + C * C;
    function Z(F, N) {
      const W = ((F - q) * I + (N - Y) * C) / B,
        R = ((N - Y) * V - (F - q) * C) / B;
      return [W, R, W + R, F, N];
    }
    function E(F) {
      F = clipPolygonToHalfPlane(clipPolygonToHalfPlane(F, 0, 0, 1), 0, 1, -1);
      F = clipPolygonToHalfPlane(clipPolygonToHalfPlane(F, 1, 0, 1), 1, 1, -1);
      F = clipPolygonToHalfPlane(F, 2, 1.936, -1);
      if (F.length < 3) return;
      const N = F.map(([W, R, , G, _]) => {
        const [J, k, y0, v0] = $(W, R),
          c0 = sampleFlapSurface(T, X, G, _, v0);
        c0[3] = J;
        c0[4] = k;
        c0[5] = y0;
        return c0;
      });
      L.polygon(X ? N.reverse() : N);
    }
    for (let F = max(0, floor(q - abs(C))); F < min(T[0].length - 1, q + V + abs(C)); F++)
      for (let N = max(0, floor(Y - abs(C))); N < min(T.length - 1, Y + I + abs(C)); N++) {
        const W = Z(F, N),
          R = Z(F + 1, N),
          G = Z(F + 1, N + 1),
          _ = Z(F, N + 1);
        E([W, R, G]);
        E([W, G, _]);
      }
  }
  function addLabelDecal(L, T, X, q, Y, V, I, C) {
    projectDecal(useBuilder("papers", 15984595, 1), L, T, X, q, Y, V, C, ($, B) => {
      const Z = min(1, 9 * min($, 1 - $, B, 1 - B)),
        E = max(0, $ + B - 1.42) ** 2;
      return [
        lerpNum(I[0], I[2], $),
        lerpNum(I[1], I[3], T ? 1 - B : B),
        0.831 + 0.492 * Z + 0.112 * sin(7 * $ + B),
        0.0014 + 0.027 * E,
      ];
    });
  }
  function addTapeStrip(L, T, X, q) {
    projectDecal(useBuilder("film", q, 1), L, 1, T, 3.319, X - T, 1.512, 0.062, (Y, V) => {
      const I = max(0, (Y - 0.656) * 2.91);
      return [
        0.019 + 0.282 * Y,
        0.526 + 0.064 * V,
        0.934 + 0.211 * sin(27 * Y + 4 * V) - 0.142 * V,
        0.0014 + 0.038 * I ** 2 + 0.005 * sin(14 * V + Y * 5) * I,
      ];
    });
  }
  function S(L, T) {
    const X = useBuilder("paper", 6837305, 1),
      q = (Y, V) => {
        const I = sampleFlapSurface(L, 0, T + Y, 2.053 + V, 0.0015);
        I[5] = 0.769 + 0.239 * sin(Y * 7 + V * 4);
        return I;
      };
    for (const Y of [0, 0.449]) {
      X.polygon([q(Y - 0.057, 0.126), q(Y + 0.057, 0.126), q(Y + 0.057, 0.634), q(Y - 0.057, 0.634)]);
      X.polygon([q(Y - 0.184, 0.629), q(Y + 0.172, 0.629), q(Y, 0.854)]);
    }
    X.polygon([q(-0.21, 0), q(0.652, 0), q(0.652, 0.084), q(-0.21, 0.084)]);
  }
  function addTornFringe(L, T) {
    const X = L.at(-1),
      q = L.at(-2);
    for (const Y of [T - 1, T]) {
      let I = function (C, $) {
        const B = lerpArray(X[Y][0], X[Y + 1][0], C),
          Z = lerpArray(X[Y][1], X[Y + 1][1], C);
        return lerpArray(B, Z, $);
      };
      const V = Y + 11 * T;
      for (let C = 0; C < 8; C++) {
        const $ = (C + 0.479) / 8,
          B = 0.26 + 1.182 * hashNoise(C + V * 3),
          Z = 0.023 + 0.046 * hashNoise(C * 4 + V),
          E = I(max(0, $ - Z), 0.723),
          F = I(min(1, $ + Z), 0.813),
          N = lerpArray(I($, 0.926), lerpArray(q[Y][1], q[Y + 1][1], $), -B);
        N[1] = max(0.002, N[1] + 0.005 * hashNoise(C + V));
        N[3] = E[3];
        N[4] = E[4] - 0.012;
        E[5] = 0.812;
        F[5] = 0.947;
        N[5] = 1.216 + hashNoise(C * 3 + V);
        boxBuilder.polygon([E, N, F]);
        boxBuilder.polygon([E, F, N]);
      }
    }
  }
  const mapBottomPoint = (L, T, X, q) =>
    emitPoint(L, X, T, 0.5 + (L / boxWidth) * 0.924, 0.5 - (T / boxDepth) * 0.935, q);
  boxBuilder.polygon(baseCorners.map(([L, T]) => mapBottomPoint(L, T, 0.001, 0.374)).reverse());
  boxBuilder.polygon(baseCorners.map(([L, T]) => mapBottomPoint(L, T, 0.002, 0.274)));
  for (const L of [-1, 1]) {
    const T = [];
    for (const q of [0, 0.45, 0.937, 1]) {
      const Y = [];
      for (let V = 0; V <= 7; V++) {
        const I = V / 7,
          C = sin(21 * I + q * 3.62),
          $ = (I - 0.5) * (boxWidth - 0.006),
          B = L * ((1 - q) * (boxDepth * 0.5 - 0.004) + (0.003 + 0.0017 * C) * q),
          Z = 0.007 + 0.0015 * C + 0.005 * q * q * I + 0.018 * max(0, I + q - 1.6) ** 2,
          E = 0.73 + 0.15 * C - 0.237 * (abs(I - 0.5) * 2) ** 3 - 0.161 * (1 - q),
          F = mapBottomPoint($, B, Z, E),
          N = mapBottomPoint($, B, Z - 0.0036, 0.44);
        Y.push([F, N]);
      }
      T.push(Y);
    }
    stitchRows(
      boxBuilder,
      T.map((q) => q.map((Y) => Y[0])),
      L < 0,
    );
    if (L < 0 && cornerRands[0][5] < 0.332) {
      const q = [];
      for (let Y = 0; Y <= 7; Y++) {
        const V = [];
        for (let I = 0; I <= 7; I++) {
          const C = I / 7,
            $ = Y / 7,
            B = I === 0 || Y === 7 ? 0.153 * hashNoise(Y * 4 + I) : 0,
            Z = max(0, C + $ - 1.383) ** 2,
            E = sin(C * 14 + $ * 7.338) + 0.751 * cos($ * 21 + C * 6),
            F = sampleFlapSurface(
              T,
              0,
              2.525 + C * 1.635 - $ * 0.481 + B,
              0.224 + $ * 1.333 + 0.331 * C - B,
              0.005 + 0.002 * E + 0.086 * Z,
            );
          F[3] = 0.046 + 0.141 * (C + B);
          F[4] = 0.301 - 0.159 * ($ - B);
          F[5] = (Y === 7 || I === 0 ? 0.563 : 0.946) + 0.069 * E;
          V.push(F);
        }
        q.push(V);
      }
      stitchRows(useBuilder("papers", 13877928, 1), q, true);
    }
    if (L > 0 && cornerRands[0][7] < 0.68)
      for (const [q, Y] of [
        [0.031, 2.273],
        [2.614, 3.291],
      ]) {
        const V = [[], []];
        for (let I = 0; I <= 14; I++) {
          const C = q + (Y * I) / 14;
          for (const $ of [0, 1]) {
            const B = 0.046 + 0.006 * hashNoise(I) - $ * (0.002 + 0.008 * hashNoise(I * 9)),
              Z = sampleFlapSurface(
                T,
                0,
                4.671 + (7 * B * cos(C)) / boxWidth,
                0.981 - (4.126 * B * sin(C)) / boxDepth,
                0.001,
              );
            Z[5] *= 0.506 + 0.261 * hashNoise(13 * I);
            V[$].push(Z);
          }
        }
        stitchRows(boxBuilder, V, true);
      }
    const X = T.at(-1);
    for (let q = 1; q < X.length; q++) addEdgeStrip(X[q - 1], X[q], L < 0);
  }
  for (let L = 0; L < 4; L++) {
    const T = (L + 1) % 4,
      X = cornerRands[L],
      [q, Y] = baseCorners[L],
      [V, I] = baseCorners[T],
      C = Math.hypot(V - q, I - Y),
      $ = (V - q) / C,
      B = (I - Y) / C,
      Z = -B,
      E = $,
      F = insidePoolEdge && L === 1 ? 2.871 : [-0.716, -0.397, 0.278, 0.449, 1.811][floor(X[0] * 5)],
      N = (L % 2 ? boxDepth : boxWidth) * (0.359 + 0.132 * X[1]),
      W = min(0.964, C / 0.56),
      R = min(1 / 0.56, 0.943 / (boxHeight + N)),
      G = 0.013 + (0.974 - W) * X[6],
      _ = 0.011 + (0.969 - R * (boxHeight + N)) * X[9],
      J = X[2] * TWO_PI_RUBBLE,
      k = L % 2 ? 11 : 9,
      y0 = X[3] > 0.491 ? 2 + floor(X[4] * (k - 4)) : -3,
      v0 = Array.from(
        {
          length: 6,
        },
        () => [],
      ),
      c0 = Array.from(
        {
          length: 6,
        },
        () => [],
      );
    for (let p0 = 0; p0 <= k; p0++) {
      const a1 = abs(p0 - y0) === 1,
        U = (a1 ? lerpNum(p0, y0, 0.678) : p0) / k,
        x0 = p0 === 0 ? -1 : p0 === k ? 1 : 0,
        l0 = G + W * U,
        S0 = (k0) => _ + R * k0,
        [u0, Y0, n0] = lerpArray(topCorners[L], topCorners[T], U),
        m0 = sin(PI * U),
        F0 = sin(U * 8.02 + J),
        G0 = max(0, 1 - abs(U - 0.192 - 0.597 * X[12]) * 4.41),
        f1 = 0.022 * G0 + 0.014 * m0 * (1 + F0),
        j1 = Y0 - f1,
        S1 = (Z + x0 * $) * cardThickness,
        g1 = (E + x0 * B) * cardThickness,
        Z1 = 0.184 + 0.086 * sin(U * 15 + J) + 0.064 * X[11],
        o1 = max(0, 1 - abs(U - 0.188 - 0.651 * X[7]) * 4);
      for (const [k0, T0] of [0, 0.131, 0.32, 0.685, 0.952, 1].entries()) {
        const F1 = f1 * T0 * (0.75 + 0.25 * T0) + sin(PI * T0) * m0 * (0.018 * F0 - 0.004),
          e1 = lerpNum(lerpNum(q, V, U), u0, T0) - Z * F1,
          T1 = lerpNum(lerpNum(Y, I, U), n0, T0) - E * F1,
          nt = j1 * T0,
          it = max(0, 1 - T0 / Z1),
          kt = 0.258 * o1 * max(0, 1 - abs(T0 - 0.59) * 1.71),
          mo = (0.997 + 0.077 * F0 - 0.121 * G0 - 0.48 * it - kt) * (k0 === 5 ? 0.687 : 1);
        v0[k0].push([
          emitPoint(e1, nt, T1, l0, S0(T0 * boxHeight), mo),
          emitPoint(e1 - S1, nt, T1 - g1, l0, S0(T0 * boxHeight), mo * (0.716 + 0.374 * T0)),
        ]);
      }
      c0[0].push(v0.at(-1)[p0]);
      const D1 = p0 === y0 ? 0.211 + 0.201 * X[8] : 0.003 + (a1 ? 0.069 : 0.029) * hashNoise(p0 + L * 0.47),
        ot = x0 ? 0.025 + 0.168 * X[x0 > 0 ? 16 : 17] : 0,
        _1 = N * (1 - D1 - ot),
        ho = (U - 0.5) * (0.522 * X[10] - 0.185),
        A2 = x0 || p0 === 1 || p0 === k - 1 ? (U > 0.5 ? X[20] - 0.54 : X[21] - 0.48) : 0;
      let qt = 0,
        Jt = 0,
        N0 = 0;
      for (const [k0, T0] of [0, 0.057, 0.379, 0.708, 0.941, 1].entries()) {
        if (!k0) continue;
        const F1 = max(0, T0 - 0.38);
        let e1 =
          F +
          ho -
          0.118 * F0 +
          0.347 * G0 +
          F1 * (1.17 * (X[13] - 0.58) + A2 * 1.873) +
          (k0 === 5 ? 0.346 * (X[5] - 0.5) : 0);
        const T1 = _1 * (T0 - N0);
        if (j1 + Jt + sin(e1) * T1 < 0.003) e1 = Math.asin((0.003 - j1 - Jt) / T1);
        qt += cos(e1) * T1;
        Jt += sin(e1) * T1;
        N0 = T0;
        const nt = qt - f1,
          it = (U - 0.5) * (0.011 + 0.031 * T0) * T0 + x0 * 0.0024 + (p0 === y0 ? 0.002 * T0 * T0 : 0),
          kt = u0 + Z * nt - $ * it,
          mo = n0 + E * nt - B * it,
          Mn = max(0.003, j1 + Jt),
          zn = (1 + 0.103 * F0 - 0.093 * G0 - 0.168 * o1) * [0, 0.807, 1, 0.928, 0.996, 1.172][k0],
          j2 = cardThickness * (p0 === y0 ? 0.624 : 1),
          R3 = Z * sin(e1) * j2,
          W3 = E * sin(e1) * j2,
          vn = S0(boxHeight + _1 * T0);
        c0[k0].push([
          emitPoint(kt, Mn, mo, l0, vn, 0.851 * zn),
          emitPoint(kt - R3, Mn + cos(e1) * j2, mo - W3, l0, vn, 1.193 * zn),
        ]);
      }
    }
    stitchTopAndBottom(v0);
    stitchTopAndBottom(c0);
    if (y0 > 0) addTornFringe(c0, y0);
    if (L === 1) {
      addLabelDecal(v0, 0, 2.91, 2.14, 3.44, 1.667, [0.349, 0.523, 0.629, 0.703], 0.148);
      if (X[8] > 0.542 || X[4] < 0.061)
        addLabelDecal(c0, 1, 1.36, 1.77, 2.01, 0.993, [0.871, 0.544, 0.977, 0.617], -0.126);
      addTapeStrip(c0, 0.587, k - 1.519, 15120253);
    }
    if (L === 3) {
      const p0 =
        X[11] > 0.759
          ? [0.349, 0.523, 0.629, 0.703]
          : X[11] > 0.348
            ? [0.018, 0.146, 0.271, 0.259]
            : [0.422, 0.361, 0.647, 0.491];
      addLabelDecal(c0, 1, 3.156 + 0.472 * X[10], 1.323, 3.047, 1.178, p0, 0.152);
      if (X[16] < 0.722) addTapeStrip(c0, 1.887, k - 1.038, 14136720);
    }
    if (L === 2 || (L === 0 && X[9] > 0.359)) S(v0, 2.264);
    const V0 = c0.at(-1);
    for (let p0 = 1; p0 <= k; p0++) addEdgeStrip(V0[p0 - 1], V0[p0], false, true);
    for (let p0 = 1; p0 < c0.length; p0++) {
      addEdgeStrip(c0[p0 - 1][0], c0[p0][0], false);
      addEdgeStrip(c0[p0 - 1][k], c0[p0][k], true);
    }
  }
}
function scatterCardboardBoxesAndPlates(kit, useBuilder) {
  const rng = createLitterSampler(kit, 41205);
  addCollapsedCardboardBox(useBuilder, rng, 2.14, -9.87, 0.13, 0.495, 0.39, 0.273);
  addCollapsedCardboardBox(useBuilder, rng, -12.86, -9.38, -0.31, 0.445, 0.311, 0.183);
  addCollapsedCardboardBox(useBuilder, rng, -1.25, 14.46, -0.41, 0.63, 0.36, 0.25);
  addCollapsedCardboardBox(useBuilder, rng, -10.36, 7.94, 0.37, 0.53, 0.44, 0.22);
  addCollapsedCardboardBox(useBuilder, rng, -3.05, 11.68, 0.19, 0.52, 0.33, 0.16);
  addCollapsedCardboardBox(useBuilder, rng, -13.06, 12.83, -0.17, 0.54, 0.39, 0.18);
  addBrokenPlate(useBuilder, rng, 2.37, -9.22, 0.132, 5, 0.141);
  addBrokenPlate(useBuilder, rng, 2.93, -8.79, 0.102, 4, 0.111);
  addBrokenPlate(useBuilder, rng, -12.55, -8.99, 0.127, 6, 0.193);
  addBrokenPlate(useBuilder, rng, -3.46, 6.04, 0.119, 5, 0.162);
  addBrokenPlate(useBuilder, rng, 2.11, -1.13, 0.098, 4, 0.095);
}
function addPlugCable(holder, kit, centerX, centerZ, yaw, scale, cableColor) {
  const pathPoints = [
      [-1.12, -0.42],
      [-0.93, -0.33],
      [-0.73, -0.12],
      [-0.36, 0.018],
      [-0.13, 0.175],
      [0.28, 0.19],
      [0.4, 0.042],
      [0.35, -0.18],
      [0.05, -0.27],
      [-0.205, -0.29],
      [-0.31, -0.2],
      [-0.37, -0.01, 0.018],
      [-0.265, 0.128],
      [-0.045, 0.22, 0.021],
      [0.255, 0.16],
      [0.376, 0.06, 0.021],
      [0.369, -0.085, 0.024],
      [0.131, -0.19],
      [-0.16, -0.15],
      [-0.236, -0.04],
      [-0.197, 0.205, 0.021],
      [0.177, 0.367],
      [0.72, 0.389],
      [1.01, 0.24],
      [1.098, -0.098],
      [1.282, -0.376],
    ],
    mapper = createLocalFrameMapper(centerX, 0, centerZ, yaw),
    curvePoints = pathPoints.map(([y, M, z = 0.0057]) => new Vector3(...mapper(y * scale, z, M * scale))),
    curve = new CatmullRomCurve3(curvePoints),
    tubeGeom = new TubeGeometry(curve, 125, 0.0061, 7),
    cableMesh = new Mesh(tubeGeom, kit.mat("plastic", cableColor));
  cableMesh.userData.noBake = true;
  holder.add(cableMesh);
  const startPoint = curvePoints[0],
    startDir = curvePoints[1].clone().sub(startPoint).normalize().negate(),
    atStart = (y, M = 0.017, z = 0) => [
      startPoint.x + startDir.x * y + z * startDir.z,
      M,
      startPoint.z + startDir.z * y - z * startDir.x,
    ];
  function addRod(y, M, z, v, A = 8, j = "plastic") {
    kit.rod(holder, j, y, M, z, v, A).userData.noBake = true;
  }
  addRod(3814444, atStart(-0.015, 0.0056), atStart(0.027), 0.008);
  for (let y = 0; y < 5; y++)
    addRod(
      3288103,
      atStart(0.006 + y * 0.004, 0.011 + y * 0.001),
      atStart(0.009 + y * 0.004, 0.012 + y * 0.001),
      0.01,
    );
  addRod(3616810, atStart(0.025), atStart(0.069), 0.017, 12);
  addRod(6640961, atStart(0.063), atStart(0.068), 0.018, 12);
  for (const y of [-0.0095, 0.0095])
    addRod(11707768, atStart(0.068, 0.017, y), atStart(0.088, 0.017, y), 0.0025, 6, "metal");
  const endPoint = curvePoints.at(-1),
    endDir = endPoint.clone().sub(curvePoints.at(-2)).normalize(),
    atEnd = (y, M) => [endPoint.x + endDir.x * y, M, endPoint.z + endDir.z * y];
  addRod(3616810, atEnd(-0.018, 0.006), atEnd(0.018, 0.021), 0.009);
  addRod(5064256, atEnd(0.015, 0.021), atEnd(0.071, 0.021), 0.021, 12);
  addRod(9338211, atEnd(0.063, 0.021), atEnd(0.069, 0.021), 0.022, 12);
  addRod(1578259, atEnd(0.071, 0.021), atEnd(0.072, 0.021), 0.017, 12);
}
function addTornPaperScrap(useBuilder, altitudeFn, rng, centerX, centerZ, yaw, size, inPoolVariant = false) {
  const palette = inPoolVariant
      ? [9200695, 9856055, 7753780, 12162906, 6574647, 12094273, 7762496]
      : [9597508, 11892790, 10851169, 11176272, 8348216, 7628859, 6770989, 9539659, 6707007],
    builder = useBuilder("paper", rng.pick(palette), 2),
    width = size * rng.range(0.154, 0.36),
    bump = size * rng.range(0.034, inPoolVariant ? 0.09 : 0.27),
    skew = width * rng.range(-0.69, 0.64),
    foldPhase = rng.range(0, TWO_PI_RUBBLE),
    uvU = rng.rand(),
    uvV = rng.rand(),
    lift = inPoolVariant ? -3e-4 : 0.001,
    mapper = createLocalFrameMapper(centerX, 0, centerZ, yaw),
    addVertex = (z, v, A, j) => {
      const [S, , D] = mapper((z - 0.5) * size, 0, v * width + z * z * skew);
      return builder.vertex([S, altitudeFn(S, D) + lift + bump * A, D, uvU + z * size, uvV - v * width, j]);
    },
    g = addVertex(1, 0, rng.range(0.13, 1.14), 0.89),
    y = addVertex(0, 0, 0, 0.62),
    M = addVertex(0.45, 0, 0, 0.68);
  for (const z of [-1, 1]) {
    const v = addVertex(rng.range(0.14, 0.36), z * rng.range(0.56, 1), 0.6 + 0.47 * z * sin(foldPhase), 0.95),
      A = addVertex(rng.range(0.54, 0.77), z * rng.range(0.59, 0.93), 0.51 + 0.5 * z * cos(foldPhase), 0.86);
    if (z < 0) builder.index.push(y, M, v, v, M, A, M, g, A);
    else builder.index.push(y, v, M, v, A, M, M, A, g);
  }
  if (size > 0.088) {
    const z = addVertex(-0.17, 0.23, 0.09, 0.7),
      v = addVertex(0.097, -0.19, 0.156, 0.98);
    builder.index.push(y, v, z);
  }
}
function scatterTornPaperScraps(kit, useBuilder, moundHeightAt) {
  const rng = createLitterSampler(kit, 2261);
  for (const [d, u, x, l, a] of [
    [-13.12, 7.53, 3.54, 0.51, 225],
    [-13.84, 7.15, 0.85, 1.34, 67],
    [-11.11, 7.31, 0.79, 2.24, 109],
    [-10.09, 6.83, 1.81, 1.46, 64],
    [-13.55, -1.92, 1.37, 3.32, 68],
    [-11.12, -1.69, 1.15, 3.06, 82],
    [-10.26, -2.16, 1.83, 0.64, 83],
    [-4.6, 7.37, 2.08, 0.64, 48],
    [-2.15, 8.29, 0.88, 2.14, 54],
    [-5.62, 3.82, 1.98, 0.49, 71],
    [-6.94, 1.39, 3.86, 0.51, 72],
    [-5.81, -3.16, 3.82, 0.74, 71],
    [-8.25, -4.88, 1.55, 1.1, 53],
    [-9.36, 4.36, 1.79, 1.08, 58],
    [-2.18, -1.14, 1.04, 2.73, 57],
    [-12.22, 15.92, 3.62, 0.73, 46],
    [-13.75, -12.16, 0.81, 4.66, 68],
    [-1.17, 4.93, 0.79, 2.11, 29],
    [0.16, -5.64, 1.64, 0.52, 35],
    [-5.3, 14.89, 6.22, 3.41, 59],
    [-7.38, 7.21, 6.6, 7.35, 84],
  ])
    for (let n = 0; n < a; n++) {
      const e = d + rng.scatter() * x,
        s = u + rng.scatter() * l;
      if (!(
        isBlockedByStructure(e, s, 0.106) ||
        d < -11.5 != e < -11.5 ||
        (s < -5.88 && isInsidePoolBasin(e, s))
      ))
        addTornPaperScrap(
          useBuilder,
          moundHeightAt,
          rng,
          e,
          s,
          rng.range(0, TWO_PI_RUBBLE),
          rng.range(0.03, 0.138),
        );
    }
}
function scatterPoolBottomLitter(holder, kit) {
  const rng = createLitterSampler(kit, 5071),
    noAltitude = () => 0,
    { use: useBuilder, finish: finishBuilder } = createDebrisBatcher(holder, kit, () => POOL_DEEP_FLOOR_Y);
  for (const [l, a, n, e, s, c] of [
    [-11.18, -7.59, 1.73, 0.65, 1.72, 44],
    [-11.04, -10.65, 1.85, 0.78, 1.21, 56],
    [-10.49, -11.68, 1.21, 0.87, -0.25, 41],
    [-8.09, -12.22, 1.55, 0.59, 0.08, 41],
    [-4.32, -12.18, 1.66, 0.47, -0.15, 39],
    [-2.58, -11.79, 1.61, 0.71, 0.65, 52],
    [-1.94, -10.36, 1.38, 0.33, 1.67, 28],
    [-1.88, -8.19, 1.36, 0.63, 1.37, 48],
    [-2.49, -6.29, 1.22, 0.55, 0.13, 38],
    [-3.73, -6.11, 0.86, 0.27, 0.12, 32],
    [-5.68, -6.05, 1.14, 0.36, 0.19, 21],
    [-8.87, -6.22, 1.22, 0.38, 0.16, 39],
    [-10.39, -6.24, 1.42, 0.77, -0.27, 46],
    [-9.32, -8.17, 0.8, 0.44, -0.64, 14],
    [-3.35, -8.72, 0.66, 0.29, 1.05, 13],
    [-5.46, -10.81, 0.59, 0.22, -0.13, 11],
    [-7.34, -7.16, 0.34, 0.14, -0.38, 9],
  ]) {
    const cosYaw = cos(s),
      sinYaw = sin(s);
    addGroundLitterPatch(useBuilder, rng, l, a, n, e, s, "leaves", 0, true);
    if (c > 36)
      addGroundLitterPatch(
        useBuilder,
        rng,
        l + rng.scatter() * 0.42,
        a + rng.scatter() * 0.73,
        n * 0.63,
        e * 0.76,
        s + rng.range(-0.52, 0.62),
        "squalor",
        1,
        true,
      );
    for (let b = 0; b < c; b++) {
      const h = rng.scatter() * n * 2.35,
        m = rng.scatter() * e * 2.47,
        w = l + cosYaw * h + sinYaw * m,
        g = a - sinYaw * h + cosYaw * m;
      if (!(abs(w + 6.5) > 4.91 || g < -12.4 || g > -6.03))
        addTornPaperScrap(
          useBuilder,
          noAltitude,
          rng,
          w,
          g,
          rng.range(0, TWO_PI_RUBBLE),
          rng.range(0.034, 0.12),
          true,
        );
    }
  }
  for (const [l, a, n, e, s] of [
    [-2.31, -8.25, 0.148, -0.46, 2],
    [-2.21, -8.16, 0.061, 0.14, 4],
    [-3.92, -6.46, 0.124, 0.85, 3],
    [-10.76, -7.35, 0.177, -0.15, 1],
    [-9.03, -6.28, 0.074, -0.57, 5],
    [-10.29, -10.88, 0.123, -0.53, 0],
    [-6.92, -11.86, 0.107, 0.52, 0],
    [-8.33, -9.6, 0.063, 0.87, 3],
    [-9.44, -7.13, 0.089, 2.62, 4],
    [-2.54, -11.51, 0.121, 0.46, 1],
    [-5.03, -10.1, 0.109, 0.44, 2],
  ])
    addCrumpledPaperSheet(useBuilder, noAltitude, rng, l, a, n, n * rng.range(0.73, 1.41), e, s, true);
  addWoodSplinter(useBuilder, noAltitude, rng, -3.61, -11.49, 0.62, 0.053, 0.71, 0.009);
  addWoodSplinter(useBuilder, noAltitude, rng, -9.97, -6.44, 0.72, 0.066, -0.49, 0.008);
  addWoodSplinter(useBuilder, noAltitude, rng, -8.61, -6.74, 0.44, 0.037, -0.42, 0.006);
  addCrumpledCloth(useBuilder, noAltitude, rng, -3.18, -8.19, 0.329, 0.617, -1.27, 0, 11907998, 17, 20, 0.35);
  finishBuilder();
  const raisedBatcher = createDebrisBatcher(holder, kit, () => POOL_DEEP_FLOOR_Y - 0.035);
  for (const [l, a, n, e] of [
    [-9.51, -6.63, -1.39, 3],
    [-2.54, -9.23, 1.14, 0],
    [-6.89, -11.92, -0.33, 1],
    [-2.44, -7.17, 0.47, 1],
  ])
    addCrushedCan(raisedBatcher.use, rng, l, a, n, e, true, rng.range(0.08, 0.47));
  addDiscardedBottle(raisedBatcher.use, rng, -4.92, -6.61, 0.97, 2, true, false);
  addDiscardedBottle(raisedBatcher.use, rng, -10.23, -7.34, -1.26, 1, true, false);
  addDiscardedBottle(raisedBatcher.use, rng, -2.93, -10.57, 0.14, 3, true, false);
  addPaperCup(raisedBatcher.use, rng, -9.41, -8.51, 0.21, false, 6571827);
  addPaperCup(raisedBatcher.use, rng, -5.51, -10.38, 0.69, false, 7430734);
  raisedBatcher.finish();
}
function scatterPoolStairLitter(kit, useBuilder) {
  const rng = createLitterSampler(kit, 1669),
    noAltitude = () => 0;
  for (let stepRow = 0; stepRow < 6; stepRow++) {
    const rowZ = 12.5 - 0.34 * (stepRow + 0.5);
    for (const side of [-1, 1]) {
      const sideX = -6.5 + side * rng.range(2.06, 2.43);
      addGroundLitterPatch(useBuilder, rng, sideX, rowZ, 0.71, 0.34, 0, "grit");
      if (stepRow !== 3 || side === 1)
        addGroundLitterPatch(
          useBuilder,
          rng,
          sideX,
          rowZ,
          0.48,
          0.29,
          0,
          rng.pick(["leaves", "sweepings", "squalor"]),
          1,
        );
      for (let a = 0; a < 7; a++) {
        const n = sideX + rng.scatter() * 0.46,
          e = rowZ + rng.range(-0.063, 0.073);
        if (!(abs(n + 6.5) > 2.51)) {
          if (rng.rand() < 0.5)
            addRubbleChunk(useBuilder, noAltitude, rng, n, e, rng.pick(["flake", "gravel", "tile"]));
          else
            addTornPaperScrap(
              useBuilder,
              noAltitude,
              rng,
              n,
              e,
              rng.range(0, TWO_PI_RUBBLE),
              rng.range(0.036, 0.105),
            );
        }
      }
    }
  }
  addCrushedCan(useBuilder, rng, -8.54, 11.31, 0.09, 1, true, 0.62);
  addCrumpledPaperSheet(useBuilder, noAltitude, rng, -4.87, 10.96, 0.122, 0.136, -0.17, 1, true);
  addCrumpledPaperSheet(useBuilder, noAltitude, rng, -8.73, 12.33, 0.16, 0.193, -0.16, 4, true);
}
function addCrumpledCloth(
  useBuilder,
  altitudeFn,
  rng,
  centerX,
  centerZ,
  width,
  height,
  yaw,
  garmentType,
  tint,
  gridW,
  gridH,
  heightScale = 1,
) {
  const isFilm = garmentType === 0,
    isShirt = garmentType === 1,
    isCloth = garmentType === 2,
    isTrousers = garmentType === 3,
    builder = useBuilder(isFilm ? "film" : "rags", tint),
    cosYaw = cos(yaw),
    sinYaw = sin(yaw),
    phaseA = rng.range(0, TWO_PI_RUBBLE),
    phaseB = rng.range(0, TWO_PI_RUBBLE),
    mirror = rng.pick([-1, 1]),
    shear = rng.range(-0.29, 0.29),
    waveFreq = rng.range(1.68, 3.8) * TWO_PI_RUBBLE,
    relief = isFilm ? rng.range(0.178, 0.239) : isShirt ? 0.142 : isTrousers ? 0.125 : 0.122,
    lift = min(width, height) * relief * heightScale,
    holePos = rng.range(0.2, 0.48),
    holeSide = rng.pick([-1, 1]),
    cutoffRow = Math.round(0.72 * gridH);
  function cellExists(I, C) {
    if (I < 0 || C < 0 || I >= gridW || C >= gridH) return false;
    const $ = (I + 0.5) / gridW - 0.5,
      B = (C + 0.5) / gridH;
    if (isFilm) {
      if (C >= cutoffRow || (B < 0.068 && abs($) > 0.455)) return false;
    } else if (isShirt) {
      if (
        (B < 0.59 && abs($) > 0.337) ||
        (B > 0.59 && B < 0.65 && abs($) > 0.448) ||
        (B > 0.843 && abs($) > 0.44 - (B - 0.843) * 0.72) ||
        (B > 0.851 && $ * $ + ((B - 1) * 0.86) ** 2 < 0.0144)
      )
        return false;
    } else if (isTrousers) {
      if (
        (B < 0.673 && abs($) < 0.029 + 0.083 * (0.674 - B)) ||
        (B < 0.77 && abs($) > 0.482 - (0.77 - B) * 0.048) ||
        (abs(B - 0.381) < 0.023 && abs($ - holeSide * 0.263) < 0.085)
      )
        return false;
    } else if (isCloth && abs(B - holePos) < 0.043 && abs($ - holeSide * 0.417) < 0.059) return false;
    return true;
  }
  function edgeDistance(I, C) {
    for (let $ = 0; $ < 4; $++)
      for (let B = -$; B <= $ + 1; B++)
        if (
          !cellExists(I + B - 1, C - $ - 1) ||
          !cellExists(I + B - 1, C + $) ||
          !cellExists(I - $ - 1, C + B - 1) ||
          !cellExists(I + $, C + B - 1)
        )
          return $;
    return 4;
  }
  const gridPoints = [];
  for (let I = 0; I <= gridH; I++)
    for (let C = 0; C <= gridW; C++) {
      const $ = C / gridW,
        B = I / gridH,
        Z = $ - 0.5,
        E = B - 0.5,
        F = edgeDistance(C, I),
        N = F === 0,
        W = 0.5 + 0.5 * cos(B * 5.3 + phaseA),
        R = sin(B * 5.94 + phaseB + Z * 1.67),
        G = cos($ * 5.2 + B * 3.1 + phaseB),
        _ = waveFreq * (Z + 0.049 * R + 0.066 * E) + 0.84 * sin(4 * E + phaseB) - phaseA,
        J = sin(_),
        k = max(0, J * 0.57 + 0.43),
        y0 = sin(29 * B + 16 * $ + 1.85 * G + phaseA) * cos(16 * $ - 8 * B + phaseB),
        v0 = max(0, 1.08 - 3.1 * Z ** 2 - 2.37 * E ** 2),
        c0 = Z * mirror + E,
        V0 = max(0, c0 - 0.519),
        p0 = max(0, 0.35 - c0 - 0.9),
        a1 = min(0.194, V0 * V0 * 1.28);
      let U = (0.92 - 0.24 * W) * Z + 0.12 * R + 0.031 * cos(_) + shear * E + 0.11 * G * E,
        x0 = -E + 0.086 * G + 0.07 * R * Z;
      U -= mirror * (0.88 * a1 - 0.48 * p0);
      x0 += 0.41 * a1 - 0.29 * p0;
      let l0 = 0.45 * k ** 1.3 * (0.57 + 0.65 * W) + 0.14 * y0 + 0.22 * G * R;
      l0 += 0.56 * max(0, sin(V0 * 7.04)) + 0.57 * p0;
      if (isFilm) {
        U = (0.873 - 0.123 * W) * Z + 0.068 * R + 0.005 * cos(_) + shear * 0.67 * E + 0.041 * G * E;
        U -= mirror * (0.25 * a1 - 0.12 * p0);
        x0 =
          -E +
          0.031 * G +
          0.017 * R * Z +
          0.056 * (I / cutoffRow) ** 5 * (1 - 4 * Z * Z) +
          0.11 * a1 -
          0.074 * p0;
        l0 =
          0.31 * v0 +
          0.113 * R * G +
          0.038 * y0 +
          0.263 * k ** 1.25 * (0.72 + 0.35 * W) +
          0.22 * max(0, sin(V0 * 7.04)) +
          0.23 * p0;
      }
      if (isShirt) {
        const o1 = max(0, abs(Z) - 0.283);
        x0 += o1 * (0.86 + 0.44 * cos(6 * B + phaseB));
        U -= o1 * Z * 1.04;
        l0 += 0.12 * v0 + 1.93 * o1;
      }
      if (isTrousers) {
        const o1 = max(0, 0.64 - B);
        U += o1 * (0.27 * sin(B * 7 + phaseB) + 0.23 * Math.sign(Z));
        x0 += 0.22 * o1 * cos(5 * Z + phaseB);
        l0 += 0.29 * max(0, 1 - abs(abs(Z) - 0.238) * 4.3);
      }
      if (isCloth) {
        U += 0.18 * E * sin(B * 5.39 + phaseB);
        l0 += 0.14 * v0;
      }
      const S0 = isFilm ? 0.034 : 0.109;
      U += rng.range(-S0, S0) / gridW;
      x0 += rng.range(-S0, S0) / gridH;
      const u0 = width * U,
        Y0 = height * x0,
        n0 = centerX + cosYaw * u0 + sinYaw * Y0,
        m0 = centerZ - sinYaw * u0 + cosYaw * Y0,
        F0 = altitudeFn(n0, m0),
        G0 = min(1, isFilm ? 0.022 + F * 0.244 : 0.073 + F * 0.422),
        f1 = lift * G0 * min(1.17, max(0, l0 + rng.range(-S0, S0) * 0.48 - 0.046)),
        j1 = F0 + (isFilm ? 93e-5 : 0.0017) + f1,
        S1 = isFilm
          ? 0.43 + 0.56 * min(1, (f1 / lift) * 2.35) + 0.12 * k + 0.073 * y0
          : max(0.27, 0.73 + 0.54 * min(1.14, (f1 / lift) * 1.63) + 0.079 * y0 + (N ? -0.085 : 0.06)),
        g1 = ((garmentType % 2) + 0.015 + 0.97 * $) * 0.5,
        Z1 = (1 - floor(garmentType / 2) + 0.015 + 0.97 * B) * 0.5;
      gridPoints.push({
        p: [n0, j1, m0, g1, Z1, S1],
        base: F0,
        id: -1,
      });
    }
  if (isFilm)
    for (const I of [-1, 1]) {
      const C = (N) => gridPoints[cutoffRow * (gridW + 1) + (I > 0 ? N : gridW - N)].p,
        $ = C(Math.round(gridW * 0.73)),
        B = C(gridW - 1),
        Z = abs(cosYaw * (B[0] - $[0]) - sinYaw * (B[2] - $[2])),
        E = height * (0.23 + 0.028 * cos(phaseB + I));
      let F;
      for (let N = 0; N <= 16; N++) {
        const W = [],
          R = N / 16,
          G = sin(R * PI),
          _ = 0.5 - 0.5 * cos(R * PI),
          J = sin(5 * R + phaseA + I);
        for (let k = 0; k <= 4; k++) {
          const y0 = k / 4,
            v0 = y0 - 0.5,
            c0 = min(width * 0.112, Z * 0.51) * (0.82 + 0.18 * cos(TWO_PI_RUBBLE * R + phaseB)) * v0,
            V0 = sin(v0 * 7 + 4 * R + phaseB),
            p0 = G * (width * 0.083 * sin(phaseB + I) + Z * 0.071 * cos(5 * R + phaseA)) + c0 * cos(PI * R),
            a1 = -G * (E - I * c0) + 0.002,
            U = $[0] + (B[0] - $[0]) * _ + cosYaw * p0 + sinYaw * a1,
            x0 = $[2] + (B[2] - $[2]) * _ - sinYaw * p0 + cosYaw * a1,
            l0 = 0.141 + 0.076 * J + 0.091 * v0 * J + 0.032 * V0 + 0.043 * cos(10 * R + phaseA),
            S0 = altitudeFn(U, x0) + 86e-5 + lift * G * max(0, l0),
            u0 = 0.49 + 0.46 * min(1, G * max(0, l0) * 6.7) + 0.09 * V0;
          W.push(builder.vertex([U, S0, x0, 0.25 + I * 0.159 + v0 * 0.067, 0.844 + R * 0.139, u0]));
        }
        if (F) builder.link(F, W);
        F = W;
      }
    }
  function getVertexId(I) {
    if (gridPoints[I].id < 0) gridPoints[I].id = builder.vertex(gridPoints[I].p);
    return gridPoints[I].id;
  }
  function addSkirt(I, C) {
    const $ = gridPoints[I],
      B = gridPoints[C];
    function Z(N, W) {
      const [R, G, _, J, k, y0] = N.p,
        v0 = G - N.base,
        c0 = isFilm ? 0.012 : 0.009,
        V0 = R + (centerX - R) * c0,
        p0 = _ + (centerZ - _) * c0;
      return [
        V0,
        isFilm ? altitudeFn(V0, p0) - 1e-4 : G - v0 * 0.94,
        p0,
        J + 0.31 * (k - W.p[4]),
        k + 0.31 * (W.p[3] - J),
        y0 * 0.6,
      ];
    }
    const E = Z($, B),
      F = Z(B, $);
    F[3] = B.p[3] + E[3] - $.p[3];
    F[4] = B.p[4] + E[4] - $.p[4];
    builder.polygon([$.p, E, F, B.p]);
    if (isCloth && rng.rand() < 0.68) {
      const N = $.p[0],
        W = $.p[2],
        R = (N - centerX) * rng.range(0.03, 0.092),
        G = (W - centerZ) * rng.range(0.03, 0.109),
        _ = [N + R, altitudeFn(N + R, W + G) + 74e-5, W + G, E[3] + 0.002, E[4] + 0.017, 0.61];
      builder.polygon([$.p, E, _]);
    }
  }
  for (let I = 0; I < gridH; I++)
    for (let C = 0; C < gridW; C++) {
      if (!cellExists(C, I)) continue;
      const $ = C + I * (gridW + 1),
        B = $ + gridW + 1,
        Z = getVertexId($),
        E = getVertexId($ + 1),
        F = getVertexId(B),
        N = getVertexId(B + 1);
      if ((I + C) % 2) builder.index.push(Z, E, N, N, F, Z);
      else builder.index.push(Z, E, F, E, N, F);
      if (!cellExists(C, I - 1)) addSkirt($, $ + 1);
      if (!cellExists(C + 1, I)) addSkirt($ + 1, B + 1);
      if (!cellExists(C, I + 1)) addSkirt(B + 1, B);
      if (!cellExists(C - 1, I)) addSkirt(B, $);
    }
}
function scatterCrumpledCloths(kit, useBuilder, moundHeightAt) {
  const rng = createLitterSampler(kit, 1684);
  for (const clothParams of [
    [-8.04, 7.85, 0.518, 0.708, -1.32, 0, 16776438, 26, 28, 1.04],
    [-10.64, 2.1, 0.624, 1.131, 0.47, 2, 15985623, 24, 31, 1.16],
    [-4.78, 8.86, 0.68, 0.776, -0.51, 1, 13424612, 26, 25, 1.35],
    [-3.15, 3.38, 0.483, 0.957, -1.19, 3, 14340031, 20, 29, 1.09],
    [-10.67, -2.62, 0.31, 0.422, -0.84, 0, 14934475, 16, 19, 0.72],
    [-3.71, -4.71, 0.518, 0.773, -0.78, 2, 12038030, 18, 23, 0.71],
    [-8.17, -1.09, 0.472, 0.616, 0.78, 1, 12627352, 20, 22, 0.86],
    [-10.74, 9.19, 0.413, 0.493, 1.31, 0, 15328203, 18, 19, 0.86],
    [-2.27, 11.31, 0.282, 0.566, -0.56, 2, 12433317, 14, 20, 0.89],
    [-12.18, 16.19, 0.52, 0.814, -1.31, 3, 10992317, 20, 26, 0.76],
    [-11.48, 15.92, 0.441, 0.683, 0.69, 1, 13153451, 20, 19, 1.2],
    [-13.84, -7.76, 0.428, 0.713, 0.15, 2, 15254949, 14, 20, 0.87],
    [-13.57, 13.43, 0.364, 0.514, -1.19, 0, 11711385, 18, 19, 0.73],
    [-2.63, 13.79, 0.402, 0.603, -0.34, 0, 16116695, 22, 22, 0.92],
    [-2.62, 14.57, 0.428, 0.668, -0.39, 1, 11906710, 18, 23, 1.19],
    [1.73, 5.99, 0.336, 0.531, 1.07, 0, 14802896, 16, 21, 1.08],
    [1.77, -4.46, 0.382, 0.51, -1.07, 2, 14405036, 16, 18, 0.83],
    [3.84, 1.32, 0.414, 0.8, 1.37, 3, 12102550, 18, 25, 0.75],
    [4.67, -11.02, 0.531, 0.644, -0.62, 1, 11778732, 17, 19, 1.17],
    [-1.04, -6.76, 0.272, 0.476, 0.39, 0, 11258028, 17, 19, 0.56],
    [-10.58, -14.16, 0.518, 0.821, 1.31, 2, 10203043, 16, 22, 0.68],
    [-3.11, -16.71, 0.328, 0.476, -0.79, 0, 14144702, 16, 16, 0.91],
    [7.03, 7.95, 0.329, 0.461, -1.45, 0, 13945261, 14, 14, 0.62],
  ])
    addCrumpledCloth(useBuilder, moundHeightAt, rng, ...clothParams);
}
function addPaperCup(useBuilder, rng, centerX, centerZ, yaw, upright, bandColor) {
  const cupLength = rng.range(0.088, 0.117),
    segments = 14,
    baseRadius = 0.026,
    rimRadius = 0.041,
    taperAngle = upright ? 0 : Math.atan((rimRadius - baseRadius) / cupLength),
    cosTaper = cos(taperAngle),
    sinTaper = sin(taperAngle),
    mapper = createLocalFrameMapper(
      centerX,
      upright ? 0 : baseRadius * cosTaper - 45e-5,
      centerZ,
      yaw,
      !upright,
    ),
    taperedMapper = (y, M, z) => mapper(cosTaper * y - sinTaper * M, sinTaper * y + cosTaper * M, z),
    paperBuilder = useBuilder("paper", 15985627, 1),
    radiusAt = (y) => baseRadius + 0.001 + (rimRadius - baseRadius - 0.003) * y,
    bandBuilder = useBuilder("matte", bandColor, 1),
    profile = [
      [0, baseRadius, 0.59],
      [0.044, baseRadius, 0.72],
      [0.065, radiusAt(0.065), 0.77],
      [0.3, radiusAt(0.3), 0.87],
      [0.326, radiusAt(0.326), 0.97],
      [0.35, radiusAt(0.35), 0.86],
      [0.686, radiusAt(0.686), 1],
      [0.706, radiusAt(0.706), 0.86],
      [0.728, radiusAt(0.728), 0.92],
      [0.949, rimRadius - 0.002, 0.96],
      [0.963, rimRadius, 0.86],
      [1, rimRadius, 0.97],
      [1.013, rimRadius - 0.001, 0.84],
      [1, rimRadius - 0.003, 0.9],
      [0.955, rimRadius - 0.0035, 0.84],
      [0.33, 0.028, 0.53],
      [0.053, baseRadius - 0.002, 0.25],
    ];
  for (let y = 0; y < profile.length - 1; y++) {
    const [M, z, v] = profile[y],
      [A, j, S] = profile[y + 1];
    addRevolvedSurface(
      y === 3 || y === 5 || y === 7 ? bandBuilder : paperBuilder,
      taperedMapper,
      segments,
      [
        [M * cupLength, z, 0, v],
        [A * cupLength, j, 1, S],
      ],
      [0, M * cupLength, 0.19, (A - M) * cupLength],
    );
  }
  addEllipseCapPolygon(paperBuilder, taperedMapper, 0.003, baseRadius * 0.99, segments, false, 0, 0, 1, 0.62);
  addEllipseCapPolygon(
    useBuilder("dirt", 9466961, 1),
    taperedMapper,
    cupLength * 0.054,
    baseRadius - 0.0019,
    segments,
    true,
    0,
    0,
    1,
    0.49,
  );
}
function addSandalPair(useBuilder, rng, centerX, centerZ, yaw) {
  const mapper = createLocalFrameMapper(centerX, 0, centerZ, yaw),
    soleBuilder = useBuilder("paper", 15261646, 1),
    segments = 24,
    halfLength = 0.115,
    halfWidth = 0.088,
    archAmount = rng.range(0.46, 0.93),
    softPow = (b) => Math.sign(b) * abs(b) ** 0.41;
  for (const b of [-1, 1]) {
    soleBuilder.tint.setHex(15261646);
    const h = b === 1 ? 0.86 : 1,
      m = rng.rand(),
      w = rng.rand(),
      g = [];
    let y;
    const M = [
      [0.019, 0, 0.37],
      [0.015, 0.006, 0.56],
      [0.009, 0.03, 0.87],
      [0.008, 0.036, 0.81],
      [-0.001, 0.036, 0.76],
      [-0.001, 0.04, 0.96],
      [0.011, 0.04, 0.92],
      [0.012, 0.035, 0.68],
      [0.02, 0.007, 0.57],
      [0.023, 0.004, 0.59],
    ];
    for (const [v, [A, j, S]] of M.entries()) {
      const D = [];
      for (let P = 0; P < segments; P++) {
        const L = (TWO_PI_RUBBLE * (P + 0.5)) / segments,
          T = (halfLength - A) * softPow(cos(L)),
          X = -(halfWidth - A) * softPow(sin(L)),
          q = j * (h + archAmount * T * 6 * max(0, (-X * b) / halfWidth) * 0.61),
          Y = max(0, q + sin(L * 7 + b) * j * 0.09),
          V = X + b * (halfWidth + 0.001),
          I = 0.74 + 0.24 * cos(L * 3 + b),
          C = [...mapper(T, Y, V), w + (P / segments) * 0.56, m + v * 0.011, S * I];
        D.push(soleBuilder.vertex(C));
        if (v === M.length - 1) g.push([...mapper(T, 0.0045, V), w + T, m - X, 0.52]);
      }
      D.push(D[0]);
      if (y) soleBuilder.link(y, D);
      y = D;
    }
    soleBuilder.polygon(g);
    const z = useBuilder("paper", b === 1 ? 13941142 : 10642492, 1);
    for (let v = 0; v < 17; v++) {
      const A = rng.range(-0.061, 0.059),
        j = rng.range(-0.038, 0.041),
        S = 0.0049 + rng.range(0, 0.0013),
        D = 0.001 + 0.023 * rng.rand() ** 2.5,
        P = createChunkOutline(rng, 7, false);
      z.polygon(
        P.map(([L, T]) => [
          ...mapper(A + L * D, S, j + b * (halfWidth + 0.001) + T * D),
          w + L * 0.071,
          m + T * 0.064,
          rng.range(0.42, 0.86),
        ]),
      );
    }
  }
  soleBuilder.tint.setHex(15261646);
  soleBuilder.polygon(
    [
      [-0.064, -0.005],
      [-0.064, 0.005],
      [0.064, 0.005],
      [0.064, -0.005],
    ].map(([b, h]) => [...mapper(b, 0.038, h), b, h, 0.71]),
  );
  const strapBuilder = useBuilder("plastic", 13615785, 1),
    strapMapper = createLocalFrameMapper(...mapper(0.163, 0, -0.013), yaw + 1.12);
  function addStrapQuad(b, h, m, w, g, y, M, z) {
    strapBuilder.polygon(
      [
        [b, g, m - M],
        [b, g, m + M],
        [h, y, w + z],
        [h, y, w - z],
      ].map(([v, A, j]) => [...strapMapper(v, A, j), v, j, 0.82]),
    );
  }
  addStrapQuad(-0.083, 0.014, 0, 0, 0.001, 0.005, 0.006, 0.0044);
  addStrapQuad(0.014, 0.032, 0, 0, 0.005, 0.007, 0.0044, 0.011);
  for (const b of [-0.008, 0, 0.008])
    addStrapQuad(0.032, b < 0 ? 0.045 : 0.066, b, b, 0.007, 8e-4, 0.0029, 0.0013);
}
function scatterSandalsAndCups(kit, useBuilder) {
  const rng = createLitterSampler(kit, 781785);
  for (const [f, d, u] of [
    [-3.34, 14.18, 1.06],
    [-10.03, 7.53, -0.42],
    [-8.26, -0.33, 1.38],
    [1.95, 5.51, -0.66],
  ]) {
    addSandalPair(useBuilder, rng, f, d, u);
    addGroundLitterPatch(useBuilder, rng, f, d, 0.64, 0.78, u, "mud");
  }
  for (const [f, d, u, x, l] of [
    [-3.78, 14.14, -0.27, false, 8471863],
    [-3.29, 13.95, 0.15, true, 9716783],
    [-2.56, 13.41, 0.63, false, 6767163],
    [-9.65, 7.61, -1.23, false, 6714198],
    [-8.14, -0.69, 0.67, false, 8475705],
    [1.66, 5.13, -0.39, false, 6440499],
    [1.59, 5.34, 0.73, true, 4875359],
    [-2.63, -3.41, -0.38, false, 6579813],
  ])
    addPaperCup(useBuilder, rng, f, d, u, x, l);
}
function createLitterPlacer(holder, kit, altitude, seed = 1829) {
  const { use: useBuilder, finish: finishBuilders } = createDebrisBatcher(holder, kit, () => altitude),
    rng = createLitterSampler(kit, seed),
    noAltitude = () => 0;
  return {
    can: (a, n, e, s, c = true, i = 0) => addCrushedCan(useBuilder, rng, a, n, e, s, c, i),
    sheet: (a, n, e, s, c, i, p = false) =>
      addCrumpledPaperSheet(useBuilder, noAltitude, rng, a, n, e, s, c, i, p),
    sack: (a, n, e, s, c) => addPlasticSack(useBuilder, rng, a, n, e, s, c),
    bottle: (a, n, e, s, c = true, i = false) => addDiscardedBottle(useBuilder, rng, a, n, e, s, c, i),
    finish: finishBuilders,
  };
}
function populateRubbleLayer(holder, kit) {
  const { use: useBuilder, finish: finishBuilders } = createDebrisBatcher(holder, kit),
    zones = createLitterZones(kit),
    moundHeightAt = createDirtMounds(kit, useBuilder);
  scatterGroundLitterPatches(kit, useBuilder, zones);
  scatterRubbleChunks(kit, useBuilder, zones, moundHeightAt);
  scatterPaperSheets(kit, useBuilder, moundHeightAt, zones);
  scatterCansAndBottles(kit, useBuilder);
  scatterSandalsAndCups(kit, useBuilder);
  scatterTornPaperScraps(kit, useBuilder, moundHeightAt);
  scatterCrumpledCloths(kit, useBuilder, moundHeightAt);
  scatterPoolBottomLitter(holder, kit);
  scatterPoolStairLitter(kit, useBuilder);
  scatterPlasticSacks(kit, useBuilder);
  addAshBucketWithButts(kit, useBuilder);
  addTrolleyAndLockers(holder, kit, poolFloorHeightAt);
  scatterCardboardBoxesAndPlates(kit, useBuilder);
  addPlugCable(holder, kit, -4.52, 14.74, -0.33, 1.02, 8798762);
  addPlugCable(holder, kit, -13.11, 2.24, 1.77, 0.82, 2959395);
  finishBuilders();
}
const ENAMEL_ATLAS_RECTS = {
    dial: [15, 15, 980, 980],
  },
  SPRAY_ATLAS_RECTS = {
    metro: [14, 14, 1e3, 490],
    wave: [1034, 14, 1e3, 490],
    roller: [14, 527, 1e3, 505],
    ochre: [1034, 527, 1e3, 505],
  };
function registerAtlasRectGrid(
  rectMap,
  names,
  columns,
  originX,
  originY,
  cellW,
  cellH,
  strideX,
  strideY = 0,
) {
  names.forEach(
    (rectName, rectIndex) =>
      (rectMap[rectName] = [
        originX + (rectIndex % columns) * strideX,
        originY + Math.floor(rectIndex / columns) * strideY,
        cellW,
        cellH,
      ]),
  );
}
registerAtlasRectGrid(ENAMEL_ATLAS_RECTS, ["cabins", "dive", "wash", "run"], 2, 1028, 15, 491, 481, 510, 500);
registerAtlasRectGrid(
  ENAMEL_ATLAS_RECTS,
  ["d100", "d140", "d180", "d220", "d260", "d260b", "shallow", "showers", "cloak", "deep", "learner", "exit"],
  4,
  15,
  1018,
  485,
  210,
  510,
  232,
);
registerAtlasRectGrid(ENAMEL_ATLAS_RECTS, ["gala", "notice", "times", "concert"], 4, 15, 1717, 485, 697, 510);
registerAtlasRectGrid(SPRAY_ATLAS_RECTS, ["silverStrip", "fence", "moss"], 1, 14, 1054, 1174, 335, 0, 357);
registerAtlasRectGrid(
  SPRAY_ATLAS_RECTS,
  ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8"],
  4,
  1214,
  1054,
  187,
  512,
  211,
  533,
);
registerAtlasRectGrid(SPRAY_ATLAS_RECTS, ["bubble", "navy", "blaze", "grape"], 4, 15, 2120, 485, 305, 510);
registerAtlasRectGrid(SPRAY_ATLAS_RECTS, ["runs", "leak", "lime", "scar"], 4, 15, 2448, 485, 640, 510);
const GRAFFITI_ATLASES = {
    enamel: {
      width: 2048,
      height: 2432,
      rects: ENAMEL_ATLAS_RECTS,
    },
    sprays: {
      width: 2048,
      height: 3104,
      rects: SPRAY_ATLAS_RECTS,
    },
  },
  HALF_PI_MARKS = Math.PI / 2,
  DRIP_SPRAY_NAMES = new Set(["runs", "leak", "lime", "scar"]),
  BUBBLE_SPRAY_NAMES = new Set(["bubble", "navy", "blaze", "grape"]);
function addGroupAtYawRoll(holder, posX, posY, posZ, yaw = 0, roll = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.set(0, yaw, roll);
  holder.add(group);
  return group;
}
function addAtlasDecalPlane(
  holder,
  kit,
  rectName,
  width,
  height,
  materialName,
  tint = 16777215,
  customGeometry,
) {
  const atlasName = SPRAY_ATLAS_RECTS[rectName] ? "sprays" : "enamel",
    { width: atlasWidth, height: atlasHeight, rects: rects } = GRAFFITI_ATLASES[atlasName],
    [rectX, rectY, rectW, rectH] = rects[rectName],
    geometry = customGeometry ?? new PlaneGeometry(width, height),
    { uv: uvAttr } = geometry.attributes;
  for (let M = 0; M < uvAttr.count; M++)
    uvAttr.setXY(
      M,
      (rectX + rectW * uvAttr.getX(M)) / atlasWidth,
      1 - (rectY + rectH * (1 - uvAttr.getY(M))) / atlasHeight,
    );
  const isSpray = atlasName === "sprays",
    material = kit.mat(materialName, tint, {
      map: "/art/graf-" + atlasName + ".webp",
      roughness: isSpray ? 0.87 : materialName === "poolPaper" ? 0.83 : 0.44,
      alphaTest: isSpray ? 0.025 : 0.4,
      transparent: isSpray,
      depthWrite: !isSpray,
      opacity: isSpray ? (DRIP_SPRAY_NAMES.has(rectName) ? 0.69 : 0.88) : 1,
    }),
    mesh = new Mesh(geometry, material);
  mesh.name = "Ormes/" + rectName;
  mesh.userData.noShadow = mesh.userData.noBake = true;
  holder.add(mesh);
  return mesh;
}
function createWallMarkPlacer(holder, kit, yaw, wallCoord) {
  const isSideWall = Math.abs(yaw) === HALF_PI_MARKS,
    toWorld = (l, a) => (isSideWall ? [wallCoord, a, l, yaw] : [l, a, wallCoord, yaw]),
    placeMark = (l, a, n, e, s, c = 0, i = 16777215) => {
      const [worldX, , worldZ] = toWorld(a, n);
      if (!SPRAY_ATLAS_RECTS[l]) return placeGraffitiDecal(holder, kit, l, worldX, n, worldZ, yaw, e, s, c);
      const layer = DRIP_SPRAY_NAMES.has(l) ? 0 : BUBBLE_SPRAY_NAMES.has(l) || l.startsWith("v") ? 2 : 1,
        sprayMesh = addAtlasDecalPlane(holder, kit, l, e, s, "grafBasin" + layer, i);
      sprayMesh.renderOrder = layer;
      sprayMesh.rotation.set(0, yaw, c);
      const depthOffset = 0.002 + layer * 55e-5;
      sprayMesh.position.set(worldX + Math.sin(yaw) * depthOffset, n, worldZ + Math.cos(yaw) * depthOffset);
      return sprayMesh;
    };
  placeMark.plate = (l, a, n, e, s, c = 0) => {
    const i = addGroupAtYawRoll(holder, ...toWorld(a, n), c);
    addEnamelSignPlate(i, kit, l, e, s);
  };
  placeMark.paper = (l, a, n, e, s, c = 0) => {
    const i = addGroupAtYawRoll(holder, ...toWorld(a, n), c);
    addPostedPaperNotice(i, kit, l, e, s);
  };
  return placeMark;
}
function addEnamelSignPlate(holder, kit, rectName, width, height) {
  const plateDepth = height < 0.24 ? 0.007 : 0.014,
    isDepthMark = rectName.startsWith("d") && /[0-9]/.test(rectName),
    dishFn = (i, p) => 0.0031 * (1 - 4 * i * i) * (1 - 4 * p * p),
    dishGeometry = new PlaneGeometry(width, height, 6, 4),
    dishPositions = dishGeometry.attributes.position;
  for (let i = 0; i < dishPositions.count; i++)
    dishPositions.setZ(i, dishFn(dishPositions.getX(i) / width, dishPositions.getY(i) / height));
  dishGeometry.computeVertexNormals();
  const backingBox = kit.box(
    holder,
    "rust",
    8937536,
    0,
    0,
    plateDepth / 2,
    width * 0.959,
    height * 0.919,
    plateDepth,
  );
  backingBox.userData.uvOffset = [width, height];
  const faceMesh = addAtlasDecalPlane(
    holder,
    kit,
    rectName,
    width,
    height,
    "poolEnamel",
    15985628,
    dishGeometry,
  );
  faceMesh.position.z = plateDepth + 9e-4;
  const boltRadius = Math.min(0.012, width * 0.019);
  for (const i of [-1, 1])
    for (const p of [-1, 1]) {
      const boltX = width * 0.445 * i,
        boltY = height * (height / width > 0.62 ? 0.429 : 0.386) * p,
        boltZ = faceMesh.position.z + dishFn(boltX / width, boltY / height);
      kit.rod(
        holder,
        "iron",
        8870466,
        [boltX, boltY, boltZ - 0.003],
        [boltX, boltY, boltZ + 0.002],
        boltRadius * 1.25,
        8,
      );
      kit.rod(
        holder,
        "metal",
        7824465,
        [boltX, boltY, boltZ + 0.002],
        [boltX, boltY, boltZ + 0.006],
        boltRadius * 0.84,
        8,
      );
      if (!isDepthMark)
        kit.box(
          holder,
          "matte",
          3221021,
          boltX,
          boltY,
          boltZ + 0.0064,
          boltRadius * 1.42,
          0.0024,
          9e-4,
        ).rotation.z = i * 0.37 + p * 1.33;
    }
}
function addPostedPaperNotice(holder, kit, rectName, width, height) {
  const geometry = new PlaneGeometry(width, height, 10, 14),
    posAttr = geometry.attributes.position,
    curlSign = rectName === "notice" || rectName === "concert" ? 1 : -1;
  for (let n = 0; n < posAttr.count; n++) {
    const e = posAttr.getX(n) / width,
      s = posAttr.getY(n) / height,
      c = Math.max(0, (curlSign * e - s - 0.62) / 0.38),
      i = 8e-4 * Math.sin(53 * e + 5 * s) + 85e-5 * Math.sin(39 * s + 7 * e);
    posAttr.setZ(n, 0.003 + c * c * 0.055 + i);
    posAttr.setY(n, posAttr.getY(n) + 0.012 * c * c);
  }
  geometry.computeVertexNormals();
  addAtlasDecalPlane(
    holder,
    kit,
    rectName,
    width,
    height,
    "poolPaper",
    rectName === "notice" || rectName === "times" ? 12566200 : 16777215,
    geometry,
  );
  for (const n of [-1, 1]) {
    const e = width * 0.41 * n,
      s = height * 0.444;
    kit.rod(holder, "iron", 7749159, [e, s, 0], [e, s, 0.008], 0.0078, 7);
    kit.rod(holder, "metal", 10585708, [e, s, 0.008], [e, s, 0.01], 0.0042, 7);
  }
}
function addNoticeBoard(holder, kit) {
  const boardGroup = addGroupAtYawRoll(holder, -1.24, 1.51, 17.5, Math.PI, -0.014),
    { box: boxFn, rod: rodFn } = kit,
    boardWidth = 1.68,
    boardHeight = 1.08;
  boxFn(boardGroup, "wood", 7754043, 0, 0, 0.026, boardWidth, boardHeight, 0.052);
  boxFn(boardGroup, "fabric", 7694675, 0, 0, 0.055, boardWidth - 0.054, boardHeight - 0.056, 0.012);
  for (const n of [-1, 1]) {
    boxFn(boardGroup, "paint", 6517612, 0, (n * boardHeight) / 2, 0.055, boardWidth + 0.061, 0.067, 0.117);
    boxFn(boardGroup, "paint", 7701880, (boardWidth / 2) * n, 0, 0.055, 0.062, boardHeight - 0.062, 0.117);
    boxFn(
      boardGroup,
      "iron",
      11639929,
      0,
      n * (boardHeight / 2 - 0.022),
      0.113,
      boardWidth + 0.042,
      0.011,
      0.014,
    );
    boxFn(
      boardGroup,
      "iron",
      8680277,
      n * (boardWidth / 2 - 0.018),
      0,
      0.113,
      0.011,
      boardHeight - 0.049,
      0.014,
    );
    for (const e of [-1, 1]) {
      const s = n * (boardWidth / 2 - 0.005),
        c = e * (boardHeight / 2 - 0.005);
      rodFn(boardGroup, "iron", 9334346, [s, c, 0.105], [s, c, 0.117], 0.013, 7);
    }
  }
  const addPoster = (n, e, s, c, i, p) =>
    addPostedPaperNotice(addGroupAtYawRoll(boardGroup, e, s, 0.062, 0, p), kit, n, c, i);
  addPoster("gala", -0.526, 0.019, 0.443, 0.626, 0.047);
  addPoster("times", 0.553, 0.029, 0.383, 0.595, -0.029);
  addPoster("notice", 0.02, -0.018, 0.497, 0.718, -0.018);
  for (const n of [-1, 1]) {
    boxFn(boardGroup, "rust", 11373155, -0.844, n * 0.362, 0.088, 0.088, 0.096, 0.037);
    rodFn(
      boardGroup,
      "metal",
      9530951,
      [-0.859, n * 0.362 - 0.066, 0.107],
      [-0.859, n * 0.362 + 0.066, 0.107],
      0.013,
      10,
    );
  }
  const glassShapes = [
    [
      [-0.81, 0.47],
      [-0.81, 0.16],
      [-0.739, 0.267],
      [-0.749, 0.354],
      [-0.69, 0.341],
      [-0.607, 0.47],
    ],
    [
      [-0.81, -0.49],
      [-0.81, -0.176],
      [-0.67, -0.397],
      [-0.563, -0.36],
      [-0.571, -0.422],
      [-0.356, -0.49],
    ],
    [
      [0.81, -0.49],
      [0.81, -0.302],
      [0.707, -0.405],
      [0.722, -0.382],
      [0.53, -0.49],
    ],
  ];
  for (const n of glassShapes) {
    const e = new Shape(n.map(([c, i]) => new Vector2(c, i))),
      s = new Mesh(new ShapeGeometry(e), kit.mat("glass", 10401711));
    s.position.z = 0.103;
    s.renderOrder = 5;
    s.userData.noShadow = s.userData.noBake = true;
    boardGroup.add(s);
    for (let c = 2; c < n.length; c++) {
      const i = rodFn(boardGroup, "metal", 10136743, [...n[c - 1], 0.103], [...n[c], 0.103], 0.0017, 4);
      i.userData.noShadow = i.userData.noBake = true;
    }
  }
}
function addMunicipalClock(holder, kit) {
  const { box: boxFn, rod: rodFn } = kit,
    clockGroup = addGroupAtYawRoll(holder, -6.5, 6.17, 17.5, Math.PI, -0.018);
  clockGroup.name = "Horloge municipale";
  const addClockMesh = (i, p, b, h) => {
    const m = new Mesh(i, kit.mat(p, b));
    m.position.z = h;
    clockGroup.add(m);
    return m;
  };
  rodFn(clockGroup, "iron", 5460042, [0, 0, -0.008], [0, 0, 0.151], 0.767, 64);
  for (const i of [-1, 1]) {
    boxFn(clockGroup, "rust", 10190947, 0.75 * i, 0, 0.02, 0.192, 0.192, 0.052);
    rodFn(clockGroup, "iron", 12035975, [0.817 * i, 0, 0.043], [0.817 * i, 0, 0.067], 0.02, 6);
  }
  const bezelProfile = [
      [0.77, 0.015],
      [0.796, 0.021],
      [0.813, 0.049],
      [0.803, 0.067],
      [0.793, 0.073],
      [0.795, 0.164],
      [0.814, 0.183],
      [0.824, 0.203],
      [0.819, 0.223],
      [0.804, 0.241],
      [0.78, 0.244],
      [0.755, 0.229],
      [0.738, 0.215],
      [0.734, 0.18],
    ],
    bezelGeom = new LatheGeometry(
      bezelProfile.map(([i, p]) => new Vector2(i, p)),
      80,
    );
  bezelGeom.rotateX(HALF_PI_MARKS);
  const { uv: uvAttr } = bezelGeom.attributes;
  for (let i = 0; i < uvAttr.count; i++) uvAttr.setXY(i, uvAttr.getX(i) * 3.3, uvAttr.getY(i) * 0.45);
  addClockMesh(bezelGeom, "iron", 7373942, 0);
  for (const [i, p, b, h, m] of [
    [0.797, 0.009, 0.169, 7754043, "rust"],
    [0.795, 0.008, 0.245, 12362870, "metal"],
    [0.749, 0.007, 0.221, 8213047, "rust"],
    [0.737, 0.009, 0.183, 2763043, "matte"],
  ])
    addClockMesh(new TorusGeometry(i, p, 6, 72), m, h, b);
  const dialMesh = addAtlasDecalPlane(
    clockGroup,
    kit,
    "dial",
    0,
    0,
    "poolEnamel",
    15457736,
    new CircleGeometry(0.758, 80),
  );
  dialMesh.position.z = 0.174;
  rodFn(clockGroup, "metal", 5720894, [0, 0, 0.141], [0, 0, 0.252], 0.023, 18);
  for (let i = 0; i < 12; i++) {
    const p = (Math.PI * (i + 0.5)) / 6,
      b = 0.766 * Math.sin(p),
      h = 0.766 * Math.cos(p);
    rodFn(clockGroup, "iron", 10061164, [b, h, 0.227], [b, h, 0.241], 0.0102, 7);
  }
  const addHand = (i, p, b, h, m) => {
    const w = [
        [-0.45, -0.37],
        [-0.83, -0.31],
        [-0.68, -0.1],
        [-1, 0.012],
        [-0.68, 0.112],
        [-0.41, 0.63],
        [-0.63, 0.65],
        [0, 1],
        [0.63, 0.65],
        [0.41, 0.63],
        [0.68, 0.112],
        [1, 0.012],
        [0.68, -0.1],
        [0.83, -0.31],
        [0.45, -0.37],
      ],
      g = new Shape(w.map(([M, z]) => new Vector2(M * b, z * p))),
      y = new ExtrudeGeometry(g, {
        depth: 0.006,
        bevelSegments: 1,
        bevelSize: 0.002,
        bevelThickness: 0.002,
      });
    addClockMesh(y, "iron", m, h).rotation.z = -i;
  };
  addHand((5.7 * Math.PI) / 6, 0.408, 0.047, 0.186, 3156517);
  addHand((42 * Math.PI) / 30, 0.607, 0.031, 0.202, 2500901);
  rodFn(clockGroup, "iron", 10433826, [-0.17, -0.017, 0.222], [0.482, 0.059, 0.222], 0.008, 6);
  rodFn(clockGroup, "iron", 10433826, [0.482, 0.059, 0.222], [0.728, 0.027, 0.207], 0.006, 6);
  rodFn(clockGroup, "metal", 11574904, [0, 0, 0.217], [0, 0, 0.25], 0.044, 24);
  rodFn(clockGroup, "rust", 7493694, [0, 0, 0.25], [0, 0, 0.264], 0.023, 8);
  const pendulumPath = [
      [0, 0.69, 0.067],
      [0, 1.12, 0.06],
      [0.13, 1.22, 0.041],
      [1.04, 1.245, 0.041],
      [1.73, 1.18, 0.098],
      [2.12, 1.24, 0.043],
      [2.22, 1.19, 0.043],
    ],
    pendulumCurve = new CatmullRomCurve3(pendulumPath.map(([i, p, b]) => new Vector3(i, p, b)));
  addClockMesh(new TubeGeometry(pendulumCurve, 42, 0.014, 7), "iron", 8155489, 0);
  boxFn(clockGroup, "iron", 8812645, 2.273, 1.191, 0.046, 0.16, 0.152, 0.093);
  boxFn(clockGroup, "rust", 11310966, 2.273, 1.191, 0.097, 0.167, 0.162, 0.014);
  boxFn(clockGroup, "iron", 7892057, 1.031, 1.243, 0.032, 0.037, 0.106, 0.066);
}
function decorateNorthWall(holder, kit) {
  const placer = createWallMarkPlacer(holder, kit, Math.PI, 17.5);
  addMunicipalClock(holder, kit);
  addNoticeBoard(holder, kit);
  placer("leak", -6.48, 4.78, 1.18, 2.16);
  placer("runs", -8.78, 6.7, 0.42, 1.55);
  placer("scar", -3.21, 1.38, 1.12, 1.84);
  placer("mural", -6.64, 1.56, 6.44, 2.55, 0.007);
  placer("t9", -3.57, 1.84, 0.85, 0.66, -0.13);
  placer("t3", -2.8, 0.99, 1.21, 0.95, 0.18);
  placer("scrawl", -12.02, 1.32, 4.17, 1.92, 0.025);
  placer("t1", -10.39, 1.1, 1.54, 0.87, 0.115);
  placer("m4", -12.59, 2.08, 0.97, 0.96, -0.1);
  placer("post2", -13.45, 1.75, 0.41, 0.58, 0.087);
  placer("m1", -0.63, 0.61, 0.77, 0.71, 0.18);
  placer("p3", 0.72, 1.43, 0.44, 1.34, 0.04);
  placer("m5", 2.67, 1.53, 1.72, 1.41, -0.09);
  placer("grape", 4.42, 1.14, 1.68, 1.07, 0.06);
  placer("post3", 4.87, 1.97, 0.41, 0.53, 0.04);
  placer("wave", 3.53, 5.99, 3.54, 1.93, -0.023);
  placer("t11", 2.18, 5.11, 0.75, 0.49, 0.11);
  placer("m6", 4.26, 6.58, 1.06, 1.03, -0.05);
  placer.plate("dive", -3.01, 2.28, 0.55, 0.54, -0.055);
  placer.plate("learner", -10.91, 2.66, 1.04, 0.435, 0.009);
}
function decorateSouthWall(holder, kit) {
  const placer = createWallMarkPlacer(holder, kit, 0, -17.5);
  placer("lime", -11.16, 2.62, 1.19, 1.96);
  placer("fence", -10.23, 2.79, 3.59, 1.25, -0.018);
  placer("t5", -11.33, 2.08, 1.38, 0.83, 0.097);
  placer("ochre", -10.11, 1.16, 3.97, 1.83, -0.026);
  placer("m1", -8.53, 0.81, 0.82, 0.9);
  placer("bubble", -13.25, 1.24, 1.6, 1.19, 0.066);
  placer("t4", -13.77, 1.87, 0.76, 0.53, -0.11);
  placer("moss", -2.85, 2.77, 4.15, 1.48, 0.017);
  placer("grape", -3.19, 1.18, 3.54, 1.57, 0.026);
  placer("t7", -1.42, 1.26, 1.37, 0.89, -0.18);
  placer("t2", -2.36, 2.08, 1.18, 0.75, 0.132);
  placer("p4", -0.96, 2.75, 0.41, 1.56);
  placer("v7", 0.23, 1.27, 0.41, 1.3, -0.04);
  placer("t12", 0.42, 2.14, 0.91, 0.66, 0.08);
  placer("runs", -0.03, 3.39, 0.38, 0.53);
  placer.plate("exit", -8.13, 2.13, 0.77, 0.337, -0.055);
  placer.plate("deep", -13.25, 2.42, 1.1, 0.451, 0.023);
  placer.paper("concert", -4.43, 1.58, 0.44, 0.6, -0.15);
}
function decorateWestWall(holder, kit) {
  const innerPlacer = createWallMarkPlacer(holder, kit, HALF_PI_MARKS, -14.5),
    outerPlacer = createWallMarkPlacer(holder, kit, HALF_PI_MARKS, -14.27);
  innerPlacer("blaze", 5.18, 0.966, 2.19, 0.718, -0.023);
  innerPlacer("t8", 2.523, 1.036, 0.976, 0.519, 0.1);
  innerPlacer("metro", 8.82, 0.744, 2.59, 1.18, -0.026);
  innerPlacer("p5", 7.72, 0.79, 0.24, 0.85);
  innerPlacer("scar", 12.23, 0.86, 1.14, 0.92);
  innerPlacer("t10", 11.58, 0.958, 1.15, 0.66, 0.082);
  innerPlacer("t2", 12.83, 0.953, 1.06, 0.54, -0.052);
  innerPlacer("lime", 15.17, 1.55, 0.87, 2.11);
  innerPlacer("navy", 15.73, 1.045, 2.4, 1.38, -0.045);
  innerPlacer("t3", 15.1, 1.86, 0.97, 0.6, 0.131);
  innerPlacer("m6", 16.2, 1.26, 0.89, 0.92, 0.117);
  innerPlacer.plate("shallow", 16.27, 2.33, 1.06, 0.456, -0.033);
  innerPlacer("t5", 0.97, 0.94, 1.06, 0.69, -0.027);
  innerPlacer("t11", -4.75, 0.922, 1.411, 0.625, -0.086);
  innerPlacer("t6", -6.02, 1.04, 1.02, 0.52, 0.064);
  innerPlacer("bubble", -8.79, 0.889, 2.41, 0.869, 0.036);
  innerPlacer("t9", -7.81, 0.94, 0.71, 0.58);
  innerPlacer("lime", -11.28, 0.831, 0.7, 1.04);
  innerPlacer("t1", -12.83, 0.967, 1.28, 0.633, 0.06);
  innerPlacer("t7", -11.69, 0.874, 1.11, 0.69, -0.035);
  innerPlacer("t2", -15.59, 0.758, 1.74, 0.9, 0.095);
  innerPlacer("post3", -16.48, 1.014, 0.4, 0.545, 0.057);
  outerPlacer("v6", 14, 1.74, 0.433, 1.64, 0.017);
  outerPlacer("t9", 14, 0.714, 0.443, 0.39, -0.06);
  outerPlacer("v5", 10.5, 2.297, 0.411, 1.09, 0.009);
  outerPlacer("p4", 3.5, 1.75, 0.432, 1.43, -0.019);
  outerPlacer("t3", 3.5, 0.81, 0.45, 0.44, 0.077);
  outerPlacer("v2", 0, 1.1, 0.46, 1.29, -0.014);
  outerPlacer("v1", 0, 2.32, 0.42, 0.99, 0.058);
  outerPlacer("t10", -3.5, 0.901, 0.44, 0.427, -0.05);
  outerPlacer("v4", -7, 1.95, 0.42, 1.35, -0.021);
  outerPlacer("t6", -7, 0.852, 0.46, 0.44, 0.02);
  outerPlacer("p1", -10.5, 1.83, 0.39, 1.56, 0.024);
  outerPlacer("v8", -14, 1.41, 0.47, 1.54, 0.014);
  outerPlacer("t2", -14, 2.31, 0.45, 0.33, -0.07);
}
function decorateEastWall(holder, kit) {
  placeHallWallGraffiti(holder, kit);
  const wallPlacer = createWallMarkPlacer(holder, kit, -HALF_PI_MARKS, 5.5),
    railPlacer = createWallMarkPlacer(holder, kit, -HALF_PI_MARKS, 1.13);
  wallPlacer.plate("showers", 0, 2.842, 1.02, 0.418, 0.016);
  wallPlacer.plate("cloak", 7, 2.84, 1.15, 0.42, -0.01);
  wallPlacer.plate("wash", -11.18, 1.79, 0.596, 0.602, 0.021);
  wallPlacer("runs", -11.17, 1.25, 0.78, 0.951);
  wallPlacer("navy", -12.65, 1.16, 2.38, 1.445, -0.022);
  wallPlacer("t1", -12.65, 1.99, 1.09, 0.77, 0.097);
  wallPlacer("post4", -14.11, 1.48, 0.41, 0.56, -0.054);
  wallPlacer("t6", -7.06, 2.968, 1.38, 0.72, 0.094);
  wallPlacer("t3", 3.04, 2.588, 0.857, 0.62, 0.045);
  wallPlacer("scar", 5.38, 1.47, 0.65, 1.15);
  wallPlacer("post2", 5.42, 1.91, 0.37, 0.45, 0.153);
  wallPlacer.plate("run", 9.18, 2.277, 0.525, 0.522, -0.019);
  wallPlacer("lime", 10.22, 2.77, 0.66, 1.35);
  wallPlacer("t7", 10.27, 3.073, 1.29, 0.927, 0.39);
  wallPlacer("bubble", 11.92, 4.087, 1.9, 1.19, 0.47);
  wallPlacer("t8", 13.37, 5.11, 1.29, 0.84, 0.285);
  wallPlacer("m1", 13.69, 5.41, 0.84, 0.846, -0.023);
  wallPlacer.plate("cabins", 14.82, 5.976, 1.02, 0.754, 0.009);
  wallPlacer("runs", 14.82, 5.387, 1.02, 0.698);
  wallPlacer("v4", 15.74, 6.12, 0.392, 1.288, 0.018);
  wallPlacer("t6", 16.461, 6.414, 1.015, 0.731, -0.079);
  railPlacer("v3", 14, 1.74, 0.412, 1.322, 0.008);
  railPlacer("v2", 10.5, 1.062, 0.381, 1.115, -0.03);
  railPlacer("t12", 10.5, 1.966, 0.381, 0.36, 0.069);
  railPlacer("v7", 7, 1.848, 0.373, 1.26, 0.012);
  railPlacer("t2", 3.5, 2.144, 0.392, 0.355, -0.031);
  railPlacer("v8", 0, 2.092, 0.39, 1.39, -0.029);
  railPlacer("v6", -3.5, 1.711, 0.388, 1.58, -0.021);
  railPlacer("t4", -3.5, 0.792, 0.376, 0.34, 0.051);
  railPlacer("p5", -7, 1.039, 0.319, 1.015, 0.016);
  railPlacer("p1", -10.5, 1.275, 0.378, 1.355, 0.015);
  railPlacer("t8", -10.5, 2.166, 0.404, 0.369, -0.031);
  railPlacer("v1", -14, 1.61, 0.381, 1.23, 0.019);
  for (const [d, u, x, l, a, n, e] of [
    [14, 1, "p4", 1.8, 0.36, 1.19, -0.04],
    [10.5, 1, "v4", 1.52, 0.4, 1.37, 0.015],
    [10.5, -1, "t5", 1.65, 0.39, 0.33, 0.15],
    [3.5, -1, "t1", 1.56, 0.392, 0.316, 0.04],
    [0, 1, "v5", 1.713, 0.39, 1.49, -0.011],
    [-3.5, -1, "p3", 1.66, 0.35, 1.12, -0.037],
    [-7, 1, "v6", 1.23, 0.38, 1.33, 0.012],
    [-10.5, -1, "t3", 1.38, 0.387, 0.382, -0.031],
    [-14, 1, "v2", 1.89, 0.34, 1.53, 0.014],
  ])
    createWallMarkPlacer(holder, kit, u === 1 ? 0 : Math.PI, d + u * 0.22)(x, 1.35, l, a, n, e);
}
function decoratePoolBasinWalls(holder, kit) {
  const westPlacer = createWallMarkPlacer(holder, kit, HALF_PI_MARKS, -11.5),
    eastPlacer = createWallMarkPlacer(holder, kit, -HALF_PI_MARKS, -1.5),
    southPlacer = createWallMarkPlacer(holder, kit, 0, -12.5),
    northPlacer = createWallMarkPlacer(holder, kit, Math.PI, 12.5);
  for (const [x, l] of [
    [9.55, "d100"],
    [2.5, "d140"],
    [-0.5, "d180"],
    [-3.5, "d220"],
    [-7.14, "d260"],
  ]) {
    if (l === "d180") westPlacer("scar", x, -0.36, 0.52, 0.309);
    else westPlacer.plate(l, x, -0.35, 0.485, 0.21, l === "d220" ? -0.048 : 0.001);
    if (l === "d220") eastPlacer("runs", x, -0.47, 0.65, 0.521);
    else eastPlacer.plate(l === "d260" ? "d260b" : l, x, -0.35, 0.485, 0.21, l === "d140" ? 0.035 : 0);
  }
  southPlacer.plate("d260b", -6.5, -0.35, 0.488, 0.21, -0.019);
  northPlacer.plate("d100", -10.93, -0.35, 0.48, 0.21, 0.01);
  westPlacer("leak", -10.879, -1.744, 0.39, 1.241);
  westPlacer("lime", -7.748, -1.194, 0.42, 1.166);
  westPlacer("runs", -1.49, -0.989, 0.35, 0.707);
  westPlacer("lime", 4.76, -0.876, 0.362, 0.49);
  eastPlacer("lime", -4.635, -1.74, 0.45, 1.34);
  eastPlacer("leak", -1.493, -1.144, 0.38, 1.023);
  eastPlacer("runs", 1.616, -1.325, 0.31, 0.421);
  eastPlacer("lime", 7.9, -0.85, 0.296, 0.459);
  southPlacer("leak", -7.96, -1.32, 0.4, 2.12);
  southPlacer("lime", -3.3, -1.29, 0.54, 2.18);
  westPlacer("silverStrip", -6.36, -1.58, 4.19, 1.23, -0.063);
  westPlacer("t11", -4.04, -1.34, 0.957, 0.704, 0.017);
  westPlacer("t8", -7.99, -1.036, 0.72, 0.54, 0.105);
  westPlacer("t1", -11.25, -1.993, 1.73, 1.045, -0.032);
  westPlacer("grape", -0.5, -1.093, 2.184, 0.78, -0.079);
  westPlacer("t7", 4.172, -0.795, 1.158, 0.546, 0.014);
  westPlacer("m1", 10.11, -0.711, 0.685, 0.59, -0.009);
  eastPlacer("roller", -5.978, -1.472, 3.667, 1.509, 0.081);
  eastPlacer("m6", -4.562, -1.496, 0.811, 0.736, 0.094);
  eastPlacer("t12", -10.777, -1.71, 1.983, 1.193, -0.127);
  eastPlacer("t3", -2.854, -1.228, 1.521, 0.91, 0.065);
  eastPlacer("navy", 2.596, -0.858, 1.817, 0.637, 0.053);
  eastPlacer("t4", 10.188, -0.777, 0.694, 0.47, -0.02);
  southPlacer("t6", -9.041, -1.84, 1.645, 0.99, -0.11);
  southPlacer("t9", -8.736, -1.093, 0.789, 0.611, 0.033);
  southPlacer("blaze", -6.473, -1.537, 1.686, 1.187, 0.09);
  southPlacer("t10", -4.026, -1.829, 1.655, 1.17, 0.071);
  southPlacer("t2", -4.044, -0.999, 1.218, 0.595, -0.045);
  northPlacer("t5", -1.893, -0.754, 0.594, 0.471, -0.016);
}
function paintWallMarkings(holder, kit) {
  decorateNorthWall(holder, kit);
  decorateSouthWall(holder, kit);
  decorateWestWall(holder, kit);
  decorateEastWall(holder, kit);
  decoratePoolBasinWalls(holder, kit);
}
const SURFACE_MATERIAL_TABLE = {
  ivory: [1.5, 0.34, 0, 0.51],
  lagoon: [1.65, 0.31, 0, 0.62],
  screed: [1.85, 0.94, 0, 0.92],
  scum: [1.7, 0.52, 0, 0.75],
  deck: [1.85, 0.65, 0, 0.71],
  plaster: [3.8, 0.91, 0, 0.74],
  damaged: [4.1, 0.95, 0, 0.91],
  floor: [3.2, 0.79, 0, 1],
  concrete: [2.5, 0.88, 0, 0.79],
  ceiling: [4.2, 0.93, 0, 0.88],
  paint: [1.95, 0.77, 0, 0.8],
  brick: [2.36, 0.91, 0, 1],
  tile: [1.8, 0.33, 0, 0.6],
  dirt: [2, 0.96, 0, 1.12],
  wood: [1.55, 0.87, 0, 0.75],
  iron: [1.15, 0.59, 0.63, 0.53],
  rust: [1.35, 0.86, 0.27, 0.87],
  fabric: [1.35, 0.92, 0, 0.6],
  paper: [0.63, 0.78, 0, 0.26],
};
function createMulberry32Rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 1831565813) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
function createTiledBoxGeometry(sizeX, sizeY, sizeZ) {
  const boxGeometry = new BoxGeometry(sizeX, sizeY, sizeZ),
    { uv: uvAttribute } = boxGeometry.attributes;
  for (let vertexIndex = 0; vertexIndex < 24; vertexIndex++)
    uvAttribute.setXY(
      vertexIndex,
      uvAttribute.getX(vertexIndex) * (vertexIndex < 8 ? sizeZ : sizeX),
      uvAttribute.getY(vertexIndex) * (vertexIndex >= 8 && vertexIndex < 16 ? sizeZ : sizeY),
    );
  return boxGeometry;
}
function createSceneBuilderKit() {
  const materialCache = new Map(),
    boxGeometryCache = new Map(),
    rodGeometryCache = new Map(),
    blockerList = [];
  function getMaterial(n, e = 16777215, s = {}) {
    const c = n + ":" + e + ":" + JSON.stringify(s);
    if (materialCache.has(c)) return materialCache.get(c);
    let [i, p, b, h] =
      SURFACE_MATERIAL_TABLE[n] ??
      ({
        matte: [1, 0.88, 0, 0.17],
        metal: [1, 0.41, 0.81, 0.16],
        glass: [1, 0.18, 0.05, 0.05],
        gloss: [1, 0.2, 0.04, 0.05],
        plastic: [1, 0.48, 0.03, 0.13],
      }[n] || [1, 0.84, 0, 0.1]);
    const m = new MeshStandardMaterial({
      name: n,
      color: e,
      roughness: s.roughness ?? p,
      metalness: s.metalness ?? b,
      side: s.side ?? (n === "glass" ? 2 : 0),
      transparent: s.transparent ?? n === "glass",
      opacity: s.opacity ?? (n === "glass" ? 0.31 : 1),
      depthWrite: s.depthWrite ?? !(n === "glass" || s.transparent),
      alphaTest: s.alphaTest ?? 0,
    });
    m.userData = {
      size: i,
      bump: h,
      ...(SURFACE_MATERIAL_TABLE[n]
        ? {
            map: "/surface/" + n + ".webp",
            normalMap: "/surface/" + n + "-n.webp",
          }
        : {}),
      ...s,
    };
    materialCache.set(c, m);
    return m;
  }
  function addBlocker(n, e, s, c, i = 0, p = -0.2, b = 3.9) {
    blockerList.push({
      x: n,
      z: e,
      width: s,
      depth: c,
      rotationY: i,
      minY: p,
      maxY: b,
    });
  }
  function addBox(n, e, s, c, i, p, b, h, m, w = 0) {
    const g = b + "," + h + "," + m;
    let y = boxGeometryCache.get(g);
    if (!y) {
      y = createTiledBoxGeometry(b, h, m);
      if (boxGeometryCache.size < 640) boxGeometryCache.set(g, y);
    }
    const M = new Mesh(y, getMaterial(e, s));
    M.position.set(c, i, p);
    M.rotation.y = w;
    n.add(M);
    return M;
  }
  const yAxisVector = new Vector3(0, 1, 0);
  function addRod(n, e, s, c, i, p, b = 8) {
    const h = new Vector3().fromArray(c),
      m = new Vector3().fromArray(i),
      w = m.clone().sub(h),
      g = w.length(),
      y = p + "," + g + "," + b;
    let M = rodGeometryCache.get(y);
    if (!M) {
      M = new CylinderGeometry(p, p, g, b);
      const rodUvAttribute = M.attributes.uv;
      for (let A = 0; A < rodUvAttribute.count; A++)
        rodUvAttribute.setXY(A, rodUvAttribute.getX(A) * Math.PI * 2 * p, rodUvAttribute.getY(A) * g);
      if (rodGeometryCache.size < 640) rodGeometryCache.set(y, M);
    }
    const rodMesh = new Mesh(M, getMaterial(e, s));
    rodMesh.position.lerpVectors(h, m, 0.5);
    if (g > 0) rodMesh.quaternion.setFromUnitVectors(yAxisVector, w.normalize());
    n.add(rodMesh);
    return rodMesh;
  }
  return {
    mat: getMaterial,
    box: addBox,
    rod: addRod,
    block: addBlocker,
    blockers: blockerList,
    rng: createMulberry32Rng,
    materials: materialCache,
  };
}
const ARCH_CENTER_Y = 5.53,
  ARCH_WINDOW_RADIUS = 1.42,
  HALF_PI = Math.PI / 2;
function extrudeProfileMesh(parentGroup, material, outlinePoints, frontZ, extrudeDepth, uvOffsetU = 0) {
  const outlineShape = new Shape(outlinePoints.map(([n, e]) => new Vector2(n, e))),
    extrudedGeometry = new ExtrudeGeometry(outlineShape, {
      depth: extrudeDepth,
      bevelEnabled: false,
    }),
    extrudedMesh = new Mesh(extrudedGeometry, material);
  extrudedMesh.position.z = frontZ - extrudeDepth;
  extrudedMesh.userData.uvOffset = [uvOffsetU, 0.113];
  parentGroup.add(extrudedMesh);
  return extrudedMesh;
}
const archWindowPoint = (radius, angle) => [
    radius * Math.cos(angle),
    ARCH_CENTER_Y + radius * Math.sin(angle),
  ],
  archWindowArcPoints = (radius, startAngle = 0, endAngle = Math.PI, segments = 32) =>
    Array.from(
      {
        length: segments + 1,
      },
      (d, stepIndex) =>
        archWindowPoint(radius, startAngle + ((endAngle - startAngle) * stepIndex) / segments),
    );
function extrudeArchRingMesh(
  parentGroup,
  kit,
  materialName,
  colorHex,
  innerRadius,
  outerRadius,
  frontZ,
  extrudeDepth,
  uvOffsetU = 0,
  startAngle = 0,
  endAngle = Math.PI,
  arcSegments = 32,
) {
  return extrudeProfileMesh(
    parentGroup,
    kit.mat(materialName, colorHex),
    [
      ...archWindowArcPoints(innerRadius, startAngle, endAngle, arcSegments),
      ...archWindowArcPoints(outerRadius, endAngle, startAngle, arcSegments),
    ],
    frontZ,
    extrudeDepth,
    uvOffsetU,
  );
}
function buildWestArcadeBays(parentGroup, kit, { plaster: plasterBox, solid: solidBox, rough: roughBox }) {
  const rng = kit.rng(414181);
  for (let x = 0; x < 10; x++) {
    const bayZ = -15.75 + 3.5 * x,
      a = x === 4,
      n = x === 9,
      e = new Group();
    e.rotation.y = HALF_PI;
    e.position.set(-14.5, 0, bayZ);
    parentGroup.add(e);
    const s = [
      [-1.75, 7.85],
      [1.75, 7.85],
      [1.75, ARCH_CENTER_Y],
      ...archWindowArcPoints(ARCH_WINDOW_RADIUS),
      [-1.75, ARCH_CENTER_Y],
    ];
    extrudeProfileMesh(e, kit.mat(x % 3 ? "plaster" : "damaged", 15261646), s, 0, 0.4, rng() * 3.8);
    extrudeArchRingMesh(
      e,
      kit,
      "concrete",
      9538426,
      ARCH_WINDOW_RADIUS - 0.015,
      ARCH_WINDOW_RADIUS + 0.173,
      0.038,
      0.06,
      rng(),
    );
    for (let c = 0; c < 19; c++) {
      if (rng() < 0.09) continue;
      const i = (c * Math.PI) / 19,
        p = ((c + 1) * Math.PI) / 19,
        b = c === 9;
      extrudeArchRingMesh(
        e,
        kit,
        c % 7 === 0 ? "plaster" : "paint",
        b ? 12038039 : 14274488,
        ARCH_WINDOW_RADIUS - 0.017 - (b ? 0.046 : 0),
        ARCH_WINDOW_RADIUS + 0.171 + (b ? 0.079 : 0),
        0.057 + (b ? 0.047 : rng() * 0.025),
        0.085,
        rng() * 3,
        i + 0.002,
        p - 0.002,
        4,
      );
    }
    extrudeArchRingMesh(
      e,
      kit,
      "paint",
      12035462,
      ARCH_WINDOW_RADIUS + 0.15,
      ARCH_WINDOW_RADIUS + 0.19,
      0.091,
      0.132,
    );
    if (n) {
      extrudeProfileMesh(
        e,
        kit.mat("brick", 9535862),
        archWindowArcPoints(ARCH_WINDOW_RADIUS),
        -0.147,
        0.23,
        rng() * 1.8,
      );
      const c = plasterBox(
        -14.7,
        ARCH_CENTER_Y * 0.5,
        bayZ,
        0.4,
        ARCH_CENTER_Y,
        3.5,
        3,
        x === 0 ? "damaged" : "plaster",
      );
      c.userData.chart = [0];
      roughBox(-14.45, ARCH_CENTER_Y - 0.046, bayZ, 0.1, 0.092, 2.77);
      for (let i = -1; i <= 1; i += 2) roughBox(-14.454, 3.1, bayZ + i * 1.35, 0.1, 4.87, 0.094);
      continue;
    }
    for (const c of [-1, 1]) {
      if (a && c === 1) continue;
      const i = plasterBox(
        -14.7,
        ARCH_CENTER_Y * 0.5,
        bayZ + c * (1.75 - 0.165),
        0.4,
        ARCH_CENTER_Y,
        0.33,
        3,
        x % 2 ? "plaster" : "damaged",
      );
      i.userData.chart = [0, c > 0 ? 5 : 4];
    }
    if (a) buildWallBreachBrickwork(e, kit, rng);
    else {
      const c = solidBox(
        x === 1 ? "brick" : "plaster",
        14209473,
        -14.7,
        0.69,
        bayZ,
        0.4,
        1.38,
        2.84,
        x === 1 ? 0 : 4,
      );
      c.userData.chart = [0];
      roughBox(-14.663, 1.439, bayZ, 0.548, 0.123, 2.856);
      kit.box(parentGroup, "paint", 13747373, -14.39, 1.427, bayZ, 0.034, 0.057, 2.893);
      buildBrokenWindowWall(e, kit, {
        x: 0,
        y: (ARCH_CENTER_Y + 1.5) / 2,
        z: -0.22,
        yaw: 0,
        width: 2.84,
        height: ARCH_CENTER_Y - 1.5,
        cols: 5,
        rows: 7,
        seed: 83531 + x,
        loss: [0.66, 0.48, 0.37, 0.31, 0, 0.41, 0.29, 0.26, 0.27, 0][x],
        bent: x === 5 || x === 1,
      });
      if (x === 2 || x === 8) buildBoardedWindowPlanks(e, kit, rng, x);
      if (x === 3 || x === 6) buildTiltedWindowGrille(e, kit, rng, x);
    }
    buildArchWindowIronwork(e, kit, rng, x);
  }
  for (let x = -5; x <= 5; x++) {
    const bayZ = x * 3.5,
      a = plasterBox(-14.385, 3.91, bayZ, 0.23, 7.82, 0.52, 3, x % 2 ? "paint" : "plaster");
    a.userData.pillar = true;
    a.userData.chart = [0, 4, 5];
    kit.block(-14.385, bayZ, 0.23, 0.52);
    kit.box(parentGroup, "concrete", 13617075, -14.33, 0.142, bayZ, 0.36, 0.284, 0.661);
    for (const [n, e, s, c] of [
      [0.28, 0.071, 0.392, 0.715],
      [5.41, 0.2, 0.39, 0.61],
      [5.54, 0.07, 0.416, 0.729],
      [7.28, 0.36, 0.451, 0.694],
    ]) {
      const i = solidBox("paint", 12171429, -14.5 + s * 0.5, n, bayZ, s, e, c);
      i.userData.chart = [0, 2, 3, 4, 5];
    }
    for (const n of [-1, 1]) {
      const e = kit.box(parentGroup, "paint", 12298646, -14.268, 4.23, bayZ + 0.206 * n, 0.044, 2.1, 0.048);
      e.userData.uvOffset = [rng(), rng()];
    }
    if (x !== 5) {
      const n = kit.box(parentGroup, "concrete", 11445908, -14.393, 7.604, bayZ + 1.75, 0.214, 0.155, 3.504);
      n.userData.uvOffset = [x, 0.2];
      kit.box(parentGroup, "paint", 11705204, -14.37, 7.494, bayZ + 1.75, 0.27, 0.059, 3.5);
    }
  }
}
function buildArchWindowIronwork(parentGroup, kit, rng, bayIndex) {
  const ironColor = bayIndex % 2 ? 6771002 : 5985093,
    ringPoint = (x, ribAngle) => [...archWindowPoint(x, ribAngle), -0.218];
  extrudeArchRingMesh(parentGroup, kit, "rust", 9925977, 1.36, 1.426, -0.175, 0.107);
  extrudeArchRingMesh(parentGroup, kit, "iron", ironColor, 0.593, 0.627, -0.188, 0.068);
  for (let x = 0; x <= 8; x++) {
    const ribAngle = (x * Math.PI) / 8;
    kit.rod(
      parentGroup,
      "iron",
      ironColor,
      ringPoint(0.067, ribAngle),
      ringPoint(ARCH_WINDOW_RADIUS, ribAngle),
      x === 4 ? 0.029 : 0.019,
      6,
    );
    if (x > 0)
      kit.rod(parentGroup, "rust", 8084032, ringPoint(1.34, ribAngle), ringPoint(1.425, ribAngle), 0.032);
  }
  kit.rod(parentGroup, "iron", 6967101, [0, ARCH_CENTER_Y, -0.28], [0, ARCH_CENTER_Y, -0.151], 0.103, 16);
  for (let x = 0; x < 8; x++) {
    if (rng() < 0.47) continue;
    const ribAngle = (x * Math.PI) / 8,
      nextAngle = ((x + 1) * Math.PI) / 8,
      paneOutline = [
        ...archWindowArcPoints(0.61, ribAngle, nextAngle, 5),
        ...archWindowArcPoints(1.38, nextAngle, ribAngle, 5),
      ],
      paneGeometry = new ShapeGeometry(new Shape(paneOutline.map((i) => new Vector2(...i)))),
      paneUv = paneGeometry.attributes.uv;
    for (let i = 0; i < paneUv.count; i++)
      paneUv.setXY(i, (paneUv.getX(i) + 1.4) / 2.8, (paneUv.getY(i) - ARCH_CENTER_Y) / 1.44);
    const paneMesh = new Mesh(
      paneGeometry,
      kit.mat("pane", 12037514, {
        map: "/surface/glass.webp",
        side: 2,
        transparent: true,
        depthWrite: false,
        roughness: 0.31,
      }),
    );
    paneMesh.position.z = -0.212;
    paneMesh.renderOrder = 5;
    paneMesh.userData.noShadow = paneMesh.userData.noBake = true;
    parentGroup.add(paneMesh);
  }
}
function buildBoardedWindowPlanks(parentGroup, kit, rng, bayIndex) {
  const plankCount = bayIndex === 2 ? 5 : 8,
    slantSign = bayIndex === 2 ? -1 : 1;
  for (let plankIndex = 0; plankIndex < plankCount; plankIndex++) {
    const plankHeight = 0.125 + rng() * 0.106,
      plankLength = 2.35 + rng() * 0.58,
      plankY = 1.71 + plankIndex * 0.196,
      plankX = slantSign * (1.49 - plankLength / 2);
    if (plankIndex === 2 && bayIndex === 8) continue;
    const plankMesh = kit.box(
      parentGroup,
      "wood",
      plankIndex % 3 ? 11244926 : 7430734,
      plankX,
      plankY,
      -0.289 - plankIndex * 0.002,
      plankLength,
      plankHeight,
      0.032,
    );
    plankMesh.rotation.z = (rng() - 0.5) * 0.11 + 0.056 * slantSign;
    plankMesh.userData.uvOffset = [rng(), rng()];
    for (const nailX of [-0.84, 0.84]) {
      const nailY = plankY + (nailX - plankX) * Math.tan(plankMesh.rotation.z);
      kit.rod(parentGroup, "rust", 9203274, [nailX, nailY, -0.348], [nailX, nailY, -0.268], 0.009, 7);
    }
  }
  const braceMesh = kit.box(parentGroup, "wood", 8218708, -0.14, 2.19, -0.346, 2.96, 0.14, 0.043);
  braceMesh.rotation.z = -0.47 * slantSign;
}
function buildTiltedWindowGrille(parentGroup, kit, rng, bayIndex) {
  const cellHeight = ((ARCH_CENTER_Y - 1.5) * 2) / 7,
    grilleGroup = new Group();
  grilleGroup.position.set((bayIndex === 3 ? -1 : 1) * 0.852, 1.5 + (5 * cellHeight) / 2, -0.146);
  grilleGroup.rotation.x = bayIndex === 3 ? -0.52 : -0.224;
  grilleGroup.rotation.z = bayIndex === 3 ? -0.06 : 0.01;
  parentGroup.add(grilleGroup);
  for (const l of [-1, 1]) {
    kit.box(grilleGroup, "rust", 9400657, 1.136 * 0.5 * l, -cellHeight * 0.5, 0, 0.031, cellHeight, 0.046);
    kit.box(grilleGroup, "iron", 5325106, 0, l === -1 ? -cellHeight : 0, 0, 1.136, 0.039, 0.036);
    kit.rod(
      grilleGroup,
      "iron",
      7953205,
      [1.136 * 0.5 * l, -0.073, -0.044],
      [1.136 * 0.5 * l, 0.073, -0.044],
      0.026,
    );
  }
  kit.box(grilleGroup, "iron", 6771770, 0, -cellHeight * 0.5, 0, 1.136, 0.022, 0.031);
  kit.box(grilleGroup, "iron", 5064766, 0, -cellHeight * 0.5, 0, 0.022, cellHeight, 0.031);
  for (let l = 0; l < 2; l++) {
    const clipMesh = kit.box(grilleGroup, "rust", 9597530, 0.041 * l, -cellHeight, 0.061, 0.019, 0.046, 0.09);
    clipMesh.rotation.x = rng() * 0.09;
  }
}
function buildWallBreachBrickwork(parentGroup, kit, specRng) {
  const localRng = kit.rng(7460386),
    randRange = (E, F) => E + (F - E) * localRng(),
    pickFrom = (E) => E[floor(localRng() * E.length)],
    courseHeight = 0.0846,
    mainBrickRows = [],
    shortBrickRows = [];
  function createBrickSpec(E) {
    const F = specRng(),
      N = specRng(),
      W = specRng(),
      R = specRng(),
      G = specRng() - 0.5,
      _ = specRng() - 0.5,
      J = specRng() - 0.5;
    return {
      width: E,
      depth: F,
      shade: N,
      face: W,
      height: R,
      yaw: G,
      lean: _,
      fall: J,
      u: specRng(),
      v: specRng(),
    };
  }
  for (let E = 0; E < 65; E++) {
    const F = abs(0.043 + courseHeight * E - 2.27),
      N = max(0, floor((F - 0.25) * 1.13 + specRng() * 0.93)),
      W = [];
    for (let R = 0; R < min(5, N + 1 + (E < 7 ? 3 : 0)); R++)
      W.push(createBrickSpec(R === 0 && E % 2 ? 0.109 : 0.209 + specRng() * 0.034));
    mainBrickRows.push(W);
    if (E < 17) {
      const R = [];
      for (let G = 0; G < floor((18 - E) * 0.37 + specRng() * 1.27); G++)
        R.push(createBrickSpec(G === 0 && E % 2 ? 0.126 : 0.252));
      if (R.length) shortBrickRows.push(R);
    }
  }
  const clayMaterial = kit.mat("kilnClay", 16777215, {
      map: "/art/breach-clay.webp",
      normalMap: "/art/breach-clay-n.webp",
      repeat: true,
      size: 0.36,
      roughness: 0.92,
      bump: 0.84,
    }),
    clayTintColors = [15327434, 13745068, 15244931, 12030073, 14075052, 13346714, 16175284, 12889510];
  function createMeshBuilder(E, F, N = 0) {
    const W = [],
      R = [],
      G = [],
      _ = new Color(),
      J = new Vector3(),
      k = new Vector3(),
      y0 = new Vector3();
    let v0 = 0,
      c0 = 0;
    function V0(x0, l0 = 0, S0 = 0) {
      _.setHex(x0);
      v0 = l0;
      c0 = S0;
    }
    function p0(x0, l0, S0, u0 = 1, Y0 = 1) {
      J.fromArray(x0);
      k.fromArray(l0).sub(J);
      y0.fromArray(S0).sub(J);
      const n0 = k.cross(y0);
      if (n0.lengthSq() < 1e-17) return;
      const m0 = abs(n0.x),
        F0 = abs(n0.y),
        G0 = abs(n0.z),
        f1 = m0 > max(F0, G0) ? 2 : 0,
        j1 = F0 > max(m0, G0) ? 2 : 1;
      for (const S1 of u0 > 0 ? [x0, l0, S0] : [x0, S0, l0]) {
        W.push(S1[0], S1[1], S1[2]);
        R.push(v0 + S1[f1], c0 + S1[j1]);
        const g1 = (S1[3] ?? 1) * Y0;
        G.push(g1 * _.r, g1 * _.g, g1 * _.b);
      }
    }
    function a1(x0, l0, S0, u0, Y0 = 1, n0 = 1) {
      p0(x0, l0, S0, Y0, n0);
      p0(S0, u0, x0, Y0, n0);
    }
    function U() {
      const x0 = new BufferGeometry();
      for (const [S0, u0, Y0] of [
        ["position", W, 3],
        ["uv", R, 2],
        ["color", G, 3],
      ])
        x0.setAttribute(S0, new Float32BufferAttribute(u0, Y0));
      x0.computeVertexNormals();
      const l0 = new Mesh(x0, F);
      l0.name = E;
      l0.userData.coating = N;
      parentGroup.add(l0);
    }
    return {
      color: V0,
      triangle: p0,
      quad: a1,
      finish: U,
    };
  }
  const clayBuilder = createMeshBuilder("Spalled red clay", clayMaterial),
    limeBuilder = createMeshBuilder("Lime and aggregate", kit.mat("concrete")),
    renderBuilder = createMeshBuilder("Broken render", kit.mat("plaster"), 3),
    scratchBuilder = createMeshBuilder("Exposed scratch coat", kit.mat("screed"));
  limeBuilder.color(13482656);
  renderBuilder.color(15721163);
  scratchBuilder.color(14337701);
  function buildBreachEdge(E, F) {
    const N = F > 0 ? -1.75 : 1.42,
      W = F > 0 ? 0.286 : 0.049,
      R = (U, x0, l0, S0 = 1) => [N + F * U, x0, l0, S0],
      G = E.map((U) => U.reduce((x0, l0) => x0 + l0.width, 0)),
      _ = E.length - 1,
      J = G.map((U, x0) =>
        max(W, U * 0.68 + (G[x0 - 1] ?? U) * 0.16 + (G[x0 + 1] ?? U) * 0.16 + randRange(-0.026, 0.028)),
      );
    for (let U = 1; U <= _; U++) J[U] = min(J[U], J[U - 1] + 0.139);
    const k = F === 1 ? 5.535 : E.length * courseHeight - 0.005;
    function y0(U) {
      return max(0, min(_, floor(U / courseHeight)));
    }
    function v0(U) {
      return J[y0(U)];
    }
    let c0;
    function V0(U, x0) {
      const l0 = [],
        S0 = max(W - 0.013, J[U] - 0.064),
        u0 = randRange(-0.018, -0.012),
        Y0 = randRange(0.52, 0.77);
      l0.push(R(-0.009, x0, u0, Y0));
      for (const n0 of [0, 0.16, 0.29, 0.48, 0.72, 0.84, 1]) {
        const m0 = S0 + randRange(-0.021, 0.013) - n0 * 0.044,
          F0 = u0 + (-0.384 - u0) * n0;
        l0.push(R(max(W - 0.016, m0), x0, F0, n0 === 0 ? Y0 : randRange(0.53, 0.96)));
      }
      l0.push(R(-0.009, x0, -0.384, 0.77));
      if (c0)
        for (let n0 = 0; n0 < l0.length; n0++) {
          const m0 = (n0 + 1) % l0.length;
          limeBuilder.quad(c0[n0], c0[m0], l0[m0], l0[n0], F);
        }
      else for (let n0 = 2; n0 < l0.length; n0++) limeBuilder.triangle(l0[0], l0[n0 - 1], l0[n0], -F);
      c0 = l0;
    }
    for (let U = 0; U <= _; U++) {
      V0(U, U ? U * courseHeight + 0.001 : -0.008);
      V0(U, U * courseHeight + 0.042);
      V0(U, U === _ ? k : (U + 1) * courseHeight - 0.003);
    }
    for (let U = 2; U < c0.length; U++) limeBuilder.triangle(c0[0], c0[U - 1], c0[U], F);
    function p0(U, x0, l0, S0, u0, Y0 = false) {
      const n0 = l0 - x0,
        m0 = 0.071 + U.height * 0.006,
        F0 = S0 * courseHeight + 0.042,
        G0 = u0 ? randRange(-0.013, 0.018) : 0,
        f1 = Y0 ? -0.117 - U.depth * 0.017 : -0.003 + U.face * 0.011 + G0 * 0.38,
        j1 = Y0 ? -0.392 : u0 ? -0.108 - U.depth * 0.015 : -0.045,
        S1 = (u0 ? 0.038 : 0.008) * U.fall,
        g1 = u0 ? min(n0 * 0.27, 0.045) : 0.014,
        Z1 = [
          [randRange(0.002, 0.012), 0],
          [0.47 * n0, randRange(-0.002, 0.003)],
          [n0 - randRange(0.006, g1), randRange(-0.002, 0.003)],
          [n0, 0.006 + randRange(0, g1 * 0.46)],
          [n0 + randRange(-g1 * 0.4, 0.005), m0 * 0.51],
          [n0 - randRange(0.001, 0.006), m0 - 0.004 - randRange(0.001, g1 * 0.48)],
          [n0 - randRange(0.006, g1 * 1.14), m0],
          [n0 * 0.43, m0 - randRange(0, u0 ? 0.009 : 0.003)],
          [randRange(0.004, 0.015), m0],
          [0, m0 - randRange(0.006, 0.016)],
          [0, randRange(0.004, 0.01)],
        ],
        o1 = clayTintColors[floor(U.shade * clayTintColors.length)];
      clayBuilder.color(o1, 0.36 * U.u, 0.36 * U.v);
      const D1 = [],
        ot = [],
        _1 = [],
        ho = randRange(0.73, 1.08);
      for (const [N0, k0] of Z1) {
        const T0 = N0 / n0,
          F1 = k0 / m0 - 0.5,
          e1 = f1 + 0.008 * (U.yaw * F1 + U.lean * (T0 - 0.5)),
          T1 = randRange(0.0015, 0.0067),
          nt = x0 + N0 + F1 * S1 * T0,
          it = F0 + F1 * m0 + (T0 - 0.5) * U.fall * 0.019;
        D1.push(
          R(nt + T1 * (1 - 2 * T0), it - 2 * T1 * F1, e1 + randRange(-0.001, 0.001), ho * randRange(0.76, 1)),
        );
        ot.push(R(nt, it, e1 - T1 * 1.2, ho * randRange(0.69, 1.03)));
        const kt = u0 ? T0 * T0 * randRange(-0.035, 0.025) : 0.001;
        _1.push(R(nt + kt, it + randRange(-0.003, 0.003), j1 + randRange(-0.007, 0.003), u0 ? 0.88 : 0.43));
      }
      const A2 = R(x0 + n0 * 0.5, F0, f1 - 6e-4, ho);
      for (let N0 = 0; N0 < D1.length; N0++) {
        const k0 = (N0 + 1) % D1.length;
        clayBuilder.triangle(A2, D1[N0], D1[k0], F);
        clayBuilder.quad(D1[N0], ot[N0], ot[k0], D1[k0], F, randRange(0.84, 1.17));
        if (!u0 || N0 < 2 || N0 > 5) clayBuilder.quad(ot[N0], _1[N0], _1[k0], ot[k0], F, 0.79);
      }
      if (!u0) return;
      let qt = ot;
      for (let N0 = 1; N0 <= 4; N0++) {
        const k0 = N0 === 4 ? _1 : [];
        if (N0 < 4)
          for (let T0 = 2; T0 <= 6; T0++) {
            const F1 = N0 * 0.25,
              e1 = ot[T0],
              T1 = _1[T0],
              nt = randRange(-0.027, 0.023) * F,
              it = randRange(-0.005, 0.005);
            k0[T0] = [
              e1[0] + F1 * (T1[0] - e1[0]) + nt,
              e1[1] + F1 * (T1[1] - e1[1]) + it,
              e1[2] + F1 * (T1[2] - e1[2]) + randRange(-0.004, 0.004),
              randRange(0.62, 1.11),
            ];
          }
        for (let T0 = 2; T0 < 6; T0++)
          clayBuilder.quad(qt[T0], k0[T0], k0[T0 + 1], qt[T0 + 1], F, randRange(0.81, 1.19));
        if (N0 > 1) {
          clayBuilder.triangle(ot[2], k0[2], qt[2], F, 0.86);
          clayBuilder.triangle(ot[6], qt[6], k0[6], F, 0.87);
        }
        qt = k0;
      }
      const Jt = R(x0 + n0 * 0.5, F0, j1, 0.71);
      for (let N0 = 0; N0 < _1.length; N0++) clayBuilder.triangle(Jt, _1[N0], _1[(N0 + 1) % _1.length], -F);
    }
    for (const [U, x0] of E.entries()) {
      const l0 = J[U];
      let S0 = 0;
      for (let u0 = 0; u0 < x0.length; u0++) {
        const Y0 = x0[u0],
          n0 = u0 === x0.length - 1 || l0 - S0 - Y0.width < 0.083,
          m0 = n0 ? l0 : S0 + Y0.width;
        if (m0 > W - 0.058) {
          p0(Y0, S0 + 0.004, m0 - 0.004, U, n0);
          if (n0) p0(Y0, max(0, m0 - 0.216), m0 + randRange(-0.045, 0.027), U, true, true);
        }
        if (n0) break;
        S0 = m0;
      }
    }
    for (let U = 1; U < E.length; U++) {
      const x0 = min(J[U - 1], J[U]) - 0.061;
      if (x0 < W) continue;
      const l0 = U * courseHeight;
      let S0;
      for (let u0 = W - 0.037; u0 < x0; u0 += randRange(0.019, 0.046)) {
        const Y0 = randRange(0.004, 0.011),
          n0 = randRange(-0.011, -0.003),
          m0 = randRange(-0.005, 0.009),
          F0 = [
            R(u0, l0 + n0, -0.024, 0.5),
            R(u0, l0 + n0, m0 - 0.003, 0.74),
            R(u0, l0 + randRange(-0.003, 0.003), m0, randRange(0.8, 1.06)),
            R(u0, l0 + Y0, m0 - 0.004, 0.83),
            R(u0, l0 + Y0, -0.024, 0.6),
          ];
        if (S0)
          for (let G0 = 1; G0 < F0.length; G0++) limeBuilder.quad(S0[G0 - 1], F0[G0 - 1], F0[G0], S0[G0], F);
        S0 = F0;
      }
    }
    function a1(U, x0, l0) {
      const S0 = Math.ceil((x0 - U) / 0.021),
        u0 = F > 0 ? 0.21 : -0.017;
      let Y0;
      for (let n0 = 0; n0 <= S0; n0++) {
        const m0 = U + (n0 * (x0 - U)) / S0,
          F0 = l0(m0) + 0.016 * sin(m0 * 34) + 0.014 * sin(m0 * 67) + randRange(-0.017, 0.017),
          G0 = min(v0(m0), v0(m0 + 0.021), v0(m0 - 0.021)) - 0.032,
          f1 = max(u0 + 0.032, min(F0, G0)),
          j1 = f1 - randRange(0.005, 0.023),
          S1 = 0.031 + 0.0029 * sin(m0 * 18) + randRange(-0.001, 0.002),
          g1 = randRange(0.012, 0.019),
          Z1 = [
            R(u0, m0, 0.026, 0.87),
            R(j1 - 0.005, m0, S1, 0.95),
            R(j1, m0, S1 - 0.005, 0.72),
            R(j1 + randRange(-0.004, 0.005), m0, g1, 0.7),
            R(f1, m0, g1 - 0.002, 0.96),
            R(f1 + randRange(-0.013, 0.018), m0, -0.012, 0.73),
            R(f1 - 0.002, m0, -0.043, 0.55),
          ];
        if (Y0)
          for (let o1 = 0; o1 < Z1.length - 1; o1++)
            (o1 < 2 ? renderBuilder : scratchBuilder).quad(Y0[o1], Y0[o1 + 1], Z1[o1 + 1], Z1[o1], F);
        if (!n0 || n0 === S0) {
          const o1 = R(u0, m0, -0.041);
          for (let D1 = 1; D1 < Z1.length; D1++) scratchBuilder.triangle(o1, Z1[D1 - 1], Z1[D1], n0 ? F : -F);
        }
        Y0 = Z1;
      }
    }
    if (F > 0) {
      a1(
        -0.011,
        0.841,
        (U) => 0.36 + 0.38 * max(0, 1.07 - U * 1.43) + 0.079 * sin(16 * U) + 0.12 * sin(U * 8 + 0.4),
      );
      a1(0.83, 3.456, (U) => 0.296 + 0.054 * sin(7 * U) + 0.066 * cos(10 * U + 0.15));
      a1(3.45, 5.547, (U) => 0.31 + 0.24 * (U - 3.45) + 0.106 * sin(8 * U) + 0.046 * cos(19 * U));
    } else
      a1(
        -0.012,
        k - 0.034,
        (U) => 0.083 + 0.49 * max(0, 1.18 - U) + 0.096 * sin(11 * U) + 0.061 * cos(28 * U),
      );
    return (U) => N + F * v0(U);
  }
  const edgeProfilePositive = buildBreachEdge(mainBrickRows, 1),
    edgeProfileNegative = buildBreachEdge(shortBrickRows, -1);
  for (const E of [limeBuilder, clayBuilder, renderBuilder, scratchBuilder]) E.finish();
  const rustColors = [12886666, 9598302, 11636598, 12621947],
    randomRustMaterial = () => kit.mat("rust", pickFrom(rustColors));
  function addTubeFromPoints(E, F, N, W = randomRustMaterial(), R = 6) {
    const G = new CatmullRomCurve3(E.map((V0) => new Vector3(...V0))),
      _ = new TubeGeometry(G, N, F, R),
      J = _.attributes.uv,
      k = G.getLength(),
      y0 = localRng(),
      v0 = localRng();
    for (let V0 = 0; V0 < J.count; V0++) J.setXY(V0, y0 + J.getX(V0) * k * 2, v0 + J.getY(V0) * F * 8);
    const c0 = new Mesh(_, W);
    if (F < 0.006) c0.userData.noBake = true;
    parentGroup.add(c0);
    return G;
  }
  function addRebarBar(E, F, N, W) {
    const R = new Vector3(...E),
      G = new Vector3(...F),
      _ = R.clone().lerp(G, 0.5),
      J = G.sub(R),
      k = kit.box(parentGroup, "rust", pickFrom(rustColors), _.x, _.y, _.z, N, J.length() + 0.008, W);
    k.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), J.normalize());
    k.userData.uvOffset = [localRng(), localRng()];
    const y0 = kit.box(
      parentGroup,
      "iron",
      7694421,
      0,
      0,
      W * 0.46,
      N + 0.017,
      k.geometry.parameters.height,
      0.006,
    );
    k.add(y0);
    y0.userData.uvOffset = [localRng(), localRng()];
  }
  kit.box(parentGroup, "iron", 4931891, 0, 5.51, -0.186, 2.94, 0.09, 0.07);
  kit.box(parentGroup, "rust", 12031095, 0, 5.481, -0.142, 2.94, 0.017, 0.022);
  const chainPointRows = [[], []],
    X = [];
  for (let E = 0; E < 6; E++) {
    const F = specRng() * 1.53 + 0.62,
      N = specRng() - 0.5,
      W = specRng() - 0.5;
    X.push([specRng(), specRng()]);
    const R = -1.42 + 0.568 * E,
      G = [R, 5.525, -0.187],
      _ = [R + W * 0.045, 4.83 + R * 0.078, -0.186],
      J = [R + W * 0.17, 4.12 - R * 0.265, -0.191 + N * 0.138];
    chainPointRows[0].push(_);
    chainPointRows[1].push(J);
    addRebarBar(G, _, 0.021, 0.051);
    if (E !== 3) addRebarBar(_, J, 0.019, 0.049);
    const k = E === 3 ? _ : J,
      y0 = E === 3 ? 0.475 : 0.074 + max(0, F - (5.53 - k[1])),
      v0 = [k[0] + W * 0.48 * y0, k[1] - y0, k[2] + N * y0 * 0.52];
    addRebarBar(k, v0, 0.017, 0.039);
    const c0 = kit.rod(
      parentGroup,
      "iron",
      6967877,
      [_[0], _[1], _[2]],
      [_[0], _[1], _[2] + 0.042],
      0.012,
      8,
    );
    c0.userData.uvOffset = [localRng(), localRng()];
  }
  for (const E of chainPointRows)
    for (let F = 1; F < E.length; F++) addRebarBar(E[F - 1], E[F], 0.023, 0.047);
  function addDanglingRebar(E, F, N, W, R) {
    const G = E === 1 ? edgeProfilePositive(F) : edgeProfileNegative(F),
      _ = ([c0, V0, p0]) => [G + E * c0, F + V0, N + p0],
      J = [[-0.157, 0, 0], [-0.041, 0, 0], ...W].map(_),
      k = addTubeFromPoints(J, R, 21, randomRustMaterial(), 8);
    for (let c0 = 0.24; c0 < 0.96; c0 += 0.026 / k.getLength()) {
      const V0 = k.getPointAt(c0),
        p0 = k.getPointAt(c0 + 0.004);
      kit.rod(
        parentGroup,
        "rust",
        pickFrom(rustColors),
        V0.toArray(),
        p0.toArray(),
        R + 0.0017,
        6,
      ).userData.noBake = true;
    }
    const y0 = k.getPointAt(1),
      v0 = kit.rod(parentGroup, "iron", 10253912, k.getPointAt(0.989).toArray(), y0.toArray(), R * 1.03, 7);
    v0.userData.uvOffset = [localRng(), localRng()];
    return k;
  }
  const rebarCurveA = addDanglingRebar(
      -1,
      courseHeight * 9,
      -0.094,
      [
        [0.13, 0.004, 0.012],
        [0.259, -0.034, 0.09],
        [0.39, -0.051, 0.15],
        [0.55, 0.007, 0.21],
      ],
      0.011,
    ),
    rebarCurveB = addDanglingRebar(
      -1,
      courseHeight * 12,
      -0.22,
      [
        [0.098, 0.013, 0.017],
        [0.255, 0.047, 0.021],
        [0.324, 0.031, 0.083],
        [0.461, -0.072, 0.174],
      ],
      0.0083,
    );
  addDanglingRebar(
    -1,
    courseHeight * 7,
    -0.31,
    [
      [0.11, 0.005, 0.014],
      [0.147, 0.052, 0.041],
      [0.151, 0.103, 0.08],
    ],
    0.0078,
  );
  const rebarCurveC = addDanglingRebar(
    1,
    courseHeight * 6,
    -0.12,
    [
      [0.083, 0.002, 0.003],
      [0.165, 0.071, 0.089],
      [0.168, 0.126, 0.093],
      [0.145, 0.162, 0.113],
    ],
    0.009,
  );
  addDanglingRebar(
    1,
    courseHeight * 10,
    -0.23,
    [
      [0.091, -0.011, 0.005],
      [0.198, -0.013, 0.018],
      [0.259, -0.098, 0.033],
    ],
    0.007,
  );
  addDanglingRebar(
    1,
    courseHeight * 47,
    -0.136,
    [
      [0.114, 0.022, 0.005],
      [0.233, 0.002, 0.088],
      [0.28, -0.091, 0.23],
    ],
    0.009,
  );
  const curvePointAt = (E, F) => E.getPointAt(F).toArray(),
    rebarPointA = curvePointAt(rebarCurveA, 0.43),
    rebarPointB = curvePointAt(rebarCurveB, 0.66);
  addTubeFromPoints(
    [
      rebarPointB,
      [rebarPointB[0] + 0.018, rebarPointB[1] + 0.044, rebarPointB[2]],
      [rebarPointB[0] + 0.007, rebarPointB[1] + 0.047, rebarPointB[2] - 0.032],
      [rebarPointB[0] - 0.009, rebarPointB[1] - 0.115, rebarPointB[2] - 0.03],
      [rebarPointA[0] - 0.018, rebarPointA[1] + 0.024, rebarPointA[2]],
      rebarPointA,
      [rebarPointA[0] + 0.097, rebarPointA[1] - 0.07, rebarPointA[2] + 0.026],
      [rebarPointA[0] + 0.093, rebarPointA[1] - 0.14, rebarPointA[2] + 0.112],
      [rebarPointA[0] - 0.095, rebarPointA[1] - 0.159, rebarPointA[2] + 0.164],
      [rebarPointA[0] - 0.19, rebarPointA[1] - 0.271, rebarPointA[2] + 0.214],
    ],
    0.0033,
    42,
  );
  const rebarPointC = curvePointAt(rebarCurveC, 0.52);
  addTubeFromPoints(
    [
      rebarPointC,
      [rebarPointC[0] + 0.042, rebarPointC[1] + 0.062, rebarPointC[2] + 0.004],
      [rebarPointC[0] + 0.098, rebarPointC[1] + 0.042, rebarPointC[2] + 0.027],
      [rebarPointC[0] + 0.059, rebarPointC[1] - 0.009, rebarPointC[2] + 0.044],
      [rebarPointC[0], rebarPointC[1] - 0.015, rebarPointC[2] - 0.006],
      [rebarPointC[0] - 0.095, rebarPointC[1] - 0.121, rebarPointC[2] + 0.127],
    ],
    0.0031,
    24,
  );
}
function createWallSlabHelpers(parentGroup, kit) {
  const rng = kit.rng(13697290),
    addChartedBox = (l, a, n, e, s, c, i, p, b = 0) => {
      const boxMesh = kit.box(parentGroup, l, a, n, e, s, c, i, p);
      Object.assign(boxMesh.userData, {
        coating: b,
        chart: true,
        uvOffset: [rng() * 4, rng() * 3],
      });
      return boxMesh;
    };
  return {
    solid: addChartedBox,
    beam: (l, a, n, e, s, c) => addChartedBox("ceiling", 15263200, l, a, n, e, s, c),
    rough: (l, a, n, e, s, c) => addChartedBox("concrete", 15724004, l, a, n, e, s, c),
    plaster: (l, a, n, e, s, c, i = 1, p = "plaster", b = 15920870) =>
      addChartedBox(p, b, l, a, n, e, s, c, i),
  };
}
function buildPoolHallShell(parentGroup, kit) {
  const wallHelpers = createWallSlabHelpers(parentGroup, kit),
    { plaster: plasterBox, beam: beamBox, solid: solidBox, rough: roughBox } = wallHelpers,
    quarterTurn = Math.PI / 2;
  for (const [a, n, e, s, c = 0] of [
    [-14.695, 0, 0.39, 35],
    [5.65, 0, 0.3, 35, -0.2],
    [-4.5, -17.7, 20.8, 0.4],
    [-4.5, 17.7, 20.8, 0.4],
    [8.2, 0, 4.78, 21.6, -0.2],
  ])
    kit.box(parentGroup, "concrete", 9468777, a, (c - 2.94) / 2, n, e, 2.94 + c, s);
  for (const a of [-14, 14]) kit.box(parentGroup, "concrete", 9468777, 5.65, -0.1, a, 0.3, 0.2, 6.6);
  kit.box(parentGroup, "concrete", 9468777, 10.45, -0.1, 0, 0.29, 0.2, 21.6);
  for (const a of [-10.65, 10.65]) kit.box(parentGroup, "concrete", 9468777, 8.05, -0.1, a, 4.51, 0.2, 0.3);
  buildWestArcadeBays(parentGroup, kit, wallHelpers);
  for (const a of [-1, 1]) {
    const n = a === -1 ? 4 : 5,
      e =
        a < 0
          ? [
              [-14.9, -7.5],
              [-5.3, 5.9],
            ]
          : [[-14.9, 5.9]];
    for (const [s, c] of e) {
      const i = (s + c) * 0.5,
        p = c - s,
        b = plasterBox(i, 3.91, 17.7 * a, p, 7.82, 0.4, 3, "damaged");
      b.userData.chart = a < 0 ? [0, 1, 4, 5] : [n];
      b.userData.density = 22;
      b.userData.uvOffset[1] = 0.44;
      const h = solidBox("concrete", 9996405, i, 0.073, 17.473 * a, p, 0.146, 0.054);
      h.userData.chart = [n];
      kit.block(i, 17.7 * a, p, 0.4);
    }
    if (a < 0) {
      const s = plasterBox(-6.4, 5.135, -17.7, 2.2, 5.37, 0.4, 3, "damaged");
      s.userData.chart = [3, 4, 5];
    }
    for (let s = 0; s < 32; s++) {
      const c = (s + 0.5) / 16 - 1,
        i = 3.4 * (1 - c * c) + 0.21,
        p = plasterBox(-4.5 + c * 10, 7.82 + i * 0.5, 17.7 * a, 0.625, i, 0.4, 0, "ceiling");
      p.userData.chart = [n];
      p.userData.uvOffset = [s * 0.625, 0];
    }
  }
  buildDolphinMosaicWall(parentGroup, kit);
  for (const [a, n] of [
    [-12.75, 9.5],
    [-3.5, 5],
    [3.5, 5],
    [12.75, 9.5],
  ]) {
    const e = plasterBox(5.65, 2.66, a, 0.3, 5.32, n, 1, Math.abs(a) < 5 ? "damaged" : "plaster");
    e.userData.uvOffset = [a * 0.76 + 0.3, 2.99];
    e.userData.chart = [0, 1, 4, 5];
    kit.block(5.65, a, 0.3, n);
  }
  for (const a of [-7, 0, 7]) {
    plasterBox(5.65, 3.9, a, 0.3, 2.84, 2, 1, "plaster");
    buildIronDoorFrame(parentGroup, kit, 5.65, a, 2, -quarterTurn, a + 24);
  }
  buildEastWallWindowBays(parentGroup, kit, wallHelpers);
  beamBox(8.15, 3.575, 0, 5.02, 0.25, 21.67).userData.chart = [3];
  for (const a of [-10.65, 10.65]) plasterBox(8.2, 1.725, a, 4.8, 3.45, 0.3, 2, "plaster");
  for (const a of [-3.5, 3.5]) {
    for (const [n, e] of [
      [6.325, 1.05],
      [9.325, 1.95],
    ]) {
      plasterBox(n, 1.725, a, e, 3.45, 0.3, 2, "paint");
      kit.block(n, a, e, 0.3);
    }
    plasterBox(7.6, 2.965, a, 1.5, 0.97, 0.3, 0, "paint");
    buildIronDoorFrame(parentGroup, kit, 7.6, a, 1.5, 0, a * 4 + 77);
  }
  for (const a of [-7, 0, 7]) {
    plasterBox(10.45, 0.455, a, 0.3, 0.91, 7, 2);
    plasterBox(10.45, 3.225, a, 0.3, 0.45, 7, 0, "ceiling");
    for (const n of [-1, 1]) plasterBox(10.45, 1.955, a + n * 2.64, 0.3, 2.09, 1.72, 2, "paint");
    roughBox(10.45, 0.95, a, 0.42, 0.08, 3.56);
    buildBrokenWindowWall(parentGroup, kit, {
      x: 10.49,
      y: 1.995,
      z: a,
      yaw: -quarterTurn,
      width: 3.56,
      height: 2.01,
      cols: 6,
      rows: 4,
      seed: 170 + a * 5,
      loss: a === 0 ? 0.12 : 0.29,
    });
    beamBox(8.05, 3.356, a, 4.5, 0.188, 0.18);
  }
  kit.block(10.45, 0, 0.3, 21.6);
  for (const a of [-10.65, 10.65]) kit.block(8.2, a, 4.8, 0.3);
  kit.block(-14.69, 0, 0.38, 35.6);
}
function buildEastWallWindowBays(parentGroup, kit, { plaster: plasterBox, rough: roughBox }) {
  const rng = kit.rng(271121);
  function addPlasterPanel(x, l, a, n) {
    const e = plasterBox(5.65, (a + n) * 0.5, x, 0.3, n - a, l, 1, "plaster");
    e.userData.chart = [1, 2, 3, 4, 5];
    return e;
  }
  addPlasterPanel(0, 35, 7.68, 7.82);
  for (let x = 0; x < 10; x++) {
    const l = (x + 0.5) * 3.5 - 17.5,
      a = x === 0 || x === 8,
      n = x === 0 ? 2.45 : a ? 2.63 : 2.68,
      e = x === 0 ? 5.6 : a ? 5.95 : x === 9 ? 6.86 : 7.23,
      s = x === 0 ? l - 0.1 : l;
    for (const c of [-1, 1]) {
      const i = s + c * n * 0.5,
        p = l + 1.75 * c;
      addPlasterPanel((i + p) * 0.5, Math.abs(p - i), 5.32, 7.68);
      const b = kit.box(
        parentGroup,
        "paint",
        12038039,
        5.488,
        (e + 7.68) * 0.5,
        i + 0.038 * c,
        0.047,
        7.68 - e,
        0.084,
      );
      b.userData.uvOffset = [rng(), rng()];
    }
    addPlasterPanel(s, n, 5.32, e);
    roughBox(5.641, e - 0.045, s, 0.436, 0.089, n + 0.13);
    kit.box(parentGroup, "iron", 7825491, 5.487, e - 0.057, s, 0.055, 0.039, n + 0.207);
    buildBrokenWindowWall(parentGroup, kit, {
      x: 5.687,
      y: (e + 7.68) * 0.5,
      z: s,
      yaw: -Math.PI * 0.5,
      width: n,
      height: 7.68 - e,
      cols: 5,
      rows: a ? 4 : x === 9 ? 2 : 1,
      seed: 89138 + x * 7,
      loss: 0.21 + rng() * 0.31,
    });
    if (x === 2 || x === 5 || x === 9) {
      const c = kit.box(parentGroup, "wood", 9006677, 5.552, e + 0.23, l, 0.041, 0.148, 2.91);
      c.rotation.x = -0.077 + rng() * 0.22;
    }
  }
}
function buildDolphinMosaicWall(parentGroup, kit) {
  const mosaicMesh = kit.box(parentGroup, "plaster", 16777215, -6.32, 6.49, -17.438, 11.32, 4.62, 0.13);
  mosaicMesh.material = kit.mat("dolphins", 16777215, {
    map: "/surface/mosaic.webp",
    roughness: 0.43,
  });
  mosaicMesh.geometry = mosaicMesh.geometry.clone();
  const mosaicUv = mosaicMesh.geometry.attributes.uv;
  for (let c = 16; c < 20; c++) mosaicUv.setXY(c, mosaicUv.getX(c) / 11.32, mosaicUv.getY(c) / 4.62);
  Object.assign(mosaicMesh.userData, {
    chart: [4],
    density: 26,
  });
  for (const c of [-1, 1]) {
    const i = -6.32 + c * 5.776,
      p = 6.49 + c * (4.62 * 0.5 + 0.106);
    kit.box(parentGroup, "paint", 12037018, i, 6.49, -17.416, 0.226, 4.62 + 0.44, 0.174);
    kit.box(parentGroup, "paint", 15656919, -6.32, p, -17.39, 11.32 + 0.07, 0.206, 0.224);
    for (const b of [-0.08, 0.056]) {
      kit.box(parentGroup, "lagoon", 7505280, i + c * b, 6.49, -17.306, 0.024, 4.62 + 0.38, 0.045);
      kit.box(parentGroup, "paint", 13155227, -6.32, p + c * b, -17.252, 11.32 + 0.4, 0.045, 0.072);
    }
    for (const b of [-1, 1]) {
      const h = 6.49 + b * 2.415;
      kit.box(parentGroup, "concrete", 15523271, i, h, -17.3, 0.288, 0.281, 0.172);
      kit.box(parentGroup, "paint", 9600074, i, h, -17.2, 0.174, 0.174, 0.038).rotation.z = Math.PI / 4;
      kit.rod(parentGroup, "iron", 6647907, [i, h, -17.185], [i, h, -17.158], 0.065, 8);
    }
  }
  for (const c of [-12.24, -0.39]) {
    kit.block(c, -17.32, 0.37, 0.31);
    kit.box(parentGroup, "plaster", 13024177, c, 4.375, -17.39, 0.24, 8.75, 0.22);
    const i = kit.box(parentGroup, "concrete", 15457224, c, 3.98, -17.265, 0.39, 0.255, 0.32);
    i.userData.chart = true;
    for (const p of [0.23, 0.37, 4.17, 8.588])
      kit.box(parentGroup, "paint", 15261646, c, p, -17.32, 0.37, 0.111, 0.31);
  }
  const doorGroup = new Group();
  doorGroup.position.set(-6.4, 0, -17.481);
  parentGroup.add(doorGroup);
  const rng = kit.rng(390401),
    addDoorBox = (c, i, p, b, h, m, w, g) => kit.box(doorGroup, c, i, p, b, h, m, w, g);
  addDoorBox("iron", 3616811, 0, 2.79, 0, 2.19 + 0.1, 0.66, 0.059);
  for (const c of [-1, 1]) {
    const i = c * 0.535,
      p = c * 1.072,
      b = new Group();
    b.position.set(p, 0, 0.002);
    b.rotation.y = c * (c < 0 ? 1.32 : 1.518);
    doorGroup.add(b);
    const h = (g, y, M, z, v, A, j, S) => kit.box(b, g, y, M - p, z, v, A, j, S),
      m = i - p,
      w = b.rotation.y;
    kit.block(
      -6.4 + p + m * Math.cos(w) + 0.074 * Math.sin(w),
      -17.479 - m * Math.sin(w) + 0.074 * Math.cos(w),
      1.08,
      0.17,
      w,
    );
    h("wood", 4742237, i, 1.21, 0.041, 1.06, 2.4, 0.08);
    for (let g = 0; g < 9; g++) {
      const y = i - 0.465 + g * 0.116,
        M = h("wood", rng() > 0.15 ? 7440512 : 8547156, y, 1.19, 0.084, 0.114, 2.33, 0.034);
      M.userData.uvOffset = [rng(), rng()];
      const z = M.geometry.clone(),
        v = z.getAttribute("uv");
      for (let A = 0; A < v.count; A++) v.setXY(A, v.getY(A), v.getX(A));
      M.geometry = z;
    }
    for (const g of [1.32, 0.19, 2.29]) h("paint", 7504251, i, g, -0.021, 1.06, 0.139, 0.058);
    for (const g of [-0.47, 0.47]) h("paint", 6256753, i + g, 1.2, -0.009, 0.122, 2.37, 0.061);
    for (const g of [0.143, 1.019, 1.186, 2.287]) {
      h("paint", 6386027, i, g, 0.127, 1.05, 0.121, 0.043);
      for (const y of [-0.35, 0.35])
        kit.rod(b, "rust", 12159333, [i + y - p, g, 0.145], [i + y - p, g, 0.16], 0.009, 8);
    }
    for (const g of [-0.46, 0.46]) h("paint", 6648165, i + g, 1.22, 0.119, 0.122, 2.39, 0.041);
    for (const g of [0.24, 1.28, 2.14]) h("iron", 4995626, i + c * 0.39, g, 0.159, 0.299, 0.045, 0.021);
    addDoorBox("paint", 14866118, c * 1.164, 1.588, 0.13, 0.154, 3.176, 0.246);
    h("iron", 5654842, c * 0.102, 1.19, 0.17, 0.09, 0.278, 0.066);
    kit.rod(b, "metal", 9334863, [c * 0.102 - p, 1.239, 0.16], [c * 0.102 - p, 1.239, 0.245], 0.021);
    kit.rod(b, "metal", 10848601, [c * 0.102 - p, 1.239, 0.245], [c * 0.252 - p, 1.2, 0.245], 0.017, 10);
  }
  addDoorBox("glass", 5328711, 0, 2.8, 0.041, 2.21, 0.55, 0.033);
  for (let c = -5; c <= 5; c++) addDoorBox("iron", 5787459, c * 0.204, 2.78, 0.082, 0.021, 0.55, 0.037);
  addDoorBox("paint", 9668470, 0, 3.148, 0.125, 2.52, 0.184, 0.302);
  addDoorBox("iron", 7363135, 0, 2.469, 0.104, 2.26, 0.105, 0.17);
  for (const c of [-1, 1]) {
    addDoorBox("iron", 7172452, c * 1.077, 1.236, -0.188, 0.044, 2.47, 0.447);
    addDoorBox("paint", 9739917, c * 1.134, 1.26, -0.429, 0.133, 2.52, 0.052);
  }
  addDoorBox("iron", 6449497, 0, 2.437, -0.32, 2.36, 0.055, 0.22);
  addDoorBox("metal", 9732961, 0, 0.008, -0.205, 2.2, 0.016, 0.456);
}
function buildIronDoorFrame(parentGroup, kit, posX, posZ, frameWidth, yaw, seed) {
  const doorGroup = new Group();
  doorGroup.position.set(posX, 0, posZ);
  doorGroup.rotation.y = yaw;
  parentGroup.add(doorGroup);
  const rng = kit.rng(seed),
    addIronBar = (e, s, c, i, p, b, h = 6054744) => kit.box(doorGroup, "iron", h, e, s, c, i, p, b);
  for (const e of [-1, 1]) {
    addIronBar(e * (frameWidth / 2 - 0.022), 1.24, 0, 0.044, 2.48, 0.315);
    addIronBar(0, 2.459, e * 0.134, frameWidth, 0.042, 0.044);
    for (const s of [-1, 1]) {
      addIronBar(e * (frameWidth / 2 + 0.011), 1.27, 0.161 * s, 0.091, 2.54, 0.022);
      addIronBar(e * (frameWidth / 2 - 0.026), 1.24, 0.175 * s, 0.012, 2.47, 0.012, 4474942);
      if (e === 1) addIronBar(0, 2.5, 0.161 * s, frameWidth, 0.077, 0.022);
      for (const c of [0.23, 1.08, 2.12])
        kit.rod(
          doorGroup,
          "rust",
          13478820,
          [e * (frameWidth * 0.5 - 0.028), c, 0.184 * s],
          [e * (frameWidth * 0.5 - 0.028), c + 0.113, 0.184 * s],
          0.011,
        );
    }
    for (let s = 0; s < 5; s++) {
      const c = 0.12 + rng() * 2.2;
      addIronBar(e * (frameWidth / 2 + 0.018), c, 0.173, 0.013, 0.024, 0.004, 5324855);
    }
  }
  addIronBar(0, 0.006, 0, frameWidth, 0.012, 0.31, 7630436);
  addIronBar(0, 2.444, 0, frameWidth, 0.026, 0.32);
}
function buildNorthAnnexRooms(parentGroup, kit) {
  const rng = kit.rng(961712);
  function addChartedBox(a, n, e, s, c, i, p, b, h = 0, m = null) {
    const w = kit.box(parentGroup, a, n, e, s, c, i, p, b);
    Object.assign(w.userData, {
      coating: h,
      chart: m,
      uvOffset: [rng() * 3, rng() * 3],
    });
    return w;
  }
  function addWallSegment(a, n, e, s, c = 0, i = 4.05, p = 0.2) {
    const b = a === "x",
      h = (e + s) * 0.5,
      m = b ? h : n,
      w = b ? n : h,
      g = b ? s - e : p,
      y = b ? p : s - e,
      M = (b && m < -3.88) || (n <= -9 && !b) || (n === -3.8 && w < -24.59 && !b),
      z = addChartedBox(
        M ? "lagoon" : "plaster",
        15196629,
        m,
        (c + i) * 0.5,
        w,
        g,
        i - c,
        y,
        M ? 8 : 1,
        [0, 1, 3, 4, 5],
      );
    z.userData.density = 19;
    if (c === 0) {
      kit.block(m, w, g, y);
      for (const v of [-1, 1]) {
        const A = v * (p * 0.5 + 0.011);
        addChartedBox(
          M ? "lagoon" : "paint",
          M ? 5404533 : 10196094,
          b ? m : m + A,
          0.058,
          b ? w + A : w,
          b ? g : 0.023,
          0.117,
          b ? 0.023 : y,
        );
      }
    }
  }
  function addWallWithWindows(a, n, e, s, c) {
    const i = a === "x",
      p = n < 0 ? 1 : -1;
    let b = e;
    for (const [h, m, w, g] of c) {
      addWallSegment(a, n, b, h, 0, 4.05, 0.34);
      addWallSegment(a, n, h, m, 0, w, 0.34);
      addWallSegment(a, n, h, m, g, 4.05, 0.34);
      const y = m - h,
        M = (h + m) * 0.5;
      addChartedBox(
        "concrete",
        13747373,
        i ? M : n + 0.026 * p,
        w - 0.052,
        i ? n + 0.026 * p : M,
        i ? y + 0.17 : 0.459,
        0.102,
        i ? 0.459 : y + 0.17,
        0,
        [2],
      );
      buildBrokenWindowWall(parentGroup, kit, {
        x: i ? M : n - 0.026 * p,
        z: i ? n - 0.026 * p : M,
        y: (w + g) * 0.5,
        yaw: i ? 0 : Math.PI * 0.5 * p,
        width: y,
        height: g - w,
        cols: 6,
        rows: Math.round((g - w) * 2.5),
        loss: 0.19 + 0.31 * rng(),
        seed: 18851 + ((rng() * 17210) | 0),
      });
      for (const z of [-1, 1]) {
        const v = M + z * (y * 0.5 + 0.042);
        addChartedBox(
          "paint",
          11118746,
          i ? v : n + 0.198 * p,
          (g + w) * 0.5,
          i ? n + 0.198 * p : v,
          i ? 0.085 : 0.047,
          g - w,
          i ? 0.047 : 0.085,
        );
      }
      b = m;
    }
    addWallSegment(a, n, b, s, 0, 4.05, 0.34);
  }
  addWallWithWindows("z", -14.67, -31.5, -17.9, [
    [-30.86, -28.34, 2.03, 3.62],
    [-26, -23.48, 2.03, 3.62],
    [-20.96, -18.48, 2.03, 3.62],
  ]);
  addWallWithWindows("z", 5.67, -31.5, -17.9, [[-21.08, -18.56, 2.46, 3.56]]);
  addWallWithWindows("x", -31.67, -14.84, 5.84, [[-1.85, 1.3, 2.73, 3.72]]);
  for (const a of [-9, -3.8]) {
    for (const [n, e] of [
      [-31.5, -29.98],
      [-28.38, -24.6],
      [-24.6, -22.15],
      [-20.45, -17.9],
    ])
      addWallSegment("z", a, n, e);
    for (const [n, e] of [
      [-29.98, -28.38],
      [-22.15, -20.45],
    ]) {
      addWallSegment("z", a, n, e, 2.48);
      buildIronDoorFrame(parentGroup, kit, a, (n + e) * 0.5, e - n, Math.PI * 0.5, rng() * 63105);
    }
  }
  for (const [a, n] of [
    [-8.9, -7.22],
    [-5.58, -3.9],
    [-3.7, 2.26],
    [4.11, 5.5],
  ])
    addWallSegment("x", -24.6, a, n);
  for (const [a, n] of [
    [-7.22, -5.58],
    [2.26, 4.11],
  ]) {
    addWallSegment("x", -24.6, a, n, 2.48);
    buildIronDoorFrame(parentGroup, kit, (a + n) * 0.5, -24.6, n - a, 0, rng() * 26231);
  }
  const addFloorSlab = (a, n, e, s, c) => {
    const i = addChartedBox(
      c ? "ivory" : "deck",
      13881285,
      (a + n) / 2,
      -0.085,
      (e + s) / 2,
      n - a,
      0.17,
      s - e,
      c ? 9 : 0,
      [2],
    );
    Object.assign(i.userData, {
      density: 25,
      wet: 1,
    });
  };
  addFloorSlab(-14.55, -9, -31.5, -17.9, true);
  addFloorSlab(-9, -3.8, -31.5, -24.6, true);
  addFloorSlab(-9, -3.8, -24.6, -17.9);
  addFloorSlab(-3.8, 5.54, -31.5, -17.9);
  const addCeilingSlab = (a, n, e, s) => {
    const c = addChartedBox(
      "ceiling",
      12496805,
      (a + n) * 0.5,
      4.194,
      (e + s) * 0.5,
      n - a,
      0.288,
      s - e,
      0,
      [3],
    );
    c.userData.density = 15;
  };
  addCeilingSlab(-14.84, -9, -31.84, -17.9);
  addCeilingSlab(-3.8, 5.84, -31.84, -17.9);
  for (const [a, n, e, s, c, i] of [
    [-7.75, -5.1, -21.08, -19.35, -24.6, -17.9],
    [-6.93, -6, -28.33, -27.92, -31.84, -24.6],
  ]) {
    addCeilingSlab(-9, -3.8, c, e);
    addCeilingSlab(-9, -3.8, s, i);
    addCeilingSlab(-9, a, e, s);
    addCeilingSlab(n, -3.8, e, s);
    for (const h of [a, n])
      addChartedBox("concrete", 11972263, h, 4.31, (e + s) * 0.5, 0.117, 0.59, s - e + 0.16);
    for (const h of [e, s]) addChartedBox("concrete", 13155500, (a + n) * 0.5, 4.31, h, n - a, 0.59, 0.109);
    const p = n - a > 1,
      b = buildBrokenWindowWall(parentGroup, kit, {
        x: (a + n) * 0.5,
        y: 4.54,
        z: (e + s) * 0.5,
        yaw: 0,
        width: n - a,
        height: s - e,
        cols: p ? 6 : 3,
        rows: p ? 4 : 1,
        loss: p ? 0.39 : 0.82,
        seed: p ? 1826 : 3552,
      });
    b.rotation.x = Math.PI * 0.5;
    for (const h of [a, n])
      for (let m = 0; m < 7; m++) {
        const w = e + rng() * (s - e),
          g = kit.rod(
            parentGroup,
            "rust",
            11708051,
            [h, 4.06, w],
            [h + 0.07 * rng(), 3.98 - rng() * 0.185, w + 0.04 * rng()],
            0.005 + rng() * 0.009,
            6,
          );
        g.userData.noBake = true;
      }
  }
}
const { exp, atan2, hypot } = Math,
  PROPS_TAU = 2 * PI,
  propsClamp = (value, lower = 0, upper = 1) => max(lower, min(upper, value)),
  propsVector3FromArray = (triple) => new Vector3(triple[0], triple[1], triple[2]),
  propsAddArrays = (firstTriple, secondTriple) => [
    firstTriple[0] + secondTriple[0],
    firstTriple[1] + secondTriple[1],
    firstTriple[2] + secondTriple[2],
  ],
  propsLerp = (startValue, endValue, blend) => startValue + (endValue - startValue) * blend,
  propsSmoothstep = (edgeStart, edgeEnd, inputValue) => {
    const normalized = propsClamp((inputValue - edgeStart) / (edgeEnd - edgeStart));
    return normalized * normalized * (3 - 2 * normalized);
  };
function placeChildObject(parentNode, childObject, posX = 0, posY = 0, posZ = 0, yaw = 0) {
  childObject.position.set(posX, posY, posZ);
  childObject.rotation.y = yaw;
  parentNode.add(childObject);
  return childObject;
}
const addPropsGroup = (parentNode, ...placementArgs) =>
    placeChildObject(parentNode, new Group(), ...placementArgs),
  addPropsMesh = (parentNode, material, geometry, ...placementArgs) =>
    placeChildObject(parentNode, new Mesh(geometry, material), ...placementArgs);
function createPoolPropMaterials(baseKit) {
  const { mat: getMaterial } = baseKit,
    makeAtlasMaterial = (
      nameSuffix,
      colorHex,
      roughnessValue,
      metalnessValue,
      bumpValue,
      isNumerals = false,
    ) => {
      const atlasPath = "/art/poolprops-" + (isNumerals ? "numerals" : "surfaces");
      return getMaterial("poolprops-" + nameSuffix, colorHex, {
        map: atlasPath + ".webp",
        normalMap: atlasPath + "-n.webp",
        side: 2,
        roughness: roughnessValue,
        metalness: metalnessValue,
        bump: bumpValue,
      });
    };
  return {
    ...baseKit,
    chipped: getMaterial("poolprops-rust", 15263191, {
      map: "/art/poolprops-rust.webp",
      normalMap: "/art/poolprops-rust-n.webp",
      size: 0.74,
      repeat: true,
      roughness: 0.58,
      metalness: 0.37,
      bump: 1.04,
      side: 2,
    }),
    nickel: makeAtlasMaterial("nickel", 15265274, 0.34, 0.74, 0.57),
    enamel: makeAtlasMaterial("enamel", 13753040, 0.64, 0.27, 0.87),
    stucco: makeAtlasMaterial("stucco", 14342090, 0.89, 0, 0.91),
    fabric: makeAtlasMaterial("canvas", 15255216, 0.85, 0, 0.56),
    ticket: getMaterial("poolprops-tickets", 16777215, {
      map: "/art/poolprops-tickets.webp",
      roughness: 0.89,
      side: 2,
    }),
    number: makeAtlasMaterial("mosaic", 15987437, 0.45, 0.04, 0.72, true),
    bronze: getMaterial("metal", 8941122),
    worn: getMaterial("rust", 12359032),
    trim: getMaterial("tile", 2839141, {
      side: 2,
    }),
    twine: getMaterial("fabric", 13086084, {
      side: 2,
    }),
    chalk: getMaterial("fabric", 13289137, {
      side: 2,
    }),
    tread: getMaterial("iron", 3422777),
    iron: getMaterial("iron", 10460819),
  };
}
const atlasQuadUv = (atlasCell, localU, localV, cellPadding = 0.012) => [
    0.5 * ((atlasCell & 1) + cellPadding + (1 - 2 * cellPadding) * propsClamp(localU)),
    1 - 0.5 * ((atlasCell >> 1) + cellPadding + (1 - 2 * cellPadding) * propsClamp(localV)),
  ],
  poolPropsAtlasIndex = (material) =>
    ({
      "poolprops-enamel": 0,
      "poolprops-stucco": 1,
      "poolprops-nickel": 2,
      "poolprops-canvas": 3,
    })[material.name];
function createAtlasUvMapper(material, scaleU, scaleV, offsetU = 0, offsetV = 0) {
  const atlasIndex = poolPropsAtlasIndex(material);
  if (atlasIndex === undefined)
    return (uCoord, vCoord) => [uCoord * scaleU + offsetU, (1 - vCoord) * scaleV + offsetV];
  const clampedScaleU = min(0.995, scaleU),
    clampedScaleV = min(0.995, scaleV);
  return (uCoord, vCoord) =>
    atlasQuadUv(
      atlasIndex,
      (1 - clampedScaleU) * offsetU + clampedScaleU * uCoord,
      (1 - clampedScaleV) * offsetV + clampedScaleV * vCoord,
    );
}
function addParametricGridMesh(
  parentNode,
  material,
  segmentsU,
  segmentsV,
  vertexFn,
  uvFn = (l, a) => [l, 1 - a],
  flipWinding = false,
) {
  const l = [],
    a = [],
    indices = [],
    colors = [],
    normals = [];
  for (let rowIndex = 0; rowIndex <= segmentsV; rowIndex++)
    for (let colIndex = 0; colIndex <= segmentsU; colIndex++) {
      const fracU = colIndex / segmentsU,
        fracV = rowIndex / segmentsV,
        [vertX, vertY, vertZ, vertColor, vertNormal] = vertexFn(fracU, fracV, colIndex, rowIndex);
      l.push(vertX, vertY, vertZ);
      a.push(...uvFn(fracU, fracV, colIndex, rowIndex));
      if (vertColor) colors.push(...vertColor);
      if (vertNormal) normals.push(...vertNormal);
      if (colIndex === segmentsU || rowIndex === segmentsV) continue;
      const cellIndex = rowIndex * (segmentsU + 1) + colIndex,
        nextRowCell = cellIndex + segmentsU + 1;
      if (flipWinding)
        indices.push(cellIndex, cellIndex + 1, nextRowCell, nextRowCell, cellIndex + 1, nextRowCell + 1);
      else indices.push(cellIndex, nextRowCell, cellIndex + 1, nextRowCell, nextRowCell + 1, cellIndex + 1);
    }
  const gridGeometry = new BufferGeometry();
  gridGeometry.setAttribute("position", new Float32BufferAttribute(l, 3));
  gridGeometry.setAttribute("uv", new Float32BufferAttribute(a, 2));
  gridGeometry.setIndex(indices);
  if (colors.length) gridGeometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  if (normals.length) gridGeometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  else gridGeometry.computeVertexNormals();
  return addPropsMesh(parentNode, material, gridGeometry);
}
function filletPolylinePath(cornerPoints) {
  const outPoints = [propsVector3FromArray(cornerPoints[0])];
  for (let cornerIndex = 1; cornerIndex < cornerPoints.length - 1; cornerIndex++) {
    const cornerPoint = propsVector3FromArray(cornerPoints[cornerIndex]),
      cornerRadius = cornerPoints[cornerIndex][3];
    if (!cornerRadius) {
      outPoints.push(cornerPoint);
      continue;
    }
    const incoming = cornerPoint.clone().sub(propsVector3FromArray(cornerPoints[cornerIndex - 1])),
      outgoing = propsVector3FromArray(cornerPoints[cornerIndex + 1]).sub(cornerPoint),
      maxRadius = 0.484 * min(incoming.length(), outgoing.length());
    incoming.normalize();
    outgoing.normalize();
    const turnAngle = Math.acos(propsClamp(incoming.dot(outgoing), -1, 1));
    if (turnAngle < 0.012 || turnAngle > 3.13) {
      outPoints.push(cornerPoint);
      continue;
    }
    const turnAxis = incoming.clone().cross(outgoing).normalize(),
      tanHalf = Math.tan(turnAngle / 2),
      filletRadius = min(maxRadius, cornerRadius * tanHalf),
      arcStartOffset = cornerPoint.clone().addScaledVector(incoming, -filletRadius),
      arcCenter = arcStartOffset
        .clone()
        .addScaledVector(turnAxis.clone().cross(incoming), filletRadius / tanHalf);
    arcStartOffset.sub(arcCenter);
    const arcSteps = max(3, Math.ceil(turnAngle * 4.3));
    for (let arcIndex = 0; arcIndex <= arcSteps; arcIndex++)
      outPoints.push(
        arcStartOffset
          .clone()
          .applyAxisAngle(turnAxis, (turnAngle * arcIndex) / arcSteps)
          .add(arcCenter),
      );
  }
  outPoints.push(propsVector3FromArray(cornerPoints.at(-1)));
  return outPoints;
}
function addTubeAlongPath(parentNode, material, pathPoints, tubeRadius, options = {}) {
  const { sides: sideCount = 9, tidal: tidalWear = false, phase: phaseOffset = 0, tint: tintFn } = options,
    smoothedPoints = filletPolylinePath(pathPoints),
    frames = [],
    frameRotation = new Quaternion();
  let pathLength = 0;
  for (let b = 0; b < smoothedPoints.length; b++) {
    const h = smoothedPoints[b];
    if (b) pathLength += h.distanceTo(smoothedPoints[b - 1]);
    const m = smoothedPoints[min(smoothedPoints.length - 1, b + 1)]
        .clone()
        .sub(smoothedPoints[max(0, b - 1)])
        .normalize(),
      w = frames[b - 1],
      g = w
        ? w.axis.clone().applyQuaternion(frameRotation.setFromUnitVectors(w.tangent, m))
        : m
            .clone()
            .cross(new Vector3(0, abs(m.y) > 0.93 ? 0 : 1, abs(m.y) > 0.93 ? 1 : 0))
            .normalize(),
      y = m.clone().cross(g);
    frames.push({
      point: h,
      tangent: m,
      axis: g,
      side: y,
      length: pathLength,
    });
  }
  const circumference = PROPS_TAU * tubeRadius,
    uvMapper = createAtlasUvMapper(
      material,
      circumference * 1.52,
      poolPropsAtlasIndex(material) === undefined ? pathLength * 1.1 : min(1, pathLength * 1.4),
      0.49 + 0.44 * cos(phaseOffset),
      0.5 + 0.41 * sin(phaseOffset),
    );
  return addParametricGridMesh(
    parentNode,
    material,
    sideCount,
    smoothedPoints.length - 1,
    (b, h, m, w) => {
      const g = frames[w],
        y = g.axis
          .clone()
          .multiplyScalar(cos(PROPS_TAU * b))
          .addScaledVector(g.side, sin(PROPS_TAU * b)),
        pointHeight = g.point.y,
        wobble =
          sin(23 * pointHeight + phaseOffset + PROPS_TAU * b * 2) *
          cos(51 * pointHeight + PROPS_TAU * b * 3 + phaseOffset),
        lowTideBand = tidalWear ? exp(-((pointHeight + 0.14 + 0.013 * wobble) ** 2) * 429) : 0,
        highTideBand = tidalWear ? exp(-((pointHeight - 0.023) ** 2) * 471) : 0,
        tideAmount = propsClamp((lowTideBand * 0.97 + highTideBand * 0.77) * (0.94 + 0.33 * wobble)),
        tideShade = tidalWear ? 1 - 0.4 * propsSmoothstep(-0.21, -0.91, pointHeight) : 1,
        vertexTint = tintFn
          ? tintFn(b, h, pointHeight)
          : [
              (1 - 0.32 * tideAmount) * tideShade,
              (1 - 0.81 * tideAmount) * tideShade,
              (1 - 0.945 * tideAmount) * tideShade,
            ],
        ringRadius = tubeRadius * (1 + tideAmount * (0.12 + 0.05 * wobble));
      return [...g.point.clone().addScaledVector(y, ringRadius).toArray(), vertexTint, y.toArray()];
    },
    (b, h, m, w) => uvMapper(b, 1 - frames[w].length / pathLength),
    true,
  );
}
function remapCylinderUvToAtlas(geometry, material, scaleU, scaleV, phase = 0) {
  const { uv: uvAttribute } = geometry.attributes,
    uvMapper = createAtlasUvMapper(
      material,
      scaleU,
      scaleV,
      0.51 + 0.46 * cos(phase),
      0.5 + 0.47 * sin(phase),
    );
  for (let vertexIndex = 0; vertexIndex < uvAttribute.count; vertexIndex++)
    uvAttribute.setXY(
      vertexIndex,
      ...uvMapper(uvAttribute.getX(vertexIndex), 1 - uvAttribute.getY(vertexIndex)),
    );
  return geometry;
}
function addCylinderMesh(
  parentNode,
  material,
  posX,
  posY,
  posZ,
  radius,
  height,
  radialSegments = 12,
  topRadius = radius,
) {
  const cylinderGeometry = remapCylinderUvToAtlas(
      new CylinderGeometry(topRadius, radius, height, radialSegments),
      material,
      PROPS_TAU * radius,
      height,
      posX + posZ,
    ),
    { normal: normalAttr, position: positionAttr, uv: uvAttr } = cylinderGeometry.attributes,
    maxRadius = max(topRadius, radius),
    capUvMapper = createAtlasUvMapper(material, 2 * maxRadius, 2 * maxRadius, 0.38, 0.54);
  for (let vertexIndex = 0; vertexIndex < positionAttr.count; vertexIndex++) {
    if (!(abs(normalAttr.getY(vertexIndex)) < 0.99999))
      uvAttr.setXY(
        vertexIndex,
        ...capUvMapper(
          0.5 + (0.5 * positionAttr.getX(vertexIndex)) / maxRadius,
          0.5 + (0.5 * positionAttr.getZ(vertexIndex)) / maxRadius,
        ),
      );
  }
  return addPropsMesh(parentNode, material, cylinderGeometry, posX, posY, posZ);
}
function addTorusMesh(
  parentNode,
  material,
  posX,
  posY,
  posZ,
  ringRadius,
  tubeRadius,
  tubularSegments = 32,
  radialSegments = 7,
) {
  const torusGeometry = new TorusGeometry(ringRadius, tubeRadius, radialSegments, tubularSegments);
  return addPropsMesh(
    parentNode,
    material,
    remapCylinderUvToAtlas(torusGeometry, material, PROPS_TAU * ringRadius, PROPS_TAU * tubeRadius),
    posX,
    posY,
    posZ,
  );
}
function addExtrudedShapeMesh(parentNode, material, outlinePoints, thickness, options = {}) {
  const { bevel: bevelSize = 0.004, holes = [], phase = 0 } = options,
    toVector2List = (g) => g.map((y) => new Vector2(...y)),
    extrudeShape = new Shape(toVector2List(outlinePoints));
  for (const g of holes) extrudeShape.holes.push(new Path(toVector2List(g)));
  const extrudedGeometry = new ExtrudeGeometry(extrudeShape, {
    depth: thickness - 2 * bevelSize,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize: bevelSize,
    bevelSegments: 1,
    steps: 1,
  });
  extrudedGeometry.translate(0, 0, -thickness * 0.5 + bevelSize);
  extrudedGeometry.computeBoundingBox();
  const { min: boundsMin, max: boundsMax } = extrudedGeometry.boundingBox,
    { position: positionAttr, normal: normalAttr, uv: uvAttr } = extrudedGeometry.attributes,
    atlasIndex = poolPropsAtlasIndex(material),
    atlasOffsetU = 0.46 + 0.42 * cos(phase),
    atlasOffsetV = 0.48 + 0.43 * sin(phase);
  for (let g = 0; g < positionAttr.count; g++) {
    const y = positionAttr.getX(g),
      vertY = positionAttr.getY(g),
      vertZ = positionAttr.getZ(g),
      absNormalX = abs(normalAttr.getX(g)),
      absNormalY = abs(normalAttr.getY(g)),
      absNormalZ = abs(normalAttr.getZ(g)),
      facesSide = absNormalX > absNormalY && absNormalX > absNormalZ,
      facesTop = !facesSide && absNormalY > absNormalZ,
      projU = facesSide ? vertZ : y,
      projV = facesTop ? vertZ : vertY,
      minU = facesSide ? boundsMin.z : boundsMin.x,
      minV = facesTop ? boundsMin.z : boundsMin.y,
      spanU = (facesSide ? boundsMax.z : boundsMax.x) - minU,
      spanV = (facesTop ? boundsMax.z : boundsMax.y) - minV;
    if (atlasIndex === undefined) uvAttr.setXY(g, projU + phase * 0.31, projV + phase * 0.76);
    else {
      const scaleFactorU = min(1, spanU * 1.21),
        scaleFactorV = min(1, spanV * 1.21);
      uvAttr.setXY(
        g,
        ...atlasQuadUv(
          atlasIndex,
          ((projU - minU) / spanU) * scaleFactorU + (1 - scaleFactorU) * atlasOffsetU,
          (1 - (projV - minV) / spanV) * scaleFactorV + (1 - scaleFactorV) * atlasOffsetV,
        ),
      );
    }
  }
  return addPropsMesh(parentNode, material, extrudedGeometry);
}
function chamferedRectOutline(width, height, chamfer) {
  const halfWidth = width * 0.5,
    halfHeight = height * 0.5;
  return [
    [-halfWidth + chamfer, -halfHeight],
    [halfWidth - chamfer, -halfHeight],
    [halfWidth, -halfHeight + chamfer],
    [halfWidth, halfHeight - chamfer],
    [halfWidth - chamfer, halfHeight],
    [-halfWidth + chamfer, halfHeight],
    [-halfWidth, halfHeight - chamfer],
    [-halfWidth, -halfHeight + chamfer],
  ];
}
function addBeveledSlabMesh(
  parentNode,
  material,
  posX,
  posY,
  posZ,
  width,
  thickness,
  depth,
  bevelSize = 0.005,
  phase = 0,
  customOutline,
) {
  const slabMesh = addExtrudedShapeMesh(
    parentNode,
    material,
    customOutline || chamferedRectOutline(width, depth, min(width, depth) * 0.045),
    thickness,
    {
      bevel: bevelSize,
      phase: phase,
    },
  );
  slabMesh.position.set(posX, posY, posZ);
  slabMesh.rotation.x = -PI / 2;
  return slabMesh;
}
function addBoltedFlange(parentNode, materials, posX, posY, posZ, baseRadius = 0.022, withBolts = true) {
  const flangeGroup = addPropsGroup(parentNode, posX, posY, posZ);
  addCylinderMesh(flangeGroup, materials.worn, 0, 0.006, 0, baseRadius * 3.13, 0.012, 12, baseRadius * 2.9);
  addCylinderMesh(
    flangeGroup,
    materials.nickel,
    0,
    0.019,
    0,
    baseRadius * 2.73,
    0.014,
    14,
    baseRadius * 1.81,
  );
  addCylinderMesh(flangeGroup, materials.worn, 0, 0.035, 0, baseRadius * 1.39, 0.025, 11, baseRadius * 1.24);
  if (withBolts)
    for (let boltIndex = 0; boltIndex < 3; boltIndex++) {
      const boltAngle = (PROPS_TAU * boltIndex) / 3 + 0.413;
      addCylinderMesh(
        flangeGroup,
        materials.iron,
        baseRadius * 2.39 * cos(boltAngle),
        0.024,
        baseRadius * 2.39 * sin(boltAngle),
        0.0067,
        0.011,
        6,
      );
    }
  return flangeGroup;
}
function buildPoolAccessLadder(parentNode, materials, posX, posZ, variantIndex) {
  const facingSign = posX < -6 ? 1 : -1,
    ladderGroup = addPropsGroup(parentNode, posX, 0, posZ, facingSign * PI * 0.5),
    isNorthLadder = posZ < 0,
    treadCount = isNorthLadder ? 7 : 3,
    lowestTreadY = -(0.22 + treadCount * 0.286),
    isBentVariant = variantIndex === 1,
    railOffsetX = 0.272,
    railSpan = railOffsetX * 2,
    railDepthAt = (b, h) => 0.204 + (isBentVariant && h === 1 ? 0.132 * propsSmoothstep(-0.32, -1.7, b) : 0),
    railXAt = (b, h) =>
      h * railOffsetX + (isBentVariant && h === 1 ? 0.041 * propsSmoothstep(-0.41, -1.3, b) : 0);
  for (const b of [-1, 1]) {
    const h = railOffsetX * b,
      m = isBentVariant && b === 1 ? -0.059 : 0,
      w = variantIndex * 2 + b * 0.934;
    addBoltedFlange(ladderGroup, materials, h, 0, -0.489, 0.022);
    const g = 0.817 + m + 0.033 * sin(0.74 * variantIndex);
    addTubeAlongPath(
      ladderGroup,
      materials.chipped,
      [
        [h, 0.019, -0.489],
        [h, 0.085, -0.489],
        [h, 0.311, -0.489],
        [h, g, -0.489, 0.192],
        [h + m, g - 0.17, 0.204, 0.243],
        [h, 0.195, 0.204],
        [h, 0.092, 0.204],
      ],
      0.0235,
      {
        sides: 13,
        tidal: true,
        phase: w,
      },
    );
    addCylinderMesh(ladderGroup, materials.worn, h, 0.091, 0.204, 0.026, 0.016, 12);
    const y = [0.092, 0.058, 0.02, -0.05, -0.105, -0.134, -0.156, -0.192, -0.22, -0.28, -0.38, -0.58];
    for (let v = 0; v < treadCount - 2; v++) y.push(-0.661 - v * 0.286);
    const M = [railXAt(lowestTreadY, b), lowestTreadY, railDepthAt(lowestTreadY, b), 0.116];
    addTubeAlongPath(
      ladderGroup,
      materials.nickel,
      [...y.map((v) => [railXAt(v, b), v, railDepthAt(v, b)]), M, [M[0], lowestTreadY, 0.02]],
      0.0225,
      {
        sides: 11,
        tidal: true,
        phase: w,
      },
    );
    const z = addPropsGroup(ladderGroup, M[0], lowestTreadY, 0.002);
    z.rotation.x = PI * 0.5;
    addCylinderMesh(z, materials.tread, 0, 0.016, 0, 0.047, 0.034, 12, 0.037);
    addCylinderMesh(z, materials.worn, 0, 0.037, 0, 0.035, 0.01, 12);
    if (isNorthLadder) {
      const v = addPropsGroup(ladderGroup, h, -0.93, 0.001);
      v.rotation.x = PI * 0.5;
      addBoltedFlange(v, materials, 0, 0, 0, 0.018, false);
      addCylinderMesh(v, materials.worn, 0, 0.12, 0, 0.013, 0.19, 8);
    }
  }
  for (let b = 0; b < treadCount; b++) {
    if (isBentVariant && b === 4) continue;
    const h = -0.279 - b * 0.286,
      m = railXAt(h, 1) - railOffsetX,
      w = railDepthAt(h, 1) - 0.204,
      g = addPropsGroup(ladderGroup, m * 0.5, h, 0.204 + w * 0.5, -atan2(w, railSpan + m)),
      y = railSpan + m;
    if (isBentVariant && b === 3) g.rotation.z = -0.194;
    if (variantIndex === 2 && b === 2) g.rotation.x = 0.251;
    addBeveledSlabMesh(g, b === 0 ? materials.worn : materials.nickel, 0, 0, 0, y, 0.031, 0.091, 0.004, b);
    for (let M = -2; M <= 2; M++) {
      if ((b * 3 + M + variantIndex) % 13 !== 0)
        materials.box(g, "iron", M % 2 ? 5656387 : 3422518, 0, 0.016, M * 0.014, y - 0.083, 0.005, 0.006);
    }
    for (const M of [-1, 1]) {
      const z = isBentVariant && b === 3 && M === 1 ? 0.054 : 0,
        v = (M * y) / 2;
      addCylinderMesh(g, materials.worn, v, z, 0, 0.029, 0.053, 9);
      const A = addPropsGroup(g, v, z, 0.031);
      A.rotation.x = PI / 2;
      addCylinderMesh(A, materials.bronze, 0, 0, 0, 0.011, 0.012, 6);
    }
  }
  materials.block(posX - 0.176 * facingSign, posZ, 0.683, 0.658);
  materials.block(posX + 0.143 * facingSign, posZ, 0.349, 0.66, 0, -3.2, -0.25);
}
function buildSteppedEntryHandrails(parentNode, materials) {
  for (const sideSign of [-1, 1]) {
    const railX = -6.5 + sideSign * 2.452,
      railGroup = addPropsGroup(parentNode, railX, 0, 12.5),
      skewOffset = sideSign > 0 ? 0.032 : 0,
      mainRailPoints = [
        [0, 0.027, 0.441],
        [0, 0.108, 0.441],
        [0, 0.923, 0.441, 0.16],
        [0, 0.923, 0.119, 0.149],
        [0, 0.428, -0.941],
        [skewOffset, 0.123, -1.584],
        [skewOffset, -0.071, -1.992, 0.18],
        [skewOffset, -0.071, -2.337, 0.18],
        [skewOffset, -0.31, -2.337],
        [0, -0.93, -2.337],
        [0, -1.111, -2.337],
      ];
    addTubeAlongPath(railGroup, materials.chipped, mainRailPoints, 0.027, {
      sides: 14,
      phase: 2.41 * sideSign,
    });
    const crossBarAnchor = [0.017, -0.64, -1.178];
    addTubeAlongPath(
      railGroup,
      materials.nickel,
      [crossBarAnchor, [0.009, -0.319, -1.178], [0, 0.308, -1.178]],
      0.019,
      {
        sides: 10,
        tidal: true,
      },
    );
    for (const [a, n, e] of [[0, 0, 0.441], crossBarAnchor, [0, -1.12, -2.337]])
      addBoltedFlange(railGroup, materials, a, n, e, 0.025);
    for (const [a, n, e] of [
      [0, 0.09, 0.441],
      [0, -1.029, -2.337],
      [0.013, -0.558, -1.178],
    ])
      addCylinderMesh(railGroup, materials.worn, a, n, e, 0.032, 0.029, 12);
    materials.block(railX, 11.548, 0.118, 2.914, 0, -3.2, 3.9);
  }
}
function buildDanglingStrandFringe(
  parentNode,
  materials,
  startX,
  startY,
  startZ,
  spanX,
  dropLength,
  strandCount,
) {
  for (let strandIndex = 0; strandIndex < strandCount; strandIndex++) {
    const strandFraction = (strandIndex + 0.45) / strandCount,
      strandX = startX + strandFraction * spanX,
      strandDrop = dropLength * (0.73 + 0.24 * sin(strandIndex * 3.86)),
      strandSway = 0.027 * sin(17 * strandFraction + 4);
    addTubeAlongPath(
      parentNode,
      materials.worn,
      [
        [strandX, startY, startZ - 0.097],
        [strandX + 0.006, startY, startZ + 0.055, 0.017],
        [strandX + strandSway, startY - strandDrop, startZ + 0.071, 0.032],
        [strandX - 0.02 + strandSway, startY - strandDrop * 0.9, startZ - 0.071],
      ],
      0.0062,
      {
        sides: 5,
      },
    );
  }
  addTubeAlongPath(
    parentNode,
    materials.worn,
    [
      [startX - 0.041, startY - 0.014, startZ],
      [startX + 0.163 * spanX, startY - 0.019, startZ + 0.037],
      [startX + 0.64 * spanX, startY - dropLength * 0.71, startZ + 0.062],
      [startX + spanX, startY - 0.028, startZ + 0.03],
    ],
    0.008,
    {
      sides: 6,
    },
  );
}
function buildStartingBlocks(parentNode, materials) {
  const rng = materials.rng(93314);
  for (const [blockIndex, blockX] of [-10.25, -7.75, -5.25, -2.75].entries()) {
    const yawTilt = blockIndex === 0 ? -0.024 : 0,
      blockGroup = addPropsGroup(parentNode, blockX, 0, -12.861, yawTilt),
      isWornBlock = blockIndex === 2;
    materials.block(blockX, -12.861, 0.674, 0.69, yawTilt);
    addBeveledSlabMesh(
      blockGroup,
      materials.stucco,
      0,
      0.045,
      -0.017,
      0.586,
      0.09,
      0.563,
      0.011,
      blockIndex + 1,
    );
    addBeveledSlabMesh(blockGroup, materials.trim, 0, 0.095, -0.016, 0.512, 0.018, 0.49, 0.0018, blockIndex);
    const topSlab = addExtrudedShapeMesh(
      blockGroup,
      materials.stucco,
      chamferedRectOutline(0.444, 0.431, 0.028),
      0.446,
      {
        bevel: 0.008,
        phase: blockIndex * 1.98,
      },
    );
    topSlab.rotation.x = -PI / 2;
    topSlab.position.y = 0.32;
    for (const h of [0, 1, -1, 2]) {
      const m = addPropsGroup(blockGroup, 0, 0, 0, (h * PI) / 2),
        w = 0.384,
        g = 0.382,
        y = abs(h) === 1 ? 0.234 : 0.228,
        M = blockIndex === 1 && h === 1,
        z = addParametricGridMesh(
          m,
          materials.number,
          6,
          6,
          (v, A) => [(v - 0.5) * w, 0.313 + (0.5 - A) * g, y + 2e-4 * cos(7 * v + 6 * A)],
          (v, A) => atlasQuadUv(blockIndex, v, A, 0.006),
        );
      if (M) z.rotation.z = 0.047;
      for (const v of [-1, 1]) {
        materials.box(
          m,
          "concrete",
          9867655,
          v * (0.5 * w + 0.005),
          0.313,
          y - 0.003,
          0.011,
          g + 0.022,
          0.014,
        );
        materials.box(m, "concrete", 12297868, 0, 0.313 + v * (0.5 * g + 0.005), y - 0.003, w, 0.011, 0.014);
      }
    }
    const platformGroup = addPropsGroup(blockGroup, 0, 0.578, 0.021);
    platformGroup.rotation.x = 0.076;
    if (isWornBlock) {
      platformGroup.rotation.z = -0.071;
      platformGroup.rotation.y = 0.108;
    }
    const platformOutline = isWornBlock
      ? [
          [-0.278, -0.346],
          [0.034, -0.347],
          [0.087, -0.277],
          [0.143, -0.288],
          [0.162, -0.218],
          [0.265, -0.202],
          [0.262, -0.167],
          [0.325, -0.148],
          [0.325, 0.294],
          [0.297, 0.349],
          [-0.293, 0.349],
          [-0.325, 0.311],
          [-0.325, -0.286],
        ]
      : [
          [-0.289, -0.345],
          [0.198, -0.345],
          [0.249, -0.329],
          [0.263, -0.346],
          [0.295, -0.343],
          [0.321, -0.312],
          [0.321, 0.305],
          [0.284, 0.344],
          [-0.296, 0.344],
          [-0.322, 0.304],
          [-0.322, -0.312],
        ];
    addBeveledSlabMesh(
      platformGroup,
      materials.stucco,
      0,
      0,
      0,
      0.645,
      0.102,
      0.69,
      0.006,
      2.1 * blockIndex,
      platformOutline,
    );
    const platformInset = platformOutline.map(([h, m]) => [h * 0.974, m * 0.973]);
    addBeveledSlabMesh(
      platformGroup,
      materials.enamel,
      0,
      0.058,
      0,
      0.629,
      0.016,
      0.674,
      0.002,
      2.85 * blockIndex,
      platformInset,
    );
    for (let h = 0; h < 11; h++) {
      if ((blockIndex * 3 + h * 8) % 19 === 0) continue;
      const m = (h - 5) * 0.056,
        w = isWornBlock && h > 7 ? 0.329 + (0.25 - 0.075 * (h - 7)) : 0.544,
        g = isWornBlock && h > 7 ? w / 2 - 0.272 : 0;
      materials.box(platformGroup, "concrete", 12234133, g, 0.067, m, w, 0.005, 0.012 + rng() * 0.007);
    }
    if (isWornBlock)
      buildDanglingStrandFringe(platformGroup, materials, 0.089, 0.009, 0.267, 0.218, 0.063, 3);
    const isLastBlock = blockIndex === 3;
    for (const h of [-1, 1]) {
      const m = addPropsGroup(blockGroup, h * 0.243, 0.492, 0.243);
      m.rotation.z = PI / 2;
      addCylinderMesh(m, materials.worn, 0, 0, 0, 0.038, 0.061, 10);
      addCylinderMesh(m, materials.bronze, 0, -h * 0.036, 0, 0.018, 0.015, 6);
    }
    const gripBarY = isLastBlock ? -0.141 : 0.136;
    addTubeAlongPath(
      blockGroup,
      isLastBlock ? materials.worn : materials.nickel,
      [
        [-0.245, 0.493, 0.241],
        [-0.246, 0.495, 0.498, 0.054],
        [-0.248, 0.135, 0.509, 0.071],
        [0.251, gripBarY, 0.498, 0.073],
        [0.251, isLastBlock ? 0.224 : 0.494, 0.489, 0.071],
        [0.251, isLastBlock ? 0.249 : 0.493, isLastBlock ? 0.413 : 0.244],
      ],
      0.0162,
      {
        sides: 9,
        phase: 1.04 * blockIndex,
      },
    );
    const slopeAngle = atan2(gripBarY - 0.136, 0.496),
      slopeBar = addPropsGroup(blockGroup, 0, (gripBarY + 0.136) / 2, 0.503);
    slopeBar.rotation.z = slopeAngle + PI / 2;
    addCylinderMesh(slopeBar, materials.tread, 0, 0, 0, 0.019, 0.286, 10);
    for (const h of [-1, 1]) addCylinderMesh(slopeBar, materials.worn, 0, h * 0.148, 0, 0.021, 0.012, 9);
    for (let h = 0; h < (isWornBlock ? 19 : 5); h++) {
      const m = (rng() - 0.5) * 0.79,
        w = -0.302 - rng() * 0.311,
        g = 0.013 + rng() * 0.051,
        y = materials.box(
          blockGroup,
          "concrete",
          h % 3 ? 12102548 : 8222827,
          m,
          0.004,
          w,
          g,
          0.009,
          g * 0.59,
          rng() * PI,
        );
      y.rotation.x = 0.113 * rng();
    }
  }
}
function addSidePlaneExtrusion(
  parentNode,
  material,
  outlinePoints,
  posX,
  thickness,
  bevelSize = 0.014,
  holeOutlines = [],
) {
  const mirrorPoints = (pointList) => pointList.map(([e, s]) => [-e, s]),
    sideMesh = addExtrudedShapeMesh(parentNode, material, mirrorPoints(outlinePoints), thickness, {
      bevel: bevelSize,
      holes: holeOutlines.map(mirrorPoints),
    });
  sideMesh.position.x = posX;
  sideMesh.rotation.y = PI / 2;
  return sideMesh;
}
function buildPlatformRailing(parentNode, materials, pathPoints, railHeight, phase = 0) {
  const railGroup = addPropsGroup(parentNode),
    basePointAt = (s, c) => [pathPoints[s][0], c, pathPoints[s][1]],
    railPointAt = (s, c) => basePointAt(s, c + (pathPoints[s][2] || 0)),
    topRailPoints = [basePointAt(0, 0)],
    lastIndex = pathPoints.length - 1;
  for (let s = 0; s < pathPoints.length; s++) {
    const c = railPointAt(s, railHeight);
    c.push(0.093);
    topRailPoints.push(c);
  }
  topRailPoints.push(basePointAt(lastIndex, 0));
  addTubeAlongPath(railGroup, materials.chipped, topRailPoints, 0.019, {
    sides: 9,
    phase: phase,
  });
  const midRailPoints = [];
  for (let s = 0; s <= lastIndex; s++) midRailPoints.push([...railPointAt(s, railHeight * 0.532), 0.066]);
  addTubeAlongPath(railGroup, materials.worn, midRailPoints, 0.012, {
    sides: 7,
    phase: phase,
  });
  for (let s = 0; s <= lastIndex; s++) {
    const [c, , i] = basePointAt(s, 0);
    if (s > 0 && s < lastIndex)
      addTubeAlongPath(railGroup, materials.chipped, [basePointAt(s, 0), railPointAt(s, railHeight)], 0.017, {
        sides: 8,
        phase: phase + s,
      });
    addCylinderMesh(railGroup, materials.worn, c, 0.013, i, 0.042, 0.024, 8, 0.029);
    if (!s) continue;
    const [prevX, prevZ] = pathPoints[s - 1],
      [curX, curZ] = pathPoints[s],
      balusterCount = Math.round(hypot(prevX - curX, prevZ - curZ) / 0.142);
    if (!(balusterCount < 2))
      for (let g = 1; g < balusterCount; g++) {
        const balusterSeed = s * 17 + g * 31 + Math.floor(phase * 719);
        if (balusterSeed % 13 === 0 || balusterSeed % 29 === 0) continue;
        const lerpT = g / balusterCount,
          balusterX = propsLerp(prevX, curX, lerpT),
          balusterZ = propsLerp(prevZ, curZ, lerpT),
          balusterHeight = railHeight + propsLerp(pathPoints[s - 1][2] || 0, pathPoints[s][2] || 0, lerpT),
          isLeaning = balusterSeed % 19 === 0;
        addTubeAlongPath(
          railGroup,
          materials.worn,
          [
            [balusterX, 0, balusterZ],
            [
              balusterX + (isLeaning ? 0.057 : 0.005) * sin(balusterSeed),
              balusterHeight * 0.51,
              balusterZ + (isLeaning ? 0.068 : 0.005) * cos(balusterSeed),
            ],
            [balusterX + (isLeaning ? 0.037 : 0), balusterHeight - (isLeaning ? 0.283 : 0), balusterZ],
          ],
          0.0065,
          {
            sides: 5,
            phase: balusterSeed,
          },
        );
      }
  }
}
function buildTowerLadder(parentNode, materials, posX, posZ, baseY, topY, baseSlant) {
  const ladderHeight = topY - baseY,
    ladderGroup = addPropsGroup(parentNode, posX, baseY, posZ),
    railHalfWidth = 0.285,
    slantOffset = baseSlant;
  for (const c of [-1, 1]) {
    const i = c * railHalfWidth;
    addTubeAlongPath(
      ladderGroup,
      materials.chipped,
      [
        [i, 0.01, -slantOffset],
        [i, ladderHeight, 0],
        [i, ladderHeight + 0.842, 0.016, 0.132],
        [i, ladderHeight + 0.842, 0.508, 0.117],
        [i, ladderHeight, 0.532],
      ],
      0.0225,
      {
        sides: 11,
        phase: 7.31 * c,
      },
    );
    addBoltedFlange(ladderGroup, materials, i, 0, -slantOffset, 0.022);
    addBoltedFlange(ladderGroup, materials, i, ladderHeight, 0.532, 0.022, false);
    for (const p of [0.271, ladderHeight - 0.23])
      addCylinderMesh(
        ladderGroup,
        materials.worn,
        i,
        p,
        -slantOffset * (1 - p / ladderHeight),
        0.028,
        0.051,
        9,
      );
  }
  const rungCount = Math.round(ladderHeight / 0.28);
  for (let c = 1; c <= rungCount; c++) {
    const i = (ladderHeight * c) / rungCount - 0.071,
      p = -slantOffset * (1 - i / ladderHeight);
    if (topY < 4 && c === 5)
      addTubeAlongPath(
        ladderGroup,
        materials.worn,
        [
          [-railHalfWidth, i, p],
          [-0.147, i - 0.047, p],
          [0.091, i - 0.321, p + 0.147],
        ],
        0.014,
        {
          sides: 7,
        },
      );
    else {
      const h = addPropsGroup(ladderGroup, 0, i, p);
      h.rotation.x = -0.043 - 0.117 * sin(c * 7);
      addBeveledSlabMesh(
        h,
        c % 3 ? materials.worn : materials.chipped,
        0,
        0,
        0,
        0.574,
        0.027,
        0.093,
        0.003,
        c,
      );
      for (const m of [-1, 1]) materials.box(h, "iron", 4670524, 0, 0.015, m * 0.019, 0.49, 0.006, 0.007);
    }
  }
}
function buildPlatformHeightSign(parentNode, materials, posX, posY, posZ, isUpperVariant) {
  const plateGroup = addPropsGroup(parentNode, posX, posY, posZ);
  materials.box(plateGroup, "tile", 2312531, 0, 0, 0, 0.323, 0.151, 0.02);
  const leftGlyphOutline = isUpperVariant
      ? [
          [0.01, 0.01],
          [0.08, 0.01],
          [0.096, 0.026],
          [0.096, 0.069],
          [0.081, 0.084],
          [0.034, 0.084],
          [0.034, 0.104],
          [0.096, 0.104],
          [0.096, 0.125],
          [0.011, 0.125],
          [0.011, 0.063],
          [0.071, 0.063],
          [0.071, 0.032],
          [0.01, 0.032],
        ]
      : [
          [0.01, 0.01],
          [0.081, 0.01],
          [0.096, 0.027],
          [0.096, 0.056],
          [0.085, 0.067],
          [0.096, 0.079],
          [0.096, 0.112],
          [0.083, 0.125],
          [0.01, 0.125],
          [0.01, 0.105],
          [0.07, 0.105],
          [0.07, 0.079],
          [0.029, 0.079],
          [0.029, 0.057],
          [0.07, 0.057],
          [0.07, 0.032],
          [0.01, 0.032],
        ],
    rightGlyphOutline = [
      [0, 0],
      [0.019, 0],
      [0.019, 0.063],
      [0.046, 0.018],
      [0.07, 0.063],
      [0.07, 0],
      [0.092, 0],
      [0.092, 0.1],
      [0.071, 0.1],
      [0.046, 0.056],
      [0.022, 0.1],
      [0, 0.1],
    ],
    glyphMaterial = materials.mat("paint", 15391434, {
      side: 2,
    });
  addExtrudedShapeMesh(plateGroup, glyphMaterial, leftGlyphOutline, 0.012, {
    bevel: 0.001,
  }).position.set(-0.121, -0.069, 0.013);
  addExtrudedShapeMesh(plateGroup, glyphMaterial, rightGlyphOutline, 0.012, {
    bevel: 0.001,
  }).position.set(0.013, -0.058, 0.013);
  for (const s of [-1, 1])
    materials.rod(plateGroup, "metal", 9792068, [s * 0.141, 0, 0.009], [s * 0.141, 0, 0.016], 0.006, 6);
}
function buildDivingPlatformTower(parentNode, materials) {
  const towerGroup = addPropsGroup(parentNode, -9, 0, -13.88);
  materials.block(-9, -13.88, 1.61, 1.698);
  materials.block(-9 - 0.648, -13.88 - 1.359, 0.727, 0.791);
  const paintMaterial = materials.mat("paint", 15262936, {
      side: 2,
    }),
    concreteMaterial = materials.mat("concrete", 12037788, {
      side: 2,
    }),
    tileMaterial = materials.mat("tile", 3958119, {
      side: 2,
    }),
    baseOutline = [
      [-0.781, -0.651],
      [-0.642, -0.814],
      [0.467, -0.815],
      [0.52, -0.782],
      [0.55, -0.789],
      [0.631, -0.736],
      [0.718, -0.72],
      [0.787, -0.599],
      [0.807, 0.624],
      [0.65, 0.793],
      [-0.62, 0.793],
      [-0.793, 0.608],
    ];
  addBeveledSlabMesh(towerGroup, materials.stucco, 0, 0.09, 0, 1.6, 0.18, 1.61, 0.011, 4, baseOutline);
  addBeveledSlabMesh(towerGroup, tileMaterial, 0, 0.192, 0.02, 1.411, 0.033, 1.43, 0.004);
  addBeveledSlabMesh(towerGroup, paintMaterial, 0, 0.254, 0.017, 1.351, 0.09, 1.38, 0.011);
  const lowerSupportOutline = [
      [-0.543, 0.274],
      [-0.509, 0.429],
      [-0.276, 1.843],
      [-0.289, 2.019],
      [-0.342, 2.138],
      [-0.435, 2.245],
      [-0.566, 2.35],
      [-0.738, 2.422],
      [-0.968, 2.473],
      [-0.968, 2.613],
      [1.777, 2.613],
      [1.777, 2.478],
      [1.547, 2.447],
      [1.345, 2.387],
      [1.179, 2.3],
      [1.026, 2.17],
      [0.91, 2.005],
      [0.818, 1.814],
      [0.75, 1.587],
      [0.582, 0.668],
      [0.587, 0.527],
      [0.632, 0.373],
      [0.684, 0.274],
    ],
    upperSupportOutline = [
      [-0.035, 2.64],
      [0.198, 4.156],
      [0.182, 4.295],
      [0.137, 4.419],
      [0.067, 4.52],
      [-0.075, 4.624],
      [-0.244, 4.657],
      [-0.244, 4.739],
      [3.332, 4.743],
      [3.332, 4.65],
      [2.364, 4.614],
      [2.075, 4.561],
      [1.841, 4.479],
      [1.611, 4.341],
      [1.4, 4.132],
      [1.243, 3.911],
      [1.131, 3.683],
      [1.053, 3.406],
      [0.927, 2.65],
    ],
    portholePoints = [];
  for (let w = 0; w < 32; w++) {
    const g = (PROPS_TAU * w) / 32;
    portholePoints.push([0.134 + 0.191 * cos(g) + 0.082 * sin(g), 1.31 + 0.679 * sin(g)]);
  }
  addSidePlaneExtrusion(towerGroup, paintMaterial, lowerSupportOutline, 0, 1.11, 0.023, [portholePoints]);
  addSidePlaneExtrusion(towerGroup, paintMaterial, upperSupportOutline, 0.166, 1.015, 0.026);
  for (const w of [-1, 1]) {
    const g = w * 0.552,
      y = [
        [-0.451, 0.279],
        [-0.131, 2.292],
        [-0.137, 2.412],
        [-0.194, 2.541],
        [-0.076, 2.547],
        [-0.02, 2.432],
        [-0.023, 2.267],
        [-0.329, 0.279],
      ];
    addSidePlaneExtrusion(towerGroup, materials.stucco, y, g, 0.091, 0.006);
    const M = addPropsGroup(towerGroup, w * 0.557, 1.31, 0.134, PI * 0.5);
    M.rotation.order = "YXZ";
    const z = [];
    for (let v = 0; v <= 40; v++) {
      const A = (PROPS_TAU * v) / 40;
      z.push([w * 0.011 - 0.215 * cos(A) - 0.082 * sin(A), 0.714 * sin(A), 0]);
    }
    addTubeAlongPath(M, materials.worn, z, 0.013, {
      sides: 6,
      phase: w,
    });
    addSidePlaneExtrusion(
      towerGroup,
      materials.stucco,
      [
        [0.048, 2.752],
        [0.279, 4.321],
        [0.414, 4.524],
        [0.552, 4.522],
        [0.391, 4.301],
        [0.163, 2.752],
      ],
      0.167 + w * 0.504,
      0.077,
      0.009,
    );
    for (const v of [0, 0.063]) {
      const A = addPropsGroup(towerGroup, 0.166 + w * 0.649, 4.795 + v, 1.617);
      materials.box(A, "tile", 3166311, 0, 0, 0, 0.018, 0.022, 3.655);
    }
  }
  const lowerSlabMesh = addExtrudedShapeMesh(
    towerGroup,
    concreteMaterial,
    [
      [-1.535, 2.536],
      [1.641, 2.536],
      [1.641, 2.606],
      [-1.54, 2.606],
    ],
    0.351,
    {
      bevel: 0.009,
    },
  );
  lowerSlabMesh.position.z = 0.918;
  for (const w of [-1, 1]) {
    const g = [
        [0.464, 1.678],
        [0.642, 1.974],
        [0.722, 2.106],
        [0.838, 2.239],
        [0.99, 2.343],
        [1.148, 2.421],
        [1.354, 2.466],
        [1.571, 2.506],
        [1.571, 2.583],
        [0.469, 2.583],
      ],
      y = addExtrudedShapeMesh(
        towerGroup,
        paintMaterial,
        g.map(([z, v]) => [z * w, v]),
        0.427,
        {
          bevel: 0.008,
        },
      );
    y.position.z = 0.776;
    const M = addExtrudedShapeMesh(
      towerGroup,
      materials.stucco,
      g.map(([z, v]) => [z * w, v]),
      0.143,
      {
        bevel: 0.013,
      },
    );
    M.position.z = -0.109;
  }
  const lowerDeckOutline = [
    [-1.54, -1.337],
    [-1.49, -1.351],
    [-0.981, -1.341],
    [-0.819, -1.293],
    [-0.791, -1.317],
    [-0.757, -1.283],
    [-0.731, -1.323],
    [-0.65, -1.34],
    [1.439, -1.34],
    [1.615, -1.286],
    [1.699, -1.154],
    [1.699, 1.171],
    [1.523, 1.331],
    [-1.471, 1.328],
    [-1.598, 1.218],
    [-1.598, -1.211],
  ];
  addBeveledSlabMesh(
    towerGroup,
    materials.stucco,
    0,
    2.68,
    0.371,
    3.3,
    0.22,
    2.67,
    0.014,
    7.143,
    lowerDeckOutline,
  );
  addBeveledSlabMesh(towerGroup, concreteMaterial, 0.045, 2.789, 0.365, 3.196, 0.03, 2.612, 0.004);
  const balconyOutline = [
    [-0.463, -0.991],
    [-0.397, -1.042],
    [0.037, -1.042],
    [0.091, -0.975],
    [0.139, -0.981],
    [0.183, -0.899],
    [0.26, -0.931],
    [0.279, -0.861],
    [0.378, -0.952],
    [0.476, -0.931],
    [0.476, 0.985],
    [-0.462, 0.985],
  ];
  addBeveledSlabMesh(
    towerGroup,
    materials.stucco,
    -1.083,
    2.69,
    2.431,
    0.927,
    0.207,
    2.058,
    0.009,
    1.8,
    balconyOutline,
  );
  addBeveledSlabMesh(
    towerGroup,
    materials.enamel,
    -1.083,
    2.804,
    2.432,
    0.89,
    0.032,
    2.014,
    0.003,
    1.985,
    balconyOutline.map(([w, g]) => [w * 0.937, g * 0.972]),
  );
  addSidePlaneExtrusion(
    towerGroup,
    paintMaterial,
    [
      [1.31, 2.226],
      [1.473, 2.354],
      [1.665, 2.443],
      [1.941, 2.505],
      [3.241, 2.563],
      [3.241, 2.61],
      [1.053, 2.61],
      [1.01, 2.333],
    ],
    -1.078,
    0.435,
    0.009,
  );
  buildDanglingStrandFringe(towerGroup, materials, -0.955, 2.634, 3.365, 0.254, 0.081, 4);
  for (let w = 0; w < 5; w++) {
    const g = w / 5,
      y = [-1.007 + 0.317 * g, 2.68 + 0.021 * sin(w * 7), 3.397 - 0.037 * g];
    addTubeAlongPath(
      towerGroup,
      materials.worn,
      [
        y,
        propsAddArrays(y, [0.004, -0.115, 0.103]),
        propsAddArrays(y, [w * 0.015 - 0.037, -0.14 - 0.433 * g, 0.083]),
      ],
      0.0042,
      {
        sides: 5,
      },
    );
  }
  const railGroup = addPropsGroup(towerGroup, 0, 2.795, 0);
  buildPlatformRailing(
    railGroup,
    materials,
    [
      [-0.998, -0.893],
      [-1.498, -0.893],
      [-1.501, 0.485],
      [-1.505, 1.68, -0.076],
      [-1.526, 2.364, -0.179],
    ],
    0.913,
    3,
  );
  buildPlatformRailing(
    railGroup,
    materials,
    [
      [-0.276, -0.904],
      [0.732, -0.904],
      [1.597, -0.871],
      [1.624, 0.401],
      [1.601, 1.601],
      [0.469, 1.621, -0.019],
      [-0.558, 1.597],
      [-0.681, 2.317, -0.025],
    ],
    0.913,
    2,
  );
  buildTowerLadder(towerGroup, materials, -0.644, -0.985, 0, 2.8, 0.672);
  buildTowerLadder(towerGroup, materials, 0.396, -0.31, 2.79, 4.923, 0.365);
  const upperDeckOutline = [
    [-0.641, -1.824],
    [-0.431, -1.909],
    [0.286, -1.904],
    [0.367, -1.86],
    [0.401, -1.881],
    [0.453, -1.828],
    [0.541, -1.856],
    [0.639, -1.757],
    [0.639, 1.811],
    [0.547, 1.902],
    [-0.54, 1.902],
    [-0.641, 1.814],
  ];
  addBeveledSlabMesh(
    towerGroup,
    materials.stucco,
    0.166,
    4.815,
    1.612,
    1.278,
    0.206,
    3.808,
    0.014,
    4.2,
    upperDeckOutline,
  );
  addBeveledSlabMesh(
    towerGroup,
    materials.enamel,
    0.166,
    4.934,
    1.619,
    1.218,
    0.044,
    3.74,
    0.005,
    3.3,
    upperDeckOutline.map(([w, g]) => [w * 0.951, g * 0.979]),
  );
  for (const w of [-1, 1]) {
    const g = 0.166 + 0.576 * w,
      y = w === 1,
      M = addPropsGroup(towerGroup, 0, 4.946, 0);
    buildPlatformRailing(
      M,
      materials,
      [
        [g, -0.178],
        [g, 0.754],
        [g, 1.623, y ? -0.047 : 0],
        [g + (y ? 0.155 : 0), 2.174, y ? -0.346 : -0.056],
      ],
      0.811,
      8 + w,
    );
    for (let z = 0; z < 8; z++) {
      const v = 4.749 + 0.013 * sin(9 * z),
        A = addPropsGroup(towerGroup, 0.166 + w * 0.65, v, 0.052 + z * 0.447);
      A.rotation.z = (-w * PI) / 2;
      addCylinderMesh(A, materials.worn, 0, 0, 0, 0.019, 0.012, 6);
    }
  }
  buildDanglingStrandFringe(towerGroup, materials, 0.483, 4.812, 3.384, 0.201, 0.132, 3);
  addTubeAlongPath(
    towerGroup,
    materials.worn,
    [
      [0.328, 4.95, 3.382],
      [0.382, 4.977, 3.518, 0.037],
      [0.433, 4.81, 3.562, 0.04],
      [0.549, 4.478, 3.542],
      [0.673, 4.044, 3.617, 0.09],
      [0.638, 3.958, 3.649],
      [0.507, 3.941, 3.552],
    ],
    0.008,
    {
      sides: 6,
    },
  );
  buildPlatformHeightSign(towerGroup, materials, 0.095, 4.809, 3.528, true);
  buildPlatformHeightSign(towerGroup, materials, -1.294, 2.689, 3.476, false);
  buildTowerClock(towerGroup, materials);
}
function buildLifebuoyRing(parentNode, materials, isHangingVariant) {
  const rng = materials.rng(isHangingVariant ? 22103 : 21964),
    ringRadius = 0.297,
    quarterTurn = PI / 2,
    firstSegmentAngle = 0.348,
    segmentMargin = 0.194,
    twineMaterial = materials.twine,
    concreteMaterial = materials.mat("concrete", 13408606, {
      side: 2,
    }),
    stitchMaterial = materials.mat("fabric", 8938808, {
      side: 2,
    }),
    ringPoint = (c, i, p) => {
      const b = ringRadius + p * cos(i) + 0.003 * cos(c * 7 + i * 3),
        h = 0.003 * sin(5 * c + 2 * i);
      return [b * cos(c), b * sin(c), p * sin(i) + h];
    };
  addParametricGridMesh(
    parentNode,
    concreteMaterial,
    52,
    13,
    (c, i) => ringPoint(c * PROPS_TAU, i * PROPS_TAU, 0.069),
    (c, i) => [c * 2.061, i * 0.531],
    true,
  );
  for (let c = 0; c < 4; c++) {
    const i = firstSegmentAngle + c * quarterTurn,
      p = i + quarterTurn,
      b = isHangingVariant && c === 3,
      h = (M) =>
        b ? 0.53 * exp(-((M - 0.271) ** 2) * 38) * (0.84 + 0.16 * cos(M * 72) + 0.104 * sin(M * 128)) : 0,
      m = (M, z) => {
        const v = propsLerp(i + segmentMargin + h(z), p - segmentMargin, M),
          A = 0.0023 * sin(7 * v + 3 * z) + 0.0018 * sin(37 * v - 4 * z),
          j = 0.013 * h(z) * exp(-9 * M);
        return ringPoint(v, z * PROPS_TAU, 0.075 + A + j);
      };
    addParametricGridMesh(
      parentNode,
      materials.fabric,
      14,
      b ? 34 : 14,
      m,
      createAtlasUvMapper(materials.fabric, 0.68, 0.863, 0.5 + 0.47 * sin(4 * c), 0.46 + 0.33 * cos(1.7 * c)),
      true,
    );
    if (b)
      for (let M = 2; M < 19; M++) {
        const z = m(0, M / 34),
          v = rng() * 0.028 + 0.012;
        addTubeAlongPath(
          parentNode,
          M % 2 ? stitchMaterial : twineMaterial,
          [z, propsAddArrays(z, [-v, -0.003, 0.009]), propsAddArrays(z, [-v * 1.074, -0.021, 0.001])],
          0.0014,
          {
            sides: 4,
          },
        );
      }
    const w = (M, z) => {
      const v = i + segmentMargin * 2 * (M - 0.5) + 0.011 * sin(8 * z + c),
        A = exp(-(min(z, 1 - z) ** 2) * 327);
      return ringPoint(v, z * PROPS_TAU, 0.081 + 0.019 * A - 0.004 * cos(2 * PI * M));
    };
    addParametricGridMesh(parentNode, materials.chalk, 6, 16, w, (M, z) => [M * 0.147, z * 0.574], true);
    for (const M of [0, 1]) {
      const z = [];
      for (let v = 0; v <= 16; v++) z.push(w(M, v / 16));
      addTubeAlongPath(parentNode, stitchMaterial, z, 0.0029, {
        sides: 4,
      });
    }
    const g = ringPoint(i, 0, 0.089);
    addTorusMesh(parentNode, materials.worn, g[0], g[1], 0, 0.018, 0.0047, 10, 5).rotation.x = 0.64;
    const y = (M) => {
      const z = i + M * quarterTurn,
        v = 0.387 + (0.031 + 0.024 * sin(c * 7)) * sin(M * PI);
      return [
        cos(z) * v,
        sin(z) * v - 0.054 * sin(M * PI),
        isHangingVariant ? 0.026 * sin(2 * PI * M) : -0.076 * max(0, sin(M * PI)) ** 0.45,
      ];
    };
    if (!b)
      addTubeAlongPath(
        parentNode,
        twineMaterial,
        Array.from(
          {
            length: 15,
          },
          (M, z) => y(z / 14),
        ),
        0.008,
        {
          sides: 6,
          phase: c,
        },
      );
    else {
      const M = y(0),
        z = y(1);
      addTubeAlongPath(
        parentNode,
        twineMaterial,
        [
          M,
          propsAddArrays(M, [0.079, -0.027, 0]),
          propsAddArrays(M, [0.136, -0.076, 0.042]),
          propsAddArrays(M, [0.131, -0.167, 0.032]),
          propsAddArrays(M, [0.123, -0.25, 0.04]),
        ],
        0.008,
        {
          sides: 6,
        },
      );
      addTubeAlongPath(
        parentNode,
        twineMaterial,
        [
          z,
          propsAddArrays(z, [0.034, -0.037, 0.021]),
          propsAddArrays(z, [0.035, -0.171, 0.017]),
          propsAddArrays(z, [0.027, -0.34, 0.011]),
          propsAddArrays(z, [0.011, -0.45, 0.036]),
          propsAddArrays(z, [0.048, -0.51, 0.028]),
        ],
        0.008,
        {
          sides: 6,
        },
      );
    }
  }
}
function buildLifeguardChair(parentNode, materials) {
  const chairGroup = addPropsGroup(parentNode, -12.479, 0, 8.95, PI / 2);
  materials.block(-12.479, 8.95, 0.957, 1.445, PI / 2);
  const woodMaterial = materials.mat("wood", 12030064, {
    side: 2,
  });
  for (const a of [-1, 1]) {
    const n = a * 0.34,
      e = a * 0.39;
    for (const c of [0.66, -0.601]) {
      addBoltedFlange(chairGroup, materials, e, 0, c, 0.019);
      addCylinderMesh(chairGroup, materials.worn, e, 0.072, c, 0.023, 0.052, 9);
    }
    addTubeAlongPath(
      chairGroup,
      materials.chipped,
      [
        [e, 0.036, 0.66],
        [n, 1.27, 0.303],
        [n, 1.998, 0.137, 0.127],
        [n, 1.984, -0.351, 0.061],
        [n, 1.732, -0.293],
      ],
      0.019,
      {
        sides: 10,
        phase: 3 * a,
      },
    );
    addTubeAlongPath(
      chairGroup,
      materials.chipped,
      [
        [e, 0.036, -0.601],
        [n, 1.345, -0.327],
        [n, 1.729, -0.287, 0.102],
        [n, 2.351, -0.431],
      ],
      0.021,
      {
        sides: 10,
        phase: 7 * a,
      },
    );
    addTubeAlongPath(
      chairGroup,
      materials.enamel,
      [
        [e, 0.35, 0.581],
        [n, 1.182, -0.341],
        [n, 1.276, -0.368],
      ],
      0.014,
      {
        sides: 8,
        phase: a,
      },
    );
    addTubeAlongPath(
      chairGroup,
      materials.worn,
      [
        [e, 0.344, -0.529],
        [n, 1.189, 0.294],
      ],
      0.012,
      {
        sides: 8,
      },
    );
    for (const [c, i, p] of [
      [0.301, 0.014, 1.109],
      [1.307, 0.008, 0.712],
      [1.68, -0.042, 0.503],
    ]) {
      const b = addPropsGroup(chairGroup, a * (0.34 + 0.048 * propsClamp(1 - c)), c, i);
      b.rotation.x = PI / 2;
      addCylinderMesh(b, materials.worn, 0, 0, 0, 0.013, p, 8);
    }
    for (const [c, i] of [
      [0.743, 0.023],
      [1.327, 0.271],
      [1.716, -0.28],
      [2.238, -0.408],
    ]) {
      const p = addPropsGroup(chairGroup, a * (0.36 + 0.038 * propsClamp(1 - c)), c, i);
      p.rotation.z = (PI / 2) * a;
      addCylinderMesh(p, materials.worn, 0, 0, 0, 0.024, 0.016, 9);
      addCylinderMesh(p, materials.bronze, 0, -0.013, 0, 0.014, 0.017, 6);
    }
    const s = addBeveledSlabMesh(chairGroup, woodMaterial, n, 2.014, -0.102, 0.088, 0.033, 0.403, 0.006, a);
    s.rotation.y = 0.017 * a;
    for (const c of [0.016, -0.243])
      addCylinderMesh(chairGroup, materials.bronze, n, 2.033, c, 0.007, 0.004, 6);
  }
  addTubeAlongPath(
    chairGroup,
    materials.worn,
    [
      [-0.38, 0.331, -0.542],
      [0.341, 1.279, -0.337],
    ],
    0.014,
    {
      sides: 8,
    },
  );
  addTubeAlongPath(
    chairGroup,
    materials.chipped,
    [
      [0.38, 0.331, -0.542],
      [-0.341, 1.279, -0.337],
    ],
    0.014,
    {
      sides: 8,
    },
  );
  addTubeAlongPath(
    chairGroup,
    materials.chipped,
    [
      [-0.34, 2.326, -0.426],
      [-0.34, 2.391, -0.448, 0.064],
      [0.34, 2.391, -0.448, 0.064],
      [0.34, 2.326, -0.426],
    ],
    0.019,
    {
      sides: 9,
    },
  );
  for (let a = 0; a < 5; a++) {
    const n = 0.256 + a * 0.263,
      e = 0.657 - 0.288 * n,
      s = 0.784 - n * 0.078,
      c = addPropsGroup(chairGroup, 0, n, e);
    if (a === 1) {
      c.rotation.x = 0.236;
      c.rotation.z = 0.091;
      c.position.y -= 0.03;
    }
    addBeveledSlabMesh(
      c,
      a === 3 ? materials.enamel : woodMaterial,
      0,
      0,
      0,
      s,
      0.034,
      0.136,
      0.004,
      a * 0.76,
    );
    materials.box(c, "rust", 11771017, 0, -0.023, 0, s, 0.018, 0.043);
    for (const i of [-1, 1])
      addCylinderMesh(c, materials.worn, i * (s / 2 - 0.029), 0.019, 0.013, 0.008, 0.005, 7);
  }
  const addSlatRow = (a, n) => {
    for (let e = 0; e < a; e++) {
      const [s, c, i, p] = n(e),
        b = addPropsGroup(chairGroup, s, c, i);
      b.rotation.x = p;
      const h =
        e % 2
          ? materials.mat("wood", 11635292, {
              side: 2,
            })
          : woodMaterial;
      addBeveledSlabMesh(b, h, 0, 0, 0, 0.682, 0.038, 0.087, 0.004, 5.723 * e);
      for (const m of [-1, 1]) addCylinderMesh(b, materials.worn, 0.309 * m, 0.019, 0, 0.006, 0.003, 6);
    }
  };
  addSlatRow(5, (a) => [0, 1.309, -0.167 + 0.093 * a, 0.013 * cos(4 * a)]);
  addSlatRow(5, (a) => [0, 1.706 + 0.005 * a, -0.232 + 0.094 * a, -0.043 + 0.014 * sin(3 * a)]);
  addSlatRow(3, (a) => [0, 2.113 + 0.097 * a, -0.357 - 0.021 * a, 1.356 + 0.026 * a]);
  const signGroup = addPropsGroup(chairGroup, -0.031, 1.126, 0.236),
    signPlate = addExtrudedShapeMesh(
      signGroup,
      materials.enamel,
      chamferedRectOutline(0.41, 0.234, 0.011),
      0.136,
      {
        bevel: 0.013,
      },
    );
  signPlate.rotation.z = -0.048;
  addExtrudedShapeMesh(signGroup, materials.chipped, chamferedRectOutline(0.386, 0.217, 0.015), 0.013, {
    bevel: 0.003,
  }).position.z = 0.074;
  addParametricGridMesh(
    signGroup,
    materials.ticket,
    1,
    1,
    (a, n) => [(a - 0.5) * 0.341, (0.5 - n) * 0.172, 0.083],
    createTicketAtlasUvMapper(5),
  );
  for (const a of [-1, 1])
    materials.box(signGroup, "iron", 6444871, 0.142 * a, 0.061, 0.084, 0.023, 0.067, 0.021);
  materials.box(signGroup, "rust", 12032119, 0, 0.126, 0.024, 0.238, 0.117, 0.148);
  const ringGroup = addPropsGroup(chairGroup, -0.468, 1.147, -0.028, -PI / 2);
  ringGroup.rotation.z = 0.14;
  buildLifebuoyRing(ringGroup, materials, true);
  addTubeAlongPath(
    chairGroup,
    materials.worn,
    [
      [-0.339, 1.645, 0.014],
      [-0.501, 1.668, 0.017, 0.041],
      [-0.525, 1.422, 0.017, 0.059],
      [-0.42, 1.39, 0.017],
    ],
    0.013,
    {
      sides: 8,
    },
  );
  for (const a of [-0.207, 0.144])
    addTubeAlongPath(
      chairGroup,
      materials.twine,
      [
        [-0.342, 1.719, a],
        [-0.519, 1.667, a - 0.021],
        [-0.538, 1.406, a],
        [-0.473, 1.285, a + 0.035],
        [-0.36, 1.341, a],
      ],
      0.005,
      {
        sides: 5,
      },
    );
  buildLifeguardParasol(chairGroup, materials);
}
function buildLifeguardParasol(parentNode, materials) {
  const poleGroup = addPropsGroup(parentNode, 0.24, 0, -0.55);
  poleGroup.rotation.x = -0.096;
  addCylinderMesh(poleGroup, materials.enamel, 0, 1.66, 0, 0.018, 3.319, 12);
  for (const e of [0.113, 1.34, 1.823, 2.635, 3.103])
    addCylinderMesh(poleGroup, materials.worn, 0, e, 0, 0.027, 0.064, 10);
  addTubeAlongPath(
    poleGroup,
    materials.worn,
    [
      [0.082, 1.307, 0.334],
      [-0.021, 1.31, 0.102],
      [-0.007, 1.366, -0.024],
    ],
    0.012,
    {
      sides: 6,
    },
  );
  const canopyGroup = addPropsGroup(poleGroup, 0, 3.126, 0, 0.377);
  canopyGroup.rotation.z = -0.13;
  const ribReach = [0.703, 0.683, 0.727, 0.69, 0.359, 0.256, 0.535, 0.709],
    ribDroop = [0.391, 0.398, 0.391, 0.435, 0.671, 0.787, 0.551, 0.377],
    fabricMaterialDark = materials.mat("fabric", 5467750, {
      side: 2,
    }),
    fabricMaterialLight = materials.mat("fabric", 13549476, {
      side: 2,
    }),
    ribPointAt = (e, s) => {
      const c = e % 8,
        i = (e * PI) / 4,
        p = 0.024 + s * ribReach[c];
      return [p * cos(i), -s * (0.22 + 0.78 * s) * ribDroop[c], p * sin(i)];
    };
  for (let e = 0; e < 8; e++) {
    const s = Array.from(
      {
        length: 8,
      },
      (h, m) => ribPointAt(e, m / 7),
    );
    addTubeAlongPath(canopyGroup, materials.worn, s, 0.006, {
      sides: 6,
      phase: e,
    });
    addTubeAlongPath(canopyGroup, materials.worn, [[0, -0.481, 0], ribPointAt(e, 0.513)], 0.005, {
      sides: 5,
    });
    addCylinderMesh(canopyGroup, materials.bronze, ...s[7], 0.009, 0.025, 6);
    if (e === 4) continue;
    const c = e === 3 || e === 5,
      i = e % 2 ? fabricMaterialDark : fabricMaterialLight,
      p = (h, m) => {
        const w = sin(PI * h),
          g = w ** 2 * (0.073 + 0.121 * sin(14 * h) + 0.041 * sin(49 * h) + 0.032 * sin(82 * h)),
          y = m * (c ? 0.88 - g : 1),
          M = ribPointAt(e, y),
          z = ribPointAt(e + 1, y),
          v = M.map((A, j) => propsLerp(A, z[j], h));
        v[1] -= y * w * (0.032 + 0.023 * sin(17 * h + 7 * m));
        if (c) v[1] -= w * m * m * (0.233 + 0.064 * sin(18 * h + 11 * m));
        return v;
      };
    addParametricGridMesh(canopyGroup, i, c ? 32 : 12, 13, p, (h, m) => [h * 0.514, m * 0.792], true);
    const b = (h, m) => {
      const w = p(h, 1),
        g = m * (0.069 + 0.018 * sin(9 * PI * h) + 0.024 * cos(5 * PI * h));
      return [w[0] - 0.009 * m * sin(11 * h), w[1] - g, w[2] + 0.016 * sin(7 * h) * m];
    };
    addParametricGridMesh(canopyGroup, i, 32, 3, b, (h, m) => [h * 0.554, m * 0.116]);
    if (!c) {
      const h = Array.from(
        {
          length: 33,
        },
        (m, w) => b(w / 32, 1),
      );
      addTubeAlongPath(canopyGroup, materials.twine, h, 0.0032, {
        sides: 4,
        phase: e,
      });
    }
  }
  addCylinderMesh(canopyGroup, materials.bronze, 0, 0.033, 0, 0.051, 0.081, 10, 0.017);
  addCylinderMesh(canopyGroup, materials.worn, 0, -0.473, 0, 0.046, 0.069, 11);
  const n = Array.from(
    {
      length: 17,
    },
    (e, s) => [0.03 + 0.032 * sin((12 * s) / 16), -0.47 - s * 0.068, 0.018 * sin(s * 0.44)],
  );
  addTubeAlongPath(canopyGroup, materials.twine, n, 0.0032, {
    sides: 4,
  });
}
function buildBenchEndFrame(benchGroup, materials, endX, frameMaterial, phase) {
  const endFrameOutline = [
      [-0.28, 0.032],
      [-0.252, 0.106],
      [-0.223, 0.232],
      [-0.233, 0.35],
      [-0.362, 0.96],
      [-0.351, 0.995],
      [-0.317, 0.992],
      [-0.215, 0.559],
      [-0.188, 0.493],
      [-0.129, 0.443],
      [-0.063, 0.417],
      [0.084, 0.411],
      [0.186, 0.426],
      [0.238, 0.442],
      [0.274, 0.437],
      [0.293, 0.41],
      [0.271, 0.388],
      [0.222, 0.363],
      [0.191, 0.32],
      [0.186, 0.261],
      [0.208, 0.113],
      [0.265, 0.032],
      [0.192, 0.031],
      [0.149, 0.176],
      [0.104, 0.263],
      [0.048, 0.293],
      [-0.036, 0.301],
      [-0.097, 0.277],
      [-0.145, 0.213],
      [-0.201, 0.031],
    ],
    holeOutline = [];
  for (let s = 0; s < 20; s++) {
    const c = (PROPS_TAU * s) / 20;
    holeOutline.push([0.166 * cos(c) - 0.012, 0.36 + 0.029 * sin(c) - 0.024 * cos(c) ** 3]);
  }
  addSidePlaneExtrusion(benchGroup, frameMaterial, endFrameOutline, endX, 0.043, 0.004, [holeOutline]);
  for (const s of [-0.235, 0.233]) {
    addBeveledSlabMesh(benchGroup, materials.worn, endX, 0.018, s, 0.098, 0.034, 0.117, 0.004);
    for (const c of [-1, 1])
      addCylinderMesh(benchGroup, materials.bronze, endX + 0.032 * c, 0.038, s, 0.008, 0.009, 6);
  }
  const scrollPoints = [];
  for (let s = 0; s < 18; s++) {
    const c = 1 - s / 17,
      i = c * PROPS_TAU * 1.17;
    scrollPoints.push([endX, 0.196 + (0.018 + 0.059 * c) * sin(i), (0.021 + 0.132 * c) * cos(i)]);
  }
  addTubeAlongPath(benchGroup, frameMaterial, [[endX, 0.292, 0.068], ...scrollPoints], 0.011, {
    sides: 7,
    phase: phase,
  });
  addTubeAlongPath(
    benchGroup,
    frameMaterial,
    [
      [endX, 0.372, 0.226],
      [endX, 0.601, 0.232, 0.088],
      [endX, 0.642, -0.23, 0.107],
      [endX, 0.506, -0.218],
    ],
    0.015,
    {
      sides: 9,
      phase: phase,
    },
  );
  const seatWoodMaterial = materials.mat("wood", 8939084, {
      side: 2,
    }),
    seatPlank = addBeveledSlabMesh(
      benchGroup,
      seatWoodMaterial,
      endX,
      0.646,
      -0.003,
      0.061,
      0.022,
      0.284,
      0.004,
      phase,
    );
  seatPlank.rotation.x += 0.097;
  for (const s of [-1, 1])
    addCylinderMesh(benchGroup, materials.bronze, endX, 0.658 - 0.009 * s, 0.088 * s, 0.005, 0.004, 6);
}
function buildBenchSlat(
  slatGroup,
  materials,
  slatMaterial,
  slatLength,
  slatWidth,
  seed,
  splitGap,
  isBackSlat,
) {
  const rng = materials.rng(2796 + seed),
    halfLength = slatLength * 0.5,
    halfWidth = slatWidth * 0.5,
    splitOutline = Array.from(
      {
        length: 13,
      },
      (i, p) => [splitGap + 0.025 * sin(p * 8) + 0.18 * (rng() - 0.5), halfWidth * (p / 6 - 1)],
    ),
    slatThickness = 0.031;
  if (!splitGap)
    addBeveledSlabMesh(
      slatGroup,
      slatMaterial,
      0,
      0,
      0,
      slatLength,
      slatThickness,
      slatWidth,
      0.003,
      1.31 * seed,
    );
  else {
    const i = splitOutline.map(([h, m]) => [h + 0.015, m]);
    addBeveledSlabMesh(
      slatGroup,
      slatMaterial,
      0,
      0,
      0,
      slatLength,
      slatThickness,
      slatWidth,
      8e-4,
      1.31 * seed,
      [[-halfLength, -halfWidth], ...splitOutline, [-halfLength, halfWidth]],
    );
    const p = addPropsGroup(slatGroup, 1.04, 0, 0);
    p.rotation.z = isBackSlat ? 0.197 : 0.367;
    p.rotation.y = isBackSlat ? -0.096 : 0.051;
    const splitHalfGroup = addPropsGroup(p, -1.04);
    addBeveledSlabMesh(
      splitHalfGroup,
      slatMaterial,
      0,
      0,
      0,
      slatLength,
      slatThickness,
      slatWidth,
      8e-4,
      1.31 * seed,
      [...i, [halfLength, halfWidth], [halfLength, -halfWidth]],
    );
    for (let h = 0; h < 9; h++) {
      const [m, w] = splitOutline[h + 1],
        g = 0.034 + rng() * 0.106;
      materials.rod(
        slatGroup,
        "wood",
        14402456,
        [m - 0.016, 0.011, -w],
        [m + g, -rng() * 0.069, -w + rng() * 0.007],
        0.0018,
        4,
      );
    }
  }
  for (const i of [-1, 1]) {
    const p = i * 1.04;
    if ((seed * 11 + i * 3) % 29 !== 0) {
      addCylinderMesh(slatGroup, materials.worn, p, 0.016, 0, 0.009, 0.004, 8);
      materials.box(slatGroup, "iron", 3355443, p, 0.018, 0, 0.012, 0.002, 0.0017, 0.497 * seed);
    }
  }
}
function buildWestBenches(parentNode, materials) {
  const slatColors = [12296828, 9598300, 12627342, 9599069, 12890774, 10783586];
  for (const [benchIndex, benchZ] of [2.09, 5.23, -5.16].entries()) {
    const benchYaw = PI / 2 + (benchIndex === 1 ? 0.021 : 0),
      benchGroup = addPropsGroup(parentNode, -13.924, 0, benchZ, benchYaw);
    materials.block(-13.924, benchZ, 2.638, 0.651, benchYaw);
    const frameMaterial = benchIndex === 1 ? materials.worn : materials.enamel,
      rng = materials.rng(569821 + benchIndex * 759);
    for (const e of [-1, 1])
      buildBenchEndFrame(benchGroup, materials, 1.04 * e, frameMaterial, 7 * benchIndex + e);
    for (const [e, s] of [
      [0.331, 0.148],
      [0.257, -0.176],
    ]) {
      const c = addPropsGroup(benchGroup, 0, e, s);
      c.rotation.z = -PI / 2;
      addCylinderMesh(c, materials.worn, 0, 0, 0, 0.013, 2.156, 8);
      for (const i of [-1, 1]) addCylinderMesh(c, materials.worn, 0, 1.071 * i, 0, 0.022, 0.022, 6);
    }
    for (let e = 0; e < 10; e++) {
      const s = e >= 6;
      if ((benchIndex === 1 && e === 7) || (benchIndex === 2 && [1, 8, 7].includes(e))) continue;
      const c = e / 5,
        i = e - 6,
        p = s
          ? addPropsGroup(benchGroup, 0, 0.605 + 0.109 * i, -0.194 - 0.026 * i)
          : addPropsGroup(benchGroup, 0, 0.427 + 0.033 * (2 * c - 1) ** 2, -0.151 + 0.079 * e);
      p.rotation.x = (s ? 1.342 : 0.283 * (0.5 - c)) + 0.022 * sin(benchIndex * 3 + e);
      p.rotation.y = 0.005 * sin(e * 9 + benchIndex);
      const b = slatColors[Math.floor(rng() * slatColors.length)],
        h =
          benchIndex === 0 && e === 5
            ? -0.172
            : benchIndex === 2 && e === 9
              ? 0.279
              : benchIndex === 1 && e === 3
                ? 0.42
                : 0,
        m = materials.mat("wood", b, {
          side: 2,
        });
      buildBenchSlat(p, materials, m, 2.588 - rng() * 0.052, s ? 0.094 : 0.067, 103 * benchIndex + e, h, s);
    }
    for (let e = 0; e < (benchIndex === 2 ? 24 : 11); e++) {
      const s = rng() * 2.378 - 1.189,
        c = rng() * 0.578 - 0.126,
        i = materials.box(
          benchGroup,
          "wood",
          e % 3 ? 10190948 : 14270361,
          s,
          0.006,
          c,
          0.038 + rng() * 0.218,
          0.01,
          0.004 + 0.022 * rng(),
          0.61 * (rng() - 0.5),
        );
      i.rotation.order = "YXZ";
      i.rotation.x = 0.164 * rng();
    }
    if (benchIndex === 0) {
      buildDrapedFringedCloth(addPropsGroup(benchGroup, -0.573, 0, 0), materials, 13285257, 1);
      buildFlipFlopPair(addPropsGroup(benchGroup, 0.411, 0.447, 0.092, -0.467), materials);
      buildShoePair(addPropsGroup(benchGroup, 0.703, 0.002, 0.227, 0.162), materials);
    } else if (benchIndex === 1) {
      buildDrapedFringedCloth(addPropsGroup(benchGroup, 0.416, 0, 0), materials, 8560285, 2);
      const e = addBeveledSlabMesh(
        benchGroup,
        materials.mat("wood", 12757624, {
          side: 2,
        }),
        -0.463,
        0.023,
        0.276,
        1.786,
        0.032,
        0.092,
        0.002,
        2.83,
      );
      e.rotation.order = "YXZ";
      e.rotation.y = -0.146;
    } else {
      const e = addBeveledSlabMesh(
        benchGroup,
        materials.mat("wood", 12230258, {
          side: 2,
        }),
        -0.455,
        0.253,
        0.309,
        1.613,
        0.032,
        0.093,
        0.003,
        9,
      );
      e.rotation.y = 0.285;
      e.rotation.z = 0.286;
    }
  }
}
function buildDrapedFringedCloth(parentNode, materials, colorHex, variantIndex) {
  const spineCurve = new CatmullRomCurve3(
      [
        [0, 0.654, -0.403],
        [0, 0.919, -0.368],
        [0, 0.996, -0.329],
        [0, 1.019, -0.286],
        [0, 0.997, -0.234],
        [0, 0.912, -0.202],
        [0, 0.581, -0.124],
        [0, 0.477, -0.063],
        [0, 0.462, 0.077],
        [0, 0.482, 0.207],
        [0, 0.451, 0.298],
        [0, variantIndex === 1 ? 0.173 : 0.33, 0.354],
      ].map(propsVector3FromArray),
    ),
    clothMaterial = materials.mat("fabric", colorHex, {
      side: 2,
    }),
    clothWidth = variantIndex === 1 ? 0.596 : 0.479,
    clothPointAt = (n, e) => {
      const s = 2 * n - 1,
        c = propsClamp(
          e +
            0.053 * sin(6 * n + 5 * e + variantIndex) * e ** 5 -
            0.023 * cos(9 * n + variantIndex) * (1 - e),
        ),
        i = spineCurve.getPointAt(c),
        p = spineCurve.getTangentAt(c),
        b =
          0.023 * sin(13 * n + 3 * e + variantIndex - 0.78 * cos(9 * e - 3 * n)) +
          0.012 * sin(33 * n + 7 * e + variantIndex) +
          0.007 * sin(51 * n - 11 * e),
        h = (0.27 + 0.73 * abs(2 * e - 1)) * (0.031 + b),
        m =
          0.112 * sin(4 * e + variantIndex) +
          0.016 * cos(8 * e + s) -
          0.065 * s * e +
          0.044 * sin(6 * n + 4 * e) * e ** 4,
        g =
          (1 - 0.33 * exp(-((s - 0.34) ** 2) * 6 - (e - 0.377) ** 2 * 17)) *
          (0.97 + 0.019 * sin(41 * n + 7 * e));
      return [0.5 * s * clothWidth + m, i.y + h * p.z, i.z - h * p.y, [g, g, g * 0.95]];
    };
  addParametricGridMesh(parentNode, clothMaterial, 30, 51, clothPointAt, (n, e) => [
    n * clothWidth,
    e * 1.421,
  ]);
  for (const [n, e] of [
    [0.02, 0.024],
    [0.063, 0.011],
    [0.882, 0.021],
    [0.922, 0.012],
  ])
    addParametricGridMesh(
      parentNode,
      materials.mat("fabric", variantIndex === 1 ? 6965302 : 3169125, {
        side: 2,
      }),
      30,
      2,
      (s, c) => {
        const i = n + e * c,
          p = clothPointAt(s, i),
          b = spineCurve.getTangentAt(i);
        return [p[0], p[1] + 0.0035 * b.z, p[2] - 0.0035 * b.y];
      },
      (s, c) => [s * clothWidth, c * 0.04],
    );
  const rng = materials.rng(161 + variantIndex);
  for (let n = 0; n < 39; n++) {
    if (rng() < 0.21) continue;
    const e = clothPointAt(n / 39, 1);
    materials.rod(
      parentNode,
      "fabric",
      colorHex,
      e,
      propsAddArrays(e, [0.011 * (rng() - 0.5), -0.016 - 0.032 * rng(), 0.011]),
      0.0028,
      4,
    );
  }
}
function buildFlipFlopPair(parentNode, materials) {
  const plasticMaterial = materials.mat("plastic", 4407357, {
      side: 2,
    }),
    glossMaterial = materials.mat("gloss", 3360590, {
      side: 2,
    });
  for (const u of [-1, 1]) {
    const x = addPropsGroup(parentNode, u * 0.037, 0.022, 0, u * 0.093);
    x.rotation.z = u * 0.09;
    const l = addTorusMesh(x, plasticMaterial, 0, 0, 0, 0.024, 0.0043, 17, 6);
    l.scale.x = 1.32;
    l.rotation.x = PI / 2;
    const a = addCylinderMesh(x, glossMaterial, 0, -0.004, 0, 0.025, 0.014, 17, 0.02);
    a.scale.x = 1.327;
    const outerTreadRing = addTorusMesh(x, materials.tread, 0, -0.014, 0, 0.027, 0.003, 17, 5);
    outerTreadRing.scale.x = 1.29;
    outerTreadRing.rotation.x = PI / 2;
  }
  addTubeAlongPath(
    parentNode,
    plasticMaterial,
    [
      [-0.016, 0.021, 0],
      [0, 0.029, 0],
      [0.016, 0.021, 0],
    ],
    0.003,
    {
      sides: 5,
    },
  );
  const strapCurve = new CatmullRomCurve3(
    [
      [-0.068, 0.019, 0],
      [-0.101, 0.006, 0.049],
      [-0.161, 0.006, 0.017],
      [-0.149, 0.006, -0.043],
      [-0.066, 0.006, -0.074],
      [0.032, 0.006, -0.103],
      [0.097, 0.006, -0.046],
      [0.067, 0.017, 0],
    ].map(propsVector3FromArray),
  );
  addParametricGridMesh(
    parentNode,
    plasticMaterial,
    36,
    2,
    (u, x) => {
      const l = strapCurve.getPointAt(u),
        a = strapCurve.getTangentAt(u);
      return [l.x + 0.004 * a.z * (2 * x - 1), l.y + 0.008 * (x - 0.5), l.z - 0.004 * a.x * (2 * x - 1)];
    },
    (u, x) => [u * 0.5, x * 0.012],
  );
}
function buildShoePair(parentNode, materials) {
  for (const sideSign of [-1, 1]) {
    const shoeGroup = addPropsGroup(parentNode, 0.108 * sideSign, 0, sideSign * 0.04, sideSign * 0.226),
      fabricMaterial = materials.mat("fabric", 12096595, {
        side: 2,
      }),
      plasticMaterial = materials.mat("plastic", 2766645, {
        side: 2,
      }),
      upperPointAt = (l, a) => {
        const n = (l - 0.5) * (0.126 + 0.068 * a),
          e =
            0.009 +
            0.005 * (2 * l - 1) ** 4 +
            (sideSign < 0 ? 0.035 : 0.013) * a ** 4 +
            0.007 * sin(9 * a + 2 * l);
        return [n, e, a * (0.264 - 0.019 * cos(l * PI * 2))];
      };
    addParametricGridMesh(shoeGroup, fabricMaterial, 10, 14, upperPointAt, (l, a) => [l * 0.221, a * 0.318]);
    for (const l of [0, 0.231, 0.769, 1]) {
      const a = Array.from(
        {
          length: 11,
        },
        (n, e) => upperPointAt(l, e / 10),
      );
      addTubeAlongPath(shoeGroup, plasticMaterial, a, l === 0 || l === 1 ? 0.005 : 0.003, {
        sides: 4,
      });
    }
    addParametricGridMesh(shoeGroup, plasticMaterial, 14, 10, (l, a) => {
      const n = l * PI;
      return [
        0.064 * cos(n),
        0.007 + 0.066 * sin(n) * (0.91 + 0.134 * cos(7 * a)),
        0.012 - 0.148 * a - 0.042 * sin(n) * a,
      ];
    });
    addTubeAlongPath(
      shoeGroup,
      plasticMaterial,
      [
        [-0.061, 0.012, -0.087],
        [-0.061, 0.035, -0.229, 0.042],
        [0, 0.049, -0.27, 0.044],
        [0.065, 0.029, -0.24, 0.043],
        [0.061, 0.013, -0.089],
      ],
      0.0062,
      {
        sides: 5,
      },
    );
  }
}
function buildLaneLineReel(parentNode, materials) {
  const diagAngle = PI / 4,
    reelGroup = addPropsGroup(parentNode, -12.921, 0, -13.968, diagAngle),
    hubHeight = 0.691,
    flangeOffset = 0.482,
    addAxisCylinder = (A, j, S, D, P, L, T, X = 12) => {
      const q = addCylinderMesh(A, j, S, D, P, L, T, X);
      q.rotation.z = PI / 2;
      return q;
    };
  materials.block(-12.921, -13.968, 1.573, 1.211, diagAngle);
  for (const A of [-1, 1]) {
    const j = A * 0.598;
    addTubeAlongPath(
      reelGroup,
      materials.enamel,
      [
        [j, 0.183, 0.446],
        [j, 0.709, 0, 0.117],
        [j, 0.18, -0.442],
      ],
      0.027,
      {
        sides: 10,
        phase: 3.72 * A,
      },
    );
    addTubeAlongPath(
      reelGroup,
      materials.worn,
      [
        [j, 0.181, 0.479],
        [j, 0.181, -0.479],
      ],
      0.025,
      {
        sides: 9,
      },
    );
    addTubeAlongPath(
      reelGroup,
      materials.chipped,
      [
        [j, 0.399, 0.251],
        [j, 0.399, -0.281],
      ],
      0.016,
      {
        sides: 8,
        phase: A,
      },
    );
    addTubeAlongPath(
      reelGroup,
      materials.chipped,
      [
        [j, 0.185, -0.416],
        [j, 1.003, -0.577, 0.099],
        [A * 0.396, 1.052, -0.584],
      ],
      0.019,
      {
        sides: 9,
        phase: A,
      },
    );
    addAxisCylinder(reelGroup, materials.worn, j, hubHeight, 0, 0.077, 0.089, 15);
    addAxisCylinder(reelGroup, materials.bronze, j * 1.081, hubHeight, 0, 0.057, 0.022, 14);
    const S = addPropsGroup(reelGroup, A * flangeOffset, hubHeight, 0, PI / 2);
    addTorusMesh(S, materials.enamel, 0, 0, 0, 0.468, 0.017, 44, 7);
    addTorusMesh(S, materials.worn, 0, 0, 0, 0.312, 0.011, 39, 6);
    addTorusMesh(S, materials.chipped, 0, 0, 0, 0.44, 0.009, 41, 6);
    for (let D = 0; D < 8; D++) {
      const P = (PROPS_TAU * D) / 8,
        L = addPropsGroup(S);
      L.rotation.z = P;
      materials.box(L, "rust", 11965305, 0, 0.259, 0, 0.038, 0.391, 0.019);
      materials.box(L, "iron", 10724755, 0, 0.435, 0.008, 0.047, 0.051, 0.011);
      materials.rod(L, "metal", 7754043, [0, 0.434, 0.011], [0, 0.434, 0.021], 0.008, 6);
    }
    for (const D of [-1, 1]) {
      const P = addPropsGroup(reelGroup, j, 0.193, 0.426 * D, A * 0.769 + D * 1.4);
      addBeveledSlabMesh(P, materials.worn, 0, -0.021, 0, 0.111, 0.014, 0.134, 0.003);
      addCylinderMesh(P, materials.iron, 0, -0.042, 0, 0.043, 0.027, 10);
      for (const L of [-1, 1])
        materials.box(P, "rust", 9666659, 0.034 * L, -0.079, 0.024, 0.009, 0.093, 0.083).rotation.x = 0.29;
      addAxisCylinder(P, materials.worn, 0, -0.122, 0.047, 0.014, 0.101, 8);
      addAxisCylinder(P, materials.tread, 0, -0.122, 0.047, 0.066, 0.044, 16);
      addAxisCylinder(P, materials.worn, 0, -0.122, 0.047, 0.036, 0.056, 12);
      addTorusMesh(P, materials.tread, 0, -0.122, 0.047, 0.057, 0.014, 15, 6).rotation.y = PI / 2;
    }
  }
  addTubeAlongPath(
    reelGroup,
    materials.enamel,
    [
      [-0.399, 1.054, -0.584],
      [0.399, 1.054, -0.584],
    ],
    0.022,
    {
      sides: 10,
    },
  );
  for (const A of [-1, 1])
    addTubeAlongPath(
      reelGroup,
      materials.worn,
      [
        [-0.587, 0.195, 0.402 * A],
        [0.587, 0.195, 0.402 * A],
      ],
      0.018,
      {
        sides: 8,
      },
    );
  addAxisCylinder(reelGroup, materials.chipped, 0, hubHeight, 0, 0.092, 1.384, 18);
  addAxisCylinder(reelGroup, materials.worn, 0, hubHeight, 0, 0.265, 0.951, 23);
  for (let A = 0; A < 12; A++) {
    const j = (PROPS_TAU * A) / 12;
    addAxisCylinder(
      reelGroup,
      materials.iron,
      0,
      hubHeight + 0.261 * cos(j),
      0.261 * sin(j),
      0.019,
      0.947,
      7,
    );
  }
  const crankGroup = addPropsGroup(reelGroup, 0.697, hubHeight, 0);
  crankGroup.rotation.x = 0.848;
  materials.box(crankGroup, "iron", 9541253, 0, -0.115, 0, 0.021, 0.294, 0.041);
  addAxisCylinder(crankGroup, materials.bronze, 0.018, 0, 0, 0.034, 0.064, 7);
  addAxisCylinder(crankGroup, materials.worn, 0.083, -0.233, 0, 0.019, 0.182, 9);
  addAxisCylinder(crankGroup, materials.tread, 0.104, -0.233, 0, 0.024, 0.091, 10);
  const toWorldPoint = ([A, j, S]) =>
      new Vector3(
        -12.921 + A * cos(diagAngle) + S * sin(diagAngle),
        j,
        -13.968 + S * cos(diagAngle) - A * sin(diagAngle),
      ),
    ropePoints = [];
  for (let A = 0; A <= 168; A++) {
    const j = A / 168,
      S = 0.783 + (j - 1) * 7.65 * PROPS_TAU,
      D = 0.338 + 0.004 * cos(3 * S) + 0.003 * cos(9 * S);
    ropePoints.push(toWorldPoint([0.401 - 0.806 * j, hubHeight + D * cos(S), D * sin(S)]));
  }
  ropePoints.push(
    toWorldPoint([-0.412, 0.558, 0.567]),
    toWorldPoint([-0.411, 0.19, 0.903]),
    toWorldPoint([-0.412, 0.066, 1.121]),
  );
  ropePoints.push(
    ...[
      [-12.243, 0.056, -12.653],
      [-11.928, 0.053, -12.304],
      [-11.657, 0.053, -12.063],
      [-11.531, 0.052, -11.94],
      [-11.448, -0.011, -11.856],
      [-11.427, -0.189, -11.796],
      [-11.433, -1.126, -11.688],
      [-11.427, -2.154, -11.576],
      [-11.391, -2.491, -11.492],
      [-11.235, -2.618, -11.406],
      [-10.764, -2.638, -11.452],
      [-10.161, -2.645, -11.603],
      [-9.541, -2.652, -11.341],
      [-8.987, -2.644, -10.778],
      [-8.691, -2.639, -10.177],
      [-8.176, -2.632, -9.999],
      [-7.74, -2.641, -10.284],
      [-7.549, -2.639, -10.751],
      [-7.347, -2.627, -11.428],
    ].map(propsVector3FromArray),
  );
  const ropeCurve = new CatmullRomCurve3(ropePoints);
  ropeCurve.arcLengthDivisions = 1173;
  const ropeTotalLength = ropeCurve.getLength(),
    ropePointAt = (A) => ropeCurve.getPointAt(propsClamp(A / ropeTotalLength)),
    ropeShownLength = min(ropeTotalLength, 25),
    ropeSamples = [];
  for (let A = 0; A <= 235; A++) ropeSamples.push(ropePointAt((ropeShownLength * A) / 235).toArray());
  addTubeAlongPath(parentNode, materials.twine, ropeSamples, 0.008, {
    sides: 5,
  });
  const floatMaterials = [13945254, 12801857, 5860468, 10437427, 12564649].map((A) =>
      materials.mat("paint", A, {
        side: 2,
      }),
    ),
    floatProfile = [
      [0.007, -0.067],
      [0.026, -0.067],
      [0.041, -0.052],
      [0.048, -0.034],
      [0.049, 0.029],
      [0.042, 0.051],
      [0.027, 0.067],
      [0.007, 0.067],
    ],
    floatGeometry = remapCylinderUvToAtlas(
      new LatheGeometry(
        floatProfile.map((A) => new Vector2(...A)),
        10,
      ),
      materials.chalk,
      0.31,
      0.141,
    );
  floatGeometry.normalizeNormals();
  const upAxis = new Vector3(0, 1, 0),
    floatRng = materials.rng(40975),
    floatCount = Math.floor(ropeShownLength / 0.173);
  for (let A = 0; A < floatCount; A++) {
    if (A === 22 || A === 91 || A > floatCount - 5) continue;
    const j = ((A + 0.5) * ropeShownLength) / floatCount,
      S = ropePointAt(j),
      D = ropePointAt(j - 0.043),
      P = ropePointAt(j + 0.043),
      L = abs(j - 5 * Math.round(j / 5)) < 0.142,
      T = A % 8 < 4,
      X = L ? 2 : T ? (floatRng() < 0.31 ? 3 : 1) : floatRng() < 0.34 ? 4 : 0,
      q = addPropsMesh(parentNode, floatMaterials[X], floatGeometry, ...S.toArray()),
      Y = P.sub(D).normalize();
    q.quaternion.setFromUnitVectors(upAxis, Y);
    q.scale.y = 0.94 + 0.091 * floatRng();
    if (A % 13 === 2) q.scale.z = 0.724;
    q.rotateY(floatRng() * PROPS_TAU);
    if (A % 4 === 0) {
      const V = addCylinderMesh(parentNode, materials.worn, S.x, S.y, S.z, 0.018, 0.019, 7);
      V.position.addScaledVector(Y, 0.078);
      V.quaternion.copy(q.quaternion);
    }
  }
  for (const A of [ropeShownLength - 0.143, ropeShownLength - 0.058]) {
    const j = ropePointAt(A),
      S = addTorusMesh(parentNode, materials.worn, j.x, j.y, j.z, 0.044, 0.006, 12, 5);
    S.rotation.x = 1.42;
    S.scale.y = 1.837;
  }
}
function buildTowerClock(parentNode, materials) {
  const clockGroup = addPropsGroup(parentNode, 0.026, 1.411, 0.858);
  clockGroup.rotation.set(0.16, 0.028, -0.096);
  const darkPaintMaterial = materials.mat("paint", 2763303, {
      side: 2,
    }),
    redPaintMaterial = materials.mat("paint", 10566952, {
      side: 2,
    }),
    paperMaterial = materials.mat("paper", 15986414, {
      side: 2,
    }),
    addDisc = (s, c, i, p, b = 48) => {
      const h = addCylinderMesh(clockGroup, s, 0, 0, c, i, p, b);
      h.rotation.x = PI / 2;
    };
  for (const s of [-1, 1]) {
    materials.box(clockGroup, "rust", 11768946, 0.161 * s, 0, -0.153, 0.046, 0.541, 0.145);
    materials.box(clockGroup, "iron", 6973019, 0, s * 0.171, -0.101, 0.617, 0.045, 0.054);
  }
  addDisc(materials.enamel, -0.051, 0.381, 0.097);
  addDisc(paperMaterial, 0.002, 0.362, 0.024);
  addTorusMesh(clockGroup, materials.chipped, 0, 0, 0.026, 0.366, 0.022, 56, 8);
  addTorusMesh(clockGroup, materials.worn, 0, 0, 0.018, 0.341, 0.0068, 54, 6);
  const glyphTable = {
    0: [
      [1.1, 0],
      [0, 1.2],
      [0, 6.8],
      [1.1, 8],
      [3.9, 8],
      [5, 6.8],
      [5, 1.2],
      [3.9, 0],
      [1.1, 0],
    ],
    1: [
      [0.7, 6.3],
      [2.5, 8],
      [2.5, 0],
    ],
    2: [
      [0, 6.31],
      [1.1, 8],
      [3.91, 8],
      [5, 6.8],
      [5, 5.9],
      [0, 0],
      [5.3, 0],
    ],
    3: [
      [0, 7.29],
      [1.1, 8],
      [3.87, 8],
      [5, 6.8],
      [5, 5.2],
      [3.68, 4.14],
      [1.31, 4.14],
      [3.68, 4],
      [5, 2.88],
      [5, 1.21],
      [3.91, 0],
      [0.96, 0],
      [0, 0.91],
    ],
    4: [
      [4.08, 0],
      [4.08, 8],
      [0, 2.93],
      [5.3, 2.93],
    ],
    5: [
      [4.97, 8],
      [0.37, 8],
      [0.32, 4.6],
      [3.89, 4.65],
      [5, 3.55],
      [5, 1.1],
      [3.89, 0],
      [1.08, 0],
      [0, 1.11],
    ],
    6: [
      [4.54, 8],
      [1.81, 8],
      [0.04, 5.47],
      [0.04, 1.31],
      [1.28, 0],
      [3.87, 0],
      [5, 1.19],
      [5, 3],
      [3.89, 4.31],
      [1.04, 4.31],
      [0, 3.1],
    ],
  };
  for (let s = 0; s < 60; s++) {
    const c = (PROPS_TAU * s) / 60,
      i = s % 15 === 0,
      p = s % 5 === 0,
      b = addPropsGroup(clockGroup, 0, 0, 0.015);
    b.rotation.z = -c;
    const h = p ? 0.048 : 0.019;
    materials.box(b, "paint", i ? 9841955 : 3288101, 0, 0.326 - h * 0.5, 0, p ? 0.012 : 0.004, h, 0.003);
    if (!p) continue;
    const m = String(s || 60),
      w = 0.218;
    for (let y = 0; y < m.length; y++) {
      const M = glyphTable[m[y]],
        z = (y - 0.5 * (m.length - 1)) * 0.041,
        v = M.map(([A, j]) => [w * sin(c) + z + (A - 2.5) * 0.0057, w * cos(c) + (j - 4) * 0.0063, 0.0165]);
      for (let A = 1; A < v.length; A++) {
        const [j, S] = v[A - 1],
          [D, P] = v[A],
          L = hypot(D - j, P - S),
          T = (S - P) / L,
          X = (D - j) / L;
        addParametricGridMesh(
          clockGroup,
          i ? redPaintMaterial : darkPaintMaterial,
          1,
          1,
          (q, Y) => {
            const V = 0.0089 * (Y - 0.5);
            return [
              propsLerp(j, D, q * 1.1 - 0.05) + T * V,
              propsLerp(S, P, q * 1.1 - 0.05) + X * V,
              0.0167 + 11e-5 * A,
            ];
          },
          (q, Y) => [q * L, Y * 0.009],
        );
      }
    }
    const g = addPropsGroup(clockGroup, 0.365 * sin(c), 0.365 * cos(c), 0.046);
    g.rotation.x = PI / 2;
    addCylinderMesh(g, materials.bronze, 0, 0, 0, 0.007, 0.008, 6);
  }
  for (let s = 0; s < 4; s++) {
    const c = addPropsGroup(clockGroup, 0, 0, 0.027 + 0.0037 * s);
    c.rotation.z = 0.742 + s * PI * 0.5 + (s === 2 ? 0.147 : 0);
    const i = s === 2 ? 0.187 : 0.311,
      p = addExtrudedShapeMesh(
        c,
        materials.mat("paint", [9911083, 2703175, 11768646, 2971981][s], {
          side: 2,
        }),
        [
          [-0.014, -0.044],
          [0.011, -0.044],
          [0.006, i - 0.026],
          [0.014, i - 0.029],
          [0, i],
          [-0.013, i - 0.028],
          [-0.006, i - 0.026],
        ],
        0.0033,
        {
          bevel: 3e-4,
        },
      );
    p.position.x = 0.001;
  }
  addDisc(materials.worn, 0.043, 0.027, 0.014, 14);
  addDisc(materials.bronze, 0.054, 0.013, 0.012, 8);
  const glassMaterial = materials.mat("glass", 10265754);
  addParametricGridMesh(clockGroup, glassMaterial, 25, 1, (s, c) => {
    const i = PROPS_TAU * (0.05 + 0.47 * s),
      p = propsLerp(0.239 + 0.041 * cos(7 * s) + 0.033 * sin(49 * s) + 0.017 * cos(27 * s), 0.359, c);
    return [p * cos(i), p * sin(i), 0.046 + c * 0.006];
  });
  const cordPoints = [
      [-0.264, -0.183, -0.153],
      [-0.375, -0.572, -0.155],
      [-0.462, -0.903, -0.031],
      [-0.399, -0.994, 0.119],
      [-0.247, -1.043, 0.219],
      [-0.181, -0.917, 0.145],
      [-0.285, -0.865, 0.104],
    ],
    cordCurve = new CatmullRomCurve3(cordPoints.map(propsVector3FromArray));
  addTubeAlongPath(
    clockGroup,
    materials.tread,
    cordCurve.getPoints(33).map((s) => s.toArray()),
    0.006,
    {
      sides: 6,
    },
  );
}
function createTicketAtlasUvMapper(cellIndex) {
  const cellTable = [
      [0, 0, 2, 1],
      [2, 0, 2, 1],
      [0, 1, 2, 1],
      [2, 1, 2, 1],
      [0, 2, 2, 2],
      [2, 2, 2, 1],
      [2, 3, 1, 1],
      [3, 3, 1, 1],
    ],
    [cellX, cellY, cellW, cellH] = cellTable[cellIndex];
  return (localU, localV) => [
    (cellX + 0.012 + (cellW - 0.024) * localU) * 0.25,
    1 - (cellY + 0.012 + (cellH - 0.024) * localV) * 0.25,
  ];
}
function buildUnclaimedBelongings(parentNode, materials) {
  const tiltedGroup = addPropsGroup(parentNode, -5.88, -1.2120000000000002, 4.81);
  tiltedGroup.rotation.x = -Math.atan(1.6 / 12);
  const lifebuoyGroup = addPropsGroup(tiltedGroup, 0, 0.056, 0);
  lifebuoyGroup.rotation.set(-PI / 2, 0, -0.415);
  lifebuoyGroup.scale.set(0.81, 1, 0.65);
  buildLifebuoyRing(lifebuoyGroup, materials, false);
  buildWireBasketWithTowel(parentNode, materials);
  buildCrumpledTicketSheet(parentNode, materials, -5.482, 0, 13.119, -0.308, 1, 0.143, 1);
  buildCrumpledTicketSheet(parentNode, materials, -5.594, 0, 13.244, 0.236, 2, 0.127, 2);
  buildLockerKeyWithTag(parentNode, materials, -5.321, 0.002, 13.245, -0.609, 6);
  buildCrumpledTicketSheet(parentNode, materials, -5.031, 0, 13.481, -0.871, 4, 0.238, 3);
  buildCrumpledTicketSheet(parentNode, materials, -3.285, -1.119, 6.576, 0.412, 0, 0.151, 4);
  buildCrumpledTicketSheet(parentNode, materials, -3.166, -1.119, 6.932, -1.453, 3, 0.112, 5);
  buildCrumpledTicketSheet(parentNode, materials, -13.271, 0, 2.426, 1.141, 0, 0.123, 7);
  buildCrumpledTicketSheet(parentNode, materials, -13.603, 0, 2.746, -0.896, 2, 0.136, 9);
  buildCrumpledTicketSheet(parentNode, materials, -13.051, 0, -5.229, -2.077, 4, 0.293, 4);
  buildLockerKeyWithTag(parentNode, materials, -13.913, 0.447, 2.102, 0.874, 7);
}
function buildCrumpledTicketSheet(
  parentNode,
  materials,
  posX,
  posY,
  posZ,
  yaw,
  ticketVariant,
  ticketSize,
  seed,
) {
  const ticketGroup = addPropsGroup(parentNode, posX, posY + 0.002, posZ, yaw),
    ticketDepth = ticketVariant === 4 ? ticketSize : ticketSize * 0.5,
    curlAmount = 0.023 * (1 + sin(7 * seed)),
    surfaceFn = (i, p) => {
      const centeredU = 2 * i - 1,
        centeredV = 2 * p - 1,
        creaseA = exp(-((centeredU + 0.15 * centeredV - 0.33) ** 2) * 96),
        creaseB = exp(-((centeredV - 0.631 - 0.29 * centeredU) ** 2) * 68),
        edgeWave = 0.014 * sin(76 * p + seed) * centeredU ** 8;
      return [
        ticketSize * (0.5 * centeredU + edgeWave),
        ticketSize *
          (0.013 * creaseA +
            0.008 * creaseB +
            0.013 * sin(7 * p + seed) ** 2 +
            curlAmount * centeredV ** 6 +
            0.011 * centeredU ** 4),
        ticketDepth * 0.5 * centeredV,
      ];
    };
  addParametricGridMesh(
    ticketGroup,
    materials.ticket,
    ticketVariant === 4 ? 15 : 9,
    ticketVariant === 4 ? 14 : 7,
    surfaceFn,
    createTicketAtlasUvMapper(ticketVariant),
  );
}
function buildTicketDisc(parentNode, materials, radius, variantIndex) {
  addCylinderMesh(parentNode, materials.worn, 0, 0.002, 0, radius, 0.004, 20);
  const discGeometry = new CircleGeometry(radius * 0.921, 20),
    uvAttr = discGeometry.attributes.uv,
    atlasUv = createTicketAtlasUvMapper(variantIndex);
  for (let vertexIndex = 0; vertexIndex < uvAttr.count; vertexIndex++)
    uvAttr.setXY(vertexIndex, ...atlasUv(uvAttr.getX(vertexIndex), 1 - uvAttr.getY(vertexIndex)));
  addPropsMesh(parentNode, materials.ticket, discGeometry, 0, 0.0048, 0).rotation.x = -PI / 2;
}
function buildLockerKeyWithTag(parentNode, materials, posX, posY, posZ, yaw, tagVariant) {
  const tagGroup = addPropsGroup(parentNode, posX, posY, posZ, yaw);
  buildTicketDisc(tagGroup, materials, 0.034, tagVariant);
  const ringMesh = addTorusMesh(tagGroup, materials.bronze, 0.013, 0.006, -0.047, 0.021, 0.0017, 16, 5);
  ringMesh.rotation.x = PI / 2;
  const keyGroup = addPropsGroup(tagGroup, 0.026, 0.004, -0.071, 0.39),
    keyOutline = [
      [-0.013, -0.012],
      [-0.008, -0.018],
      [0.011, -0.016],
      [0.016, -0.009],
      [0.015, 0.009],
      [0.004, 0.016],
      [0.006, 0.049],
      [-0.002, 0.048],
      [-0.006, 0.044],
      [-0.003, 0.039],
      [-0.008, 0.036],
      [-0.004, 0.032],
      [-0.009, 0.028],
      [-0.005, 0.014],
      [-0.016, 0.008],
    ],
    keyHole = Array.from(
      {
        length: 10,
      },
      (i, p) => [-0.006 + 0.0045 * sin((PROPS_TAU * p) / 10), -0.006 + 0.0045 * cos((PROPS_TAU * p) / 10)],
    ),
    keyMesh = addExtrudedShapeMesh(keyGroup, materials.bronze, keyOutline, 0.003, {
      bevel: 4e-4,
      holes: [keyHole],
    });
  keyMesh.rotation.x = -PI / 2;
  materials.box(keyGroup, "metal", 8938808, 0, 0.0016, -0.029, 0.001, 0.001, 0.037);
}
function buildWireBasketWithTowel(parentNode, materials) {
  const basketGroup = addPropsGroup(parentNode, -2.881, -1.119, 6.506, -0.48),
    basketPointAt = (s, c, i) => {
      const p = exp(-((c - 0.21) ** 2 + (s - 1) ** 2) * 2.1);
      return [
        0.5 * s * (0.369 + 0.066 * i) + 0.015 * i * i,
        0.002 + i * (0.235 - 0.097 * p) + 0.008 * i * i * sin(6 * s + 2 * c),
        0.5 * c * (0.244 + 0.049 * i),
      ];
    },
    wireMaterial = materials.worn;
  for (const s of [0.013, 0.154, 0.405, 0.641, 0.883, 1]) {
    const c = [];
    for (let i = 0; i < 4; i++) {
      const p = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
          [-1, -1],
        ],
        [b, h] = p[i],
        [m, w] = p[i + 1];
      for (let g = 0; g < 7; g++)
        c.push([...basketPointAt(propsLerp(b, m, g / 7), propsLerp(h, w, g / 7), s), g === 0 ? 0.013 : 0]);
    }
    c.push(c[0]);
    addTubeAlongPath(basketGroup, s === 1 ? materials.enamel : wireMaterial, c, s === 1 ? 0.006 : 0.0032, {
      sides: 5,
    });
  }
  for (const s of [-1, 1]) {
    for (let p = 0; p <= 11; p++) {
      const b = (2 * p) / 11 - 1;
      if (p === 7 && s < 0) continue;
      const h = p === 8 && s < 0,
        m = basketPointAt(b, s, 0.571);
      if (h) m[2] += 0.041;
      addTubeAlongPath(
        basketGroup,
        wireMaterial,
        [basketPointAt(b, s, 0), m, basketPointAt(b, s, 1)],
        0.0024,
        {
          sides: 4,
        },
      );
    }
    for (let p = 1; p <= 6; p++) {
      const b = (2 * p) / 7 - 1;
      addTubeAlongPath(
        basketGroup,
        wireMaterial,
        [basketPointAt(s, b, 0), basketPointAt(s, b, 0.571), basketPointAt(s, b, 1)],
        0.0024,
        {
          sides: 4,
        },
      );
    }
    const c = basketPointAt(s, -0.397, 1),
      i = basketPointAt(s, 0.397, 1);
    addTubeAlongPath(
      basketGroup,
      materials.chipped,
      [c, propsAddArrays(c, [0.034 * s, 0.041, 0]), propsAddArrays(i, [0.036 * s, 0.035, 0]), i],
      0.006,
      {
        sides: 6,
      },
    );
  }
  for (let s = 0; s < 10; s++)
    addTubeAlongPath(
      basketGroup,
      wireMaterial,
      [basketPointAt((2 * s) / 9 - 1, -1, 0), basketPointAt((2 * s) / 9 - 1, 1, 0)],
      0.003,
      {
        sides: 4,
      },
    );
  const tagDiscGroup = addPropsGroup(basketGroup, -0.105, 0.121, 0.145);
  tagDiscGroup.rotation.x = PI * 0.5 - 0.084;
  buildTicketDisc(tagDiscGroup, materials, 0.037, 6);
  const throwMaterial = materials.mat("fabric", 6583162, {
    side: 2,
  });
  addParametricGridMesh(
    basketGroup,
    throwMaterial,
    36,
    29,
    (s, c) => {
      const i = 2 * s - 1,
        p = PROPS_TAU * c,
        b = 0.014 * sin(8 * i + 1.6 * cos(3 * p)) + 0.011 * cos(14 * i - 4 * p) + 0.009 * sin(3 * i + 5 * p),
        h = 1 - 0.776 * i ** 6,
        m = 0.101 + (0.092 + b) * h * cos(p);
      return [
        0.176 * i,
        0.006 + 0.5 * (m + sqrt(m * m + 123e-6)),
        0.106 * h * sin(p) + 0.01 * cos(7 * i - 3 * p),
      ];
    },
    (s, c) => [s * 0.831, c * 1.531],
  );
  const throwCurve = new CatmullRomCurve3(
      [
        [0, 0.138, -0.114],
        [0, 0.211, -0.057],
        [0, 0.231, 0.083],
        [0, 0.257, 0.142],
        [0, 0.242, 0.179],
        [0, 0.187, 0.184],
        [0, 0.036, 0.184],
        [0, 0.024, 0.223],
        [0, 0.014, 0.249],
      ].map(propsVector3FromArray),
    ),
    throwPointAt = (s, c) => {
      const i = 2 * s - 1,
        p = propsClamp(c + 0.019 * sin(8 * s - 1) * c ** 3),
        b = throwCurve.getPointAt(p),
        h = throwCurve.getTangentAt(p),
        m = 0.012 * sin(9 * i + 2 * c + 0.45 * sin(5 * c)) + 0.006 * sin(13 * i - 6 * c),
        w =
          1 -
          0.413 * propsSmoothstep(0.527, 0.999, c) -
          0.21 * exp(-16 * ((i - 0.431) ** 2 + (c - 0.636) ** 2)),
        g = b.y + m * h.z;
      return [
        0.022 + 0.081 * i + 0.028 * sin(2 * c - 1) + 0.009 * sin(4 * c + 3 * i),
        0.003 + 0.5 * (g + sqrt(g * g + 196e-6)),
        b.z - m * h.y + 0.012 * sin(9 * s + 3 * c) * c ** 4,
        [w, w, w * 0.943],
      ];
    };
  addParametricGridMesh(basketGroup, materials.chalk, 38, 33, throwPointAt, (s, c) => [s * 0.461, c * 1.414]);
  const throwEdgePoints = Array.from(
    {
      length: 39,
    },
    (s, c) => throwPointAt(c / 38, 1).slice(0, 3),
  );
  addTubeAlongPath(basketGroup, materials.twine, throwEdgePoints, 0.0027, {
    sides: 4,
  });
}
function buildPoolProps(parentGroup, baseKit) {
  const propMaterials = createPoolPropMaterials(baseKit),
    createNamedGroup = (x) => {
      const l = addPropsGroup(parentGroup);
      l.name = x;
      return l;
    },
    accessGroup = createNamedGroup("Access ladders and shallow stairs");
  [
    [-11.5, 5.35],
    [-11.5, -9.34],
    [-1.5, 8.44],
    [-1.5, -8.74],
  ].forEach(([x, l], ladderIndex) => buildPoolAccessLadder(accessGroup, propMaterials, x, l, ladderIndex));
  buildSteppedEntryHandrails(accessGroup, propMaterials);
  buildStartingBlocks(createNamedGroup("Lane blocks"), propMaterials);
  buildDivingPlatformTower(createNamedGroup("The two diving platforms"), propMaterials);
  buildLifeguardChair(createNamedGroup("Lifeguard chair"), propMaterials);
  buildWestBenches(createNamedGroup("West benches"), propMaterials);
  buildLaneLineReel(createNamedGroup("Lane line and reel"), propMaterials);
  buildUnclaimedBelongings(createNamedGroup("Unclaimed belongings"), propMaterials);
}
const SQUAT_TAU = 2 * PI,
  squatClamp = (inputValue, lowBound = 0, highBound = 1) => max(lowBound, min(highBound, inputValue)),
  squatGaussian = (inputVal) => exp(-inputVal * inputVal),
  squatVec3 = (coordArray) => new Vector3(...coordArray),
  squatAddArrays = (baseArray, offsetArray) =>
    baseArray.map((baseComponent, componentIndex) => baseComponent + offsetArray[componentIndex]);
function attachAtPose(parentGroup, childObject, posX = 0, posY = 0, posZ = 0, rotationY = 0) {
  childObject.position.set(posX, posY, posZ);
  childObject.rotation.y = rotationY;
  parentGroup.add(childObject);
  return childObject;
}
const groupAtPose = (parentGroup, ...poseArgs) => attachAtPose(parentGroup, new Group(), ...poseArgs),
  meshAtPose = (parentGroup, geometryArg, materialArg, ...poseArgs) =>
    attachAtPose(parentGroup, new Mesh(geometryArg, materialArg), ...poseArgs);
function atlasTileMapper(atlasCols, tileIndex, tileInset = 0.016) {
  return (localU, localV) => [
    ((tileIndex % atlasCols) + tileInset + (1 - 2 * tileInset) * localU) / atlasCols,
    1 - (Math.floor(tileIndex / atlasCols) + tileInset + (1 - 2 * tileInset) * localV) / atlasCols,
  ];
}
const upholsteryAtlasTiles = Array.from(
    {
      length: 4,
    },
    (unusedItem, tileIndex) => atlasTileMapper(2, tileIndex),
  ),
  ephemeraAtlasTiles = Array.from(
    {
      length: 9,
    },
    (unusedItem, tileIndex) => atlasTileMapper(3, tileIndex, 0.009),
  ),
  upholsteryTextureProps = {
    map: "/art/upholstery.webp",
    normalMap: "/art/upholstery-n.webp",
    side: 2,
  };
function parametricGridSurface(
  parentGroup,
  surfaceMaterial,
  colSegments,
  rowSegments,
  vertexFn,
  uvFn = (l, a) => [l, 1 - a],
  flipWinding = false,
) {
  const l = [],
    a = [],
    indexList = [],
    shadeList = [];
  let hasShading = false;
  for (let i = 0; i <= rowSegments; i++)
    for (let p = 0; p <= colSegments; p++) {
      const fracU = p / colSegments,
        fracV = i / rowSegments,
        [vertX, vertY, vertZ, vertShade = 1] = vertexFn(fracU, fracV);
      l.push(vertX, vertY, vertZ);
      a.push(...uvFn(fracU, fracV));
      hasShading ||= vertShade !== 1;
      shadeList.push(vertShade, vertShade, vertShade);
      if (p === colSegments || i === rowSegments) continue;
      const baseIndex = p + (colSegments + 1) * i,
        nextRowIndex = baseIndex + colSegments + 1;
      if (flipWinding)
        indexList.push(baseIndex, baseIndex + 1, nextRowIndex, nextRowIndex, baseIndex + 1, nextRowIndex + 1);
      else
        indexList.push(baseIndex, nextRowIndex, baseIndex + 1, nextRowIndex, nextRowIndex + 1, baseIndex + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(l, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(a, 2));
  if (hasShading) geometry.setAttribute("color", new Float32BufferAttribute(shadeList, 3));
  geometry.setIndex(indexList);
  geometry.computeVertexNormals();
  return meshAtPose(parentGroup, geometry, surfaceMaterial);
}
function splineTubeMesh(
  parentGroup,
  tubeMaterial,
  pointArrays,
  tubeRadius,
  tubularSegments = pointArrays.length,
  isLoop = false,
  radialSegments = 5,
) {
  const curve = new CatmullRomCurve3(pointArrays.map(squatVec3), isLoop);
  if (tubularSegments <= 5) curve.arcLengthDivisions = 16;
  if (isLoop && tubularSegments === pointArrays.length) {
    curve.getPointAt = curve.getPoint;
    curve.getTangentAt = curve.getTangent;
  }
  const tubeGeometry = new TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, isLoop);
  return meshAtPose(parentGroup, tubeGeometry, tubeMaterial);
}
function cylinderAtPosition(parentGroup, material, posX, posY, posZ, radius, height, radialSegments = 12) {
  return meshAtPose(
    parentGroup,
    new CylinderGeometry(radius, radius, height, radialSegments),
    material,
    posX,
    posY,
    posZ,
  );
}
function latheProfileMesh(parentGroup, material, profile, segments = 12) {
  const profileVectors = profile.map((x) => new Vector2(...x)),
    geometry = new LatheGeometry(profileVectors, segments);
  geometry.normalizeNormals();
  if (profile.some(([x]) => !x)) {
    const x = geometry.index.array,
      keptIndices = [];
    for (let a = 0; a < x.length; a += 3) {
      const profileIndex = x[a] % profile.length;
      if (profile[profileIndex][0] !== 0) keptIndices.push(x[a], x[a + 1], x[a + 2]);
    }
    geometry.setIndex(keptIndices);
  }
  return meshAtPose(parentGroup, geometry, material);
}
function surfaceBorderPoints(surfaceFn, colCount, rowCount) {
  const borderPoints = [];
  for (let d = 0; d < 4; d++) {
    const sideCount = d % 2 ? rowCount : colCount;
    for (let x = 0; x < sideCount; x++) {
      const frac = x / sideCount;
      borderPoints.push(
        (d === 0
          ? surfaceFn(frac, 0)
          : d === 1
            ? surfaceFn(1, frac)
            : d === 2
              ? surfaceFn(1 - frac, 1)
              : surfaceFn(0, 1 - frac)
        ).slice(0, 3),
      );
    }
  }
  return borderPoints;
}
function stitchedCushion(
  parentGroup,
  clothMaterial,
  cordMaterial,
  atlasMapper,
  widthSize,
  thickness,
  depthSize,
  options = {},
) {
  const {
      cols: colCount = 24,
      rows: rowCount = 22,
      warp: warpFn = () => [0, 0, 0],
      edge: edgeFactor = 0.68,
      corner: cornerRadius = 0.068,
      indent: indentFn = () => 0,
      swell: swellAmount = 0.01,
      cordRadius = 0.004,
      underside: hasUnderside = false,
      phase: wavePhase = 0,
      mapping: mappingFn = atlasMapper,
      hem: hasHem = true,
      panels: panelMapFn = (S, D, P) => atlasMapper(D, 0.07 + (S % 4) * 0.17 + P * 0.3),
    } = options,
    bodyGroup = groupAtPose(parentGroup);
  function roundedCornerFn(S, D) {
    const P = (S - 0.5) * widthSize,
      L = (D - 0.5) * depthSize,
      T = max(0, abs(P) - widthSize / 2 + cornerRadius),
      X = max(0, abs(L) - depthSize / 2 + cornerRadius);
    return [
      P + Math.sign(P) * T * (sqrt(max(0.49, 1 - 0.5 * (X / cornerRadius) ** 2)) - 1),
      L + Math.sign(L) * X * (sqrt(max(0.49, 1 - 0.5 * (T / cornerRadius) ** 2)) - 1),
    ];
  }
  function topFaceFn(S, D) {
    const [P, L] = roundedCornerFn(S, D),
      T = 2 * S - 1,
      X = 2 * D - 1,
      q = (1 - T ** 6) * (1 - X ** 6),
      [Y, V, I] = warpFn(T, X, q),
      C = indentFn(T, X),
      $ = thickness * 0.5 * (edgeFactor + (1 - edgeFactor) * q) + V - C,
      B = squatClamp(1 - C * 5, 0.47, 1);
    return [P + Y, $, L + I, B];
  }
  parametricGridSurface(bodyGroup, clothMaterial, colCount, rowCount, topFaceFn, mappingFn);
  const bottomFaceFn = (S, D) => {
    const P = topFaceFn(S, D);
    return [P[0], -thickness * 0.5 * (1 - (1 - edgeFactor) * max(abs(2 * S - 1), abs(2 * D - 1)) ** 4), P[2]];
  };
  parametricGridSurface(bodyGroup, clothMaterial, colCount, rowCount, bottomFaceFn, mappingFn, true);
  [(S) => [S, 0], (S) => [1, S], (S) => [1 - S, 1], (S) => [0, 1 - S]].forEach((S, D) => {
    const P = D % 2 === 0;
    parametricGridSurface(
      bodyGroup,
      clothMaterial,
      P ? colCount : rowCount,
      5,
      (L, T) => {
        const [X, q] = S(L),
          [Y, V, I] = topFaceFn(X, q),
          C =
            sin(PI * T) *
            sqrt(1 - (2 * L - 1) ** 6) *
            (swellAmount + 0.0027 * sin(32 * L + wavePhase + 5 * T) + 0.0023 * cos(52 * L + 2 * T)),
          $ = bottomFaceFn(X, q)[1] - V;
        return [
          Y + (P ? 0 : D === 1 ? C : -C),
          V + T * $,
          I + (P ? (D === 2 ? C : -C) : 0),
          1 - 0.34 * T ** 3,
        ];
      },
      (L, T) => panelMapFn(D, L, T),
      true,
    );
  });
  if (hasHem) {
    const S = surfaceBorderPoints(topFaceFn, colCount, rowCount);
    splineTubeMesh(bodyGroup, cordMaterial, S, cordRadius, S.length, true);
  }
  if (hasUnderside) {
    const S = surfaceBorderPoints(bottomFaceFn, colCount, rowCount);
    splineTubeMesh(bodyGroup, cordMaterial, S, cordRadius, S.length, true);
  }
  return {
    body: bodyGroup,
    face: topFaceFn,
  };
}
function slattedPallet(parentGroup, ctx, seed) {
  const { box: boxFn, rod: rodFn } = ctx,
    rngFn = ctx.rng(seed),
    palette = [12431262, 13289399, 15786953, 10918030, 14536115],
    randomColorFn = () => palette[Math.floor(rngFn() * palette.length)];
  for (const a of [-0.49, 0, 0.49]) {
    boxFn(parentGroup, "wood", randomColorFn(), a, 0.011, 0, 0.118, 0.022, 1.016);
    for (const n of [-0.443, 0, 0.443])
      boxFn(parentGroup, "wood", randomColorFn(), a, 0.059, n, 0.116, 0.074, 0.125);
  }
  for (const a of [-0.443, 0, 0.443])
    boxFn(parentGroup, "wood", randomColorFn(), 0, 0.107, a, 1.14, 0.022, 0.132);
  for (let a = -3; a <= 3; a++) {
    const n = 0.168 * a;
    boxFn(
      parentGroup,
      "wood",
      randomColorFn(),
      n,
      0.129,
      0,
      0.135 + rngFn() * 0.015,
      0.022,
      1.02 - 0.015 * rngFn(),
      0.013 * (rngFn() - 0.5),
    );
    for (const e of [-0.443, 0.443]) {
      if (!(abs(n) < 0.41 && abs(e - 0.443) > 0.01))
        rodFn(parentGroup, "iron", 6511958, [n - 0.02, 0.139, e], [n - 0.02, 0.141, e], 0.0055, 6);
    }
  }
}
function blanketHeightSampler() {
  const { nx: gridNx, nz: gridNz, grid: gridSource } = surfaceLattice,
    rowStride = gridNx + 1,
    scaledGrid = Float64Array.from(gridSource, (x) => x * 1e-4),
    cubicInterpFn = (x, l, a, n, e) =>
      l + 0.5 * e * (a - x + e * (2 * x - 5 * l + 4 * a - n + e * (3 * (l - a) + n - x)));
  return function (x, l) {
    const a = squatClamp(Math.floor(x * gridNx), 0, gridNx - 1),
      n = squatClamp(Math.floor(l * gridNz), 0, gridNz - 1);
    function e(s) {
      function c(i) {
        const p = 3 * (squatClamp(n + i, 0, gridNz) * rowStride + a) + s;
        return cubicInterpFn(
          scaledGrid[a ? p - 3 : p],
          scaledGrid[p],
          scaledGrid[p + 3],
          scaledGrid[a < gridNx - 1 ? p + 6 : p + 3],
          x * gridNx - a,
        );
      }
      return cubicInterpFn(c(-1), c(0), c(1), c(2), l * gridNz - n);
    }
    return [e(0), max(0.01, e(1)), e(2)];
  };
}
function assembleCampBed(parentGroup, ctx, mats) {
  const { mat: matFn, box: boxFn, rod: rodFn } = ctx,
    mattressLift = 0.241;
  slattedPallet(groupAtPose(parentGroup, 0, 0, -0.517, -0.008), ctx, 14630);
  slattedPallet(groupAtPose(parentGroup, 0.015, 0, 0.517, 0.028), ctx, 14631);
  const mattress = stitchedCushion(
    parentGroup,
    mats.cloth,
    matFn("matte", 9795920),
    upholsteryAtlasTiles[0],
    1.111,
    0.213,
    2.035,
    {
      cols: 32,
      rows: 46,
      edge: 0.72,
      corner: 0.079,
      underside: true,
      swell: 0.018,
      cordRadius: 0.0055,
      indent: (b, h) =>
        0.049 * squatGaussian(b * 1.72 - 0.11) * squatGaussian((h - 0.04) * 1.6) +
        0.009 * squatGaussian(3.1 * cos(2 * PI * b)) * squatGaussian(3.9 * sin(4 * PI * h)),
      warp: (b, h) => [
        0.009 * cos(16 * h + b) + 0.005 * sin(4 * b + 5 * h),
        0.006 * cos(7 * b + 11 * h) + 0.004 * sin(21 * b - 2 * h) + 0.002 * sin(17 * h - 7 * b),
        0.008 * sin(12 * b + 2 * h),
      ],
    },
  );
  mattress.body.position.y = mattressLift;
  const addPillow = (b, h, m, w, g, y, M) => {
    const z = M ? mats.cloth : matFn("fabric", 8230799),
      v = stitchedCushion(
        parentGroup,
        z,
        matFn("matte", M ? 11965804 : 5722954),
        upholsteryAtlasTiles[3],
        0.723 * g,
        0.151 * g,
        0.413 * g,
        {
          cols: 30,
          rows: 23,
          edge: 0.17,
          corner: 0.047,
          cordRadius: 0.0038,
          swell: 0.003,
          indent: (A, j) => 0.06 * squatGaussian((A - 0.08) * 2.8) * squatGaussian(j * 2.35),
          warp: (A, j, S) => {
            const D = 0.009 * sin(18 * A + y + 4 * j) + 0.004 * cos(31 * A - 2 * j + y),
              P = 0.016 * sin(14 * A - 5 * j + y);
            return [
              0.014 * sin(10 * j + y) + 0.014 * A ** 3 * j * j,
              0.017 * cos(5 * A + 2 * j + y) + D * (1 - S) + P * (1 - S) * 0.55,
              0.013 * sin(9 * A + y) + 0.012 * sin(6 * j) + D,
            ];
          },
        },
      );
    v.body.position.set(b, h, m);
    v.body.rotation.set(M ? 0.161 : 0.207, w, M ? -0.081 : -0.098);
  };
  addPillow(-0.061, 0.386, -0.823, 0.055, 1.07, 0, false);
  addPillow(0.047, 0.422, -0.662, -0.178, 1, 1.84, true);
  const blanketSurface = blanketHeightSampler(),
    blanketCols = 81,
    blanketRows = 73;
  parametricGridSurface(
    parentGroup,
    mats.cloth,
    blanketCols,
    blanketRows,
    blanketSurface,
    upholsteryAtlasTiles[2],
  );
  const blanketBorder = surfaceBorderPoints(blanketSurface, blanketCols, blanketRows);
  splineTubeMesh(parentGroup, matFn("matte", 7422255), blanketBorder, 0.0062, blanketBorder.length, true, 4);
  parametricGridSurface(
    parentGroup,
    matFn("fabric", 12563884, {
      side: 2,
    }),
    blanketCols,
    6,
    (b, h) => {
      const m = (6 * h) / blanketRows,
        w = squatVec3(blanketSurface(b + 1e-4, m)).sub(squatVec3(blanketSurface(b - 1e-4, m))),
        y = squatVec3(blanketSurface(b, m + 1e-4))
          .sub(squatVec3(blanketSurface(b, m - 1e-4)))
          .cross(w)
          .normalize();
      return squatVec3(blanketSurface(b, m))
        .addScaledVector(y, 0.004 + 0.009 * sin(PI * h))
        .toArray();
    },
    (b, h) => [b * 1.65, h * 0.143],
  );
  const rngFn = ctx.rng(938);
  for (let b = 0; b < blanketCols; b++) {
    if (rngFn() < 0.18) continue;
    const h = (b + rngFn()) / blanketCols,
      [m, w, g] = blanketSurface(h, 1),
      y = 0.032 * (rngFn() - 0.5),
      M = 0.016 + rngFn() * 0.037,
      z = 1 + Math.floor(rngFn() * 3),
      v = b % 3 ? 11967351 : 7947829;
    for (let A = 0; A < z; A++) {
      const j = y + 0.013 * (rngFn() - 0.5),
        S = M * (0.55 + 0.52 * rngFn()),
        D = S * (0.25 + 0.46 * rngFn()) + max(0, S - w),
        P = abs(m) < 0.57 && g < 1.014 ? 0.326 : 0.003,
        L = max(min(w, P), w - S),
        T = [
          [m + (A - 1) * 0.003, w, g],
          [m + j * 0.42 + 0.005 * sin(4 * h), w * 0.56 + L * 0.44, g + 0.46 * D],
          [m + j, L, g + D],
        ];
      splineTubeMesh(parentGroup, matFn("matte", v), T, 0.0016, 3, false, 3);
    }
  }
  const ironMaterial = matFn("iron", 10654584);
  splineTubeMesh(
    parentGroup,
    ironMaterial,
    [
      [-0.56, 0.001, -1.051],
      [-0.562, 0.81, -1.051],
      [-0.529, 0.878, -1.051],
      [-0.43, 0.908, -1.053],
      [0.391, 0.907, -1.052],
      [0.533, 0.85, -1.053],
      [0.549, 0.73, -1.05],
      [0.561, 0.001, -1.043],
    ],
    0.0175,
    60,
    false,
    8,
  );
  for (const b of [0.37, 0.741])
    rodFn(parentGroup, "iron", 11446941, [-0.555, b, -1.05], [0.555, b, -1.05], 0.012, 8);
  for (let b = -0.44; b < 0.5; b += 0.11) {
    if (!(abs(b - 0.33) < 0.02)) {
      rodFn(parentGroup, "iron", 8549726, [b, 0.37, -1.05], [b + 0.013 * sin(12 * b), 0.74, -1.05], 0.006, 6);
      cylinderAtPosition(parentGroup, matFn("metal", 9859143), b, 0.393, -1.05, 0.011, 0.036, 7);
    }
  }
  for (const b of [-0.557, 0.557]) boxFn(parentGroup, "iron", 7693907, b, 0.146, -1.014, 0.055, 0.062, 0.105);
}
function plasticCrate(parentGroup, ctx, posX, posY, posZ, rotationY, baseColor, isFlipped = false) {
  const { box: boxFn } = ctx,
    crateRoot = groupAtPose(parentGroup, posX, posY, posZ, rotationY),
    crateInner = groupAtPose(crateRoot, 0, isFlipped ? 0.302 : 0, 0);
  if (isFlipped) crateInner.rotation.z = PI;
  const darkColor = new Color(baseColor).multiplyScalar(0.86).getHex();
  boxFn(crateInner, "paint", darkColor, 0, 0.012, 0, 0.495, 0.024, 0.352);
  for (const c of [-1, 1]) {
    const i = groupAtPose(crateInner, 0, 0, 0, c === 1 ? 0 : PI);
    for (const [p, b, h] of [
      [0.5, 0.35, 0],
      [0.35, 0.5, PI * 0.5],
    ]) {
      const m = groupAtPose(i, 0, 0, 0, h);
      for (const [g, y, M] of [
        [0.035, 0.035, 0.017],
        [0.081, 0.013, 0.012],
        [0.193, 0.049, 0.015],
        [0.275, 0.017, 0.017],
        [0.294, 0.016, 0.026],
      ])
        boxFn(m, "paint", baseColor, 0, g, b / 2, p, y, M);
      const w = p > 0.4 ? 9 : 7;
      for (let g = 0; g <= w; g++) {
        const y = p * (g / w - 0.5),
          M = abs(y) < 0.089 ? 0.172 : 0.23;
        boxFn(m, "plastic", baseColor, y, 0.173 - (0.23 - M) / 2, b / 2, 0.014, M, 0.014);
      }
      for (const g of [-1, 1]) {
        boxFn(m, "paint", darkColor, g * (p / 4 + 0.047), 0.238, b / 2, p / 2 - 0.092, 0.057, 0.014);
        boxFn(m, "plastic", baseColor, g * (p * 0.5 - 0.025), 0.158, b / 2 + 0.009, 0.014, 0.261, 0.017);
      }
    }
  }
  return crateRoot;
}
function labeledBottle(
  parentGroup,
  ctx,
  mats,
  posX,
  posY,
  posZ,
  rotationY,
  isTallBottle = false,
  isLyingDown = false,
) {
  const bottleRoot = groupAtPose(parentGroup, posX, posY, posZ, rotationY),
    bodyRadius = isTallBottle ? 0.038 : 0.031,
    tiltGroup = groupAtPose(bottleRoot, 0, isLyingDown ? bodyRadius : 0, 0);
  if (isLyingDown) tiltGroup.rotation.x = PI / 2;
  const glassMaterial = ctx.mat("gloss", isTallBottle ? 2698261 : 3677455),
    bodyHeight = isTallBottle ? 0.303 : 0.236,
    neckRadius = isTallBottle ? 0.0136 : 0.012;
  latheProfileMesh(
    tiltGroup,
    glassMaterial,
    [
      [0.002, 0.007],
      [bodyRadius * 0.89, 0],
      [bodyRadius, 0.005],
      [bodyRadius, 0.018],
      [bodyRadius, bodyHeight * 0.59],
      [bodyRadius * 0.966, bodyHeight * 0.649],
      [bodyRadius * 0.787, bodyHeight * 0.706],
      [neckRadius + 0.001, bodyHeight * 0.765],
      [neckRadius - 0.001, bodyHeight - 0.023],
      [neckRadius + 0.002, bodyHeight - 0.018],
      [neckRadius + 0.002, bodyHeight - 0.011],
      [neckRadius + 0.001, bodyHeight - 0.01],
      [neckRadius + 0.002, bodyHeight - 0.007],
      [neckRadius + 0.002, bodyHeight - 0.002],
      [neckRadius - 0.001, bodyHeight],
      [neckRadius - 0.004, bodyHeight],
      [neckRadius - 0.004, bodyHeight - 0.016],
    ],
    12,
  );
  cylinderAtPosition(
    tiltGroup,
    ctx.mat("matte", 591364),
    0,
    bodyHeight - 0.016,
    0,
    neckRadius - 0.004,
    0.001,
    8,
  );
  const labelSweep = isTallBottle ? 1.64 : 1.75,
    labelRadius = bodyRadius + 95e-5;
  parametricGridSurface(
    tiltGroup,
    mats.paper,
    9,
    1,
    (m, w) => [
      labelRadius * sin((m * 2 - 1) * labelSweep),
      bodyHeight * (0.57 - 0.366 * w),
      labelRadius * cos((m * 2 - 1) * labelSweep),
    ],
    ephemeraAtlasTiles[isTallBottle ? 2 : 0],
  );
  if (isTallBottle) {
    cylinderAtPosition(tiltGroup, ctx.mat("metal", 5708310), 0, bodyHeight - 0.033, 0, 0.0147, 0.032, 10);
    cylinderAtPosition(tiltGroup, ctx.mat("metal", 11704664), 0, bodyHeight - 0.05, 0, 0.0149, 0.004, 10);
  }
  return tiltGroup;
}
function tinCan(parentGroup, ctx, mats, posX, posY, posZ, rotationY, variant = "lager") {
  const isTomato = variant === "tomato",
    isFallen = variant === "fallen",
    canRadius = isTomato ? 0.043 : 0.032,
    canHeight = isTomato ? 0.105 : 0.147,
    canRoot = groupAtPose(parentGroup, posX, posY, posZ, rotationY),
    tiltGroup = groupAtPose(canRoot, 0, isFallen ? canRadius + 0.001 : 0, 0);
  if (isFallen) tiltGroup.rotation.x = PI / 2;
  const metalMaterial = ctx.mat("metal", 10919828);
  latheProfileMesh(
    tiltGroup,
    metalMaterial,
    [
      [0, 0.003],
      [canRadius - 0.006, 0],
      [canRadius, 0.008],
      [canRadius, canHeight - 0.014],
      [canRadius - 0.004, canHeight - 0.007],
      [canRadius - 0.004, canHeight - 0.003],
      [canRadius - 0.002, canHeight - 0.002],
      [canRadius - 0.002, canHeight],
      [canRadius - 0.006, canHeight],
      [canRadius - 0.007, canHeight - 0.004],
      [0, canHeight - 0.004],
    ],
    12,
  );
  for (const b of [-1, 1])
    parametricGridSurface(
      tiltGroup,
      mats.paper,
      7,
      1,
      (h, m) => {
        const w = PI * (h - 0.5),
          g = canRadius + 65e-5;
        return [b * sin(w) * g, canHeight - 0.013 - m * (canHeight - 0.022), b * cos(w) * g];
      },
      ephemeraAtlasTiles[isTomato ? 8 : 1],
    );
  if (isTomato) {
    cylinderAtPosition(
      tiltGroup,
      ctx.mat("matte", 3548704),
      0,
      canHeight - 0.003,
      0,
      canRadius - 0.006,
      0.002,
    );
    const b = cylinderAtPosition(
      tiltGroup,
      metalMaterial,
      0,
      canHeight + 0.016,
      -0.024,
      canRadius - 0.005,
      0.0015,
    );
    b.rotation.x = 0.675;
  } else {
    cylinderAtPosition(tiltGroup, ctx.mat("matte", 2169878), 0, canHeight - 0.003, 0.011, 0.008, 0.001, 8);
    ctx.box(tiltGroup, "metal", 13092539, 0, canHeight, -0.005, 0.011, 0.002, 0.019);
  }
}
function litterPaperSheet(
  parentGroup,
  mats,
  posX,
  posY,
  posZ,
  rotationY,
  tileIndex,
  sheetWidth,
  sheetDepth,
  waveAmplitude = 0.004,
  uvMapper = ephemeraAtlasTiles[tileIndex],
) {
  const sheetGroup = groupAtPose(parentGroup, posX, posY, posZ, rotationY),
    waveHeightFn = (i, p) =>
      waveAmplitude * (0.52 + 0.5 * sin(i * 9 - p * 5.7) + 0.33 * sin(i * 4 + p * 7)) +
      waveAmplitude * 1.35 * max(abs(i * 2 - 1), abs(p * 2 - 1)) ** 12;
  parametricGridSurface(
    sheetGroup,
    mats.paper,
    8,
    7,
    (i, p) => [(i - 0.5) * sheetWidth, max(0, 0.001 + waveHeightFn(i, p)), (p - 0.5) * sheetDepth],
    uvMapper,
  );
  return sheetGroup;
}
function paperTopBox(
  parentGroup,
  ctx,
  mats,
  posX,
  posY,
  posZ,
  rotationY,
  tileIndex,
  boxWidth,
  boxDepth,
  boxHeight,
  boxColor = 12233355,
) {
  const boxGroup = groupAtPose(parentGroup, posX, posY, posZ, rotationY);
  ctx.box(boxGroup, "matte", boxColor, 0, boxHeight / 2, 0, boxWidth, boxHeight, boxDepth);
  parametricGridSurface(
    boxGroup,
    mats.paper,
    1,
    1,
    (i, p) => [(i - 0.5) * boxWidth, boxHeight + 5e-4, (p - 0.5) * boxDepth],
    ephemeraAtlasTiles[tileIndex],
  );
  return boxGroup;
}
function cassettePlayer(parentGroup, ctx, mats, posX, posY, posZ, rotationY) {
  const { box: boxFn, rod: rodFn } = ctx,
    playerRoot = groupAtPose(parentGroup, posX, posY, posZ, rotationY);
  boxFn(playerRoot, "plastic", 2369059, 0, 0.087, 0, 0.304, 0.174, 0.098);
  boxFn(playerRoot, "metal", 6774611, 0, 0.095, 0.049, 0.294, 0.141, 0.005);
  for (const e of [-0.097, 0.097]) {
    const s = groupAtPose(playerRoot, e, 0.089, 0.054);
    s.rotation.x = PI / 2;
    cylinderAtPosition(s, ctx.mat("metal", 2697511), 0, 0, 0, 0.046, 0.006, 16);
    cylinderAtPosition(s, ctx.mat("matte", 1250582), 0, 0.0036, 0, 0.041, 0.002, 16);
    for (let c = -6; c <= 6; c++)
      boxFn(
        playerRoot,
        "metal",
        3618611,
        e,
        0.089 + 0.006 * c,
        0.059,
        0.082 * sqrt(1 - (c / 7) ** 2),
        0.0025,
        0.0025,
      );
  }
  boxFn(playerRoot, "plastic", 1579802, 0, 0.072, 0.054, 0.096, 0.078, 0.008);
  parametricGridSurface(
    playerRoot,
    mats.paper,
    1,
    1,
    (e, s) => [(e - 0.5) * 0.084, 0.099 - s * 0.054, 0.059],
    ephemeraAtlasTiles[7],
  );
  boxFn(playerRoot, "plastic", 2301980, 0, 0.149, 0.054, 0.27, 0.021, 0.007);
  for (let e = 0; e < 36; e++)
    boxFn(
      playerRoot,
      "matte",
      13741692,
      e * 0.007 - 0.126,
      0.146,
      0.058,
      0.0013,
      e % 4 ? 0.005 : 0.012,
      0.001,
    );
  boxFn(playerRoot, "matte", 11548440, 0.03, 0.149, 0.059, 0.003, 0.022, 0.001);
  for (const e of [-1, 1]) {
    const s = e * 0.112,
      c = groupAtPose(playerRoot, s, 0.175, 0.023);
    cylinderAtPosition(c, ctx.mat("metal", 9865589), 0, 0.003, 0, 0.018, 0.009, 14);
    cylinderAtPosition(c, ctx.mat("plastic", 2565667), 0, 0.01, 0, 0.015, 0.013, 14);
    boxFn(c, "matte", 11048571, 0.007, 0.017, 0, 0.011, 0.001, 0.002, e * 0.24);
    boxFn(playerRoot, "metal", 6905942, e * 0.147, 0.087, 0.052, 0.003, 0.161, 0.004);
    for (const i of [0.028, 0.16])
      rodFn(playerRoot, "metal", 4537904, [e * 0.141, i, 0.052], [e * 0.141, i, 0.055], 0.0023, 6);
  }
  for (const e of [0.014, 0.165]) boxFn(playerRoot, "metal", 9339243, 0, e, 0.051, 0.295, 0.003, 0.004);
  for (let e = 0; e < 6; e++)
    boxFn(
      playerRoot,
      "plastic",
      e ? 12038039 : 11350046,
      e * 0.021 - 0.053,
      0.18,
      0.029,
      0.018,
      0.009,
      0.027,
    );
  for (const e of [-0.126, 0.126]) boxFn(playerRoot, "plastic", 3420203, e, 0.207, 0, 0.011, 0.086, 0.016);
  boxFn(playerRoot, "plastic", 2696483, 0, 0.254, 0, 0.258, 0.013, 0.021);
  rodFn(playerRoot, "metal", 12300195, [-0.132, 0.173, -0.031], [-0.195, 0.352, -0.039], 0.0032, 6);
  rodFn(playerRoot, "metal", 12102045, [-0.195, 0.352, -0.039], [-0.246, 0.495, -0.043], 0.0018, 6);
}
function ceramicMug(parentGroup, ctx, posX, posY, posZ, rotationY) {
  const mugRoot = groupAtPose(parentGroup, posX, posY, posZ, rotationY),
    glazeMaterial = ctx.mat("gloss", 13878953);
  latheProfileMesh(
    mugRoot,
    glazeMaterial,
    [
      [0, 0.006],
      [0.03, 0.001],
      [0.039, 0.005],
      [0.042, 0.084],
      [0.041, 0.087],
      [0.039, 0.087],
      [0.037, 0.018],
      [0.032, 0.012],
      [0, 0.012],
    ],
    14,
  );
  cylinderAtPosition(mugRoot, ctx.mat("gloss", 3547153), 0, 0.055, 0, 0.038, 0.002, 14);
  splineTubeMesh(
    mugRoot,
    glazeMaterial,
    [
      [0.04, 0.071, 0],
      [0.062, 0.068, 0],
      [0.066, 0.046, 0],
      [0.053, 0.025, 0],
      [0.039, 0.022, 0],
    ],
    0.005,
    11,
    false,
    6,
  );
  latheProfileMesh(
    mugRoot,
    ctx.mat("gloss", 2574432),
    [
      [0.042, 0.081],
      [0.043, 0.086],
      [0.041, 0.089],
      [0.038, 0.088],
      [0.038, 0.084],
    ],
    14,
  );
}
function assembleRadioCorner(parentGroup, ctx, mats) {
  const crateRoot = groupAtPose(parentGroup, 4.677, 0, 4.683, -1.647);
  plasticCrate(crateRoot, ctx, 0, 0, 0, 0.032, 5463881);
  plasticCrate(crateRoot, ctx, 0, 0.303, 0, 0, 3690570, true);
  const crateTopGroup = groupAtPose(crateRoot, 0, 0.605, 0);
  cassettePlayer(crateTopGroup, ctx, mats, -0.049, 0, -0.077, -0.047);
  ceramicMug(crateTopGroup, ctx, 0.156, 0, 0.074, -0.5);
  paperTopBox(crateTopGroup, ctx, mats, -0.128, 0, 0.063, 0.133, 7, 0.101, 0.063, 0.012, 2565415);
  const padGroup = groupAtPose(crateTopGroup, -0.027, 0, 0.106, -0.39);
  ctx.box(padGroup, "plastic", 2237730, 0, 0.006, 0, 0.101, 0.012, 0.063);
  ctx.box(padGroup, "paper", 13615779, 0, 0.0126, -0.015, 0.082, 0.001, 0.012);
  for (const c of [-1, 1]) {
    cylinderAtPosition(padGroup, ctx.mat("matte", 9997687), c * 0.022, 0.0125, 0.002, 0.007, 0.002, 9);
    cylinderAtPosition(padGroup, ctx.mat("matte", 1381652), c * 0.022, 0.013, 0.002, 0.005, 0.002, 8);
  }
  ctx.block(4.677, 4.683, 0.522, 0.382, -1.647);
  const paperStackGroup = groupAtPose(parentGroup, 4.391, 0.001, 4.923, -1.032);
  for (let c = 0; c < 3; c++)
    ctx.box(
      paperStackGroup,
      "paper",
      [11306590, 6915214, 11835761][c],
      0,
      0.011 + c * 0.022,
      0,
      0.183,
      0.022,
      0.239,
      [0.167, -0.036, 0.022][c],
    );
  const paperTopGroup = groupAtPose(paperStackGroup, 0, 0.066, 0.002, -0.109);
  ctx.box(paperTopGroup, "paper", 12367261, 0, 0.009, 0, 0.167, 0.018, 0.23);
  ctx.box(paperTopGroup, "paint", 6965296, 0, 0.019, 0, 0.175, 0.003, 0.239);
  ctx.box(paperTopGroup, "fabric", 5389871, -0.081, 0.011, 0, 0.016, 0.024, 0.24);
  ctx.box(paperTopGroup, "paper", 13615012, 0.009, 0.021, -0.054, 0.093, 0.001, 0.048, -0.034);
  litterPaperSheet(parentGroup, mats, 4.264, 0.001, 5.148, -2.066, 4, 0.13, 0.185, 0.003, (c, i) =>
    ephemeraAtlasTiles[4](0.47 + 0.51 * c, 0.08 + 0.65 * i),
  );
  tinCan(parentGroup, ctx, mats, 4.716, 0.002, 5.065, -1.57, "tomato");
  labeledBottle(parentGroup, ctx, mats, 4.99, 0, 4.926, -0.926, true);
  labeledBottle(parentGroup, ctx, mats, 4.694, 0, 5.214, -1.759, false, true);
  const cableMaterial = ctx.mat("matte", 2105375);
  splineTubeMesh(
    parentGroup,
    cableMaterial,
    [
      [4.799, 0.639, 4.701],
      [4.926, 0.627, 4.672],
      [4.984, 0.048, 4.575],
      [5.022, 0.009, 4.433],
      [4.817, 0.006, 4.325],
      [4.599, 0.006, 4.328],
      [4.48, 0.006, 4.388],
    ],
    0.0042,
    41,
    false,
    5,
  );
  const plugGroup = groupAtPose(parentGroup, 4.467, 0.013, 4.397, -0.962);
  ctx.box(plugGroup, "plastic", 2368807, 0, 0, 0, 0.03, 0.024, 0.044);
  for (const c of [-0.009, 0.009])
    ctx.rod(plugGroup, "metal", 9929847, [c, 0, 0.02], [c, 0, 0.038], 0.0023, 6);
  const bookBox = paperTopBox(
      parentGroup,
      ctx,
      mats,
      4.016,
      0.001,
      4.792,
      -0.632,
      7,
      0.101,
      0.063,
      0.012,
      2433823,
    ),
    cablePath = new CatmullRomCurve3(
      [
        [-0.021, 0.009, 0.018],
        [-0.057, 0.006, 0.094],
        [-0.147, 0.009, 0.129],
        [-0.202, 0.021, 0.078],
        [-0.177, 0.008, 0.036],
        [-0.123, 0.006, 0.078],
        [-0.153, 0.016, 0.147],
        [-0.257, 0.003, 0.166],
        [-0.334, 0.012, 0.097],
        [-0.336, 0.008, 0.043],
        [-0.263, 0.007, 0.084],
        [-0.304, 0.018, 0.137],
        [-0.395, 0.004, 0.094],
        [-0.413, 0.003, 0.038],
      ].map(squatVec3),
    );
  parametricGridSurface(
    bookBox,
    ctx.mat("matte", 3220762, {
      side: 2,
    }),
    84,
    1,
    (c, i) => {
      const p = cablePath.getPoint(c),
        b = (i - 0.5) * 0.0046;
      return [p.x + b * sin(23 * c), p.y + b * cos(23 * c), p.z + b * sin(16 * c)];
    },
  );
}
function sneakerShoe(parentGroup, ctx, posX, posZ, rotationY, sideSign) {
  const shoeRoot = groupAtPose(parentGroup, posX, 0, posZ, rotationY),
    soleMaterial = ctx.mat("matte", 2433822),
    leatherMaterial = ctx.mat("squat-hide", 11112822, {
      ...upholsteryTextureProps,
      roughness: 0.576,
      bump: 0.86,
    }),
    laceMaterial = ctx.mat("matte", 6902843),
    footOutlineFn = (g) => [
      0.057 * sin(g) * (0.926 + 0.13 * cos(g)) - 0.007 * sideSign * max(0, cos(g)),
      0.148 * cos(g),
    ];
  for (let g = 0; g < 10; g++) {
    const y = (g - 4.5) * 0.026,
      M = 0.091 * sqrt(1 - (y / 0.15) ** 2);
    for (const z of [-1, 1])
      ctx.box(shoeRoot, "matte", 2697250, M * 0.25 * z, 0.007, y, 0.51 * M, 0.014, 0.017, -0.29 * z);
  }
  parametricGridSurface(
    shoeRoot,
    soleMaterial,
    26,
    4,
    (g, y) => {
      const [M, z] = footOutlineFn(g * SQUAT_TAU),
        v = y === 1 ? 0.94 : y === 0 ? 0.85 : 1;
      return [M * v, 0.008 + y * 0.027 + 0.011 * max(0, z * 7) ** 3, z * v];
    },
    undefined,
    true,
  );
  const upperProfile = [
    [1, 1, 0, 0.032],
    [0.997, 1, 0, 0.052],
    [0.96, 0.955, -0.004, 0.072],
    [0.861, 0.791, -0.024, 0.089],
    [0.86, 0.492, -0.067, 0.106],
    [0.811, 0.394, -0.076, 0.143],
    [0.886, 0.436, -0.074, 0.167],
    [0.868, 0.401, -0.074, 0.183],
    [0.76, 0.368, -0.074, 0.182],
    [0.656, 0.326, -0.074, 0.16],
  ];
  function upperSurfaceFn(g, y) {
    const M = SQUAT_TAU * g,
      z = y * (upperProfile.length - 1),
      v = Math.floor(z),
      [A, j, S, D] = upperProfile[v].map((T, X) =>
        MathUtils.lerp(T, upperProfile[Math.min(v + 1, upperProfile.length - 1)][X], z - v),
      ),
      [P, L] = footOutlineFn(M);
    return [
      P * A + 0.014 * sideSign * y * y + 0.004 * sin(5 * M + 11 * y) * y,
      D + 0.007 * sin(4 * M + 6 * y) * y * y + 0.013 * max(0, L * 7) ** 4 * (1 - y),
      L * j + S + 0.005 * sin(3 * M + 18 * y) * y,
    ];
  }
  const wrapUnit = (g) => (g + 1) % 1;
  parametricGridSurface(
    shoeRoot,
    leatherMaterial,
    26,
    18,
    (g, y) => upperSurfaceFn(wrapUnit(g - 0.5), y),
    (g, y) => upholsteryAtlasTiles[1](g * 0.83 + 0.08, y * 0.363 + 0.065),
    true,
  );
  cylinderAtPosition(shoeRoot, soleMaterial, 0.009 * sideSign, 0.145, -0.074, 0.037, 0.005, 13);
  const stitchMaterial = ctx.mat("matte", 4272676);
  for (const g of [0.035, 0.743]) {
    const y = [];
    for (let M = 0; M < 26; M++) y.push(upperSurfaceFn(M / 26, g));
    splineTubeMesh(
      shoeRoot,
      g > 0.5 ? soleMaterial : stitchMaterial,
      y,
      g > 0.5 ? 0.005 : 0.003,
      26,
      true,
      5,
    );
  }
  parametricGridSurface(
    shoeRoot,
    ctx.mat("fabric", 5323563, {
      side: 2,
    }),
    8,
    12,
    (g, y) => {
      const M = upperSurfaceFn(wrapUnit((g - 0.5) * 0.166), 0.325 + 0.45 * y);
      return [M[0], M[1] + 0.002 + 0.027 * y ** 6, M[2] + 0.002 - 0.014 * y ** 6];
    },
    (g, y) => [g * 0.21, y * 0.47],
  );
  const eyeletPointFn = (g, y) => {
      const M = 0.088 + g * 0.009,
        [z, v, A] = upperSurfaceFn(wrapUnit(y * M), 0.332 + 0.088 * g);
      return [z + 0.002 * y, v + 0.002, A + 0.002];
    },
    laceTipMaterial = ctx.mat("matte", 4141089);
  for (const g of [-1, 1]) {
    const y = [];
    for (let z = 0; z < 5; z++) {
      const v = eyeletPointFn(z, g);
      y.push(squatAddArrays(v, [g * 0.004, 0, -0.004]));
      const A = squatAddArrays(v, [g * 0.003, 0.002, 0.003]);
      ctx.rod(shoeRoot, "metal", 9600084, v, A, 0.0053, 7);
      ctx.rod(shoeRoot, "matte", 3156255, A, squatAddArrays(A, [g * 0.001, 0, 0.001]), 0.0028, 6);
      if (!z) continue;
      const j = eyeletPointFn(z - 1, -g),
        S = [v];
      for (let D = 1; D < 6; D++) {
        const P = D / 6,
          L = upperSurfaceFn(wrapUnit((0.088 + (z - P) * 0.009) * g * (1 - 2 * P)), 0.332 + 0.088 * (z - P)),
          T = 0.0065 + 0.0018 * g;
        S.push(squatAddArrays(L, [0, T, T]));
      }
      splineTubeMesh(shoeRoot, laceMaterial, [...S, j], 0.0018, 9, false, 4);
    }
    const M = upperSurfaceFn(wrapUnit(0.247 * g), 0.113);
    splineTubeMesh(shoeRoot, laceTipMaterial, [M, ...y], 0.0023, 12, false, 4);
  }
  const laceEndPoint = eyeletPointFn(4, sideSign);
  splineTubeMesh(
    shoeRoot,
    laceMaterial,
    [
      laceEndPoint,
      [0.062 * sideSign, 0.091, 0.012],
      [0.074 * sideSign, 0.012, 0.042],
      [0.079 * sideSign, 0.003, 0.111],
      [0.099 * sideSign, 0.003, 0.154],
      [0.116 * sideSign, 0.003, 0.134],
    ],
    0.0019,
    18,
    false,
    4,
  );
}
function assembleSofa(parentGroup, ctx, mats) {
  const { mat: matFn, box: boxFn, rod: rodFn } = ctx,
    sofaRoot = groupAtPose(parentGroup, 4.646, 0, -3.562, -1.512);
  ctx.block(4.646, -3.562, 2.184, 0.951, -1.512);
  const leatherMaterial = mats.leather,
    darkMaterial = matFn("matte", 5515803),
    metalMaterial = matFn("metal", 9334340),
    leatherUvMapper = upholsteryAtlasTiles[1],
    rngFn = ctx.rng(778344),
    cordMaterial = matFn("matte", 3678489),
    warpFactory =
      (y, M = 1) =>
      (z, v, A) => [
        0.007 * sin(9 * v + y - 2 * z) + 0.006 * sin(4 * v + 4 * z),
        M *
          ((0.006 * sin(7 * z - 3 * v + y) + 0.0016 * cos(24 * z + 5 * v) + 0.0023 * sin(14 * v - 9 * z)) *
            (1 - A) +
            0.004 * sin(5 * v - 6 * z + y)),
        0.009 * sin(8 * z + y - 4 * v),
      ];
  for (const y of [-1, 1]) {
    const M = y * 0.968;
    for (const j of [-0.342, 0.359]) {
      const S = groupAtPose(sofaRoot, M, 0.0029, j);
      S.rotation.z = -y * 0.093;
      latheProfileMesh(
        S,
        matFn("wood", 6637110),
        [
          [0.031, 0],
          [0.036, 0.016],
          [0.029, 0.025],
          [0.026, 0.061],
          [0.051, 0.109],
          [0.051, 0.135],
        ],
        9,
      );
      cylinderAtPosition(S, metalMaterial, 0, 0.022, 0, 0.035, 0.008, 9);
    }
    const z = stitchedCushion(sofaRoot, leatherMaterial, darkMaterial, leatherUvMapper, 0.244, 0.48, 0.846, {
      cols: 10,
      rows: 19,
      edge: 0.79,
      corner: 0.069,
      swell: 0.026,
      warp: warpFactory(y, 1.5),
      mapping: (j, S) => leatherUvMapper(0.39 + 0.28 * j, 0.05 + 0.85 * S),
      panels: (j, S, D) =>
        j % 2
          ? leatherUvMapper(0.17 + 0.71 * S, 0.12 + 0.5 * D)
          : leatherUvMapper(0.147 + 0.218 * S, 0.527 + 0.414 * D),
    });
    z.body.position.set(M, 0.388, 0.031);
    z.body.rotation.z = -y * 0.036;
    stitchedCushion(sofaRoot, leatherMaterial, darkMaterial, leatherUvMapper, 0.28, 0.145, 0.833, {
      cols: 12,
      rows: 20,
      edge: 0.51,
      corner: 0.089,
      swell: 0.011,
      cordRadius: 0.0042,
      warp: warpFactory(y + 4),
      mapping: (j, S) => leatherUvMapper(0.177 + 0.319 * j, 0.045 + 0.877 * S),
    }).body.position.set(M, 0.619, 0.039);
    const A = [];
    for (let j = 0; j < 8; j++) {
      const S = 0.197 + j * 0.051,
        D = [M + y * 0.083, S, 0.456 + 0.022 * sin(j * 0.434)];
      A.push(D);
      rodFn(sofaRoot, "metal", 9924419, D, squatAddArrays(D, [0, 0, 0.006]), 0.005, 6);
    }
    splineTubeMesh(sofaRoot, cordMaterial, A, 0.0038, 8, false, 4);
  }
  boxFn(sofaRoot, "wood", 6371880, 0, 0.156, 0, 2.147, 0.091, 0.825);
  boxFn(sofaRoot, "fabric", 6046515, 0, 0.223, 0, 2.112, 0.054, 0.787);
  boxFn(sofaRoot, "wood", 8739638, 0, 0.136, 0.407, 2.118, 0.051, 0.041);
  boxFn(sofaRoot, "wood", 6767915, 0, 0.251, 0.407, 2.065, 0.047, 0.05);
  for (const y of [0.211, 0.382, 0.556]) {
    const M = [];
    for (let z = 0; z <= 30; z++) {
      const v = z / 30;
      M.push([
        y + 0.051 * cos(v * PI * 7),
        0.138 + v * 0.129,
        0.403 + 0.036 * sin(v * PI * 7) + 0.043 * sin(PI * v),
      ]);
    }
    splineTubeMesh(sofaRoot, matFn("rust", 9927002), M, 0.0044, 32, false, 4);
  }
  const backSurfaceFn = (y, M) => {
    const z = squatClamp(sin(y * 4.65 - 0.15) * 1.61),
      v = 0.057 * squatGaussian((y - 0.39) / 0.27) * sin(y * 18) + 0.017 * sin(58 * y) + 0.009 * cos(114 * y);
    return [
      0.109 + 0.638 * y,
      0.262 - M * (0.149 - 0.107 * z + v),
      0.444 + 0.037 * sin(M * PI * 0.52) * z + 0.009 * sin(y * 23),
    ];
  };
  parametricGridSurface(sofaRoot, leatherMaterial, 42, 6, backSurfaceFn, (y, M) =>
    leatherUvMapper(0.12 + y * 0.739, 0.481 + 0.18 * M),
  );
  for (const [y, M] of [
    [-0.426, 1.072],
    [0.854, 0.22],
  ])
    parametricGridSurface(
      sofaRoot,
      leatherMaterial,
      18,
      4,
      (z, v) => [y + M * (z - 0.5), 0.265 - v * 0.152, 0.447 + 0.011 * sin(v * PI) + 0.004 * sin(z * 12)],
      (z, v) => leatherUvMapper(0.092 + 0.87 * z, 0.141 + 0.151 * v),
    );
  for (let y = 0; y < 29; y++) {
    const [M, z, v] = backSurfaceFn(Math.round((0.125 + rngFn() * 0.686) * 42) / 42, 1);
    rodFn(
      sofaRoot,
      "fabric",
      y % 3 ? 13343601 : 8413249,
      [M, z, v],
      [M + 0.02 * (rngFn() - 0.5), z - 0.062 * rngFn(), v + 0.013],
      0.0017,
      3,
    );
  }
  splineTubeMesh(
    sofaRoot,
    darkMaterial,
    [
      [-0.957, 0.27, 0.446],
      [-0.18, 0.27, 0.451],
      [0.299, 0.267, 0.444],
      [0.602, 0.268, 0.444],
      [0.96, 0.266, 0.446],
    ],
    0.005,
    20,
  );
  const studCells = [];
  for (let y = 0; y < 2; y++) {
    const M = 6 - y;
    for (let z = 0; z < M; z++) studCells.push([0.145 + (0.71 * (z + 0.5 * y)) / 5, 0.261 + 0.348 * y]);
  }
  function indentFn(y, M) {
    let z = 0;
    for (const [v, A] of studCells) {
      const j = (0.5 * y + 0.5 - v) * 2.113,
        S = (0.5 * M + 0.5 - A) * 0.742,
        D = j * j + S * S;
      if (D > 0.033) continue;
      const P = exp(-184 * D),
        L = squatGaussian((S + j * 0.733) * 76) + squatGaussian((S - j * 0.733) * 71);
      z += 0.044 * P + 0.014 * L * exp(-91 * D);
    }
    return z;
  }
  const seatCushion = stitchedCushion(
    sofaRoot,
    leatherMaterial,
    darkMaterial,
    leatherUvMapper,
    2.119,
    0.229,
    0.739,
    {
      cols: 65,
      rows: 28,
      edge: 0.633,
      corner: 0.115,
      warp: warpFactory(1.38, 1.32),
      indent: indentFn,
      mapping: (y, M) => leatherUvMapper(0.04 + 0.911 * y, 0.058 + 0.445 * M),
    },
  );
  seatCushion.body.position.set(0, 0.582, -0.302);
  seatCushion.body.rotation.set(1.354, 0.017, -0.015);
  for (const [y, M] of studCells) {
    const [z, v, A] = seatCushion.face(y, M);
    cylinderAtPosition(seatCushion.body, matFn("matte", 4859676), z, v + 0.022, A, 0.015, 0.018, 9);
  }
  for (const y of [-1, 1]) {
    const M = y > 0,
      z = stitchedCushion(sofaRoot, leatherMaterial, darkMaterial, leatherUvMapper, 0.839, 0.183, 0.649, {
        cols: 26,
        rows: 22,
        edge: 0.72,
        corner: 0.066,
        swell: 0.012,
        underside: true,
        warp: warpFactory(3.21 * y, 1.24),
        indent: (v, A) =>
          (M ? 0.022 : 0.039) * squatGaussian(v * 1.79 + 0.132) * squatGaussian(A * 1.62 + 0.31) +
          0.009 * squatGaussian(7 * (v + 0.61 + A * 0.127)),
        mapping: M
          ? (v, A) => leatherUvMapper(0.89 - v * 0.882, 0.063 + A * 0.93)
          : (v, A) => leatherUvMapper(0.087 + v * 0.889, 0.946 - 0.842 * A),
      });
    z.body.position.set(y * 0.422, 0.362, M ? 0.213 : 0.128);
    z.body.rotation.set(M ? 0.093 : 0.013, M ? -0.128 : 0.017, M ? -0.033 : -0.019);
  }
  function armrestFn(y, M) {
    const z = 2 * M - 1,
      v = 0.262 + 0.035 * sin(7 * y),
      A = max(0, abs(z) - 0.27),
      j = (z > 0 ? 0.351 : 0.521) * A,
      S = 0.011 * sin(6 * PI * y + 3 * M) + 0.008 * sin(9 * PI * y + 7 * M),
      D = 0.194 * squatClamp(abs(z) / 0.314) + A * 0.035;
    return [
      -0.976 + Math.sign(z) * (D + 0.026 * A + S * min(1, A * 4)),
      0.719 - 0.032 * squatClamp(abs(z) / 0.36) - j + S * (1 - A),
      0.161 + (y - 0.5) * 0.436 + 0.063 * z - 0.06 * v,
    ];
  }
  const fabricMaterial = matFn("fabric", 9541262, {
    side: 2,
  });
  parametricGridSurface(sofaRoot, fabricMaterial, 24, 31, armrestFn, (y, M) => [y * 0.53, M * 0.82]);
  for (const y of [0.047, 0.083, 0.891, 0.922])
    parametricGridSurface(
      sofaRoot,
      matFn("fabric", 4478802, {
        side: 2,
      }),
      24,
      1,
      (M, z) => {
        const v = armrestFn(M, y + 0.012 * z);
        v[0] += y < 0.5 ? -0.0025 : 0.0025;
        return v;
      },
    );
}
function fringedRug(parentGroup, ctx, mats) {
  const rugRoot = groupAtPose(parentGroup, 3.319, 0, -3.531, -0.081),
    rngFn = ctx.rng(9284),
    rugSurfaceFn = (l, a) => {
      const n = 2 * l - 1,
        e = 2 * a - 1,
        s = 0.127 * squatGaussian(5.4 * (l - 0.079)) * squatGaussian(7.9 * (a - 0.98)),
        c = 0.038 * squatGaussian(24 * (a - 0.083 + 0.078 * sin(5 * l))) * squatGaussian(2.8 * (l - 0.31)),
        i =
          0.025 *
          squatGaussian(36 * (l - 0.061 + 0.057 * sin(4 * a + 1.5))) *
          squatGaussian(3.8 * (a - 0.362)),
        p = 0.009 * (sin(41 * n + 7 * e) + 0.53 * cos(51 * e - 7 * n));
      return [
        0.991 * n + p * n ** 10 + 0.069 * s,
        0.009 + s + c + i + 0.006 * (0.53 + 0.47 * sin(11 * n + 27 * e)) * max(abs(n), abs(e)) ** 9,
        1.458 * e + p * e ** 12 - 0.55 * s,
      ];
    };
  parametricGridSurface(rugRoot, mats.rug, 37, 48, rugSurfaceFn);
  const borderPoints = surfaceBorderPoints(rugSurfaceFn, 37, 48);
  splineTubeMesh(rugRoot, ctx.mat("matte", 5588021), borderPoints, 0.0055, borderPoints.length, true, 4);
  for (const l of [0, 1])
    for (let a = 0; a < 126; a++) {
      if (rngFn() < 0.21) continue;
      const [n, e, s] = rugSurfaceFn((a + rngFn()) / 126, l);
      ctx.rod(
        rugRoot,
        "matte",
        rngFn() < 0.5 ? 8678995 : 10786423,
        [n, e, s],
        [n + (rngFn() - 0.5) * 0.025, max(0.0036, e - 0.035), s + (l ? 1 : -1) * (0.021 + rngFn() * 0.049)],
        0.0037,
        3,
      );
    }
}
function assembleCrateTable(parentGroup, ctx, mats) {
  const { box: boxFn, rod: rodFn, mat: matFn } = ctx,
    tableRoot = groupAtPose(parentGroup, 3.208, 0.009, -3.579, -1.708);
  ctx.block(3.208, -3.579, 1.253, 0.643, -1.708);
  for (const s of [-1, 1]) {
    plasticCrate(tableRoot, ctx, s * 0.401, 0, 0, s * 1.573, s < 0 ? 4081210 : 7354673);
    boxFn(tableRoot, "wood", 11182479, s * 0.406, 0.317, 0, 0.081, 0.03, 0.551);
  }
  for (let s = 0; s < 4; s++) {
    boxFn(
      tableRoot,
      "wood",
      [12366496, 15062458, 12037274, 13748665][s],
      0,
      0.353,
      (s - 1.5) * 0.157,
      s === 1 ? 1.269 : 1.252,
      0.042,
      0.151,
      0.002 * s,
    );
    for (const c of [-1, 1])
      rodFn(
        tableRoot,
        "metal",
        7824465,
        [c * 0.416, 0.373, (s - 1.5) * 0.157],
        [c * 0.416, 0.375, (s - 1.5) * 0.157],
        0.005,
        6,
      );
  }
  const tabletopGroup = groupAtPose(tableRoot, 0, 0.374, 0);
  litterPaperSheet(tabletopGroup, mats, -0.251, 0, 0.033, 0.234, 3, 0.331, 0.424, 0.002);
  litterPaperSheet(tabletopGroup, mats, -0.062, 0.003, 0.069, 0.358, 4, 0.183, 0.234, 0.002);
  labeledBottle(tabletopGroup, ctx, mats, -0.501, 0, -0.153, -0.442, true);
  labeledBottle(tabletopGroup, ctx, mats, -0.471, 0, 0.111, 0.287);
  labeledBottle(tabletopGroup, ctx, mats, 0.391, 0, 0.188, -0.936);
  tinCan(tabletopGroup, ctx, mats, 0.441, 0, -0.194, -0.037);
  tinCan(tabletopGroup, ctx, mats, 0.293, 0, -0.164, -1.71, "fallen");
  paperTopBox(tabletopGroup, ctx, mats, 0.261, 0, 0.134, -0.521, 6, 0.053, 0.083, 0.024);
  const gadgetGroup = groupAtPose(tabletopGroup, 0.181, 0, 0.196, 0.682);
  boxFn(gadgetGroup, "plastic", 9652523, 0, 0.008, 0, 0.019, 0.016, 0.061);
  boxFn(gadgetGroup, "metal", 8420722, 0, 0.008, 0.035, 0.017, 0.015, 0.012);
  rodFn(gadgetGroup, "metal", 5854801, [0, 0.001, 0.042], [0, 0.015, 0.042], 0.0042, 7);
  const ashtrayGroup = groupAtPose(tabletopGroup, 0.121, 0, -0.033, 0.353);
  latheProfileMesh(
    ashtrayGroup,
    matFn("iron", 9996146),
    [
      [0.005, 0],
      [0.068, 0.001],
      [0.077, 0.026],
      [0.073, 0.028],
      [0.069, 0.026],
      [0.062, 0.009],
      [0, 0.007],
    ],
    16,
  );
  cylinderAtPosition(ashtrayGroup, matFn("concrete", 6509642), 0, 0.012, 0, 0.061, 0.009, 14);
  const rngFn = ctx.rng(9031);
  for (let s = 0; s < 17; s++) {
    const c = groupAtPose(
      ashtrayGroup,
      (rngFn() - 0.5) * 0.079,
      0.024 + rngFn() * 0.007,
      (rngFn() - 0.5) * 0.08,
      rngFn() * SQUAT_TAU,
    );
    rodFn(c, "matte", 11828295, [0, 0, -0.013], [0, 0, 0.003], 0.0042, 6);
    rodFn(c, "paper", 14405043, [0, 0, 0.003], [0, 0, 0.013], 0.0042, 6);
    rodFn(c, "matte", 5327688, [0, 0, 0.013], [0.003, 0, 0.016], 0.0041, 5);
  }
}
function scatterFloorLitter(parentGroup, ctx, mats, seed, clusters) {
  const rngFn = ctx.rng(seed),
    positionList = [],
    uvList = [],
    indexList = [],
    colorList = [],
    palette = [13615009, 8414018, 7693910, 12627342, 9337445, 15063751, 7887682].map((c) => new Color(c));
  for (const [c, clusterZ, clusterY, clusterRadius, clusterCount] of clusters)
    for (let m = 0; m < clusterCount; m++) {
      const angle = rngFn() * SQUAT_TAU,
        scatterRadius = clusterRadius * sqrt(rngFn()) * (0.56 + 0.44 * rngFn()),
        posX = c + scatterRadius * cos(angle),
        posZ = clusterZ + scatterRadius * sin(angle),
        spinAngle = rngFn() * SQUAT_TAU;
      if (m % 11 === 1) {
        const v = groupAtPose(parentGroup, posX, clusterY + 0.001, posZ, spinAngle),
          A = [3, 3, 4, 0, 6, 5][Math.floor(rngFn() * 6)],
          j = rngFn() * 0.63,
          S = rngFn() * 0.52,
          D = 0.026 + 0.055 * rngFn(),
          P = 0.05 + 0.072 * rngFn(),
          L = 0.013 + 0.025 * rngFn();
        parametricGridSurface(
          v,
          mats.paper,
          4,
          4,
          (T, X) => [
            (T - 0.5) * D + 0.008 * sin(12 * X + 20 * spinAngle),
            L * abs(sin(X * 6.37 + T * 5 - 2 * spinAngle)) ** 3 * (0.29 + T * X * 0.82),
            (X - 0.5) * P + 0.012 * sin(14 * T + 9 * spinAngle),
          ],
          (T, X) => ephemeraAtlasTiles[A](j + 0.27 * T, S + 0.35 * X),
        );
      } else if (m % 37 === 3) {
        const v = groupAtPose(parentGroup, posX, clusterY + 0.001, posZ, spinAngle),
          A = rngFn() < 0.5 ? 6902823 : 7487800;
        latheProfileMesh(
          v,
          ctx.mat("metal", A),
          [
            [0.004, 0],
            [0.015, 0.001],
            [0.016, 0.005],
            [0.013, 0.006],
            [0, 0.006],
          ],
          10,
        );
      } else if (m % 25 === 9) {
        const v = groupAtPose(parentGroup, posX, clusterY + 0.004, posZ, spinAngle);
        ctx.rod(v, "matte", 9723184, [0, 0, 0], [0.016, 0, 0], 0.004, 5);
        ctx.rod(v, "paper", 11838346, [0.016, 0, 0], [0.026, 0, 0.002], 0.004, 5);
        ctx.rod(v, "matte", 5327687, [0.026, 0, 0.002], [0.032, 0, 0.004], 0.004, 4);
      } else {
        const v = palette[Math.floor(rngFn() * palette.length)],
          A = 0.004 + 0.037 * rngFn() ** 3,
          j = positionList.length / 3,
          S = A * (0.18 + 0.31 * rngFn()),
          D = rngFn(),
          P = rngFn();
        positionList.push(posX, clusterY + S, posZ);
        uvList.push(D, P);
        colorList.push(v.r, v.g, v.b);
        for (let L = 0; L < 5; L++) {
          const T = spinAngle + ((L + (rngFn() - 0.5) * 0.49) * SQUAT_TAU) / 5,
            X = cos(T) * A,
            q = sin(T) * A;
          positionList.push(posX + X, clusterY + 1e-4, posZ + q);
          uvList.push(D + X, P + q);
          colorList.push(0.72 * v.r, 0.72 * v.g, 0.72 * v.b);
          indexList.push(j, j + 1 + ((L + 1) % 5), j + 1 + L);
        }
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positionList, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvList, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(colorList, 3));
  geometry.setIndex(indexList);
  geometry.computeVertexNormals();
  meshAtPose(parentGroup, geometry, ctx.mat("concrete", 15723494));
}
function assembleSittingRoom(parentGroup, ctx, mats) {
  fringedRug(parentGroup, ctx, mats);
  assembleSofa(parentGroup, ctx, mats);
  assembleCrateTable(parentGroup, ctx, mats);
  const crateRoot = plasticCrate(parentGroup, ctx, 4.463, 0, -2.085, -1.784, 6307120),
    rngFn = ctx.rng(121374);
  for (let u = -2; u <= 2; u++)
    for (let x = -1; x <= 1; x++) {
      if (!(rngFn() < 0.39))
        labeledBottle(crateRoot, ctx, mats, 0.086 * u, 0.023, 0.088 * x, rngFn() * SQUAT_TAU, rngFn() < 0.85);
    }
  plasticCrate(parentGroup, ctx, 2.553, 0.009, -2.614, -0.614, 3491904, true);
  paperTopBox(parentGroup, ctx, mats, 2.582, 0.311, -2.612, -0.859, 5, 0.218, 0.268, 0.011);
  tinCan(parentGroup, ctx, mats, 2.887, 0.009, -2.483, 0.77, "fallen");
  labeledBottle(parentGroup, ctx, mats, 3.947, 0.009, -2.403, 0.683, false, true);
  labeledBottle(parentGroup, ctx, mats, 4.034, 0, -1.965, 0.542, true);
  litterPaperSheet(parentGroup, mats, 3.151, 0.011, -2.468, -2.147, 3, 0.199, 0.255, 0.009, (u, x) =>
    ephemeraAtlasTiles[3](u * 0.553, x * 0.841),
  );
  litterPaperSheet(parentGroup, mats, 2.69, 0.009, -4.373, -0.721, 4, 0.12, 0.17, 0.006, (u, x) =>
    ephemeraAtlasTiles[4](u * 0.49, 0.611 + x * 0.39),
  );
  tinCan(parentGroup, ctx, mats, 2.655, 0.009, -4.141, -0.725, "fallen");
  tinCan(parentGroup, ctx, mats, 3.93, 0.009, -4.524, 1.43);
  labeledBottle(parentGroup, ctx, mats, 3.105, 0.011, -4.659, -1.143, false, true);
  labeledBottle(parentGroup, ctx, mats, 4.545, 0, -4.913, -1.598, true);
  scatterFloorLitter(parentGroup, ctx, mats, 741315, [
    [4.739, -2.047, 0, 0.382, 82],
    [4.583, -4.88, 0, 0.404, 67],
    [2.642, -2.844, 0.009, 0.29, 41],
    [3.733, -3.077, 0.009, 0.376, 51],
    [3.607, -4.365, 0.009, 0.336, 34],
    [2.791, -5.192, 0, 0.155, 28],
  ]);
}
function assembleSchoolChair(parentGroup, ctx) {
  const { rod: rodFn, mat: matFn } = ctx,
    floorY = -1.05,
    slope = 1.6 / 12,
    tiltGroup = groupAtPose(parentGroup, -9, -1.12 - (5.5 - floorY) * slope, floorY);
  tiltGroup.rotation.x = -Math.atan(slope);
  const chairGroup = groupAtPose(tiltGroup, 0, 0, 0, 0.684);
  ctx.block(-9, floorY, 0.455, 0.493, 0.684, -3.2, -0.25);
  const ironMaterial = matFn("iron", 6783102),
    woodLight = matFn("wood", 15254162, {
      side: 2,
    }),
    woodMid = matFn("wood", 12161893, {
      side: 2,
    }),
    woodDark = matFn("wood", 8872508, {
      side: 2,
    });
  for (const w of [-1, 1]) {
    const g = w * 0.188,
      y = [g * 1.14, 0.022, 0.226],
      M = w < 0 ? [g * 1.405, 0.009, -0.319] : [g * 1.12, 0.021, -0.251];
    splineTubeMesh(
      chairGroup,
      ironMaterial,
      [
        y,
        [g * 0.998, 0.353, 0.142],
        [g, 0.38, 0.119],
        [g, 0.399, 0.087],
        [g, 0.402, -0.121],
        [g, 0.392, -0.165],
        [g, 0.358, -0.189],
        w < 0 ? [g, 0.195, -0.202] : [g * 1.055, 0.186, -0.215],
        M,
      ],
      0.0125,
      34,
      false,
      9,
    );
    for (const v of [y, M]) {
      const [A, j, S] = v;
      rodFn(chairGroup, "matte", 2433821, [A, 0, S], [A, j + 0.018, S], 0.0147, 8);
    }
    const z = groupAtPose(chairGroup);
    z.rotation.z = 0.031 * w;
    splineTubeMesh(
      z,
      ironMaterial,
      [
        [g, 0.41, -0.119],
        [g, 0.441, -0.186],
        [g, 0.509, -0.214],
        [g, 0.632, -0.236],
        [g, 0.811, -0.282],
      ],
      0.0118,
      20,
      false,
      9,
    );
    cylinderAtPosition(z, matFn("matte", 2564127), g, 0.818, -0.282, 0.012, 0.014, 8);
    rodFn(chairGroup, "iron", 6516328, [g, 0.294, 0.155], [g, 0.294, -0.191], 0.0078, 8);
  }
  for (const w of [0.142, -0.175])
    rodFn(chairGroup, "iron", 6913919, [-0.195, 0.402, w], [0.195, 0.402, w], 0.0118, 8);
  const backCurveFn = (w) =>
    0.692 + 0.052 * sin(7 * w) - 0.019 * sin(21 * w) + 0.033 * sin(69 * w) + 0.019 * cos(42 * w);
  function addPanelFn(w, g, y, M, z, v) {
    const A = (S, D) => squatAddArrays(w(S, D), z),
      j = (S, D) => {
        const [P, L, T] = w(S, D);
        return M[1] ? [T + 0.281, P + 0.283] : [P + 0.752, L - 0.317];
      };
    parametricGridSurface(chairGroup, woodLight, g, y, w, j);
    parametricGridSurface(chairGroup, woodDark, g, y, A, j, true);
    for (const S of [0, 1]) {
      parametricGridSurface(
        chairGroup,
        woodMid,
        g,
        1,
        (D, P) =>
          squatAddArrays(
            w(D, S),
            z.map((L) => L * P),
          ),
        (D, P) => [D * 0.49, P * 0.011],
      );
      parametricGridSurface(
        chairGroup,
        woodMid,
        y,
        1,
        (D, P) =>
          squatAddArrays(
            w(S, D),
            z.map((L) => L * P),
          ),
        (D, P) => [D * 0.45, P * 0.011],
      );
    }
    for (const S of v) {
      const D = w(S, 0.461);
      rodFn(chairGroup, "metal", 7300434, D, squatAddArrays(D, M), 0.007, 8);
    }
  }
  function seatSurfaceFn(w, g) {
    const y = 2 * w - 1,
      M = 2 * g - 1;
    return [
      0.217 * y * (1 - 0.056 * M ** 8),
      0.447 + 0.011 * y * y - 0.024 * squatGaussian(M * 1.52) - 0.02 * max(0, M) ** 7,
      0.202 * M * (1 - 0.05 * y ** 8) + 0.018,
    ];
  }
  addPanelFn(seatSurfaceFn, 15, 12, [0, 0.003, 0], [0, -0.013, 0], [0.139, 0.877]);
  function backSurfaceFn(w, g) {
    const y = 2 * w - 1,
      M = 2 * g - 1;
    return [
      0.224 * y * (1 - 0.056 * M ** 8),
      0.733 - 0.1 * M - 0.017 * y * y,
      -0.255 + 0.041 * y * y + 0.023 * M,
    ];
  }
  addPanelFn((w, g) => backSurfaceFn(w * backCurveFn(g), g), 9, 23, [0, 0, 0.003], [0, 0, -0.012], [0.193]);
  addPanelFn(
    (w, g) => {
      const y = 0.031 + backCurveFn(0.443 + 0.557 * g),
        M = backSurfaceFn(y + (0.997 - y) * w, 0.443 + 0.557 * g);
      M[1] -= 0.061 * (1 - w) ** 1.5;
      M[2] += 0.015 * (1 - w);
      return M;
    },
    6,
    17,
    [0, 0, 0.003],
    [0, 0, -0.012],
    [0.617],
  );
  const rngFn = ctx.rng(741);
  for (let w = 0; w < 17; w++) {
    const g = Math.round(rngFn() * 23) / 23,
      y = backSurfaceFn(backCurveFn(g) - 0.018, g);
    rodFn(
      chairGroup,
      "wood",
      13876881,
      y,
      squatAddArrays(y, [0.011 + 0.033 * rngFn(), 0.013 * (rngFn() - 0.5), -0.011 * rngFn()]),
      0.0017,
      4,
    );
  }
  const deskGroup = groupAtPose(chairGroup, 0.175, 0.003, 0.418, 0.288);
  parametricGridSurface(
    deskGroup,
    woodLight,
    12,
    16,
    (w, g) => [0.142 * (w - 0.5) + 0.047 * (1 - w) * sin(46 * g), 0.009 * (w - 0.5) ** 2, 0.108 * (g - 0.5)],
    (w, g) => [w * 0.142, g * 0.108],
  );
  for (let w = 0; w < 20; w++) {
    const g = 0.008 + rngFn() * 0.275,
      y = 0.251 + rngFn() * 0.223;
    rodFn(
      chairGroup,
      "wood",
      w % 3 ? 16107929 : 12161379,
      [g, 0.003, y],
      [g + 0.07 * rngFn(), 0.003, y + 0.078 * (rngFn() - 0.5)],
      0.0025,
      4,
    );
  }
}
function duffelBag(parentGroup, ctx) {
  const bagRoot = groupAtPose(parentGroup, 3.682, 0, 2.284, -0.982),
    { mat: matFn, box: boxFn, rod: rodFn } = ctx,
    fabricMain = matFn("fabric", 9012834, {
      side: 2,
    }),
    cordMaterial = matFn("matte", 4668973),
    fabricStrap = matFn("fabric", 5458739, {
      side: 2,
    }),
    bagSurfaceFn = (s, c) => {
      const i = s * 2 - 1,
        p = (c - 0.5) * SQUAT_TAU,
        b = 1 - 0.375 * i ** 8,
        h = 0.017 * sin(p * 5.2 + 9 * i) + 0.006 * sin(22 * i - 7 * p),
        m = 0.141 + (0.139 + h) * cos(p) * b - 0.047 * squatGaussian(3 * i) * max(0, cos(p));
      return [0.307 * i + 0.008 * sin(p * 5 + i * 7), max(5e-4, m), (0.161 + h) * sin(p) * b];
    };
  parametricGridSurface(bagRoot, fabricMain, 26, 23, bagSurfaceFn, (s, c) => [s * 0.628, c * 0.87]);
  for (const s of [0, 1]) {
    const c = [];
    for (let i = 0; i < 24; i++) c.push(bagSurfaceFn(s, i / 24));
    splineTubeMesh(bagRoot, cordMaterial, c, 0.0048, 24, true, 4);
    parametricGridSurface(
      bagRoot,
      fabricMain,
      23,
      5,
      (i, p) => {
        const b = bagSurfaceFn(s, i);
        return [b[0] + (s - 0.5) * 0.064 * p, 0.137 + (b[1] - 0.137) * (1 - p), b[2] * (1 - p)];
      },
      (i, p) => [i * 0.68, p * 0.154],
    );
  }
  const rimPoints = [];
  for (let s = 0; s <= 26; s++) rimPoints.push(bagSurfaceFn(s / 26, 0.5));
  splineTubeMesh(bagRoot, cordMaterial, rimPoints, 0.0068, 26, false, 4);
  for (const s of [0.227, 0.783])
    parametricGridSurface(
      bagRoot,
      fabricStrap,
      4,
      23,
      (c, i) => {
        const p = bagSurfaceFn(s + (c - 0.5) * 0.063, i);
        return [p[0], max(3e-4, p[1] + 0.005 * cos(SQUAT_TAU * (i - 0.5))), p[2] * 1.033];
      },
      (c, i) => [c * 0.045, i * 0.886],
    );
  for (const s of [-1, 1])
    splineTubeMesh(
      bagRoot,
      fabricStrap,
      [
        bagSurfaceFn(0.227, 0.5 + 0.073 * s),
        [-0.147, 0.319, 0.108 * s],
        [-0.016, 0.366, 0.154 * s],
        [0.118, 0.316, 0.102 * s],
        bagSurfaceFn(0.783, 0.5 + 0.073 * s),
      ],
      0.011,
      18,
      false,
      5,
    );
  boxFn(bagRoot, "metal", 11708535, -0.084, 0.247, 0, 0.032, 0.006, 0.012);
  for (let s = 0; s < 4; s++) {
    const c = 0.282 - 0.074 * s;
    rodFn(bagRoot, "metal", 9731937, [c, 0.254, -0.021], [c, 0.265, -0.018], 0.006, 5);
  }
}
function assembleCampArea(parentGroup, ctx, mats) {
  const bedGroup = groupAtPose(parentGroup, 4.059, 0, 3.56, -1.653);
  assembleCampBed(bedGroup, ctx, mats);
  ctx.block(4.059, 3.56, 1.173, 2.141, -1.653);
  assembleRadioCorner(parentGroup, ctx, mats);
  sneakerShoe(parentGroup, ctx, 3.378, 4.414, -1.396, 1);
  sneakerShoe(parentGroup, ctx, 3.468, 4.611, -1.946, -1);
  duffelBag(parentGroup, ctx);
  labeledBottle(parentGroup, ctx, mats, 3.063, 0, 2.253, 0.638);
  tinCan(parentGroup, ctx, mats, 3.148, 0, 2.081, 0.163, "fallen");
  paperTopBox(parentGroup, ctx, mats, 2.921, 0, 2.336, 0.327, 6, 0.053, 0.083, 0.024);
  litterPaperSheet(parentGroup, mats, 2.752, 0.001, 3.067, -0.656, 3, 0.278, 0.335, 0.014, (u, x) =>
    ephemeraAtlasTiles[3](0.07 + 0.9 * u, 0.231 + 0.76 * x),
  );
  tinCan(parentGroup, ctx, mats, 2.618, 0.003, 3.775, -2.14, "fallen");
  const rngFn = ctx.rng(41993);
  for (let u = 0; u < 5; u++) {
    const x = groupAtPose(parentGroup, 4.629 + rngFn() * 0.501, 2e-4, 2.084 + rngFn() * 0.445),
      l = 0.046 + rngFn() * 0.128,
      a = ctx.mat("matte", u === 1 ? 9192244 : 12298375);
    latheProfileMesh(
      x,
      a,
      [
        [0.001, 0],
        [0.052, 0],
        [0.047, 0.008],
        [0.033, 0.013],
        [0.03, l - 0.011],
        [0.027, l],
        [0.014, l - 0.012],
        [0, l - 0.014],
      ],
      10,
    );
    ctx.rod(x, "matte", 3746080, [0, l - 0.017, 0], [0.006, l - 0.003, 0], 0.0016, 4);
    for (let n = 0; n < 4; n++) {
      const e = u + 1.6 * n,
        s = cos(e),
        c = sin(e),
        i = (0.17 + 0.69 * abs(sin(u + 3 * n))) * l;
      splineTubeMesh(
        x,
        a,
        [
          [0.022 * s, l - 0.003, 0.022 * c],
          [0.029 * s, l - 0.009, 0.029 * c],
          [0.031 * s, l - i, 0.031 * c],
        ],
        0.0036,
        5,
        false,
        4,
      );
      const p = cylinderAtPosition(x, a, 0.041 * s, 0.002, 0.04 * c, 0.022, 0.005, 8);
      p.scale.x = 0.5 + 0.4 * cos(2 * u + n);
    }
  }
  scatterFloorLitter(parentGroup, ctx, mats, 35751, [
    [4.873, 2.117, 0, 0.357, 74],
    [4.81, 4.928, 0, 0.383, 81],
    [3.037, 4.634, 0, 0.312, 41],
    [2.717, 2.563, 0, 0.405, 43],
    [3.377, 2.834, 0, 0.32, 43],
    [2.573, 3.737, 0, 0.283, 38],
  ]);
}
function assembleSquatScene(parentGroup, ctx) {
  const mats = {
      cloth: ctx.mat("squat-fabric", 16777215, {
        ...upholsteryTextureProps,
        roughness: 0.91,
        bump: 0.67,
      }),
      leather: ctx.mat("squat-hide", 15265009, {
        ...upholsteryTextureProps,
        roughness: 0.576,
        bump: 0.86,
      }),
      paper: ctx.mat("squat-printed", 16777215, {
        map: "/art/ephemera.webp",
        roughness: 0.779,
        side: 2,
      }),
      rug: ctx.mat("squat-rug", 16777215, {
        map: "/art/souvenir-rug.webp",
        roughness: 0.981,
        side: 2,
      }),
    },
    campGroup = groupAtPose(parentGroup),
    sittingRoomGroup = groupAtPose(parentGroup),
    schoolChairGroup = groupAtPose(parentGroup);
  campGroup.name = "The camp";
  sittingRoomGroup.name = "The sitting room";
  schoolChairGroup.name = "The school chair";
  assembleCampArea(campGroup, ctx, mats);
  assembleSittingRoom(sittingRoomGroup, ctx, mats);
  assembleSchoolChair(schoolChairGroup, ctx);
}
const VAULT_HALF_PI = Math.PI / 2,
  VAULT_TAU = Math.PI * 2,
  VAULT_ORIGIN_X = -4.5,
  vaultRoofHeightAt = (xPos) => 11.2 - 0.034 * xPos * xPos,
  vaultRoofSlopeAngle = (xPos) => Math.atan(-0.068 * xPos),
  vaultPointUnderRoof = (xPos, depthBelow, zPos) =>
    new Vector3(xPos, vaultRoofHeightAt(xPos) - depthBelow, zPos),
  vaultVec3 = (xPos, yPos, zPos) => new Vector3(xPos, yPos, zPos),
  VAULT_BAY_SPACING = 3.5,
  VAULT_GABLE_BAYS = [0, 3, -5],
  VAULT_SIDE_SKYLIGHT_BAYS = [-4, -3, -2, 1, 2, 3],
  VAULT_IRON_COLOR = 8231573,
  VAULT_PALE_CEILING_COLOR = 15459014,
  VAULT_RUST_COLOR = 8416601,
  VAULT_DARK_IRON_COLOR = 4604476,
  VAULT_CABLE_COLOR = 3749423;
function vaultGroupAt(parentGroup, posX = 0, posY = 0, posZ = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  parentGroup.add(group);
  return group;
}
class VaultQuadBatch {
  pos = [];
  col = [];
  uv = [];
  index = [];
  constructor(o) {
    this.material = o;
  }
  vertex(o, t, f, d, u = 1) {
    this.pos.push(o.x, o.y, o.z);
    this.col.push(d.r * u, d.g * u, d.b * u);
    this.uv.push(t, f);
  }
  quad(o, t, f, d, u, x = 0, l = 0, a = 1) {
    const n = this.pos.length / 3,
      e = new Color(u),
      s = o.distanceTo(t),
      c = o.distanceTo(d);
    this.vertex(o, x, l, e, a);
    this.vertex(t, x + s, l, e, a);
    this.vertex(f, x + s, l + c, e, a);
    this.vertex(d, x, l + c, e, a);
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  stud(o, t, f, d, u = 0.021, x = 11967351) {
    const l = this.pos.length / 3,
      a = new Color(x);
    this.vertex(vaultVec3(o, t, f + 0.88 * u * d), o, t, a);
    for (let n = 0; n < 6; n++) {
      const e = o + u * Math.cos((n * VAULT_TAU) / 6),
        s = t + u * Math.sin((n * VAULT_TAU) / 6);
      this.vertex(vaultVec3(e, s, f), e, s, a, 0.58);
      this.index.push(l, l + 1 + n, l + 1 + ((n + 1) % 6));
    }
  }
  finish(o, t = false) {
    if (!this.pos.length) return;
    const f = new BufferGeometry();
    for (const [u, x, l] of [
      ["position", this.pos, 3],
      ["color", this.col, 3],
      ["uv", this.uv, 2],
    ])
      f.setAttribute(u, new Float32BufferAttribute(x, l));
    f.setIndex(this.index);
    f.computeVertexNormals();
    const d = new Mesh(f, this.material);
    d.userData.noBake = t;
    o.add(d);
    return d;
  }
}
function sweepProfileAlongRoof(batch, zPos, profile, color, xStart = -10, xEnd = 10, stepCount = 40) {
  let prevRow,
    distanceAcc = 0;
  for (let n = 0; n <= stepCount; n++) {
    const xAt = xStart + ((xEnd - xStart) * n) / stepCount,
      currentRow = profile.map(([c, i]) => vaultPointUnderRoof(xAt, c, zPos + i));
    if (prevRow) {
      for (let c = 1; c < currentRow.length; c++)
        batch.quad(
          prevRow[c - 1],
          currentRow[c - 1],
          currentRow[c],
          prevRow[c],
          color,
          distanceAcc,
          c * 0.065 + zPos,
          c === 2 ? 0.77 : 1,
        );
      distanceAcc += prevRow[0].distanceTo(currentRow[0]);
    }
    prevRow = currentRow;
  }
}
function assembleVaultCeiling(parentGroup, ctx) {
  const rngFn = ctx.rng(1782),
    addCeilingTile = (d, u, x, l, a, n, e) => {
      const s = (d + u) * 0.5,
        c = ctx.box(parentGroup, a, n, s, vaultRoofHeightAt(s) + 0.145, (x + l) * 0.5, u - d, 0.29, l - x);
      c.geometry = c.geometry.clone();
      const { position: i, normal: p } = c.geometry.attributes;
      for (let b = 0; b < i.count; b++) {
        const h = i.getX(b) + s;
        i.setY(b, i.getY(b) + vaultRoofHeightAt(h) - vaultRoofHeightAt(s));
        if (Math.abs(p.getY(b)) > 0.99) {
          const m = p.getY(b),
            w = vaultRoofSlopeAngle(h);
          p.setXYZ(b, -m * Math.sin(w), m * Math.cos(w), 0);
        }
      }
      c.userData.chart = [3];
      c.userData.density = 14;
      c.userData.uvOffset = e;
    };
  for (let d = -5; d < 5; d++) {
    const u = d * VAULT_BAY_SPACING,
      x = u + VAULT_BAY_SPACING;
    for (const l of [-10, -7, -4, -1.5, 1.5, 4, 7]) {
      const a = l === -1.5 ? 1.5 : l === -4 ? -1.5 : l === 1.5 ? 4 : l + 3;
      if (l === -1.5 && VAULT_GABLE_BAYS.includes(d)) continue;
      const n = (d === -1 || d === -2) && l <= -7,
        e = n ? "damaged" : rngFn() < 0.18 ? "plaster" : "ceiling",
        s = n ? 12038038 : [15657442, 15067099, 13881282, 15655627][Math.floor(rngFn() * 4)],
        c = rngFn() * 4,
        i = rngFn() * 4;
      for (let p = l; p < a; p += 0.5) {
        if (!(
          (d === -1 && p >= -9.5 && p < -6.5) ||
          (VAULT_SIDE_SKYLIGHT_BAYS.includes(d) && p >= -9.5 && p < -8.5)
        ))
          addCeilingTile(p, p + 0.5, u, x, e, s, [c + p, i]);
      }
    }
  }
  for (const d of [-1, 1]) {
    ctx.box(parentGroup, "concrete", 11316380, d * 10.208, 7.94, 0, 0.444, 0.28, 35.86);
    for (let u = -10; u < 10; u++)
      addCeilingTile(
        u,
        u + 1,
        Math.min(17.5 * d, 17.92 * d),
        Math.max(17.5 * d, 17.92 * d),
        "ceiling",
        VAULT_PALE_CEILING_COLOR,
        [u, d],
      );
  }
}
function assembleVaultTrusses(parentGroup, ctx) {
  const ironBatch = new VaultQuadBatch(
      ctx.mat("iron", 16777215, {
        side: 2,
      }),
    ),
    rustBatch = new VaultQuadBatch(
      ctx.mat("rust", 16777215, {
        side: 2,
      }),
    ),
    paintBatch = new VaultQuadBatch(
      ctx.mat("paint", 16777215, {
        side: 2,
      }),
    ),
    rngFn = ctx.rng(64277);
  for (const x of [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]) {
    const l = Math.abs(x) === 5,
      a = l ? Math.sign(x) * 17.36 : x * VAULT_BAY_SPACING;
    sweepProfileAlongRoof(
      paintBatch,
      a,
      [
        [0, -0.205],
        [0.082, -0.205],
        [0.082, -0.153],
        [0.212, -0.133],
        [0.212, 0.133],
        [0.082, 0.153],
        [0.082, 0.205],
        [0, 0.205],
      ],
      14669766,
    );
    for (const e of [-1, 1])
      sweepProfileAlongRoof(
        ironBatch,
        a,
        [
          [0.089, 0.154 * e],
          [0.089, 0.175 * e],
          [0.062, 0.176 * e],
        ],
        VAULT_IRON_COLOR,
      );
    if (l) continue;
    const n = [9345671, 9213836, 8229772, 9803659][Math.floor(rngFn() * 4)];
    sweepProfileAlongRoof(
      ironBatch,
      a,
      [
        [0.222, -0.19],
        [0.201, -0.19],
        [0.201, 0.19],
        [0.229, 0.19],
        [0.229, 0.022],
        [0.304, 0.022],
        [0.304, 0.159],
        [0.329, 0.159],
        [0.329, -0.159],
        [0.304, -0.159],
        [0.304, -0.022],
        [0.225, -0.022],
        [0.222, -0.19],
      ],
      n,
    );
    sweepProfileAlongRoof(
      ironBatch,
      a,
      [
        [0.835, -0.156],
        [0.835, 0.156],
        [0.856, 0.156],
        [0.856, 0.022],
        [0.964, 0.022],
        [0.964, 0.179],
        [0.987, 0.179],
        [0.987, -0.179],
        [0.964, -0.179],
        [0.964, -0.022],
        [0.856, -0.022],
        [0.856, -0.156],
        [0.835, -0.156],
      ],
      n,
    );
    for (const e of [-1, 1]) {
      let p = function (m, w, g) {
        const y = w.clone().sub(m).normalize(),
          M = vaultVec3(-y.y, y.x, 0),
          z = m.clone().addScaledVector(M, 0.034),
          v = w.clone().addScaledVector(M, 0.034),
          A = m.clone().addScaledVector(M, -0.034),
          j = w.clone().addScaledVector(M, -0.034),
          S = rngFn() < 0.37 ? rustBatch : ironBatch;
        S.quad(z, v, j, A, g, m.x, m.y);
        S.quad(A, j, j.clone().setZ(s), A.clone().setZ(s), g, m.y, a, 0.75);
      };
      const s = a + e * 0.078,
        c = a + e * 0.121,
        i = a + e * 0.129,
        b = 32;
      for (let m = 0; m <= b; m++) {
        const w = -9.92 + (19.84 * m) / b,
          g = m % 2 === 0,
          y = g ? 0.284 : 0.883,
          M = g ? 1 : -1,
          z = vaultPointUnderRoof(w, y, c);
        if (m < b) {
          const j = vaultPointUnderRoof(w + 19.84 / b, g ? 0.883 : 0.284, c);
          p(z, j, rngFn() < 0.35 ? 10128247 : n);
          if (m < 4 || m >= b - 4)
            p(
              vaultPointUnderRoof(w, g ? 0.883 : 0.284, c - 0.014 * e),
              vaultPointUnderRoof(w + 19.84 / b, y, c - 0.014 * e),
              9008993,
            );
        }
        const v = rngFn() < 0.31 ? rustBatch : ironBatch,
          A = y + 0.157 * M;
        v.quad(
          vaultPointUnderRoof(w - 0.168, y - 0.022 * M, i),
          vaultPointUnderRoof(w + 0.168, y - 0.022 * M, i),
          vaultPointUnderRoof(w + 0.075, A, i),
          vaultPointUnderRoof(w - 0.075, A, i),
          11183507,
          w,
          a,
        );
        for (const j of [-0.091, 0.091])
          rustBatch.stud(w + j, vaultRoofHeightAt(w + j) - y - 0.075 * M, i, e, 0.024);
        ironBatch.stud(w, vaultRoofHeightAt(w) - y - 0.123 * M, i, e, 0.022);
      }
      const h = vaultGroupAt(parentGroup, 0, 10.545, a);
      for (let m = -3; m <= 3; m++) {
        const w = 0.98 - 0.115 * Math.abs(m);
        ctx.box(h, "iron", m % 2 ? VAULT_IRON_COLOR : 9939617, m * 0.09, 0.065, 0.148 * e, 0.083, w, 0.057);
        ctx.box(h, "rust", 13612166, m * 0.09, 0.16, 0.181 * e, 0.022, w * 0.57, 0.013);
      }
    }
    for (const e of [-1, 1]) {
      const s = e * 9.826;
      for (const [c, i, p, b, h, m] of [
        [6.752, 0.313, 0.324, 0.397, "paint", 12039591],
        [6.843, 0.487, 0.175, 0.458, "paint", 12696486],
        [6.948, 0.596, 0.059, 0.526, "rust", 11707023],
        [7.017, 0.451, 0.098, 0.439, "iron", n],
      ])
        ctx.box(parentGroup, h, m, e * (10 - i * 0.5), c, a, i, p, b);
      ctx.box(parentGroup, "iron", n, s, 7.343, a, 0.151, 0.616, 0.145);
      for (const c of [-1, 1]) {
        const i = a + c * 0.136;
        rustBatch.quad(
          vaultVec3(e * 9.929, 6.99, i),
          vaultVec3(e * 9.55, 7.095, i),
          vaultVec3(e * 9.69, 7.692, i),
          vaultVec3(e * 9.929, 7.624, i),
          12167316,
          s,
          a,
        );
        for (const p of [7.12, 7.29, 7.46, 7.59]) ironBatch.stud(s, p, i, c, 0.029);
      }
    }
  }
  for (const x of [-9.55, -7, -4, -1.5, 1.5, 4, 7, 9.55])
    for (let l = -5; l < 5; l++) {
      if (l === -1 && x === -7) continue;
      const a = (l + 0.5) * VAULT_BAY_SPACING,
        n = Math.abs(x) === 1.5 ? 0.163 : 0.084,
        e = ctx.box(
          parentGroup,
          "iron",
          10132619,
          x,
          vaultRoofHeightAt(x) - 0.047,
          a,
          n,
          0.103,
          VAULT_BAY_SPACING,
        );
      e.rotation.z = vaultRoofSlopeAngle(x);
      const s = ctx.box(
        parentGroup,
        "rust",
        10196095,
        x,
        vaultRoofHeightAt(x) - 0.096,
        a,
        n + 0.052,
        0.024,
        VAULT_BAY_SPACING,
      );
      s.rotation.z = vaultRoofSlopeAngle(x);
      for (const c of [-1, 1])
        ctx.box(
          parentGroup,
          "iron",
          6451558,
          x,
          vaultRoofHeightAt(x) - 0.09,
          a + c * 1.485,
          n + 0.083,
          0.059,
          0.089,
        ).rotation.z = vaultRoofSlopeAngle(x);
    }
  for (const x of [paintBatch, ironBatch, rustBatch]) x.finish(parentGroup);
}
function assembleSkylightPane(
  parentGroup,
  ctx,
  rngFn,
  startPoint,
  endPoint,
  zPos,
  colCount,
  rowCount,
  intactChance,
  hasPatch = false,
) {
  const spanVector = endPoint.clone().sub(startPoint),
    spanLength = spanVector.length(),
    bayDepth = VAULT_BAY_SPACING - 0.085,
    panelGroup = vaultGroupAt(
      parentGroup,
      (startPoint.x + endPoint.x) * 0.5,
      (startPoint.y + endPoint.y) * 0.5,
      zPos,
    );
  panelGroup.rotation.z = Math.atan2(spanVector.y, spanVector.x);
  const { box: boxFn, mat: matFn } = ctx,
    glassBatch = new VaultQuadBatch(
      matFn("paneRoof", 16777215, {
        map: "/art/roof-glass.webp",
        side: 2,
        transparent: true,
        depthWrite: false,
        roughness: 0.31,
      }),
    ),
    glintBatch = new VaultQuadBatch(
      matFn("glint", 16777215, {
        side: 2,
        roughness: 0.15,
      }),
    ),
    cellWidth = spanLength / colCount,
    cellDepth = bayDepth / rowCount;
  for (let M = 0; M <= colCount; M++) {
    const z = -spanLength * 0.5 + cellWidth * M,
      v = M === 0 || M === colCount;
    boxFn(panelGroup, "iron", v ? 7891545 : 5852736, z, 0, 0, v ? 0.073 : 0.032, v ? 0.137 : 0.081, bayDepth);
    boxFn(panelGroup, "rust", 12038039, z, -0.036, 0, v ? 0.092 : 0.057, 0.017, bayDepth);
  }
  for (let M = 0; M <= rowCount; M++) {
    const z = -bayDepth * 0.5 + M * cellDepth,
      v = M % 4 === 0;
    boxFn(panelGroup, "iron", 6050115, 0, -0.013, z, spanLength, v ? 0.115 : 0.064, v ? 0.056 : 0.032);
    boxFn(panelGroup, "rust", 10129271, 0, -0.046, z, spanLength, 0.017, v ? 0.092 : 0.047);
  }
  function addPaneCell(M, z, v, A, j) {
    const S = new Color(0.79 * A, 0.91 * A, 0.88 * A),
      D = v.map(([q, Y]) => new Vector2(q, Y)),
      P = ShapeUtils.triangulateShape(D, []),
      L = glassBatch.pos.length / 3,
      T = rngFn() * 0.45,
      X = rngFn() * 0.45;
    for (const { x: q, y: Y } of D)
      glassBatch.vertex(
        vaultVec3(M + q * cellWidth, 0.012, z + Y * cellDepth),
        T + q * 0.45,
        X + Y * 0.45,
        S,
      );
    for (const q of P) for (const Y of q) glassBatch.index.push(L + Y);
    if (j)
      for (let q = 2; q < v.length - 1; q++) {
        const [Y, V] = v[q],
          [I, C] = v[q + 1],
          $ = vaultVec3(M + Y * cellWidth, 0.012, z + V * cellDepth),
          B = vaultVec3(M + I * cellWidth, 0.012, z + C * cellDepth);
        glintBatch.quad($, B, B.clone().setY(0.007), $.clone().setY(0.007), VAULT_PALE_CEILING_COLOR);
      }
  }
  for (let M = 0; M < colCount; M++)
    for (let z = 0; z < rowCount; z++) {
      const v = -spanLength * 0.5 + cellWidth * M,
        A = -bayDepth * 0.5 + cellDepth * z;
      if (hasPatch && (z === 2 || z === 3 || z === 4) && M === 0) {
        const S = boxFn(
          panelGroup,
          "rust",
          10193528,
          v + cellWidth * 0.5,
          0.073,
          A + cellDepth * 0.5,
          cellWidth + 0.049,
          0.023,
          cellDepth + 0.075,
        );
        S.rotation.y = (rngFn() - 0.5) * 0.084;
        continue;
      }
      const j = 0.36 + rngFn() * 0.56;
      if (rngFn() > intactChance) {
        addPaneCell(
          v,
          A,
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          j,
          false,
        );
        continue;
      }
      if (!(rngFn() < 0.24))
        for (let S = 0; S < 2 && !(S && rngFn() < 0.46); S++) {
          const D = [
              [0, 0],
              [1, 0],
              [1, 0.074],
              [0.83, 0.116],
              [0.67, 0.077 + rngFn() * 0.21],
              [0.63, 0.096],
              [0.48, 0.08 + rngFn() * (S ? 0.24 : 0.58)],
              [0.315, 0.17],
              [0.15, 0.069],
              [0.06, 0.186],
              [0, 0.124],
            ],
            P = (M + 2 * z + S * 2) % 4;
          for (let L = 0; L < P; L++) for (const T of D) [T[0], T[1]] = [T[1], 1 - T[0]];
          addPaneCell(v, A, D, j, true);
        }
    }
  for (const M of [glassBatch, glintBatch]) {
    const z = M.finish(panelGroup, true);
    if (z) {
      z.userData.noShadow = true;
      z.renderOrder = 5;
    }
  }
}
function assembleSkylights(parentGroup, ctx) {
  const { box: boxFn, rod: rodFn } = ctx,
    rngFn = ctx.rng(96885);
  for (const u of VAULT_GABLE_BAYS) {
    const x = (u + 0.5) * VAULT_BAY_SPACING;
    for (const l of [-1, 1]) {
      const a = 1.5 * l;
      boxFn(parentGroup, "concrete", 11313031, a, 11.316, x, 0.204, 0.504, VAULT_BAY_SPACING);
      boxFn(parentGroup, "rust", 12234383, a, 11.541, x, 0.277, 0.068, VAULT_BAY_SPACING);
      boxFn(parentGroup, "iron", VAULT_DARK_IRON_COLOR, a, 11.161, x, 0.193, 0.038, VAULT_BAY_SPACING);
      boxFn(parentGroup, "concrete", 11841184, 0, 11.392, x + 1.714 * l, 3.011, 0.479, 0.106);
      assembleSkylightPane(
        parentGroup,
        ctx,
        rngFn,
        vaultVec3(a, 11.555, x),
        vaultVec3(0, 12.077, x),
        x,
        3,
        7,
        u === 0 ? 0.36 : 0.52,
        l === -1 && u === 3,
      );
      const n = new BufferGeometry();
      n.setAttribute(
        "position",
        new Float32BufferAttribute([-1.5, 11.52, 0, 1.5, 11.52, 0, 0, 12.103, 0], 3),
      );
      n.setAttribute("uv", new Float32BufferAttribute([0, 0, 3, 0, 1.5, 0.583], 2));
      n.computeVertexNormals();
      const e = new Mesh(
        n,
        ctx.mat("iron", 10261632, {
          side: 2,
        }),
      );
      e.position.z = x + 1.702 * l;
      parentGroup.add(e);
    }
    boxFn(parentGroup, "rust", 8613202, 0, 12.085, x, 0.129, 0.15, VAULT_BAY_SPACING);
    for (const l of [-0.54, 0.54])
      rodFn(
        parentGroup,
        "iron",
        VAULT_DARK_IRON_COLOR,
        [l, 11.177, x - 1.67],
        [l, 11.177, x + 1.67],
        0.023,
        8,
      );
    for (const l of [11.197, 11.598]) boxFn(parentGroup, "iron", 6643791, 0, l, x, 3.03, 0.047, 0.05);
    for (const l of [-1, 1])
      rodFn(parentGroup, "rust", 11772811, [l * 1.436, 11.171, x], [0, 12.07, x], 0.033, 8);
  }
  for (const u of VAULT_SIDE_SKYLIGHT_BAYS) {
    const x = (u + 0.5) * VAULT_BAY_SPACING;
    assembleSkylightPane(
      parentGroup,
      ctx,
      rngFn,
      vaultPointUnderRoof(-9.5, -0.177, x),
      vaultPointUnderRoof(-8.5, -0.177, x),
      x,
      2,
      8,
      [0.48, 0.37, 0.71, 0.62, 0.34, 0.58][VAULT_SIDE_SKYLIGHT_BAYS.indexOf(u)],
      u === 2 || u === -4,
    );
    for (const l of [-9.5, -8.5]) {
      boxFn(parentGroup, "iron", 8223336, l, vaultRoofHeightAt(l) + 0.082, x, 0.108, 0.27, VAULT_BAY_SPACING);
      boxFn(parentGroup, "rust", 9536102, l, vaultRoofHeightAt(l) - 0.038, x, 0.143, 0.05, VAULT_BAY_SPACING);
    }
  }
}
function vaultCableTube(
  parentGroup,
  ctx,
  pointList,
  tubeRadius,
  tubularSegments,
  color = VAULT_CABLE_COLOR,
  materialType = "matte",
  radialSegments = 5,
) {
  const curve = new CatmullRomCurve3(pointList),
    tubeGeometry = new TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, false),
    { uv: uvAttr } = tubeGeometry.attributes,
    curveLength = curve.getLength();
  for (let i = 0; i < uvAttr.count; i++)
    uvAttr.setXY(i, uvAttr.getX(i) * curveLength, uvAttr.getY(i) * VAULT_TAU * tubeRadius);
  const tubeMesh = new Mesh(tubeGeometry, ctx.mat(materialType, color));
  parentGroup.add(tubeMesh);
  return tubeMesh;
}
function assembleCeilingBreach(parentGroup, ctx) {
  const rngFn = ctx.rng(32924),
    damagedBatch = new VaultQuadBatch(
      ctx.mat("damaged", 16777215, {
        side: 2,
      }),
    ),
    concreteBatch = new VaultQuadBatch(
      ctx.mat("concrete", 16777215, {
        side: 2,
      }),
    ),
    rustBatch = new VaultQuadBatch(
      ctx.mat("rust", 16777215, {
        side: 2,
      }),
    ),
    rimPoints = [],
    innerPoints = [],
    lowerPoints = [];
  for (let n = 0; n < 4; n++)
    for (let e = 0; e < 24; e++) {
      const s = e / 24,
        c = -9.5 + [s, 1, 1 - s, 0][n] * 3,
        i = -3.5 + [0, s, 1, 1 - s][n] * 3.5;
      rimPoints.push(vaultPointUnderRoof(c, 0, i));
      const p =
          0.173 +
          0.074 * rngFn() +
          0.039 * Math.cos(19 * s + n) +
          0.109 * Math.cos(3.14 * s) ** 4 +
          0.036 * Math.cos(9 * s),
        b = c + (-8 - c) * p,
        h = i + (-1.75 - i) * p;
      innerPoints.push(vaultPointUnderRoof(b, rngFn() * 0.048, h));
      lowerPoints.push(
        vaultPointUnderRoof(b + rngFn() * 0.087 - 0.044, -0.172 - rngFn() * 0.116, h + rngFn() * 0.08 - 0.04),
      );
    }
  for (let n = 0; n < innerPoints.length; n++) {
    const e = (n + 1) % innerPoints.length,
      s = innerPoints[n],
      c = innerPoints[e],
      i = rimPoints[n],
      p = rimPoints[e];
    damagedBatch.quad(i, p, c, s, 12037514, i.x + i.z, i.y);
    concreteBatch.quad(s, c, lowerPoints[e], lowerPoints[n], 10654584, s.x, s.z);
    const b = s.clone().lerp(c, 0.31);
    b.x += rngFn() * 0.216 - 0.108;
    b.y -= 0.04 + rngFn() ** 4 * 0.297;
    const h = i.clone().lerp(s, 0.659),
      m = rngFn() < 0.2 ? rustBatch : concreteBatch;
    m.quad(s, h, c, b, 12627342, s.x, s.z);
    m.quad(b, c, lowerPoints[n], s, 12365714, s.z, s.x, 0.61);
  }
  for (let n = 0; n < 9; n++) {
    const e = rimPoints[72 + n * 2],
      s = rimPoints[48 + n * 2],
      c = vaultPointUnderRoof(-6.48, 0.01, e.z + rngFn() * 0.1);
    if (n === 5 || n === 4) {
      const i = vaultPointUnderRoof(-8.471 + rngFn() * 0.456, 0.109 + rngFn() * 0.016, e.z);
      vaultCableTube(
        parentGroup,
        ctx,
        [
          e,
          i,
          i.clone().add(vaultVec3(0.341, -0.16, 0.038)),
          i.clone().add(vaultVec3(0.251 + rngFn() * 0.314, -0.454 - rngFn() * 0.432, 0.093)),
        ],
        0.011,
        11,
        12823698,
        "rust",
      );
    } else
      vaultCableTube(
        parentGroup,
        ctx,
        [e, vaultPointUnderRoof(-8.06, 0.096 + rngFn() * 0.126, e.z), c],
        0.012,
        8,
        12888721,
        "rust",
      );
    if (n % 2 === 0) {
      const i = -1.945 - rngFn() * 0.715;
      vaultCableTube(
        parentGroup,
        ctx,
        [
          s,
          vaultPointUnderRoof(s.x, 0.096, -0.854),
          vaultPointUnderRoof(s.x, 0.154 + rngFn() * 0.226, i + 0.195),
          vaultPointUnderRoof(s.x + 0.21 * rngFn(), 0.261 + rngFn() * 0.457, i),
        ],
        0.014,
        14,
        12823698,
        "rust",
      );
    }
  }
  for (const n of [-1, 1])
    vaultCableTube(
      parentGroup,
      ctx,
      [
        vaultPointUnderRoof(-7 + n * 0.03, 0.04, -3.52),
        vaultPointUnderRoof(-7 + n * 0.03, 0.09, -2.547),
        vaultPointUnderRoof(-7.12 + n * 0.041, 0.31, -1.735),
        vaultPointUnderRoof(-7.31 + n * 0.056, 0.91, -1.286),
        vaultPointUnderRoof(-7.158 + n * 0.079, 1.31, -0.81),
      ],
      n > 0 ? 0.047 : 0.031,
      17,
      n > 0 ? 12630956 : 9337164,
      n > 0 ? "iron" : "rust",
    );
  for (const n of [damagedBatch, concreteBatch, rustBatch]) n.finish(parentGroup);
}
function vaultTorusAt(
  parentGroup,
  ctx,
  posX,
  posY,
  posZ,
  majorRadius,
  tubeRadius,
  materialType,
  color,
  tubularSegments = 14,
  radialSegments = 5,
) {
  const torusGeometry = new TorusGeometry(majorRadius, tubeRadius, radialSegments, tubularSegments),
    { uv: uvAttr } = torusGeometry.attributes;
  for (let p = 0; p < uvAttr.count; p++)
    uvAttr.setXY(p, uvAttr.getX(p) * VAULT_TAU * majorRadius, uvAttr.getY(p) * VAULT_TAU * tubeRadius);
  const torusMesh = new Mesh(torusGeometry, ctx.mat(materialType, color));
  torusMesh.position.set(posX, posY, posZ);
  parentGroup.add(torusMesh);
  return torusMesh;
}
function vaultLatheMesh(
  parentGroup,
  ctx,
  profile,
  materialType,
  color,
  segments = 24,
  phiLength = VAULT_TAU,
) {
  const latheGeometry = new LatheGeometry(
    profile.map(([s, c]) => new Vector2(s, c)),
    segments,
    0,
    phiLength,
  );
  latheGeometry.normalizeNormals();
  const { uv: uvAttr } = latheGeometry.attributes;
  let profileLength = 0;
  for (let s = 0; s < profile.length; s++) {
    if (s) {
      const c = profile[s],
        i = profile[s - 1];
      profileLength += Math.hypot(c[0] - i[0], c[1] - i[1]);
    }
    for (let c = 0; c <= segments; c++) {
      const i = s + c * profile.length;
      uvAttr.setXY(i, 0.113 + (c / segments) * phiLength * 0.23, 0.443 + profileLength);
    }
  }
  const latheMesh = new Mesh(
    latheGeometry,
    ctx.mat(materialType, color, {
      side: 2,
    }),
  );
  parentGroup.add(latheMesh);
  return latheMesh;
}
function hangingLampFixture(parentGroup, ctx, isDamaged, shadeColor) {
  const { rod: rodFn, box: boxFn } = ctx,
    lampRoot = vaultGroupAt(parentGroup, 0, -0.483, 0),
    sweepAngle = isDamaged ? VAULT_TAU * 0.784 : VAULT_TAU;
  vaultLatheMesh(
    lampRoot,
    ctx,
    [
      [0.377, 0.003],
      [0.369, 0.028],
      [0.291, 0.092],
      [0.16, 0.19],
      [0.119, 0.218],
      [0.098, 0.274],
      [0.093, 0.361],
      [0.042, 0.403],
    ],
    "iron",
    shadeColor,
    30,
    sweepAngle,
  );
  vaultLatheMesh(
    lampRoot,
    ctx,
    [
      [0.361, 0.005],
      [0.354, 0.022],
      [0.28, 0.086],
      [0.15, 0.187],
      [0.08, 0.21],
    ],
    "paint",
    12038039,
    28,
    sweepAngle,
  );
  vaultTorusAt(lampRoot, ctx, 0, 0.005, 0, 0.37, 0.017, "rust", 11707018, 28).rotation.x = VAULT_HALF_PI;
  rodFn(lampRoot, "rust", VAULT_RUST_COLOR, [0, 0.28, 0], [0, 0.346, 0], 0.118, 12);
  rodFn(lampRoot, "iron", 7697767, [0, 0.325, 0], [0, 0.411, 0], 0.088, 12);
  boxFn(lampRoot, "iron", VAULT_DARK_IRON_COLOR, 0, 0.407, 0, 0.124, 0.047, 0.124);
  vaultTorusAt(lampRoot, ctx, 0, 0.452, 0, 0.046, 0.012, "iron", 10784110, 10);
  const cageGroup = vaultGroupAt(lampRoot, 0, 0.096, 0);
  if (isDamaged) {
    cageGroup.rotation.z = 0.535;
    cageGroup.rotation.x = 0.248;
  } else
    vaultLatheMesh(
      cageGroup,
      ctx,
      [
        [0.009, -0.319],
        [0.056, -0.301],
        [0.104, -0.252],
        [0.119, -0.211],
        [0.123, -0.146],
        [0.115, -0.024],
        [0.072, 0.021],
      ],
      "plastic",
      11382168,
      16,
    );
  for (const [n, e] of [
    [-0.282, 0.104],
    [-0.103, 0.147],
    [-0.018, 0.143],
  ])
    vaultTorusAt(cageGroup, ctx, 0, n, 0, e, 0.008, "iron", 6378055, 14, 4).rotation.x = VAULT_HALF_PI;
  for (let n = 0; n < 8; n++) {
    if (isDamaged && n % 3 === 0) continue;
    const e = (VAULT_TAU * n) / 8,
      s = (c, i) => vaultVec3(c * Math.sin(e), i, c * Math.cos(e));
    vaultCableTube(
      cageGroup,
      ctx,
      [
        s(0.125, 0.043),
        s(0.152, -0.075),
        s(0.144, -0.205),
        s(0.097, -0.293),
        s(isDamaged && n === 5 ? 0.21 : 0.018, isDamaged && n === 5 ? -0.417 : -0.344),
      ],
      0.006,
      7,
      VAULT_DARK_IRON_COLOR,
      "iron",
      4,
    );
  }
  rodFn(cageGroup, "rust", VAULT_RUST_COLOR, [0, 0.017, 0], [0, 0.082, 0], 0.129, 12);
  if (isDamaged) {
    vaultCableTube(
      cageGroup,
      ctx,
      [
        vaultVec3(0, 0.01, 0),
        vaultVec3(0.023, -0.219, 0),
        vaultVec3(0.094, -0.397, 0),
        vaultVec3(0.057, -0.624, 0.067),
      ],
      0.009,
      11,
    );
    rodFn(cageGroup, "plastic", 5656384, [0.057, -0.62, 0.067], [0.052, -0.711, 0.091], 0.042, 8);
  } else rodFn(cageGroup, "rust", VAULT_RUST_COLOR, [0, -0.327, 0], [0, -0.353, 0], 0.049, 10);
}
function sagCableSpan(
  parentGroup,
  ctx,
  startPoint,
  endPoint,
  sagDepth,
  tubeRadius = 0.013,
  color = VAULT_CABLE_COLOR,
  tubularSegments = 19,
  zSag = 0,
) {
  const pathPoints = [];
  for (let e = 0; e <= 6; e++) {
    const fracT = e / 6,
      pathPoint = startPoint.clone().lerp(endPoint, fracT),
      parabola = 4 * fracT * (1 - fracT);
    pathPoint.y -= parabola * sagDepth;
    pathPoint.z += parabola * zSag;
    pathPoints.push(pathPoint);
  }
  vaultCableTube(parentGroup, ctx, pathPoints, tubeRadius, tubularSegments, color);
}
function assembleHangingLamps(parentGroup, ctx) {
  const { box: boxFn, rod: rodFn } = ctx,
    lampSpecs = [
      [-2.17, -3, 1.54, 0.034, false, false],
      [-2.15, -1, 2.18, -0.116, false, true],
      [-2.18, 1, 2.61, 0.419, true, true],
      [-2.14, 3, 1.633, -0.053, false, false],
      [-6.75, -2, 1.24, -0.091, false, false],
      [-6.72, 2, 1.59, 0.216, true, false],
      [2.78, -2, 1.42, 0.033, false, false],
      [2.78, 2, 1.27, -0.052, false, false],
    ];
  for (const [l, a, n, e, s, c] of lampSpecs) {
    const i = vaultGroupAt(parentGroup, l, vaultRoofHeightAt(l) - 0.972, a * VAULT_BAY_SPACING);
    boxFn(i, "rust", 13745841, 0, -0.035, 0, 0.324, 0.071, 0.353);
    rodFn(i, "iron", 7234387, [0, -0.053, 0], [0, -0.148, 0], 0.081, 9);
    if (c) {
      const h = Math.floor(n / 0.073);
      for (let m = 0; m < h; m++) {
        const w = (m + 0.5) / h,
          g = vaultTorusAt(
            i,
            ctx,
            0,
            -0.119 - w * (n - 0.119),
            0,
            0.025,
            0.006,
            "iron",
            VAULT_RUST_COLOR,
            8,
            4,
          );
        g.rotation.y = 0.27 + VAULT_HALF_PI * (m % 2) + w * 0.82;
        g.scale.y = (n - 0.119) / h / 0.039;
      }
    } else {
      rodFn(i, "iron", 7692622, [0, -0.11, 0], [0, -n, 0], 0.021, 8);
      for (const h of [-0.176, -n + 0.057])
        rodFn(i, "rust", 11246987, [0, h + 0.045, 0], [0, h - 0.045, 0], 0.038, 6);
    }
    const p = vaultGroupAt(i, 0, -n, 0);
    p.rotation.set(e * 0.69, a * 0.416, e);
    hangingLampFixture(p, ctx, s, a % 2 ? 11122860 : 7701371);
    const b = a % 2 === 0 ? 0.146 : -0.167;
    vaultCableTube(
      i,
      ctx,
      [
        vaultVec3(0.114, -0.065, 0.038),
        vaultVec3(0.091, -0.342, 0.017),
        vaultVec3(b, -n * 0.566, 0.097),
        vaultVec3(b * 0.71, -n + 0.184, -0.124),
        vaultVec3(0.01, -n - 0.127, 0),
      ],
      0.011,
      18,
    );
  }
  for (const l of [-3, -1, 1]) {
    const a = vaultPointUnderRoof(-2.145, 1.008, l * VAULT_BAY_SPACING),
      n = vaultPointUnderRoof(-2.145, 1.009, (l + 2) * VAULT_BAY_SPACING);
    sagCableSpan(parentGroup, ctx, a, n, l === -1 ? 1.95 : 0.916, 0.015, VAULT_CABLE_COLOR, 28, 0.014);
    if (l === -1) sagCableSpan(parentGroup, ctx, a, n, 1.57, 0.009, 7755844, 24, 0.02);
  }
  for (const l of [-2, 2]) {
    sagCableSpan(
      parentGroup,
      ctx,
      vaultPointUnderRoof(-6.738, 0.997, l * VAULT_BAY_SPACING),
      vaultPointUnderRoof(-2.165, 1.008, (l + 1) * VAULT_BAY_SPACING),
      l < 0 ? 0.95 : 1.76,
      0.013,
      VAULT_DARK_IRON_COLOR,
      23,
      0.128,
    );
    sagCableSpan(
      parentGroup,
      ctx,
      vaultPointUnderRoof(2.78, 1.012, l * VAULT_BAY_SPACING),
      vaultPointUnderRoof(-2.165, 0.991, (l - 1) * VAULT_BAY_SPACING),
      0.79,
      0.019,
      VAULT_CABLE_COLOR,
      23,
      -0.131,
    );
  }
  const spanLampGroup = vaultGroupAt(parentGroup, -2.15, vaultRoofHeightAt(-2.15) - 0.99, -VAULT_BAY_SPACING);
  vaultCableTube(
    spanLampGroup,
    ctx,
    [
      vaultVec3(0.1, 0, 0),
      vaultVec3(-0.124, -1.085, 0.015),
      vaultVec3(-0.287, -2.44, -0.088),
      vaultVec3(-0.506, -3.152, -0.154),
      vaultVec3(-0.422, -3.751, -0.086),
      vaultVec3(-0.457, -3.947, -0.143),
    ],
    0.015,
    23,
  );
  for (const l of [-1, 1])
    rodFn(
      spanLampGroup,
      "plastic",
      l < 0 ? 8213050 : 7366230,
      [-0.457, -3.934, -0.143],
      [-0.47 + 0.042 * l, -4.119 + 0.053 * l, -0.141],
      0.005,
      5,
    );
  const sideLampGroup = vaultGroupAt(parentGroup, 2.67, vaultRoofHeightAt(2.67) - 0.965, 0);
  boxFn(sideLampGroup, "rust", 11313031, 0, -0.048, 0, 0.333, 0.125, 0.211);
  vaultCableTube(
    sideLampGroup,
    ctx,
    [
      vaultVec3(0, -0.077, 0),
      vaultVec3(0.11, -1.27, 0.1),
      vaultVec3(0.437, -2.38, 0.25),
      vaultVec3(0.289, -2.993, 0.574),
      vaultVec3(-0.174, -3.041, 0.46),
      vaultVec3(-0.544, -2.461, 0.364),
      vaultVec3(-0.268, -1.641, 0.084),
      vaultVec3(-0.111, -0.077, 0),
    ],
    0.014,
    32,
  );
  vaultCableTube(
    sideLampGroup,
    ctx,
    [
      vaultVec3(0.06, -0.082, 0.011),
      vaultVec3(0.348, -0.53, 0.036),
      vaultVec3(0.239, -1.47, 0.085),
      vaultVec3(0.574, -2.021, 0.18),
      vaultVec3(0.477, -2.824, 0.147),
      vaultVec3(0.688, -3.469, 0.259),
    ],
    0.011,
    21,
    6835508,
  );
}
function assembleBuntingFlags(parentGroup, ctx) {
  const rngFn = ctx.rng(917462),
    flagBatch = new VaultQuadBatch(
      ctx.mat("fabric", 16777215, {
        side: 2,
      }),
    ),
    palette = [11814962, 12627322, 3434616, 13748130];
  for (const sideSign of [-1, 1]) {
    const zPos = sideSign * 7,
      anchorStartX = -9.676,
      anchorEndX = 5.68,
      startY = sideSign === 1 ? 4.719 : 4.335,
      sagDepth = sideSign === 1 ? 1.087 : 1.419,
      ropePointAt = (i) => {
        const p = i * (1 - i) * 4;
        return vaultVec3(
          anchorStartX + (anchorEndX - anchorStartX) * i,
          startY + (4.82 - startY) * i - sagDepth * p,
          zPos + sideSign * p * 0.16,
        );
      };
    ctx.box(parentGroup, "rust", 11771008, anchorStartX - 0.097, startY, zPos, 0.13, 0.239, 0.159);
    vaultTorusAt(parentGroup, ctx, anchorStartX, startY, zPos, 0.067, 0.013, "iron", VAULT_RUST_COLOR);
    const ropePoints = Array.from(
      {
        length: 19,
      },
      (i, p) => ropePointAt(p / 18),
    );
    vaultCableTube(parentGroup, ctx, ropePoints, 0.0125, 60, 7167816, "fabric", 6);
    for (const i of [0, 0.996]) {
      const p = ropePointAt(i);
      for (let b = 0; b < 4; b++)
        vaultTorusAt(
          parentGroup,
          ctx,
          p.x + b * 0.014,
          p.y,
          p.z,
          0.022,
          0.009,
          "fabric",
          9863787,
          8,
          4,
        ).rotation.y = VAULT_HALF_PI;
    }
    for (let i = 0; i < 30; i++) {
      if (
        sideSign === 1
          ? [2, 6, 9, 13, 14, 15, 16, 19, 21, 25, 26].includes(i)
          : [1, 2, 3, 5, 11, 15, 17, 22, 23, 24, 28].includes(i)
      )
        continue;
      const p = 0.046 + i * 0.03095,
        b = 0.0254 + rngFn() * 0.0016,
        h = rngFn() < 0.46,
        m = (0.54 + rngFn() * 0.116) * (h ? 0.43 + rngFn() * 0.45 : 1),
        w = rngFn() * VAULT_TAU,
        g = (rngFn() - 0.34) * 0.23,
        y = new Color(palette[(i + (sideSign === 1 ? 0 : 1)) % 4]),
        M = 12,
        z = 8,
        v = Array.from(
          {
            length: z + 1,
          },
          () => (h ? rngFn() * 0.162 : 0),
        ),
        A = flagBatch.pos.length / 3;
      for (let j = 0; j <= M; j++)
        for (let S = 0; S <= z; S++) {
          const D = S / z,
            P = j / M,
            L = p + b * (0.5 + (D - 0.5) * (1 - P * (h ? 0.68 : 0.985))),
            T = ropePointAt(L),
            X = P * m,
            q = Math.sin(D * 11 + w - P * 2.35),
            Y = v[S] * P ** 2;
          T.x += P * X * 0.127 * Math.cos(w) + 0.013 * q * P;
          T.y -= X + 0.007 - Y;
          T.z += P * P * g + 0.034 * q * Math.min(1, P * 4) * (1 - P * 0.63);
          const V = (0.73 + 0.213 * rngFn()) * (S === 0 || S === z ? 0.65 : 1),
            I = j === 0 ? new Color(11838081) : y;
          flagBatch.vertex(T, D * (1 - 0.82 * P) * 0.746, P * 0.846, I, V);
          if (S === z || j === M || (h && j >= M - 4 && S === 4)) continue;
          const C = A + j * (z + 1) + S,
            $ = C + z + 1;
          flagBatch.index.push(C, C + 1, $, $, C + 1, $ + 1);
        }
      if (h) {
        const j = ropePointAt(p);
        vaultCableTube(
          parentGroup,
          ctx,
          [
            j,
            j.clone().add(vaultVec3(0.069, -0.182, 0.041)),
            j.clone().add(vaultVec3(0.124, -m - 0.012, 0.067)),
            j.clone().add(vaultVec3(0.113, -m - 0.181, 0.051)),
          ],
          0.005,
          9,
          9992294,
          "fabric",
          4,
        );
      }
    }
  }
  flagBatch.finish(parentGroup);
}
function assemblePipeRuns(parentGroup, ctx) {
  const { box: boxFn, rod: rodFn } = ctx;
  for (const [d, u, x, l] of [
    [8.28, 7.575, 0.073, 12627342],
    [8.52, 7.638, 0.048, 11179388],
  ]) {
    rodFn(parentGroup, "iron", l, [d, u, -17.535], [d, u, 17.535], x, 15);
    for (const a of [-17.405, -13.477, -9.097, -4.25, 0.618, 5.551, 10.994, 14.68, 17.405]) {
      const n = vaultGroupAt(parentGroup, d, u, a - (x > 0.06 || Math.abs(a) > 17 ? 0 : 0.375));
      rodFn(n, "rust", 12035469, [0, 0, -0.091], [0, 0, 0.091], x + 0.011, 14);
      rodFn(n, "iron", VAULT_DARK_IRON_COLOR, [0, 0, -0.009], [0, 0, 0.009], x * 1.5, 16);
      for (const e of [-1, 1]) rodFn(n, "iron", 8940377, [0, 0, 0.007 * e], [0, 0, 0.028 * e], x * 1.54, 16);
      for (let e = 0; e < 6; e++) {
        const s = (VAULT_TAU * e) / 6 + 1.348,
          c = Math.cos(s) * x * 1.284,
          i = Math.sin(s) * x * 1.284;
        rodFn(n, "metal", 6968382, [c, i, -0.04], [c, i, 0.04], x * 0.133, 6);
      }
    }
  }
  for (const d of [-14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14]) {
    boxFn(parentGroup, "rust", 13347972, 8.395, 7.478, d, 0.63, 0.041, 0.065);
    boxFn(parentGroup, "iron", VAULT_RUST_COLOR, 8.52, 7.555, d, 0.06, 0.113, 0.048);
    for (const u of [8.14, 8.655]) {
      rodFn(
        parentGroup,
        "iron",
        VAULT_RUST_COLOR,
        [u, 7.409, d],
        [u, vaultRoofHeightAt(u) - 0.91, d],
        0.011,
        7,
      );
      rodFn(parentGroup, "metal", VAULT_DARK_IRON_COLOR, [u, 7.434, d], [u, 7.467, d], 0.026, 6);
      boxFn(
        parentGroup,
        "rust",
        10784110,
        u,
        vaultRoofHeightAt(u) - 0.99,
        d,
        0.149,
        0.046,
        0.159,
      ).rotation.z = vaultRoofSlopeAngle(u);
    }
  }
  for (const d of [8.04, -11.27]) {
    const u = vaultGroupAt(parentGroup, 8.28, 7.575, d);
    u.rotation.z = -0.49;
    rodFn(u, "iron", 9008993, [0, 0, -0.151], [0, 0, 0.151], 0.103, 15);
    rodFn(u, "rust", 13611416, [0, -0.024, 0], [0, -0.173, 0], 0.07, 12);
    rodFn(u, "iron", 7954498, [0, -0.143, 0], [0, -0.191, 0], 0.108, 12);
    rodFn(u, "metal", 10122049, [0, -0.17, 0], [0, -0.353, 0], 0.022, 8);
    rodFn(u, "rust", 13020040, [0, -0.296, 0], [0, -0.355, 0], 0.047, 6);
    vaultTorusAt(u, ctx, 0, -0.326, 0, 0.186, 0.018, "iron", 10041638, 22).rotation.x = VAULT_HALF_PI;
    for (let x = 0; x < 5; x++) {
      const l = (x * VAULT_TAU) / 5 + 0.9;
      rodFn(
        u,
        "iron",
        10045490,
        [0, -0.314, 0],
        [0.186 * Math.sin(l), -0.326, 0.186 * Math.cos(l)],
        0.013,
        5,
      );
    }
  }
  for (const [d, u] of [
    [-17.509, -3.191],
    [0.192, 17.509],
  ])
    for (const [x, l, a] of [
      [-9.418, 0.043, 7.148],
      [-9.613, 0.022, 7.106],
    ]) {
      rodFn(parentGroup, "iron", 8877921, [x, a, d], [x, a, u], l, 10);
      for (const n of [d + 0.069, u - 0.069])
        rodFn(parentGroup, "rust", 11707018, [x, a, n - 0.061], [x, a, n + 0.061], l * 1.35, 12);
    }
  for (const d of [-4, -3, -2, -1, 1, 2, 3, 4]) {
    const u = d * VAULT_BAY_SPACING;
    boxFn(parentGroup, "rust", 11509383, -9.568, 7.066, u, 0.611, 0.041, 0.052);
    rodFn(parentGroup, "iron", 8942421, [-9.794, 6.852, u], [-9.3, 7.07, u], 0.019, 7);
    for (const x of [-9.418, -9.613])
      rodFn(parentGroup, "iron", 7758675, [x, 7.141, u - 0.041], [x, 7.141, u + 0.041], 0.059, 9);
  }
  for (const d of [-4, -2, 2, 3])
    for (const u of [-1, 1]) {
      const x = vaultPointUnderRoof(u * 3.97, 0.25, d * VAULT_BAY_SPACING),
        l = vaultPointUnderRoof(u * 7.044, 0.25, (d + 1) * VAULT_BAY_SPACING),
        a = vaultPointUnderRoof(u * 7.044, 0.274, d * VAULT_BAY_SPACING),
        n = vaultPointUnderRoof(u * 3.97, 0.274, (d + 1) * VAULT_BAY_SPACING);
      for (const [e, s] of [
        [x, l],
        [a, n],
      ]) {
        rodFn(parentGroup, "rust", 9208174, e.toArray(), s.toArray(), 0.012, 5);
        rodFn(
          parentGroup,
          "iron",
          VAULT_RUST_COLOR,
          e.clone().lerp(s, 0.146).toArray(),
          e.clone().lerp(s, 0.191).toArray(),
          0.023,
          7,
        );
      }
    }
}
function assembleHangingFoliage(parentGroup, ctx) {
  const rngFn = ctx.rng(444081),
    leafBatch = new VaultQuadBatch(
      ctx.mat("yardLeaf", 16777215, {
        map: "/env/yard/leaves.webp",
        roughness: 0.88,
        alphaTest: 0.315,
        side: 2,
      }),
    ),
    addLeafCard = (u, x, l, a, n, e, s) => {
      const c = vaultVec3(Math.sin(a), 0, Math.cos(a)),
        i = vaultVec3(Math.cos(a), 0, -Math.sin(a)),
        p = e ? 4 : 749,
        b = e ? 717 : 1533,
        h = 2534,
        m = 3063,
        w = new Color(e ? 12633746 : 13347958),
        g = 4;
      for (let y = 0; y <= g; y++) {
        const M = y / g,
          z = leafBatch.pos.length / 3;
        for (let v = 0; v <= g; v++) {
          const A = v / g,
            j = A - 0.5,
            S = u.clone().addScaledVector(c, (M * M * 0.17 + 0.06 * Math.sin(5.42 * M)) * x);
          S.addScaledVector(i, l * j + 0.13 * x * M * n);
          S.addScaledVector(c, 0.436 * l * j * j + 0.058 * l * Math.sin(M * 7.48 + j * 5));
          S.y -= M * x;
          leafBatch.vertex(
            S,
            (p + (b - p) * (n > 0 ? A : 1 - A)) / 1536,
            1 - (h + (m - h) * M) / 3072,
            w,
            (0.66 + 0.37 * M) * s,
          );
          const D = z + v;
          if (y && v < g) leafBatch.index.push(D, D + 1, D - g - 1, D + 1, D - g, D - g - 1);
        }
      }
    };
  for (const [u, x, l, a, n, e] of [
    [-9.642, 7.033, 0.37, 0.45, 2.38, 8],
    [-9.4, 5.41, 0.3, 0.81, 1.14, 5],
    [-9.48, -6.576, 0.33, 0.36, 1.34, 4],
    [-8.55, -8.7, 0.26, 0.61, 0.86, 5],
    [-8.67, -12.843, 0.3, 0.54, 0.73, 3],
    [-9.537, -2.163, 0.226, 0.946, 2.741, 12],
    [-7.223, -2.823, 0.41, 0.42, 1.38, 6],
    [-8.558, -0.235, 0.613, 0.32, 0.88, 5],
  ])
    for (let s = 0; s < e; s++) {
      const c = u + (2 * rngFn() - 1) * l,
        i = x + (2 * rngFn() - 1) * a,
        p = n * (0.38 + rngFn() * 0.64),
        b = vaultPointUnderRoof(c, -0.162, i),
        h = rngFn() - 0.46,
        m = b.clone().add(vaultVec3(0.205 * h, -p, 0.47 * h)),
        w = b.clone().lerp(m, 0.354);
      w.x += 0.193;
      const g = w.clone().lerp(m, 0.614);
      g.z += 0.124;
      vaultCableTube(parentGroup, ctx, [b, w, g, m], 0.008 + rngFn() * 0.006, 11, 8414276, "wood", 4);
      for (const [y, M] of [b, w, g].entries()) {
        const z = (0.316 + rngFn() * 0.367) * p,
          v = Math.min(1.293, z * (0.8 + rngFn() * 0.666));
        addLeafCard(
          M,
          z,
          v,
          rngFn() * VAULT_TAU,
          rngFn() < 0.5 ? 1 : -1,
          rngFn() < 0.724,
          0.61 + rngFn() * 0.47,
        );
        if (y === 0 || rngFn() < 0.23)
          addLeafCard(M, z * 0.74, v * 0.923, rngFn() * VAULT_TAU, 1, true, 0.83);
      }
    }
  leafBatch.finish(parentGroup, true);
}
function assembleRoofStains(parentGroup, ctx) {
  const rngFn = ctx.rng(371816),
    leachBatch = new VaultQuadBatch(
      ctx.mat("roofLeach", 16777215, {
        map: "/art/roof-weather.webp",
        side: 2,
        roughness: 0.98,
        alphaTest: 0.018,
        transparent: true,
        opacity: 0.637,
        depthWrite: false,
      }),
    ),
    paintBatch = new VaultQuadBatch(
      ctx.mat("paint", 16777215, {
        side: 2,
      }),
    ),
    concreteBatch = new VaultQuadBatch(
      ctx.mat("concrete", 16777215, {
        side: 2,
      }),
    ),
    tintColor = new Color(16446428);
  function addLeachPatch(e, s, c, i, p) {
    const b = (p % 2) * 0.5,
      h = p < 2 ? 0.5 : 0,
      m = Math.max(2, Math.ceil(c / 0.29)),
      w = rngFn() > 0.5,
      g = rngFn() > 0.5,
      y = leachBatch.pos.length / 3,
      M = 0.006 + rngFn() * 0.008,
      z = (rngFn() - 0.5) * 0.396;
    for (let v = 0; v <= m; v++) {
      const A = v / m,
        j = e + (A - 0.5) * c;
      for (let D = 0; D <= 1; D++) {
        const P = s + (D - 0.5) * i + (A - 0.5) * z * i;
        leachBatch.vertex(
          vaultPointUnderRoof(j, M, P),
          b + 0.003 + 0.494 * (w ? A : 1 - A),
          h + 0.003 + 0.494 * (g ? D : 1 - D),
          tintColor,
        );
      }
      const S = y + v * 2;
      if (v) leachBatch.index.push(S - 2, S, S - 1, S - 1, S, S + 1);
    }
  }
  function addDebrisPile(e, s, c) {
    const i = c * (0.23 + rngFn() * 0.791),
      p = rngFn() * VAULT_TAU;
    function b(M, z, v) {
      return vaultPointUnderRoof(
        e + M * c * Math.cos(p) + z * i * Math.sin(p),
        v,
        s + M * c * Math.sin(p) - z * i * Math.cos(p),
      );
    }
    const h = b(-0.46, 0, 0.001),
      m = b(0.53, 0.04, 0.003);
    concreteBatch.quad(h, m, b(0.326, 0.92, 0.008), b(-0.42, 0.753, 0.008), 6968897, e, s);
    const w = rngFn() < 0.4 ? 12038039 : 10918789;
    let g = null;
    const y = 4 + Math.floor(rngFn() * 4);
    for (let M = 0; M <= y; M++) {
      const z = M / y,
        A = (0.647 + 0.31 * Math.sin(z * Math.PI)) * (0.59 + rngFn() * 0.68),
        j = [
          b(z - 0.5, 0.015 * (rngFn() - 0.5), -0.002),
          b((z - 0.5) * 0.956, A * 0.644, 0.013),
          b((z - 0.5) * 0.884 + 0.061 * rngFn(), A, 0.017 + c * (0.126 + 0.221 * rngFn())),
        ];
      if (g) {
        paintBatch.quad(g[0], j[0], j[1], g[1], w, e + c * z, s, 0.72);
        paintBatch.quad(g[1], j[1], j[2], g[2], w, e + c * z, s + i * 0.63, 0.86);
      }
      g = j;
    }
  }
  for (let e = -5; e < 5; e++) {
    const s = (e + 0.5) * VAULT_BAY_SPACING;
    for (const [c, i] of [
      [e === -1 ? -6.42 : VAULT_SIDE_SKYLIGHT_BAYS.includes(e) ? -8.44 : -9.94, -4.07],
      [-3.92, VAULT_GABLE_BAYS.includes(e) ? -1.6 : 1.391],
      [1.579, 6.918],
      [7.019, 9.97],
    ]) {
      if (rngFn() < 0.24 && c > -6) continue;
      const p = c < -6 || c > 6 ? 4 : 2;
      for (let b = 0; b < p; b++) {
        const h = rngFn() < 0.617,
          m = Math.min(i - c, h ? 0.18 + rngFn() * 0.964 : 0.863 + rngFn() * 1.778),
          w = h ? 0.818 + rngFn() * 2.29 : 0.28 + rngFn() * 0.948,
          g = rngFn() < 0.453 ? (rngFn() > 0.51 ? 0.01 : 0.99) : rngFn(),
          y = (i - c - m) * g + c + m * 0.5,
          M = s + (3.32 - w) * (rngFn() - 0.5),
          z = rngFn() < 0.126;
        addLeachPatch(y, M, m, w, z ? 2 : [0, 1, 3][Math.floor(rngFn() * 3)]);
        for (let v = 0; v < 5; v++)
          addDebrisPile(
            y + m * (rngFn() - 0.5) * 0.65,
            M + w * (rngFn() - 0.5) * 0.61,
            0.029 + rngFn() ** 2 * 0.141,
          );
        if (rngFn() < 0.3) {
          addLeachPatch(y + 0.086, M - 0.084, m * 0.422, w * 0.712, 0);
          addLeachPatch(y - 0.046, M + 0.076, m * 0.121, w * 0.966, 3);
        }
      }
    }
  }
  const leachMesh = leachBatch.finish(parentGroup, true);
  leachMesh.userData.noShadow = true;
  leachMesh.renderOrder = 2;
  paintBatch.finish(parentGroup);
  concreteBatch.finish(parentGroup);
}
function assembleRoofVault(parentGroup, ctx) {
  const vaultRoot = vaultGroupAt(parentGroup, VAULT_ORIGIN_X, 0, 0);
  vaultRoot.name = "Vault";
  for (const partFn of [
    assembleVaultCeiling,
    assembleVaultTrusses,
    assembleSkylights,
    assembleCeilingBreach,
    assembleHangingLamps,
    assembleBuntingFlags,
    assemblePipeRuns,
    assembleHangingFoliage,
    assembleRoofStains,
  ]) {
    const partGroup = vaultGroupAt(vaultRoot);
    partGroup.name = partFn.name;
    partFn(partGroup, ctx);
  }
}
const GALLERY_QUARTER_TURN = -PI / 2,
  GALLERY_DECK_Y = 4.62,
  GALLERY_BAY_PITCH = 3.5,
  GALLERY_IRON_COLOR = 7966084,
  GALLERY_GREY_COLOR = 7575181,
  GALLERY_PLASTER_COLOR = 14143417,
  GALLERY_RUST_COLOR = 11833693,
  galleryArrayToVector3 = (coords) => new Vector3(...coords);
function addGalleryAnchor(parentGroup, posX = 0, posY = 0, posZ = 0, yawAngle = 0) {
  const anchorGroup = new Group();
  anchorGroup.position.set(posX, posY, posZ);
  anchorGroup.rotation.set(0, yawAngle, 0, "YXZ");
  parentGroup.add(anchorGroup);
  return anchorGroup;
}
const GALLERY_ATLAS_REGIONS = {
  zigzag: ["faience", 0, 3 / 360, 1, 98 / 360],
  wave: ["faience", 0, 104 / 360, 1, 183 / 360],
  sun: ["faience", 0, 190 / 360, 1, 273 / 360],
  fret: ["faience", 0, 279 / 360, 1, 356 / 360],
  sage: ["bois", 0.008, 0.009, 0.237, 0.99],
  cream: ["bois", 0.257, 0.009, 0.492, 0.99],
  teal: ["bois", 0.511, 0.009, 0.739, 0.99],
  grey: ["bois", 0.758, 0.009, 0.994, 0.99],
  plaid: ["lin", 0.006, 0.007, 0.495, 0.493],
  terry: ["lin", 0.508, 0.007, 0.994, 0.493],
  ticking: ["lin", 0.006, 0.508, 0.493, 0.994],
  quilt: ["lin", 0.508, 0.509, 0.994, 0.993],
};
function createGalleryToolkit(kit, seed) {
  const rng = kit.rng(seed),
    randBetween = (p, b) => p + (b - p) * rng(),
    randPick = (p) => p[floor(rng() * p.length)],
    { box: addBox, block: addBlocker } = kit;
  function addRod(p, b, h, m, w, g, y) {
    const M = kit.rod(p, b, h, m, w, g, y);
    if (b === "wood") {
      M.geometry = M.geometry.clone();
      const z = M.geometry.attributes.uv;
      for (let v = 0; v < z.count; v++) z.setXY(v, z.getY(v), z.getX(v));
    }
    return M;
  }
  function addPlaced(p, b, h, m, w = 0, g = 0, y = 0, M = false) {
    const z = GALLERY_ATLAS_REGIONS[h];
    let v;
    if (z) {
      const [j, S, D, P, L] = z,
        T = b.attributes.uv;
      for (let X = 0; X < T.count; X++) T.setXY(X, S + T.getX(X) * (P - S), 1 - L + T.getY(X) * (L - D));
      v = kit.mat("gallery-" + j, m, {
        map: "/art/gallery-" + j + ".webp",
        roughness: j === "faience" ? 0.39 : j === "lin" ? 0.96 : 0.81,
        side: j === "lin" ? 2 : 0,
        normalMap: "/art/gallery-" + j + "-n.webp",
        bump: j === "faience" ? 0.69 : j === "lin" ? 0.48 : 0.73,
      });
    } else
      v = M
        ? kit.mat(h, m, {
            side: 2,
          })
        : kit.mat(h, m);
    const A = new Mesh(b, v);
    A.position.set(w, g, y);
    p.add(A);
    return A;
  }
  function addSlab(p, b, h, m, w, g, y, M, z, v) {
    if (!GALLERY_ATLAS_REGIONS[b]) return addBox(p, b, h, m, w, g, y, M, z);
    const A = new BoxGeometry(y, M, z);
    if (v) {
      const [j, S, D, P] = v,
        L = A.attributes.uv;
      for (let T = 0; T < L.count; T++) L.setXY(T, j + D * L.getX(T), S + P * L.getY(T));
    }
    return addPlaced(p, A, b, h, m, w, g);
  }
  function addBand(p, b, h, m, w, g, y) {
    const M = [],
      z = [],
      v = [];
    let A = 0;
    for (let S = 0; S < m.length; S++) {
      const [D, P] = m[S],
        L = m[max(0, S - 1)],
        T = m[min(m.length - 1, S + 1)],
        X = atan2(T[1] - L[1], T[0] - L[0]),
        q = -sin(X),
        Y = cos(X),
        V = w * 0.5,
        [I, C, $, B] =
          m[S].length > 2 ? [D, P, m[S][2], m[S][3]] : [D - q * V, P - Y * V, D + q * V, P + Y * V];
      if (S) A += hypot(D - L[0], P - L[1]);
      const Z = [
        [I, C, g + y / 2],
        [$, B, g + y / 2],
        [$, B, g - y / 2],
        [I, C, g - y / 2],
      ];
      for (let E = 0; E < 4; E++) {
        const F = Z[E],
          N = Z[(E + 1) % 4];
        M.push(...F, ...N);
        z.push(A, 0, A, hypot(F[0] - N[0], F[1] - N[1], F[2] - N[2]));
        if (S) {
          const W = M.length / 3 - 2;
          v.push(W - 8, W, W - 7, W, W + 1, W - 7);
        }
      }
    }
    const j = M.length / 3 - 8;
    v.push(0, 2, 4, 0, 4, 6, j, j + 4, j + 2, j, j + 6, j + 4);
    return addPlaced(p, createIndexedUvGeometry(M, z, v), b, h);
  }
  function addRibbon(p, b, h, m, w, g, y, M, z, v) {
    const A = addBox(p, b, h, (m + g) / 2, (w + y) / 2, M, hypot(g - m, y - w), z, v);
    A.rotation.z = atan2(y - w, g - m);
    return A;
  }
  function addTube(p, b, h, m, w, g, y = 5) {
    const M = new CatmullRomCurve3(m.map(galleryArrayToVector3)),
      z = new TubeGeometry(M, g, w, y, false),
      v = z.attributes.uv,
      A = M.getLength();
    for (let j = 0; j < v.count; j++) v.setXY(j, A * v.getX(j), 2 * PI * w * v.getY(j));
    return addPlaced(p, z, b, h);
  }
  function addFootprint(p, b, h, m, w) {
    p.updateWorldMatrix(true, false);
    const g = new Vector3(b, 0, h).applyMatrix4(p.matrixWorld),
      y = new Vector3(0, 0, 1).transformDirection(p.matrixWorld);
    addBlocker(g.x, g.z, m, w, atan2(y.x, y.z), 4.5, 9);
  }
  return {
    kit: kit,
    rand: rng,
    between: randBetween,
    pick: randPick,
    place: addPlaced,
    box: addBox,
    rod: addRod,
    slab: addSlab,
    ribbon: addRibbon,
    band: addBand,
    tube: addTube,
    block: addBlocker,
    footprint: addFootprint,
  };
}
function createIndexedUvGeometry(positions, uvs, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function setMeshUvChart(mesh, chartFaces = true, uvOffsetX = 0, uvOffsetY = 0) {
  mesh.userData.uvOffset = [uvOffsetX, uvOffsetY];
  mesh.userData.chart = chartFaces;
  return mesh;
}
function addGallerySlabAndPillars(parentGroup, toolkit) {
  const { box: addBox, block: addBlocker, between: randBetween } = toolkit,
    slabGroup = addGalleryAnchor(parentGroup);
  slabGroup.name = "Galerie · dalle";
  function addCeilingSlab(l, a, n, e) {
    const s = (l + a) * 0.5,
      c = (n + e) * 0.5,
      i = a - l,
      p = e - n;
    setMeshUvChart(addBox(slabGroup, "ceiling", 12038046, s, 4.435, c, i, 0.21, p), [0, 1, 3, 4, 5], l, n);
    setMeshUvChart(addBox(slabGroup, "floor", 12760994, s, 4.58, c, i, 0.08, p), [2], l, n);
  }
  addCeilingSlab(1.13, 3.5, -17.5, 17.5);
  addCeilingSlab(3.5, 5.5, -17.5, 8.5);
  addCeilingSlab(3.5, 5.5, 15.78, 17.5);
  addBox(slabGroup, "concrete", 11642764, 5.49, 4.475, 12.14, 0.02, 0.29, 7.28);
  for (const l of [1.617, 3.295]) {
    const a = l < 2 ? 0.031 : -0.031;
    addBox(slabGroup, "tile", 6125679, l, 4.62, 0, 0.048, 0.004, 34.998);
    addBox(slabGroup, "tile", 12559473, l + a, 4.62, 0, 0.009, 0.004, 34.998);
  }
  for (const l of [-17.406, -14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14, 17.406]) {
    const a = abs(l) > 17,
      n = addGalleryAnchor(slabGroup, 1.35, 0, l, GALLERY_QUARTER_TURN),
      e = a ? 0.188 : 0.44,
      s = setMeshUvChart(
        addBox(n, "damaged", 15985103, 0, 1.965, 0, e, 3.93, 0.44),
        [0, 1, 4, 5],
        randBetween(0, 3),
        0,
      );
    s.userData.pillar = true;
    s.userData.coating = 2;
    addBlocker(1.35, l, 0.464, e);
    for (const [c, i, p, b, h] of [
      [0.067, 0.134, 0.514, "concrete", 7959402],
      [0.257, 0.261, 0.47, "tile", 6388851],
      [0.402, 0.037, 0.482, "iron", 9209458],
      [0.434, 0.034, 0.455, "tile", GALLERY_PLASTER_COLOR],
      [3.051, 0.055, 0.468, "concrete", GALLERY_PLASTER_COLOR],
      [3.109, 0.061, 0.49, "tile", GALLERY_GREY_COLOR],
      [3.186, 0.097, 0.526, "plaster", GALLERY_PLASTER_COLOR],
      [3.269, 0.07, 0.599, "concrete", 12627342],
      [3.321, 0.037, 0.64, "paint", 12036742],
    ])
      addBox(n, b, h, 0, c, 0, a ? e : p, i, p);
    if (!a) {
      const c = addGalleryAnchor(slabGroup, 1.57, 0, l);
      toolkit.band(
        c,
        "plaster",
        13747368,
        [
          [0, 3.23, 0, 4.25],
          [0.16, 3.39, 0.16, 4.25],
          [0.57, 3.9, 0.57, 4.25],
          [0.94, 4.06, 0.94, 4.25],
        ],
        0,
        0,
        0.33,
      );
      const i = l > 8 ? 1.93 : 3.93;
      setMeshUvChart(addBox(c, "concrete", 11772811, i / 2, 4.198, 0, i, 0.264, 0.321), [3, 4, 5]);
    }
    addGalleryPillarDetails(n, toolkit, a);
  }
}
function addGalleryPillarDetails(pillarGroup, toolkit, isEndPillar) {
  const { box: addBox, footprint: addFootprint, rod: addRod } = toolkit,
    pillarWidth = isEndPillar ? 0.173 : 0.235;
  addFootprint(pillarGroup, 0, 0, isEndPillar ? pillarWidth : 0.352, 0.34);
  setMeshUvChart(
    addBox(pillarGroup, "paint", 10663073, 0, 6.854, 0, pillarWidth, 4.454, 0.204),
    [0, 1, 4, 5],
    toolkit.between(0, 1.8),
    0.04,
  );
  for (const l of [-1, 1]) {
    const a = l * (pillarWidth / 2 - 0.022);
    addBox(pillarGroup, "iron", 9411465, a, 6.841, 0.115, 0.039, 4.404, 0.031);
    addBox(pillarGroup, "iron", 7368538, a, 6.841, -0.115, 0.039, 4.404, 0.031);
    addBox(pillarGroup, "paint", 12040610, l * 0.033, 6.203, 0.109, 0.017, 2.526, 0.018);
  }
  for (const [l, a, n, e, s] of [
    [4.668, 0.089, 0.39, "concrete", 10656389],
    [4.795, 0.199, 0.31, "iron", GALLERY_IRON_COLOR],
    [4.923, 0.047, 0.341, "iron", 9601373],
    [4.979, 0.068, 0.298, "paint", 11315084],
    [6.921, 0.051, 0.28, "iron", GALLERY_GREY_COLOR],
    [7.012, 0.133, 0.322, "paint", 12762005],
    [7.112, 0.056, 0.4, "iron", GALLERY_RUST_COLOR],
    [7.183, 0.084, 0.473, "paint", 13878693],
    [8.942, 0.095, 0.35, "iron", GALLERY_IRON_COLOR],
    [9.037, 0.117, 0.42, "iron", 7956567],
  ])
    addBox(pillarGroup, e, s, 0, l, 0, isEndPillar ? pillarWidth : n, a, n);
  if (!isEndPillar)
    for (const l of [4.809, 6.995])
      for (const a of [-0.08, 0.08])
        addRod(pillarGroup, "rust", GALLERY_RUST_COLOR, [a, l, 0.141], [a, l, 0.171], 0.019, 6);
}
function addGalleryArchBay(archGroup, toolkit, isUpperTier, bayIndex) {
  const { box: addBox, band: addBand, slab: addSlab } = toolkit,
    archBaseY = isUpperTier ? 7.197 : 3.321,
    archRiseY = isUpperTier ? 1.196 : 0.763,
    archTopY = isUpperTier ? 8.843 : 4.329,
    archHalfWidth = isUpperTier ? 1.564 : 1.482,
    archThickness = isUpperTier ? 0.247 : 0.376,
    segmentCount = 26,
    archPoints = [];
  for (let w = 0; w <= segmentCount; w++) {
    const g = PI * (w / segmentCount - 0.5);
    archPoints.push([sin(g) * archHalfWidth, archBaseY + cos(g) * archRiseY]);
  }
  const archBandPoints = archPoints.map(([w, g]) => [w, g, w, archTopY]);
  addBand(
    archGroup,
    isUpperTier ? "paint" : "plaster",
    isUpperTier ? 12040865 : 14536115,
    archBandPoints,
    0,
    0,
    archThickness,
  );
  for (const w of [-1, 1]) {
    const g = (w * (archHalfWidth + 1.75)) / 2;
    addBox(
      archGroup,
      "plaster",
      GALLERY_PLASTER_COLOR,
      g,
      (archBaseY + archTopY) * 0.5,
      0,
      1.75 - archHalfWidth,
      archTopY - archBaseY,
      archThickness + 0.003,
    );
    const y = archBaseY + archRiseY * 0.68;
    for (let M = 0; M < 3; M++) {
      const z = y + M * 0.094;
      addBox(
        archGroup,
        "paint",
        M === 0 ? 13021320 : 10266769,
        w * (archHalfWidth - 0.113),
        z,
        archThickness / 2 + 0.011,
        0.36 + 0.11 * M,
        0.043,
        0.039,
      );
    }
  }
  const frontOffsetZ = archThickness / 2 + 0.007;
  addBand(archGroup, "iron", isUpperTier ? 5400665 : 6714211, archPoints, 0.089, frontOffsetZ, 0.053);
  const outerRimPoints = archPoints.map(([w, g]) => [w * 1.042, g + (g - archBaseY) * 0.092]);
  addBand(archGroup, "paint", 14075029, outerRimPoints, 0.034, frontOffsetZ, 0.041);
  addBand(archGroup, "iron", isUpperTier ? 6777174 : 7827546, archPoints, 0.071, -frontOffsetZ, 0.031);
  const archCrownY = archBaseY + archRiseY;
  for (const [w, g, y, M] of [
    [0.035, 0.112, 0.166, 0.081],
    [0.137, 0.157, 0.046, 0.094],
  ])
    addBox(archGroup, "concrete", 13942676, 0, archCrownY + w, archThickness / 2 + 0.026, g, y, M);
  if (isUpperTier) {
    for (const g of [-1, 1]) {
      const y = g * 1.38,
        M = 8.176;
      for (let z = -2; z <= 2; z++) {
        const v = z * 0.183;
        toolkit.ribbon(
          archGroup,
          "iron",
          10391141,
          y,
          M,
          y + 0.29 * sin(v),
          M + 0.29 * cos(v),
          0.148,
          0.019,
          0.02,
        );
      }
    }
    const w = 8.649;
    addBox(archGroup, "concrete", 10258790, 0, w, 0.145, 3.5, 0.367, 0.085);
    addSlab(archGroup, "sun", bayIndex === 7 ? 11973027 : 16379617, 0, w, 0.195, 3.485, 0.351, 0.019);
    addBox(archGroup, "iron", GALLERY_IRON_COLOR, 0, 8.854, 0, 3.498, 0.061, 0.45);
    return;
  }
  addBox(archGroup, "concrete", 10652021, 0, 4.386, 0.205, 3.499, 0.436, 0.115);
  addWaveTileWallWithDamage(toolkit, archGroup, bayIndex);
  addBox(archGroup, "paint", 10788995, 0, 4.173, 0.254, 3.498, 0.048, 0.086);
  addBox(archGroup, "iron", 6780265, 0, 4.13, 0.221, 3.498, 0.039, 0.118);
  addBox(archGroup, "concrete", 13482651, 0, 4.595, 0.257, 3.499, 0.069, 0.11);
  addBox(archGroup, "iron", 7169618, 0, 4.632, 0.205, 3.499, 0.019, 0.17);
}
function addGalleryBalustrade(parentGroup, toolkit, bayIndex) {
  const { box: addBox, band: addBand, rod: addRod, rand: randFn, between: randBetween } = toolkit,
    railFrame = addGalleryAnchor(parentGroup, 0, GALLERY_DECK_Y, 0.086),
    hasBrokenPanel = bayIndex === 4 || bayIndex === 8,
    railMaterial = bayIndex === 1 || bayIndex === 8 ? "rust" : "iron",
    railColor = bayIndex === 6 ? 6915194 : 6447186,
    railSpan = 3.274;
  addBox(railFrame, "concrete", 9931897, 0, 0.048, 0, 3.456, 0.09, 0.157);
  for (const [b, h, m] of [
    [0.147, 0.042, 0.044],
    [0.223, 0.022, 0.039],
    [0.968, 0.034, 0.049],
    [1.036, 0.022, 0.038],
  ])
    addBox(railFrame, railMaterial, railColor, 0, b, 0, railSpan, h, m);
  const handrailGroup = addGalleryAnchor(railFrame, 0, 1.091, 0);
  addBox(handrailGroup, "iron", 7955536, 0, -0.013, 0, railSpan, 0.034, 0.069);
  addRod(handrailGroup, "wood", 8216644, [-railSpan / 2, 0.006, 0], [railSpan / 2, 0.006, 0], 0.035, 9);
  const postSpacing = railSpan / 6;
  for (let b = 0; b <= 6; b++) {
    const h = (b - 3) * postSpacing,
      m = b % 3 === 0,
      w = m ? 0.039 : 0.024;
    addBox(railFrame, "iron", railColor, h, 0.586, 0, w, 0.99, w + 0.008);
    if (m) {
      for (const M of [0.123, 0.259, 0.917, 1.06])
        addBox(railFrame, railMaterial, railColor, h, M, 0, 0.068, 0.035, 0.064);
      for (const M of [0.18, 0.984])
        addRod(railFrame, "rust", GALLERY_RUST_COLOR, [h, M, 0.019], [h, M, 0.039], 0.017, 6);
    }
    if (b === 6) break;
    const g = h + postSpacing * 0.5,
      y = hasBrokenPanel && (bayIndex === 8 ? b === 2 : b === 4);
    if (!y) {
      addBox(railFrame, "iron", GALLERY_IRON_COLOR, g, 0.587, 0, 0.018, 0.911, 0.021);
      const M = addBox(railFrame, "rust", GALLERY_RUST_COLOR, g, 0.588, 0.006, 0.071, 0.071, 0.031);
      M.rotation.z = PI / 4;
    }
    for (const M of [-1, 1]) {
      if (y && M === 1) continue;
      const z = addGalleryAnchor(railFrame, g, 0, 0);
      z.scale.x = M;
      if (y) {
        z.position.set(g + 0.31, 0.106, 0.022);
        z.rotation.z = 0.415;
        z.rotation.x = -0.181;
      }
      const v = [
        [0.014, 0.257],
        [0.071, 0.248],
        [0.133, 0.268],
        [0.169, 0.307],
        [0.179, 0.361],
        [0.164, 0.409],
        [0.109, 0.471],
        [0.048, 0.538],
        [0.019, 0.586],
        [0.052, 0.651],
        [0.107, 0.712],
        [0.177, 0.778],
        [0.201, 0.846],
        [0.19, 0.904],
        [0.144, 0.938],
        [0.091, 0.936],
        [0.051, 0.91],
        [0.046, 0.863],
        [0.077, 0.835],
        [0.119, 0.843],
      ];
      for (let A = v.length - 2; A > 12; A--) {
        const [j, S] = v[A],
          [D, P] = v[A - 1],
          [L, T] = v[A + 1];
        v.splice(
          A,
          1,
          [0.78 * j + 0.22 * D, 0.78 * S + 0.22 * P],
          [0.78 * j + 0.22 * L, 0.78 * S + 0.22 * T],
        );
      }
      addBand(
        z,
        randFn() < 0.26 ? "rust" : railMaterial,
        randFn() < 0.22 ? 8810824 : railColor,
        v,
        0.018,
        0,
        0.029,
      );
      if (
        !y &&
        (toolkit.ribbon(z, "iron", GALLERY_IRON_COLOR, 0.017, 0.599, 0.267, 0.769, -0.004, 0.016, 0.027),
        toolkit.ribbon(z, "iron", GALLERY_IRON_COLOR, 0.021, 0.582, 0.266, 0.407, -0.003, 0.016, 0.026),
        bayIndex === 1 || bayIndex === 6 || bayIndex === 9)
      ) {
        const A = addBox(z, "rust", 12297093, 0.256, 0.173, 0.016, 0.036, randBetween(0.064, 0.171), 0.014);
        A.rotation.x = 0.033;
      }
    }
  }
}
function addGalleryStaircase(parentGroup, toolkit) {
  const { box: addBox, rod: addRod, ribbon: addRibbon, between: randBetween, slab: addSlab } = toolkit,
    stairGroup = addGalleryAnchor(parentGroup);
  stairGroup.name = "Escalier";
  const stepRise = GALLERY_DECK_Y / 26,
    stepDepth = 0.28,
    stairStartZ = 8.5,
    stairLengthZ = 15.78 - stairStartZ,
    heightAtZ = (h) => ((h - stairStartZ) * GALLERY_DECK_Y) / stairLengthZ,
    flightGroup = addGalleryAnchor(stairGroup, 4.49, 0, stairStartZ, GALLERY_QUARTER_TURN);
  addRibbon(
    flightGroup,
    "concrete",
    12166798,
    0,
    -0.112,
    stairLengthZ,
    GALLERY_DECK_Y - 0.112,
    0,
    0.205,
    1.963,
  );
  for (let h = 0; h < 26; h++) {
    const m = stairStartZ + stepDepth * (h + 0.5),
      w = (h + 1) * stepRise;
    setMeshUvChart(
      addBox(stairGroup, "concrete", 11709334, 4.49, w - 0.151, m, 1.972, 0.199, stepDepth),
      [5, 4, 0, 1],
      0.2 * h,
      0,
    );
    setMeshUvChart(
      addBox(stairGroup, "floor", 13616043, 4.49, w - 0.028, m - 0.013, 1.978, 0.056, 0.303),
      [2],
      0.54,
      h * stepDepth,
    );
    addBox(stairGroup, "iron", 9863268, 4.49, w - 0.021, m - 0.163, 1.975, 0.046, 0.017);
    for (const g of [0.099, 0.128]) addBox(stairGroup, "iron", 6313537, 4.49, w, m - g, 1.966, 0.003, 0.009);
    for (const g of [-1, 1])
      addBox(stairGroup, "tile", 5598053, 4.49 + g * 0.88, w + 0.001, m, 0.046, 0.005, 0.264);
    if (h === 2 || h === 5 || h === 11 || h === 22) {
      const g = addBox(
        stairGroup,
        "dirt",
        7431239,
        randBetween(3.78, 5.27),
        w - 0.019,
        m - 0.173,
        0.087,
        0.032,
        0.006,
      );
      g.rotation.z = randBetween(-0.14, 0.11);
    }
  }
  for (const h of [3.571, 5.391]) {
    const m = addGalleryAnchor(stairGroup, h, 0, stairStartZ, GALLERY_QUARTER_TURN),
      w = 0.114,
      g = stairLengthZ - 0.089,
      y = 1.032;
    addRibbon(m, "iron", 7497819, 0.01, -0.029, stairLengthZ - 0.02, GALLERY_DECK_Y - 0.045, 0, 0.279, 0.091);
    if (h < 4) {
      for (let v = 0; v <= 25; v++) {
        const A = (v + 0.5) * stepDepth,
          j = (v + 1) * stepRise,
          S = v % 5 === 0,
          D = S ? 0.044 : 0.022;
        addBox(m, "iron", GALLERY_IRON_COLOR, A, j + 0.443, 0, D, 0.962, D);
        if (S)
          for (const P of [0.036, 0.113, 0.898])
            addBox(m, "rust", 11311223, A, j + P, 0, 0.075, 0.039, 0.079);
      }
      for (const v of [0.239, 0.877])
        addRibbon(
          m,
          "iron",
          GALLERY_IRON_COLOR,
          w,
          0.074 + v,
          g,
          GALLERY_DECK_Y - 0.063 + v,
          0,
          0.032,
          0.033,
        );
    } else
      for (let v = 0; v < 6; v++) {
        const A = 0.14 + v * 1.4,
          j = heightAtZ(stairStartZ + A) + y;
        addRod(m, "rust", GALLERY_RUST_COLOR, [A, j - 0.107, -0.108], [A, j - 0.107, -0.067], 0.051, 8);
        addRod(m, "metal", 9206873, [A, j - 0.107, -0.093], [A, j - 0.107, 0], 0.014);
        addRod(m, "metal", 9206873, [A, j - 0.107, 0], [A, j, 0], 0.013);
      }
    const M = [w, 0.073 + y, 0],
      z = [g, GALLERY_DECK_Y - 0.052 + y, 0];
    addRod(m, "wood", 6965552, M, z, 0.037, 10);
    addRod(m, "iron", 7758672, [w, M[1] - 0.033, 0], [g, z[1] - 0.033, 0], 0.026);
    for (const v of [M, z]) {
      const [A, j, S] = v,
        D = A < 0.5 ? -1 : 1;
      toolkit.tube(
        m,
        "iron",
        6640187,
        [
          v,
          [A + D * 0.045, j + 0.011 * D, S],
          [A + 0.104 * D, j + 0.011 * D, S],
          [A + 0.17 * D, j - 0.013, S],
          [A + 0.16 * D, j - 0.102, S],
          [A + 0.092 * D, j - 0.118, S],
        ],
        0.031,
        9,
      );
    }
  }
  const addLandingRail = (h, m, w, g, y) => {
    const M = addGalleryAnchor(stairGroup, h, GALLERY_DECK_Y, m, w);
    for (const z of [0.104, 0.931]) addBox(M, "iron", GALLERY_IRON_COLOR, g / 2, z, 0, g, 0.034, 0.042);
    addRod(M, "wood", 8939076, [0, 1.053, 0], [g, 1.053, 0], 0.034, 9);
    for (let z = 0; z <= y; z++) {
      const v = (z * g) / y,
        A = z % 7 === 0 || z === y,
        j = A ? 0.049 : 0.019;
      addBox(M, "iron", GALLERY_IRON_COLOR, v, 0.52, 0, j, 1.041, j);
      if (A) for (const S of [0.047, 0.979]) addBox(M, "rust", 10453082, v, S, 0, 0.077, 0.064, 0.08);
      else {
        if (z % 2 === 0) addBox(M, "iron", 9467464, v, 0.659, 0.006, 0.065, 0.065, 0.034).rotation.z = PI / 4;
      }
    }
  };
  addLandingRail(3.425, 8.448, GALLERY_QUARTER_TURN, 7.351, 45);
  addLandingRail(3.461, 8.448, 0, 1.996, 13);
  toolkit.block(3.415, 12.113, 0.135, 7.39, 0, 4.5, 9);
  toolkit.block(4.451, 8.443, 2.09, 0.111, 0, 4.5, 9);
}
function addGalleryArcadesAndStair(galleryGroup, kit) {
  const toolkit = createGalleryToolkit(kit, 6553719);
  addGallerySlabAndPillars(galleryGroup, toolkit);
  const arcadesGroup = addGalleryAnchor(galleryGroup);
  arcadesGroup.name = "Arcades";
  for (let d = -5; d < 5; d++) {
    const u = addGalleryAnchor(arcadesGroup, 1.35, 0, (d + 0.5) * GALLERY_BAY_PITCH, GALLERY_QUARTER_TURN);
    addGalleryArchBay(u, toolkit, true, d + 5);
    addGalleryArchBay(u, toolkit, false, d + 5);
    addGalleryBalustrade(u, toolkit, d + 5);
  }
  for (const d of [-7, 7]) {
    const u = addGalleryAnchor(galleryGroup, 1.18, 4.82, d, GALLERY_QUARTER_TURN),
      ringMesh = toolkit.place(u, new TorusGeometry(0.041, 0.009, 5, 12), "rust", 13282174);
    ringMesh.rotation.y = PI / 2;
  }
  addGalleryStaircase(galleryGroup, toolkit);
}
function addCabinDoorPlank(
  toolkit,
  parentGroup,
  materialKey,
  color,
  posX,
  posZ,
  plankWidth,
  bottomY,
  topY,
  uvStartU,
  uvSpanU,
  warpAmount = 0,
) {
  const warpProfile = [
      [-0.5, 0],
      [-0.237, 0.118],
      [-0.216, -0.139],
      [-0.079, 0.163],
      [-0.026, 0.127],
      [0.018, 0.43],
      [0.064, 0.068],
      [0.322, 0.135],
      [0.351, 0.014],
      [0.5, 0.143],
    ],
    bandPoints = [];
  for (const [g, y] of warpProfile) {
    const M = plankWidth * g + posX,
      z = bottomY + (warpAmount > 0 ? (y + 0.15) * warpAmount * toolkit.between(0.61, 1.14) : 0);
    bandPoints.push([M, z, M, topY]);
  }
  if (warpAmount === 0)
    return toolkit.slab(
      parentGroup,
      materialKey,
      color,
      posX,
      (bottomY + topY) * 0.5,
      posZ,
      plankWidth,
      topY - bottomY,
      0.027,
      [uvStartU, 0.012, uvSpanU, 0.76],
    );
  const warpedBand = toolkit.band(parentGroup, materialKey, color, bandPoints, 0, posZ, 0.027),
    { uv: uvAttr, position: posAttr } = warpedBand.geometry.attributes,
    [atlasU0, atlasU1] = [GALLERY_ATLAS_REGIONS[materialKey][1], GALLERY_ATLAS_REGIONS[materialKey][3]];
  for (let g = 0; g < uvAttr.count; g++) {
    const y = posAttr.getX(g),
      M = posAttr.getY(g);
    uvAttr.setXY(
      g,
      atlasU0 + (atlasU1 - atlasU0) * (uvStartU + uvSpanU * ((y - posX) / plankWidth + 0.5)),
      0.014 + 0.751 * ((M - bottomY) / (topY - bottomY)),
    );
  }
  return warpedBand;
}
function addCabinNumberPlate(toolkit, parentGroup, cabinNumber, posX, posY, posZ, tilt) {
  const plateGroup = addGalleryAnchor(parentGroup, posX, posY, posZ);
  plateGroup.rotation.z = tilt;
  toolkit.box(plateGroup, "rust", 12034694, 0, 0, 0, 0.207, 0.133, 0.012);
  const planeGeo = new PlaneGeometry(0.198, 0.123),
    uvAttr = planeGeo.attributes.uv,
    numberIndex = cabinNumber - 24;
  for (let c = 0; c < uvAttr.count; c++)
    uvAttr.setXY(
      c,
      ((numberIndex % 4) + 0.011 + 0.978 * uvAttr.getX(c)) * 0.25,
      1 - (floor(numberIndex / 4) + 0.99 - 0.98 * uvAttr.getY(c)) * 0.25,
    );
  const numberMesh = new Mesh(
    planeGeo,
    toolkit.kit.mat("gallery-numeros", 15656919, {
      map: "/art/gallery-numeros.webp",
      roughness: 0.377,
    }),
  );
  numberMesh.position.z = 0.0065;
  plateGroup.add(numberMesh);
  for (const c of [-1, 1])
    toolkit.rod(plateGroup, "metal", 7562835, [c * 0.088, 0, 0.0055], [c * 0.088, 0, 0.011], 0.0058, 6);
}
function addCabinDoorLatch(toolkit, handleGroup, isDamaged) {
  const { box: addBox, rod: addRod } = toolkit;
  addBox(handleGroup, "rust", GALLERY_RUST_COLOR, 0, 0.043, 0, 0.067, 0.196, 0.011);
  for (const x of [-0.04, 0.126])
    addRod(handleGroup, "metal", 8481089, [0, x, 0.003], [0, x, 0.007], 0.005, 6);
  addRod(handleGroup, "metal", 6047794, [0, -0.007, 0.006], [0, -0.007, 0.011], 0.013);
  addBox(handleGroup, "matte", 2104341, 0, -0.012, 0.013, 0.004, 0.012, 0.002);
  addRod(handleGroup, "metal", 7889982, [0, 0.081, 0.006], [0, 0.081, 0.018], 0.024, 9);
  if (isDamaged) return;
  addRod(handleGroup, "metal", GALLERY_RUST_COLOR, [0, 0.081, 0.014], [0, 0.081, 0.069], 0.013, 8);
  const leverGroup = addGalleryAnchor(handleGroup, 0, 0.081, 0.061);
  leverGroup.rotation.z = toolkit.between(-0.036, 0.18);
  addRod(leverGroup, "metal", 10058054, [0.008, 0, 0], [-0.104, 0, 0], 0.0145);
  addRod(leverGroup, "wood", 9200449, [-0.021, 0, 0], [-0.097, 0, 0], 0.018);
}
function addCabinDoor(toolkit, parentGroup, cabinNumber, woodTone, woodColor, doorYaw, damageLevel) {
  const {
      box: addBox,
      slab: addSlab,
      between: randBetween,
      rod: addRod,
      rand: randFn,
      footprint: addFootprint,
    } = toolkit,
    doorPivot = addGalleryAnchor(parentGroup, -0.457, 0, 0.102, doorYaw),
    doorGroup = addGalleryAnchor(doorPivot, 0.904 * 0.5, 0, 0);
  addFootprint(doorGroup, 0, 0, 0.921, 0.089);
  const isBrokenDoor = cabinNumber === 26 || cabinNumber === 33;
  for (const y of [-1, 1]) {
    const M = isBrokenDoor && y === 1 ? "grey" : woodTone,
      z = 0.094 + randBetween(-0.011, 0.013),
      v = addSlab(doorGroup, M, woodColor, y * 0.401, 1.114, 0, 0.103, 2.214 - z - 0.064, 0.057, [
        randFn() * 0.649,
        0,
        0.237,
        1,
      ]);
    if (isBrokenDoor && y === 1) v.rotation.z = 0.013;
  }
  const trimColor = woodTone === "cream" ? 14929590 : 10730667,
    uvShift = randFn() * 0.23;
  for (let y = 0; y < 7; y++) {
    if ((cabinNumber === 26 && y === 3) || (cabinNumber === 33 && y === 0)) continue;
    const M = (y - 3) * 0.1,
      z = randFn() < 0.131,
      v = z ? "grey" : woodTone,
      A = 0.133 + randBetween(-0.009, 0.013) + (damageLevel > 0.5 ? randBetween(0, 0.154) : 0),
      j = addCabinDoorPlank(
        toolkit,
        doorGroup,
        v,
        z ? 12759192 : woodColor,
        M,
        0,
        0.097,
        A,
        1.482,
        (y % 4) * 0.205 + uvShift * 0.676,
        0.18,
        damageLevel > 0.08 && randFn() < 0.76 ? damageLevel : 0,
      );
    if (damageLevel > 0.38 && y === 4) j.rotation.z = 0.017;
  }
  for (const y of [0.338, 1.355]) addBox(doorGroup, "wood", 12496279, 0, y, -0.035, 0.695, 0.078, 0.037);
  toolkit.ribbon(doorGroup, "wood", 11905161, -0.321, 0.362, 0.324, 1.31, -0.033, 0.071, 0.036);
  for (const [y, M] of [
    [0.155, 0.109],
    [1.098, 0.091],
    [1.4, 0.201],
    [2.102, 0.095],
  ]) {
    if (y < 0.3 && damageLevel > 0.314) continue;
    const z = addSlab(doorGroup, woodTone, woodColor, 0, y, 0.002, 0.707, M, 0.058, [
      0.013,
      randBetween(0.22, 0.852),
      0.967,
      M * 0.441,
    ]);
    if (y < 0.3) z.rotation.z = randBetween(-0.011, 0.011);
  }
  if (damageLevel < 0.314) addBox(doorGroup, "paint", trimColor, 0, 0.22, 0.022, 0.689, 0.022, 0.029);
  const isLouverMissing = (y) =>
    (isBrokenDoor && (y === 2 || y === 3 || y === 7)) || (cabinNumber === 35 && y > 4);
  for (let y = 0; y < 10; y++) {
    if (isLouverMissing(y)) continue;
    const M = 1.531 + y * 0.0552,
      z = addSlab(doorGroup, randFn() < 0.132 ? "grey" : woodTone, woodColor, 0, M, 0, 0.701, 0.068, 0.018, [
        randBetween(0.01, 0.136),
        randBetween(0.19, 0.872),
        0.838,
        0.051,
      ]);
    z.rotation.x = randBetween(-0.634, -0.544);
    if ((isBrokenDoor || cabinNumber === 28) && y === 4) {
      z.rotation.z = -0.143;
      z.position.z = 0.038;
    }
    if (cabinNumber === 30 && y === 3) z.rotation.z = 0.037;
  }
  for (const y of [-0.35, 0.35]) addBox(doorGroup, "paint", trimColor, y, 1.785, 0.021, 0.027, 0.577, 0.026);
  for (const y of [0.491, 1.735]) {
    addBox(doorGroup, "rust", 13545348, -0.397, y, 0.033, 0.112, 0.049, 0.008);
    addRod(doorGroup, "iron", 10253912, [-0.462, y - 0.064, 0.043], [-0.462, y + 0.064, 0.043], 0.015);
    for (const M of [-0.423, -0.359])
      addRod(doorGroup, "metal", 8876113, [M, y, 0.036], [M, y, 0.046], 0.007, 6);
    addBox(doorGroup, "rust", 9795155, -0.34, y, 0.036, 0.035, 0.035, 0.009).rotation.z = PI * 0.25;
  }
  addCabinDoorLatch(toolkit, addGalleryAnchor(doorGroup, 0.391, 0.968, 0.036), isBrokenDoor);
  addCabinNumberPlate(
    toolkit,
    doorGroup,
    cabinNumber,
    0,
    1.392,
    0.039,
    isBrokenDoor ? -0.133 : randBetween(-0.021, 0.021),
  );
  if (cabinNumber === 28 || cabinNumber === 34 || cabinNumber === 24 || cabinNumber === 31) {
    const y = {
        24: "t1",
        28: "p2",
        31: "t9",
        34: "p5",
      }[cabinNumber],
      M = cabinNumber === 28 || cabinNumber === 34;
    placeGraffitiDecal(
      doorGroup,
      toolkit.kit,
      y,
      0,
      0.674,
      0.014,
      0,
      M ? 0.233 : 0.674,
      M ? 0.72 : 0.497,
      randBetween(-0.11, 0.12),
    );
  }
}
function addCabinPartition(toolkit, parentGroup, partitionIndex) {
  const { box: addBox, slab: addSlab, footprint: addFootprint, rod: addRod } = toolkit,
    partitionGroup = addGalleryAnchor(parentGroup, 0, 0, 0, PI / 2),
    isSagePartition = partitionIndex === 0 || partitionIndex === 14,
    boardTone = isSagePartition ? "sage" : "grey",
    boardColor = isSagePartition ? 13950920 : 12101780;
  for (const s of [0, 1]) {
    const c = s ? 0.11 : 1.662;
    addSlab(partitionGroup, "cream", 12893609, c, 1.193, 0, 0.117, 2.374, 0.107, [0.094, 0, 0.25, 1]);
    addBox(partitionGroup, "rust", 10589043, c, 0.072, 0, 0.154, 0.144, 0.139);
    addBox(partitionGroup, "iron", GALLERY_IRON_COLOR, c, 2.313, 0, 0.161, 0.132, 0.128);
  }
  addFootprint(partitionGroup, 0.829, 0, 1.841, 0.126);
  if (isSagePartition) {
    for (let s = 0; s < 10; s++)
      addSlab(
        partitionGroup,
        s === 8 ? "grey" : boardTone,
        boardColor,
        0.201 + s * 0.146,
        1.144,
        0,
        0.143,
        1.981,
        0.058,
        [toolkit.between(0.017, 0.634), 0, 0.278, 1],
      );
    for (const s of [-1, 1])
      for (const c of [0.248, 1.279, 2.041])
        addBox(partitionGroup, "paint", 11584436, 0.87, c, s * 0.039, 1.485, 0.095, 0.041);
    for (const s of [-1, 1]) {
      const c = addGalleryAnchor(partitionGroup, 0.884, 0, s * 0.046);
      toolkit.ribbon(c, "wood", 11509381, -0.654, 0.304, 0.667, 1.21, 0, 0.101, 0.034);
    }
  } else {
    setMeshUvChart(
      addBox(partitionGroup, "paint", 9349279, 0.861, 1.161, 0, 1.567, 2.018, 0.055),
      [4, 5],
      toolkit.between(0, 1.3),
      0,
    );
    for (const s of [0.183, 1.273, 2.128])
      addBox(partitionGroup, "wood", 11770227, 0.857, s, 0, 1.505, 0.074, 0.091);
  }
  addBox(partitionGroup, "wood", 9600098, 0.844, 2.296, 0, 1.814, 0.09, 0.121);
  for (const s of [0.568, 0.853]) {
    addBox(partitionGroup, "iron", GALLERY_RUST_COLOR, s, 1.612, 0.047, 0.034, 0.072, 0.014);
    addRod(partitionGroup, "metal", 12032615, [s, 1.609, 0.046], [s, 1.592, 0.109], 0.01, 6);
    addRod(partitionGroup, "metal", 10321997, [s, 1.592, 0.109], [s, 1.647, 0.122], 0.011, 6);
  }
}
function addChangingCabinRow(parentGroup, toolkit) {
  const cabinRowGroup = addGalleryAnchor(parentGroup, 3.713, GALLERY_DECK_Y, 0, GALLERY_QUARTER_TURN);
  cabinRowGroup.name = "Cabines 24 – 37";
  const { box: addBox, slab: addSlab, between: randBetween, rod: addRod, footprint: addFootprint } = toolkit,
    cabinSpecs = [
      [-0.08, 0.054, "sage", 12702915],
      [-1.469, 0.29, "cream", 15261126],
      [-0.461, 0.69, "teal", 12768715],
      [null, 0, "grey", 12298648],
      [0.412, 0.182, "sage", 12635569],
      [-0.037, 0.031, "sage", 10006947],
      [-0.843, 0.114, "cream", 13880241],
      [-0.116, 0.061, "teal", 11257012],
      [-1.614, 0.144, "grey", 14140845],
      [0.179, 0.57, "sage", 11716791],
      [-0.014, 0.107, "teal", 12310726],
      [-1.348, 0.228, "cream", 13088930],
      [null, 0, "sage", 12044718],
      [-0.227, 0.023, "teal", 12903127],
    ];
  for (let n = 0; n < 15; n++) {
    const e = 7 - n * 1.5;
    addCabinPartition(toolkit, addGalleryAnchor(cabinRowGroup, e), n);
    if (n === 14) break;
    const [s, c, i, p] = cabinSpecs[n],
      cabinNumber = 24 + n,
      cabinGroup = addGalleryAnchor(cabinRowGroup, e - 0.75),
      isDamagedCabin = cabinNumber === 26 || cabinNumber === 27 || cabinNumber === 33 || cabinNumber === 36;
    for (const M of [-1, 1]) {
      const z = M * 0.602;
      addFootprint(cabinGroup, z, 0.036, 0.304, 0.179);
      const v = (cabinNumber * 13 + 2 * M) % 9,
        A = ["cream", "sage", "cream", "grey", "cream", "cream", "teal", "cream", "cream"][v],
        j = 0.374 + 0.021 * v,
        S = (cabinNumber * 0.514 + M * 0.357) % (0.993 - j),
        D = M > 0 ? [S, 0.004, j, 0.989] : [S + j, 0.071, -j, 0.834];
      addSlab(
        cabinGroup,
        A,
        A === "grey" ? 12562836 : v < 3 ? 12109237 : 14669245,
        z,
        1.198,
        0,
        0.287,
        2.331,
        0.087,
        D,
      );
      const P = M * 0.488;
      addBox(cabinGroup, "iron", 7893849, P, 1.143, 0.047, 0.052, 2.218, 0.041);
      addBox(cabinGroup, "paint", 12567727, P + M * 0.053, 1.139, 0.053, 0.035, 2.224, 0.02);
      addBox(cabinGroup, "rust", 12424817, z, 0.094, 0.049, 0.233, 0.127, 0.013);
      addBox(cabinGroup, "paint", 12239535, z, 2.239, 0.061, 0.302, 0.145, 0.081);
    }
    addBox(cabinGroup, "wood", 8812121, 0, 2.219, 0.009, 0.921, 0.117, 0.091);
    addBox(cabinGroup, "iron", 7958355, 0, 2.171, 0.051, 0.966, 0.026, 0.057);
    if (s !== null) addCabinDoor(toolkit, cabinGroup, cabinNumber, i, p, s, c);
    else {
      addCabinNumberPlate(toolkit, cabinGroup, cabinNumber, 0.586, 1.413, 0.068, randBetween(-0.096, 0.036));
      for (const M of [0.498, 1.792])
        addRod(
          cabinGroup,
          "rust",
          GALLERY_RUST_COLOR,
          [-0.479, M - 0.067, 0.087],
          [-0.479, M + 0.067, 0.087],
          0.019,
        );
    }
    const louverCount = 9;
    for (let M = 0; M < louverCount; M++) {
      if (isDamagedCabin && (M === 4 || M === 7 || M === 5)) continue;
      const z = (M - 4) * 0.1659,
        v = [];
      for (let j = 0; j <= 7; j++) {
        const S = PI * (j / 7 - 0.5),
          D = z + 0.0822 * sin(S);
        v.push([D, 2.295 - 0.072 * cos(S), D, 2.426]);
      }
      const A = toolkit.band(cabinGroup, "paint", M % 3 === 0 ? 13090979 : 14275513, v, 0, 0.109, 0.032);
      A.userData.uvOffset = [0.26 * M, 0.1 * cabinNumber];
      if (isDamagedCabin && M === 3) {
        A.position.y = -0.022;
        A.rotation.x = -0.016;
      }
    }
    addBox(cabinGroup, "wood", 11177576, 0, 2.453, 0.029, 1.495, 0.108, 0.29);
    addBox(cabinGroup, "paint", 10334105, 0, 2.383, 0.157, 1.494, 0.069, 0.081);
    addSlab(cabinGroup, "fret", 13880241, 0, 2.459, 0.188, 1.499, 0.095, 0.043, [0, 0.061, 1, 0.883]);
    addBox(cabinGroup, "iron", 7691333, 0, 2.529, 0.161, 1.499, 0.052, 0.146);
    const fallenBoardSpec = {
      25: [1, 0, 0.287, 0, 0, 1],
      26: [1, 1, 0, 0.31, 1, 1],
      27: [1, 0, 0, 0.231, 0, 0.67],
      32: [1, 0.371, 0, 0, 0.215, 1],
      33: [1, 1, 0, 0, 1, 1],
      35: [1, 1, 0.46, 0, 0.16, 0.315],
      36: [0.586, 0.24, 0, 0, 0.26, 1],
    }[cabinNumber];
    if (!fallenBoardSpec)
      setMeshUvChart(
        addBox(cabinGroup, "wood", 8942438, 0, 2.42, -0.889, 1.498, 0.061, 1.773),
        [2, 3],
        0.1 * cabinNumber,
        0.072,
      );
    else {
      const M = toolkit.kit.rng(6608469 + cabinNumber);
      for (const [z, v] of fallenBoardSpec.entries()) {
        if (!v) continue;
        const A = v * 1.78,
          j = (z - 2.5) * 0.243,
          S = addBox(cabinGroup, "wood", 10257001, j, 2.432, 0.027 - A * 0.5, 0.224, 0.036, A);
        S.rotation.x = v === 1 ? (M() - 0.5) * 0.043 : (M() - 0.88) * 0.29;
        S.userData.uvOffset = [M(), M()];
        if (v !== 1)
          for (let D = 0; D < 6; D++) {
            const P = 0.017 + 0.114 * M(),
              L = addBox(
                cabinGroup,
                "wood",
                11437921,
                j + (D - 2.5) * 0.034,
                2.432 + sin(S.rotation.x) * (A + P) * 0.5,
                0.029 - A - P * 0.5,
                0.026,
                0.022,
                P,
              );
            L.rotation.x = S.rotation.x;
            L.rotation.y = M() * 0.123 - 0.063;
          }
      }
      if (isDamagedCabin) for (let z = 0; z < 4; z++) toolkit.rand();
    }
    setMeshUvChart(
      addBox(cabinGroup, "tile", 7572097, 0, 0.77, -1.741, 1.494, 1.526, 0.054),
      [4],
      cabinNumber * 0.17,
      0,
    );
    addBox(cabinGroup, "wood", 9598554, 0, 1.619, -1.703, 1.491, 0.101, 0.066);
    const y = addGalleryAnchor(cabinGroup, 0, 0, -1.455);
    for (let M = 0; M < 4; M++) {
      if (!(cabinNumber === 33 && M === 1))
        addBox(y, "wood", M === 2 ? 11048050 : 12756349, 0, 0.426, (M - 1.5) * 0.087, 1.356, 0.034, 0.076);
    }
    for (const M of [-1, 1]) {
      const z = 0.56 * M;
      addBox(y, "rust", 11967351, z, 0.395, 0, 0.041, 0.046, 0.362);
      addBox(y, "iron", GALLERY_IRON_COLOR, z, 0.212, 0.109, 0.046, 0.411, 0.052);
    }
    addFootprint(cabinGroup, 0, -1.528, 1.38, 0.498);
    if (s !== null && abs(s) < 1.07) addFootprint(cabinGroup, 0, -0.139, 0.966, 0.347);
  }
  for (const n of [-1, 1]) {
    const e = n < 0 ? -14.111 : 7.111;
    addRod(cabinRowGroup, "iron", GALLERY_IRON_COLOR, [e, 0, -0.098], [e, 2.699, -0.098], 0.044, 10);
    for (const s of [0.248, 1.341, 2.331]) {
      addRod(cabinRowGroup, "rust", GALLERY_RUST_COLOR, [e, s, -0.098], [e, s + 0.051, -0.098], 0.061, 9);
      addBox(
        cabinRowGroup,
        "iron",
        GALLERY_IRON_COLOR,
        e - n * 0.077,
        s + 0.019,
        -0.098,
        0.079,
        0.036,
        0.053,
      );
    }
    addBox(cabinRowGroup, "iron", GALLERY_IRON_COLOR, e - n * 0.507, 2.658, -0.098, 0.998, 0.087, 0.088);
    addFootprint(cabinRowGroup, e, -0.098, 0.119, 0.149);
  }
}
function addClothSurface(
  toolkit,
  parentGroup,
  materialKey,
  color,
  colSegments,
  rowSegments,
  surfaceFn,
  skipCellFn,
) {
  const positions = [],
    uvs = [],
    indices = [],
    vertexShades = [];
  for (let i = 0; i <= rowSegments; i++)
    for (let p = 0; p <= colSegments; p++) {
      const fracU = p / colSegments,
        fracV = i / rowSegments,
        [vertX, vertY, vertZ, shade = 1, uvU = fracU, uvV = fracV] = surfaceFn(fracU, fracV, p, i);
      positions.push(vertX, vertY, vertZ);
      vertexShades.push(shade, shade, shade);
      uvs.push(uvU, uvV);
      if (p && i && !(skipCellFn && skipCellFn(fracU, fracV, p, i))) {
        const cellIndex = i * (colSegments + 1) + p;
        indices.push(
          cellIndex - colSegments - 2,
          cellIndex - colSegments - 1,
          cellIndex,
          cellIndex,
          cellIndex - 1,
          cellIndex - colSegments - 2,
        );
      }
    }
  const geometry = createIndexedUvGeometry(positions, uvs, indices);
  geometry.setAttribute("color", new Float32BufferAttribute(vertexShades, 3));
  return toolkit.place(parentGroup, geometry, materialKey, color);
}
function addForgottenLaundry(parentGroup, toolkit) {
  const laundryGroup = addGalleryAnchor(parentGroup);
  laundryGroup.name = "Linge oublié";
  for (const [f, d, u, x, l, a, n, e] of [
    [-15.612, "plaid", 1.125, 1.24, 0.606, 0.127, 0, 13744035],
    [-9.825, "ticking", 1.001, 2.117, 0.823, -0.249, 1, 13420211],
    [-2.57, "terry", 0.632, 0.715, 0.408, -0.14, 0, 11382683],
    [5.849, "ticking", 1.269, 1.739, 0.645, 0.29, 1, 13816253],
    [11.791, "terry", 0.53, 0.929, 0.633, 0.128, 0, 11905934],
  ]) {
    const s = addGalleryAnchor(laundryGroup, 1.264, 5.717, f, GALLERY_QUARTER_TURN),
      c = toolkit.rand() * 13,
      i = n ? 36 : 24,
      p = Array.from(
        {
          length: i + 1,
        },
        () => toolkit.between(0, n ? 0.104 : 0.009),
      ),
      laundryCloth = addClothSurface(
        toolkit,
        s,
        d,
        e,
        i,
        22,
        (m, w, g, y) => {
          const M = Math.min(1, Math.max(0, (y - 11) / 4)) * PI,
            z = max(0, 1 - y / 11),
            v = max(0, (y - 15) / 7),
            A = z + v,
            j = a * (m - 0.5) + 0.035 * sin(m * 8 + c),
            S = sin(9 * m + A * 2) * A,
            D = sin(18 * m + c + 0.77 * A) + 0.44 * sin(47 * m - 4 * A + c),
            P = z * (x + j) + v * (l - j),
            L = min(1, max(0, (z * x - 0.72) / 0.354));
          let T = 0.056 * cos(M) + 0.016 * D * (0.51 + A) + L * 0.236;
          if (z) T += 0.031 * z + 0.026 * S;
          if (v) T -= 0.037 * v;
          const X = (z ** 4 + v ** 4) * (p[g] + 0.024 * sin(m * 17 + c)),
            q = u * (m - 0.5) + 0.029 * D * A + a * 0.23 * A + 0.037 * S,
            Y = 0.051 * sin(M) - P + X + 0.008 * D * A,
            V = 0.899 + 0.064 * D - 0.173 * A * A;
          return [q, Y, T, V, m, (1 + cos(PI * w + PI) * 0.91) * 0.5];
        },
        (m, w, g, y) =>
          n &&
          ((g === 6 && y < 5) ||
            (g === 31 && y < 3) ||
            (g === 21 && y === 7) ||
            ((m - 0.284) ** 2 + (w - 0.186) ** 2 < 0.0019 && y < 5) ||
            (m - 0.694) ** 2 + (w - 0.438) ** 2 < 0.0017),
      );
    if (n)
      for (let m = 0; m < 8; m++) {
        const w = 1 + floor(toolkit.rand() * (i - 1)),
          g = laundryCloth.geometry.attributes.position,
          y = g.getX(w),
          M = g.getY(w),
          z = g.getZ(w);
        toolkit.rod(
          s,
          "fabric",
          13087636,
          [y, M, z],
          [y + toolkit.between(-0.026, 0.018), M - toolkit.between(0.021, 0.116), z - 0.004],
          0.002,
          4,
        );
      }
  }
  for (const [f, d, u] of [
    [4.13, "terry", 9868426],
    [1.118, "ticking", 12036754],
    [-6.392, "terry", 12296826],
    [-10.89, "plaid", 11313031],
  ]) {
    const x = addGalleryAnchor(laundryGroup, 4.566, 6.238, f),
      l = toolkit.between(0.72, 1.249);
    addClothSurface(toolkit, x, d, u, 23, 17, (a, n) => {
      const e = 1 - n,
        s = sin(a * 18 + e * 2) + 0.41 * sin(a * 41 - e * 3),
        c = (a - 0.5) * (0.065 + 0.481 * sqrt(e)) + 0.048 * e,
        i = -e * (l + 0.2 * (a - 0.496) + 0.078 * sin(a * 8.15)) + 0.008 * s,
        p = e * 0.041 + 0.037 * s * (0.11 + sqrt(e));
      return [c, i, p, 0.77 + 0.15 * s];
    });
  }
}
function addLeaksAndIvy(parentGroup, toolkit) {
  const leakGroup = addGalleryAnchor(parentGroup);
  leakGroup.name = "Fuites et lierre";
  const { pick: randPick, between: randBetween, rand: randFn } = toolkit,
    leafMaterial = toolkit.kit.mat("yardLeaf", 16777215, {
      map: "/env/yard/leaves.webp",
      roughness: 0.88,
      alphaTest: 0.315,
      side: 2,
    }),
    leafAtlasRects = [
      [2, 1027, 754, 1529],
      [772, 1027, 1533, 1529],
      [3, 1541, 750, 2044],
      [764, 1542, 1532, 2044],
      [2, 2533, 713, 3064],
      [746, 2534, 1533, 3064],
    ];
  function addLeafCard(n, e, s, c, i, p, b, h, m, w) {
    const g = new PlaneGeometry(1, 1, 3, 4),
      { position: y, uv: M } = g.attributes,
      [z, v, A, j] = leafAtlasRects[e],
      S = e >= 4,
      D = [],
      P = new Color(randPick([9213286, 12034918, 10006640, 12173958, 9742453])),
      L = randFn() < 0.5;
    for (let X = 0; X < y.count; X++) {
      const q = M.getX(X),
        Y = M.getY(X),
        V = S ? 1 - Y : Y,
        I = p * (q - 0.5) + w * V;
      y.setXYZ(
        X,
        I,
        b * (S ? Y - 1 : Y),
        m * (0.69 * V + 0.29 * sin(V * PI)) - 0.144 * p * cos(4 * (q - 0.5)),
      );
      M.setXY(X, (z + (A - z) * (L ? q : 1 - q)) / 1536, 1 - (j - (j - v) * Y) / 3072);
      const C = 0.48 + 0.53 * V;
      D.push(P.r * C, P.g * C, P.b * C);
    }
    g.setAttribute("color", new Float32BufferAttribute(D, 3));
    g.computeVertexNormals();
    const T = new Mesh(g, leafMaterial);
    T.position.set(s, c, i);
    T.rotation.y = h;
    T.userData.noBake = true;
    n.add(T);
  }
  for (const [n, e, s] of [
    [1.71, -13.737, 0.41],
    [1.774, -6.76, 0.31],
    [1.637, -6.42, 0.254],
    [1.746, -0.38, 0.276],
    [1.65, 0.181, 0.378],
    [1.636, 9.94, 0.298],
    [3.159, 14.379, 0.21],
    [3.177, -8.371, 0.26],
    [3.219, -8.553, 0.19],
    [3.892, -13.938, 0.27],
    [4.131, 7.263, 0.187],
    [3.239, 7.933, 0.123],
  ]) {
    const c = addGalleryAnchor(leakGroup, n, GALLERY_DECK_Y, e);
    for (let i = 0; i < 7; i++) {
      const p = (i / 7 + randFn() * 0.041) * 2 * PI,
        b = s * randBetween(0.51, 1.29);
      addLeafCard(
        c,
        randPick([0, 0, 1, 2, 3]),
        0.104 * sin(p),
        -0.009,
        0.128 * cos(p),
        1.2 * b,
        b,
        p,
        b * 0.287,
        b * randBetween(-0.21, 0.13),
      );
    }
  }
  for (const [n, e, s, c, i] of [
    [-13.84, 5.693, 1.53, 2.16, 7],
    [-6.975, 4.721, 1.063, 0.927, 4],
    [-0.105, 5.747, 2.338, 2.107, 11],
    [0.586, 4.621, 0.919, 1.589, 4],
    [10.117, 4.692, 1.145, 0.976, 5],
    [-8.462, 7.121, 1.143, 1.282, 6],
  ]) {
    const p = e > 6.5,
      b = addGalleryAnchor(leakGroup, p ? 3.485 : 1.04, e, n, GALLERY_QUARTER_TURN);
    for (let h = 0; h < i; h++) {
      const m = randBetween(-0.41, 0.4) * s,
        w = randBetween(-0.147, 0.069),
        g = c * randBetween(0.41, 1.19) * (1 - abs(m / s) * 0.77),
        y = randBetween(-0.116, 0.122),
        M = randBetween(0.019, 0.074),
        v = [
          [m, w, p ? -0.173 : -0.209],
          [m - 0.048, w + 0.047, M * 0.62],
          [m - 0.031, w - 0.09, M + 0.037],
        ],
        A = max(1, Math.ceil(g / 0.498));
      for (let j = 0; j < A; j++) {
        const S = m + (y * j) / A + 0.061 * sin(j * 2 + h),
          D = w - (j * g) / A;
        v.push([S, D - (g / A) * 0.87, M]);
        const P = randBetween(0.25, 0.68) * min(1, s),
          L = (g / A) * randBetween(1, 1.46);
        addLeafCard(
          b,
          h % 4 === 0 ? 5 : 4,
          S,
          D,
          M,
          P,
          L,
          randBetween(-0.492, 0.548),
          0.021,
          randBetween(-0.113, 0.171),
        );
      }
      toolkit.tube(b, "wood", 7432523, v, 0.006, 8, 4);
    }
  }
}
function addPhotographerHammock(toolkit, parentGroup) {
  const { box: addBox, rod: addRod, tube: addTube, footprint: addFootprint } = toolkit,
    hammockGroup = addGalleryAnchor(parentGroup, 4.677, 0, -15.86),
    hammockWidth = 1.397,
    hammockLength = 2.836;
  for (const n of [-1, 1]) {
    const e = (hammockLength * n) / 2;
    addRod(hammockGroup, "wood", 9466961, [-0.694, 0, e], [-0.7, 1.854, e], 0.024, 9);
    addRod(hammockGroup, "iron", 8681311, [-0.694, 0.007, e], [-0.694, 0.091, e], 0.033, 8);
    addBox(hammockGroup, "rust", GALLERY_RUST_COLOR, 0.759, 2.079, e, 0.09, 0.078, 0.073);
    addTube(
      hammockGroup,
      "fabric",
      12297870,
      [
        [-0.713, 1.842, e],
        [-0.421, 1.85, e],
        [0.76, 2.079, e],
      ],
      0.008,
      8,
    );
    for (let c = 0; c < 4; c++)
      addRod(
        hammockGroup,
        "fabric",
        12228474,
        [-0.7, 1.708 + c * 0.016, e],
        [-0.7, 1.718 + c * 0.016, e],
        0.031,
        8,
      );
    addFootprint(hammockGroup, -0.7, e, 0.056, 0.055);
    const s = n > 0 ? -14.031 : -17.462;
    addRod(parentGroup, "iron", GALLERY_RUST_COLOR, [3.98, 1.769, s], [4.024, 1.766, s], 0.029);
    addTube(
      parentGroup,
      "fabric",
      12233876,
      [
        [3.977, 1.783, e - 15.86],
        [3.954, 1.764, s],
        [4.027, 1.777, s],
      ],
      0.007,
      5,
    );
  }
  addRod(hammockGroup, "wood", 8614227, [-0.699, 1.781, -1.444], [-0.699, 1.781, 1.444], 0.022);
  addClothSurface(
    toolkit,
    hammockGroup,
    "ticking",
    12038036,
    26,
    38,
    (n, e) => {
      const s = 1.814 + 0.271 * n - 0.119 * sin(n * PI) * sin(e * PI),
        c = sin(23 * e + 0.35 * sin(16 * n)) * 0.75 + sin(54 * e - 3 * n) * 0.27 + sin(9 * n + e * 16) * 0.35,
        i = sin(n * PI) * 0.83 + 0.18,
        p = 0.026 * sin(51 * e + 2 * n) * (1 - n);
      return [
        (n - 0.5) * hammockWidth + p,
        s + i * 0.036 * c,
        (0.5 - e) * hammockLength + 0.041 * sin(n * 11 + e) * sin(PI * n),
        0.907 + c * 0.079,
      ];
    },
    (n, e, s, c) => (s === 3 && c > 32 && c < 35) || (s === 17 && c === 19) || (s === 1 && c === 8),
  );
  addClothSurface(toolkit, hammockGroup, "ticking", 9865329, 21, 19, (n, e) => {
    const s = (n - 0.5) * hammockWidth,
      c = sin(n * 37 + e) + 0.42 * sin(n * 69 + e * 2);
    return [
      s - 0.043 * (1 - e),
      0.289 + 1.539 * e + 0.272 * n + 0.05 * sin(n * 8.6) * (1 - e),
      -1.42 + 0.028 * c,
      0.78 + 0.19 * c,
    ];
  });
}
function addCushionSurfaces(
  toolkit,
  parentGroup,
  materialKey,
  color,
  cushionWidth,
  cushionDepth,
  cushionThickness,
  wrinkleSeed,
  colSegments,
  rowSegments,
) {
  for (const faceSign of [-1, 1])
    addClothSurface(toolkit, parentGroup, materialKey, color, colSegments, rowSegments, (fracU, fracV) => {
      const ndcU = 2 * fracU - 1,
        ndcV = 2 * fracV - 1,
        bulgeMask = max(0, (1 - ndcU * ndcU) * (1 - ndcV * ndcV)),
        wrinkleNoise = sin(ndcU * 14.15 + wrinkleSeed + ndcV * 3.86) + 0.37 * sin(ndcV * 16 + ndcU * 36),
        bulgeCurve = bulgeMask ** 0.375,
        edgeFalloff = 1 - bulgeMask ** 0.56,
        surfaceNoise = sin(21 * ndcV + ndcU * 6) * (0.026 + 0.134 * edgeFalloff) + 0.036 * wrinkleNoise,
        surfaceHeight = cushionThickness * 0.5 * (1 + faceSign * bulgeCurve * (1 + surfaceNoise));
      return [
        0.5 * cushionWidth * ndcU * (1 - 0.051 * ndcV * ndcV + 0.021 * wrinkleNoise),
        surfaceHeight,
        -0.5 * cushionDepth * ndcV * (1 - 0.06 * ndcU * ndcU + 0.01 * wrinkleNoise),
        0.813 + 0.14 * bulgeCurve + 0.053 * wrinkleNoise,
      ];
    });
}
function addPhotographerBed(toolkit, parentGroup) {
  const { box: addBox, rod: addRod, footprint: addFootprint } = toolkit,
    bedGroup = addGalleryAnchor(parentGroup, 4.696, 0, -15.964, -0.019);
  addFootprint(bedGroup, 0, 0, 1.048, 2.221);
  for (const e of [-0.402, 0, 0.402]) {
    addBox(bedGroup, "wood", 8742724, e, 0.018, 0, 0.13, 0.034, 2.132);
    for (const s of [-0.917, 0, 0.931]) addBox(bedGroup, "wood", 9929316, e, 0.066, s, 0.126, 0.069, 0.17);
    addBox(bedGroup, "wood", 11638641, e, 0.108, 0, 0.132, 0.029, 2.059);
  }
  for (let e = 0; e < 14; e++) {
    const s = (e - 6.5) * 0.152;
    addBox(bedGroup, "wood", e % 3 === 0 ? 11904129 : 10390901, 0, 0.136, s, 1.001, 0.029, 0.127);
  }
  addBox(bedGroup, "fabric", 12034949, 0, 0.185, 0, 0.914, 0.072, 2.033);
  const terryPillowGroup = addGalleryAnchor(bedGroup, 0, 0.163, -0.004, 0.015);
  addCushionSurfaces(toolkit, terryPillowGroup, "terry", 10129278, 0.993, 2.101, 0.102, 0.492, 13, 22);
  const tickingPillowGroup = addGalleryAnchor(bedGroup, -0.036, 0.227, -0.719, 0.105);
  addCushionSurfaces(toolkit, tickingPillowGroup, "ticking", 14075561, 0.703, 0.426, 0.184, 3.271, 19, 14);
  const quiltPillowGroup = addGalleryAnchor(bedGroup, 0.012, 0.233, 0.208, -0.064);
  addCushionSurfaces(toolkit, quiltPillowGroup, "quilt", 12569518, 0.77, 1.513, 0.164, 1.061, 15, 28);
  const blanketGroup = addGalleryAnchor(bedGroup, 0, 0, 0.23);
  addClothSurface(toolkit, blanketGroup, "plaid", 14072731, 34, 32, (e, s) => {
    const leftFold = max(0, 0.27 - e) / 0.27,
      rightFold = max(0, e - 0.83) / 0.17,
      blanketX = leftFold
        ? -0.47 - 0.104 * leftFold - 0.072 * leftFold ** 4
        : rightFold
          ? 0.421 + 0.094 * rightFold
          : ((e - 0.27) / 0.56) * 0.891 - 0.47,
      bottomFold = max(0, 0.148 - s) / 0.148,
      blanketZ = 0.789 - 1.177 * s + 0.166 * (e - 0.5) - 0.08 * bottomFold,
      wrinkleNoise = 0.81 * sin(e * 32 - 4 * s) + sin(19 * s + 9 * e) * 0.51 + sin(54 * e + 3 * s) * 0.28,
      wrinkleOffset = 0.031 * wrinkleNoise + 0.042 * sin(16 * s - 5 * e),
      baseHeight = 0.387 + 0.057 * cos(PI * (e - 0.5)) - 0.014 * sin(31 * e + 46 * s),
      blanketHeight = max(
        0.009,
        baseHeight - 0.383 * leftFold - 0.213 * rightFold - 0.178 * bottomFold + wrinkleOffset,
      );
    return [
      blanketX + 0.028 * wrinkleNoise * (leftFold + rightFold),
      blanketHeight,
      blanketZ + 0.038 * sin(11 * e + 4 * s),
      0.817 + wrinkleNoise * 0.084 + 0.07 * sin(62 * e),
    ];
  });
  for (const e of [-1, 1])
    addRod(bedGroup, "fabric", 5326133, [e * 0.204, 0.198, 0.977], [e * 0.202, 0.232, 1.029], 0.017, 6);
}
function addDrapedTowelChair(toolkit, parentGroup) {
  const { rod: addRod, box: addBox, ribbon: addRibbon, footprint: addFootprint } = toolkit,
    chairGroup = addGalleryAnchor(parentGroup, 3.259, 0, -15.528, -1.328);
  addFootprint(chairGroup, 0, -0.074, 0.674, 1.074);
  for (const a of [-1, 1]) {
    const n = 0.29 * a,
      e = addGalleryAnchor(chairGroup, n, 0, 0, GALLERY_QUARTER_TURN);
    for (const [s, c, i, p, b, h, m] of [
      [-0.51, 1.101, 0.381, 0.023, 0.052, 0.03, 12360042],
      [-0.484, 0.022, 0.371, 0.449, 0.057, 0.032, 9598299],
      [-0.132, 0.491, -0.418, 0.043, 0.039, 0.026, 10717797],
      [-0.113, 0.654, 0.299, 0.612, 0.048, 0.051, 13410940],
      [0.196, 0.196, 0.269, 0.621, 0.041, 0.028, 10978149],
    ])
      addRibbon(e, "wood", m, s, c, i, p, 0, b, h);
    for (const [s, c] of [
      [-0.115, 0.636],
      [0.158, 0.309],
      [0.259, 0.596],
      [-0.132, 0.486],
      [-0.417, 0.063],
    ]) {
      addRod(e, "iron", 7824985, [s, c, -0.021], [s, c, 0.025], 0.018);
      addRod(e, "metal", 9729099, [s, c, -0.028], [s, c, 0.034], 0.009, 6);
    }
  }
  for (const [a, n] of [
    [0.328, 0.441],
    [-0.489, 1.079],
    [-0.431, 0.056],
    [0.346, 0.082],
  ])
    addRod(chairGroup, "wood", 9663577, [-0.313, n, a], [0.313, n, a], 0.026, 10);
  const towelCurve = new CatmullRomCurve3(
    [
      [0.323, 0.41],
      [0.36, 0.448],
      [0.313, 0.472],
      [0.024, 0.368],
      [-0.131, 0.401],
      [-0.234, 0.531],
      [-0.369, 0.843],
      [-0.469, 1.08],
      [-0.496, 1.11],
      [-0.521, 1.063],
    ].map(([a, n]) => new Vector3(0, n, a)),
  );
  addClothSurface(toolkit, chairGroup, "terry", 12759433, 19, 29, (a, n) => {
    const e = towelCurve.getPointAt(n),
      s = sin(a * PI) * sin(PI * n),
      c = 0.016 * sin(a * 21 + n * 3) + 0.008 * sin(n * 19 + 3 * a);
    return [
      (a - 0.5) * 0.511,
      e.y - 0.056 * s + s * c,
      e.z - 0.039 * s,
      0.808 + 0.103 * s + 0.056 * sin(24 * a),
    ];
  });
}
function addCameraTripod(toolkit, parentGroup) {
  const { box: addBox, rod: addRod, tube: addTube, footprint: addFootprint } = toolkit,
    tripodGroup = addGalleryAnchor(parentGroup, 3.218, 0, -14.593, -1.051);
  addFootprint(tripodGroup, 0, 0, 0.789, 0.812);
  for (let a = 0; a < 3; a++) {
    const n = addGalleryAnchor(tripodGroup, 0, 0, 0, (a * 2 * PI) / 3 - 0.286);
    addRod(n, "metal", 12167564, [0, 0.02, 0.409], [0, 0.733, 0.159], 0.013);
    addRod(n, "plastic", 3288872, [0, 0.007, 0.413], [0, 0.061, 0.394], 0.022);
    addRod(n, "iron", 11377277, [0, 0.476, 0.248], [0, 1.063, 0.041], 0.022);
    addRod(n, "plastic", 3946800, [0, 0.463, 0.253], [0, 0.516, 0.231], 0.028);
    addBox(n, "plastic", 3353893, 0, 0.491, 0.269, 0.031, 0.048, 0.042);
    addRod(n, "iron", 8811087, [0, 0.663, 0.178], [0, 0.822, 0], 0.009);
    addBox(n, "metal", 7696739, 0, 1.075, 0.049, 0.043, 0.069, 0.041);
  }
  addRod(tripodGroup, "metal", 8090988, [0, 0.808, 0], [0, 1.225, 0], 0.027, 9);
  for (const a of [0.803, 1.063, 1.215])
    addRod(tripodGroup, "plastic", 3617836, [0, a, 0], [0, a + 0.046, 0], 0.052, 10);
  addBox(tripodGroup, "plastic", 3223340, 0, 1.261, 0, 0.104, 0.033, 0.075);
  addRod(tripodGroup, "metal", 10324851, [0.036, 1.237, 0.009], [0.092, 1.169, -0.16], 0.007);
  addRod(tripodGroup, "plastic", 2170137, [0.076, 1.19, -0.101], [0.104, 1.147, -0.214], 0.015);
  const cameraHeadGroup = addGalleryAnchor(tripodGroup, 0, 1.278, 0, 0.065);
  addBox(cameraHeadGroup, "plastic", 2959653, 0, 0.041, 0, 0.146, 0.081, 0.055);
  addBox(cameraHeadGroup, "metal", 10653814, 0, 0.008, 0, 0.147, 0.009, 0.057);
  addBox(cameraHeadGroup, "metal", 11574658, 0, 0.076, 0, 0.149, 0.019, 0.058);
  toolkit.band(
    cameraHeadGroup,
    "metal",
    9734005,
    [
      [-0.033, 0.079, -0.033, 0.084],
      [-0.017, 0.079, -0.017, 0.109],
      [0.016, 0.079, 0.016, 0.109],
      [0.034, 0.079, 0.034, 0.084],
    ],
    0,
    0,
    0.061,
  );
  addBox(cameraHeadGroup, "plastic", 2631200, 0, 0.091, -0.033, 0.035, 0.023, 0.009);
  addBox(cameraHeadGroup, "gloss", 4346446, 0, 0.091, -0.038, 0.023, 0.014, 0.002);
  addBox(cameraHeadGroup, "plastic", 3747621, -0.056, 0.038, 0.029, 0.032, 0.069, 0.013);
  for (const a of [-0.052, 0.053]) {
    addRod(cameraHeadGroup, "metal", 8415568, [a, 0.081, 0], [a, 0.093, 0], 0.0145, 12);
    addRod(cameraHeadGroup, "plastic", 3223595, [a, 0.088, 0], [a, 0.092, 0], 0.015, 12);
    addRod(cameraHeadGroup, "metal", 9864807, [a, 0.089, 0], [a, 0.098, 0], 0.007, 9);
  }
  for (const [a, n, e, s, c] of [
    [0.027, 0.013, 0.028, "metal", 11642001],
    [0.04, 0.024, 0.032, "plastic", 2367774],
    [0.065, 0.007, 0.034, "metal", 9528894],
    [0.071, 0.021, 0.036, "plastic", 1644566],
    [0.091, 0.006, 0.034, "metal", 11179895],
    [0.097, 0.023, 0.034, "plastic", 2170650],
    [0.119, 0.002, 0.029, "metal", 7430734],
    [0.121, 0.001, 0.025, "gloss", 1515814],
  ])
    addRod(cameraHeadGroup, s, c, [0, 0.041, a], [0, 0.041, a + n], e, 16);
  for (let a = 0; a < 24; a++) {
    const n = (a * PI) / 12;
    addBox(
      cameraHeadGroup,
      "plastic",
      4078132,
      0.035 * cos(n),
      0.041 + 0.035 * sin(n),
      0.081,
      0.0039,
      0.0038,
      0.016,
    ).rotation.z = n;
  }
  addTube(
    cameraHeadGroup,
    "wood",
    6571567,
    [
      [-0.074, 0.062, 0],
      [-0.118, -0.012, -0.052],
      [-0.137, -0.301, -0.138],
      [-0.109, -0.403, -0.168],
      [-0.009, -0.454, -0.182],
      [0.12, -0.377, -0.157],
      [0.129, -0.174, -0.108],
      [0.075, 0.056, 0],
    ],
    0.0081,
    24,
  );
}
function addSilverPrint(toolkit, parentGroup, photoIndex, posX, posY, posZ, yaw, roll, cardWidth) {
  const printGroup = addGalleryAnchor(parentGroup, posX, posY, posZ, yaw);
  printGroup.rotation.z = roll;
  const paperWidth = cardWidth,
    paperHeight = cardWidth * 0.774;
  toolkit.box(printGroup, "paper", 15656146, 0, 0, 0, paperWidth, paperHeight, 0.0017);
  const photoPlane = new PlaneGeometry(paperWidth * 0.93, paperHeight * 0.887),
    photoUv = photoPlane.attributes.uv;
  for (let b = 0; b < photoUv.count; b++)
    photoUv.setXY(
      b,
      ((photoIndex % 3) + 0.013 + 0.974 * photoUv.getX(b)) / 3,
      (1 - floor(photoIndex / 3) + 0.014 + 0.972 * photoUv.getY(b)) / 2,
    );
  const photoMesh = new Mesh(
    photoPlane,
    toolkit.kit.mat("gallery-argentique", 15261128, {
      map: "/art/gallery-argentique.webp",
      roughness: 0.472,
    }),
  );
  photoMesh.position.set(0, paperHeight * 0.014, 0.00112);
  printGroup.add(photoMesh);
  return printGroup;
}
function addDarkroomTable(toolkit, parentGroup) {
  const { box: addBox, rod: addRod, tube: addTube, footprint: addFootprint } = toolkit,
    linePoints = [];
  addFootprint(parentGroup, 3.966, -15.862, 0.147, 2.857);
  for (let c = 0; c <= 12; c++) {
    const i = -17.262 + c * 0.232,
      p = 1.714 - 0.13 * sin((PI * c) / 12);
    if (c > 0 && c < 12 && c % 2 === 1) {
      const b = [2, 4, 0, 5, 3, 1][(c - 1) / 2],
        h = toolkit.between(-0.15, 0.137),
        m = addSilverPrint(
          toolkit,
          parentGroup,
          b,
          3.951,
          p - 0.082,
          i,
          GALLERY_QUARTER_TURN + h,
          h * 0.53,
          0.272,
        );
      addBox(m, "wood", 15320721, 0, 0.104, 0.01, 0.014, 0.078, 0.016);
      addBox(m, "wood", 12756342, 0, 0.104, -0.01, 0.014, 0.078, 0.016);
      addBox(m, "metal", 5784627, 0, 0.104, 0, 0.019, 0.008, 0.031);
    }
    linePoints.push([3.951, p, i]);
  }
  addTube(parentGroup, "fabric", 12956310, linePoints, 0.003, 16);
  const tableGroup = addGalleryAnchor(parentGroup, 3.507, 0, -16.775, -0.207);
  addFootprint(tableGroup, 0, 0, 0.671, 0.497);
  for (const c of [-1, 1]) {
    const i = c * 0.302;
    for (const p of [-0.203, 0.203]) addBox(tableGroup, "wood", 10059869, i, 0.201, p, 0.051, 0.412, 0.048);
    for (let p = 0; p < 4; p++) {
      const b = 0.054 + p * 0.101;
      addBox(tableGroup, "wood", 10913636, i, b, 0, 0.024, 0.079, 0.419);
      addBox(tableGroup, "wood", p % 2 ? 10979939 : 11441005, 0, b, c * 0.221, 0.658, 0.079, 0.027);
    }
  }
  for (let c = 0; c < 4; c++)
    addBox(tableGroup, "wood", 11768946, 0, 0.413, (c - 1.5) * 0.117, 0.668, 0.021, 0.113);
  const tableTopGroup = addGalleryAnchor(tableGroup, 0, 0.424, 0);
  for (let c = 0; c < 3; c++) {
    const i = addSilverPrint(
      toolkit,
      tableTopGroup,
      [0, 3, 4][c],
      0.015 + 0.044 * c,
      0.0026 + c * 0.0024,
      0.069,
      0,
      -0.116 + c * 0.217,
      0.166,
    );
    i.rotation.order = "XYZ";
    i.rotation.x = -PI / 2;
  }
  for (let c = 0; c < 3; c++) {
    const i = addGalleryAnchor(tableTopGroup, -0.212 + 0.045 * c, 0.001, 0.114 + 0.041 * sin(c * 1.94));
    addRod(i, "plastic", 3353890, [0, 0, 0], [0, 0.048, 0], 0.0145, 10);
    addRod(i, "paper", c === 1 ? 10307619 : 15250782, [0, 0.005, 0], [0, 0.039, 0], 0.015, 10);
    addRod(i, "plastic", 1972757, [0, 0.046, 0], [0, 0.056, 0], 0.006, 8);
    addBox(i, "plastic", 2760990, 0.013, 0.024, 0, 0.013, 0.039, 0.005);
  }
  const jarGroup = addGalleryAnchor(tableTopGroup, -0.2, 0, -0.112);
  addRod(jarGroup, "iron", 8228201, [0, 0.004, 0], [0, 0.258, 0], 0.056, 16);
  addRod(jarGroup, "metal", 8680276, [0, 0.001, 0], [0, 0.019, 0], 0.0571, 16);
  addRod(jarGroup, "metal", 11310705, [0, 0.238, 0], [0, 0.271, 0], 0.057, 16);
  addRod(jarGroup, "plastic", 5390897, [0, 0.267, 0], [0, 0.309, 0], 0.051, 16);
  addTube(
    jarGroup,
    "plastic",
    3484963,
    [
      [0.048, 0.193, 0],
      [0.082, 0.192, 0],
      [0.089, 0.168, 0],
      [0.089, 0.077, 0],
      [0.049, 0.067, 0],
    ],
    0.01,
    8,
    6,
  );
  const cupGroup = addGalleryAnchor(tableTopGroup, 0.192, 0, -0.086);
  addRod(cupGroup, "paint", 11772546, [0, 0.001, 0], [0, 0.083, 0], 0.046, 18);
  addRod(cupGroup, "iron", 6582888, [0, 0.081, 0], [0, 0.088, 0], 0.048, 18);
  addRod(cupGroup, "gloss", 4532759, [0, 0.088, 0], [0, 0.089, 0], 0.042, 18);
  addTube(
    cupGroup,
    "plastic",
    9667689,
    [
      [0.043, 0.061, 0],
      [0.069, 0.071, 0],
      [0.079, 0.039, 0],
      [0.069, 0.022, 0],
      [0.043, 0.028, 0],
    ],
    0.007,
    8,
  );
  const notepadGroup = addGalleryAnchor(tableTopGroup, -0.003, 0.014, -0.122, -0.265);
  addBox(notepadGroup, "paper", 11574648, 0, 0, 0, 0.162, 0.024, 0.132);
  addBox(notepadGroup, "fabric", 6837054, 0, 0.012, 0, 0.171, 0.002, 0.138);
  addBox(notepadGroup, "paper", 13745043, 0, 0.014, 0, 0.089, 0.001, 0.037);
  addRod(notepadGroup, "wood", 14068805, [-0.081, 0.018, 0.012], [0.051, 0.018, -0.042], 0.004, 6);
  addRod(notepadGroup, "matte", 3156510, [0.05, 0.018, -0.041], [0.059, 0.018, -0.045], 0.002, 6);
}
function addPhotographerStation(parentGroup, toolkit) {
  const stationGroup = addGalleryAnchor(parentGroup, 0, GALLERY_DECK_Y, 0);
  stationGroup.name = "Poste du photographe";
  addPhotographerHammock(toolkit, stationGroup);
  addPhotographerBed(toolkit, stationGroup);
  addDrapedTowelChair(toolkit, stationGroup);
  addCameraTripod(toolkit, stationGroup);
  addDarkroomTable(toolkit, stationGroup);
}
const LITTER_MATERIAL_OPTIONS = {
    grit: {
      alphaTest: 0.37,
      roughness: 0.96,
    },
    leaves: {
      alphaTest: 0.35,
      roughness: 0.61,
    },
    sweepings: {
      alphaTest: 0.39,
      roughness: 0.96,
    },
    mud: {
      alphaTest: 0.11,
      roughness: 0.63,
      opacity: 0.66,
      transparent: true,
      depthWrite: false,
    },
    squalor: {
      alphaTest: 0.39,
      roughness: 0.88,
    },
  },
  GALLERY_FLOOR_CLIP_RECTS = [
    [1.141, -17.486, 3.5, 17.486],
    [3.5, -17.486, 5.489, 8.489],
    [3.5, 15.791, 5.489, 17.486],
  ];
function clipGalleryPolygonToHalfPlane(polygon, axisIndex, planeValue, sideSign) {
  const clipped = [];
  let prevPoint = polygon.at(-1);
  for (const curPoint of polygon) {
    const prevInside = (prevPoint[axisIndex] - planeValue) * sideSign >= 0,
      curInside = (curPoint[axisIndex] - planeValue) * sideSign >= 0;
    if (prevInside !== curInside) {
      const crossT = (planeValue - prevPoint[axisIndex]) / (curPoint[axisIndex] - prevPoint[axisIndex]);
      clipped.push(
        prevPoint.map((prevCoord, coordIndex) => prevCoord + (curPoint[coordIndex] - prevCoord) * crossT),
      );
    }
    if (curInside) clipped.push(curPoint);
    prevPoint = curPoint;
  }
  return clipped;
}
function addLitterDecal(
  toolkit,
  parentGroup,
  litterType,
  centerX,
  centerZ,
  sizeX,
  sizeZ,
  rotation,
  layerIndex,
) {
  const litterY = 0.0016 + layerIndex * 49e-5 + toolkit.rand() * 33e-5,
    cosRot = cos(rotation),
    sinRot = sin(rotation),
    isSkewedQuad = litterType !== "grit" && litterType !== "mud",
    quadCorners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([z, v]) => {
      const A = sizeX * (isSkewedQuad ? z + v - 1 : z - 0.5),
        j = sizeZ * (isSkewedQuad ? z - v : 0.5 - v);
      return [centerX + cosRot * A + sinRot * j, centerZ - sinRot * A + cosRot * j, z, v];
    }),
    positions = [],
    uvs = [],
    indices = [],
    vertexShades = [],
    baseShade = toolkit.between(0.48, 0.889),
    flipU = toolkit.rand() < 0.5;
  for (const [z, v, A, j] of GALLERY_FLOOR_CLIP_RECTS) {
    let clippedPoly = clipGalleryPolygonToHalfPlane(quadCorners, 0, z, 1);
    clippedPoly = clipGalleryPolygonToHalfPlane(clippedPoly, 0, A, -1);
    clippedPoly = clipGalleryPolygonToHalfPlane(clippedPoly, 1, v, 1);
    clippedPoly = clipGalleryPolygonToHalfPlane(clippedPoly, 1, j, -1);
    if (clippedPoly.length < 3) continue;
    const baseIndex = positions.length / 3;
    for (const [P, L, T, X] of clippedPoly) {
      positions.push(P, litterY, L);
      uvs.push(flipU ? 1 - T : T, flipU ? 1 - X : X);
      const vertShade = baseShade * toolkit.between(0.81, 1);
      vertexShades.push(vertShade, vertShade, vertShade);
    }
    for (let P = 2; P < clippedPoly.length; P++) indices.push(baseIndex, baseIndex + P - 1, baseIndex + P);
  }
  if (!indices.length) return;
  const geometry = createIndexedUvGeometry(positions, uvs, indices);
  geometry.setAttribute("color", new Float32BufferAttribute(vertexShades, 3));
  const litterMesh = new Mesh(
    geometry,
    toolkit.kit.mat("litter-" + litterType, 16777215, {
      map: "/art/litter-" + litterType + ".webp",
      ...LITTER_MATERIAL_OPTIONS[litterType],
    }),
  );
  litterMesh.userData.noShadow = litterMesh.userData.noBake = true;
  parentGroup.add(litterMesh);
}
function addSweepingsLitter(parentGroup, toolkit) {
  const sweepGroup = addGalleryAnchor(parentGroup, 0, GALLERY_DECK_Y, 0);
  sweepGroup.name = "Balayures";
  const { pick: randPick, between: randBetween, rand: randFn } = toolkit,
    debrisPositions = [],
    debrisUvs = [],
    debrisIndices = [],
    debrisColors = [];
  function addDebrisShard(p, b, h, m, w) {
    const g = randFn() * 2 * PI,
      y = randPick([3, 4, 4, 5, 6]),
      M = new Color(randPick([10848361, 15851452, 15128511, 12627342, 9009258, 14605004, 9612698])),
      z = w ? 0.009 : m * randBetween(0.21, 0.573),
      v = randFn(),
      A = debrisPositions.length / 3;
    for (let j = 0; j < y; j++) {
      const S = (j * PI * 2) / y + g,
        D = cos(S) * m * randBetween(0.67, 1),
        P = -sin(S) * m * randBetween(0.51, 1.08),
        L = p + D,
        T = h + P,
        X = b + z * randBetween(0.63, 1.4);
      debrisPositions.push(L, X, T, L, X, T, p + D * 0.88, b, h + P * 0.88);
      debrisUvs.push(v + D, v + P, D, v + z, D, v);
      for (const q of [0.986, 0.719, 0.341]) debrisColors.push(M.r * q, M.g * q, M.b * q);
    }
    for (let j = 0; j < y; j++) {
      const S = A + j * 3,
        D = A + ((j + 1) % y) * 3;
      if (j >= 2) debrisIndices.push(A, S - 3, S);
      debrisIndices.push(S + 1, S + 2, D + 1, D + 1, S + 2, D + 2);
    }
  }
  const patchSpecs = [
    [1.71, -16.893, 1.49, 0.516, "leaves"],
    [2.875, -17.266, 0.88, 0.71, "squalor"],
    [4.858, -14.399, 0.863, 0.683, "squalor"],
    [1.639, -13.952, 1.811, 0.564, "leaves"],
    [3.101, -11.201, 1.503, 0.645, "sweepings"],
    [4.175, -10.332, 0.912, 0.658, "squalor"],
    [3.523, -8.591, 1.691, 0.914, "leaves"],
    [1.745, -6.801, 0.963, 0.877, "leaves"],
    [4.502, -5.529, 0.646, 0.911, "sweepings"],
    [1.736, -4.315, 1.097, 0.572, "squalor"],
    [3.185, -1.695, 1.461, 0.862, "sweepings"],
    [1.595, 0.248, 1.929, 0.891, "leaves"],
    [3.726, 1.547, 1.579, 0.611, "squalor"],
    [3.325, 2.967, 1.121, 0.479, "squalor"],
    [1.628, 5.5, 0.87, 0.54, "sweepings"],
    [2.059, 7.785, 1.298, 0.549, "leaves"],
    [4.029, 7.453, 1.471, 0.921, "squalor"],
    [1.677, 9.801, 1.915, 0.8, "leaves"],
    [3.194, 11.44, 1.39, 0.592, "squalor"],
    [1.716, 12.41, 0.989, 0.692, "sweepings"],
    [3.275, 14.641, 1.719, 0.693, "leaves"],
    [1.73, 16.912, 1.52, 1.157, "squalor"],
    [4.82, 17.227, 1.239, 0.751, "sweepings"],
  ];
  for (const [p, [b, h, m, w, g]] of patchSpecs.entries()) {
    const y = g === "leaves" ? randBetween(1.34, 1.92) : randBetween(0.986, 2.278);
    addLitterDecal(toolkit, sweepGroup, g, b, h, m, w, y, 4 + (p % 3));
    addLitterDecal(toolkit, sweepGroup, "grit", b, h, m * 1.63, w * 1.927, y + 0.1, 1 + (p % 3));
    addLitterDecal(toolkit, sweepGroup, "mud", b, h, m * 1.57, w * 2.113, y + PI * 0.267, 0);
    for (let M = 0; M < 29; M++) {
      const z = (randFn() + randFn() - 1) * m,
        v = (randFn() + randFn() - 1) * w,
        A = b + cos(y) * z + sin(y) * v,
        j = h - sin(y) * z + cos(y) * v;
      if (A < 1.368 || A > 5.33 || abs(j) > 17.364 || (A > 3.32 && j > 8.38 && j < 15.915)) continue;
      const S = 0.013 + 0.085 * randFn() ** 3;
      addDebrisShard(A, 0, j, S, randFn() < 0.52);
    }
  }
  for (let p = 0; p < 43; p++)
    addLitterDecal(
      toolkit,
      sweepGroup,
      p % 3 === 0 ? "mud" : "grit",
      randBetween(1.75, 3.22),
      -17.12 + 0.806 * p,
      randBetween(0.991, 2.173),
      randBetween(1.25, 2.131),
      randBetween(-1.32, 1.55),
      2 + (p % 4),
    );
  for (let p = 0; p < 26; p++) {
    const b = p % 4 === 0 ? 3.763 : 5.225,
      h = (GALLERY_DECK_Y * (p + 1)) / 26 - GALLERY_DECK_Y,
      m = 8.5 + 0.28 * (p + 0.5);
    for (let w = 0; w < 4; w++)
      addDebrisShard(
        b + randBetween(-0.147, 0.139),
        h,
        m + randBetween(-0.088, 0.076),
        randBetween(0.014, 0.047),
        true,
      );
  }
  const debrisGeometry = createIndexedUvGeometry(debrisPositions, debrisUvs, debrisIndices);
  debrisGeometry.setAttribute("color", new Float32BufferAttribute(debrisColors, 3));
  const debrisMesh = new Mesh(debrisGeometry, toolkit.kit.mat("concrete"));
  debrisMesh.userData.noBake = true;
  sweepGroup.add(debrisMesh);
  for (const [p, b, h] of [
    [3.163, -7.207, 7],
    [3.213, 3.13, 10],
    [3.153, 8.012, 5],
    [2.857, 14.006, 9],
  ])
    for (let m = 0; m < h; m++) {
      const w = randBetween(0.082, 0.674),
        g = addGalleryAnchor(
          sweepGroup,
          p + randBetween(-0.44, 0.029),
          0.008 + m * 0.0022,
          b + randBetween(-0.447, 0.461),
          randBetween(-0.55, 0.552),
        ),
        y = toolkit.slab(
          g,
          randPick(["grey", "sage", "teal", "grey"]),
          11707536,
          0,
          0,
          0,
          randBetween(0.022, 0.082),
          0.016,
          w,
          [randBetween(0.01, 0.65), 0.027, 0.179, 0.769],
        );
      y.rotation.z = randBetween(-0.104, 0.167);
      y.rotation.x = randBetween(-0.055, 0.019);
    }
}
function addAbandonedObjects(parentGroup, toolkit) {
  const abandonedGroup = addGalleryAnchor(parentGroup);
  abandonedGroup.name = "Objets abandonnés";
  const clutterPlacer = createLitterPlacer(abandonedGroup, toolkit.kit, GALLERY_DECK_Y, 74399);
  for (const [d, u, x, l, a] of [
    [1.688, 16.951, 0.431, 0.497, 0.243],
    [1.754, 16.549, 0.344, 0.29, -0.117],
    [4.433, 7.655, 0.51, 0.598, 0.464],
    [4.02, 7.798, 0.38, 0.379, -0.447],
    [3.216, 2.279, 0.394, 0.326, 0.56],
    [1.642, -4.191, 0.311, 0.257, 0.95],
    [4.461, -11.179, 0.413, 0.493, 1.199],
    [4.886, -14.439, 0.429, 0.534, -0.732],
  ]) {
    clutterPlacer.sack(d, u, x, l, a);
    if (l > 0.34) toolkit.block(d, u, x * 0.77, x * 0.722, a, 4.5, 9);
  }
  for (const [d, [u, x, l, a, n]] of [
    [2.763, -16.219, 0.413, 3],
    [3.111, -16.404, -1.432, 1, true],
    [3.77, -15.197, 1.739, 0],
    [1.884, -15.163, -0.581, 2],
    [1.646, -9.198, -0.541, 2],
    [4.182, -5.457, 0.667, 1],
    [2.962, -1.39, 0.371, 3],
    [1.836, 1.83, -0.137, 0],
    [2.731, 6.972, 1.608, 3],
    [4.019, 7.568, 0.325, 2],
    [1.767, 10.719, 1.968, 0],
    [2.872, 14.028, 1.719, 1],
    [1.912, 16.97, -2.61, 2],
  ].entries())
    clutterPlacer.can(u, x, l, a, !n, d % 4 === 0 ? 0.73 : 0.051);
  for (const [d, u, x, l, a, n] of [
    [3.424, -16.267, 0.373, 2, true],
    [3.823, -16.36, -1.403, 0],
    [1.725, -7.874, 1.496, 1, false, true],
    [4.637, 1.21, 0.84, 3, true],
    [3.427, 4.977, 1.613, 1],
    [1.791, 9.094, -0.578, 3],
    [3.021, 12.813, 1.874, 1, false, true],
    [4.96, 17.225, 2.17, 0],
  ])
    clutterPlacer.bottle(d, u, x, l, !a, n);
  for (const [d, u, x, l, a] of [
    [2.636, -16.538, 0.21, 0.313, 0],
    [3.177, -16.057, -1.241, 0.106, 2],
    [4.124, -14.468, 0.29, 0.177, 4],
    [1.859, -12.631, -1.393, 0.202, 5],
    [3.306, -11.922, -0.617, 0.191, 3],
    [2.387, -6.188, 0.538, 0.281, 0],
    [2.984, -4.311, -0.321, 0.14, 4],
    [4.351, 2.149, 1.441, 0.183, 2],
    [3.198, 2.579, 1.33, 0.18, 4],
    [3.079, 6.81, -0.776, 0.152, 2],
    [4.708, 7.649, 0.37, 0.277, 3],
    [1.869, 10.287, 0.63, 0.183, 1],
    [1.894, 10.143, 0.21, 0.178, 4],
    [3.071, 14.171, 0.107, 0.166, 2],
    [2.16, 15.193, 0.54, 0.158, 5],
    [2.946, 16.878, -0.14, 0.244, 5],
  ])
    clutterPlacer.sheet(d, u, l, l * 1.32, x, a);
  for (let d = 0; d < 49; d++) {
    const u = toolkit.between(0.053, 0.133);
    clutterPlacer.sheet(
      toolkit.between(1.69, 3.242),
      toolkit.between(-17.23, 17.23),
      u,
      u * toolkit.between(0.69, 1.64),
      toolkit.between(-PI, PI),
      d % 6,
      true,
    );
  }
  clutterPlacer.finish();
}
function addWaveTileWallWithDamage(toolkit, parentGroup, bayIndex) {
  const crackSpecs = {
      1: [0.704, 0.391, 0.19],
      3: [0.29, 0.168, 0.141],
      5: [0.511, 0.81, 0.072],
      8: [0.176, 0.726, 0.132],
      9: [0.816, 0.293, 0.059],
    },
    tileColor = bayIndex === 3 ? 12102548 : 15656921,
    crackSpec = crackSpecs[bayIndex],
    addTileStrip = (i, p, b, h) =>
      toolkit.slab(
        parentGroup,
        "wave",
        tileColor,
        3.493 * (i + b * 0.5 - 0.5),
        4.387 + 0.382 * (p + h * 0.5 - 0.5),
        0.269,
        3.493 * b,
        0.382 * h,
        0.018,
        [i, p, b, h],
      );
  if (!crackSpec) {
    addTileStrip(0, 0, 1, 1);
    return;
  }
  const [crackCenterU, crackCenterV, crackAmplitude] = crackSpec,
    rng = toolkit.kit.rng(7405622 + bayIndex),
    rowCount = 12,
    cellsPerWidth = 108;
  for (let i = 0; i < rowCount; i++) {
    const p = crackCenterU + 0.022 * cos(i * 1.73),
      b = (i + 0.5) / rowCount,
      h = crackAmplitude * (0.29 + rng() * 0.31) * max(0, 1 - ((b - crackCenterV) / 0.539) ** 2);
    if (h < 0.006) {
      addTileStrip(0, i / rowCount, 1, 1 / rowCount);
      continue;
    }
    const m = floor((p - h) * cellsPerWidth),
      w = floor((p + h) * cellsPerWidth) + 1;
    addTileStrip(0, i / rowCount, m / cellsPerWidth, 1 / rowCount);
    addTileStrip(w / cellsPerWidth, i / rowCount, 1 - w / cellsPerWidth, 1 / rowCount);
    for (let g = m; g < w; g++) {
      const y = rng(),
        M = 3.493 * ((g + 0.5) / cellsPerWidth - 0.5),
        z = 4.387 + 0.382 * (b - 0.5);
      if (y < 0.16) {
        const v = addTileStrip(
          (g + 0.056) / cellsPerWidth,
          (i + 0.028) / rowCount,
          0.91 / cellsPerWidth,
          0.886 / rowCount,
        );
        v.rotation.x = (rng() - 0.5) * 0.371;
        v.rotation.z = (rng() - 0.5) * 0.477;
      } else if (y < 0.371) {
        const v = toolkit.box(
          parentGroup,
          "screed",
          12034693,
          M,
          z,
          0.261,
          0.029,
          0.013 + rng() * 0.017,
          0.011,
        );
        v.rotation.z = rng() - 0.5;
        v.userData.uvOffset = [rng(), rng()];
      }
    }
  }
}
function addEfflorescenceStains(parentGroup, toolkit) {
  const { between: randBetween, pick: randPick } = toolkit,
    stainGroup = addGalleryAnchor(parentGroup);
  stainGroup.name = "Efflorescences";
  const leachMaterial = toolkit.kit.mat("roofLeach", 16777215, {
      map: "/art/roof-weather.webp",
      side: 2,
      roughness: 0.98,
      alphaTest: 0.018,
      transparent: true,
      opacity: 0.637,
      depthWrite: false,
    }),
    stainPositions = [],
    stainUvs = [],
    stainIndices = [],
    stainColors = [];
  function addStainQuad(i, p, b, h, m, w, g = 0) {
    const y = stainPositions.length / 3,
      M = toolkit.rand() > 0.5;
    for (const [z, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const A = (z - 0.5) * h;
      stainPositions.push(i + A * sin(g), p + (v - 0.5) * m, b + A * cos(g));
      stainUvs.push((w % 2) * 0.5 + 0.008 + 0.484 * (M ? 1 - z : z), (w < 2 ? 0.5 : 0) + 0.006 + 0.488 * v);
      stainColors.push(0.902, 0.822, 0.751);
    }
    stainIndices.push(y, y + 1, y + 2, y, y + 2, y + 3);
  }
  for (let i = -5; i < 5; i++) {
    const p = (i + 0.5) * 3.5;
    for (let h = 0; h < 7; h++) {
      const m = randBetween(-1.37, 1.37),
        w = h < 3 ? randBetween(0.291, 0.692) : randBetween(0.038, 0.148),
        g = randPick([0, 1, 1, 2, 2, 3]);
      addStainQuad(1.069, 4.381, p + m, w, 0.356, g);
      if (h % 3 !== 1) addStainQuad(1.143, 8.658, p - m, w * 0.86, 0.31, g);
    }
    const b = p + 1.75;
    if (!(b > 17.1))
      for (let h = 0; h < 3; h++) {
        const m = randBetween(-0.147, 0.147);
        addStainQuad(
          1.127,
          randBetween(0.731, 2.567),
          b + m,
          0.125,
          randBetween(0.294, 0.897),
          randPick([0, 2, 3]),
        );
        addStainQuad(
          1.244,
          randBetween(5.36, 6.51),
          b + 0.33 * m,
          0.081,
          randBetween(0.19, 0.654),
          randPick([0, 1, 2]),
        );
        addStainQuad(
          1.35 + m,
          randBetween(0.819, 2.407),
          b - 0.222,
          0.124,
          randBetween(0.211, 0.651),
          randPick([0, 3]),
          PI / 2,
        );
      }
  }
  for (let i = 0; i < 6; i++) {
    const p = 8.65 + i * 1.4;
    addStainQuad(5.497, (p - 8.5) * 0.6346 + 0.679, p, 0.364, 0.786, 2);
  }
  for (let i = 0; i < 14; i++) {
    const p = 6.25 - 1.5 * i;
    addStainQuad(3.501, 7.079, p + randBetween(-0.331, 0.331), 0.381, 0.068, 1);
  }
  const stainGeometry = createIndexedUvGeometry(stainPositions, stainUvs, stainIndices);
  stainGeometry.setAttribute("color", new Float32BufferAttribute(stainColors, 3));
  const stainMesh = new Mesh(stainGeometry, leachMaterial);
  stainMesh.userData.noShadow = stainMesh.userData.noBake = true;
  stainMesh.renderOrder = 2;
  stainGroup.add(stainMesh);
}
function addTechnicalRoom(parentGroup, toolkit) {
  const {
      box: addBox,
      rod: addRod,
      between: randBetween,
      tube: addTube,
      band: addBand,
      ribbon: addRibbon,
    } = toolkit,
    roomGroup = addGalleryAnchor(parentGroup, 3.575, 0, 8.5, GALLERY_QUARTER_TURN);
  roomGroup.name = "Local technique";
  const floorSlabBand = addBand(
    roomGroup,
    "damaged",
    13483681,
    [
      [0.317, 0, 0.317, 0.021],
      [7.274, 0, 7.274, 4.413],
    ],
    0,
    0,
    0.15,
  );
  floorSlabBand.userData.coating = 2;
  addRibbon(roomGroup, "concrete", 13416596, 0.181, 0.019, 7.252, 4.497, 0.067, 0.135, 0.071);
  addRibbon(roomGroup, "iron", 9466977, 0.307, 0.022, 7.273, 4.426, 0.078, 0.031, 0.067);
  addBox(roomGroup, "concrete", 10457212, 3.883, 0.078, 0.064, 6.771, 0.152, 0.108);
  const doorwayGroup = addGalleryAnchor(parentGroup, 4.5, 0, 15.78);
  addBox(doorwayGroup, "plaster", 13746856, 0, 2.166, -0.077, 1.996, 4.332, 0.153).userData.coating = 2;
  addBox(doorwayGroup, "concrete", 10589305, 0, 0.076, -0.073, 1.993, 0.152, 0.193);
  addBox(doorwayGroup, "iron", 7695184, -0.953, 2.169, -0.005, 0.074, 4.324, 0.049);
  placeGraffitiDecal(doorwayGroup, toolkit.kit, "t9", 0.059, 1.423, 0.001, 0, 1.334, 0.877, -0.091);
  const cabinetGroup = addGalleryAnchor(roomGroup, 5.545, 0, 0.089);
  addBox(cabinetGroup, "iron", 4208428, 0, 1.103, 0.011, 1.691, 2.206, 0.037);
  for (const p of [-1, 1]) {
    addBox(cabinetGroup, "iron", GALLERY_IRON_COLOR, p * 0.814, 1.123, 0.023, 0.091, 2.245, 0.067);
    const b = addGalleryAnchor(cabinetGroup, p * 0.381, 0, 0.039),
      h = p < 0 ? 9346956 : 10134669;
    addBox(b, "iron", 4472882, 0, 1.063, 0, 0.742, 2.046, 0.026);
    for (const w of [-1, 1]) {
      const g = addBox(b, "iron", h, w * 0.338, 1.082, 0.019, 0.069, 2.094, 0.034);
      g.userData.uvOffset = [toolkit.rand(), toolkit.rand()];
    }
    for (const w of [0.107, 0.797, 2.062]) addBox(b, "iron", h, 0, w, 0.019, 0.649, 0.114, 0.036);
    addBox(b, "paint", 8622971, 0, 0.464, 0.018, 0.611, 0.586, 0.018);
    for (const w of [-0.261, 0.261]) addBox(b, "iron", 7366746, w, 0.461, 0.031, 0.026, 0.577, 0.024);
    for (let w = 0; w < 20; w++) {
      if (p > 0 && (w === 6 || w === 7 || w === 9)) continue;
      const g = addBox(b, w === 12 ? "rust" : "iron", h, 0, 0.884 + w * 0.057, 0.022, 0.616, 0.076, 0.019);
      g.userData.uvOffset = [p * 0.141, w * 0.079];
      g.rotation.x = -0.742 + randBetween(-0.05, 0.08);
      if (p > 0 && w === 8) {
        g.rotation.z = -0.13;
        g.rotation.x = -1.24;
        g.position.z += 0.011;
      }
    }
    for (const w of [0.307, 1.816]) {
      addRod(b, "rust", GALLERY_RUST_COLOR, [p * 0.38, w - 0.089, 0.03], [p * 0.38, w + 0.089, 0.03], 0.018);
      addBox(b, "rust", 11834229, p * 0.272, w, 0.041, 0.199, 0.043, 0.009);
      for (const g of [0.209, 0.329])
        addRod(b, "metal", 9402194, [p * g, w, 0.043], [p * g, w, 0.052], 0.008, 6);
    }
    const m = addGalleryAnchor(b, -p * 0.331, 0.928, 0.041);
    for (const w of [0, 0.101]) addRod(m, "metal", GALLERY_RUST_COLOR, [0, w, 0], [0, w, 0.045], 0.009);
    addRod(m, "metal", 11439710, [0, -0.013, 0.044], [0, 0.115, 0.044], 0.013);
    addRod(b, "iron", 6445389, [-p * 0.321, 0.821, 0.034], [-p * 0.321, 0.821, 0.069], 0.013, 8);
  }
  addBox(cabinetGroup, "iron", 9736825, 0, 2.177, 0.034, 1.729, 0.082, 0.084);
  addBox(cabinetGroup, "rust", 9466971, 0, 2.228, 0.038, 1.776, 0.028, 0.105);
  const latchGroup = addGalleryAnchor(cabinetGroup, 0.011, 0.819, 0.105);
  latchGroup.rotation.z = -0.213;
  addBox(latchGroup, "rust", 12098673, 0, 0, 0, 0.22, 0.043, 0.013);
  addBox(latchGroup, "metal", 9924676, 0, -0.066, 0.022, 0.073, 0.064, 0.034);
  addTube(
    latchGroup,
    "metal",
    9602408,
    [
      [-0.024, -0.042, 0.022],
      [-0.024, 0.003, 0.022],
      [0, 0.016, 0.018],
      [0.021, 0.001, 0.005],
      [0.021, -0.043, 0.006],
    ],
    0.008,
    9,
  );
  const pipeGroup = addGalleryAnchor(roomGroup, 6.831, 0, 0.115);
  addRod(pipeGroup, "rust", 13085830, [0, 0.043, 0], [0, 4.143, 0], 0.024);
  for (const p of [0.176, 0.986, 1.7, 2.617, 3.81]) {
    addRod(pipeGroup, "iron", 9930099, [0, p - 0.018, 0], [0, p + 0.018, 0], 0.035, 9);
    addBox(pipeGroup, "iron", 9468769, 0, p, -0.031, 0.109, 0.032, 0.018);
  }
  addBox(pipeGroup, "iron", GALLERY_IRON_COLOR, 0, 1.821, 0.011, 0.149, 0.174, 0.071);
  addBox(pipeGroup, "rust", 9141090, 0, 1.821, 0.047, 0.141, 0.161, 0.017);
  for (const p of [-0.054, 0.054])
    for (const b of [1.764, 1.882])
      addRod(pipeGroup, "metal", 8873549, [p, b, 0.054], [p, b, 0.059], 0.008, 6);
  placeGraffitiDecal(roomGroup, toolkit.kit, "t6", 3.24, 0.963, 0.075, 0, 1.284, 0.748, -0.062);
}
function populateGalleryLevel(parentGroup, kit) {
  addGalleryArcadesAndStair(parentGroup, kit);
  addTechnicalRoom(parentGroup, createGalleryToolkit(kit, 3488116));
  addChangingCabinRow(parentGroup, createGalleryToolkit(kit, 6577425));
  addForgottenLaundry(parentGroup, createGalleryToolkit(kit, 6592792));
  addLeaksAndIvy(parentGroup, createGalleryToolkit(kit, 1256124));
  addPhotographerStation(parentGroup, createGalleryToolkit(kit, 7482293));
  addSweepingsLitter(parentGroup, createGalleryToolkit(kit, 9872344));
  addAbandonedObjects(parentGroup, createGalleryToolkit(kit, 2288994));
  addEfflorescenceStains(parentGroup, createGalleryToolkit(kit, 4483839));
}
const YARD_GROUND_Y = -1.5,
  YARD_TAU = Math.PI * 2,
  yardVec3 = (px, py, pz) => new Vector3(px, py, pz),
  YARD_UP_AXIS = yardVec3(0, 1, 0),
  yardPolarVec = (angle, radius, height) =>
    yardVec3(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
class YardGeometryBatch {
  p = [];
  uv = [];
  c = [];
  indices = [];
  vertex(o, t, f, d, u = 1) {
    this.p.push(o.x, o.y, o.z);
    this.uv.push(t, f);
    this.c.push(d.r * u, d.g * u, d.b * u);
  }
  strip(o, t, f) {
    for (let d = 0; d < f; d++, o++, t++) this.indices.push(o, o + 1, t, t, o + 1, t + 1);
  }
  emit(o, t, f = false, d = false) {
    if (!this.p.length) return;
    const u = new BufferGeometry();
    for (const [l, a, n] of [
      ["position", this.p, 3],
      ["uv", this.uv, 2],
      ["color", this.c, 3],
    ])
      u.setAttribute(l, new Float32BufferAttribute(a, n));
    u.setIndex(this.indices);
    u.computeVertexNormals();
    const x = new Mesh(u, t);
    x.userData.noShadow = f;
    x.userData.interior = d;
    o.add(x);
  }
  tube(o, t, f, d, u = 5) {
    let x = new Color(d),
      l,
      a = 0;
    for (let n = 0; n < o.length; n++) {
      const e = n / (o.length - 1),
        s = o[Math.min(o.length - 1, n + 1)]
          .clone()
          .sub(o[Math.max(0, n - 1)])
          .normalize();
      if (!l) l = Math.abs(s.y) < 0.9 ? YARD_UP_AXIS : yardVec3(1, 0, 0);
      const c = s.clone().cross(l).normalize();
      l = c.clone().cross(s);
      if (n) a += o[n].distanceTo(o[n - 1]);
      const i = (1 - e) * t + e * f,
        p = this.p.length / 3;
      for (let b = 0; b <= u; b++) {
        const h = (b * YARD_TAU) / u,
          m = o[n]
            .clone()
            .addScaledVector(l, i * Math.cos(h))
            .addScaledVector(c, i * Math.sin(h));
        this.vertex(m, (b * YARD_TAU * t) / u, a, x);
      }
      if (n) this.strip(p - u - 1, p, u);
    }
  }
}
const YARD_LEAF_ATLAS = [
  [8, 3, 350, 1022, 0.53],
  [354, 4, 961, 1022, 0.33],
  [966, 6, 1532, 1022, 0.51],
  [1, 1025, 759, 1531, 0.5],
  [771, 1025, 1535, 1534, 0.5],
  [0, 1539, 748, 2047, 0.5],
  [762, 1539, 1536, 2047, 0.5],
  [2, 2049, 704, 2526, 0.48],
  [718, 2049, 1536, 2516, 0.46],
  [1, 2532, 719, 3066, 0.52],
  [743, 2521, 1536, 3066, 0.56],
];
function addYardAtlasLeaf(
  geoBatch,
  atlasIdx,
  origin,
  lengthDir,
  twistAngle,
  widthSigned,
  tintHex,
  curl = 0.1,
  segments = 1,
) {
  const [uMin, vMin, uMax, vMax, anchorU] = YARD_LEAF_ATLAS[atlasIdx],
    tintColor = new Color(tintHex),
    flipped = widthSigned < 0,
    halfWidth = (Math.abs(widthSigned) * (uMax - uMin)) / (vMax - vMin),
    sideDir = yardPolarVec(twistAngle, 1, 0),
    normalDir = sideDir.clone().cross(lengthDir).normalize();
  sideDir.copy(lengthDir).normalize().cross(normalDir);
  const uStart = flipped ? uMax : uMin,
    uEnd = flipped ? uMin : uMax,
    vStart = atlasIdx > 8 ? vMin : vMax,
    vEnd = atlasIdx > 8 ? vMax : vMin;
  for (let rowIdx = 0; rowIdx <= segments; rowIdx++) {
    const rowT = rowIdx / segments,
      baseIndex = geoBatch.p.length / 3;
    for (let colIdx = 0; colIdx <= segments; colIdx++) {
      const colT = colIdx / segments,
        centered = colT - (flipped ? 1 - anchorU : anchorU),
        vertexPos = origin
          .clone()
          .addScaledVector(lengthDir, rowT)
          .addScaledVector(sideDir, centered * halfWidth)
          .addScaledVector(
            normalDir,
            curl * halfWidth * (4 * centered * centered + 0.35 * rowT * rowT + 0.48 * rowT * centered),
          ),
        shade = atlasIdx >= 3 && atlasIdx <= 6 ? 0.09 + rowT * rowT * 0.69 : 0.48 + rowT * 0.46;
      geoBatch.vertex(
        vertexPos,
        (uStart + (uEnd - uStart) * colT) / 1536,
        1 - (vStart + (vEnd - vStart) * rowT) / 3072,
        tintColor,
        shade,
      );
    }
    if (rowIdx) geoBatch.strip(baseIndex - segments - 1, baseIndex, segments);
  }
}
function scatterPerimeterFoliage(parentGroup, ctx) {
  const foliageGeo = new YardGeometryBatch(),
    rng = ctx.rng(93571),
    leafTints = [14078664, 11319740, 13290940, 11118738, 11646388, 13096892],
    addClump = (x, l, a, n) => {
      const e = a * (0.83 + rng() * 0.49) * (rng() < 0.5 ? -1 : 1),
        s = Math.atan2(-x, l) + 0.45 * (rng() - 0.5);
      addYardAtlasLeaf(
        foliageGeo,
        n,
        yardVec3(x, YARD_GROUND_Y - 0.09, l),
        yardVec3(0, a, 0),
        s,
        e,
        leafTints[Math.floor(rng() * 6)],
        (rng() - 0.5) * 0.24,
        2,
      );
    };
  for (let x = 0; x < 124; x++) {
    const l = (YARD_TAU * (x + rng())) / 124,
      a = 49 + rng() * 23,
      n = Math.cos(l) * a,
      e = Math.sin(l) * a,
      s = 5 + 7 * rng() + 2.1 * Math.cos(l * 8);
    addClump(n, e, s, x % 4 === 0 ? 0 : (x % 2) + 1);
  }
  for (const [x, l, a, n] of [
    [-48, -16, 8, 7],
    [-34, -33, 12, 7],
    [-23, -38, 11, 5],
    [-5, -45, 10, 7],
    [15, -37, 14, 6],
    [20, -25, 14, 8],
    [29, 19, 10, 7],
    [20, 32, 16, 8],
    [-1, 33, 19, 6],
    [-35, 25, 16, 8],
    [-35, 6, 4.7, 2],
    [-32, -11, 4.3, 3],
    [-28, 13, 7, 5],
    [-29, -22, 5.5, 4],
  ])
    for (let e = 0; e < n; e++)
      addClump(x + 8 * (rng() - 0.5), l + 8 * (rng() - 0.5), a * (0.73 + rng() * 0.31), e % 3);
  foliageGeo.emit(parentGroup, getYardLeafMaterial(ctx), true);
}
function getYardLeafMaterial(ctx) {
  return ctx.mat("yardLeaf", 16777215, {
    map: "/env/yard/leaves.webp",
    roughness: 0.88,
    alphaTest: 0.315,
    side: 2,
  });
}
function addBrambleShrubs(parentGroup, ctx) {
  const stemGeo = new YardGeometryBatch(),
    leafGeo = new YardGeometryBatch(),
    bushSpecs = [
      [-18.64, -23.12, 8.17, 1, 7],
      [-18.7, 17.1, 9.3, 1, 7],
      [-20.8, 14.4, 6.12, 1, 8],
      [-20.3, -9.6, 4.74, 1, 7],
      [-19.9, 0.51, 3.8, 1, 8],
      [-17.9, -6.43, 4.4, 1, 7],
      [-23, 5.8, 5.26, 2, 7],
      [-23.6, -6.9, 3.94, 1, 8],
      [-22.4, -12.7, 4.72, 1, 8],
      [14.2, -4.58, 8.52, 2, 7],
      [17.31, -2.61, 4.2, 1, 8],
      [14.74, 9.68, 6.72, 1, 7],
      [13.6, -12.94, 7.23, 1, 8],
      [2.2, -40.17, 10.45, 2, 7],
      [-9.15, -38.71, 9.47, 1, 8],
    ];
  for (let bushIdx = 0; bushIdx < bushSpecs.length; bushIdx++) {
    const [baseX, baseZ, bushHeight, stemCount, leafAtlasIdx] = bushSpecs[bushIdx],
      rng = ctx.rng(42435 + bushIdx),
      stemTint = leafAtlasIdx === 7 ? 15390907 : 9598302,
      phase = rng() * YARD_TAU;
    for (let stemIdx = 0; stemIdx < stemCount; stemIdx++) {
      const stemHeight = bushHeight * (stemIdx === 0 ? 1 : 0.68 + rng() * 0.29),
        stemAngle = stemIdx * 2.4 + phase,
        stemBase = yardVec3(baseX, YARD_GROUND_Y - 0.04, baseZ).add(yardPolarVec(stemAngle, 0.12, 0)),
        stemDir = yardPolarVec(stemAngle, stemHeight * (0.05 + stemIdx * 0.076), stemHeight),
        stemPoints = [stemBase];
      for (let y = 1; y <= 6; y++) {
        const M = stemBase.clone().addScaledVector(stemDir, y / 7);
        stemPoints.push(M.add(yardPolarVec(rng() * YARD_TAU, stemHeight * 0.018, 0)));
      }
      stemGeo.tube(stemPoints, 0.016 * stemHeight, 0.009, stemTint, 7);
      for (let y = 0; y < 7; y++) {
        const M = stemPoints[2 + Math.floor(y * 0.56 + 0.69)],
          z = stemAngle + y * 2.34 + rng() * 0.56,
          v = stemHeight * (0.098 + 0.247 * rng()) * (0.63 + 0.37 * Math.sin(y * 0.52)),
          A = stemHeight * (0.21 + rng() * 0.25) * (1 - y / 8),
          j = M.clone().add(yardPolarVec(z, v * 0.41, A * 0.23)),
          S = j.clone().add(yardPolarVec(z + rng() - 0.5, v * 0.36, A * 0.39)),
          D = S.clone().add(yardPolarVec(z + rng() - 0.5, v * 0.24, A * 0.38));
        stemGeo.tube([M, j, S, D], stemHeight * 0.006, 0.004, stemTint, 5);
        for (let P = 0; P < 6; P++) {
          const L = z + (P - 2.5) * 1.12 + rng() * 0.49,
            T = P < 2 ? j : P < 5 ? S : D,
            X = T.clone().add(
              yardPolarVec(L, (0.04 + rng() * 0.13) * stemHeight, stemHeight * (rng() * 0.24 - 0.11)),
            ),
            q = T.clone()
              .lerp(X, 0.49)
              .add(yardPolarVec(L + 1, stemHeight * 0.025, stemHeight * 0.019));
          stemGeo.tube([T, q, X], 0.011, 0.003, stemTint, 3);
          if (!(rng() < 0.1))
            for (const [Y, V] of [
              [q, 0.51],
              [X, 0.88],
            ]) {
              const I = (0.072 + rng() * 0.107) * stemHeight,
                C = new Color(leafAtlasIdx === 7 ? 13423277 : 10662284);
              C.multiplyScalar((V + rng() * 0.34) * (0.58 + y * 0.09));
              const $ = 0.93 - rng() ** 2 * 1.51;
              addYardAtlasLeaf(
                leafGeo,
                leafAtlasIdx,
                Y,
                yardPolarVec(L, I * Math.sqrt(1 - $ * $), I * $),
                L + 1.57 + (rng() - 0.5) * 2.29,
                (P % 2 ? 1 : -1) * I,
                C,
                0.13,
                2,
              );
            }
        }
      }
    }
  }
  stemGeo.emit(parentGroup, ctx.mat("wood"));
  leafGeo.emit(parentGroup, getYardLeafMaterial(ctx));
}
function getPoplarBarkMaterial(ctx) {
  return ctx.mat("yardPoplarBark", 16777215, {
    map: "/env/yard/bark.webp",
    normalMap: "/env/yard/bark-n.webp",
    repeat: true,
    roughness: 0.89,
    bump: 0.94,
  });
}
function growPoplarTrunk(parentGroup, ctx, controlPoints, seed) {
  const barkGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    woodGeo = new YardGeometryBatch(),
    spine = new CatmullRomCurve3(controlPoints, false, "catmullrom", 0.57).getPoints(
      (controlPoints.length - 1) * 6,
    ),
    rng = ctx.rng(seed + 4723),
    phase = rng() * YARD_TAU,
    basePoint = spine[0],
    ringSegments = seed === 91473 ? 34 : 24,
    barkTint = new Color(13286304),
    trunkHeight = spine[spine.length - 1].y - basePoint.y;
  function trunkRadiusAt(g) {
    return (
      0.163 * (1 - (g / trunkHeight) * 0.84) +
      0.14 * Math.exp(-g * 3.35) +
      0.032 * Math.exp(-((g - 1.11) ** 2) * 7) +
      0.017 * Math.exp(-((g - 3.54) ** 2) * 12)
    );
  }
  const ringPoints = [];
  let frameNormal = yardVec3(1, 0, 0),
    arcLength = 0.24 * rng();
  for (let g = 0; g < spine.length; g++) {
    const y = spine[g],
      M = y.y - basePoint.y,
      z = spine[Math.min(g + 1, spine.length - 1)]
        .clone()
        .sub(spine[Math.max(g - 1, 0)])
        .normalize(),
      v = z.clone().cross(frameNormal).normalize();
    frameNormal = v.clone().cross(z).normalize();
    if (g) arcLength += spine[g - 1].distanceTo(y);
    const A = barkGeo.p.length / 3,
      j = [];
    for (let S = 0; S <= ringSegments; S++) {
      const D = S / ringSegments,
        P = D * YARD_TAU + Math.sin(M * 2.9) * 0.057,
        L = 0.075 * Math.cos(P * 7 + phase + 0.21 * M) + 0.047 * Math.sin(13 * P + 0.66 * Math.cos(M * 3.11)),
        T = 0.083 * Math.sin(P * 3 + phase + M * 0.8) + Math.cos(P * 2 + M) * 0.044,
        X = Math.exp(-1.65 * M) * 0.24 * Math.sin(P * 6),
        q = trunkRadiusAt(M) * (1 + L + T + X),
        Y = y
          .clone()
          .addScaledVector(frameNormal, q * Math.cos(P))
          .addScaledVector(v, q * Math.sin(P)),
        V = (0.55 + 0.47 * Math.min(1, M * 0.67)) * (0.91 + 1.47 * L);
      barkGeo.vertex(Y, D, arcLength * 0.76, barkTint, V);
      j.push(Y);
    }
    ringPoints.push(j);
    if (g) barkGeo.strip(A - ringSegments - 1, A, ringSegments);
  }
  const rootGeo = new YardGeometryBatch();
  for (let g = 0; g < 7; g++) {
    const y = phase + (g * YARD_TAU) / 7,
      M = spine[5].clone().add(yardPolarVec(y, 0.083, 0)),
      z = basePoint.clone().add(yardPolarVec(y, 0.229, 0.251 + rng() * 0.13)),
      v = basePoint.clone().add(yardPolarVec(y + 0.14, 0.45 + rng() * 0.38, -0.048)),
      A = new CatmullRomCurve3([M, z, v]).getPoints(5);
    rootGeo.tube(A, 0.09, 0.014, 9600093, 7);
  }
  for (const [g, y, M] of [
    [6, 4, 0.119],
    [13, 1, 0.063],
    [18, 29, 0.17],
    [22, 14, 0.32],
    [24, 4, 0.16],
  ]) {
    const z = ringPoints[g][y % ringSegments],
      v = z.clone().sub(spine[g]).normalize(),
      A = z
        .clone()
        .addScaledVector(v, M)
        .add(yardVec3(0, 0.039 + rng() * 0.131, 0)),
      j = spine[g].clone().lerp(z, 0.66);
    rootGeo.tube([j, z, A], 0.055, 0.021, 11835249, 7);
    const S = A.clone().addScaledVector(v, 0.009);
    woodGeo.tube([A, S], 0.021, 0.001, 12624259, 7);
    if (g === 22) {
      const D = A.clone().add(yardVec3(0.062, 0.066, 0.213));
      woodGeo.tube([A, D, D.clone().add(yardVec3(0.041, 0.125, 0.061))], 0.011, 0.003, 10121034);
    }
  }
  for (const [g, y] of [
    [0.28, 2.38],
    [1.84, 1.14],
    [-1.88, 1.86],
  ]) {
    const M = [];
    for (let z = 0; z <= 24; z++) {
      const v = (z * y) / 24,
        A = spine.findIndex((L) => L.y - basePoint.y >= v),
        j = A < 1 ? 0 : (basePoint.y + v - spine[A - 1].y) / (spine[A].y - spine[A - 1].y),
        S = A < 1 ? basePoint.clone() : spine[A - 1].clone().lerp(spine[A], j),
        D = g + 0.73 * Math.sin(3.2 * v + phase) + v * 0.47,
        P = S.add(yardPolarVec(D, trunkRadiusAt(v) + 0.016, 0));
      M.push(P);
      if (z % 3 === 0) {
        const L = 0.18 + rng() * 0.3;
        addYardIvyLeaf(
          ivyGeo,
          z < 13 ? 0 : z % 2 ? 1 : 2,
          P,
          yardVec3(0.037, -L, 0.081),
          yardPolarVec(D + Math.PI * 0.5, 1, 0.007),
          L * 0.82,
          9669207,
          0.18,
        );
      } else
        addYardIvyLeaf(
          ivyGeo,
          z % 4 ? 3 : 5,
          P,
          yardPolarVec(D, 0.057, -0.096),
          yardPolarVec(D + 1.28, 1, 0.17),
          0.109,
          9799764,
        );
    }
    woodGeo.tube(M, 0.012, 0.003, 7364676, 5);
  }
  for (let g = 0; g < rootGeo.uv.length; g += 2) {
    rootGeo.uv[g] *= 1.42;
    rootGeo.uv[g + 1] *= 0.82;
  }
  barkGeo.emit(parentGroup, getPoplarBarkMaterial(ctx));
  rootGeo.emit(parentGroup, getPoplarBarkMaterial(ctx));
  woodGeo.emit(parentGroup, ctx.mat("wood"));
  ivyGeo.emit(parentGroup, getYardIvyMaterial(ctx));
  return spine;
}
function growPoplarTree(parentGroup, ctx, centerZ, baseY, heightScale, spreadScale, outOffset, seed) {
  const barkGeo = new YardGeometryBatch(),
    leafGeo = new YardGeometryBatch(),
    bladeGeo = new YardGeometryBatch(),
    crownPoint = (m, w, g) =>
      yardVec3(
        -14.9 - g - outOffset,
        baseY + w * heightScale + ((g + outOffset) * 0.34) / 0.73,
        centerZ + (m - 3.5) * spreadScale - ((g + outOffset) * 0.6) / 0.73,
      ),
    trunkBase = yardVec3(-17.67 - outOffset, YARD_GROUND_Y - 0.04, centerZ - 2.27),
    trunkSpine = [
      trunkBase,
      yardVec3(trunkBase.x + 0.02, -0.61, trunkBase.z - 0.03),
      yardVec3(trunkBase.x - 0.07, 0.42, trunkBase.z - 0.06),
      crownPoint(3.3, -0.24, 2.73),
      crownPoint(3.35, 0.57, 2.7),
      crownPoint(3.26, 1.26, 2.81),
      crownPoint(3.34, 2.05, 2.65),
      crownPoint(3.56, 2.51, 2.67),
      crownPoint(3.45, 3.26, 2.51),
      crownPoint(3.59, 3.89, 2.62),
      crownPoint(3.71, 4.53, 2.56),
    ];
  function addCurvedTube(m, w, g, y, M, z) {
    const A = new CatmullRomCurve3(m, false, "catmullrom", 0.57).getPoints((m.length - 1) * z);
    barkGeo.tube(A, w, g, y, M);
    return A;
  }
  const trunkPath = growPoplarTrunk(parentGroup, ctx, trunkSpine, seed),
    branchSpecs = [
      [3, 0.64, 0.79, 2.64, 0.74],
      [3, 1.94, 0.97, 2.32, 0.83],
      [4, 2.63, 1.22, 1.87, 0.69],
      [4, 0.58, 1.68, 2.4, 0.74],
      [4, 1.46, 1.61, 3.42, 0.84],
      [5, 2.26, 2.14, 2.67, 0.88],
      [5, 0.84, 2.63, 2.16, 0.83],
      [6, 2.91, 2.71, 2.73, 0.69],
      [6, 1.43, 2.51, 3.12, 0.66],
      [7, 0.62, 3.54, 2.73, 0.59],
      [8, 3.04, 3.45, 2.26, 0.55],
      [9, 3.16, 4.12, 3.11, 0.61],
      [3, 4.51, 0.91, 2.09, 0.77],
      [4, 5.83, 0.77, 2.98, 0.86],
      [4, 6.46, 1.43, 3.29, 0.81],
      [4, 4.02, 1.59, 2.97, 0.78],
      [5, 5.24, 1.48, 2.67, 0.89],
      [5, 4.66, 2.2, 2.25, 0.84],
      [5, 5.79, 2.05, 3.49, 0.74],
      [6, 6.13, 2.6, 2.07, 0.69],
      [7, 5.2, 2.77, 3.18, 0.81],
      [7, 4.26, 3.07, 2.96, 0.68],
      [8, 6.22, 3.06, 2.73, 0.65],
      [8, 4.75, 3.58, 2.13, 0.53],
      [9, 3.91, 3.89, 2.43, 0.57],
      [10, 3.72, 4.41, 2.51, 0.61],
    ];
  for (let m = 0; m < branchSpecs.length; m++) {
    const [w, g, y, M, z] = branchSpecs[m],
      v = z * Math.sqrt(Math.abs(spreadScale) * heightScale),
      A = ctx.rng(seed + m),
      j = trunkPath[Math.min(trunkPath.length - 1, w * 6 + ((m * 3) % 5))],
      S = crownPoint(g, y, M),
      D = (g > 3.5 ? 1 : -1) * Math.sign(spreadScale),
      P = j
        .clone()
        .lerp(S, 0.29)
        .add(yardVec3((A() - 0.5) * 0.37, 0.03 + 0.14 * A(), D * 0.073)),
      L = j
        .clone()
        .lerp(S, 0.63)
        .add(yardVec3((A() - 0.5) * 0.31, -0.019 - A() * 0.154, D * 0.11)),
      T = L.clone()
        .lerp(S, 0.64)
        .add(yardVec3((A() - 0.5) * 0.12, -0.09, 0.037 * D)),
      X = addCurvedTube(
        [j, P, L, T, S],
        0.009 + (0.011 * (10 - w)) / 4,
        0.006,
        8481110,
        seed === 91473 ? 7 : 5,
        5,
      ),
      q = X[6 + (m % 5)],
      Y = q.clone().add(yardVec3(((m % 3) - 1) * 0.18, 0.16 * Math.cos(m * 0.5), 0.26 * D));
    addCurvedTube(
      [
        q,
        q
          .clone()
          .lerp(Y, 0.49)
          .add(yardVec3(0.012, 0.036, 0)),
        Y,
      ],
      0.008,
      0.003,
      8611919,
      3,
      2,
    );
    const V = m % 3 ? 8227674 : 10131046;
    if (m !== 8 && m !== 10 && m !== 11)
      addYardAtlasLeaf(leafGeo, 7, Y, yardVec3(0.083, 0.31, 0.16 * D), 1.57 + m * 0.74, 0.36, V, 0.13, 2);
    for (let I = 0; I < 4; I++) {
      const C = YARD_TAU * A(),
        $ = X[10 + I * 3],
        B = S.clone().add(yardPolarVec(C, v * (0.27 + A() * 0.56), v * (A() - 0.67))),
        Z = $.clone()
          .lerp(B, 0.52)
          .add(yardPolarVec(C + 1.57, 0.097, 0.1 * A() - 0.064));
      addCurvedTube([$, Z, B], 0.007, 0.0025, 9205335, 3, 2);
      for (let E = 0; E < 2; E++) {
        const F = E ? B : Z,
          N = v * (0.46 + A() * 0.37) * (D > 0 ? 0.89 : 1.038),
          W = C + (E ? 0.84 : -0.74),
          R = 0.4 + A() * 0.58,
          G = yardPolarVec(W, N * Math.sqrt(1 - R * R), N * R),
          _ = new Color([9869164, 11118459, 6980181, 11971439, 8623464][Math.floor(A() * 5)]);
        _.multiplyScalar(0.45 + 0.36 * E + 0.41 * A());
        addYardAtlasLeaf(
          leafGeo,
          A() < 0.13 ? 8 : 7,
          F,
          G,
          Math.PI * 0.5 + (A() - 0.5) * 2.59,
          N * (A() < 0.5 ? 1 : -1),
          _,
          0.103,
          2,
        );
      }
      if (I % 2) {
        const E = B.clone().add(yardPolarVec(C + 0.43, v * 0.26, -v * 0.14));
        barkGeo.tube([B, E], 0.0023, 0.0012, 10915691, 3);
        for (let F = 0; F < 6; F++) {
          const N = B.clone().lerp(E, F / 5),
            W = C + F * 2.39,
            R = new Color(F % 3 === 0 ? 9275193 : 6645796),
            G = yardPolarVec(W, v * (0.056 + 0.056 * A()), -v * (0.04 + A() * 0.08)),
            _ = yardPolarVec(W + 1.57, v * 0.032, v * (A() - 0.5) * 0.055),
            J = bladeGeo.p.length / 3,
            k = N.clone()
              .addScaledVector(G, 0.49)
              .add(yardVec3(0, 0.004, 0));
          bladeGeo.vertex(N, 0.5, 0, R, 0.57);
          bladeGeo.vertex(k.clone().sub(_), 0, 0.49, R, 0.91);
          bladeGeo.vertex(k.clone().add(_), 1, 0.49, R, 0.79);
          bladeGeo.vertex(k.clone().add(yardVec3(0, -0.004, 0)), 0.5, 0.49, R, 0.96);
          const y0 = N.clone().addScaledVector(G, 0.77);
          bladeGeo.vertex(y0.clone().addScaledVector(_, -0.62), 0.19, 0.77, R, 1.06);
          bladeGeo.vertex(y0.clone().addScaledVector(_, 0.62), 0.81, 0.77, R, 0.87);
          bladeGeo.vertex(N.clone().add(G), 0.5, 1, R, 1.12);
          for (const v0 of [0, 1, 3, 0, 3, 2, 1, 4, 3, 2, 3, 5, 3, 4, 6, 3, 6, 5])
            bladeGeo.indices.push(J + v0);
        }
      }
    }
  }
  for (let m = 0; m < barkGeo.uv.length; m += 2) {
    barkGeo.uv[m] *= 2.43;
    barkGeo.uv[m + 1] *= 1.18;
  }
  barkGeo.emit(parentGroup, getPoplarBarkMaterial(ctx));
  leafGeo.emit(parentGroup, getYardLeafMaterial(ctx));
  bladeGeo.emit(
    parentGroup,
    ctx.mat("yardLeafBlade", 16777215, {
      roughness: 0.92,
      side: 2,
    }),
  );
}
function addGrassTuft(geo, center, spread, bladeCount, rng) {
  const bladeTints = [9671493, 7567411, 12035160, 13347937, 12426846, 8484672, 8423230],
    bendPhase = rng() * YARD_TAU;
  for (let l = 0; l < bladeCount; l++) {
    const bladeAngle = rng() * YARD_TAU,
      bladeBase = center.clone().add(yardPolarVec(bladeAngle, spread * 0.23 * rng(), 0)),
      isTall = l % 10 === 0,
      bladeLen = spread * (isTall ? 1.15 + 0.45 * rng() : 0.44 + 0.53 * rng()),
      bendAmount = rng() * (isTall ? 0.23 : 0.87),
      bladeHalfWidth = isTall ? 0.0022 : 0.0012 + rng() * 0.004,
      widthDir = yardPolarVec(bladeAngle + 1.57 + (rng() - 0.5) * 1.6, bladeHalfWidth, 0),
      bladeColor = new Color(isTall ? 10389079 : bladeTints[Math.floor(rng() * bladeTints.length)]);
    let tipPoint;
    for (let m = 0; m <= 4; m++) {
      const w = m * 0.25,
        g = bladeBase
          .clone()
          .add(
            yardPolarVec(
              bladeAngle,
              bladeLen * (0.14 * w + bendAmount * w * w),
              bladeLen * w * (1 - 0.64 * bendAmount * w * w),
            ),
          )
          .add(yardPolarVec(bendPhase, bladeLen * 0.14 * w * w, 0)),
        y = isTall ? 0.95 - 0.3 * w : 1 - 0.96 * w * w,
        M = geo.p.length / 3,
        z = 0.15 + 0.88 * w;
      geo.vertex(g.clone().addScaledVector(widthDir, -y), 0, w, bladeColor, z);
      geo.vertex(g.clone().addScaledVector(widthDir, y), 1, w, bladeColor, z);
      if (m) geo.strip(M - 2, M, 1);
      tipPoint = g;
    }
    if (isTall) {
      const m = yardPolarVec(bladeAngle, bendAmount * bladeLen * 0.22, bladeLen * 0.11),
        w = tipPoint.clone().add(m),
        g = tipPoint.clone().lerp(w, 0.68);
      geo.tube([tipPoint, g, w], 0.002, 8e-4, 13940346, 3);
      for (let y = 0; y < 5; y++) {
        const M = y * 2.35,
          z = tipPoint.clone().lerp(w, y * 0.2),
          v = z
            .clone()
            .addScaledVector(m, 0.46)
            .add(yardPolarVec(M, 0.007, 0));
        geo.tube([z, v], 0.0022, 18e-5, 15058574, 3);
      }
    }
  }
}
function scatterGroundWeeds(parentGroup, ctx) {
  const weedLeafGeo = new YardGeometryBatch(),
    grassFieldGeo = new YardGeometryBatch(),
    interiorLeafGeo = new YardGeometryBatch(),
    interiorGrassGeo = new YardGeometryBatch(),
    rng = ctx.rng(36720),
    weedPatches = [
      {
        x: -18.07,
        z: 1.11,
        r: 1.12,
      },
    ],
    leafTints = [12430986, 9544582, 12233867, 8228728, 11976853, 10988440];
  function addWeedClump(s, c, i, p, b, h = 2) {
    const m = rng() * YARD_TAU;
    if (c === YARD_GROUND_Y && s < 0 && s > -18.9) p = Math.min(p, Math.max(0.15, -14.91 - s));
    if (s >= -18.42 && s <= -15.04 && i > -2.96 && i < 0.79) p *= 0.28;
    if (s >= -22.1 && s < -18.42 && i > -5.9 && i < -0.55) p *= 0.51;
    if (c === YARD_GROUND_Y)
      weedPatches.push({
        x: s,
        z: i,
        r: 0.19 + p * 0.81,
      });
    const w = yardVec3(s, c - p * 0.109, i),
      g = leafTints[Math.floor(rng() * leafTints.length)];
    for (let y = 0; y < 2; y++) {
      const M = m + y * 1.52,
        z = p * (0.74 + rng() * 0.46),
        v = yardPolarVec(M + Math.PI * 0.5, z * (rng() - 0.5) * 0.86, z);
      addYardAtlasLeaf(
        c === YARD_GROUND_Y ? weedLeafGeo : interiorLeafGeo,
        b,
        w,
        v,
        M,
        z * (y ? -0.81 : 1.15),
        g,
        0.16,
        h,
      );
    }
  }
  for (const [s, c, i, p, b, h, m] of [
    [-16.1, 0, 1.93, 34.67, 239, 0.36, 1.54],
    [-17.8, -1.7, 1.9, 37, 177, 0.24, 0.89],
    [-19.45, -1, 1.6, 41.02, 162, 0.15, 1.1],
    [-23, -2, 1.4, 42, 161, 0.41, 1.16],
    [-25.1, 3.5, 2.4, 48, 154, 0.53, 1.73],
    [-31, -8, 6, 53, 117, 0.61, 2.32],
    [-23.62, -24, 14.31, 9, 86, 0.31, 1.7],
    [11.68, 0, 1.66, 22, 121, 0.32, 1],
    [15.2, 1.76, 3.7, 27, 105, 0.35, 1.04],
    [19.1, 3, 2.35, 27, 111, 0.58, 1.8],
    [16.71, -24, 16, 9, 91, 0.26, 2.19],
    [2, 22, 41, 6, 107, 0.37, 1.81],
  ])
    for (let w = 0; w < b; w++) {
      const g = s + (rng() - 0.5) * i,
        y = c + (rng() - 0.5) * p,
        M = h + m * rng() * (0.71 + 0.28 * Math.sin(g * 1.4 + y * 1.22)),
        z = M > 1.3 ? 5 : [3, 3, 3, 4, 5, 6][Math.floor(rng() * 6)];
      addWeedClump(g, YARD_GROUND_Y, y, M, z, Math.abs(g) < 19 && Math.abs(y) < 13 ? 2 : 1);
    }
  const rngPatch = ctx.rng(80018);
  for (const { x: s, z: c, r: i } of weedPatches)
    if (!(Math.abs(s) > 24 || Math.abs(c) > 16 || i < 0.36))
      for (let p = 0; p < 5; p++) {
        const b = rngPatch() * YARD_TAU,
          h = yardVec3(s, YARD_GROUND_Y, c).add(yardPolarVec(b, i * (0.25 + 0.84 * rngPatch()), 0));
        if ((h.x < 0 && h.x > -15) || (h.x > 0 && h.x < 10.7)) continue;
        const m = (0.08 + rngPatch() * 0.44) * i,
          w = [3, 5, 6, 3, 4][p];
        addYardAtlasLeaf(
          weedLeafGeo,
          w,
          h,
          yardPolarVec(b, m * 0.42, m),
          b + 1.57,
          m * (1 + rngPatch() * 0.7),
          leafTints[p],
          0.08,
          1,
        );
      }
  for (const [s, c, i] of [
    [-14.23, -2.96, 0.49],
    [-14.2, -2.66, 0.35],
    [-14.26, -2.85, 0.31],
    [-14.21, -2.93, 0.19],
    [-14.04, -3.04, 0.22],
    [-14.24, -2.43, 0.18],
    [-14.24, -0.71, 0.35],
    [-14.19, -0.96, 0.28],
    [-14.26, -1.07, 0.23],
    [-14.28, -0.43, 0.44],
    [-14.08, -0.63, 0.18],
    [-13.97, -0.72, 0.21],
    [-14.22, -0.57, 0.29],
  ]) {
    addGrassTuft(interiorGrassGeo, yardVec3(s, -0.008, c), i, 37, rng);
    if (i > 0.22) addWeedClump(s, 0, c, i * 1.13, rng() < 0.5 ? 3 : 4, 3);
  }
  for (let s = 0; s < 42; s++) {
    const c = -4.1 + rng() * 5.4;
    addGrassTuft(
      grassFieldGeo,
      yardVec3(-15.27 - rng() * 1.7, YARD_GROUND_Y - 0.02, c),
      (0.32 + rng() * 0.95) * (c > -2.86 && c < 0.74 ? 0.29 : 1),
      26,
      rng,
    );
  }
  for (const [s, c] of [
    [-13.43, 0.22],
    [-9.83, 0.29],
    [-6.42, 0.21],
    [-4.19, 0.25],
    [2.98, 0.14],
    [4.28, 0.19],
    [7.51, 0.21],
    [11.28, 0.28],
  ]) {
    addGrassTuft(grassFieldGeo, yardVec3(-14.87, 1.489, s), c, 36, rng);
    addGrassTuft(grassFieldGeo, yardVec3(-14.86, 1.488, s + 0.08), c * 0.6, 23, rng);
  }
  weedLeafGeo.emit(parentGroup, getYardLeafMaterial(ctx));
  interiorLeafGeo.emit(parentGroup, getYardLeafMaterial(ctx), false, true);
  interiorGrassGeo.emit(
    parentGroup,
    ctx.mat("yardLeafBlade", 13751227, {
      roughness: 0.92,
      side: 2,
    }),
    false,
    true,
  );
  grassFieldGeo.emit(
    parentGroup,
    ctx.mat("yardLeafBlade", 13751227, {
      roughness: 0.92,
      side: 2,
    }),
  );
  return weedPatches;
}
function layYardPaving(parentGroup, ctx, weedPatches) {
  const pavingGeo = new YardGeometryBatch(),
    pavingTint = new Color(11315351),
    gridXs = [-84, -53, -40, -34, -29, -26],
    gridZs = [-84, -53, -40, -35, -31.88, -27, -22, -17.9];
  for (let n = 0; n <= 32; n++) gridXs.push(-24.47 + n * 0.3);
  const gapColIndex = gridXs.length - 1;
  gridXs.push(5.81);
  for (let n = 0; n <= 16; n++) gridXs.push(10.55 + n * 0.72);
  gridXs.push(26, 37, 53, 84);
  for (let n = 1; n <= 78; n++) gridZs.push(-17.9 + (n * 35.8) / 78);
  gridZs.push(-10.8, 10.8, 21, 26, 37, 53, 84);
  gridZs.sort((n, e) => n - e);
  const colPatches = gridXs.map((n) => weedPatches.filter((e) => Math.abs(e.x - n) < e.r));
  for (let n = 0; n < gridZs.length; n++) {
    const e = gridZs[n],
      s = pavingGeo.p.length / 3;
    for (let i = 0; i < gridXs.length; i++) {
      const p = gridXs[i];
      let b = 0;
      for (const m of colPatches[i]) {
        const w = ((p - m.x) ** 2 + (e - m.z) ** 2) / (m.r * m.r);
        if (w < 1) b += (1 - w) ** 2;
      }
      const h = 0.87 + 0.08 * Math.sin(e * 1.1 + p * 1.24) + 0.05 * Math.cos(p * 3.1);
      pavingGeo.vertex(
        yardVec3(p, YARD_GROUND_Y, e),
        p / 6,
        e / 6,
        pavingTint,
        h * (0.21 + 0.79 / (1 + b * 1.6)),
      );
    }
    if (!n) continue;
    if (!(e > -31.87 && e < 17.91)) pavingGeo.strip(s, s - gridXs.length, gridXs.length - 1);
    else {
      pavingGeo.strip(s, s - gridXs.length, gapColIndex);
      const i = gapColIndex + (e > -10.8 && e <= 10.8 ? 2 : 1);
      pavingGeo.strip(s + i, s + i - gridXs.length, gridXs.length - i - 1);
    }
  }
  pavingGeo.emit(
    parentGroup,
    ctx.mat("yardPaving", 16777215, {
      map: "/env/yard/paving.webp",
      normalMap: "/surface/floor-n.webp",
      bump: 0.61,
      roughness: 0.93,
    }),
    true,
  );
}
function addOuterScrubRidge(parentGroup, ctx) {
  const scrubGeo = new YardGeometryBatch(),
    ridgeGeo = new YardGeometryBatch(),
    rng = ctx.rng(61973);
  for (let l = 0; l < 326; l++) {
    const a = (l * YARD_TAU) / 326,
      n = 31 + rng() * 14,
      e = yardPolarVec(a, n, YARD_GROUND_Y);
    if (e.z < -17 && e.z > -38 && e.x > -22 && e.x < 13) e.z -= 12;
    const s = (2 + rng() * 3.5) * (e.x < 0 && Math.abs(e.z) < 10 ? 0.45 : 1);
    addYardAtlasLeaf(
      scrubGeo,
      rng() < 0.53 ? 1 : 2,
      e,
      yardVec3(0, s, 0),
      a + 1.57,
      s * 1.76,
      9015938,
      0.07,
      1,
    );
  }
  for (const [l, a, n, e] of [
    [-38, 5, 27, 1.57],
    [-28.1, 2, 47, 1.57],
    [23, -1, 36, 1.57],
    [-0.3, -37, 46, 0],
    [0, 24, 51, 0],
    [-23.94, -29, 11, 0],
    [16, -17, 16, 0],
  ])
    for (let s = 0; s < n; s++) {
      const c = yardVec3(l, YARD_GROUND_Y - 0.1, a)
          .add(yardPolarVec(e, s - n * 0.5, 0))
          .add(yardPolarVec(e + 1.57, rng() * 3 - 1.5, 0)),
        i = 1 + rng() ** 2 * 1.9;
      addYardAtlasLeaf(
        scrubGeo,
        5,
        c,
        yardVec3(0, i, 0),
        e + rng() * 0.76 - 0.38,
        i * 1.32,
        11381649,
        0.14,
        1,
      );
    }
  scrubGeo.emit(parentGroup, getYardLeafMaterial(ctx), true);
  const ridgeTint = new Color(4608844),
    ridgeSegments = 192;
  for (let l = 0; l <= 2; l++) {
    const a = ridgeGeo.p.length / 3;
    for (let n = 0; n <= ridgeSegments; n++) {
      const e = ((n % ridgeSegments) * YARD_TAU) / ridgeSegments,
        s =
          4 +
          2.2 * Math.sin(e * 4) +
          1.4 * Math.cos(e * 7) +
          0.77 * Math.sin(25 * e) +
          0.52 * Math.cos(57 * e),
        c = [51, 63, 79][l];
      ridgeGeo.vertex(
        yardPolarVec(e, c, [YARD_GROUND_Y - 0.31, s * 0.55, s][l]),
        e * c,
        l * 10,
        ridgeTint,
        0.82 + rng() * 0.37,
      );
    }
    if (l) ridgeGeo.strip(a - ridgeSegments - 1, a, ridgeSegments);
  }
  ridgeGeo.emit(parentGroup, ctx.mat("matte"), true);
}
function addBrickChimney(parentGroup, ctx, posX, posZ, height, baseRadius) {
  const groundY = YARD_GROUND_Y,
    bodyGeom = new CylinderGeometry(baseRadius * 0.56, baseRadius, height, 28, 8),
    uvAttr = bodyGeom.attributes.uv;
  for (let b = 0; b < uvAttr.count; b++)
    uvAttr.setXY(b, uvAttr.getX(b) * baseRadius * YARD_TAU, uvAttr.getY(b) * height);
  const bodyMesh = new Mesh(bodyGeom, ctx.mat("brick", 12755605));
  bodyMesh.position.set(posX, groundY + height * 0.5, posZ);
  parentGroup.add(bodyMesh);
  for (let b = 0; b < 10; b++) {
    const h = b / 9,
      m = baseRadius * (1 - 0.44 * h),
      w = new Mesh(
        new CylinderGeometry(m + 0.05, m + 0.05, b === 9 ? 0.41 : 0.13, 28),
        ctx.mat("iron", b === 9 ? 4797226 : 7628639),
      );
    w.position.set(posX, groundY + h * height, posZ);
    parentGroup.add(w);
  }
  const ladderGeo = new YardGeometryBatch(),
    ladderDir = yardVec3(-Math.sign(posX), 0, 0),
    ladderBottom = yardVec3(posX, groundY, posZ).addScaledVector(ladderDir, baseRadius + 0.25),
    ladderTop = yardVec3(posX, groundY + height + 0.59, posZ).addScaledVector(
      ladderDir,
      baseRadius * 0.56 + 0.25,
    );
  for (const b of [-0.23, 0.23])
    ladderGeo.tube(
      [ladderBottom.clone().add(yardVec3(0, 0, b)), ladderTop.clone().add(yardVec3(0, 0, b))],
      0.026,
      0.026,
      8413518,
    );
  for (let b = 0; b < height / 0.37; b++) {
    const h = ladderBottom.clone().lerp(ladderTop, (b * 0.37) / height);
    ladderGeo.tube(
      [h.clone().add(yardVec3(0, 0, -0.23)), h.clone().add(yardVec3(0, 0, 0.23))],
      0.022,
      0.022,
      8610121,
      4,
    );
    if (b % 7 === 1) ladderGeo.tube([h, h.clone().addScaledVector(ladderDir, -0.28)], 0.037, 0.037, 8610121);
  }
  ladderGeo.emit(parentGroup, ctx.mat("iron"), true);
}
const YARD_IVY_ATLAS = [
  [17, 3, 513, 551, 289],
  [527, 3, 1012, 570, 703],
  [1191, 3, 1381, 568, 1240],
  [2, 589, 522, 1020, 294],
  [578, 578, 995, 1018, 772],
  [1040, 572, 1510, 1022, 1290],
];
function getYardIvyMaterial(ctx) {
  return ctx.mat("yardLeafIvy", 16777215, {
    map: "/env/yard/ivy.webp",
    side: 2,
    alphaTest: 0.36,
    roughness: 0.88,
  });
}
function addYardIvyLeaf(
  geoBatch,
  atlasIdx,
  origin,
  leafAxis,
  sideRef,
  size,
  tintHex,
  curl = 0.16,
  segments = 2,
) {
  const [uMin, vMin, uMax, vMax, anchorU] = YARD_IVY_ATLAS[atlasIdx],
    tintColor = new Color(tintHex),
    scaleV = (size * (uMax - uMin)) / (vMax - vMin),
    sideDir = sideRef.clone().cross(leafAxis).normalize(),
    normalDir = leafAxis.clone().cross(sideDir).normalize();
  for (let rowIdx = 0; rowIdx <= segments; rowIdx++) {
    const rowT = rowIdx / segments,
      baseIndex = geoBatch.p.length / 3;
    for (let colIdx = 0; colIdx <= segments; colIdx++) {
      const texU = uMin + ((uMax - uMin) * colIdx) / segments,
        relU = (texU - anchorU) / (uMax - uMin),
        vertexPos = origin
          .clone()
          .addScaledVector(leafAxis, rowT)
          .addScaledVector(normalDir, relU * scaleV)
          .addScaledVector(sideDir, curl * scaleV * (0.77 * rowT * rowT - 2.1 * relU * relU + relU * rowT));
      geoBatch.vertex(
        vertexPos,
        texU / 1536,
        1 - (vMin + (vMax - vMin) * rowT) / 1024,
        tintColor,
        0.59 + rowT * 0.53 - 0.12 * Math.abs(relU),
      );
    }
    if (rowIdx) geoBatch.strip(baseIndex - segments - 1, baseIndex, segments);
  }
}
function growBoundaryWallVines(parentGroup, ctx) {
  const rng = ctx.rng(181845),
    stemGeo = new YardGeometryBatch(),
    leafGeo = new YardGeometryBatch(),
    forwardZ = yardVec3(0, 0, 1),
    jitter = (s) => s * (rng() - 0.5);
  function addVineLeaf(s, c, i, p, b, h) {
    const m = rng(),
      w = h ? 9675906 : b ? 11769721 : 11647370,
      g = h ? 0 : b ? 2 : m < 0.28 ? 0 : 1;
    addYardIvyLeaf(leafGeo, g, s, c, i, p * (rng() < 0.5 ? 1 : -1), w, 0.12 + jitter(0.16), 3);
  }
  function addVineStem(s, c, i, p = false) {
    const b = new CatmullRomCurve3(s),
      h = b.getLength(),
      m = Math.max(2, Math.ceil(h * i)),
      w = b.getSpacedPoints(m);
    stemGeo.tube(w, c, 0.0018, 8415046, 5);
    let g = rng() < 0.5 ? -1 : 1;
    for (let y = 0; y <= m; y++) {
      if (rng() < 0.18) continue;
      const M = w[y],
        z = (0.082 + rng() * 0.078) * (1 - (0.42 * y) / m),
        v = rng() * YARD_TAU,
        A = p
          ? yardPolarVec(v, 0.92, 0.19 + rng() * 0.22)
          : yardVec3(0.12 + rng() * 0.69, -0.39 + jitter(0.96), g * 0.67),
        j = p
          ? yardPolarVec(v + 1.57, 1, jitter(0.23))
          : yardVec3(jitter(0.81), g * 0.69, 0.51 + jitter(0.89)),
        S = rng() < 0.13;
      addYardIvyLeaf(
        leafGeo,
        S ? 5 : rng() < 0.61 ? 3 : 4,
        M,
        A.normalize().multiplyScalar(z),
        j,
        z,
        S ? 14793117 : 13553826,
        0.13 + jitter(0.24),
      );
      g *= -1;
    }
  }
  function wallXAt(s) {
    return s < 0.338 ? -14.092 : s > 5.25 && s < 5.64 ? -14.058 : s > 7.06 && s < 7.5 ? -14.025 : -14.232;
  }
  function growVineCurtain(s, c, i, p, b) {
    const h = Math.ceil((c - i) / 0.151);
    for (let m = 0; m < b; m++) {
      const w = [],
        g = p * (m / (b - 1) - 0.5),
        y = YARD_TAU * rng(),
        M = m % 2 ? h - 2 - Math.floor(h * rng() * 0.44) : h;
      for (let z = 0; z <= M; z++) {
        const v = c - ((c - i) * z) / h,
          A = wallXAt(v) + m * 0.011 + jitter(0.037),
          j = 0.069 * Math.sin(y + v * 2.7) + 0.035 * Math.cos(y - v * 6) + jitter(0.056),
          S = yardVec3(A, v, s + g + j);
        w.push(S);
        if (rng() < (m < 2 ? 0.36 : 0.21)) {
          const D = 0.29 + rng() * 0.38,
            P = yardVec3(jitter(0.33), -D, jitter(0.32));
          addVineLeaf(
            S,
            P,
            yardVec3(jitter(0.83), 0, 1),
            D * (0.76 + rng() * 0.42),
            rng() < 0.09,
            rng() < 0.61,
          );
        }
      }
      addVineStem(w, 0.011 + rng() * 0.008, 10);
    }
  }
  growVineCurtain(7, 7.63, 0.036, 0.48, 5);
  growVineCurtain(-3.5, 4.32, 0.04, 0.32, 3);
  growVineCurtain(-10.5, 7.52, 3.54, 0.37, 2);
  for (const [s, c, i, p, b] of [
    [7, 7.46, 1.39, 1.82, 5],
    [7, 7.41, -1.62, 1.35, 5],
    [7, 5.51, 1.43, 2.1, 6],
    [7.07, 5.49, -0.93, 1.54, 4],
    [-3.53, 4.14, 0.73, 1.53, 4],
    [-10.5, 7.44, 0.97, 2.11, 4],
  ]) {
    const h = yardVec3(-14.026, c, s),
      m = yardVec3(-14.34, c - 0.063, s + i),
      w = h
        .clone()
        .lerp(m, 0.48)
        .add(yardVec3(0.034, -0.142, 0.069)),
      g = new CatmullRomCurve3([h, w, m]);
    addVineStem([h, w, m], 0.011, 9);
    for (let y = 0; y < b; y++) {
      const M = g.getPoint((y + 0.15 + rng() * 0.75) / b),
        z = p * (0.22 + 0.81 * rng()),
        v = M.clone().add(yardVec3(0.057, -z, jitter(0.27)));
      addVineStem(
        [
          M,
          M.clone()
            .lerp(v, 0.42)
            .add(yardVec3(0.082, 0, 0.076)),
          v,
        ],
        0.006,
        9,
      );
      addVineLeaf(
        M,
        yardVec3(0.049, -Math.min(z, 0.81), jitter(0.17)),
        forwardZ,
        Math.min(z, 0.85),
        rng() < 0.21,
        false,
      );
    }
  }
  for (const s of [0, 0.16, -0.1]) {
    const c = yardVec3(-14.04, 5.45, 7.39 + s),
      i = yardVec3(-13.71 + s, 3.76, 7.74 + s),
      p = yardVec3(-13.66 + s * 0.74, 2.76 + s * 1.76, 7.94 + s);
    addVineStem([c, i, p], 0.008, 10);
    addVineLeaf(i, yardVec3(-0.04, -0.58, 0.11), forwardZ, 0.45, false, false);
  }
  for (const [s, c, i] of [
    [-13.53, 1, 0.62],
    [-9.98, 1, 0.29],
    [-4.01, -1, 0.87],
    [0.53, 1, 0.96],
    [5.98, 1, 0.58],
    [7.38, 1, 1.16],
    [11.15, 1, 0.61],
  ]) {
    const p = Math.ceil(i / 0.09);
    for (let b = 0; b < p; b++) {
      const h = yardVec3(-14.81 + jitter(0.16), 1.506, s + (c * (b + 0.33) * i) / p),
        m = yardVec3(s > 7 ? -14.426 : -14.365, 1.513 + rng() * 0.024, h.z + jitter(0.14)),
        w = yardVec3(-14.39, 0.68 + rng() * 0.73, m.z + jitter(0.16)),
        g = 0.15 + rng() * 0.43;
      addVineLeaf(m, yardVec3(s > 7 ? 0.012 : 0.06, -g, jitter(0.19)), forwardZ, g, rng() < 0.14, false);
      if (b % 2 === 0) {
        addVineStem(
          [
            h,
            h
              .clone()
              .lerp(m, 0.33)
              .add(yardVec3(0, 0.1, 0)),
            m,
          ],
          0.007,
          9,
          true,
        );
        addVineStem(
          [
            m,
            m
              .clone()
              .lerp(w, 0.52)
              .add(yardVec3(0.036, 0.01, 0)),
            w,
          ],
          0.005,
          11,
        );
      }
    }
  }
  for (const [s, c, i] of [
    [-3.08, -14.14, 0.93],
    [-2.8, -14.25, 0.62],
    [-0.81, -14.3, 1.38],
    [-0.96, -14.41, 0.63],
    [-0.56, -14.11, 0.96],
    [-2.72, -14.316, 0.79],
  ]) {
    const p = yardVec3(-14.89, -0.06, s),
      b = yardVec3(c, 0.05, s + jitter(0.48));
    addVineStem(
      [
        p,
        p
          .clone()
          .lerp(b, 0.51)
          .add(yardVec3(0, 0.2, 0)),
        b,
      ],
      0.012,
      12,
      true,
    );
    const h = yardVec3(-14.86, i * 0.74, s),
      m = yardVec3(-14.71, i, s + jitter(0.34));
    addVineStem([p, h, m], 0.011, 11);
    addVineLeaf(m, yardVec3(0.19, -0.46, jitter(0.13)), forwardZ, 0.42, false, true);
  }
  for (let s = 0; s < 11; s++) {
    const c = yardVec3(-14.09, 0.042, 7 + jitter(0.5)),
      i = 0.042 + rng() * 0.045,
      p = 7.49 + jitter(0.77),
      b = yardVec3(s === 1 || s === 7 ? -12.69 : -11.442, i, p),
      h = [c];
    for (let y = 1; y <= 6; y++) {
      const M = c
        .clone()
        .lerp(b, y / 7)
        .add(yardVec3(0, jitter(0.042), 0.17 * Math.sin(y + 2 * s)));
      h.push(M);
      if (rng() < 0.42)
        addVineLeaf(
          M,
          yardVec3(0.36, 0.03, jitter(0.31)),
          forwardZ,
          0.29 + rng() * 0.25,
          rng() < 0.19,
          rng() < 0.49,
        );
    }
    addVineStem([...h, b], 0.008, 13, true);
    if (b.x < -12) continue;
    const m = 0.21 + 0.92 * rng(),
      w = yardVec3(-11.39, -0.08, p),
      g = yardVec3(-11.442, -m, p + jitter(0.41));
    addVineStem(
      [
        b,
        w,
        w
          .clone()
          .lerp(g, 0.51)
          .add(yardVec3(0.04, 0, jitter(0.12))),
        g,
      ],
      0.008,
      11,
    );
    addVineLeaf(
      b,
      yardVec3(0.032, -m * 0.66, jitter(0.11)),
      forwardZ,
      0.28 + rng() * 0.26,
      rng() < 0.17,
      s % 3 === 0,
    );
  }
  stemGeo.emit(parentGroup, ctx.mat("wood"), false, true);
  leafGeo.emit(parentGroup, getYardIvyMaterial(ctx), false, true);
}
function plantSlenderTrees(parentGroup, ctx) {
  const trunkGeo = new YardGeometryBatch(),
    leafGeo = new YardGeometryBatch(),
    treeSpecs = [
      [-29.8, -29.85, 11.21, 1.79, -0.67, 1, 0.73],
      [-34.8, -24.72, 10.7, 2.17, 0.73, 2, 0.92],
      [-26.65, -20.94, 9.3, 1.56, -0.11, 2, 0.66],
      [-30.9, -20.54, 10.6, 1.63, 0.32, 1, 0.91],
      [-30.73, -15.8, 9.3, 1.36, -0.71, 2, 0.76],
      [-31.7, -11.72, 11.54, 2.14, -1.15, 3, 0.82],
      [-30.62, -9.09, 9.26, 1.64, 0.52, 1, 0.64],
      [-25.62, -5.27, 10.17, 1.61, -0.39, 3, 0.8],
      [-29.41, -5.04, 9.44, 2.18, 0.38, 2, 0.66],
      [-36.02, -22.99, 9.3, 1.67, 0.37, 1, 0.76],
      [-26.1, 1.42, 11.18, 1.62, 1.31, 2, 0.72],
      [-33.7, 1.3, 11.67, 2.19, -0.45, 3, 0.78],
      [-31.5, 4.16, 13.8, 2.73, 1.22, 3, 0.91],
      [-25.86, 5.25, 12.9, 1.67, 0.61, 2, 0.67],
      [-26.9, 8.58, 10.29, 1.81, -0.32, 2, 0.56],
      [-29.05, 10.06, 15.38, 2.25, 0.84, 3, 0.89],
      [-28.2, 13.41, 12.67, 2.2, -1.12, 2, 0.64],
      [-24.04, 17.13, 15.86, 2.66, -0.83, 2, 0.83],
      [-29.62, 21.67, 13.67, 1.92, 0.34, 1, 0.88],
      [-13.1, -37.65, 14.65, 2.73, 0.11, 2, 0.99],
      [-19.32, -29.53, 13.45, 2.48, 0.67, 2, 0.88],
      [-20.81, -26.41, 12.79, 1.69, 0.13, 1, 0.76],
      [-10.17, -36.8, 11.68, 1.68, 0.67, 1, 0.74],
      [-1.23, -39.6, 10.4, 1.64, 0.91, 2, 0.73],
      [1.56, -36.4, 12.8, 1.71, -0.31, 1, 0.61],
      [16.17, -16, 11.62, 2.35, 0.17, 3, 0.96],
      [16.65, -19, 10.51, 2.07, -1.05, 1, 0.78],
      [12.84, 16.74, 14, 2.29, 0.85, 2, 0.68],
      [-23.67, -33.27, 8.84, 1.63, 0.37, 2, 0.82],
      [-31.77, -37.32, 10.43, 1.72, -0.34, 2, 0.86],
      [-27.81, -33.94, 10.36, 1.29, -0.13, 1, 0.79],
    ];
  for (let treeIdx = 0; treeIdx < treeSpecs.length; treeIdx++) {
    const [baseX, baseZ, treeHeight, crownRadius, lean, trunkCount, leafDensity] = treeSpecs[treeIdx],
      rng = ctx.rng(388145 + treeIdx * 1109),
      phase = rng() * YARD_TAU,
      isDense = treeIdx >= 4 && treeIdx <= 15 && treeIdx !== 9,
      basePoint = yardVec3(baseX, YARD_GROUND_Y - 0.058, baseZ),
      segments = isDense ? 21 : 15,
      spinePointAt = (A) =>
        basePoint
          .clone()
          .add(
            yardVec3(
              (0.19 + 0.14 * Math.sin(phase + A * 8)) * A,
              treeHeight * A,
              (0.079 * Math.sin(A * 11 + phase) + 0.061 * Math.cos(A * 18) + A * lean) * A,
            ),
          ),
      trunkPaths = [],
      twigScale = treeHeight * 0.029,
      trunkTint = [9336413, 12824986, 9008482, 11308142][treeIdx % 4];
    for (let A = 0; A < trunkCount; A++) {
      const j = A === 0 ? 0 : Math.floor(segments * (0.12 + rng() * 0.26)),
        S = A === 0 ? segments : Math.floor(segments * (0.67 + rng() * 0.29)),
        D = phase + Math.PI * A + rng() * 0.33,
        P = [];
      for (let L = j; L <= S; L++) {
        const T = (L - j) / (S - j),
          X = A ? crownRadius * (0.21 + 0.047 * Math.sin(phase + 9 * T)) * Math.sin(T * 2.28) : 0,
          q = spinePointAt((0.972 * L) / segments).add(yardPolarVec(D + 0.35 * T, X, 0));
        P.push(q);
      }
      trunkGeo.tube(P, (A ? 0.0078 : 0.0143) * treeHeight, 0.018, trunkTint, A ? 5 : 8);
      trunkPaths.push(P);
    }
    const leafTint = new Color([10000726, 9408110, 8623218, 7831131, 8884839, 9934175][treeIdx % 6]),
      twigCount = Math.round((isDense ? 36 : 20) * (0.66 + 0.51 * leafDensity));
    for (let A = 0; A < twigCount; A++) {
      const j = trunkPaths[A % trunkPaths.length],
        S = (A + 0.28 + rng() * 0.45) / twigCount,
        D = j[Math.floor((j.length - 1) * (0.11 + S * 0.79))],
        P = A * 2.39996 + phase + (rng() - 0.5) * 0.81,
        L = (D.y - basePoint.y) / treeHeight,
        T = Math.pow(Math.max(0.1, Math.sin(L * 3.53 - 0.11)), 0.72),
        X = crownRadius * (0.19 + 0.23 * rng()) * T,
        q = Math.min(treeHeight * (1 - L) * 0.78, twigScale * (2.5 + 4.4 * rng()) * (0.87 + 0.34 * T)),
        Y = D.clone().add(yardPolarVec(P, X * 0.52, q * 0.27)),
        V = D.clone().add(yardPolarVec(P + 0.24, X * 0.84, q * 0.66)),
        I = D.clone().add(yardPolarVec(P + 0.08, X, q)),
        C = L < 0.18 || rng() > leafDensity + 0.19,
        $ = treeHeight * (0.0028 + 0.0016 * rng()) * (1 - 0.82 * L);
      trunkGeo.tube(C ? [D, Y, V] : [D, Y, V, I], $, 0.004, trunkTint, isDense ? 4 : 3);
      if (C) continue;
      const B = Math.min(0.91, crownRadius * (0.19 + 0.16 * rng())) * (1 - 0.44 * L * L),
        Z = isDense ? 4 : 3;
      for (let E = 0; E < Z; E++) {
        const F = E === 0 ? Y : E === 1 ? I : V,
          N = P + (E - 1) * 1.69 + rng() * 0.97,
          W = B * (0.81 + rng() * 0.57),
          R = yardPolarVec(N, W * (0.29 + rng() * 0.34), W * (0.38 + rng() * 0.47)),
          G = F.clone().add(R);
        if (isDense && E >= 2) trunkGeo.tube([F, G], 0.009, 0.002, trunkTint, 3);
        const _ = leafTint.clone().multiplyScalar((0.54 + rng() * 0.57) * (E === 0 ? 0.73 : 1)),
          J = N + 1.57 + (rng() - 0.5) * 1.58;
        addYardAtlasLeaf(
          leafGeo,
          E === 0 && treeIdx % 3 === 0 ? 8 : 7,
          F,
          R,
          J,
          (E % 2 ? 1 : -1) * W,
          _,
          0.1 + rng() * 0.08,
          isDense ? 2 : 1,
        );
        if (E >= 2 || (!isDense && E === 0)) {
          const k = yardPolarVec(N + 0.83, W * 0.15, W * (0.56 + 0.31 * rng()));
          addYardAtlasLeaf(leafGeo, 7, G, k, J + 1.47, -W * 0.81, _, 0.08);
        }
      }
    }
    for (const A of trunkPaths)
      for (let j = 0; j < 8; j++) {
        const S = j * 2.4 + phase,
          D = A[A.length - 1 - (j % 3)],
          P = (0.37 + rng() * 0.31) * crownRadius * 0.46,
          L = yardPolarVec(S, P * (0.26 + rng() * 0.38), P * 0.86);
        addYardAtlasLeaf(leafGeo, 7, D, L, S + 1.57, P, leafTint, 0.117, isDense ? 2 : 1);
      }
  }
  trunkGeo.emit(parentGroup, getPoplarBarkMaterial(ctx));
  leafGeo.emit(parentGroup, getYardLeafMaterial(ctx));
}
function createFacadeKit(
  parentGroup,
  ctx,
  textureName,
  posX,
  posZ,
  rotY,
  texWidth,
  texHeight,
  widthMeters,
  tintHex,
) {
  const facadeBatch = new YardGeometryBatch(),
    tintColor = new Color(tintHex),
    facadeGroup = new Group();
  facadeGroup.rotation.y = rotY;
  facadeGroup.position.set(posX, YARD_GROUND_Y, posZ);
  parentGroup.add(facadeGroup);
  const pxScale = widthMeters / texWidth,
    xOfPx = (v) => (v - texWidth * 0.5) * pxScale,
    yOfPx = (v) => (texHeight - v) * pxScale,
    posAt = (v, A, j = 0) => yardVec3(xOfPx(v), yOfPx(A), j);
  function addVertexPx(v, A, j, S = 1, D = v, P = A) {
    facadeBatch.vertex(posAt(v, A, j), D / texWidth, 1 - P / texHeight, tintColor, S);
  }
  function addQuadPx(v, A, j, S) {
    const D = facadeBatch.p.length / 3;
    for (const P of [v, A, j, S]) addVertexPx(...P);
    facadeBatch.strip(D, D + 2, 1);
  }
  function addPatchPx(v, A, j, S, D = 0, P = 1) {
    if (!(j <= v || S <= A)) addQuadPx([v, S, D, P], [j, S, D, P], [v, A, D, P], [j, A, D, P]);
  }
  function addBoxPx(v, A, j, S, D, P, L, T) {
    const X = ctx.box(
      facadeGroup,
      v,
      A,
      xOfPx(0.5 * (j + D)),
      yOfPx(0.5 * (S + P)),
      L - 0.5 * T,
      (D - j) * pxScale,
      (P - S) * pxScale,
      T,
    );
    X.userData.uvOffset = [j * 0.132, S * 0.633];
    return X;
  }
  function addArchOpening(v, A, j, S, D, P, L, T, X = 0, q = texHeight) {
    const Y = D > 8 ? 22 : 5,
      V = (j - v) * 0.5,
      I = ($, B, Z) => {
        const E = ($ * Math.PI) / Y;
        return [v + V * (1 - Math.cos(E)), A + D * (1 - Math.sin(E)), L + B, Z];
      };
    for (let $ = 0; $ < Y; $++) {
      const B = I($, 0, 0.92),
        Z = I($ + 1, 0, 0.92),
        E = I($, -P, 0.22),
        F = I($ + 1, -P, 0.22);
      addQuadPx(B, Z, [B[0], X, L], [Z[0], X, L]);
      addQuadPx(E, F, B, Z);
      addQuadPx([B[0], S, L - P, T], [Z[0], S, L - P, T], I($, -P, T * 0.7), I($ + 1, -P, T * 0.7));
    }
    const C = A + D;
    for (const $ of [v, j])
      addQuadPx([$, S, L, 0.59], [$, S, L - P, 0.22], [$, C, L, 0.63], [$, C, L - P, 0.19]);
    addQuadPx([v, S, L - P, 0.56], [j, S, L - P, 0.56], [v, S, L, 0.92], [j, S, L, 0.91]);
    addPatchPx(v, S, j, q, L);
  }
  function finishFacade() {
    facadeBatch.emit(
      facadeGroup,
      ctx.mat("yard" + textureName[0].toUpperCase() + textureName.slice(1), 16777215, {
        map: "/env/yard/" + textureName + ".webp",
        roughness: 0.89,
        side: 2,
      }),
    );
  }
  return {
    group: facadeGroup,
    scale: pxScale,
    X: xOfPx,
    Y: yOfPx,
    pos: posAt,
    quad: addQuadPx,
    patch: addPatchPx,
    opening: addArchOpening,
    box: addBoxPx,
    finish: finishFacade,
  };
}
function addTiledRoof(parentGroup, ctx, seed, baseWidth, eaveY, dropZ, slopeLen, isRuined = false) {
  const rng = ctx.rng(seed),
    tileGeo = new YardGeometryBatch(),
    beamGeo = new YardGeometryBatch(),
    tileTint = new Color(12167575),
    roofWidth = baseWidth + 0.47,
    colCount = Math.ceil(roofWidth / 0.241),
    rowCount = Math.ceil(Math.hypot(dropZ, slopeLen) / 0.373),
    leftX = -roofWidth * 0.5,
    colStep = roofWidth / colCount,
    roofPoint = (v, A, j = 0) => yardVec3(leftX + v * colStep, eaveY + A * slopeLen + j, 0.32 - dropZ * A);
  function addTileVertex(v, A, j, S, D, P, L, T) {
    const X = roofPoint(v + j, (A + S) / rowCount, L);
    tileGeo.vertex(X, (v + D) / 24, (A + P) / 7, tileTint, T);
  }
  for (let v = 0; v < colCount; v++)
    for (let A = 0; A < rowCount; A++) {
      const j =
        ((v - colCount * 0.42) / (colCount * 0.21)) ** 2 + ((A - rowCount * 0.35) / (rowCount * 0.6)) ** 2;
      if (isRuined && (j < 0.43 + rng() * 0.58 || rng() < 0.12)) continue;
      const S = (rng() - 0.5) * 0.032,
        D = (rng() - 0.5) * (isRuined ? 0.084 : 0.027),
        P = 0.71 + rng() * 0.37,
        L = tileGeo.p.length / 3;
      for (let T = 0; T < 2; T++) {
        const X = S + T * D + 0.026 * (1 - T);
        addTileVertex(v, A, 0, T - 0.067, 0, T, X, P * 0.78);
        addTileVertex(v, A, 0.71, T - 0.067, 0.73, T, X + 0.028, P);
        addTileVertex(v, A, 1, T - 0.067, 1, T, X + 0.013, P * 0.8);
      }
      tileGeo.strip(L, L + 3, 2);
    }
  tileGeo.emit(
    parentGroup,
    ctx.mat("yardTiles", 16777215, {
      map: "/env/yard/roofs.webp",
      repeat: true,
      side: 2,
      roughness: 0.85,
    }),
  );
  const beamColor = 9666666;
  for (let v = 0; v <= rowCount; v += 2) {
    const A = v / rowCount;
    beamGeo.tube([roofPoint(0, A, -0.098), roofPoint(colCount, A, -0.098)], 0.058, 0.064, beamColor, 5);
  }
  for (let v = 0; v <= colCount; v += 2) {
    const A = isRuined && rng() < 0.17 ? 0.19 + rng() * 0.49 : 0;
    beamGeo.tube([roofPoint(v, 1, -0.169), roofPoint(v, A, -0.158)], 0.087, 0.072, beamColor, 5);
  }
  beamGeo.emit(parentGroup, ctx.mat("wood"));
  if (!isRuined) {
    ctx.box(parentGroup, "paint", 8546647, 0, eaveY - 0.103, 0.211, roofWidth, 0.217, 0.18);
    ctx.box(parentGroup, "wood", 6965301, 0, eaveY + slopeLen - 0.062, 0.32 - dropZ, roofWidth, 0.177, 0.23);
  }
  const ridgeGeo = new YardGeometryBatch(),
    M = yardVec3(0.38 * roofWidth, eaveY - 0.006, 0.462),
    z = yardVec3(0.34 * roofWidth, eaveY - 0.221, 0.37);
  if (isRuined) {
    ridgeGeo.tube(
      [roofPoint(0, 0), roofPoint(colCount * 0.19, 0, -0.035), roofPoint(colCount * 0.35, 0, -0.41)],
      0.082,
      0.084,
      9007968,
      7,
    );
    ridgeGeo.tube(
      [roofPoint(colCount * 0.68, 0, -0.91), z, M, roofPoint(colCount, 0)],
      0.084,
      0.081,
      8218971,
      7,
    );
  } else
    ridgeGeo.tube(
      [roofPoint(0, 0), roofPoint(colCount * 0.6, 0, -0.061), roofPoint(colCount, 0)],
      0.085,
      0.087,
      9140321,
      8,
    );
  ridgeGeo.emit(parentGroup, ctx.mat("iron"));
}
function addBathsFacade(parentGroup, ctx) {
  const facadeKit = createFacadeKit(
      parentGroup,
      ctx,
      "bains",
      -36.6,
      -2.17,
      Math.PI * 0.507,
      2172,
      724,
      24.38,
      12627357,
    ),
    {
      group: facadeGroup,
      X: xOfPx,
      Y: yOfPx,
      pos: posAt,
      opening: addOpening,
      box: addBox,
      patch: addPatch,
    } = facadeKit,
    rng = ctx.rng(904255),
    rustGeo = new YardGeometryBatch(),
    concreteGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    archCenters = [222, 653, 1087, 1525, 1956];
  let patchCursor = 0;
  for (let w = 0; w < 5; w++) {
    const g = archCenters[w],
      y = w === 2,
      M = y ? 302 : 288,
      z = y ? 161 : 122,
      v = g - z,
      A = g + z,
      j = y ? 724 : 539;
    addPatch(patchCursor, 0, v, 724);
    addOpening(v, M - z, A, j, z, y ? 0.41 : 0.263, 0, 0.76);
    patchCursor = A;
    if (y) {
      addPatch(v, 315, A, 380, 0.069, 0.94);
      addBox("concrete", 7492672, v - 4, 376, A + 4, 388, 0.115, 0.54);
      addBox("paint", 12038031, v - 5, 307, A + 5, 316, 0.133, 0.53);
      for (const D of [-1, 1]) {
        const P = g + D * 18;
        rustGeo.tube(
          [posAt(P, 517, -0.4), posAt(P, 518, -0.31), posAt(P, 551, -0.315), posAt(P, 552, -0.4)],
          0.023,
          0.024,
          8942162,
        );
      }
    } else {
      addBox("concrete", 10324593, v - 11, 539, A + 11, 553, 0.165, 0.22);
      addBox("damaged", 5853002, v - 4, 553, A + 4, 561, 0.072, 0.118);
    }
    for (const [D, P, L, T] of [
      [6, rustGeo, 7560517, -0.04],
      [24, concreteGeo, 10650726, 0.02],
      [49, concreteGeo, 13478787, 0.013],
    ]) {
      const X = [];
      for (let q = 0; q <= 26; q++) {
        const Y = (q / 26) * Math.PI;
        X.push(posAt(g + (z + D) * Math.cos(Y), M - (z + D) * Math.sin(Y), T));
      }
      P.tube(X, 0.036, 0.034, L, 5);
    }
    for (const D of [-1, 1]) {
      const P = g + D * (z + 25);
      addBox("concrete", 13021582, P - 22, M - 2, P + 22, M + 18, 0.153, 0.177);
      addBox("paint", 11705463, P - 11, M + 22, P + 11, j, 0.045, 0.112);
      rustGeo.tube([posAt(g + D * z, M, -0.098), posAt(g + D * z, j, -0.098)], 0.046, 0.044, 6707016);
    }
    if (!y) {
      for (let D = -2; D <= 2; D++) {
        const P = g + D * 40,
          L = D === 0 ? z : D % 2 === 0 ? 37 : 0;
        rustGeo.tube([posAt(P, j, -0.178), posAt(P, M - L, -0.178)], 0.019, 0.024, 6379080);
      }
      for (let D = 0; D < 3; D++) {
        const P = M + D * 81;
        rustGeo.tube([posAt(v, P, -0.177), posAt(A, P + D * 0.73, -0.177)], 0.023, 0.019, 6377534);
      }
    }
    const S = addBox("damaged", 12234647, g - 18, M - z - 73, g + 19, M - z + 3, 0.129, 0.19);
    S.rotation.z = (rng() - 0.5) * 0.086;
  }
  addPatch(patchCursor, 0, 2172, 724);
  facadeKit.finish();
  const baseWallHeight = yOfPx(0);
  ctx.box(facadeGroup, "brick", 10256478, 0, baseWallHeight * 0.5, -3.69, 24.38, baseWallHeight, 6.35);
  addTiledRoof(facadeGroup, ctx, 9242, 24.62, baseWallHeight, 4.27, 1.28);
  for (const w of [397, 1756]) {
    const g = w > 1e3 ? -11 : 13;
    rustGeo.tube(
      [
        posAt(w, 0, 0.32),
        posAt(w, 25, 0.149),
        posAt(w, 259, 0.148),
        posAt(w + g, 565, 0.14),
        posAt(w + g, 676, 0.143),
        posAt(w + g, 699, 0.284),
      ],
      0.066,
      0.062,
      10585442,
      10,
    );
    for (const y of [71, 313, 468, 594]) {
      const M = w + g * Math.min(1, Math.max(0, (y - 260) / 300));
      rustGeo.tube([posAt(M, y, 0.14), posAt(M, y + 9, 0.14)], 0.089, 0.084, 9467480, 9);
      rustGeo.tube([posAt(M, y, 0.14), posAt(M, y, 0)], 0.032, 0.034, 10190183, 5);
    }
    for (let y = 0; y < 14; y++) {
      const M = rng() * 627,
        z = posAt(w + (rng() - 0.5) * 36, M, 0.268);
      addYardIvyLeaf(
        ivyGeo,
        y % 3 ? 0 : 1,
        z,
        yardVec3(0.21 * (rng() - 0.5), -0.7 - rng() * 0.84, 0.115),
        yardVec3(1, 0, 0),
        1.18,
        9933940,
      );
    }
  }
  const topPipePoints = [];
  for (let w = 0; w < 6; w++) {
    const g = 893 + 78 * w,
      y = 0.117 * Math.sin(w * 1.7),
      M = posAt(g, 392, 0.66),
      z = posAt(g, 399, 0.02),
      v = posAt(g, 405, 1.59);
    if (w === 2) v.y -= 0.53;
    v.y += y;
    rustGeo.tube([z, M, v], 0.037, 0.028, 9663052);
    rustGeo.tube([posAt(g, 437, 0), posAt(g, 402, 0.38), M], 0.027, 0.023, 10586985);
    topPipePoints.push(v);
    if (w % 2 === 0)
      addYardIvyLeaf(ivyGeo, 1, v, yardVec3(0.03, -1.13, 0.14), yardVec3(1, 0, 0), 0.96, 7962209);
  }
  rustGeo.tube(topPipePoints, 0.043, 0.039, 9795166);
  rustGeo.emit(facadeGroup, ctx.mat("rust"));
  concreteGeo.emit(facadeGroup, ctx.mat("concrete"));
  ivyGeo.emit(facadeGroup, getYardIvyMaterial(ctx));
  for (const w of [149, 746, 1938]) {
    const g = xOfPx(w),
      y = 0.76 + rng() * 1.35;
    ctx.box(facadeGroup, "brick", 11572344, g, baseWallHeight + 1.23, -3.41, 0.84, y + 1, 0.78);
    ctx.box(facadeGroup, "concrete", 13018504, g, baseWallHeight + 1.72 + y * 0.5, -3.41, 0.94, 0.18, 0.89);
    for (const M of [-0.203, 0.203])
      ctx.rod(
        facadeGroup,
        "rust",
        11897451,
        [g + M, baseWallHeight + 1.78 + y * 0.5, -3.41],
        [g + M, baseWallHeight + 2.01 + y * 0.5, -3.41],
        0.121,
      );
  }
}
function addStreetFacade(parentGroup, ctx) {
  const facadeKit = createFacadeKit(
      parentGroup,
      ctx,
      "rue",
      22.55,
      -0.33,
      -Math.PI * 0.493,
      1774,
      887,
      23.14,
      12563884,
    ),
    {
      group: facadeGroup,
      X: xOfPx,
      Y: yOfPx,
      pos: posAt,
      quad: addQuad,
      patch: addPatch,
      opening: addOpening,
      box: addBox,
    } = facadeKit,
    rng = ctx.rng(243452),
    ironGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    wallSegments = [
      [
        0,
        600,
        0.08,
        [
          [84, 185],
          [265, 369],
          [467, 561],
        ],
      ],
      [
        600,
        1162,
        0.47,
        [
          [709, 812],
          [988, 1080],
        ],
      ],
      [
        1162,
        1774,
        -0.17,
        [
          [1277, 1371],
          [1468, 1556],
          [1643, 1730],
        ],
      ],
    ];
  function addDownpipe(h, m) {
    ironGeo.tube(
      [
        posAt(h, 0, m + 0.31),
        posAt(h, 36, m + 0.16),
        posAt(h, 269, m + 0.14),
        posAt(h + 3, 392, m + 0.12),
        posAt(h, 609, m + 0.149),
        posAt(h - 6, 827, m + 0.14),
        posAt(h - 6, 839, m + 0.23),
      ],
      0.063,
      0.059,
      8812905,
      8,
    );
    for (const w of [63, 221, 412, 684, 758]) {
      ironGeo.tube([posAt(h, w, m + 0.14), posAt(h, w + 7, m + 0.14)], 0.088, 0.084, 9927005, 9);
      ironGeo.tube([posAt(h, w, m), posAt(h, w, m + 0.14)], 0.034, 0.032, 5784884);
    }
  }
  for (let h = 0; h < wallSegments.length; h++) {
    const [m, w, g, y] = wallSegments[h];
    if (h > 0) {
      const D = wallSegments[h - 1][2];
      addQuad([m, 887, g, 0.71], [m, 887, D, 0.47], [m, 0, g, 0.61], [m, 0, D, 0.51]);
    }
    const M = [
      [
        [51, 159, 612, 887, 41],
        [264, 370, 610, 802, 9],
        [468, 561, 610, 801, 9],
      ],
      [
        [643, 924, 611, 809, 0],
        [1004, 1096, 610, 887, 4],
      ],
      [[1412, 1708, 574, 887, 28]],
    ][h];
    for (let D = 0; D < 3; D++) {
      const P = [0, 237, 568][D],
        L = [237, 568, 887][D],
        T = D === 2 ? M : y;
      let X = m;
      for (const q of T) {
        const [Y, V, I = D ? 308 : 37, C = D ? 501 : 202, $ = h ? 3 : 8] = q,
          B = h === 2 && D === 2;
        addPatch(X, P, Y, L, g);
        addOpening(Y, I, V, C, $, B ? 1.38 : 0.238, g, B ? 0.61 : 0.79, P, L);
        if (C !== 887) {
          addBox("concrete", 11313031, Y - 6, C, V + 6, C + 10, g + 0.169, 0.27);
          addBox("paint", 6510409, Y - 2, C + 10, V + 2, C + 14, g + 0.047, 0.086);
        }
        if (!B) {
          addBox("damaged", 12098682, Y - 7, I - 7, V + 7, I + 1, g + 0.079, 0.108);
          for (const [Z, E] of [
            [Y, -1],
            [V, 1],
          ]) {
            ironGeo.tube([posAt(Z, I + 8, g - 0.082), posAt(Z, C, g - 0.08)], 0.019, 0.022, 7561031);
            if (h !== 0 || D === 2 || Y === 265) continue;
            const F = rng() * 0.93 + 0.09,
              N = (C - I) * facadeKit.scale - 0.04,
              W = 0.31 + rng() * 0.23,
              R = new Group();
            R.position.copy(posAt(Z, (I + C) * 0.5, g + 0.062));
            R.rotation.y = -E * F;
            if (Y === 467 && E < 0 && !D) R.rotation.z = 0.127;
            facadeGroup.add(R);
            const G = E < 0 ? 6641996 : 6055260;
            for (const _ of [0.03, W - 0.03]) ctx.box(R, "paint", G, E * _, 0, 0.03, 0.05, N, 0.07);
            for (let _ = 0; _ < 23; _++) {
              if (rng() < 0.08) continue;
              const J = N * ((_ + 0.5) / 23 - 0.5),
                k = ctx.box(R, "wood", G, E * W * 0.5, J, 0.023, W - 0.084, N / 23, 0.044);
              k.rotation.x = -0.44;
              k.userData.uvOffset = [rng() * 0.52, rng() * 0.52];
            }
            for (const _ of [-1, 1])
              ctx.box(R, "rust", 7561806, E * 0.15, N * _ * 0.413, 0.081, 0.29, 0.054, 0.014);
          }
        }
        if (D === 1 && h === 0) {
          const Z = yOfPx(554),
            E = g + 0.38;
          addBox("concrete", 10126963, Y - 18, 556, V + 18, 572, g + 0.437, 0.49);
          for (let F = 0; F <= 11; F++) {
            const N = xOfPx(Y - 12 + ((V - Y + 24) * F) / 11),
              W = yardVec3(N, Z + 1.062, E);
            ironGeo.tube([yardVec3(N, Z, E), W], 0.016, 0.013, 5458755);
            if (F === 0 || F === 11) continue;
            const R = [];
            for (let G = 0; G <= 9; G++) {
              const _ = (YARD_TAU * G) / 9;
              R.push(yardVec3(N + 0.074 * Math.cos(_), Z + 0.51 + 0.282 * Math.sin(_), E + 0.022));
            }
            ironGeo.tube(R, 0.011, 0.011, 7562839, 4);
          }
          for (const F of [0.08, 0.87, 1.077])
            ironGeo.tube(
              [
                yardVec3(xOfPx(Y - 12), Z + F, g),
                yardVec3(xOfPx(Y - 12), Z + F, E),
                yardVec3(xOfPx(V + 12), Z + F, E),
                yardVec3(xOfPx(V + 12), Z + F, g),
              ],
              0.023,
              0.022,
              6771518,
            );
        }
        X = V;
      }
      addPatch(X, P, w, L, g);
    }
    const z = (w - m) * facadeKit.scale,
      v = xOfPx(0.5 * (w + m)),
      A = yOfPx(0),
      j = new Group();
    j.position.set(v, 0, g);
    facadeGroup.add(j);
    ctx.box(j, "brick", 9664345, 0, A * 0.5, -4.66, z - 0.012, A, 6.12);
    addTiledRoof(j, ctx, 6444 + h, z - 0.37, A, 3.8, 1.78);
    const S = (h === 1 ? 1 : -1) * z * 0.36;
    ctx.box(j, "damaged", 10128246, S, A + 1.37, -2.14, 0.91, 1.92, 0.56);
    ctx.box(j, "paint", 10586985, S, A + 2.39, -2.14, 1.05, 0.14, 0.67);
    for (const D of [-0.21, 0.21]) {
      const P = S + D;
      ctx.rod(j, "rust", 13738110, [P, A + 2.42, -2.14], [P, A + 2.8, -2.14], 0.133);
    }
    addDownpipe(m + 7, g);
    if (h === 1)
      for (let D = 0; D < 39; D++) {
        const P = posAt(621 + rng() ** 2 * 481, 59 + rng() * 539, g + 0.263),
          L = 0.31 + rng() * 0.88;
        addYardIvyLeaf(
          ivyGeo,
          D % 4 ? 2 : 1,
          P,
          yardVec3(0.52 * (rng() - 0.5), -L, 0.16),
          yardVec3(1, 0, 0),
          L,
          9990228,
        );
      }
  }
  for (const [h, m, w, g, y] of [
    [0, 601, 251, 0.34, 0.36],
    [609, 1161, 536, 0.58, 0.74],
    [1162, 1774, 233, 0.49, 0.33],
    [1177, 1772, 257, 0.41, 0.37],
    [581, 1485, 299, 0.61, 0.85],
  ]) {
    const M = [];
    for (let z = 0; z <= 14; z++) {
      const v = z / 14;
      M.push(posAt(h + (m - h) * v, w, y).add(yardVec3(0, -4 * g * v * (1 - v), 0.13 * Math.sin(v * 5))));
    }
    ironGeo.tube(M, 0.016, 0.018, 4143668, 5);
    for (const z of [M[0], M[M.length - 1]])
      ironGeo.tube([z, z.clone().add(yardVec3(0, -0.116, -0.51))], 0.056, 0.039, 8744280);
  }
  ironGeo.emit(facadeGroup, ctx.mat("iron"));
  ivyGeo.emit(facadeGroup, getYardIvyMaterial(ctx));
  facadeKit.finish();
}
function addFourgonWreck(parentGroup, ctx, colliders) {
  const vanGroup = new Group();
  vanGroup.rotation.y = 1.858;
  vanGroup.position.set(-21.33, YARD_GROUND_Y - 0.016, -3.12);
  parentGroup.add(vanGroup);
  const bodyGeo = new YardGeometryBatch(),
    rustGeo = new YardGeometryBatch(),
    paintGeo = new YardGeometryBatch(),
    bodyTint = new Color(14339520),
    shadeGeo = new YardGeometryBatch();
  for (const T of [-1.34, -0.32, 0.68, 1.41]) addShadeQuad(shadeGeo, T, 0, 3.39, 3.04, 0, 0.022);
  for (const T of [-1, 1])
    for (const X of [-1.52, 1.51]) addShadeQuad(shadeGeo, X, T * 0.877, 1.1, 0.71, 0, 0.024);
  const xAtPx = (T) => (T - 626) * 0.00408,
    yAtPx = (T) => (578 - T) * 0.00408,
    profileRows = [
      [16, 452, 1087, 0.578, 621, 621, 113, 122],
      [21, 420, 1112, 0.638, 624, 624, 143, 153],
      [34, 384, 1128, 0.681, 630, 631, 170, 175],
      [67, 333, 1146, 0.748, 663, 662, 192, 201],
      [113, 278, 1163, 0.823, 731, 716, 211, 213],
      [124, 262, 1167, 0.846, 740, 725, 217, 219],
      [128, 263, 1169, 0.887, 744, 731, 223, 227],
      [134, 263, 1170, 0.852, 749, 738, 218, 224],
      [163, 240, 1176, 0.879, 779, 767, 221, 228],
      [236, 185, 1189, 0.933, 851, 852, 232, 248],
      [269, 156, 1195, 0.951, 886, 886, 235, 254],
      [282, 146, 1197, 0.967, 909, 904, 239, 256],
      [303, 113, 1199, 0.968, 923, 931, 242, 259],
      [335, 77, 1198, 0.968, 978, 968, 249, 262],
      [358, 61, 1198, 0.962, 991, 999, 251, 264],
      [387, 58, 1198, 0.958, 1013, 1034, 252, 264],
      [439, 69, 1196, 0.955, 1089, 1114, 251, 262],
      [447, 69, 1195, 0.937, 1096, 1124, 250, 258],
      [459, 41, 1213, 0.989, 1107, 1134, 264, 271],
      [499, 42, 1213, 0.983, 1142, 1176, 263, 271],
      [517, 68, 1186, 0.915, 1164, 1189, 254, 262],
      [524, 90, 1169, 0.831, 1178, 1192, 214, 231],
    ];
  function profileAt(T) {
    let X = 1;
    for (; X < profileRows.length - 1 && T > profileRows[X][0];) X++;
    const q = profileRows[X - 1],
      Y = profileRows[X],
      V = (T - q[0]) / (Y[0] - q[0]);
    return q.map((I, C) => I + (Y[C] - I) * V);
  }
  function bodyPoint(T, X, q = 1, Y = 0) {
    const [, V, I, C] = profileAt(X),
      B = 0.049 * (1 - MathUtils.clamp(Math.min(T - V, I - T) / 29, 0, 1)) ** 2,
      Z = X > 143 && X < 356 ? 0.015 * Math.sin(T * 0.027) * Math.sin(X * 0.031) : 0;
    return yardVec3(xAtPx(T), yAtPx(X), q * (C - B + Y + Z));
  }
  const addBodyVertex = (T, X, q, Y = 1) => bodyGeo.vertex(T, X / 1254, 1 - q / 1254, bodyTint, Y);
  function addSideSkin(T) {
    const q = [253, 997],
      Y = [];
    for (let V = 0; V <= 58; V++) {
      const I =
        V < 5
          ? 69 + V * 15
          : V <= 23
            ? 144 + (V - 5) * 12
            : V < 35
              ? 360 + (V - 23) * 44
              : V <= 53
                ? 888 + (V - 35) * 12
                : 1104 + (V - 53) * 18.2;
      let C = 524;
      for (const $ of q) {
        const B = (I - $) / 103;
        if (Math.abs(B) < 1) C = Math.min(C, 505 - 102 * Math.sqrt(1 - B * B));
      }
      Y.push([I, C]);
    }
    for (let V = 0; V < profileRows.length; V++) {
      const I = bodyGeo.p.length / 3,
        [C, $, B] = profileRows[V];
      for (let Z = 0; Z <= 58; Z++) {
        const [E, F] = Y[Z],
          N = Math.min(C, F),
          W =
            C < 358
              ? $ + ((B - $) * (E - 69)) / 1126
              : Z < 5
                ? $ + ((144 - $) * Z) / 5
                : Z > 53
                  ? 1104 + ((B - 1104) * (Z - 53)) / 5
                  : E;
        addBodyVertex(bodyPoint(W, N, T), W, N, C > 496 ? 0.61 : 1);
      }
      if (V) bodyGeo.strip(I - 58 - 1, I, 58);
    }
  }
  function addHullSkin() {
    const T = [
        92, 120, 143, 148, 154, 166, 183, 191, 195, 202, 209, 221, 238, 254, 276, 311, 337, 349, 355, 358,
        363, 379, 408, 422, 427, 431, 445, 459, 464, 469, 475, 481, 486, 508, 536, 570, 604, 641, 683, 716,
        729, 738, 744, 750, 756, 764, 781, 802, 844, 885, 893, 898, 905, 920, 939, 965, 997, 1025, 1056, 1075,
        1087, 1094, 1101, 1111, 1140, 1164, 1171,
      ],
      X = [
        ...profileRows.map((Y) => Y[0]),
        138,
        143,
        147,
        153,
        158,
        179,
        214,
        244,
        251,
        258,
        263,
        275,
        289,
        309,
        314,
        319,
        346,
        352,
        367,
        379,
        399,
        407,
        419,
        429,
        485,
        493,
        503,
      ].sort((Y, V) => Y - V);
    let q = [];
    for (const Y of X) {
      const [, V, I] = profileAt(Y),
        C = [V, V + 11, V + 23, ...T.filter((B) => B > V + 24 && B < I - 24), I - 23, I - 11, I],
        $ = [];
      for (const B of C) {
        let Z = Y;
        for (const k of [253, 997]) {
          const y0 = (B - k) / 103;
          if (Math.abs(y0) < 1) Z = Math.min(Z, 505 - 102 * Math.sqrt(1 - y0 * y0));
        }
        const E = (k, y0, v0, c0, V0 = 8) =>
            MathUtils.clamp(Math.min(B - k, v0 - B, Z - y0, c0 - Z) / V0, 0, 1),
          F = E(462, 138, 754, 500),
          N = E(475, 147, 742, 265, 9),
          W = E(756, 310, 1163, 354, 7) + E(472, 310, 742, 354, 7),
          R = E(189, 137, 429, 502, 6),
          G = 0.033 * Math.exp(-((B - 614) ** 2 / 4200 + (Z - 385) ** 2 / 1260)),
          _ = 0.023 * F - 0.036 * N - 0.016 * W + 0.013 * R - G,
          J =
            (0.89 + 0.107 * F - 0.186 * N - 0.12 * W + 0.091 * R) *
            (1 - 0.49 * MathUtils.smoothstep(Z, 460, 524));
        $.push({
          u: B,
          b: Z,
          index: bodyGeo.p.length / 3,
        });
        addBodyVertex(bodyPoint(B, Z, 1, _), B, Z, J);
      }
      if (q.length) {
        let B = 0,
          Z = 0;
        for (; B < q.length - 1 || Z < $.length - 1;) {
          const E = q[B],
            F = $[Z],
            N = (q[B + 1]?.u ?? 1 / 0) < ($[Z + 1]?.u ?? 1 / 0) ? q[++B] : $[++Z],
            W = (E.b - F.b) * (N.u - F.u) - (E.u - F.u) * (N.b - F.b);
          if (Math.abs(W) > 0.001) bodyGeo.indices.push(E.index, F.index, N.index);
        }
      }
      q = $;
    }
  }
  addHullSkin();
  addSideSkin(-1);
  for (const T of [true, false]) {
    const q = T ? 310 : 940;
    for (let Y = 0; Y < profileRows.length; Y++) {
      const V = profileRows[Y],
        [I, C, $, B] = V,
        Z = bodyGeo.p.length / 3;
      for (let E = 0; E <= 20; E++) {
        const F = (E * 2) / 20 - 1,
          N = (1 - Math.pow(F, 6)) * (T ? -0.084 : 0.059),
          W = bodyPoint(T ? C : $, I);
        W.z *= F;
        W.x += N;
        addBodyVertex(W, q + F * V[T ? 6 : 7], V[T ? 4 : 5], 0.94 - 0.22 * Math.abs(F) ** 9);
      }
      if (T && I === 236) {
        bodyGeo.strip(Z - 20 - 1, Z, 3);
        bodyGeo.strip(Z - 4, Z + 20 - 3, 3);
      } else {
        if (Y) bodyGeo.strip(Z - 20 - 1, Z, 20);
      }
    }
  }
  for (let T = 0; T < 2; T++) {
    const X = bodyGeo.p.length / 3;
    for (let q = 0; q <= 18; q++) {
      const Y = q / 9 - 1,
        V = T ? 1087 : 452,
        I = yardVec3(
          xAtPx(V) + (T ? 0.059 : -0.084) * (1 - Y ** 6),
          yAtPx(16) + 0.037 * (1 - Y * Y),
          0.529 * Y,
        );
      addBodyVertex(I, V, 36 + 53 * Y * Y, 0.83 - 0.16 * (q % 2));
      if (T && q % 3 === 0)
        rustGeo.tube(
          [yardVec3(xAtPx(442), I.y, I.z), yardVec3(xAtPx(724), I.y + 0.009, I.z), I],
          0.009,
          0.008,
          9008483,
        );
    }
    if (T) bodyGeo.strip(X - 19, X, 18);
  }
  for (const T of [-1, 1]) {
    for (const q of [253, 997]) {
      const V = ($, B, Z) => {
        const E = B * Math.cos($),
          F = Math.max(-65, B * Math.sin($));
        return yardVec3(xAtPx(q + E), yAtPx(511 - F), T * Z);
      };
      let I = 0;
      for (const [$, B, Z] of [
        [85, 0.658, 0.23],
        [86, 0.816, 0.49],
        [83, 0.916, 0.64],
        [76, 0.943, 0.77],
        [65, 0.943, 0.76],
        [56, 0.931, 0.79],
        [54, 0.949, 0.95],
        [48, 0.949, 0.89],
        [43, 0.92, 0.79],
        [28, 0.912, 0.67],
        [22, 0.938, 0.75],
        [6, 0.938, 0.89],
        [0, 0.953, 0.84],
      ]) {
        const E = bodyGeo.p.length / 3;
        for (let F = 0; F <= 38; F++) {
          const N = (YARD_TAU * F) / 38;
          addBodyVertex(V(N, $, B), q + $ * Math.cos(N), 511 - Math.max(-65, $ * Math.sin(N)), Z);
        }
        if (I++) bodyGeo.strip(E - 38 - 1, E, 38);
      }
      for (let $ = 0; $ < 5; $++) {
        const B = (YARD_TAU * $) / 5;
        rustGeo.tube([V(B, 25, 0.917), V(B, 25, 0.948)], 0.011, 0.013, 6903107, 6);
      }
      const C = [];
      for (let $ = 0; $ <= 24; $++) C.push(V((Math.PI * $) / 24, 111, 0.961));
      rustGeo.tube(C, 0.018, 0.014, 7888972, 6);
      ctx.rod(
        vanGroup,
        "damaged",
        1907481,
        [xAtPx(q), 0.336, T * 0.514],
        [xAtPx(q), 0.336, T * 0.821],
        0.407,
        20,
      );
      colliders.push({
        x:
          vanGroup.position.x +
          xAtPx(q) * Math.cos(vanGroup.rotation.y) +
          T * 0.85 * Math.sin(vanGroup.rotation.y),
        z:
          vanGroup.position.z -
          xAtPx(q) * Math.sin(vanGroup.rotation.y) +
          T * 0.85 * Math.cos(vanGroup.rotation.y),
        r: 0.71,
      });
    }
    for (const [q, Y, V] of [
      [268, 1162, 126],
      [467, 752, 141],
      [464, 755, 498],
    ])
      rustGeo.tube(
        [bodyPoint(q, V, T, 0.02), bodyPoint((q + Y) / 2, V, T, 0.024), bodyPoint(Y, V, T, 0.024)],
        0.015,
        0.013,
        12034952,
        6,
      );
    for (const [q, Y] of [
      [394, 301],
      [504, 329],
    ]) {
      const V = bodyPoint(q, Y, T, 0.027);
      paintGeo.tube(
        [
          V.clone().add(yardVec3(-0.073, 0, 0)),
          V.clone().add(yardVec3(-0.054, 0, 0.026 * T)),
          V.clone().add(yardVec3(0.068, 0, 0.026 * T)),
          V.clone().add(yardVec3(0.079, 0, 0)),
        ],
        0.012,
        0.013,
        5064766,
      );
    }
    for (const q of [427, 466, 751]) {
      const Y = [139, 183, 278, 372, 499].map((V) => bodyPoint(q, V, T, 0.001));
      paintGeo.tube(Y, 0.005, 0.006, 2629143);
    }
    const X = [
      [210, 276],
      [212, 254],
      [283, 149],
      [304, 137],
      [401, 137],
      [419, 148],
      [419, 249],
      [404, 273],
      [210, 276],
    ];
    paintGeo.tube(
      X.map(([q, Y]) => bodyPoint(q, Y, T, 0.013)),
      0.014,
      0.016,
      4471088,
    );
    if (T > 0) {
      const q = bodyPoint(227, 294, T),
        Y = q.clone().add(yardVec3(-0.057, 0.069, 0.217));
      rustGeo.tube([q, Y, Y.clone().add(yardVec3(-0.056, 0.109, 0.024))], 0.011, 0.009, 6640192);
    }
    ctx.box(vanGroup, "fabric", 4537394, xAtPx(378), 0.988, T * 0.496, 0.147, 0.49, 0.49).rotation.z = -0.136;
    ctx.box(vanGroup, "fabric", 3484711, xAtPx(397), 1.25, T * 0.496, 0.148, 0.123, 0.316);
  }
  ctx.box(vanGroup, "damaged", 2170394, 0.02, 0.37, 0, 4.118, 0.313, 1.53);
  ctx.box(vanGroup, "wood", 4668725, 0.245, 0.796, 0, 0.1, 0.84, 1.763);
  for (let T = 0; T < 8; T++) {
    const X = yardVec3(xAtPx(57) - 0.09, 0.591 + T * 0.028, 0);
    paintGeo.tube(
      [X.clone().add(yardVec3(0, 0, -0.485)), X.clone().add(yardVec3(0, 0, 0.53))],
      0.009,
      0.011,
      5060647,
      4,
    );
  }
  for (const T of [-1, 1]) {
    const X = yardVec3(xAtPx(144) - 0.081, yAtPx(281), T * 0.43);
    rustGeo.tube([X, X.clone().add(yardVec3(0.061, 0.053, 0.31))], 0.007, 0.008, 7361864);
    const q = T * 0.701,
      Y = yardVec3(xAtPx(58) - 0.081, 0.669, q);
    for (let V = 0; V < 3; V++) {
      const I = Y.clone().add(yardVec3(-0.034, 0.063 * Math.cos(2.6 * V), 0.062 * Math.sin(2.6 * V)));
      paintGeo.tube([Y, I], 0.008, 0.005, 6571827);
    }
  }
  ctx.box(vanGroup, "paint", 3419176, xAtPx(426), 1.31, 0, 0.063, 0.87, 1.58);
  ctx.box(vanGroup, "fabric", 2696479, xAtPx(350), 1.752, 0, 0.734, 0.082, 1.63);
  ctx.box(vanGroup, "paint", 3682085, xAtPx(186), 1.153, 0, 0.287, 0.163, 1.61);
  const m = yardVec3(xAtPx(267), 1.28, 0.473);
  paintGeo.tube([yardVec3(xAtPx(186), 1.071, 0.473), m], 0.037, 0.031, 4470310, 8);
  const w = [];
  for (let T = 0; T <= 24; T++) {
    const X = (YARD_TAU * T) / 24;
    w.push(m.clone().add(yardVec3(-0.117 * Math.sin(X), 0.145 * Math.sin(X), 0.187 * Math.cos(X))));
  }
  paintGeo.tube(w, 0.018, 0.019, 2433821, 7);
  for (const T of [0, 8, 16]) paintGeo.tube([m, w[T]], 0.013, 0.018, 3946804);
  paintGeo.tube(
    [
      bodyPoint(283, 149, 1, 0.018),
      bodyPoint(230, 216, 1, 0.051),
      bodyPoint(225, 271, 1, 0.14),
      bodyPoint(216, 313, 1, 0.093),
    ],
    0.009,
    0.007,
    4011055,
  );
  for (const T of [-1, 1]) {
    const X = xAtPx(52) - 0.094,
      q = T * 0.687;
    ctx.box(vanGroup, "iron", 2959394, X, 0.691, q, 0.033, 0.184, 0.236);
    const Y = [];
    for (const [V, I] of [
      [-0.121, -0.132],
      [0.122, -0.132],
      [0.122, 0.132],
      [-0.121, 0.132],
      [-0.121, -0.132],
    ])
      Y.push(yardVec3(X - 0.026, 0.689 + V, q + I));
    rustGeo.tube(Y, 0.019, 0.016, 11570791, 6);
    for (const V of [218, 273, 354, 396]) {
      const I = bodyPoint(V, 282, T, 0.044);
      paintGeo.tube([I, I.clone().add(yardVec3(0.016, -0.052, 0.019 * T))], 0.011, 0.006, 6968379, 4);
    }
  }
  const g = [
    bodyPoint(263, 126, 1, 0.028),
    bodyPoint(377, 128, 1, 0.027),
    bodyPoint(515, 126, 1, 0.029),
    bodyPoint(816, 130, 1, 0.031),
    bodyPoint(1165, 124, 1, 0.027),
  ];
  paintGeo.tube(g, 0.011, 0.014, 2696480, 6);
  const y = [
    [479, 158],
    [486, 149],
    [727, 149],
    [737, 155],
    [737, 247],
    [729, 259],
    [496, 259],
    [480, 248],
    [479, 158],
  ];
  rustGeo.tube(
    y.map(([T, X]) => bodyPoint(T, X, 1, 0.022)),
    0.009,
    0.012,
    12627349,
    5,
  );
  paintGeo.tube(
    [bodyPoint(465, 136, 1, 0.021), bodyPoint(464, 290, 1, 0.019), bodyPoint(466, 492, 1, 0.017)],
    0.013,
    0.011,
    3745051,
    6,
  );
  for (const [T, X, q] of [
    [472, 743, 0.029],
    [755, 1166, 0.011],
  ]) {
    const Y = [];
    for (let V = 0; V < 9; V++) Y.push(bodyPoint(T + ((X - T) * V) / 8, 313, 1, q));
    rustGeo.tube(Y, 0.012, 0.013, 7493443, 5);
  }
  rustGeo.tube(
    [
      bodyPoint(357, 506, 1, 0.003),
      bodyPoint(476, 513, 1, 0.034),
      bodyPoint(584, 503, 1, 0.047),
      bodyPoint(689, 513, 1, 0.019),
      bodyPoint(752, 511, 1, 0.004),
      bodyPoint(889, 516, 1, -0.005),
    ],
    0.025,
    0.023,
    8606518,
    7,
  );
  const M = bodyPoint(199, 269, 1, 0.224),
    z = bodyPoint(227, 294, 1).add(yardVec3(-0.057, 0.069, 0.217));
  rustGeo.tube([z, M], 0.016, 0.014, 8216654);
  const v = ctx.box(vanGroup, "paint", 4733488, M.x, M.y + 0.084, M.z, 0.072, 0.191, 0.144);
  v.rotation.set(0.16, 0.18, -0.21);
  ctx
    .box(vanGroup, "iron", 10724502, M.x + 0.035, M.y + 0.084, M.z + 0.002, 0.011, 0.151, 0.117)
    .rotation.copy(v.rotation);
  for (const T of [-0.564, 0.443, 1.62]) {
    const X = 2.394 + 0.017 * Math.sin(T * 4),
      q = [];
    for (const Y of [-0.914, -0.722, -0.36, 0, 0.36, 0.722, 0.914])
      q.push(yardVec3(T, X + 0.017 * Math.cos(Y * 2.7), Y));
    rustGeo.tube(q, 0.016, 0.018, 9797999, 6);
    for (const Y of [-1, 1]) {
      const V = yardVec3(T, 1.853, Y * 0.865),
        I = yardVec3(T, X - 0.014, Y * 0.813);
      rustGeo.tube(
        [V, yardVec3(T, 2.053, Y * 0.814), yardVec3(T, 2.251, Y * 0.728), I],
        0.019,
        0.017,
        9991252,
      );
      rustGeo.tube([V.clone().add(yardVec3(0.09, 0.022, 0)), I], 0.011, 0.013, 5719085);
      ctx.box(vanGroup, "rust", 7888975, V.x, V.y, V.z, 0.147, 0.058, 0.068);
    }
  }
  for (const T of [-1, 1]) {
    const X = [
      yardVec3(-0.686, 2.39, 0.815 * T),
      yardVec3(0.41, 2.409, 0.812 * T),
      yardVec3(1.717, 2.381, 0.817 * T),
    ];
    rustGeo.tube(X, 0.014, 0.017, 10648408);
  }
  paintGeo.tube(
    [
      yardVec3(1.62, 2.395, 0.81),
      yardVec3(1.611, 2.439, 0.64),
      yardVec3(1.414, 2.331, 0.55),
      yardVec3(1.088, 2.308, 0.291),
      yardVec3(0.443, 2.397, 0.161),
    ],
    0.012,
    0.011,
    4601649,
  );
  const j = 2169881;
  ctx.box(vanGroup, "iron", j, 0.23, 0.226, 0.237, 3.546, 0.184, 1.122);
  ctx.box(vanGroup, "iron", 3812900, -0.05, 0.194, 0.799, 1.872, 0.143, 0.109);
  ctx.box(vanGroup, "rust", 4665892, 0.015, 0.175, 0.912, 1.349, 0.064, 0.148);
  for (const T of [-1.522, 1.514]) {
    paintGeo.tube(
      [yardVec3(T, 0.224, -0.741), yardVec3(T, 0.262, 0), yardVec3(T, 0.224, 0.741)],
      0.072,
      0.068,
      j,
      8,
    );
    for (const X of [-1, 1]) {
      const q = ctx.box(vanGroup, "paint", 2104601, T, 0.048, X * 0.833, 0.373, 0.095, 0.218);
      q.rotation.y = X * 0.038;
      for (let Y = 0; Y < 7; Y++) {
        const V = (0.74 + 0.084 * Y) * Math.PI,
          I = yardVec3(T + 0.342 * Math.cos(V), Math.max(0.061, 0.278 + 0.339 * Math.sin(V)), X * 0.865);
        paintGeo.tube(
          [I.clone().add(yardVec3(-0.036, 0, -0.045)), I.clone().add(yardVec3(0.028, 0.004, 0.046))],
          0.009,
          0.009,
          j,
          4,
        );
      }
    }
  }
  rustGeo.tube(
    [
      yardVec3(-0.39, 0.173, 0.732),
      yardVec3(0.54, 0.137, 0.74),
      yardVec3(0.91, 0.102, 0.662),
      yardVec3(1.58, 0.22, 0.52),
      yardVec3(2.218, 0.172, 0.56),
      yardVec3(2.46, 0.122, 0.574),
    ],
    0.031,
    0.034,
    6113332,
    7,
  );
  const weedLeafGeo = new YardGeometryBatch(),
    grassGeo = new YardGeometryBatch(),
    rngWeeds = ctx.rng(28645);
  for (const [T, X, q] of [
    [-1.947, 0.964, 0.279],
    [-1.733, 0.954, 0.137],
    [-1.286, 0.922, 0.19],
    [-0.938, 0.876, 0.219],
    [-0.749, 0.91, 0.238],
    [-0.417, 0.941, 0.105],
    [0.384, 0.908, 0.119],
    [0.986, 0.901, 0.241],
    [1.193, 0.933, 0.208],
    [1.598, 1.013, 0.091],
    [1.852, 0.992, 0.378],
    [2.043, 0.98, 0.327],
    [2.26, 0.842, 0.228],
    [2.3, 0.499, 0.29],
    [-2.401, 0.614, 0.154],
  ]) {
    const Y = yardVec3(T, 0.011, X);
    addGrassTuft(grassGeo, Y, q, 18, rngWeeds);
    for (let V = 0; V < 4; V++) {
      const I = V * 1.49 + rngWeeds() * 0.91,
        C = yardPolarVec(I, q * 0.43, q * (0.64 + rngWeeds() * 0.61));
      addYardAtlasLeaf(
        weedLeafGeo,
        V % 2 ? 3 : 6,
        Y,
        C,
        I + 0.58,
        q * (V % 2 ? 0.91 : -1.17),
        V % 2 ? 11117159 : 10263411,
        0.12,
        2,
      );
    }
    addShadeQuad(shadeGeo, T, X, q * 1.72, q * 1.49, 0, 0.022);
  }
  weedLeafGeo.emit(vanGroup, getYardLeafMaterial(ctx));
  grassGeo.emit(
    vanGroup,
    ctx.mat("yardLeafBlade", 12759674, {
      roughness: 0.92,
      side: 2,
    }),
  );
  emitShadeDecals(shadeGeo, vanGroup, ctx);
  const L = bodyPoint(333, 113, 1, 0.038);
  rustGeo.tube(
    [L, L.clone().add(yardVec3(0.136, 0.51, 0.122)), L.clone().add(yardVec3(0.438, 0.886, 0.13))],
    0.006,
    0.002,
    5524033,
    4,
  );
  bodyGeo.emit(
    vanGroup,
    ctx.mat("yardFourgon", 16777215, {
      map: "/env/yard/fourgon.webp",
      normalMap: "/env/yard/fourgon-n.webp",
      bump: 0.79,
      alphaTest: 0.37,
      side: 2,
      roughness: 0.69,
      metalness: 0.11,
    }),
  );
  rustGeo.emit(vanGroup, ctx.mat("rust"));
  paintGeo.emit(vanGroup, ctx.mat("paint"));
  for (let T = -2; T <= 2; T++)
    colliders.push({
      x: -21.33 + T * 0.207,
      z: -3.12 + T * 0.763,
      r: 1.55,
    });
}
const YARD_NOTICE_ATLAS = [
  [7, 38, 512, 400],
  [520, 38, 1041, 400],
  [1049, 84, 1528, 377],
  [21, 429, 488, 1002],
  [517, 430, 1032, 997],
  [1062, 428, 1515, 991],
];
function addWallNotice(parentGroup, ctx, noticeIdx, center, normal, width, roll = 0) {
  const noticeGeo = new YardGeometryBatch(),
    paperTint = new Color(noticeIdx < 3 ? 13944236 : 12759966),
    [uMin, vMin, uMax, vMax] = YARD_NOTICE_ATLAS[noticeIdx],
    height = (width * (vMax - vMin)) / (uMax - uMin),
    faceNormal = normal.clone().normalize(),
    rightVec = (Math.abs(faceNormal.y) > 0.94 ? yardVec3(1, 0, 0) : YARD_UP_AXIS)
      .clone()
      .cross(faceNormal)
      .normalize()
      .applyAxisAngle(faceNormal, roll),
    upVec = faceNormal.clone().cross(rightVec),
    pointAt = (v, A, j) =>
      center
        .clone()
        .addScaledVector(rightVec, v * width)
        .addScaledVector(upVec, A * height)
        .addScaledVector(faceNormal, j),
    rng = ctx.rng(59713 + Math.abs(Math.floor(center.x * 311 + center.z * 409))),
    segments = noticeIdx < 3 ? 4 : 6;
  for (let v = 0; v <= segments; v++) {
    const A = noticeGeo.p.length / 3,
      j = v / segments;
    for (let S = 0; S <= segments; S++) {
      const D = S / segments,
        P = D - 0.5,
        L = j - 0.5,
        T =
          noticeIdx < 3
            ? 0.009 * Math.abs(P) * j + 0.017
            : (0.024 + 0.037 * rng() * (0.37 + L * L) + 0.044 * Math.pow(Math.abs(P * 2), 3)) * width;
      noticeGeo.vertex(
        pointAt(P, L, T),
        (uMin + (uMax - uMin) * D) / 1536,
        1 - (vMax - (vMax - vMin) * j) / 1024,
        paperTint,
        0.81 + rng() * 0.22,
      );
    }
    if (v) noticeGeo.strip(A - segments - 1, A, segments);
  }
  noticeGeo.emit(
    parentGroup,
    ctx.mat("yardNotices", 16777215, {
      map: "/env/yard/notices.webp",
      alphaTest: 0.47,
      roughness: 0.71,
      side: 2,
    }),
  );
  if (noticeIdx >= 3) return;
  ctx
    .box(parentGroup, "rust", 12883062, center.x, center.y, center.z, width * 0.956, height * 0.944, 0.014)
    .quaternion.setFromRotationMatrix(new Matrix4().makeBasis(rightVec, upVec, faceNormal));
  const M = new YardGeometryBatch(),
    z = noticeIdx === 2 ? [0] : [-0.416, 0.416];
  for (const v of [-0.431, 0.431])
    for (const A of z)
      M.tube([pointAt(v, A, -0.021), pointAt(v, A, 0.024), pointAt(v, A, 0.036)], 0.014, 0.009, 7755585, 7);
  M.emit(parentGroup, ctx.mat("iron"));
}
function addChangingCabins(parentGroup, ctx) {
  const rng = ctx.rng(671978);
  for (const [cabinX, cabinZ, cabinRotY, rowWidth, wallHeight, layoutVariant] of [
    [-24.11, 11.94, 1.623, 10.36, 5.24, true],
    [-25.04, -14.29, 1.406, 9.24, 4.35, false],
  ]) {
    const cabinGroup = new Group();
    cabinGroup.rotation.y = cabinRotY;
    cabinGroup.position.set(cabinX, YARD_GROUND_Y, cabinZ);
    parentGroup.add(cabinGroup);
    const rustGeo = new YardGeometryBatch(),
      ivyGeo = new YardGeometryBatch(),
      addCabinBox = (m, w, g, y, M, z, v, A) => {
        const j = ctx.box(cabinGroup, m, w, g, y, M, z, v, A);
        j.userData.uvOffset = [rng() * 3, rng() * 3];
        return j;
      },
      brickColor = 10191205,
      concreteColor = 9927005,
      halfWidth = rowWidth * 0.5,
      bayWidth = rowWidth / 3;
    addCabinBox("brick", 6309684, 0, wallHeight * 0.44, -5.7, rowWidth + 0.13, wallHeight * 0.88, 0.37);
    addCabinBox("concrete", 7628891, 0, 0.042, -2.61, rowWidth, 0.085, 6.12);
    for (const m of [-1, 1]) {
      addCabinBox(
        "brick",
        brickColor,
        m * halfWidth,
        wallHeight * 0.49,
        -2.87,
        0.387,
        wallHeight * 0.98,
        5.66,
      );
      const w = new BufferGeometry(),
        g = m * (halfWidth + 0.18);
      w.setAttribute(
        "position",
        new Float32BufferAttribute(
          [g, wallHeight - 0.24, -5.63, g, wallHeight - 0.27, 0, g, wallHeight + 1.53, -3.6],
          3,
        ),
      );
      w.setAttribute("uv", new Float32BufferAttribute([0, 0, 5.63, 0, 2.1, 1.86], 2));
      w.computeVertexNormals();
      cabinGroup.add(
        new Mesh(
          w,
          ctx.mat("brick", 9204060, {
            side: 2,
          }),
        ),
      );
      const y = addCabinBox("wood", 9661e3, m * (halfWidth - 0.78), 1.498, 0.552, 0.103, 3.54, 0.157);
      y.rotation.z = 0.33 * m;
    }
    for (let m = 0; m < 4; m++) {
      const w = m * bayWidth - halfWidth,
        g = m === 1 || (!layoutVariant && m === 2),
        y = g ? wallHeight * 0.46 : wallHeight;
      addCabinBox("brick", brickColor, w, y * 0.5, -0.137, 0.564, y, 0.541);
      addCabinBox("damaged", 10391412, w, 0.304, -0.094, 0.69, 0.604, 0.641);
      if (!g) {
        addCabinBox("concrete", 12035469, w, y - 0.235, -0.086, 0.735, 0.184, 0.619);
        addCabinBox("paint", 7757126, w, y - 0.105, -0.095, 0.668, 0.086, 0.598);
      } else {
        for (let S = 0; S < 4; S++)
          for (let D = 0; D < 2; D++) {
            const P = Math.floor(rng() * 6);
            for (let L = 0; L < P; L++) {
              const T = addCabinBox(
                "concrete",
                rng() < 0.4 ? 10316109 : 7553840,
                w + (S - 1.5) * 0.136,
                y + 0.043 + L * 0.085,
                -0.132 + (D - 0.5) * 0.242,
                0.13,
                0.079,
                0.229,
              );
              T.rotation.z = (rng() - 0.5) * 0.083;
            }
          }
        for (const S of [-1, 1])
          rustGeo.tube(
            [
              yardVec3(w + S * 0.121, y, -0.13),
              yardVec3(w + S * 0.135, y + 0.74, -0.08),
              yardVec3(w + S * 0.23, y + 1.23, rng() * 0.34),
            ],
            0.014,
            0.011,
            8214589,
          );
      }
      if (m === 3) continue;
      const M = w + bayWidth * 0.5,
        z = bayWidth - 0.51,
        v = m === (layoutVariant ? 2 : 0),
        A = v ? 0.18 : 0.96;
      if (!v) {
        addCabinBox("brick", 9795172, M, A * 0.5, -0.113, z, A, 0.336);
        addCabinBox("concrete", 9008730, M, A, -0.073, z, 0.129, 0.538);
      }
      const j = wallHeight - 0.72;
      addCabinBox("brick", 10385500, M, wallHeight - 0.34, -0.16, z, 0.667, 0.43);
      addCabinBox("concrete", concreteColor, M, j, -0.072, z + 0.27, 0.25, 0.494);
      if (v)
        for (let S = 0; S < 2; S++) {
          const D = new Group(),
            P = S === 0 ? 1 : -1;
          D.position.set(M - P * z * 0.5, 0.02, 0.023);
          D.rotation.y = -P * (S ? 0.183 : 1.034);
          cabinGroup.add(D);
          const L = P * 0.25 * z;
          ctx.box(D, "paint", 4546904, L, j * 0.49, 0, z * 0.484, j * 0.982, 0.067);
          for (let T = 0; T < 7; T++) {
            const X = P * z * (0.048 + 0.066 * T);
            ctx.box(D, "paint", 7508357, X, j * 0.48, 0.072, 0.036, j * 0.91, 0.074);
          }
          for (const T of [0.15, j * 0.53, j - 0.17])
            ctx.box(D, "rust", 9859671, L, T, 0.111, 0.5 * z, 0.116, 0.079);
          addWallNotice(
            D,
            ctx,
            S ? 3 : 1,
            yardVec3(L, j * 0.645, 0.144),
            yardVec3(0, 0, 1),
            0.681,
            S ? 0.038 : -0.049,
          );
        }
      else {
        for (let S = 0; S <= 6; S++) {
          const D = M + z * (S / 6 - 0.5),
            P = rng() < 0.183,
            L = P ? A + rng() * 1.23 : j;
          rustGeo.tube(
            [
              yardVec3(D, A, 0.034),
              yardVec3(D, 0.65 * L + 0.35 * A, 0.043),
              yardVec3(D + (P ? 0.076 : 0), L, 0.033),
            ],
            0.024,
            0.022,
            8873803,
          );
        }
        for (let S = 0; S <= 5; S++) {
          if (m === 1 && S === 3) continue;
          const D = A + (S * (j - A)) / 5;
          rustGeo.tube(
            [yardVec3(M - z * 0.5, D, 0.04), yardVec3(M + z * 0.5, D + 0.03, 0.031)],
            0.022,
            0.025,
            7493693,
          );
        }
      }
    }
    for (let m = 0; m < 5; m++) {
      const w = -halfWidth + m * 0.5 * halfWidth,
        g = yardVec3(w, wallHeight - 0.24, -0.064),
        y = yardVec3(w, wallHeight + 1.21, -3.74),
        M = yardVec3(w, wallHeight - 0.19, -5.68);
      rustGeo.tube([g, y, M, g], 0.068, 0.064, 9595207, 6);
      rustGeo.tube([y, y.clone().add(yardVec3(0, -1.44, 0.01))], 0.059, 0.05, 9992276);
      if (m < 4) {
        const z = yardVec3(w, wallHeight - 0.218, 0.11),
          v = 6964787;
        rustGeo.tube([z, z.clone().add(yardVec3(halfWidth * 0.5, 0.43, -0.11))], 0.044, 0.034, v);
        rustGeo.tube(
          [z.clone().add(yardVec3(0, 0.29, -0.09)), z.clone().add(yardVec3(halfWidth * 0.5, 0.04, -0.11))],
          0.032,
          0.039,
          v,
        );
      }
    }
    addTiledRoof(cabinGroup, ctx, layoutVariant ? 9112 : 787, rowWidth + 0.34, wallHeight, 3.95, 1.61, true);
    for (let m = 0; m < 36; m++) {
      const w = yardVec3((rng() - 0.5) * rowWidth, wallHeight - rng() * 0.14, 0.36),
        g = 0.26 + 1.79 * rng() ** 2;
      addYardIvyLeaf(
        ivyGeo,
        rng() < 0.51 ? 1 : 0,
        w,
        yardVec3((rng() - 0.5) * 0.25, -g, 0.263),
        yardVec3(1, 0, 0),
        g * (rng() < 0.5 ? 1 : -1),
        8226909,
      );
    }
    for (const m of [-halfWidth, -halfWidth + bayWidth])
      for (let w = 0; w < 16; w++) {
        const g = yardVec3(m + (rng() - 0.5) * 0.52, 0.26 + rng() * 1.93, 0.222 + rng() * 0.19);
        addYardIvyLeaf(
          ivyGeo,
          rng() < 0.64 ? 0 : 1,
          g,
          yardVec3(0.372 * (rng() - 0.5), -0.71, 0.068),
          yardVec3(1, 0, 0),
          0.55 + rng() * 0.6,
          7635547,
        );
      }
    rustGeo.emit(cabinGroup, ctx.mat("rust"));
    ivyGeo.emit(cabinGroup, getYardIvyMaterial(ctx));
  }
}
function addShadeQuad(geo, posX, posZ, sizeX, sizeZ, yaw = 0, posY = YARD_GROUND_Y + 0.004) {
  const center = yardVec3(posX, posY, posZ),
    black = new Color(0),
    baseIndex = geo.p.length / 3,
    axisU = yardPolarVec(yaw, sizeX * 0.5, 0),
    axisV = yardPolarVec(yaw + Math.PI * 0.5, sizeZ * 0.5, 0);
  for (const c of [-1, 1])
    for (const i of [-1, 1]) {
      const p = center.clone().addScaledVector(axisU, c).addScaledVector(axisV, i);
      geo.vertex(p, c * 0.5 + 0.5, i * 0.5 + 0.5, black);
    }
  geo.strip(baseIndex, baseIndex + 2, 1);
}
function emitShadeDecals(shadeGeo, parentGroup, ctx) {
  shadeGeo.emit(
    parentGroup,
    ctx.mat("yardShade", 16777215, {
      map: "/env/yard/shade.webp",
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      roughness: 1,
      metalness: 1,
      side: 2,
    }),
    true,
  );
}
function addSaggingNetFences(parentGroup, ctx, colliders) {
  const rng = ctx.rng(744392),
    netGeo = new YardGeometryBatch(),
    rustGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    shadeGeo = new YardGeometryBatch(),
    postColor = 10121290,
    capColor = 5588532,
    netTints = [6837064, 10910294, 9008730, 6574144];
  function addSaggingNet(y, M, z, v, A, j) {
    const S = y.distanceTo(M),
      D = M.clone().sub(y).normalize(),
      P = D.clone().cross(YARD_UP_AXIS).normalize(),
      L = (q, Y) => {
        const V = q / S,
          I = Math.sin(Math.PI * V),
          C = A * Y + 0.053 * I * Math.cos(V * 8.6 + Y * 2.7) + 0.031 * Math.sin(V * 19),
          $ = v * (1 - (V - 0.54) ** 2 * 2.1) * I;
        return y
          .clone()
          .addScaledVector(D, q)
          .addScaledVector(P, C)
          .addScaledVector(YARD_UP_AXIS, 0.134 + Y * (z - 0.189 - $));
      },
      T = 0.139,
      X = S + z;
    for (const q of [-1, 1])
      for (let Y = -z; Y < X; Y += T) {
        let V = Math.max(0, q === 1 ? -Y : Y - S),
          I = Math.min(z, q === 1 ? S - Y : Y);
        if (V + 0.007 >= I) continue;
        const C = Math.ceil((I - V) / 0.246),
          $ = new Color(netTints[Math.floor(rng() * 4)]),
          B = D.clone().addScaledVector(YARD_UP_AXIS, -q).normalize().multiplyScalar(0.0042);
        let Z;
        for (let E = 0; E <= C; E++) {
          const F = V + ((I - V) * E) / C,
            N = Y + F * q,
            W = j && (N / S - 0.56) ** 2 * 5.2 + (F / z - 0.62) ** 2 * 3.1 < 0.29 + 0.18 * rng(),
            R = L(N, F / z);
          if (W) {
            if (Z && rng() < 0.31) {
              const _ = Z.clone()
                .addScaledVector(P, 0.17 * rng())
                .addScaledVector(YARD_UP_AXIS, -0.143);
              rustGeo.tube([Z, R.clone().lerp(Z, 0.57), _], 0.006, 0.003, 10123102, 3);
            }
            Z = null;
            continue;
          }
          const G = netGeo.p.length / 3;
          netGeo.vertex(R.clone().sub(B), N, F, $, 0.69);
          netGeo.vertex(R.clone().add(B), N + 0.007, F, $, 1.04);
          if (Z) netGeo.strip(G - 2, G, 1);
          Z = R;
        }
      }
    for (const q of [0, 1]) {
      const Y = [];
      for (let V = 0; V <= 14; V++) Y.push(L((S * V) / 14, q));
      rustGeo.tube(Y, 0.012, 0.014, q ? postColor : capColor, 5);
    }
    for (let q = 0; q < 7; q++) {
      const Y = S * rng(),
        V = 0.36 + rng() * 0.69,
        I = L(Y, 0.73 + rng() * 0.28);
      addYardIvyLeaf(
        ivyGeo,
        q % 3 ? 1 : 2,
        I,
        yardVec3(0.06, -V, 0.073),
        D,
        V * (rng() < 0.5 ? 1 : -1),
        9010524,
      );
    }
  }
  for (const [y, M, z, v, A, j] of [
    [-18.71, -15.86, 4, 2.38, 2.16, 0.41],
    [-18.46, 2.66, 4, 2.54, 1.94, 0.34],
    [-23.82, -8.56, 6, 2.37, 2.52, 0.18],
    [16.92, -13.6, 4, 2.65, 2.27, 0.46],
    [16.75, 2.14, 4, 2.54, 2.09, 0.24],
  ]) {
    let S;
    for (let D = 0; D <= z; D++) {
      const P = yardVec3(y + (rng() - 0.5) * 0.136, YARD_GROUND_Y, M + v * D),
        L = (rng() - 0.5) * 0.34,
        T = P.clone().add(yardVec3(L, A + 0.163, 0.118 * (rng() - 0.5)));
      rustGeo.tube([P, T], 0.058, 0.047, postColor, 8);
      for (const X of [0.12, 0.78, 0.94, 1]) {
        const q = P.clone().lerp(T, X);
        rustGeo.tube([q, q.clone().add(yardVec3(0, 0.036, 0.002))], 0.069, 0.066, capColor, 7);
      }
      ctx.box(parentGroup, "concrete", 9995894, P.x, YARD_GROUND_Y + 0.168, P.z, 0.394, 0.337, 0.383);
      addShadeQuad(shadeGeo, P.x, P.z, 0.72, 0.68);
      colliders.push({
        x: P.x,
        z: P.z,
        r: 0.62,
      });
      if (S) {
        const X = D === z || rng() < 0.24,
          q = X ? 0.74 + rng() * 0.72 : 0.046 + rng() * 0.32;
        addSaggingNet(S, P, A, q, L, X);
        if (!(X && D % 2)) {
          const Y = P.clone().lerp(S, 0.5),
            V = ctx.box(
              parentGroup,
              "damaged",
              10258028,
              Y.x,
              YARD_GROUND_Y + j * 0.5,
              Y.z,
              0.216,
              j,
              v - 0.06,
            );
          V.userData.uvOffset = [rng(), rng()];
          ctx.box(parentGroup, "concrete", 11247755, Y.x, YARD_GROUND_Y + j, Y.z, 0.26, 0.061, v - 0.07);
        }
      }
      S = P;
    }
  }
  const gateBaseA = yardVec3(-18.671, YARD_GROUND_Y, -6.324),
    gateTopA = gateBaseA.clone().add(yardVec3(0, 2.24, 0)),
    gateBaseB = yardVec3(-19.607, YARD_GROUND_Y, -4.74),
    gateTopB = gateBaseB.clone().add(yardVec3(-0.03, 1.64, 0.18)),
    gateLowA = gateBaseA.clone().add(yardVec3(0, 0.33, 0)),
    gateLowB = gateBaseB.clone().add(yardVec3(0, 0.066, 0.12));
  rustGeo.tube([gateTopA, gateTopB, gateLowB, gateLowA, gateTopA], 0.037, 0.041, postColor, 7);
  rustGeo.tube([gateLowA, gateTopB], 0.031, 0.026, capColor);
  const signPos = yardVec3(-19.04, 0.39, -5.53),
    signDir = yardVec3(0.876, 0.08, 0.51).normalize();
  addWallNotice(parentGroup, ctx, 0, signPos, signDir, 0.68, -0.152);
  for (let y = 1; y < 13; y++) {
    if (y === 5 || y === 8) continue;
    const M = y / 13,
      z = gateTopA.clone().lerp(gateTopB, M);
    if (y === 7) z.y -= 0.318;
    const v = gateLowA.clone().lerp(gateLowB, M),
      A = v
        .clone()
        .lerp(z, 0.51)
        .add(yardVec3(0.037 * rng(), 0, 0.072 * (rng() - 0.5)));
    rustGeo.tube([v, A, z], 0.014, 0.016, postColor, 5);
  }
  for (const y of [gateLowA, gateTopA])
    rustGeo.tube([y, y.clone().add(yardVec3(0.016, -0.126, -0.034))], 0.068, 0.064, 7491898, 8);
  for (let y = 0; y < 18; y++) {
    const M = gateTopA.clone().lerp(gateTopB, rng() * 0.61);
    if (y % 3) M.y -= 0.57 + rng() * 0.51;
    const z = 0.29 + rng() * 0.7;
    addYardIvyLeaf(ivyGeo, y % 5 ? 2 : 0, M, yardVec3(0.06, -z, 0.063), yardVec3(-0.43, 0, 0.92), z, 8746320);
  }
  rustGeo.emit(parentGroup, ctx.mat("rust"));
  netGeo.emit(
    parentGroup,
    ctx.mat("iron", 16777215, {
      side: 2,
    }),
  );
  ivyGeo.emit(parentGroup, getYardIvyMaterial(ctx));
  emitShadeDecals(shadeGeo, parentGroup, ctx);
}
function scatterEdgeRubbleAndPallets(parentGroup, ctx, colliders) {
  const rng = ctx.rng(148995),
    marginGeo = new YardGeometryBatch(),
    rubbleGeo = new YardGeometryBatch(),
    pipeGeo = new YardGeometryBatch(),
    shadeGeo = new YardGeometryBatch(),
    coilGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch();
  function addMarginStrip(p, b, h, m, w, g, y) {
    const M = new Color(g),
      z = yardVec3(b, YARD_GROUND_Y - 0.032, h),
      v = yardPolarVec(m, 1, 0),
      A = v.clone().cross(YARD_UP_AXIS),
      [j, S] = [
        [2, 329],
        [335, 684],
        [695, 1023],
      ][p],
      D = (w * (S - j)) / 1536,
      P = 19;
    for (let L = 0; L <= 4; L++) {
      const T = [0, 0.123, 0.36, 0.71, 1][L],
        X = marginGeo.p.length / 3;
      for (let q = 0; q <= P; q++) {
        const Y = q / P,
          V = D * (0.13 * Math.sin(Y * 12 + 0.7) + 0.062 * Math.sin(Y * 21)),
          I = D * T * (0.96 + 0.031 * Math.cos(Y * 17)),
          C = y * (0.41 + 0.84 * T * T - 1.42 * T + 0.07 * Math.sin(Y * 8.14)),
          $ = z
            .clone()
            .addScaledVector(v, (Y - 0.5) * w)
            .addScaledVector(A, V + C)
            .addScaledVector(YARD_UP_AXIS, I);
        marginGeo.vertex(
          $,
          0.002 + 0.996 * Y,
          1 - (S + (j - S) * T) / 1024,
          M,
          0.29 + 0.57 * Math.min(1, T * 3),
        );
        if (!L && q % 2 === 0) {
          addShadeQuad(shadeGeo, $.x, $.z, w * 0.32, D * 1.1, m);
          colliders.push({
            x: $.x,
            z: $.z,
            r: D * 0.61,
          });
        }
      }
      if (L) marginGeo.strip(X - P - 1, X, P);
    }
  }
  for (const p of [
    [0, -19.94, 1.96, -1.69, 5.51, 13287597, 0.92],
    [1, -23.14, 1.48, -1.42, 6.11, 13878967, 0.71],
    [0, -22.87, -7.41, -1.54, 5.45, 10784118, 0.87],
    [2, -18.96, -10.73, -1.83, 6.74, 10857873, 0.56],
    [2, -17.87, 7.99, -1.38, 6.64, 11188372, 0.42],
    [1, -21.6, 13.43, -1.58, 7.88, 11838596, 0.94],
    [0, -21.45, -15.99, -1.62, 6.49, 11115132, 1.16],
    [2, -23.14, -3.39, -1.63, 6.23, 11840141, 0.42],
    [1, 17.87, -5.27, 1.49, 6.74, 12169635, 0.79],
    [2, 17.01, 5.81, 1.52, 7.49, 11056279, 0.48],
    [0, 16.78, 12.46, 1.37, 5.74, 9011057, 1.11],
    [0, 20.44, 0.41, 1.66, 6.41, 10128251, 0.94],
    [2, 12.26, -13.19, 0.73, 5.19, 9672822, 0.47],
  ])
    addMarginStrip(...p);
  function addRubble(p, b, h = false) {
    const m = h ? 4 : 5 + Math.floor(rng() * 3),
      w = rng() * YARD_TAU,
      g = yardPolarVec(w, b, 0),
      y = yardPolarVec(w + Math.PI * 0.5, b * (0.47 + 0.41 * rng()), 0),
      M = h ? [12617573, 11299914, 7621690, 12878430] : [10787976, 9340275, 7758923, 6312771, 12366236],
      z = new Color(M[Math.floor(rng() * M.length)]),
      v = [],
      A = b * (h ? 0.61 : 0.16 + rng() * 0.69);
    for (let P = 0; P <= m; P++) {
      const L = (((P % m) + 0.5) * YARD_TAU) / m;
      v.push(
        g
          .clone()
          .multiplyScalar(Math.cos(L) * (h ? 1.27 : 0.66 + rng() * 0.46))
          .addScaledVector(y, Math.sin(L) * (h ? 1.27 : 0.68 + rng() * 0.39)),
      );
    }
    v[m] = v[0].clone();
    const j = (rng() - 0.5) * 0.51,
      S = rubbleGeo.p.length / 3;
    for (let P = 0; P < 3; P++) {
      const L = rubbleGeo.p.length / 3;
      for (let T = 0; T <= m; T++) {
        const X = v[T],
          q = p.clone().addScaledVector(X, [0.91, 1, 0.76][P]);
        q.y += A * ([-0.12, 0.66, 1][P] + (j * X.x) / b);
        rubbleGeo.vertex(q, (q.x + q.y) * 1.44, (q.z + q.y * 0.38) * 1.44, z, [0.24, 0.72, 1.06][P]);
      }
      if (P) rubbleGeo.strip(L, L - m - 1, m);
    }
    const D = S + (m + 1) * 2;
    for (let P = 1; P < m - 1; P++) rubbleGeo.indices.push(D, D + P + 1, D + P);
    if (b > 0.051) addShadeQuad(shadeGeo, p.x, p.z, b * 3.1, b * 2.35, w);
  }
  for (const [p, b, h, m, w, g] of [
    [-18.99, -3.29, 1.32, 2.38, 81, 0.136],
    [-17, -3.94, 1.31, 1.08, 52, 0.192],
    [-16.36, 0.98, 0.78, 0.62, 32, 0.16],
    [-20.16, 0.11, 1.91, 1.36, 74, 0.187],
    [-20.72, -6.67, 1.93, 2.13, 82, 0.178],
    [-17.77, -7.16, 1.43, 2.07, 46, 0.117],
    [14.1, -6.74, 2.17, 2.61, 76, 0.133],
    [15.4, 1.31, 1.37, 1.73, 58, 0.17],
    [16.4, 8.52, 2.49, 2.07, 66, 0.153],
  ])
    for (let y = 0; y < w; y++) {
      const M = rng() * YARD_TAU,
        z = Math.sqrt(rng()),
        v = yardVec3(p + h * z * Math.cos(M), YARD_GROUND_Y, b + m * z * Math.sin(M)),
        A = 0.014 + g * (1.17 - z * 0.69) * rng() ** 2;
      addRubble(v, A, y % 4 === 0);
      if (y % 3 === 0) {
        const j = v.clone().add(yardPolarVec(rng() * YARD_TAU, 0.081, 0.013));
        addYardIvyLeaf(
          ivyGeo,
          y % 4 ? 5 : 4,
          j,
          yardPolarVec(M, 0.113, 0.007),
          yardPolarVec(M + 1.57, 1, 0.082),
          0.107,
          11241314,
          0.067,
          1,
        );
      }
    }
  for (const [p, b, h, m] of [
    [4, -18.83, -3.65, 0.477],
    [5, -18.29, -3.21, 0.183],
    [4, -17.86, -3.76, 0.39],
    [3, -19.08, -1.06, 0.348],
    [4, -19.28, -1.22, 0.421],
    [5, -19.51, -1.27, 0.138],
    [5, -17.57, 0.79, 0.142],
    [4, -16.39, -3.39, 0.36],
    [5, -19.93, -4.13, 0.14],
    [4, -18.63, -5.31, 0.37],
    [5, 13.67, -6.74, 0.19],
    [4, 14.18, -6.69, 0.448],
    [3, 12.46, -5.71, 0.324],
    [5, 14.44, 0.83, 0.15],
    [4, 15.46, 6.26, 0.424],
    [4, 15.68, 6.93, 0.334],
  ]) {
    addWallNotice(
      parentGroup,
      ctx,
      p,
      yardVec3(b, YARD_GROUND_Y + 0.006, h),
      YARD_UP_AXIS,
      m,
      rng() * YARD_TAU,
    );
    addShadeQuad(shadeGeo, b, h, m * 1.26, m * 1.29);
  }
  for (const [p, b, h] of [
    [-18.93, -2.61, 0.39],
    [13.93, -6.2, -0.12],
  ]) {
    const m = new Group();
    m.position.set(p, YARD_GROUND_Y + 0.038, b);
    m.rotation.set(0.028, h, -0.014);
    parentGroup.add(m);
    ctx.box(m, "concrete", 9666666, 0, -0.045, 0, 0.81, 0.099, 0.6);
    ctx.box(m, "concrete", 1972761, 0, 0.011, 0, 0.71, 0.011, 0.451);
    for (const w of [-1, 1]) {
      ctx.box(m, "rust", 7360568, 0, 0.025, w * 0.232, 0.751, 0.049, 0.043);
      ctx.box(m, "rust", 6638398, w * 0.364, 0.024, 0, 0.039, 0.043, 0.461);
    }
    for (let w = 0; w < 11; w++) {
      if (w === 2) continue;
      const g = ctx.box(m, "iron", 7952194, w * 0.063 - 0.31, 0.036, 0, 0.033, 0.035, 0.43);
      g.rotation.x = (w === 3 ? 0.18 : 0.04) * (rng() - 0.39);
    }
    addShadeQuad(shadeGeo, p, b, 1.16, 0.98, -h);
  }
  const pipeEndpoints = [
    [yardVec3(-18.762, YARD_GROUND_Y + 0.1, -5.93), yardVec3(-18.57, YARD_GROUND_Y + 0.14, -3.77)],
    [yardVec3(-17.462, YARD_GROUND_Y + 0.105, -3.38), yardVec3(-15.27, YARD_GROUND_Y + 0.14, -3.62)],
    [yardVec3(13.71, YARD_GROUND_Y + 0.09, 0.148), yardVec3(16.39, YARD_GROUND_Y + 0.13, 0.962)],
  ];
  for (const [p, b] of pipeEndpoints) {
    const h = p.clone().lerp(b, 0.92);
    pipeGeo.tube([p, h, b], 0.087, 0.083, 8999733, 12);
    pipeGeo.tube([h, b], 0.097, 0.094, 9594702, 12);
    const m = p.clone().sub(b).normalize();
    pipeGeo.tube([b, b.clone().addScaledVector(m, 0.11)], 0.077, 0.075, 3351323, 12);
    addShadeQuad(
      shadeGeo,
      (p.x + b.x) * 0.5,
      (p.z + b.z) * 0.5,
      p.distanceTo(b) * 1.38,
      0.42,
      Math.atan2(b.z - p.z, b.x - p.x),
    );
  }
  const coilPoints = [];
  for (let p = 0; p < 157; p++) {
    const b = p / 156,
      h = b * YARD_TAU * 4.5;
    coilPoints.push(
      yardVec3(-18.87 + 0.081 * Math.sin(p * 0.27), YARD_GROUND_Y + 0.018 + b * 0.106, -4.26).add(
        yardPolarVec(h, 0.444 - b * 0.119 + 0.087 * Math.sin(3 * h), 0),
      ),
    );
  }
  coilPoints.push(
    yardVec3(-18.94, YARD_GROUND_Y + 0.041, -4.92),
    yardVec3(-19.33, YARD_GROUND_Y + 0.046, -6.37),
  );
  coilGeo.tube(coilPoints, 0.021, 0.022, 4476477, 6);
  marginGeo.emit(
    parentGroup,
    ctx.mat("yardMargins", 16777215, {
      map: "/env/yard/margins.webp",
      alphaTest: 0.41,
      side: 2,
      roughness: 0.94,
    }),
  );
  rubbleGeo.emit(parentGroup, ctx.mat("concrete"));
  pipeGeo.emit(parentGroup, ctx.mat("rust"));
  coilGeo.emit(parentGroup, ctx.mat("paint"));
  ivyGeo.emit(parentGroup, getYardIvyMaterial(ctx));
  emitShadeDecals(shadeGeo, parentGroup, ctx);
}
function addMillFacade(parentGroup, ctx) {
  const facadeKit = createFacadeKit(
      parentGroup,
      ctx,
      "mill",
      35.81,
      -18.95,
      -1.421,
      1774,
      887,
      31.54,
      9599337,
    ),
    {
      group: facadeGroup,
      X: xOfPx,
      Y: yOfPx,
      pos: posAt,
      patch: addPatch,
      opening: addOpening,
      box: addBox,
      quad: addQuad,
    } = facadeKit,
    ironGeo = new YardGeometryBatch(),
    concreteGeo = new YardGeometryBatch(),
    bayRanges = [
      [0, 190, 34, 151],
      [190, 389, 234, 351],
      [389, 565, 434, 550],
      [565, 782, 637, 723],
      [782, 995, 817, 958],
      [995, 1208, 1053, 1138],
      [1208, 1376, 1223, 1338],
      [1376, 1571, 1421, 1537],
      [1571, 1774, 1618, 1734],
    ];
  for (let h = 0; h < bayRanges.length; h++) {
    const [m, w, g, y] = bayRanges[h],
      M = h >= 3 && h <= 5,
      z = M ? 0.78 : 0,
      v = [
        [0, 261, 64, M ? 206 : 242],
        [261, 464, 290, 450],
        [464, 693, M ? 566 : 504, 671],
      ];
    for (let A = 0; A < 3; A++) {
      const [j, S, D, P] = v[A];
      if (h === 4 && A !== 1) {
        addPatch(m, j, w, S, z);
        continue;
      }
      const L = g + (A === 2 && M ? 14 : 0);
      addPatch(m, j, L, S, z);
      addOpening(L, D, y, P, 10, 0.285, z, 0.72, j, S);
      addPatch(y, j, w, S, z);
      addBox("concrete", 10851701, L - 6, P, y + 6, P + 6, z + 0.144, 0.207);
    }
    addPatch(m, 693, w, 887, z);
    if (h === 3 || h === 5) {
      const A = h === 3 ? m : w;
      addQuad([A, 887, 0, 0.47], [A, 887, z, 0.84], [A, 0, 0, 0.6], [A, 0, z]);
    }
    for (const A of [0, 258, 458, 685]) addBox("concrete", 9206887, m, A, w, A + 6, z + 0.103, 0.146);
  }
  facadeKit.finish();
  const ringCenter = posAt(889, 111, 0.91);
  for (const [h, m, w] of [
    [1.433, 0.047, 12364429],
    [1.618, 0.057, 7626054],
  ]) {
    const g = [];
    for (let y = 0; y <= 60; y++) {
      const M = (y * YARD_TAU) / 60;
      g.push(ringCenter.clone().add(yardVec3(h * Math.cos(M), h * Math.sin(M), 0)));
    }
    concreteGeo.tube(g, m, m, w, 6);
  }
  for (const h of [184, 559, 1212, 1557]) {
    const m = h === 559 || h === 1212 ? 0.96 : 0.141,
      w = [
        posAt(h, 2, m),
        posAt(h - 5, 34, m),
        posAt(h, 376, m),
        posAt(h, 761, m),
        posAt(h + 7, 867, m + 0.16),
      ];
    ironGeo.tube(w, 0.069, 0.079, 7166023, 7);
  }
  for (let h = 0; h < 5; h++) {
    const m = h % 2 === 0 ? 1598 : 1753,
      w = 246 + h * 111;
    addBox("rust", 8937793, m - 31, w, m + 30, w + 7, 1.31, 1.36);
    const g = posAt(m, w, 1.31);
    for (const y of [-0.51, 0, 0.51]) {
      const M = g.clone().add(yardVec3(y, 0, 0));
      ironGeo.tube([M, M.clone().add(yardVec3(0, 0.944, 0))], 0.027, 0.023, 9334098, 4);
    }
    if (h !== 4)
      for (const y of [0.21, 1.27]) {
        const M = h % 2 === 0 ? 1 : -1,
          z = m + M * 24,
          v = posAt(z, w, y),
          A = posAt(z + M * 111, w + 111, y);
        ironGeo.tube([v, A], 0.067, 0.061, 8937793);
        ironGeo.tube(
          [v.clone().add(yardVec3(0, 0.94, 0)), A.clone().add(yardVec3(0, 0.94, 0))],
          0.026,
          0.028,
          7823697,
        );
        for (let j = 0; j <= 6; j++) {
          const S = v.clone().lerp(A, j / 6);
          ironGeo.tube([S, S.clone().add(yardVec3(0, 0.94, 0))], 0.016, 0.016, 10120778, 4);
        }
      }
  }
  const baseWallHeight = yOfPx(0);
  ctx.box(facadeGroup, "brick", 9332563, 0, baseWallHeight * 0.5, -4.21, 31.52, baseWallHeight, 7.66);
  ctx.box(facadeGroup, "concrete", 7562321, 0, baseWallHeight + 0.062, -0.17, 31.81, 0.171, 0.74);
  ctx.box(facadeGroup, "brick", 9070162, 0, baseWallHeight + 0.371, 0.11, 11.36, 0.74, 1.61);
  ctx.box(facadeGroup, "concrete", 9008483, 0, baseWallHeight + 0.792, 0.11, 11.78, 0.169, 1.95);
  for (let h = 0; h < 9; h++) {
    const m = xOfPx(97 + h * 196);
    ctx.box(facadeGroup, "paint", 5324595, m, baseWallHeight + 0.334, -1.71, 3.073, 0.74, 1.36);
    const w = ctx.box(facadeGroup, "rust", 8806730, m, baseWallHeight + 0.749, -2.61, 3.26, 0.096, 2.77);
    w.rotation.x = 0.279;
    for (const g of [-1.47, -0.74, 0, 0.74, 1.47]) {
      if (h === 3 && g > 0) continue;
      const y = yardVec3(m + g, baseWallHeight - 0.05, -0.98);
      ironGeo.tube([y, y.clone().add(yardVec3(0, 1.07, 0))], 0.042, 0.037, 9008483);
    }
  }
  ironGeo.emit(facadeGroup, ctx.mat("iron"));
  concreteGeo.emit(facadeGroup, ctx.mat("concrete"));
}
function addUtilityPoleLines(parentGroup, ctx) {
  const rustGeo = new YardGeometryBatch(),
    insulatorGeo = new YardGeometryBatch(),
    poleGeo = new YardGeometryBatch(),
    wireGeo = new YardGeometryBatch(),
    addPoleCrossarm = (a, n, e, s, c) => {
      const i = yardVec3(a, YARD_GROUND_Y, n),
        p = yardVec3(a + s, e, n - 0.17),
        b = yardPolarVec(c, 1, 0);
      poleGeo.tube(
        [
          i,
          i
            .clone()
            .lerp(p, 0.51)
            .add(yardVec3(0.062, 0, 0)),
          p,
        ],
        0.14,
        0.083,
        10322277,
        9,
      );
      const h = [];
      for (const m of [-1, 1]) {
        const w = p.clone().addScaledVector(b, 0.92 * m);
        rustGeo.tube([p, w], 0.042, 0.043, 7691081, 5);
        rustGeo.tube(
          [p.clone().add(yardVec3(0, -0.55, 0)), p.clone().addScaledVector(b, 0.62 * m)],
          0.019,
          0.021,
          8216654,
        );
      }
      for (const m of [-0.814, -0.411, 0.408, 0.815]) {
        const w = p.clone().addScaledVector(b, m);
        rustGeo.tube([w, w.clone().add(yardVec3(0, 0.267, 0))], 0.018, 0.021, 6767918);
        for (const g of [0.11, 0.17]) {
          const y = w.clone().add(yardVec3(0, g, 0));
          insulatorGeo.tube(
            [y, y.clone().add(yardVec3(0, 0.04, 0)), y.clone().add(yardVec3(0, 0.069, 0))],
            0.075,
            0.047,
            11054234,
            7,
          );
        }
        h.push(w.clone().add(yardVec3(0, 0.234, 0)));
      }
      for (let m = 0; m < 4; m++) {
        const w = i.clone().lerp(p, 0.97 - m * 0.144);
        rustGeo.tube([w, w.clone().add(yardVec3(0, 0.057, 0))], 0.125, 0.121, 6047801, 7);
      }
      h.push(p.clone().add(yardVec3(0, -0.73, 0.027)));
      return h;
    },
    addSaggingWire = (a, n, e, s = 0.013) => {
      const c = [];
      for (let i = 0; i <= 21; i++) {
        const p = i / 21;
        c.push(
          a
            .clone()
            .lerp(n, p)
            .add(yardVec3(0.079 * Math.sin(p * 6.28), -4 * e * p * (1 - p), 0)),
        );
      }
      wireGeo.tube(c, s, s, 3551274, 4);
    };
  for (const a of [
    [
      [-28.78, -29.68, 6.53, 0.094],
      [-26.53, -9.41, 6.22, -0.273],
      [-28.19, 7.49, 6.92, -0.183],
      [-28.51, 28.8, 6.32, 0.21],
    ],
    [
      [18.74, -32, 7.49, 0.14],
      [18.06, -13.02, 6.52, -0.082],
      [18.77, 3.73, 6.83, 0.07],
      [18.77, 21.14, 6.17, -0.37],
    ],
  ]) {
    let n;
    for (let e = 0; e < a.length; e++) {
      const s = addPoleCrossarm(...a[e], e * 0.082);
      if (n)
        for (const c of [0, 1, 3, 4])
          addSaggingWire(n[c], s[c], 0.67 + 0.12 * e + (c === 4 ? 0.76 : c * 0.092), c === 4 ? 0.019 : 0.012);
      if (e === 1 || e === 2) {
        const i = s[4].x < 0;
        addSaggingWire(s[4], yardVec3(i ? -36.27 : 22.097, i ? 5.01 : 6.009, e === 1 ? -8.56 : 5.72), 0.44);
      }
      n = s;
    }
  }
  for (const [a, n, e, s] of [
    [24.25, -8.51, 13.283, 2.467],
    [24.46, 5.51, 13.88, 2.004],
    [25.31, 9.87, 14.18, 0.342],
    [-37.36, 5.86, 9.63, -1.351],
    [-38.2, -11.6, 10.43, 2.28],
  ]) {
    const c = yardVec3(a, e, n),
      i = yardPolarVec(s, 1, 0.047),
      p = yardPolarVec(s + Math.PI * 0.5, 1, 0),
      b = c.clone().add(yardVec3(0.104, -4.179, 0.073));
    rustGeo.tube([b, c], 0.031, 0.02, 7825238);
    rustGeo.tube(
      [c.clone().addScaledVector(i, -0.58), c.clone().addScaledVector(i, 1.56)],
      0.019,
      0.016,
      7234389,
    );
    for (let h = 0; h < 13; h++) {
      const m = c.clone().addScaledVector(i, h * 0.156 - 0.44),
        w = h === 0 ? 0.618 : h === 1 ? 0.462 : 0.291 - h * 0.005;
      rustGeo.tube(
        [m.clone().addScaledVector(p, -w), m.clone().addScaledVector(p, w)],
        0.009,
        0.009,
        9008742,
        4,
      );
    }
    addSaggingWire(c.clone().add(yardVec3(0, -0.32, 0)), b.clone().add(yardVec3(0.68, 0, 0.23)), 0.52, 0.012);
  }
  poleGeo.emit(parentGroup, ctx.mat("wood"));
  wireGeo.emit(parentGroup, ctx.mat("iron"));
  rustGeo.emit(parentGroup, ctx.mat("rust"));
  insulatorGeo.emit(parentGroup, ctx.mat("paint"));
}
function addAnnexRoofTanks(parentGroup, ctx) {
  const rustGeo = new YardGeometryBatch(),
    ironGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    shadeGeo = new YardGeometryBatch(),
    rng = ctx.rng(841119),
    addRoofBox = (n, e, s, c, i, p, b, h) => {
      const m = ctx.box(parentGroup, n, e, s, 3.7 + c, i, p, b, h);
      m.userData.uvOffset = [rng() * 1.7, rng() * 1.7];
      return m;
    };
  for (const n of [-10.64, 10.64]) {
    addRoofBox("damaged", 7826265, 8.22, 0.13, n, 4.76, 0.272, 0.214);
    addRoofBox("concrete", 9928029, 8.22, 0.272, n, 4.91, 0.068, 0.271);
  }
  addRoofBox("damaged", 9864563, 10.491, 0.129, 0, 0.203, 0.27, 21.21);
  addRoofBox("concrete", 11112563, 10.491, 0.284, 0, 0.284, 0.064, 21.49);
  for (const [n, e, s, c] of [
    [8.81, -9.13, 0.37, 1],
    [9.41, 7.63, 0.32, -1],
  ]) {
    addShadeQuad(shadeGeo, n, e, 2.1, 1.9, 0, 3.7 + 0.011);
    addRoofBox("concrete", 6904396, n, 0.081, e, 1.13, 0.17, 1.14);
    addRoofBox("iron", 5326392, n, 0.224, e, 0.94, 0.13, 0.95);
    addRoofBox("paint", 5398618, n, 0.481, e, 0.881, 0.421, 0.851);
    addRoofBox("iron", 7689016, n, 0.727, e, 1.083, 0.076, 1.03);
    addRoofBox("rust", 9205855, n, 0.782, e, 1.011, 0.036, 0.981);
    for (let m = 0; m < 7; m++) {
      const w = addRoofBox("iron", 8943202, n - 0.461, 0.322 + m * 0.049, e, 0.078, 0.024, 0.736);
      w.rotation.z = 0.51;
    }
    const i = yardVec3(n, 3.7 + 0.823, e),
      p = [];
    for (let m = 0; m <= 24; m++) p.push(i.clone().add(yardPolarVec((YARD_TAU * m) / 24, s, 0)));
    ironGeo.tube(p, 0.027, 0.026, 4470315, 5);
    ctx.rod(parentGroup, "damaged", 2367003, [n, 3.7 + 0.807, e], [n, 3.7 + 0.821, e], s, 20);
    for (let m = 0; m < 9; m++) {
      const w = m / 4 - 1,
        g = Math.sqrt(1 - w * w) * s,
        y = i.clone().add(yardVec3(w * s, 0.02, 0));
      if (g > 0.001)
        rustGeo.tube(
          [y.clone().add(yardVec3(0, 0, -g)), y.clone().add(yardVec3(0, 0, g))],
          0.011,
          0.013,
          8218971,
          4,
        );
    }
    const b = e + c * 2.08;
    addRoofBox("iron", 7957085, n, 0.405, e + c * 1.27, 0.64, 0.416, 1.771);
    addRoofBox("iron", 8681061, (n + 5.73) * 0.5, 0.415, b, n - 5.73, 0.45, 0.632);
    for (let m = 0; m < 4; m++) addRoofBox("rust", 9795665, 6.21 + m * 0.751, 0.407, b, 0.071, 0.491, 0.702);
    for (let m = 0; m < 6; m++) {
      const w = addRoofBox("iron", 9863795, n - 0.346, 0.312 + m * 0.063, e + c * 1.33, 0.047, 0.022, 1.472);
      w.rotation.z = 0.07;
    }
    const h = [
      yardVec3(n + 0.43, 3.7 + 0.448, e),
      yardVec3(n + 0.65, 3.7 + 0.4, e),
      yardVec3(n + 0.74, 3.7 + 0.149, e),
      yardVec3(n + 0.79, 3.7 + 0.146, b),
      yardVec3(n + 0.73, 3.7 + 0.144, b + c * 0.6),
      yardVec3(5.86, 3.7 + 0.2, b + c * 0.6),
    ];
    rustGeo.tube(h, 0.044, 0.046, 8085584, 7);
    for (let m = 0; m < 5; m++) {
      const w = yardVec3(n + (rng() - 0.5) * 1.21, 4.5360000000000005, e + (rng() - 0.5) * 0.51);
      addYardIvyLeaf(
        ivyGeo,
        5,
        w,
        yardPolarVec(m * 2.39, 0.117, 0.011),
        yardPolarVec(m * 2.39 + 1.57, 1, 0),
        0.113,
        10188886,
        0.044,
        1,
      );
    }
  }
  for (const [n, e] of [
    [10.662, -10.51],
    [10.66, 10.31],
    [9.63, -10.841],
  ])
    for (let s = 0; s < 14; s++) {
      const c = n < 10,
        i = yardVec3(n + rng() * 0.093, 3.7 + 0.297 + rng() * 0.031, e + (rng() - 0.5) * (c ? 0.09 : 0.47)),
        p = 0.26 + rng() * 0.8;
      addYardIvyLeaf(
        ivyGeo,
        s % 4 ? 1 : 0,
        i,
        yardVec3(0.06, -p, c ? -0.087 : (rng() - 0.5) * 0.33),
        c ? yardVec3(1, 0, 0) : yardVec3(0, 0, 1),
        p * 0.83,
        9605734,
      );
    }
  rustGeo.emit(parentGroup, ctx.mat("rust"));
  ironGeo.emit(parentGroup, ctx.mat("iron"));
  ivyGeo.emit(parentGroup, getYardIvyMaterial(ctx));
  emitShadeDecals(shadeGeo, parentGroup, ctx);
}
function addOverheadCableVines(parentGroup, ctx) {
  const ironGeo = new YardGeometryBatch(),
    woodGeo = new YardGeometryBatch(),
    ivyGeo = new YardGeometryBatch(),
    rng = ctx.rng(784156),
    cableX = -15.08,
    cableRoute = [
      yardVec3(cableX, 3.98, -17.968),
      yardVec3(cableX, 3.83, -23.41),
      yardVec3(cableX, 3.91, -26.44),
      yardVec3(cableX, 3.84, -31.37),
      yardVec3(-15.27, 3.688, -31.41),
      yardVec3(-15.27, 0.12, -31.41),
      yardVec3(-15.31, -0.23, -31.44),
      yardVec3(-15.67, -0.39, -31.44),
    ];
  ironGeo.tube(cableRoute, 0.064, 0.067, 10057308, 10);
  for (const a of [-18.14, -21.58, -23.11, -27.38, -31.25]) {
    ironGeo.tube(
      [yardVec3(-14.76, 3.76, a), yardVec3(-15.09, 3.76, a), yardVec3(-15.08, 3.97, a)],
      0.024,
      0.027,
      9270617,
      6,
    );
    ironGeo.tube(
      [yardVec3(-15.09, 3.91, a - 0.061), yardVec3(-15.09, 3.91, a + 0.061)],
      0.082,
      0.083,
      7885880,
      8,
    );
  }
  for (const [a, n, e] of [
    [-18.22, -1, 1.23],
    [-21.08, 1, 0.69],
    [-23.34, -1, 0.88],
    [-26.14, 1, 0.61],
    [-28.17, -1, 1.48],
    [-31.32, 1, 1.13],
  ]) {
    const s = [];
    for (let c = 0; c <= 12; c++) {
      const i = c / 12,
        p = yardVec3(-15.096 + 0.064 * Math.sin(i * 7), 3.893 - 0.21 * Math.sin(i * Math.PI), a + i * n * e);
      s.push(p);
      if (c % 2 !== 0 && rng() < 0.51) continue;
      const b = (0.31 + 0.93 * rng()) * (1 - 0.64 * i) * (a < -22 && a > -27 ? 0.67 : 1),
        h = p.clone().add(yardVec3(0.048, -b, (rng() - 0.5) * 0.18)),
        m = p
          .clone()
          .lerp(h, 0.53)
          .add(yardVec3(0.021, 0, (rng() - 0.5) * 0.081));
      woodGeo.tube([p, m, h], 0.007, 0.002, 9600093, 4);
      addYardIvyLeaf(
        ivyGeo,
        c < 4 ? 0 : c % 3 === 0 ? 2 : 1,
        p,
        h.clone().sub(p),
        yardVec3(0.33, 0, 1),
        b * (c % 2 ? 0.74 : -0.66),
        10196843,
        0.091,
        3,
      );
    }
    woodGeo.tube(s, 0.017, 0.007, 9467481);
  }
  for (const [a, n, e] of [
    [-22.66, -28.16, 6.59],
    [-5.28, -35.92, 7.73],
    [9.36, -29.68, 6.54],
  ]) {
    const s = yardVec3(a, e, n);
    woodGeo.tube([yardVec3(a - 0.16, YARD_GROUND_Y, n + 0.18), s], 0.103, 0.079, 9861983, 8);
    ironGeo.tube(
      [s.clone().add(yardVec3(-0.53, 0, 0)), s.clone().add(yardVec3(0.53, 0, 0))],
      0.041,
      0.039,
      7492406,
      6,
    );
    for (let c = 0; c < 3; c++) {
      const i = s.clone().add(yardVec3((c - 1) * 0.38, 0.026, 0));
      ironGeo.tube([i, i.clone().add(yardVec3(0, 0.178, 0))], 0.045, 0.04, 10918789, 6);
      const p = [];
      for (let b = 0; b <= 16; b++) {
        const h = b / 16,
          m =
            a < -16
              ? yardVec3(-28.64, 6.61, -29.85)
              : a < 0
                ? yardVec3(9.36, 6.61, -29.68)
                : yardVec3(18.86, 7.58, -32.12);
        p.push(
          i
            .clone()
            .lerp(m, h)
            .add(yardVec3(0, 0.129 - 4 * h * (1 - h) * (0.53 + 0.139 * c), 0)),
        );
      }
      ironGeo.tube(p, 0.013, 0.012, 4799282, 4);
    }
  }
  for (const a of [-1.77, 1.27]) {
    const n = yardVec3(a, 3.89, -32.12);
    ironGeo.tube(
      [yardVec3(a, 3.89, -31.67), n, n.clone().add(yardVec3(0.08, -0.138, 0.02))],
      0.028,
      0.024,
      7691081,
    );
    for (let e = 0; e < 4; e++) {
      const s = n.clone().add(yardVec3((rng() - 0.5) * 0.35, 0, 0));
      addYardIvyLeaf(
        ivyGeo,
        e % 3 ? 2 : 1,
        s,
        yardVec3(0.037, -0.63 - rng() * 0.47, 0.081),
        yardVec3(1, 0, 0.23),
        0.63,
        9599574,
      );
    }
  }
  ironGeo.emit(parentGroup, ctx.mat("iron"));
  woodGeo.emit(parentGroup, ctx.mat("wood"));
  ivyGeo.emit(parentGroup, getYardIvyMaterial(ctx));
}
function assembleBathsCourtyard(parentGroup, ctx) {
  const yardGroup = new Group();
  yardGroup.name = "Les Ormes · cour des bains";
  scatterPerimeterFoliage(yardGroup, ctx);
  addBrambleShrubs(yardGroup, ctx);
  growPoplarTree(yardGroup, ctx, 3.38, 1.07, 1.06, 0.79, 0.4, 91473);
  growPoplarTree(yardGroup, ctx, -6.71, 1.07, 0.97, -0.72, 0.7, 8764);
  growPoplarTree(yardGroup, ctx, 12.25, 1.15, 0.95, 0.79, 1.65, 4432);
  const weedPatches = scatterGroundWeeds(yardGroup, ctx);
  addFourgonWreck(yardGroup, ctx, weedPatches);
  addSaggingNetFences(yardGroup, ctx, weedPatches);
  scatterEdgeRubbleAndPallets(yardGroup, ctx, weedPatches);
  layYardPaving(yardGroup, ctx, weedPatches);
  addOuterScrubRidge(yardGroup, ctx);
  addBrickChimney(yardGroup, ctx, -42.7, 20.15, 21, 1.5);
  growBoundaryWallVines(yardGroup, ctx);
  plantSlenderTrees(yardGroup, ctx);
  addBathsFacade(yardGroup, ctx);
  addStreetFacade(yardGroup, ctx);
  addChangingCabins(yardGroup, ctx);
  addMillFacade(yardGroup, ctx);
  addUtilityPoleLines(yardGroup, ctx);
  addAnnexRoofTanks(yardGroup, ctx);
  addOverheadCableVines(yardGroup, ctx);
  yardGroup.traverse((node) => {
    if (node.isMesh) node.userData.noBake = true;
  });
  parentGroup.add(yardGroup);
}
const signGlyphTable = {
  P: [
    62,
    "M0 0 L0 100 L32 100 C51 100 62 89 62 70 C62 52 51 39 32 39 L16 39 L16 0 Z",
    "M16 53 L31 53 C41 53 46 60 46 70 C46 81 40 86 31 86 L16 86 Z",
  ],
  I: [16, "M0 0 L0 100 L16 100 L16 0 Z"],
  S: [
    62,
    "M2 28 L18 28 C18 17 24 13 32 13 C40 13 46 18 46 26 C46 36 39 40 29 45 C13 52 3 59 3 75 C3 90 14 102 32 102 C49 102 60 91 60 74 L45 74 C45 82 40 88 32 88 C24 88 19 83 19 76 C19 68 24 64 36 58 C53 50 62 43 62 27 C62 9 50 -2 32 -2 C12 -2 2 9 2 28 Z",
  ],
  C: [
    65,
    "M64 33 L64 29 C64 9 52 -2 33 -2 C13 -2 1 11 1 31 L1 69 C1 89 13 102 33 102 C52 102 64 91 64 71 L64 67 L48 67 L48 72 C48 82 43 88 33 88 C23 88 17 81 17 70 L17 30 C17 19 23 12 33 12 C43 12 48 18 48 28 L48 33 Z",
  ],
  N: [68, "M0 0 L0 100 L15 100 L53 32 L53 100 L68 100 L68 0 L54 0 L15 69 L15 0 Z"],
  E: [55, "M0 0 L0 100 L55 100 L55 86 L16 86 L16 54 L48 54 L48 40 L16 40 L16 14 L55 14 L55 0 Z"],
  D: [
    64,
    "M0 0 L0 100 L29 100 C51 100 64 87 64 66 L64 34 C64 12 52 0 29 0 Z",
    "M16 14 L28 14 C41 14 48 21 48 34 L48 66 C48 78 40 86 28 86 L16 86 Z",
  ],
  O: [
    66,
    "M0 32 L0 68 C0 90 13 102 33 102 C53 102 66 90 66 68 L66 32 C66 10 54 -2 33 -2 C12 -2 0 10 0 32 Z",
    "M16 31 C16 19 22 12 33 12 C44 12 50 19 50 31 L50 69 C50 81 44 88 33 88 C22 88 16 81 16 69 Z",
  ],
  R: [
    65,
    "M0 0 L0 100 L31 100 C49 100 61 88 61 72 C61 57 56 48 44 43 L65 0 L47 0 L28 40 L16 40 L16 0 Z",
    "M16 54 L31 54 C40 54 46 61 46 71 C46 80 40 86 31 86 L16 86 Z",
  ],
  M: [83, "M0 0 L0 100 L13 100 L41 44 L70 100 L83 100 L83 0 L68 0 L68 68 L42 17 L40 17 L15 68 L15 0 Z"],
};
function layoutSignGlyphs(text, baselineY, fontSize, totalWidth, widthStretch) {
  const glyphScaleX = fontSize * 0.01 * widthStretch,
    glyphScaleY = fontSize * 0.01,
    letterGap =
      (totalWidth - [...text].reduce((e, s) => e + (signGlyphTable[s]?.[0] ?? 31) * glyphScaleX, 0)) /
      (text.length - 1);
  let cursorX = -totalWidth * 0.5;
  const placements = [];
  for (const e of text) {
    const [s, ...c] = signGlyphTable[e] ?? [31];
    if (c.length)
      placements.push({
        x: cursorX,
        y: baselineY,
        sx: glyphScaleX,
        sy: glyphScaleY,
        width: s,
        paths: c,
      });
    cursorX += s * glyphScaleX + letterGap;
  }
  return placements;
}
const signGlyphPlacements = [
    ...layoutSignGlyphs("PISCINE", -0.014, 0.311, 1.871, 1.091),
    ...layoutSignGlyphs("DES ORMES", -0.268, 0.159, 1.264, 1.104),
  ],
  SIGN_HALF_PI = Math.PI * 0.5,
  SIGN_TWO_PI = Math.PI * 2,
  SIGN_GROUND_Y = -1.5,
  SIGN_RUST_TINT = 12491635,
  SIGN_DARK_RUST_TINT = 5852475,
  signVec3 = (r, o, t) => new Vector3(r, o, t);
function addSignGroup(parent, posX, posY, posZ, rotY = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.y = rotY;
  parent.add(group);
  return group;
}
function addSignMesh(parent, geometry, material, posX = 0, posY = 0, posZ = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(posX, posY, posZ);
  parent.add(mesh);
  return mesh;
}
function addSignTube(
  parent,
  ctx,
  points,
  radius,
  tubularSegments,
  colorHex,
  materialKind = "iron",
  radialSegments = 6,
) {
  const curve = new CatmullRomCurve3(points.map((c) => signVec3(...c))),
    tubeGeometry = new TubeGeometry(curve, tubularSegments, radius, radialSegments),
    { uv: uvAttr } = tubeGeometry.attributes,
    curveLength = curve.getLength();
  for (let c = 0; c < uvAttr.count; c++)
    uvAttr.setXY(c, uvAttr.getX(c) * curveLength, uvAttr.getY(c) * SIGN_TWO_PI * radius);
  return addSignMesh(parent, tubeGeometry, ctx.mat(materialKind, colorHex));
}
function traceSignGlyphPath(pathData, originX, originY, scaleX, scaleY, target) {
  const tokens = pathData.match(/[MLCZ]|-?\d+/g);
  let tokenIndex = 0;
  const readX = () => originX + Number(tokens[tokenIndex++]) * scaleX,
    readY = () => originY + Number(tokens[tokenIndex++]) * scaleY;
  for (; tokenIndex < tokens.length;) {
    const command = tokens[tokenIndex++];
    if (command === "M") target.moveTo(readX(), readY());
    if (command === "L") target.lineTo(readX(), readY());
    if (command === "C") target.bezierCurveTo(readX(), readY(), readX(), readY(), readX(), readY());
    if (command === "Z") target.closePath();
  }
  return target;
}
function extrudeSignShape(shape, depth, bevel, curveSegments = 5) {
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth,
    curveSegments: curveSegments,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  geometry.clearGroups();
  return geometry;
}
function remapSignUVs(geometry, isLetter = false) {
  const { position: positionAttr, normal: normalAttr, uv: uvAttr } = geometry.attributes;
  for (let vertexIndex = 0; vertexIndex < positionAttr.count; vertexIndex++) {
    if (Math.abs(normalAttr.getZ(vertexIndex)) < 0.35) {
      uvAttr.setXY(
        vertexIndex,
        (uvAttr.getX(vertexIndex) + 1.28) / 2.56,
        0.024 + positionAttr.getZ(vertexIndex) * 0.83,
      );
      continue;
    }
    const uCoord = (positionAttr.getX(vertexIndex) + 1.28) / 2.56,
      vOffset = isLetter ? 1.56 - positionAttr.getY(vertexIndex) : 0.707 - positionAttr.getY(vertexIndex);
    uvAttr.setXY(vertexIndex, uCoord, 1 - vOffset / 2);
  }
  return geometry;
}
function buildSignPlateOutline(isBackingOutline = false) {
  const shape = new Shape();
  shape.moveTo(-1.152, -0.227);
  shape.lineTo(-1.152, 0.221);
  shape.lineTo(-1.104, 0.221);
  shape.lineTo(-1.104, 0.327);
  shape.lineTo(-1.014, 0.327);
  shape.lineTo(-1.014, 0.437);
  shape.lineTo(-0.304, 0.437);
  shape.lineTo(-0.261, 0.471);
  shape.lineTo(-0.212, 0.471);
  shape.bezierCurveTo(-0.142, 0.681, 0.142, 0.681, 0.212, 0.471);
  shape.lineTo(0.261, 0.471);
  shape.lineTo(0.304, 0.437);
  shape.lineTo(1.014, 0.437);
  shape.lineTo(1.014, 0.327);
  shape.lineTo(1.104, 0.327);
  shape.lineTo(1.104, 0.221);
  shape.lineTo(1.152, 0.221);
  shape.lineTo(1.152, -0.227);
  shape.lineTo(1.104, -0.227);
  if (isBackingOutline) {
    shape.lineTo(1.104, -0.322);
    shape.lineTo(1.014, -0.322);
    shape.lineTo(1.014, -0.433);
    shape.lineTo(0.873, -0.433);
  } else
    for (const [pointX, pointY] of [
      [1.077, -0.261],
      [1.078, -0.286],
      [1.028, -0.273],
      [0.957, -0.311],
      [0.972, -0.329],
      [0.914, -0.362],
      [0.889, -0.401],
      [0.91, -0.399],
      [0.873, -0.433],
    ])
      shape.lineTo(pointX, pointY);
  shape.lineTo(0.323, -0.433);
  shape.lineTo(0.274, -0.477);
  shape.lineTo(-0.274, -0.477);
  shape.lineTo(-0.323, -0.433);
  shape.lineTo(-1.014, -0.433);
  shape.lineTo(-1.014, -0.322);
  shape.lineTo(-1.104, -0.322);
  shape.lineTo(-1.104, -0.227);
  shape.closePath();
  return shape;
}
function buildSignBoard(board, ctx) {
  const { box: boxFn, rod: rodFn, mat: matFn } = ctx,
    enamelMat = matFn("courtyardEnamel", 16777215, {
      map: "/art/courtyard.webp",
      normalMap: "/art/courtyard-n.webp",
      roughness: 0.486,
      metalness: 0.18,
      bump: 0.92,
    }),
    ironMat = matFn("iron", 6973789),
    brassMat = matFn("courtyardBrass", 16767384, {
      map: "/surface/iron.webp",
      normalMap: "/surface/iron-n.webp",
      roughness: 0.48,
      metalness: 0.27,
      bump: 0.45,
    }),
    backingGeo = extrudeSignShape(buildSignPlateOutline(true), 0.071, 0.013);
  addSignMesh(board, backingGeo, ironMat, 0, 0, -0.096);
  const plateGeo = extrudeSignShape(buildSignPlateOutline(), 0.018, 0.006);
  addSignMesh(board, remapSignUVs(plateGeo), enamelMat, 0, 0, -0.019);
  for (const [c, { x: i, y: p, sx: b, sy: h, width: m, paths: w }] of signGlyphPlacements.entries()) {
    const letterShape = traceSignGlyphPath(w[0], i, p, b, h, new Shape());
    for (const j of w.slice(1)) letterShape.holes.push(traceSignGlyphPath(j, i, p, b, h, new Path()));
    const letterDepth = c < 7 ? 0.024 : 0.017,
      letterGeo = extrudeSignShape(letterShape, letterDepth, c < 7 ? 0.0037 : 0.0026, 5),
      letterMesh = addSignMesh(board, remapSignUVs(letterGeo, true), enamelMat, 0, 0, 0.005);
    if (c === 5 || c === 10) {
      const j = signVec3(i + (b * m) / 2, p + h * 84, 0);
      letterMesh.geometry.translate(-j.x, -j.y, 0);
      letterMesh.position.add(j);
      letterMesh.rotation.z = c === 10 ? -0.073 : 0.026;
      letterMesh.rotation.x = -0.042;
    }
    const boltX = i + b * 8,
      boltY = p + h * 91;
    if (c === 0 || c === 5 || c === 10 || c === 12 || c === 6)
      rodFn(board, "metal", 7168331, [boltX, boltY, 0.015], [boltX, boltY, letterDepth + 0.011], 0.0048, 7);
  }
  for (const c of [-1, 1]) {
    for (const [p, b, h] of [
      [0.391, 0.644, 0.014],
      [0.364, 0.579, 0.009],
      [-0.363, 0.588, 0.011],
    ]) {
      const m = boxFn(board, "iron", 15254156, c * 0.617, p, 0.01, b, h, 0.015);
      m.material = brassMat;
      m.userData.uvOffset = [c, p];
    }
    for (let p = 0; p < 3; p++) {
      const b = 0.277 - p * 0.048;
      boxFn(
        board,
        "iron",
        14532492,
        (0.671 + b * 0.5) * c,
        -0.132 - p * 0.052,
        0.016,
        b,
        0.019,
        0.023,
      ).material = brassMat;
      boxFn(
        board,
        "iron",
        13743229,
        (1.004 + p * 0.052) * c,
        -0.011,
        0.013,
        0.024,
        0.379 - p * 0.121,
        0.028,
      ).material = brassMat;
    }
    for (const p of [0.394, -0.39]) {
      if (c > 0 && p < 0) continue;
      const b = 0.963 * c;
      rodFn(board, "rust", SIGN_RUST_TINT, [b, p, 0.001], [b, p, 0.008], 0.029, 12);
      rodFn(board, "metal", 9205079, [b, p, 0.007], [b, p, 0.017], 0.018, 6);
      boxFn(board, "matte", 3549985, b, p, 0.0175, 0.023, 0.003, 0.0015).rotation.z = c * 0.761;
    }
    const i = 1.105 * c;
    rodFn(board, "rust", SIGN_RUST_TINT, [i, 0, -0.112], [i, 0, 0.019], 0.031, 12);
    rodFn(board, "metal", 8218963, [i, 0, 0.018], [i, 0, 0.032], 0.021, 6);
  }
  for (let c = -5; c <= 5; c++) {
    const i = c * 0.239,
      p = c % 2 === 0 ? 0.194 : 0.158,
      b = (m, w) => [Math.sin(i + w) * m, 0.383 + Math.cos(i + w) * m],
      h = new Shape(
        [b(0.085, -0.067), b(p, -0.038), b(p, 0.038), b(0.085, 0.067)].map((m) => new Vector2(...m)),
      );
    addSignMesh(board, extrudeSignShape(h, 0.012, 0.0017), brassMat, 0, 0, 0.004);
  }
  rodFn(board, "iron", 14134896, [0, 0.396, 0.004], [0, 0.396, 0.021], 0.064, 26).material = brassMat;
  for (const c of [0.337, 0.369]) {
    const i = Array.from(
      {
        length: 15,
      },
      (p, b) => [(b - 7) * 0.036, c + 0.009 * Math.sin(b * 1.33), 0.023],
    );
    addSignTube(board, ctx, i, 0.0075, 28, 13944473, "iron", 6).material = brassMat;
  }
  const outlinePoints = buildSignPlateOutline(true)
    .getPoints(10)
    .map((c) => [c.x * 0.993, c.y * 0.984, 0.006]);
  for (let c = 1; c < outlinePoints.length; c++) {
    const [i, p] = outlinePoints[c];
    if (!(i > 0.84 && i < 1.126 && p < -0.22))
      rodFn(board, "iron", 11637609, outlinePoints[c - 1], outlinePoints[c], 0.007, 6);
  }
  addSignTube(
    board,
    ctx,
    [
      [1.144, -0.223, 0.006],
      [1.103, -0.264, 0.033],
      [1.09, -0.322, 0.059],
      [1.052, -0.38, 0.074],
      [1.08, -0.43, 0.096],
    ],
    0.006,
    13,
    12489570,
  );
}
function addSignContactDecal(parent, ctx, posX, posZ, width, depth, rotY = 0) {
  const planeGeo = new PlaneGeometry(width, depth);
  planeGeo.rotateX(-SIGN_HALF_PI);
  const contactMat = ctx.mat("courtyardContact", 591364, {
      map: "/art/courtyard-contact.webp",
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
      roughness: 1,
    }),
    decal = addSignMesh(parent, planeGeo, contactMat, posX, 0.006, posZ);
  decal.rotation.y = rotY;
  decal.userData.noShadow = true;
}
function addIvyVine(parent, ctx, rand, points, leafSize) {
  const leafMat = ctx.mat("yardLeafIvy", 16777215, {
      map: "/env/yard/ivy.webp",
      side: 2,
      alphaTest: 0.36,
      roughness: 0.88,
    }),
    atlasRects = [
      [2, 589, 522, 1020, 294],
      [578, 578, 995, 1018, 772],
      [1040, 572, 1510, 1022, 1290],
    ],
    curve = new CatmullRomCurve3(points.map((leafIndex) => signVec3(...leafIndex))),
    leafCount = Math.round(curve.getLength() / (leafSize * 0.42));
  addSignTube(parent, ctx, points, 0.006, leafCount + 4, 8414020, "wood", 4);
  for (let leafIndex = 0; leafIndex < leafCount; leafIndex++) {
    const curveT = (leafIndex + rand() * 0.55) / leafCount,
      anchorPoint = curve.getPointAt(curveT),
      sideSign = leafIndex % 2 ? -1 : 1,
      leafScale = leafSize * (0.66 + rand() * 0.57) * (1 - 0.39 * curveT),
      [p, b, h, m, w] = atlasRects[Math.floor(rand() * atlasRects.length)],
      yawAngle = sideSign * (0.38 + rand() * 0.96),
      rollAngle = (rand() - 0.37) * 1.31,
      growDir = signVec3(Math.sin(yawAngle), -Math.cos(yawAngle), 0.42 + rand() * 0.25).normalize(),
      leafAxis = signVec3(Math.cos(yawAngle), Math.sin(yawAngle), 0).applyAxisAngle(growDir, rollAngle),
      leafBinormal = leafAxis.clone().cross(growDir).normalize(),
      leafGeo = new PlaneGeometry(1, 1, 2, 2),
      { position: positions, uv: uvAttr } = leafGeo.attributes;
    for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex++) {
      const uCoord = uvAttr.getX(vertexIndex),
        vCoord = 1 - uvAttr.getY(vertexIndex),
        q = (p + uCoord * (h - p) - w) / (m - b),
        Y = anchorPoint
          .clone()
          .addScaledVector(leafAxis, q * leafScale)
          .addScaledVector(growDir, vCoord * leafScale);
      Y.addScaledVector(leafBinormal, leafScale * (q * q * 0.47 + vCoord * vCoord * 0.18));
      positions.setXYZ(vertexIndex, Y.x, Y.y, Y.z);
      uvAttr.setXY(vertexIndex, (p + (h - p) * uCoord) / 1536, 1 - (b + (m - b) * vCoord) / 1024);
    }
    const baseColor = new Color(rand() < 0.18 ? 13539410 : 11975800),
      colorValues = [];
    for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex++)
      colorValues.push(
        ...baseColor
          .clone()
          .multiplyScalar(0.47 + vertexIndex * 0.071)
          .toArray(),
      );
    leafGeo.setAttribute("color", new Float32BufferAttribute(colorValues, 3));
    leafGeo.computeVertexNormals();
    addSignMesh(parent, leafGeo, leafMat);
  }
}
function buildSignFootingPad(parent, ctx, rand, posX, posZ, side) {
  const { box: boxFn, rod: rodFn } = ctx,
    padGroup = addSignGroup(parent, posX, 0, posZ, side * 0.08),
    padBaseY = side < 0 ? 0.341 : 0.206;
  for (const [e, s, c, i] of [
    [0.444, 0.53, -0.022, 0.106],
    [0.389, 0.467, 0.076, padBaseY - 0.098],
    [0.431, 0.482, padBaseY - 0.024, 0.058],
  ]) {
    const p = new Shape(),
      b = e / 2,
      h = s / 2;
    p.moveTo(-b + 0.026, -h);
    for (const [g, y] of [
      [b - 0.091, -h],
      [b - 0.063, -h + 0.026],
      [b - 0.054, -h + 0.014],
      [b, -h + 0.058],
      [b, h - 0.05],
      [b - 0.04, h],
      [-b + 0.041, h],
      [-b, h - 0.049],
      [-b, -h + 0.061],
      [-b + 0.026, -h],
    ])
      p.lineTo(g, y);
    const slabGeo = extrudeSignShape(p, i, 0.008).rotateX(-SIGN_HALF_PI),
      slabMesh = addSignMesh(padGroup, slabGeo, ctx.mat("concrete", side > 0 ? 12696484 : 14273966), 0, c, 0);
    slabMesh.userData.uvOffset = [rand(), rand()];
  }
  boxFn(padGroup, "rust", SIGN_RUST_TINT, 0, padBaseY + 0.046, 0, 0.264, 0.021, 0.298);
  boxFn(padGroup, "iron", SIGN_DARK_RUST_TINT, 0, padBaseY + 0.086, 0, 0.154, 0.064, 0.152);
  for (const e of [-1, 1])
    for (const s of [-1, 1]) {
      const c = e * 0.098,
        i = s * 0.117;
      rodFn(padGroup, "iron", SIGN_RUST_TINT, [c, padBaseY + 0.051, i], [c, padBaseY + 0.083, i], 0.017, 6);
      rodFn(padGroup, "rust", SIGN_RUST_TINT, [c, padBaseY + 0.08, i], [c, padBaseY + 0.099, i], 0.009, 6);
    }
  addSignContactDecal(parent, ctx, posX, posZ, 0.87, 0.96);
  return signVec3(posX, padBaseY + 0.074, posZ);
}
function buildTiltedSignAssembly(parent, ctx, rand) {
  const { box: boxFn, rod: rodFn } = ctx,
    tiltGroup = addSignGroup(parent, 0, 0.962, 0);
  tiltGroup.rotation.set(-0.29, -0.215, -0.397, "YXZ");
  buildSignBoard(tiltGroup, ctx);
  const toWorldPoint = (l, a, n) => signVec3(l, a, n).applyEuler(tiltGroup.rotation).add(tiltGroup.position);
  for (const l of [-1, 1]) {
    const a = toWorldPoint(0.813 * l, -0.281, -0.149),
      n = buildSignFootingPad(parent, ctx, rand, l < 0 ? -0.799 : 0.752, l < 0 ? 0.217 : 0.408, l),
      e =
        l < 0
          ? n
              .clone()
              .lerp(a, 0.36)
              .add(signVec3(-0.067, 0, 0.045))
          : signVec3(0.699, 0.328, 0.295),
      s = [n.toArray(), e.toArray(), a.toArray(), toWorldPoint(0.813 * l, 0.289, -0.149).toArray()];
    addSignTube(parent, ctx, s, 0.047, 14, 10650976, "rust", 10);
    for (const p of [-0.26, 0.256]) {
      boxFn(tiltGroup, "iron", 7561287, 0.813 * l, p, -0.149, 0.206, 0.091, 0.092);
      for (const b of [-0.079, 0.079]) {
        const h = 0.813 * l + b;
        rodFn(tiltGroup, "rust", SIGN_RUST_TINT, [h, p, -0.214], [h, p, -0.119], 0.017, 6);
      }
    }
    const c = n.clone().add(signVec3(0, 0.067, 0));
    rodFn(parent, "rust", 8218971, c.toArray(), toWorldPoint(0.072 * l, -0.321, -0.145).toArray(), 0.018, 6);
    const i = toWorldPoint(0.77 * l, -0.382, -0.156);
    addSignTube(
      parent,
      ctx,
      [
        i.toArray(),
        [l * 0.607, 0.441, 0.272],
        [l * 0.342, 0.142, 0.451],
        [l * 0.38, 0.026, 0.519],
        [l * 0.466, 0.012, 0.536],
      ],
      0.008,
      20,
      4075554,
      "matte",
      5,
    );
  }
  addSignTube(
    parent,
    ctx,
    [
      [-0.849, 0.714, -0.014],
      [-0.772, 0.537, 0.357],
      [-0.643, 0.373, 0.318],
      [-0.536, 0.151, 0.291],
      [-0.461, 0.019, 0.288],
      [-0.094, 0.016, 0.478],
      [0.368, 0.043, 0.341],
      [0.471, 0.269, 0.211],
      [0.693, 0.382, 0.181],
    ],
    0.018,
    29,
    SIGN_DARK_RUST_TINT,
    "rust",
  );
  addIvyVine(
    parent,
    ctx,
    rand,
    [
      [-0.937, 0.067, 0.335],
      [-0.847, 0.376, 0.388],
      [-0.729, 0.587, 0.253],
      toWorldPoint(-0.942, -0.451, 0.032).toArray(),
      toWorldPoint(-1.102, -0.103, 0.028).toArray(),
      toWorldPoint(-1.131, 0.218, 0.019).toArray(),
      toWorldPoint(-1.017, 0.427, 0.02).toArray(),
    ],
    0.131,
  );
  addIvyVine(
    tiltGroup,
    ctx,
    rand,
    [
      [-0.95, -0.464, 0.046],
      [-0.761, -0.374, 0.05],
      [-0.684, -0.295, 0.045],
      [-0.598, -0.312, 0.064],
      [-0.507, -0.359, 0.067],
    ],
    0.114,
  );
  addIvyVine(
    tiltGroup,
    ctx,
    rand,
    [
      [-1.126, 0.196, 0.03],
      [-1.062, 0.295, 0.062],
      [-0.971, 0.363, 0.069],
      [-0.878, 0.386, 0.073],
      [-0.753, 0.318, 0.04],
    ],
    0.093,
  );
  addIvyVine(
    parent,
    ctx,
    rand,
    [
      [0.666, 0.041, 0.488],
      [0.822, 0.274, 0.493],
      [0.722, 0.339, 0.396],
      toWorldPoint(0.816, -0.414, 0.056).toArray(),
      toWorldPoint(0.993, -0.301, 0.116).toArray(),
    ],
    0.13,
  );
  addIvyVine(
    tiltGroup,
    ctx,
    rand,
    [
      [0.867, -0.395, 0.065],
      [0.811, -0.311, 0.053],
      [0.66, -0.34, 0.05],
    ],
    0.107,
  );
}
function addChairSlat(parent, ctx, rand, posY, posZ, slatLength, isBackrest, isSplit, woodColor) {
  const uvSeed = rand() * 0.9;
  for (const side of isSplit ? [-1, 1] : [1]) {
    const s = slatLength / 2;
    let slatGeo;
    if (isSplit) {
      const p = new Shape();
      p.moveTo(0.211, -s);
      p.lineTo(0.217, -s + 0.006);
      p.lineTo(0.217, s - 0.006);
      p.lineTo(0.211, s);
      const b = side > 0 ? 0.094 : 0.037;
      for (const [m, w] of [
        [b, s],
        [b - 0.041, s - 0.014],
        [b - 0.008, s - 0.024],
        [b - 0.064, -s + 0.01],
        [b + 0.012, -s],
      ])
        p.lineTo(m, w);
      p.closePath();
      slatGeo = extrudeSignShape(p, 0.013, 0.0028);
      const h = slatGeo.attributes.position;
      for (let m = 0; m < h.count; m++) h.setZ(m, h.getZ(m) + h.getX(m) ** 2 * (isBackrest ? 0.69 : 0.157));
    } else {
      slatGeo = new CylinderGeometry(1, 1, 0.434, 8, 12, false, Math.PI / 8);
      const { position: p, uv: b } = slatGeo.attributes;
      for (let h = 0; h < p.count; h++) {
        const m = p.getY(h),
          w = p.getX(h),
          g = p.getZ(h),
          y = -Math.sign(w) * (s + (Math.abs(w) > 0.5 ? 0.0028 : 0)),
          M = 0.0065 + Math.sign(g) * (Math.abs(g) > 0.5 ? 0.0093 : 0.0065);
        p.setXYZ(h, m, y, M + m * m * (isBackrest ? 0.69 : 0.157));
        b.setXY(h, m, y + 0.31 * M);
      }
    }
    slatGeo.computeVertexNormals();
    const slatMesh = addSignMesh(parent, slatGeo, ctx.mat("wood", woodColor), 0, posY, posZ);
    slatMesh.userData.uvOffset = [uvSeed + rand() * 0.29, rand()];
    slatMesh.scale.x = side;
    slatMesh.rotation.x = isBackrest ? -0.19 : -SIGN_HALF_PI;
    if (isSplit) slatMesh.rotation.z = isBackrest ? side * 0.087 : -side * 0.039;
  }
  for (const side of [-1, 1]) {
    const s = 0.187 * side;
    if (isBackrest)
      ctx.rod(parent, "iron", 12035465, [s, posY, posZ + 0.01], [s, posY, posZ + 0.043], 0.0066, 8);
    else ctx.rod(parent, "iron", 10389085, [s, posY, posZ], [s, posY + 0.025, posZ], 0.0058, 8);
  }
}
function addChairSlingFabric(parent, ctx, rand) {
  const spineCurve = new CatmullRomCurve3([
      signVec3(0, 0.54, -0.342),
      signVec3(0, 0.694, -0.31),
      signVec3(0, 0.833, -0.296),
      signVec3(0, 0.86, -0.265),
      signVec3(0, 0.846, -0.214),
      signVec3(0, 0.708, -0.169),
      signVec3(0, 0.557, -0.147),
      signVec3(0, 0.491, -0.102),
      signVec3(0, 0.473, 0.06),
      signVec3(0, 0.46, 0.188),
      signVec3(0, 0.421, 0.241),
      signVec3(0, 0.299, 0.246),
    ]),
    cols = 28,
    rows = 34,
    stripGeo = new PlaneGeometry(1, 1, cols, rows),
    { position: positionAttr, uv: uvAttr } = stripGeo.attributes,
    colorValues = [],
    fringeTips = [],
    curveLength = spineCurve.getLength();
  for (let c = 0; c <= rows; c++) {
    const i = c / rows,
      p = spineCurve.getPointAt(i),
      b = spineCurve.getTangentAt(i),
      h = b.clone().cross(signVec3(1, 0, 0));
    for (let m = 0; m <= cols; m++) {
      const w = c * (cols + 1) + m,
        g = m / cols,
        y = g * Math.PI * 7 + Math.sin(7 * i + g * 3) + 0.26 * Math.sin(13 * i - 4 * g),
        M = 0.5 + 0.4 * Math.sin(y) - 0.17 * Math.cos(2 * y + 0.5),
        z = -0.067 + 0.213 * (g - 0.5) + 0.043 * Math.sin(i * 7.2) + 0.034 * i,
        v = p
          .clone()
          .add(signVec3(z, 0, 0))
          .addScaledVector(h, 0.005 + M * 0.022);
      v.addScaledVector(
        b,
        (0.019 * Math.sin(g * 4 - i * 0.98) + 0.012 * M) * Math.min(1, Math.abs(i - 0.311) * 3),
      );
      positionAttr.setXYZ(w, v.x, v.y, v.z);
      uvAttr.setXY(w, 0.318 * g, 0.96 - i * curveLength);
      const A = m % 8,
        j = new Color(A < 4 ? 9714723 : 13221548);
      if (c === rows - 2 || c === 2) j.setHex(6633528);
      j.multiplyScalar((0.89 + 0.31 * M) * (0.92 + 0.205 * Math.sin(4 * i + g * 6)) * (0.84 + rand() * 0.21));
      colorValues.push(...j.toArray());
      if (c === rows && m % 2 === 0) fringeTips.push(v);
    }
  }
  stripGeo.setAttribute("color", new Float32BufferAttribute(colorValues, 3));
  stripGeo.computeVertexNormals();
  addSignMesh(
    parent,
    stripGeo,
    ctx.mat("fabric", 16777215, {
      side: 2,
    }),
  );
  for (const c of fringeTips) {
    const i = 0.017 + rand() * 0.027,
      p = 3 * rand(),
      b = c.clone().add(signVec3(0.012 * Math.cos(p), -i, 0.018 * Math.sin(p)));
    ctx.rod(parent, "fabric", 15256999, c.toArray(), b.toArray(), 0.0016, 4);
  }
}
function buildLoungeChair(parent, ctx, rand, posX, posZ, yaw, isToppled) {
  const { rod: rodFn } = ctx,
    chairGroup = addSignGroup(parent, posX, 0, posZ);
  chairGroup.rotation.set(isToppled ? 0.021 : -0.04, yaw, isToppled ? -1.555 : 0.03, "YXZ");
  const frameColor = isToppled ? 14866093 : 13226685,
    slatColor = isToppled ? 8890784 : 11387579;
  for (const s of [-1, 1]) {
    const c = 0.192 * s,
      i = 0.176 * s;
    addSignTube(
      chairGroup,
      ctx,
      [
        [c, 0.009, 0.246],
        [c, 0.084, 0.173],
        [c, 0.237, 0.016],
        [c, 0.392, -0.165],
        [c, 0.439, -0.187],
        [c, 0.536, -0.189],
        [c, 0.739, -0.233],
        [c, 0.844, -0.252],
      ],
      0.0142,
      16,
      frameColor,
      "iron",
      8,
    );
    const b = isToppled && s > 0,
      h = [
        [i, 0.011, -0.245],
        [b ? i - 0.068 : i, 0.161, -0.091],
        [i, 0.235, 0.013],
        [i, 0.419, 0.171],
        [i, 0.433, 0.196],
      ];
    addSignTube(chairGroup, ctx, h, 0.013, 10, frameColor, "iron", 7);
    for (const [m, w] of [
      [c, 0.246],
      [i, -0.245],
    ]) {
      const g = w > 0 ? 0.22 : -0.224;
      rodFn(chairGroup, "matte", 5062699, [m, 0.007, w], [m, 0.035, g], 0.017, 7);
    }
    rodFn(chairGroup, "rust", SIGN_RUST_TINT, [c, 0.426, -0.194], [c, 0.425, 0.196], 0.013, 6);
    for (const [m, w] of [
      [0.235, 0.015],
      [0.423, 0.165],
      [0.431, -0.186],
    ]) {
      rodFn(chairGroup, "rust", SIGN_RUST_TINT, [i * 0.89, m, w], [c * 1.081, m, w], 0.019, 8);
      rodFn(chairGroup, "metal", 9995103, [c, m, w], [c * 1.114, m, w], 0.011, 6);
    }
  }
  rodFn(chairGroup, "iron", frameColor, [-0.193, 0.104, 0.153], [0.193, 0.104, 0.153], 0.009, 6);
  rodFn(chairGroup, "iron", frameColor, [-0.179, 0.092, -0.155], [0.179, 0.092, -0.155], 0.01, 6);
  for (const [s, c] of [-0.141, -0.07, 0, 0.07, 0.14].entries()) {
    if (!(isToppled && s === 3))
      addChairSlat(
        chairGroup,
        ctx,
        rand,
        0.435,
        c,
        0.061,
        false,
        isToppled && s === 2,
        s === 1 ? 8492952 : slatColor,
      );
  }
  for (const [s, c] of [0.694, 0.791].entries())
    addChairSlat(chairGroup, ctx, rand, c, -0.248 - s * 0.018, 0.082, true, isToppled && s === 1, slatColor);
  if (!isToppled) addChairSlingFabric(chairGroup, ctx, rand);
  chairGroup.updateWorldMatrix(true, true);
  chairGroup.position.y = SIGN_GROUND_Y - new Box3().setFromObject(chairGroup, true).min.y - 0.009;
  addSignContactDecal(
    parent,
    ctx,
    posX + (isToppled ? 0.35 : 0),
    posZ - (isToppled ? 0.067 : 0),
    isToppled ? 1.12 : 0.886,
    0.835,
    yaw,
  );
}
function buildBeadedCord(parent, ctx, rand) {
  const cordPoints = [
      [0.179, 0.013, 1.158],
      [0.36, 0.043, 0.953],
      [0.469, 0.052, 0.709],
      [0.311, 0.051, 0.451],
      [-0.086, 0.053, 0.388],
      [-0.381, 0.054, 0.51],
      [-0.456, 0.061, 0.713],
      [-0.221, 0.056, 0.914],
      [0.142, 0.069, 0.936],
      [0.324, 0.093, 0.763],
      [0.201, 0.098, 0.558],
      [-0.052, 0.101, 0.509],
      [-0.271, 0.096, 0.637],
      [-0.225, 0.142, 0.852],
      [-0.018, 0.162, 0.973],
      [0.041, 0.087, 1.124],
      [0.139, 0.021, 1.257],
      [0.196, 0.017, 1.368],
    ],
    cordCurve = new CatmullRomCurve3(cordPoints.map((s) => signVec3(...s)));
  addSignTube(parent, ctx, cordPoints, 0.0082, 79, 7560002, "fabric", 5);
  const beadProfile = [
      [0.008, -0.064],
      [0.019, -0.064],
      [0.019, -0.058],
      [0.035, -0.054],
      [0.046, -0.036],
      [0.046, -0.025],
      [0.043, -0.021],
      [0.046, -0.018],
      [0.046, 0.018],
      [0.043, 0.021],
      [0.046, 0.025],
      [0.046, 0.036],
      [0.035, 0.054],
      [0.019, 0.058],
      [0.019, 0.064],
      [0.008, 0.064],
    ],
    beadGeo = new LatheGeometry(
      beadProfile.map((s) => new Vector2(...s)),
      9,
    ),
    { uv: beadUV } = beadGeo.attributes;
  for (let s = 0; s < beadUV.count; s++) beadUV.setXY(s, beadUV.getX(s) * 0.307, beadUV.getY(s) * 0.146);
  const upAxis = signVec3(0, 1, 0),
    beadCount = Math.floor(cordCurve.getLength() / 0.16);
  for (let s = 1; s < beadCount - 1; s++) {
    if (s === 14) continue;
    const beadT = (s + 0.52) / beadCount,
      beadDir = cordCurve
        .getPointAt(beadT + 0.34 / beadCount)
        .sub(cordCurve.getPointAt(beadT - 0.34 / beadCount))
        .normalize(),
      beadPoint = cordCurve.getPointAt(beadT),
      beadColor = s % 8 < 4 ? (rand() < 0.29 ? 9517094 : 13521719) : rand() < 0.49 ? 14864038 : 14275518,
      beadMesh = addSignMesh(
        parent,
        beadGeo,
        ctx.mat("paint", beadColor, {
          side: 2,
        }),
        beadPoint.x,
        beadPoint.y,
        beadPoint.z,
      );
    beadMesh.quaternion.setFromUnitVectors(upAxis, beadDir);
    beadMesh.scale.y = 0.94 + rand() * 0.08;
    beadMesh.scale.z = s === 8 ? 0.77 : 1;
    beadMesh.userData.uvOffset = [rand(), rand()];
  }
  const endRing = addSignMesh(
    parent,
    new TorusGeometry(0.026, 0.0055, 5, 14),
    ctx.mat("rust", SIGN_RUST_TINT),
    0.212,
    0.017,
    1.396,
  );
  endRing.rotation.set(SIGN_HALF_PI, 0.358, -0.37);
  endRing.scale.y = 1.86;
  addSignContactDecal(parent, ctx, -0.018, 0.703, 1.27, 1.05);
}
function scatterGroundChips(parent, ctx, rand) {
  const concreteColors = [11046514, 12627350, 8681832, 9735804, 9912106, 6771783],
    paintColors = [11912883, 8427930, 14932675, 4360320, 4355208];
  for (let chipIndex = 0; chipIndex < 114; chipIndex++) {
    const sideSign = chipIndex % 2 ? 1 : -1,
      chipX = chipIndex < 72 ? sideSign * (0.694 + rand() * 0.557) : (rand() - 0.5) * 2.12,
      chipZ = chipIndex < 72 ? 0.398 + rand() * 0.66 : -0.055 + rand() * 1.72,
      isPaintFlake = chipIndex % 5 === 3,
      chipThickness = isPaintFlake ? 0.007 : 0.014 + rand() ** 3 * 0.066,
      chipRadius = isPaintFlake ? 0.015 + 0.043 * rand() : chipThickness * (0.86 + 0.84 * rand()),
      cornerCount = isPaintFlake ? 4 : 6,
      chipShape = new Shape();
    for (let g = 0; g < cornerCount; g++) {
      const y = (g * SIGN_TWO_PI) / cornerCount,
        M = chipRadius * (0.68 + rand() * 0.65),
        z = Math.sin(y) * M,
        v = Math.cos(y) * M * (isPaintFlake ? 1.13 : 0.77);
      if (g) chipShape.lineTo(z, v);
      else chipShape.moveTo(z, v);
    }
    chipShape.closePath();
    const chipGeo = extrudeSignShape(chipShape, chipThickness, isPaintFlake ? 0.0015 : 0.0026).rotateX(
        -SIGN_HALF_PI,
      ),
      { position: positionAttr, uv: uvAttr } = chipGeo.attributes;
    for (let g = 0; g < positionAttr.count; g++) {
      const y = positionAttr.getX(g),
        M = positionAttr.getZ(g);
      if (!isPaintFlake && positionAttr.getY(g) > chipThickness * 0.6) {
        positionAttr.setY(g, chipThickness * (0.92 + 0.19 * Math.sin(80 * y + 45 * M)));
        positionAttr.setX(g, y * 0.87);
        positionAttr.setZ(g, M * 0.76);
      }
      uvAttr.setXY(g, y + chipX, M + chipZ);
    }
    chipGeo.computeVertexNormals();
    const activePalette = isPaintFlake ? paintColors : concreteColors;
    addSignMesh(
      parent,
      chipGeo,
      ctx.mat(
        isPaintFlake ? "paint" : "concrete",
        activePalette[(isPaintFlake ? Math.floor(chipIndex / 5) : chipIndex) % activePalette.length],
      ),
      chipX,
      0.001,
      chipZ,
    ).rotation.set((rand() - 0.5) * 0.51, rand() * SIGN_TWO_PI, (rand() - 0.5) * 0.44);
    if (chipRadius > 0.042)
      addSignContactDecal(parent, ctx, chipX, chipZ, chipRadius * 3.47, chipRadius * 3.23);
  }
}
function buildGrassTufts(parent, ctx, rand) {
  const positions = [],
    colors = [],
    uvs = [],
    indices = [],
    bladePalette = [11510880, 6779959, 12036465, 9668431, 7573573, 6189887],
    clumpCenters = [
      [-0.997, 0.635, 0.55],
      [-0.512, 1.226, 0.619],
      [-0.303, 1.113, 0.58],
      [-0.15, 1.103, 0.28],
      [0.717, 1.159, 0.495],
      [0.593, 1.44, 0.391],
      [0.999, 1.271, 0.361],
      [1.191, 0.57, 0.721],
      [0.51, 0.368, 0.422],
      [0.087, 0.777, 0.26],
      [-0.591, 0.29, 0.581],
      [0.36, 1.42, 0.253],
    ];
  for (const [clumpX, clumpZ, clumpSize] of clumpCenters)
    for (let bladeIndex = 0; bladeIndex < 34; bladeIndex++) {
      const bladeAngle = rand() * SIGN_TWO_PI,
        bladeHeight = clumpSize * (0.429 + rand() * 0.827),
        dirCos = Math.cos(bladeAngle),
        dirSin = Math.sin(bladeAngle),
        bendAmount = bladeHeight * (rand() * 0.68 + 0.079),
        bladeColor = new Color(bladePalette[Math.floor(rand() * bladePalette.length)]),
        baseHalfWidth = 0.004 + rand() * 0.009,
        baseX = clumpX + dirCos * rand() * 0.095,
        baseZ = clumpZ + dirSin * rand() * 0.084;
      for (let segment = 0; segment < 4; segment++) {
        const segT = segment / 3,
          bendOffset = bendAmount * segT * (0.22 + 0.78 * segT),
          segY = bladeHeight * segT - bendOffset * segT * 0.42 - 0.014,
          segHalfWidth = baseHalfWidth * (1 - 0.971 * segT ** 2),
          vertexBase = positions.length / 3,
          segColor = bladeColor.clone().multiplyScalar(0.157 + segT * 0.83);
        for (const sideDir of [-1, 1]) {
          positions.push(
            baseX + dirCos * bendOffset + sideDir * dirSin * segHalfWidth,
            segY,
            baseZ + dirSin * bendOffset - sideDir * dirCos * segHalfWidth,
          );
          colors.push(segColor.r, segColor.g, segColor.b);
          uvs.push(0.5 + 0.5 * sideDir, segT);
        }
        if (segment)
          indices.push(
            vertexBase - 2,
            vertexBase - 1,
            vertexBase,
            vertexBase - 1,
            vertexBase + 1,
            vertexBase,
          );
      }
    }
  const bladeGeo = new BufferGeometry();
  bladeGeo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  bladeGeo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  bladeGeo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  bladeGeo.setIndex(indices);
  bladeGeo.computeVertexNormals();
  addSignMesh(
    parent,
    bladeGeo,
    ctx.mat("yardLeafBlade", 16777215, {
      roughness: 0.92,
      side: 2,
    }),
  );
}
function buildYardOldSignage(parent, ctx) {
  const rand = ctx.rng(93472),
    signGroup = addSignGroup(parent, -17.171, SIGN_GROUND_Y, -1.05, 1.727);
  signGroup.name = "Les Ormes · ancienne enseigne";
  buildTiltedSignAssembly(signGroup, ctx, rand);
  buildLoungeChair(signGroup, ctx, rand, -0.367, 1.11, 0.533, false);
  buildLoungeChair(signGroup, ctx, rand, 0.227, 1.343, 0.179, true);
  buildBeadedCord(signGroup, ctx, rand);
  scatterGroundChips(signGroup, ctx, rand);
  buildGrassTufts(signGroup, ctx, rand);
  signGroup.traverse((d) => {
    if (d.isMesh) d.userData.noBake = true;
  });
}
const SERVICES_PI = Math.PI,
  SERVICES_HALF_PI = SERVICES_PI / 2,
  SERVICES_METAL_TINT = 11175520,
  SERVICES_DARK_CABLE_COLOR = 3157288,
  SERVICES_RUST_TINT = 10722441,
  SERVICES_PAPER_TINT = 15327166,
  SERVICES_PANEL_IRON_TINT = 9545112,
  SERVICES_DARK_IRON_TINT = 3619381,
  SERVICES_WIRE_COLORS = [3222569, 3419947, 9782316, 11770214, 5466214],
  SERVICES_LABEL_FUSE_DIAGRAM = [704, 0, 544, 448],
  servicesLabelRow = (r) => [704, 448 + 96 * r, 544, 96],
  servicesLabelStrip = (r) => [1696, 128 * r, 352, 128];
function addServicesGroup(parent, posX, posY, posZ, rotY = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.y = rotY;
  parent.add(group);
  return group;
}
function addServicesMesh(parent, geometry, material, posX = 0, posY = 0, posZ = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(posX, posY, posZ);
  parent.add(mesh);
  return mesh;
}
function offsetScaleUVs(geometry, uScale, vScale, uOffset = 0, vOffset = 0) {
  const { uv: uvAttr } = geometry.attributes;
  for (let vertexIndex = 0; vertexIndex < uvAttr.count; vertexIndex++)
    uvAttr.setXY(
      vertexIndex,
      uvAttr.getX(vertexIndex) * uScale + uOffset,
      uvAttr.getY(vertexIndex) * vScale + vOffset,
    );
  return geometry;
}
function extendServicesKit(baseCtx) {
  const { mat: matFn, rod: rodFn } = baseCtx,
    labelMat = matFn("serviceLabels", 16777215, {
      map: "/art/services.webp",
      roughness: 0.71,
    }),
    rand = baseCtx.rng(91386);
  function addServicePipe(e, s, c, i, p = 6, b = "matte", h = SERVICES_DARK_CABLE_COLOR) {
    const m = new CatmullRomCurve3(s.map((g) => new Vector3(...g))),
      w = new TubeGeometry(m, i, c, p, false);
    return addServicesMesh(
      e,
      offsetScaleUVs(w, m.getLength(), 2 * SERVICES_PI * c, rand(), rand()),
      matFn(b, h),
    );
  }
  function addServiceRing(e, s, c, i, p, b, h, m, w = 16, g = 5) {
    const y = new TorusGeometry(p, b, g, w);
    return addServicesMesh(
      e,
      offsetScaleUVs(y, 2 * SERVICES_PI * p, 2 * SERVICES_PI * b, rand(), rand()),
      matFn(h, m),
      s,
      c,
      i,
    );
  }
  function addServiceLabel(e, s, c, i, p, b, h, m = false) {
    const w = m ? new CircleGeometry(b / 2, 24) : new PlaneGeometry(b, h),
      [g, y, M, z] = s;
    offsetScaleUVs(w, (M - 6) / 2048, (z - 6) / 1024, (g + 3) / 2048, 1 - (y + z - 3) / 1024);
    const v = addServicesMesh(e, w, labelMat, c, i, p);
    v.userData.noShadow = v.userData.noBake = true;
    return v;
  }
  function addServiceDial(e, s, c, i, p = 0) {
    const b = addServicesGroup(e, s, c, i);
    rodFn(b, "iron", SERVICES_DARK_IRON_TINT, [0, 0, -0.074], [0, 0, 0.012], 0.085, 20);
    rodFn(b, "rust", SERVICES_RUST_TINT, [0, 0, -0.039], [0, 0, -0.023], 0.09, 20);
    addServiceRing(b, 0, 0, 0.015, 0.079, 0.008, "metal", 9466445, 24);
    addServiceLabel(b, [704 + 272 * p, 744, 272, 272], 0, 0, 0.014, 0.155, 0.155, true);
    return b;
  }
  function addServiceHandwheel(e, s, c, i, p) {
    const b = addServicesGroup(e, s, c, i),
      h = 11225136;
    addServiceRing(b, 0, 0, 0, p, 0.088 * p, "iron", h, 18);
    rodFn(b, "rust", SERVICES_RUST_TINT, [0, 0, -0.18 * p], [0, 0, 0.08 * p], 0.21 * p, 10);
    rodFn(b, "metal", SERVICES_METAL_TINT, [0, 0, 0.08 * p], [0, 0, 0.16 * p], 0.12 * p, 6);
    for (let m = 0; m < 5; m++) {
      const w = (m * 2 * SERVICES_PI) / 5 + 0.45;
      rodFn(b, "iron", h, [0, 0, -0.08 * p], [Math.cos(w) * p, Math.sin(w) * p, 0], 0.064 * p, 5);
    }
    return b;
  }
  return {
    ...baseCtx,
    pipe: addServicePipe,
    ring: addServiceRing,
    sign: addServiceLabel,
    dial: addServiceDial,
    handwheel: addServiceHandwheel,
  };
}
function addParametricClothSurface(parent, ctx, cols, rows, vertexFn) {
  const positions = [],
    uvs = [],
    vertexColors = [],
    indices = [];
  for (let rowIndex = 0; rowIndex <= rows; rowIndex++)
    for (let colIndex = 0; colIndex <= cols; colIndex++) {
      const [vertX, vertY, vertZ, texU, texV, colR, colG, colB] = vertexFn(
        colIndex / cols,
        rowIndex / rows,
        colIndex,
        rowIndex,
      );
      positions.push(vertX, vertY, vertZ);
      uvs.push(texU, texV);
      vertexColors.push(colR, colG, colB);
      if (colIndex === cols || rowIndex === rows) continue;
      const cellIndex = rowIndex * (cols + 1) + colIndex,
        nextRowIndex = cellIndex + cols + 1;
      indices.push(cellIndex, cellIndex + 1, nextRowIndex, nextRowIndex, cellIndex + 1, nextRowIndex + 1);
    }
  const surfaceGeo = new BufferGeometry();
  surfaceGeo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  surfaceGeo.setAttribute("color", new Float32BufferAttribute(vertexColors, 3));
  surfaceGeo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  surfaceGeo.setIndex(indices);
  surfaceGeo.computeVertexNormals();
  return addServicesMesh(
    parent,
    surfaceGeo,
    ctx.mat("fabric", 16777215, {
      side: 2,
    }),
  );
}
function addRadiatorDrape(parent, ctx) {
  const drapeGroup = addServicesGroup(parent, -0.293, 0, 0),
    profileCurve = new CatmullRomCurve3(
      [
        [-0.124, 0.049],
        [-0.115, 0.145],
        [-0.093, 0.204],
        [-0.057, 0.233],
        [0, 0.243],
        [0.062, 0.232],
        [0.102, 0.196],
        [0.109, 0.145],
        [0.112, 0.074],
        [0.115, -0.125],
      ].map(([x, l]) => new Vector3(0, l, x)),
    ),
    rand = ctx.rng(7542),
    drapePoint = (x, l) => {
      const a = profileCurve.getPointAt(l),
        n = Math.max(0, (l - 0.52) / 0.48),
        e = 0.54 * Math.sin(32 * x + l * 4) + 0.29 * Math.sin(67 * x - l * 4) + 0.25 * Math.sin(13 * x + l),
        s = (x - 0.5) * (0.418 - 0.034 * n) + 0.018 * Math.cos(4 * l + x * 5) + 0.043 * n,
        c = a.y + 0.003 + 0.009 * (e + 0.76) + n * (0.023 * Math.sin(5.3 * x) - 0.114 * x),
        i = a.z + (0.025 + 0.032 * e) * n + 0.003 * e;
      return [s, c, i];
    };
  addParametricClothSurface(drapeGroup, ctx, 46, 34, (x, l, a, n) => {
    const [e, s, c] = drapePoint(x, l),
      i = [3, 4, 7, 40, 44].includes(a),
      p =
        0.82 +
        0.083 * Math.cos(23 * x + 9 * l) -
        0.19 * l -
        0.19 * Math.sin(2 * x + 4 * l) ** 6 +
        0.12 * rand(),
      b = i ? [0.42, 0.09, 0.052] : [0.86, 0.79, 0.69],
      h = n === 34 || n === 0 ? 0.009 * (rand() - 0.5) : 0;
    return [e, s + h, c, x * 1.011, l * 1.831, b[0] * p, b[1] * p, b[2] * p];
  });
  for (let x = 0; x < 14; x++) {
    const l = drapePoint(0.02 + rand() * 0.95, 1);
    ctx.rod(
      drapeGroup,
      "matte",
      x % 3 ? 10194547 : 8468770,
      l,
      [l[0] + 0.006, l[1] - 0.014 - rand() * 0.031, l[2] + 0.002],
      0.0018,
      4,
    );
  }
}
function addSteamRopeCoils(parent, ctx) {
  const rand = ctx.rng(7026),
    { ring: ringFn } = ctx;
  for (const [d, u] of [
    [0.28, 1.3],
    [-5.179, 1.306],
    [7.467, 0.753],
  ]) {
    addParametricClothSurface(parent, ctx, 26, 32, (x, l, a, n) => {
      const e = 0.027 * Math.sin(x * 11 + d) + 0.035 * (rand() - 0.5),
        s = Math.sin(l * SERVICES_PI) ** 4,
        c = s * (0.64 + 0.24 * Math.cos(20 * l) + rand() * 0.28),
        i = -0.64 + c + (2 * SERVICES_PI - 2 * c) * x,
        p =
          0.116 +
          0.005 * Math.cos(l * SERVICES_PI * 18) +
          0.0037 * Math.sin(i * 7 + l * 16) +
          0.005 * (rand() - 0.5),
        b = Math.sin(i) * p,
        h = -Math.cos(i) * p,
        m = d + u * l + (n === 0 || n === 32 ? e : 0),
        w = (0.68 + 0.21 * Math.cos(10 * x + d) - 0.14 * s + 0.1 * rand()) * (a === 0 || a === 26 ? 0.57 : 1);
      return [b, h, m, x * 0.51, l * u * 0.7, w, w * 0.893, w * 0.73];
    });
    for (const x of [0.064, 0.93])
      ringFn(parent, 0, 0, d + u * x, 0.119, 0.009, "rust", SERVICES_RUST_TINT, 16, 5);
  }
  addParametricClothSurface(parent, ctx, 7, 24, (d, u) => {
    const x = 0.142 * (1 - u * 0.54),
      l = -0.83 + u * 3.23,
      a = -0.097 - 0.046 * Math.sin(u * SERVICES_PI * 2.7) + (d - 0.5) * x * Math.sin(l),
      n = -0.069 - 0.617 * u + (u > 0.95 ? rand() * 0.064 : 0),
      e = 0.606 + 0.173 * u + 0.036 * Math.cos(u * SERVICES_PI * 3.7) + (d - 0.5) * x * Math.cos(l),
      s = 0.526 + 0.126 * Math.sin(u * 35 + d * 3) + 0.042 * rand();
    return [a, n, e, d * 0.11, u * 0.538, s, s * 0.91, s * 0.73];
  });
}
function buildSteamPipeRun(parent, ctx) {
  const { rod: rodFn, box: boxFn, pipe: pipeFn, handwheel: handwheelFn, ring: ringFn, sign: labelFn } = ctx,
    steamGroup = addServicesGroup(parent, 2.14, 3.825, 0);
  steamGroup.name = "Steam";
  addSteamRopeCoils(steamGroup, ctx);
  for (const [e, s, c, i, p, b, h, m, w] of [
    [0, 0, -9.62, 2.284, 0.345, 0.089, "iron", 12039581, 20],
    [0.294, -0.026, -9.14, 2.693, 0.244, 0.061, "rust", 15327188, 16],
    [-0.208, -0.061, -9.945, 1.934, 0.227, 0.027, "iron", 9016204, 10],
  ]) {
    rodFn(steamGroup, h, m, [e, s, c], [e, s, b === 0.027 ? 3.98 : 10.51], b, w);
    const g = [[e, s, c + 0.01]];
    for (let y = 1; y <= 6; y++) {
      const M = (y * SERVICES_HALF_PI) / 6;
      g.push([e + p * (1 - Math.cos(M)), s, c - p * Math.sin(M)]);
    }
    for (let y = 0; y <= 6; y++) {
      const M = (y * SERVICES_HALF_PI) / 6;
      g.push([i - p * (1 - Math.sin(M)), s, c - p * (2 - Math.cos(M))]);
    }
    g.push([i, s, -10.52]);
    pipeFn(steamGroup, g, b, 54, w, h, m);
    rodFn(steamGroup, h, m, [i, s, -10.52], [i, s, -17.52], b, w);
    rodFn(steamGroup, h, m, [e, s, 10.51], [e, s, 17.52], b, w);
    boxFn(steamGroup, "rust", 12166796, i, s, -17.47, b * 3.86, b * 3.86, 0.066);
    rodFn(steamGroup, "iron", SERVICES_RUST_TINT, [i, s, -10.48], [i, s, -10.397], b * 1.36, 14);
  }
  boxFn(steamGroup, "rust", SERVICES_RUST_TINT, 1.661, -0.119, -9.756, 0.059, 0.044, 1.193);
  for (const e of [-10.295, -9.223]) {
    rodFn(steamGroup, "iron", SERVICES_RUST_TINT, [1.661, -0.166, e], [1.661, 0.485, e], 0.011);
    boxFn(steamGroup, "iron", SERVICES_DARK_IRON_TINT, 1.661, 0.48, e, 0.142, 0.037, 0.139);
  }
  pipeFn(
    steamGroup,
    [
      [-0.208, -0.061, 3.98],
      [-0.208, -0.061, 4.08],
      [-0.22, -0.032, 4.18],
      [-0.33, 0.102, 4.27],
      [-0.366, 0.169, 4.35],
      [-0.369, 0.186, 4.46],
      [-0.369, 0.186, 5.63],
      [-0.352, 0.183, 5.77],
      [-0.235, -0.015, 5.96],
      [-0.208, -0.06, 6.12],
      [-0.208, -0.061, 6.24],
    ],
    0.027,
    22,
    10,
    "rust",
    13879996,
  );
  rodFn(steamGroup, "iron", 11053214, [-0.208, -0.061, 6.19], [-0.208, -0.061, 10.51], 0.027, 10);
  for (const e of [-7, -3.5, 0, 3.5, 7]) {
    const s = addServicesGroup(steamGroup, 0, 0, e);
    boxFn(s, "rust", SERVICES_RUST_TINT, 0.044, -0.111, 0, 0.82, 0.039, 0.052);
    boxFn(s, "iron", SERVICES_DARK_IRON_TINT, 0.044, -0.134, 0.024, 0.82, 0.018, 0.012);
    for (const c of [-0.326, 0.409]) {
      rodFn(s, "iron", SERVICES_RUST_TINT, [c, -0.154, 0], [c, 0.503, 0], 0.011);
      rodFn(s, "metal", 7493442, [c, -0.15, 0], [c, -0.123, 0], 0.022, 6);
      boxFn(s, "rust", SERVICES_RUST_TINT, c, 0.48, 0, 0.09, 0.04, 0.109);
    }
    for (const [c, i, p] of [
      [0, 0, 0.091],
      [0.294, -0.026, 0.062],
    ]) {
      rodFn(s, "iron", 9207145, [c, i, -0.021], [c, i, 0.021], p + 0.008, 14);
      for (const b of [-1, 1])
        boxFn(s, "rust", SERVICES_RUST_TINT, c + b * p, i - 0.038, 0, 0.011, 0.11, 0.027);
    }
  }
  for (const [e, s, c, i] of [
    [0, 0, 0.089, [-9.5, -5.61, -1.34, 2.52, 6.81, 9.23]],
    [0.294, -0.026, 0.061, [-8.75, -1.1, 4.82, 8.9]],
  ])
    for (const p of i) {
      const b = addServicesGroup(steamGroup, e, s, p);
      rodFn(b, "rust", 11183507, [0, 0, -0.082], [0, 0, 0.082], c * 1.14, 16);
      rodFn(b, "iron", 6512469, [0, 0, -0.009], [0, 0, 0.009], c * 1.56, 16);
      for (const h of [-1, 1]) rodFn(b, "rust", 15985631, [0, 0, h * 0.01], [0, 0, h * 0.031], c * 1.55, 16);
      for (let h = 0; h < 6; h++) {
        const m = (h * SERVICES_PI) / 3 + 0.26,
          w = Math.cos(m) * c * 1.31,
          g = Math.sin(m) * c * 1.31;
        rodFn(b, "metal", 5785910, [w, g, -0.045], [w, g, 0.045], 0.0125, 6);
      }
    }
  for (const e of [-8.66, 1.975]) {
    const s = addServicesGroup(steamGroup, 0, 0, e);
    s.rotation.z = -0.42;
    rodFn(s, "rust", 14407368, [0, 0, -0.108], [0, 0, 0.108], 0.139, 16);
    rodFn(s, "iron", 8743256, [0, -0.039, 0], [0, -0.216, 0], 0.086, 10);
    rodFn(s, "rust", 14400657, [0, -0.18, 0], [0, -0.22, 0], 0.128, 12);
    rodFn(s, "metal", SERVICES_METAL_TINT, [0, -0.22, 0], [0, -0.361, 0], 0.029, 8);
    handwheelFn(s, 0, -0.35, 0, 0.196).rotation.x = SERVICES_HALF_PI;
  }
  for (const e of [-6.73, 3.11])
    for (const s of [0, 0.072]) ringFn(steamGroup, 0, 0, e + s, 0.089, 0.009, "paint", 10642232, 16);
  const labelPlate = addServicesGroup(steamGroup, -0.012, -0.232, 3.08, 0.24);
  boxFn(labelPlate, "rust", SERVICES_RUST_TINT, 0, 0, 0, 0.224, 0.077, 0.005);
  labelFn(labelPlate, servicesLabelStrip(5), 0, 0, 0.0036, 0.222, 0.075);
  for (const e of [-1, 1])
    rodFn(labelPlate, "metal", SERVICES_METAL_TINT, [e * 0.08, 0.034, 0], [e * 0.036, 0.177, 0], 0.0025, 4);
}
const RADIATOR_PROFILE_ROWS = [
    [0, 0.2365, 0, 0.143, 0.0285],
    [0.0365, 0.2358, 0.0174, 0.1415, 0.0283],
    [0.0634, 0.2307, 0.0318, 0.1367, 0.0272],
    [0.0817, 0.2196, 0.0411, 0.1281, 0.0257],
    [0.0941, 0.2049, 0.0467, 0.1152, 0.0247],
    [0.1011, 0.1852, 0.0494, 0.0978, 0.0237],
    [0.1031, 0.1593, 0.0502, 0.0817, 0.0224],
    [0.1033, 0.0921, 0.0506, 0.0602, 0.0217],
    [0.1033, 0, 0.0506, 0, 0.0214],
  ],
  RADIATOR_TUBE_SECTION = [
    [0, -1],
    [-0.765, -0.828],
    [-1, -0.18],
    [-0.971, 0.462],
    [-0.801, 0.812],
    [-0.457, 0.957],
    [0, 1],
    [0.457, 0.957],
    [0.801, 0.812],
    [0.971, 0.462],
    [1, -0.18],
    [0.765, -0.828],
  ],
  radiatorVec3 = (r, o, t) => new Vector3(r, o, t),
  radiatorAverageDirection = (r, o, t) =>
    o.clone().sub(r).normalize().add(t.clone().sub(o).normalize()).normalize();
function buildRadiatorSectionFactory() {
  const mirrorRow = ([M, z, v, A, j]) => [-M, z, -v, A, j],
    halfRows = RADIATOR_PROFILE_ROWS.slice(1).reverse().map(mirrorRow).concat(RADIATOR_PROFILE_ROWS),
    bottomRows = [8, 7, 5, 4, 2]
      .map((M) => mirrorRow(RADIATOR_PROFILE_ROWS[M]))
      .concat(RADIATOR_PROFILE_ROWS),
    fullRows = [
      ...halfRows.slice(0, -1),
      ...bottomRows
        .slice(1)
        .reverse()
        .map(([M, z, v, A, j]) => [M, -z, v, -A, j]),
    ],
    rowCount = fullRows.length,
    ringCount = RADIATOR_TUBE_SECTION.length,
    gridPoints = fullRows.map(([M, z, v, A, j]) =>
      RADIATOR_TUBE_SECTION.map(([S, D]) =>
        radiatorVec3(S * j, 0.5 * (z + A + D * (z - A)), 0.5 * (M + v + D * (M - v))),
      ),
    ),
    gridPoint = (M, z) => gridPoints[(z + rowCount) % rowCount][(M + ringCount) % ringCount];
  function vertexNormal(M, z) {
    const v = radiatorAverageDirection(gridPoint(M, z - 1), gridPoint(M, z), gridPoint(M, z + 1)),
      A = radiatorAverageDirection(gridPoint(M - 1, z), gridPoint(M, z), gridPoint(M + 1, z));
    return v.cross(A).normalize();
  }
  const posArray = [],
    normArray = [],
    indexArray = [],
    vertexRecords = [],
    pushVertex = (M, z, v, A, j, S) => {
      posArray.push(M.x, M.y, M.z);
      normArray.push(z.x, z.y, z.z);
      vertexRecords.push([v, A, j, S]);
    },
    pushQuad = (M, z) => indexArray.push(M, M + z, M + 1, M + 1, M + z, M + z + 1);
  let accumLen = 0;
  for (let M = 0; M <= rowCount; M++) {
    const z = [0];
    for (let v = 1; v <= ringCount; v++) z.push(z[v - 1] + gridPoint(v - 1, M).distanceTo(gridPoint(v, M)));
    if (M)
      accumLen +=
        gridPoint(6, M - 1).distanceTo(gridPoint(6, M)) * 0.88 +
        gridPoint(0, M - 1).distanceTo(gridPoint(0, M)) * 0.12;
    for (let v = 0; v <= ringCount; v++) {
      const A = gridPoint(v, M),
        j = vertexNormal(v, M),
        P =
          (1 - (1 - RADIATOR_TUBE_SECTION[v % ringCount][1]) * 0.245) *
          (1 - 0.18 * Math.max(0, -A.z / 0.102)),
        L = Math.max(0, -A.y - 0.086) * 2.1;
      if (v < ringCount && M < rowCount) pushQuad(vertexRecords.length, ringCount + 1);
      pushVertex(A, j, z[v] - z[6], accumLen, P, L);
    }
  }
  const baseRowStart = RADIATOR_PROFILE_ROWS.length - 1,
    topRowEnd = halfRows.length + 4;
  for (let M = baseRowStart; M <= topRowEnd; M++) {
    const z = gridPoint(6, M),
      v = vertexNormal(6, M),
      [, A, j, S] = vertexRecords[M * (ringCount + 1) + 6];
    for (let D = -1; D <= 1; D++) {
      const P = z.clone().addScaledVector(v, D ? 9e-5 : 82e-5);
      P.x += D * 0.00113;
      const L = radiatorVec3(D * 0.41, v.y, v.z).normalize();
      if (D < 1 && M < topRowEnd) pushQuad(vertexRecords.length, 3);
      pushVertex(P, L, P.x, A, j * (D ? 0.82 : 1.04), S);
    }
  }
  const posAttr = new Float32BufferAttribute(posArray, 3),
    normAttr = new Float32BufferAttribute(normArray, 3),
    indexAttr = new Uint16BufferAttribute(indexArray, 1);
  return (M, z, v) => {
    const A = new BufferGeometry(),
      j = [],
      S = [],
      D = (M() - 0.5) * 0.212,
      P = M() < 0.5 ? 1 : -1,
      L = Math.cos(D),
      T = Math.sin(D),
      X = 0.73 + M() * 0.56,
      q = M() * 0.053,
      Y = 0.925 + M() * 0.092;
    for (let V = 0; V < vertexRecords.length; V++) {
      const [I, C, $, B] = vertexRecords[V],
        Z = posArray[V * 3 + 1],
        E = posArray[V * 3 + 2],
        F = normArray[V * 3],
        N = z * F > 0 ? Math.abs(F) : 0,
        W = v * (0.39 + 0.61 * N) * (0.58 + 0.42 * Math.cos(Z * 25 - E * 22)),
        R = Math.max(0, normArray[V * 3 + 1]) ** 4,
        G = Y * ($ + (1 - $) * N * 0.69) * (1 - 0.064 * R),
        _ = Math.min(0.67, B * X + W);
      S.push(G * (1 - _ * 0.63), G * (1 - q * 0.35 - _ * 0.83), G * (1 - q - _ * 0.94));
      j.push(P * I * L - C * T, C * L + P * I * T);
    }
    A.setAttribute("position", posAttr);
    A.setAttribute("normal", normAttr);
    A.setAttribute("uv", new Float32BufferAttribute(j, 2));
    A.setAttribute("color", new Float32BufferAttribute(S, 3));
    A.setIndex(indexAttr);
    return A;
  };
}
function buildRingStackGeometry(ringSpecs, segmentCount = 12, lobeDepth = 0) {
  const positions = [],
    uvs = [],
    normals = [],
    colors = [],
    indices = [],
    ringPoints = ringSpecs.map(([c, i, p = i, b = 0]) =>
      Array.from(
        {
          length: segmentCount,
        },
        (h, m) => {
          const w = (2 * SERVICES_PI * m) / segmentCount,
            g = lobeDepth ? 1 - lobeDepth * (1 - Math.cos(w * 8)) * 0.5 : 1;
          return radiatorVec3(i * g * Math.sin(w), c, b + p * g * Math.cos(w));
        },
      ),
    ),
    ringPoint = (c, i) => ringPoints[i][(c + segmentCount) % segmentCount];
  let vDistance = 0;
  for (let c = 0; c < ringPoints.length; c++) {
    if (c) vDistance += ringPoint(0, c).distanceTo(ringPoint(0, c - 1));
    const i = ringSpecs[c][4] ?? 1;
    let p = 0;
    for (let b = 0; b <= segmentCount; b++) {
      const h = ringPoint(b, c),
        m = radiatorAverageDirection(ringPoint(b - 1, c), h, ringPoint(b + 1, c));
      let w;
      if (c === 0)
        w = ringPoint(b, c + 1)
          .clone()
          .sub(h);
      else {
        if (c === ringPoints.length - 1) w = h.clone().sub(ringPoint(b, c - 1));
        else w = radiatorAverageDirection(ringPoint(b, c - 1), h, ringPoint(b, c + 1));
      }
      const g = m.cross(w).normalize();
      if (b) p += ringPoint(b - 1, c).distanceTo(h);
      const baseIndex = positions.length / 3,
        nextRingIndex = baseIndex + segmentCount + 1;
      if (c + 1 < ringPoints.length && b < segmentCount)
        indices.push(
          baseIndex,
          baseIndex + 1,
          nextRingIndex,
          baseIndex + 1,
          nextRingIndex + 1,
          nextRingIndex,
        );
      positions.push(h.x, h.y, h.z);
      uvs.push(p, vDistance);
      normals.push(g.x, g.y, g.z);
      colors.push(i, i, i);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}
function buildRadiatorMaterialKit(ctx, tint, seed) {
  const rand = ctx.rng(seed),
    enamelMat = ctx.mat("castEnamel", tint, {
      size: 0.66,
      repeat: true,
      map: "/surface/castEnamel.webp",
      normalMap: "/surface/castEnamel-n.webp",
      roughness: 0.48,
      metalness: 0.06,
      bump: 0.47,
    }),
    rawIronMat = ctx.mat("iron", 7824465, {
      size: 0.274,
      roughness: 0.65,
      metalness: 0.49,
      bump: 0.38,
    }),
    bronzeMat = ctx.mat("iron", 14200171, {
      size: 0.243,
      roughness: 0.49,
      metalness: 0.59,
      bump: 0.33,
    }),
    patinaMat = ctx.mat("iron", 7897460, {
      size: 0.213,
      roughness: 0.65,
      metalness: 0.35,
      bump: 0.39,
    }),
    scaleRustMat = ctx.mat("rust", 13020557, {
      size: 0.294,
      roughness: 0.84,
      metalness: 0.21,
      bump: 0.55,
    }),
    sealMat = ctx.mat("matte", 3156513);
  function randomizeUV(i) {
    i.userData.uvOffset = [rand() * 0.66, rand() * 0.66];
    return i;
  }
  function addTurnedPart(i, p, b, h, m, w, g, y = 0, M = 0) {
    const z = randomizeUV(addServicesMesh(i, buildRingStackGeometry(w, g, M), p, b, h, m));
    z.rotation.z = -y * SERVICES_HALF_PI;
    return z;
  }
  function addBoss(i, p, b, h, m, w = 12) {
    const g = ctx.rod(i, "iron", 16777215, b, h, m, w);
    g.material = p;
    if (m < 0.013 || Math.hypot(b[0] - h[0], b[1] - h[1], b[2] - h[2]) < 0.009) g.userData.noBake = true;
    return randomizeUV(g);
  }
  return {
    random: rand,
    enamel: enamelMat,
    raw: rawIronMat,
    bronze: bronzeMat,
    patina: patinaMat,
    scale: scaleRustMat,
    seal: sealMat,
    turnedPart: addTurnedPart,
    boss: addBoss,
    offset: randomizeUV,
    ...ctx,
  };
}
function addRadiatorFeet(section, kit, sectionX) {
  const {
    enamel: enamelMat,
    scale: scaleMat,
    raw: rawMat,
    boss: bossFn,
    turnedPart: turnedPartFn,
    box: boxFn,
  } = kit;
  for (const side of [-1, 1]) {
    turnedPartFn(
      section,
      enamelMat,
      sectionX,
      0,
      0,
      [
        [-0.356, 0.026, 0.023, side * 0.071, 0.32],
        [-0.348, 0.027, 0.023, side * 0.071, 0.55],
        [-0.337, 0.018, 0.016, side * 0.069, 0.66],
        [-0.281, 0.015, 0.013, side * 0.061, 0.67],
        [-0.248, 0.021, 0.022, side * 0.051, 0.52],
        [-0.212, 0.024, 0.036, side * 0.049, 0.39],
        [-0.191, 0.021, 0.032, side * 0.052, 0.33],
      ],
      10,
    );
    bossFn(section, scaleMat, [sectionX, -0.361, side * 0.071], [sectionX, -0.353, side * 0.071], 0.028, 10);
  }
  boxFn(section, "rust", 12035469, sectionX, 0.136, -0.312, 0.064, 0.126, 0.024);
  boxFn(section, "iron", 9339753, sectionX, 0.15, -0.191, 0.038, 0.013, 0.234);
  bossFn(section, rawMat, [sectionX, 0.098, -0.311], [sectionX, 0.098, -0.289], 0.012, 6);
  bossFn(section, scaleMat, [sectionX, 0.171, -0.104], [sectionX, 0.171, -0.065], 0.015, 8);
}
function addRadiatorTieRods(section, kit, sectionWidth, hasSplitRod) {
  const { boss: bossFn, turnedPart: turnedPartFn, raw: rawMat, scale: scaleMat, seal: sealMat } = kit,
    splitX = -sectionWidth * 0.5 + 6 * 0.064;
  for (const side of [-1, 1]) {
    const rodY = side * 0.184,
      rodSpans = hasSplitRod
        ? [
            [-sectionWidth * 0.5, splitX],
            [splitX + 0.128, sectionWidth * 0.5],
          ]
        : [[-sectionWidth * 0.5, sectionWidth * 0.5]];
    for (const [i, p] of rodSpans)
      bossFn(section, rawMat, [i - 0.004, rodY, 0], [p + 0.004, rodY, 0], 0.0354);
    if (hasSplitRod)
      for (const i of [-1, 1]) {
        const p = i > 0 ? splitX : splitX + 0.128;
        turnedPartFn(
          section,
          scaleMat,
          p,
          rodY,
          0,
          [
            [-0.011, 0.036],
            [-0.008, 0.042],
            [0.002, 0.042],
            [0.005, 0.034],
            [0.018, 0.034],
            [0.02, 0.024],
            [0.009, 0.024],
          ],
          14,
          i,
        );
        bossFn(section, sealMat, [p, rodY, 0], [p + i * 0.009, rodY, 0], 0.025);
        for (let b = 0; b < 3; b++) {
          const h = i * (0.006 + b * 0.004);
          bossFn(section, rawMat, [p + h, rodY, 0], [p + h + 0.0014 * i, rodY, 0], 0.035);
        }
      }
  }
  if (hasSplitRod)
    bossFn(section, scaleMat, [splitX - 0.051, -0.052, -0.084], [splitX + 0.187, -0.052, -0.084], 0.011, 8);
}
function addRadiatorVentFitting(group, kit, isSimple) {
  const {
      boss: bossFn,
      turnedPart: turnedPartFn,
      bronze: bronzeMat,
      raw: rawMat,
      scale: scaleMat,
      patina: patinaMat,
    } = kit,
    fittingX = 0.096;
  bossFn(group, patinaMat, [fittingX, 0.025, 0], [fittingX, 0.036, 0], 0.018, 6);
  bossFn(group, bronzeMat, [fittingX, 0.036, 0], [fittingX, 0.057, 0], 0.009, 10);
  bossFn(group, rawMat, [fittingX, 0.036, 0], [fittingX, 0.041, 0], 0.013, 8);
  if (isSimple) {
    bossFn(group, scaleMat, [fittingX, 0.055, 0], [fittingX, 0.068, 0], 0.007, 4);
    return;
  }
  const gaugeMat = kit.mat("iron", 5784376, {
    size: 0.215,
    roughness: 0.43,
    metalness: 0.09,
    bump: 0.22,
  });
  turnedPartFn(
    group,
    gaugeMat,
    fittingX,
    0,
    0,
    [
      [0.048, 0.009],
      [0.051, 0.019],
      [0.054, 0.031],
      [0.058, 0.034],
      [0.082, 0.036],
      [0.087, 0.034],
      [0.089, 0.027],
      [0.09, 0.014],
    ],
    24,
    0,
    0.115,
  );
  bossFn(group, rawMat, [fittingX, 0.088, 0], [fittingX, 0.091, 0], 0.015, 16);
  bossFn(group, bronzeMat, [fittingX, 0.09, 0], [fittingX, 0.093, 0], 0.008);
  kit.box(group, "matte", 3615265, fittingX, 0.0932, 0, 0.013, 7e-4, 0.0018, 0.49).userData.noBake = true;
}
function addRadiatorEndFittings(section, kit, sectionWidth, side, isSimpleFitting) {
  const {
      boss: bossFn,
      turnedPart: turnedPartFn,
      raw: rawMat,
      patina: patinaMat,
      bronze: bronzeMat,
      scale: scaleMat,
      seal: sealMat,
      enamel: enamelMat,
    } = kit,
    endX = sectionWidth * side * 0.5,
    pipeY = 0.184 * side,
    pipeX = endX + 0.096 * side;
  for (const capX of [-0.184, 0.184]) {
    turnedPartFn(
      section,
      enamelMat,
      endX,
      capX,
      0,
      [
        [-0.014, 0.042],
        [-0.009, 0.044],
        [0.002, 0.044],
        [0.006, 0.042],
        [0.008, 0.038],
      ],
      16,
      side,
    );
    bossFn(section, sealMat, [endX + side * 0.006, capX, 0], [endX + side * 0.011, capX, 0], 0.039, 14);
  }
  const valveGroup = addServicesGroup(section, endX, -pipeY, 0, side > 0 ? 0 : SERVICES_PI);
  bossFn(valveGroup, scaleMat, [0.01, 0, 0], [0.016, 0, 0], 0.041, 16);
  bossFn(valveGroup, rawMat, [0.015, 0, 0], [0.028, 0, 0], 0.037, 6);
  bossFn(valveGroup, patinaMat, [0.028, 0, 0], [0.032, 0, 0], 0.026, 12);
  if (side < 0) {
    bossFn(valveGroup, bronzeMat, [0.032, 0, 0], [0.043, 0, 0], 0.011, 6);
    bossFn(valveGroup, rawMat, [0.043, 0, 0], [0.05, 0, 0], 0.006, 4);
    bossFn(valveGroup, patinaMat, [0.037, 0, 0.004], [0.037, 0, 0.016], 0.004, 6);
  } else bossFn(valveGroup, scaleMat, [0.031, 0, 0], [0.033, 0, 0], 0.012, 6);
  const fittingGroup = addServicesGroup(section, endX, pipeY, 0, side > 0 ? 0 : SERVICES_PI);
  bossFn(fittingGroup, bronzeMat, [0.01, 0, 0], [0.026, 0, 0], 0.035, 6);
  bossFn(fittingGroup, patinaMat, [0.025, 0, 0], [0.029, 0, 0], 0.029);
  bossFn(fittingGroup, rawMat, [0.028, 0, 0], [0.047, 0, 0], 0.023);
  bossFn(fittingGroup, bronzeMat, [0.035, 0, 0], [0.054, 0, 0], 0.031, 6);
  bossFn(fittingGroup, patinaMat, [0.053, 0, 0], [0.059, 0, 0], 0.026);
  bossFn(fittingGroup, bronzeMat, [0.058, 0, 0], [0.091, 0, 0], 0.016);
  turnedPartFn(
    fittingGroup,
    side > 0 ? bronzeMat : patinaMat,
    0.096,
    0,
    0,
    [
      [-0.037, 0.018],
      [-0.028, 0.018],
      [-0.024, 0.022],
      [-0.012, 0.025],
      [0.009, 0.025],
      [0.018, 0.022],
      [0.021, 0.017],
      [0.026, 0.016],
    ],
    12,
  );
  if (side > 0) addRadiatorVentFitting(fittingGroup, kit, isSimpleFitting);
  else {
    bossFn(fittingGroup, rawMat, [0.096, 0.023, 0], [0.096, 0.034, 0], 0.021, 6);
    bossFn(fittingGroup, scaleMat, [0.096, 0.034, 0], [0.096, 0.037, 0], 0.014);
    kit.box(fittingGroup, "matte", 3156513, 0.096, 0.037, 0, 0.019, 8e-4, 0.003, 0.43).userData.noBake = true;
  }
  const [floorPipeY, floorPipeZ] = RADIATOR_FLOOR_PIPE_OFFSETS[side > 0 ? 0 : 1],
    dropY = floorPipeY - 0.361;
  bossFn(section, rawMat, [pipeX, pipeY - 0.046, 0], [pipeX, pipeY - 0.029, 0], 0.024, 6);
  bossFn(section, patinaMat, [pipeX, pipeY - 0.05, 0], [pipeX, pipeY - 0.045, 0], 0.021);
  bossFn(section, side > 0 ? rawMat : scaleMat, [pipeX, pipeY - 0.05, 0], [pipeX, dropY + 0.026, 0], 0.0145);
  const dropPipe = kit.pipe(
    section,
    [
      [pipeX, dropY + 0.026, 0],
      [pipeX, dropY + 0.013, -0.0034],
      [pipeX, dropY + 0.0034, -0.013],
      [pipeX, dropY, -0.026],
    ],
    0.0145,
    7,
    8,
    "rust",
    SERVICES_RUST_TINT,
  );
  dropPipe.material = scaleMat;
  bossFn(section, scaleMat, [pipeX, dropY, -0.025], [pipeX, dropY, floorPipeZ], 0.0145, 9);
  bossFn(section, rawMat, [pipeX - 0.026, dropY, floorPipeZ], [pipeX + 0.026, dropY, floorPipeZ], 0.0235, 10);
}
const RADIATOR_FLOOR_PIPE_OFFSETS = [
  [0.125, -0.178],
  [0.086, -0.132],
];
function addRadiatorFloorPipes(group, kit) {
  const { boss: bossFn, raw: rawMat, scale: scaleMat, seal: sealMat, box: boxFn } = kit;
  for (const [pipeStartX, pipeEndX] of [
    [-14.28, -7.16],
    [7.18, 14.31],
  ]) {
    const n = pipeStartX < 0 ? pipeEndX : pipeStartX,
      e = pipeStartX < 0 ? 1 : -1;
    for (const [s, c] of RADIATOR_FLOOR_PIPE_OFFSETS) {
      bossFn(group, rawMat, [pipeStartX, s, c], [pipeEndX, s, c], 0.019, 10);
      bossFn(group, scaleMat, [n - 0.064 * e, s, c], [n + 0.003 * e, s, c], 0.029);
      bossFn(group, rawMat, [n - 0.008 * e, s, c], [n + 0.004 * e, s, c], 0.031);
      bossFn(group, sealMat, [n, s, c], [n + 0.005 * e, s, c], 0.017, 10);
    }
    for (let s = Math.ceil(pipeStartX); s < pipeEndX; s += 2) {
      boxFn(group, "rust", SERVICES_RUST_TINT, s, 0.105, -0.315, 0.039, 0.102, 0.018);
      for (const [c, i] of RADIATOR_FLOOR_PIPE_OFFSETS) {
        bossFn(group, scaleMat, [s - 0.014, c, i], [s + 0.014, c, i], 0.024, 10);
        bossFn(group, rawMat, [s, c, i - 0.017], [s, c, -0.311], 0.007, 6);
      }
    }
  }
}
function buildHotWaterRadiators(parent, ctx) {
  const { rod: rodFn, box: boxFn, dial: dialFn, handwheel: handwheelFn, sign: labelFn, block: blockFn } = ctx,
    hotWaterGroup = addServicesGroup(parent, -14.176, 0, 0, SERVICES_HALF_PI);
  hotWaterGroup.name = "Hot water";
  addRadiatorFloorPipes(hotWaterGroup, buildRadiatorMaterialKit(ctx, 16777215, 5768));
  const sectionGeoFactory = buildRadiatorSectionFactory(),
    crossPieceGeo = buildRingStackGeometry(
      [
        [-0.153, 0.023, 0.028, 0, 0.32],
        [-0.134, 0.019, 0.022, 0, 0.44],
        [-0.11, 0.015, 0.019, 0, 0.59],
        [0.11, 0.015, 0.019, 0, 0.61],
        [0.134, 0.019, 0.022, 0, 0.5],
        [0.153, 0.023, 0.028, 0, 0.32],
      ],
      8,
    );
  let sectionCount = 0;
  for (const [c, i, p, b] of [
    [-12.25, 19, 16118503, false],
    [12.25, 24, 16774888, false],
    [8.65, 21, 14411740, true],
  ]) {
    const h = addServicesGroup(hotWaterGroup, c, 0.361, 0);
    h.name = "Cast iron radiator";
    const m = buildRadiatorMaterialKit(ctx, p, 52771 + i),
      w = i * 0.064;
    if (c === 12.25) addRadiatorDrape(h, ctx);
    blockFn(-14.195, -c, 0.278, w + 0.18);
    for (let g = 0; g < i; g++) {
      if (b && (g === 6 || g === 7)) continue;
      const y = g * 0.064 - w / 2 + 0.032,
        M = g === 0 || (b && g === 8) ? -1 : g === i - 1 || (b && g === 5) ? 1 : 0,
        z = b && (g === 5 || g === 8),
        v = z ? 0.51 : 0.024 + m.random() ** 3 * 0.114,
        A = addServicesMesh(h, sectionGeoFactory(m.random, M, v), m.enamel, y, 0, 0),
        j = (sectionCount++ * 19) % 64,
        S = (j % 8) + 0.5 + 0.31 * (m.random() - 0.5),
        D = Math.floor(j / 8) + 0.5 + 0.31 * (m.random() - 0.5);
      A.userData.uvOffset = [(S * 0.66) / 8, (D * 0.66) / 8];
      A.name = "Three-column section";
      m.offset(addServicesMesh(h, crossPieceGeo, z ? m.raw : m.enamel, y, 0, 0));
      if (g === 1 || g === i - 2) addRadiatorFeet(h, m, y);
    }
    addRadiatorTieRods(h, m, w, b);
    for (const g of [-1, 1]) addRadiatorEndFittings(h, m, w, g, b);
  }
  for (const c of [-10.5, 10.5]) {
    blockFn(-14.195, -c, 0.3, 0.34);
    const i = addServicesGroup(hotWaterGroup, c, 0, 0);
    for (const p of [-1, 1]) {
      const b = p < 0 ? 0.034 : 0.024,
        h = p === 1 ? -0.096 : -0.043;
      rodFn(i, "iron", p < 0 ? 13089179 : 10188632, [0.089 * p, 0.103, h], [0.089 * p, 4.65, h], b, 12);
      for (const m of [0.29, 1.26, 3.34, 4.22]) {
        rodFn(
          i,
          "rust",
          SERVICES_RUST_TINT,
          [0.089 * p, m - 0.035, h],
          [0.089 * p, m + 0.035, h],
          b * 1.4,
          10,
        );
        boxFn(i, "iron", 6446677, 0.089 * p, m, -0.145, 0.048, 0.045, 0.147);
      }
    }
    rodFn(i, "rust", 15781293, [-0.089, 0.708, -0.043], [-0.089, 0.852, -0.043], 0.065, 10);
    rodFn(i, "metal", SERVICES_METAL_TINT, [-0.089, 0.782, -0.036], [-0.089, 0.782, 0.099], 0.023, 8);
    handwheelFn(i, -0.089, 0.782, 0.102, 0.107);
    if (c < 0) {
      rodFn(i, "rust", SERVICES_RUST_TINT, [-0.089, 1.635, -0.043], [-0.089, 1.635, 0.069], 0.025);
      dialFn(i, -0.089, 1.635, 0.099).rotation.z = 0.055;
      boxFn(i, "iron", 8485219, 0, 1.076, 0.023, 0.278, 0.091, 0.012);
      labelFn(i, servicesLabelStrip(4), 0, 1.076, 0.03, 0.275, 0.09);
      for (const p of [-1, 1])
        rodFn(i, "rust", SERVICES_RUST_TINT, [p * 0.096, 1.076, -0.086], [p * 0.096, 1.076, 0.023], 0.011, 6);
    }
  }
}
function addSaggingCableRun(
  kit,
  parent,
  startPoint,
  endPoint,
  sagDepth,
  cableRadius = 0.012,
  cableColor = SERVICES_DARK_CABLE_COLOR,
  tubeSegments = 19,
  lateralSway = 0,
) {
  const waypoints = [startPoint];
  for (const alongT of [0.2, 0.45, 0.69, 0.88]) {
    const sagFactor = 4 * alongT * (1 - alongT);
    waypoints.push([
      startPoint[0] + (endPoint[0] - startPoint[0]) * alongT + sagFactor * lateralSway,
      startPoint[1] + (endPoint[1] - startPoint[1]) * alongT - sagFactor * sagDepth,
      startPoint[2] + (endPoint[2] - startPoint[2]) * alongT + sagFactor * 0.028,
    ]);
  }
  waypoints.push(endPoint);
  return kit.pipe(parent, waypoints, cableRadius, tubeSegments, 5, "matte", cableColor);
}
function buildCableTrays(parent, kit) {
  const { rod: rodFn, box: boxFn, pipe: pipeFn, ring: ringFn } = kit,
    trayGroup = addServicesGroup(parent, 0, 0, 0);
  trayGroup.name = "Cable trays";
  for (let a = 0; a < 4; a++) {
    const n = 5.403 - (a % 2) * 0.094,
      e = 3.216 + 0.093 * Math.floor(a / 2);
    rodFn(
      trayGroup,
      a === 2 ? "rust" : "iron",
      a === 0 ? 11246976 : 10328208,
      [n, e, -17.51],
      [n, e, 8.35],
      a < 2 ? 0.031 : 0.023,
      10,
    );
    for (const s of [-8.41, -2.14, 3.06, 8.35])
      rodFn(
        trayGroup,
        "rust",
        SERVICES_RUST_TINT,
        [n, e, s - 0.063],
        [n, e, s + 0.04],
        a < 2 ? 0.045 : 0.037,
        10,
      );
  }
  for (const a of [-15, -12, -9, -7, -4.43, -2.08, 0.54, 3.39, 5.65, 7.36, 8.32]) {
    boxFn(trayGroup, "rust", SERVICES_RUST_TINT, 5.362, 3.166, a, 0.293, 0.036, 0.052);
    rodFn(trayGroup, "iron", 8484199, [5.481, 2.95, a], [5.252, 3.165, a], 0.013, 6);
    boxFn(trayGroup, "iron", 8681828, 5.481, 3.093, a, 0.043, 0.388, 0.058);
  }
  for (const a of [-7, -3.5, 0, 3.5, 7]) {
    const n = addServicesGroup(trayGroup, 1.35, 4.206, a);
    boxFn(n, "iron", 9738378, -0.273, 0, 0, 0.117, 0.222, 0.312);
    boxFn(n, "rust", SERVICES_RUST_TINT, -0.334, 0, 0, 0.016, 0.239, 0.329);
    for (const e of [-1, 1])
      rodFn(n, "metal", SERVICES_METAL_TINT, [-0.296, 0, 0.145 * e], [-0.296, 0, 0.213 * e], 0.039, 6);
    if (a < 7) {
      const e = a === -3.5 ? 0.71 : a === 3.5 ? 0.485 : 0.25;
      for (let s = 0; s < (a === -7 ? 1 : 3); s++) {
        const c = 1.054 - s * 0.021;
        addSaggingCableRun(
          kit,
          trayGroup,
          [c, 4.201, a + 0.183],
          [c, 4.201, a + 3.317],
          s === 2 ? e + 0.58 : e + s * 0.046,
          s === 0 ? 0.016 : 0.011,
          s === 1 ? 7692356 : SERVICES_DARK_CABLE_COLOR,
          23,
          s * 0.036,
        );
      }
    }
    if (a === 0 || a === -7) {
      addSaggingCableRun(
        kit,
        trayGroup,
        [1.55, 4.208, a - 0.193],
        [5.28, 3.33, a - 0.43],
        0.339,
        0.016,
        SERVICES_DARK_CABLE_COLOR,
        19,
      );
      addSaggingCableRun(
        kit,
        trayGroup,
        [1.55, 4.18, a - 0.193],
        [5.28, 3.29, a - 0.48],
        0.415,
        0.011,
        SERVICES_DARK_IRON_TINT,
        19,
      );
    }
  }
  const droopGroup = addServicesGroup(trayGroup, 5.446, 3.226, 4.083, -SERVICES_HALF_PI);
  pipeFn(
    droopGroup,
    [
      [0, 0, 0],
      [0.028, -0.416, 0.052],
      [0.051, -1.114, 0.193],
      [0.302, -1.39, 0.247],
      [0.545, -1.22, 0.19],
      [0.62, -0.896, 0.155],
      [0.646, -0.246, 0.063],
      [0.702, 0, 0],
    ],
    0.016,
    28,
  );
  pipeFn(
    droopGroup,
    [
      [0.016, 0, 0],
      [0.055, -0.49, 0.032],
      [0.196, -0.98, 0.135],
      [0.207, -1.11, 0.168],
      [0.122, -1.36, 0.282],
    ],
    0.012,
    17,
  );
}
function buildFuseCupboard(parent, kit) {
  const { rod: rodFn, box: boxFn, sign: labelFn, pipe: pipeFn, block: blockFn, rng: rngFn } = kit,
    rand = rngFn(7348),
    cupboardGroup = addServicesGroup(parent, 5.5, 1.516, 8.981, -SERVICES_HALF_PI);
  cupboardGroup.name = "Fuse cupboard";
  blockFn(5.36, 8.981, 0.294, 0.837);
  boxFn(cupboardGroup, "rust", 15254945, 0, 0, 0.044, 0.795, 1.197, 0.088);
  boxFn(cupboardGroup, "iron", 6120542, 0, 0, 0.083, 0.731, 1.138, 0.056);
  for (const b of [-1, 1]) {
    boxFn(cupboardGroup, "iron", SERVICES_PANEL_IRON_TINT, 0.391 * b, 0, 0.16, 0.026, 1.203, 0.239);
    boxFn(cupboardGroup, "iron", 12038030, 0, b * 0.585, 0.167, 0.787, 0.038, 0.213);
    boxFn(cupboardGroup, "rust", 13283216, 0.378 * b, 0, 0.27, 0.057, 1.187, 0.018);
    boxFn(cupboardGroup, "iron", 7304041, 0, b * 0.569, 0.27, 0.698, 0.04, 0.019);
    boxFn(cupboardGroup, "iron", 12038300, b * 0.339, 0, 0.137, 0.031, 1.085, 0.06);
  }
  for (const [b, h] of [-0.24, -0.064, 0.053, 0.213].entries()) {
    const m = b < 2 ? 0.031 : 0.018;
    rodFn(cupboardGroup, "iron", b === 2 ? 10979941 : 12761499, [h, 0.574, 0.117], [h, 1.686, 0.117], m, 10);
    for (const g of [0.619, 1.014, 1.571])
      rodFn(
        cupboardGroup,
        "rust",
        SERVICES_RUST_TINT,
        [h, g - 0.029, 0.117],
        [h, g + 0.03, 0.117],
        m + 0.011,
        10,
      );
    const w = addServicesGroup(cupboardGroup, h, 0.563, 0.141);
    for (let g = 0; g < 4; g++) {
      const y = (g - 1.5) * 0.014,
        z = (h > 0 ? 0.307 : -0.308) - h + y;
      pipeFn(
        w,
        [
          [y, 0.031, 0],
          [y, -0.057, 0],
          [y * 2, -0.067 - 0.018 * g, 0.033],
          [z, -0.122 - 0.012 * g, 0.022],
          [z, -0.16 - 0.028 * g, 0.014],
          [z + y * 0.6, -0.291, 0.021],
        ],
        0.005,
        11,
        5,
        "plastic",
        SERVICES_WIRE_COLORS[(g + b) % 5],
      );
    }
  }
  for (const b of [-0.341, 0.341]) {
    rodFn(cupboardGroup, "iron", 6378819, [b, -0.59, 0.131], [b, -1.132, 0.131], 0.027, 8);
    rodFn(cupboardGroup, "metal", 7627335, [b, -0.663, 0.131], [b, -0.582, 0.131], 0.041, 6);
    boxFn(cupboardGroup, "rust", SERVICES_RUST_TINT, b, -0.906, 0.07, 0.092, 0.032, 0.17);
  }
  for (const [b, h] of [0.282, 0.022, -0.235].entries()) {
    boxFn(cupboardGroup, "iron", 11909284, 0, h, 0.151, 0.669, 0.094, 0.063);
    for (const m of [-1, 1]) {
      boxFn(cupboardGroup, "metal", 6774870, 0, h + 0.045 * m, 0.18, 0.662, 0.01, 0.025);
      rodFn(
        cupboardGroup,
        "metal",
        SERVICES_METAL_TINT,
        [m * 0.304, h, 0.174],
        [m * 0.304, h, 0.191],
        0.014,
        6,
      );
    }
    for (let m = 0; m < 6; m++) {
      const w = (m - 2.5) * 0.091,
        g = addServicesGroup(cupboardGroup, w, h, 0.177),
        y = (m === 2 && b === 1) || (m === 4 && b === 2),
        M = y || (m === 3 && b === 1) || m + b === 0,
        z = M ? 8221787 : [12959654, 12498581, 12627342, 11772809][(m + 2 * b) % 4];
      boxFn(g, "plastic", z, 0, 0, 0, 0.081, 0.109, 0.054);
      rodFn(g, "iron", 5194808, [0, 0, 0.018], [0, 0, 0.04], 0.035, 12);
      if (M) {
        rodFn(g, "matte", 2169877, [0, 0, 0.038], [0, 0, 0.042], 0.027, 10);
        rodFn(g, "metal", SERVICES_METAL_TINT, [0, 0, 0.04], [0, 0, 0.047], 0.012, 8);
      } else {
        rodFn(g, "plastic", z, [0, 0, 0.036], [0, 0, 0.068], 0.031, 10);
        rodFn(g, "plastic", 13747363, [0, 0, 0.065], [0, 0, 0.074], 0.025, 10);
        rodFn(g, "metal", 6773317, [0, 0, 0.072], [0, 0, 0.076], 0.014, 9);
        rodFn(g, "gloss", m % 3 ? 8935224 : 10266770, [0, 0, 0.073], [0, 0, 0.077], 0.008, 8);
      }
      for (const v of [-1, 1]) {
        const A = y && v < 0,
          j = rand() * 0.035 - 0.017,
          S = A ? 0.32 + rand() * 0.14 : 0.126,
          D = [A ? 0.062 : j, v * S, A ? 0.202 : -0.043];
        pipeFn(
          g,
          [
            [0, v * 0.04, 0.008],
            [j, v * 0.077, 0.026],
            [0.008, v * 0.098, 0.034],
            [j + (A ? -0.031 : 0), v * S * 0.882, A ? 0.165 : -0.019],
            D,
          ],
          0.0054,
          9,
          5,
          "plastic",
          SERVICES_WIRE_COLORS[(m + b + v + 5) % 5],
        );
        if (A)
          rodFn(g, "metal", SERVICES_METAL_TINT, D, [D[0] + 0.015, D[1] - 0.031, D[2] + 0.004], 0.003, 5);
      }
    }
    boxFn(cupboardGroup, "iron", 7761241, 0, h - 0.095, 0.232, 0.553, 0.052, 0.013);
    for (const m of [-1, 1]) {
      boxFn(cupboardGroup, "iron", 8485225, m * 0.255, h - 0.067, 0.2, 0.019, 0.074, 0.072);
      rodFn(
        cupboardGroup,
        "metal",
        SERVICES_METAL_TINT,
        [m * 0.255, h - 0.095, 0.234],
        [m * 0.255, h - 0.095, 0.245],
        0.006,
        6,
      );
    }
    if (b === 2)
      labelFn(cupboardGroup, servicesLabelStrip(7), -0.104, h - 0.095, 0.24, 0.166, 0.054).rotation.z = 0.023;
    else labelFn(cupboardGroup, [1248, 864 + 80 * b, 448, 80], 0, h - 0.095, 0.24, 0.544, 0.05);
  }
  for (let b = 0; b < 13; b++) {
    const h = (b - 6) * 0.031,
      m = -0.69 - rand() * 0.77,
      w = h + 0.133 - rand() * 0.26,
      g = b % 3 !== 0,
      y = 0.18 * rand() - 0.095,
      M = [w, m, 0.325 + rand() * 0.216],
      z = [b < 6 ? -0.311 : 0.311, -0.424, 0.169];
    pipeFn(
      cupboardGroup,
      [
        [h, -0.351, 0.141],
        [h, -0.438, 0.212],
        [h + y, -0.487, 0.301],
        [h + 0.056, -0.553, 0.379],
        g ? [w - 0.025, (m - 0.55) / 2, 0.436 + y] : [z[0], -0.501, 0.308],
        g ? M : z,
      ],
      0.005 + rand() * 0.003,
      18,
      5,
      "plastic",
      SERVICES_WIRE_COLORS[(b * 3) % 5],
    );
    if (g) rodFn(cupboardGroup, "metal", 11171148, M, [M[0] - 0.008, M[1] - 0.043, M[2] + 0.009], 0.0036, 6);
  }
  const doorAngle = -1.24,
    doorWidth = 0.786,
    hingeGroup = addServicesGroup(cupboardGroup, -0.397, 0, 0.282, doorAngle),
    doorGroup = addServicesGroup(hingeGroup, doorWidth / 2, 0, 0);
  blockFn(
    5.5 - 0.282 + (Math.sin(doorAngle) * doorWidth) / 2,
    8.981 - 0.397 + (Math.cos(doorAngle) * doorWidth) / 2,
    doorWidth,
    0.079,
    doorAngle - SERVICES_HALF_PI,
  );
  boxFn(doorGroup, "iron", 11645598, 0, 0, 0, doorWidth, 1.19, 0.041);
  labelFn(doorGroup, [0, 0, 704, 1024], 0, 0, 0.0218, doorWidth - 0.003, 1.187);
  boxFn(doorGroup, "rust", 8943198, 0.06, -0.042, 0.029, 0.394, 0.326, 0.014);
  labelFn(doorGroup, SERVICES_LABEL_FUSE_DIAGRAM, 0.06, -0.042, 0.037, 0.39, 0.322);
  labelFn(doorGroup, servicesLabelRow(0), 0.04, 0.305, 0.023, 0.383, 0.067);
  labelFn(doorGroup, [1248, 640, 448, 224], -0.192, -0.306, 0.023, 0.211, 0.105);
  for (const b of [0.414, -0.497])
    for (let h = 0; h < 4; h++) {
      boxFn(doorGroup, "matte", 3619890, 0.046, b + h * 0.024, 0.023, 0.334, 0.014, 0.003);
      boxFn(
        doorGroup,
        "iron",
        SERVICES_PANEL_IRON_TINT,
        0.046,
        b + 0.006 + h * 0.024,
        0.029,
        0.343,
        0.012,
        0.02,
      ).rotation.x = 0.387;
    }
  for (const b of [-1, 1]) {
    rodFn(
      doorGroup,
      "rust",
      SERVICES_RUST_TINT,
      [-0.39, b * 0.392 - 0.084, 0],
      [-0.39, b * 0.392 + 0.084, 0],
      0.022,
      10,
    );
    for (const h of [-1, 1])
      rodFn(
        doorGroup,
        "metal",
        7361080,
        [0.06 + b * 0.175, -0.042 + h * 0.142, 0.035],
        [0.06 + b * 0.175, -0.042 + h * 0.142, 0.044],
        0.009,
        6,
      );
  }
  rodFn(doorGroup, "iron", 6708046, [0.323, 0.044, -0.061], [0.323, 0.044, 0.063], 0.035, 12);
  boxFn(doorGroup, "metal", 5460808, 0.313, -0.05, 0.061, 0.039, 0.224, 0.022).rotation.z = -0.088;
  const paperGroup = addServicesGroup(doorGroup, 0.057, 0.127, -0.025, SERVICES_PI);
  paperGroup.rotation.z = 0.067;
  boxFn(paperGroup, "paper", SERVICES_PAPER_TINT, 0, 0, 0, 0.24, 0.342, 0.003);
  labelFn(paperGroup, [1248, 0, 448, 640], 0, 0, 0.002, 0.239, 0.341);
  boxFn(paperGroup, "rust", SERVICES_RUST_TINT, 0, 0.154, 0.009, 0.073, 0.04, 0.017);
  for (const b of [-1, 1])
    boxFn(paperGroup, "paper", 12101237, 0.087 * b, -0.141, 0.003, 0.018, 0.062, 0.001).rotation.z = b * 0.62;
}
function buildIncomingPowerPanel(parent, kit) {
  const {
      box: boxFn,
      rod: rodFn,
      pipe: pipeFn,
      ring: ringFn,
      sign: labelFn,
      dial: dialFn,
      block: blockFn,
    } = kit,
    powerPanelGroup = addServicesGroup(parent, 5.5, 1.53, 10.36, -SERVICES_HALF_PI);
  powerPanelGroup.name = "Incoming power";
  blockFn(5.35, 10.36, 0.322, 0.534);
  boxFn(powerPanelGroup, "rust", 12103582, 0, 0, 0.091, 0.448, 0.846, 0.19);
  boxFn(powerPanelGroup, "iron", SERVICES_PANEL_IRON_TINT, 0, 0, 0.199, 0.462, 0.861, 0.063);
  boxFn(powerPanelGroup, "iron", 7830384, 0, -0.131, 0.239, 0.368, 0.249, 0.022);
  dialFn(powerPanelGroup, 0, 0.113, 0.244, 1);
  labelFn(powerPanelGroup, [1248, 640, 448, 224], 0, 0.311, 0.233, 0.231, 0.113);
  labelFn(powerPanelGroup, servicesLabelStrip(0), 0, -0.343, 0.233, 0.235, 0.085).rotation.z = 0.046;
  for (const c of [-1, 1]) {
    for (const i of [-1, 1])
      rodFn(
        powerPanelGroup,
        "metal",
        SERVICES_METAL_TINT,
        [c * 0.198, i * 0.396, 0.225],
        [c * 0.198, i * 0.396, 0.237],
        0.013,
        6,
      );
    rodFn(
      powerPanelGroup,
      "iron",
      SERVICES_RUST_TINT,
      [0.115 * c, 0.393, 0.123],
      [0.115 * c, 1.677, 0.123],
      0.035,
      10,
    );
    rodFn(
      powerPanelGroup,
      "rust",
      SERVICES_RUST_TINT,
      [0.115 * c, 0.406, 0.123],
      [0.115 * c, 0.482, 0.123],
      0.049,
      8,
    );
  }
  rodFn(powerPanelGroup, "iron", SERVICES_DARK_IRON_TINT, [0, -0.122, 0.245], [0, -0.122, 0.302], 0.069, 16);
  const leverGroup = addServicesGroup(powerPanelGroup, 0, -0.122, 0.292);
  leverGroup.rotation.z = -0.467;
  boxFn(leverGroup, "plastic", 4799282, 0, -0.051, 0.022, 0.042, 0.193, 0.042);
  rodFn(leverGroup, "plastic", 7548702, [0, -0.137, 0.006], [0, -0.137, 0.105], 0.031, 10);
  const outletsGroup = addServicesGroup(parent, 4.165, 0, 9.75, 0);
  outletsGroup.name = "Machine outlets";
  blockFn(4.204, 9.866, 1.53, 0.237);
  for (let c = 0; c < 3; c++) {
    const i = [0.535, 0.062, -0.611][c],
      p = [1.49, 1.484, 1.331][c],
      b = 2.895 + c * 0.136;
    rodFn(outletsGroup, "iron", 11644048, [i, p, 0.092], [i, b, 0.092], 0.021, 10);
    rodFn(outletsGroup, "iron", 11446940, [i, b, 0.092], [-1.28, b, 0.092], 0.022, 10);
    for (const m of [-1.137, -0.722]) boxFn(outletsGroup, "iron", 9207919, m, b, 0.063, 0.039, 0.08, 0.134);
    if (c > 0)
      pipeFn(
        outletsGroup,
        [
          [-1.28, b, 0.092],
          [-1.295, b, 0.092],
          [-1.317, b, 0.082],
          [-1.326, b, 0.055],
          [-1.326, b, -0.021],
        ],
        0.022,
        9,
        8,
        "iron",
        SERVICES_RUST_TINT,
      );
    for (const m of [p + 0.25, 2.351, b - 0.043])
      boxFn(outletsGroup, "rust", SERVICES_RUST_TINT, i, m, 0.069, 0.083, 0.036, 0.142);
    boxFn(
      outletsGroup,
      "iron",
      c === 1 ? SERVICES_PANEL_IRON_TINT : SERVICES_RUST_TINT,
      i,
      b,
      0.094,
      0.167,
      0.13,
      0.115,
    );
    boxFn(outletsGroup, "rust", 12954769, i, b, 0.158, 0.17, 0.134, 0.016);
    boxFn(outletsGroup, "rust", SERVICES_RUST_TINT, i, p, 0.053, 0.253, 0.313, 0.113);
    boxFn(
      outletsGroup,
      "iron",
      c === 0 ? 12696223 : SERVICES_PANEL_IRON_TINT,
      i,
      p,
      0.132,
      0.264,
      0.307,
      0.077,
    );
    for (const m of [-1, 1])
      rodFn(
        outletsGroup,
        "metal",
        SERVICES_METAL_TINT,
        [i + 0.106 * m, p + 0.126, 0.159],
        [i + 0.106 * m, p + 0.126, 0.179],
        0.012,
        6,
      );
    const h = addServicesGroup(outletsGroup, i, p - 0.049, 0.157);
    h.rotation.x = 0.355;
    rodFn(h, "iron", SERVICES_DARK_IRON_TINT, [0, 0, 0], [0, 0, 0.103], 0.073, 14);
    ringFn(h, 0, 0, 0.104, 0.063, 0.008, "iron", 10852484, 14);
    if (c === 2) {
      rodFn(h, "plastic", 4078900, [0, 0, 0.089], [0, 0, 0.17], 0.049, 10);
      pipeFn(
        h,
        [
          [0, 0, 0.167],
          [-0.003, -0.068, 0.252],
          [0.056, -0.39, 0.319],
          [0.012, -0.816, 0.541],
          [-0.023, -1.06, 0.617],
        ],
        0.014,
        20,
        7,
      );
    } else {
      rodFn(h, "matte", 1972759, [0, 0, 0.089], [0, 0, 0.104], 0.056, 12);
      for (let m = 0; m < 4; m++)
        rodFn(
          h,
          "metal",
          SERVICES_METAL_TINT,
          [0.032 * Math.sin(SERVICES_HALF_PI * m), 0.032 * Math.cos(SERVICES_HALF_PI * m), 0.089],
          [0.032 * Math.sin(SERVICES_HALF_PI * m), 0.032 * Math.cos(SERVICES_HALF_PI * m), 0.124],
          0.006,
          6,
        );
    }
    labelFn(
      outletsGroup,
      c === 0 ? servicesLabelRow(1) : c === 1 ? servicesLabelRow(2) : servicesLabelStrip(0),
      i,
      p + 0.087,
      0.172,
      0.181,
      c === 2 ? 0.061 : 0.038,
    );
  }
  rodFn(
    powerPanelGroup,
    "iron",
    SERVICES_RUST_TINT,
    [0.194, -0.155, 0.111],
    [0.271, -0.155, 0.111],
    0.05,
    10,
  );
  for (let c = 0; c < 4; c++) {
    const i = -1.252 - c * 0.024;
    pipeFn(
      outletsGroup,
      [
        [-1.268, 2.895, 0.092],
        [i, 2.783, 0.127],
        [i + 0.186, 2.288, 0.237 + c * 0.029],
        [i + 0.163, 1.943, 0.273 + c * 0.041],
        [i + 0.128, 1.726, 0.362],
        [i + 0.189, 1.566, 0.448],
        [-1.194 - c * 0.019, 1.411, 0.466],
        [-1.226, 1.366 + c * 0.009, 0.536],
      ],
      0.009,
      26,
      6,
      "plastic",
      SERVICES_WIRE_COLORS[c],
    );
  }
}
function buildServicesArea(parent, ctx) {
  const toolkit = extendServicesKit(ctx);
  buildSteamPipeRun(parent, toolkit);
  buildHotWaterRadiators(parent, toolkit);
  buildCableTrays(parent, toolkit);
  const fuseOffset = addServicesGroup(parent, 0, 0, -24.6);
  buildFuseCupboard(fuseOffset, {
    ...toolkit,
    block: (u, x, l, a, n) => ctx.block(u, x - 24.6, l, a, n),
  });
  const incomingOffset = addServicesGroup(parent, 0, 0, -27.25);
  buildIncomingPowerPanel(incomingOffset, {
    ...toolkit,
    block: (u, x, l, a, n) => ctx.block(u, x - 27.25, l, a, n),
  });
}
function selectBakedContactBatches(sceneCtx) {
  return sceneCtx.batches.filter(
    (o) =>
      o.shadow &&
      !o.wet &&
      !o.material.alphaTest &&
      !o.material.name.startsWith("pane") &&
      !o.material.name.startsWith("yardLeaf"),
  );
}
function hashContactBatch(batch) {
  const positionAttr = batch.geometry.attributes.position,
    signature = [
      batch.material.name,
      batch.material.side,
      batch.outside,
      positionAttr.count,
      batch.geometry.index.count,
    ].join("/");
  let hash = 2166136261;
  const mixInto = (u) => {
    hash = Math.imul(hash ^ u, 16777619);
  };
  for (let u = 0; u < signature.length; u++) mixInto(signature.charCodeAt(u));
  for (let u = 0; u < positionAttr.count; u += Math.max(1, Math.floor(positionAttr.count / 23))) {
    mixInto(Math.round(positionAttr.getX(u) * 32));
    mixInto(Math.round(positionAttr.getZ(u) * 32));
  }
  return hash >>> 0;
}
function applyContactShadowBake(sceneCtx, buffer) {
  const dataView = new DataView(buffer),
    bytes = new Uint8Array(buffer),
    bakeBatches = selectBakedContactBatches(sceneCtx);
  if (dataView.getUint32(0, true) !== bakeBatches.length) return false;
  let cursor = 4;
  for (const batch of bakeBatches) {
    const l = batch.geometry.attributes.position.count;
    if (
      cursor + 8 + l > bytes.length ||
      dataView.getUint32(cursor, true) !== hashContactBatch(batch) ||
      dataView.getUint32(cursor + 4, true) !== l
    )
      return false;
    cursor += 8 + l;
  }
  if (cursor !== bytes.length) return false;
  cursor = 4;
  for (const batch of bakeBatches) {
    cursor += 8;
    const l = batch.geometry.attributes.lightData.array;
    for (let a = 0; a < l.length; a += 3) {
      const n = bytes[cursor++];
      if (!(l[a] >= 0)) {
        l[a] = -1 - (n & 15) / 15;
        l[a + 1] = (n >>> 4) / 15;
      }
    }
  }
  return true;
}
const SCREE_CORNER_OFFSETS = [
    [0.65, 0.78],
    [0.94, -0.36],
    [-0.23, -0.88],
    [-0.91, -0.33],
    [-0.73, 0.62],
  ],
  SCREE_SWATCH_COLORS = [
    [0.52, 0.455, 0.364],
    [0.236, 0.303, 0.264],
    [0.294, 0.107, 0.056],
    [0.351, 0.456, 0.416],
    [0.083, 0.173, 0.162],
    [0.225, 0.135, 0.075],
    [0.173, 0.15, 0.13],
    [0.062, 0.047, 0.039],
  ],
  SCREE_GAUGE_VALUES = [0.221, 0.063, 0.331, 0.154, 0.059, 0.139, 0.374, 0.249],
  SCREE_ROCK_INDICES = [0, 1, 2, 0, 2, 4, 2, 3, 4];
for (let r = 0; r < 5; r++) {
  const o = (r + 1) % 5;
  SCREE_ROCK_INDICES.push(r, r + 5, o + 5, r, o + 5, o);
}
const SCREE_GLSL_PROFILE = `
const vec3 swatch[8]=vec3[](${SCREE_SWATCH_COLORS.map((r) => "vec3(" + r + ")")});
const vec2 corners[5]=vec2[](${SCREE_CORNER_OFFSETS.map((r) => "vec2(" + r + ")")});
const float gauge[8]=float[](${SCREE_GAUGE_VALUES});
`,
  SCREE_SIZE_SPLIT = 235,
  SCREE_CELL_SIZE = 3.5,
  { round } = Math,
  SCREE_SWATCH_PICKS_A = [0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 6, 7],
  SCREE_SWATCH_PICKS_B = [0, 1, 2, 3, 3, 3, 4, 5, 6, 6, 7, 7],
  SCREE_SWATCH_PICKS_C = [0, 0, 1, 1, 1, 2, 3, 5, 5, 6, 7],
  SCREE_SWATCH_PICKS_D = [0, 2, 2, 2, 3, 4, 5, 5, 6, 6, 6, 7, 7],
  SCREE_SECTOR_TABLE = [
    [
      "hall",
      0,
      [-14.45, -17.46, -11.86, 17.46],
      232,
      SCREE_SWATCH_PICKS_A,
      [
        [-13.71, -1.62, 2],
        [-13.85, 7.44, 4],
        [-14.21, -7.2, 0],
        [-13.9, 14.4, 2],
        [-13.53, 4.52, 5],
        [-13, -12.76, 3],
        [-13.26, -2.14, 2],
        [-13.35, -0.67, 4],
      ],
    ],
    [
      "hall",
      0,
      [-11.86, -17.46, -1.14, -12.87],
      100,
      SCREE_SWATCH_PICKS_A,
      [
        [-9.7, -16.8, 5],
        [-9.35, -13.93, 2],
        [-4.97, -15.99, 1],
        [-1.95, -14.5, 0],
      ],
    ],
    [
      "hall",
      0,
      [-11.86, 12.87, -1.14, 17.46],
      142,
      SCREE_SWATCH_PICKS_A,
      [
        [-10.37, 14.7, 0],
        [-8.75, 16.33, 1],
        [-2.81, 16.85, 5],
        [-4.82, 14.28, 3],
        [-6.28, 13.57, 6],
        [-1.92, 13.72, 7],
        [-7.44, 16.5, 2],
      ],
    ],
    [
      "hall",
      0,
      [-1.14, -17.46, 5.46, 17.46],
      367,
      SCREE_SWATCH_PICKS_A,
      [
        [1.32, -14.15, 0],
        [4.51, -16.65, 2],
        [4.9, -8.6, 4],
        [1.3, -7.44, 1],
        [1.62, -3.69, 1],
        [1.4, 3.54, 2],
        [2.65, 8.81, 5],
        [0.31, 7.42, 3],
        [4, 14.1, 0],
        [2.62, 15.77, 2],
        [1.1, 10.64, 1],
        [1.34, 0.08, 4],
        [3.5, -11.12, 3],
        [-0.38, -4.76, 5],
      ],
    ],
    [
      "hall",
      1,
      [-11.46, -12.46, -1.54, 12.46],
      445,
      SCREE_SWATCH_PICKS_B,
      [
        [-9.8, -1.96, 2],
        [-10.7, -3.1, 4],
        [-10.75, 2.52, 3],
        [-8.04, 1.42, 4],
        [-3.13, 7.84, 3],
        [-2.57, 10.46, 3],
        [-10.18, 10.94, 1],
        [-9.03, 4.39, 7],
        [-10.27, -9.6, 6],
        [-7.54, -4.73, 3],
        [-3.87, -4.14, 6],
        [-2.22, 1.32, 1],
        [-5.66, 8.94, 7],
      ],
    ],
    [
      "hall",
      2,
      [1.21, -17.42, 5.41, 17.42],
      196,
      SCREE_SWATCH_PICKS_C,
      [
        [4.57, -13.2, 2],
        [4.67, -7.85, 1],
        [1.7, -5.43, 4],
        [3.12, 0.06, 0],
        [4.43, 7.22, 3],
        [2.77, 12.43, 5],
        [2.54, 16.66, 0],
      ],
    ],
    [
      "annex",
      0,
      [5.85, -10.46, 10.26, 10.46],
      176,
      SCREE_SWATCH_PICKS_C,
      [
        [9.58, -8.25, 4],
        [6.76, -9.58, 3],
        [8.65, -4.3, 1],
        [9.61, -1.2, 4],
        [6.3, 2.79, 1],
        [9.47, 6.45, 0],
        [8.46, 9.42, 5],
      ],
    ],
    [
      "showers",
      0,
      [-14.45, -31.44, -9.13, -17.99],
      151,
      SCREE_SWATCH_PICKS_B,
      [
        [-13.1, -19.83, 3],
        [-11.94, -23.9, 4],
        [-13.13, -30.4, 2],
        [-9.47, -27.5, 1],
        [-9.86, -24.86, 6],
        [-11.34, -26.91, 3],
      ],
    ],
    [
      "infirmary",
      0,
      [-8.87, -31.44, -3.93, -24.71],
      69,
      SCREE_SWATCH_PICKS_C,
      [
        [-7.2, -28.11, 4],
        [-5.43, -30.5, 1],
        [-8.52, -26.73, 3],
      ],
    ],
    [
      "foyer",
      0,
      [-8.87, -24.51, -3.93, -17.99],
      69,
      SCREE_SWATCH_PICKS_C,
      [
        [-7.63, -22.41, 5],
        [-4.71, -19.58, 1],
        [-6.84, -20.4, 4],
      ],
    ],
    [
      "lockers",
      0,
      [-3.68, -24.49, 5.44, -17.99],
      106,
      SCREE_SWATCH_PICKS_C,
      [
        [-2.33, -18.96, 1],
        [1.33, -23.55, 0],
        [4.1, -21.59, 2],
      ],
    ],
    [
      "filtration",
      0,
      [-3.68, -31.44, 5.44, -24.71],
      123,
      SCREE_SWATCH_PICKS_D,
      [
        [2.41, -29.77, 5],
        [-2.66, -27.36, 2],
        [4.98, -26.31, 6],
        [1.06, -26.32, 7],
      ],
    ],
    [
      "yard",
      3,
      [-24.55, -17.2, -14.89, 17.23],
      164,
      SCREE_SWATCH_PICKS_D,
      [
        [-16.95, -2.3, 2],
        [-15.72, -0.25, 3],
        [-18.05, 1.24, 2],
        [-21.18, -4.1, 7],
        [-16.79, -7.5, 0],
        [-15.19, 7.81, 4],
        [-16.23, 11.44, 2],
      ],
    ],
    [
      "yard",
      3,
      [10.61, -11.2, 17.8, 11.2],
      60,
      SCREE_SWATCH_PICKS_D,
      [
        [11.36, -7.96, 2],
        [12.35, -0.62, 6],
        [11.03, 6.87, 4],
      ],
    ],
  ];
function scatterScreeSector(sector, sectorIndex, placeScree) {
  const [, supportKind, [minX, minZ, maxX, maxZ], countThousands, swatchPicks, clusters] = sector,
    rand = createMulberry32Rng(1454967321 + sectorIndex * 17177),
    pickFrom = (modeRoll) => modeRoll[floor(rand() * modeRoll.length)],
    spanX = maxX - minX,
    spanZ = maxZ - minZ;
  let remaining = countThousands * 1e3;
  for (; remaining > 0;) {
    const modeRoll = rand(),
      baseSwatch = pickFrom(swatchPicks);
    let centerX = minX + rand() * spanX,
      centerZ = minZ + rand() * spanZ,
      clusterSwatch = baseSwatch,
      heading = 6.283 * rand();
    if (modeRoll < 0.37) {
      const [P, L, T] = pickFrom(clusters);
      clusterSwatch = rand() < 0.67 ? T : baseSwatch;
      const X = 1.77 * rand() ** 1.7;
      centerX = P + cos(heading) * X;
      centerZ = L + sin(heading) * X;
      heading += (rand() - 0.5) * 1.41;
    } else if (modeRoll < 0.7) {
      const P = rand() * (spanX + spanZ),
        L = rand() > 0.5,
        T = 0.05 + 1.23 * rand() ** 2;
      if (P < spanX) {
        centerZ = L ? maxZ - T : minZ + T;
        heading = 0;
      } else {
        centerX = L ? maxX - T : minX + T;
        heading = 1.571;
      }
      heading += rand() * 0.65 - 0.325;
    }
    const spreadScale = 0.08 + 0.72 * rand(),
      aspect = 0.14 + rand() * 0.69,
      headingCos = cos(heading),
      headingSin = sin(heading),
      pebbleCount = 120 + floor(rand() * 552),
      densityScale = modeRoll < 0.37 ? 1.09 : modeRoll < 0.83 ? 0.96 : 0.71;
    for (let P = 0; P < pebbleCount && remaining > 0; P++) {
      const T = (rand() < 0.15 ? 2.36 : 1) * spreadScale,
        X = (rand() + rand() - 1) * T,
        q = (rand() + rand() - 1) * T * aspect,
        sampleX = centerX + X * headingCos - q * headingSin,
        sampleZ = centerZ + X * headingSin + q * headingCos;
      if (
        sampleX < minX ||
        sampleX > maxX ||
        sampleZ < minZ ||
        sampleZ > maxZ ||
        (supportKind === 1 &&
          ((sampleZ > 10.33 && abs(sampleX + 6.5) < 2.72) ||
            (sampleZ < -6.03 && abs(sampleX + 6.5) < 3.64 && rand() < 0.964))) ||
        (supportKind === 2 && sampleX > 3.4 && sampleZ > 8.38 && sampleZ < 15.9) ||
        (supportKind === 0 && sampleX > 3.43 && sampleX < 5.5 && sampleZ > 8.34 && sampleZ < 15.9)
      )
        continue;
      const I = rand(),
        C = rand(),
        $ =
          (I < 0.002
            ? 840 + 710 * C * C
            : I < 0.021
              ? 370 + 470 * C * C
              : I < 0.086
                ? 175 + 195 * C * C
                : 30 + 145 * C * C * C) * densityScale,
        pebbleSize = max(24, round($)),
        edgeMargin = 64e-6 * pebbleSize;
      if (min(sampleX - minX, maxX - sampleX, sampleZ - minZ, maxZ - sampleZ) < edgeMargin) continue;
      const pebbleSwatch = rand() < 0.77 ? clusterSwatch : pickFrom(swatchPicks);
      placeScree(sampleX, sampleZ, pebbleSize, pebbleSwatch, rand() * 65536);
      remaining--;
    }
  }
}
function buildScree() {
  const cellList = [],
    sectorTotals = {},
    chunkBuffers = [];
  let totalCount = 0;
  for (const [l, a] of SCREE_SECTOR_TABLE.entries()) {
    const [n, e, [s, c, i, p], b] = a,
      h = Math.ceil((i - s) / SCREE_CELL_SIZE),
      m = Math.ceil((p - c) / SCREE_CELL_SIZE),
      w = cellList.length;
    for (let v = 0; v < h * m; v++)
      cellList.push({
        sector: n,
        support: e,
        hist: new Uint32Array(2048),
      });
    const chunkCount = b * 1e3,
      rawData = new Uint16Array(chunkCount * 4),
      cellAddress = new Uint16Array(chunkCount);
    let writeCursor = 0;
    scatterScreeSector(a, l, (v, A, j, S, D) => {
      const P = w + floor((A - c) / SCREE_CELL_SIZE) * h + floor((v - s) / SCREE_CELL_SIZE);
      cellAddress[writeCursor] = P;
      cellList[P].hist[j]++;
      const L = writeCursor++ * 4;
      rawData[L] = round((v + 38) * 1e3);
      rawData[L + 1] = round((A + 36) * 1e3);
      rawData[L + 2] = j + (S << 11) + (e << 14);
      rawData[L + 3] = D;
    });
    chunkBuffers.push({
      address: cellAddress,
      raw: rawData,
    });
    sectorTotals[n] = (sectorTotals[n] || 0) + chunkCount;
    totalCount += chunkCount;
  }
  let runningOffset = 0;
  for (const l of cellList) {
    const a = l.hist;
    l.start = runningOffset;
    for (let n = 2047; n >= 0; n--) {
      if (n === SCREE_SIZE_SPLIT - 1) l.partition = runningOffset;
      const e = a[n];
      a[n] = runningOffset;
      runningOffset += e;
    }
    l.end = runningOffset;
  }
  const sortedData = new Uint16Array(totalCount * 4);
  for (const { address: l, raw: a } of chunkBuffers)
    for (let n = 0; n < l.length; n++) {
      const e = n * 4,
        s = cellList[l[n]].hist[a[e + 2] & 2047]++ * 4;
      sortedData[s] = a[e];
      sortedData[s + 1] = a[e + 1];
      sortedData[s + 2] = a[e + 2];
      sortedData[s + 3] = a[e + 3];
    }
  for (const l of cellList) delete l.hist;
  return {
    data: sortedData,
    cells: cellList.filter((l) => l.start !== l.end),
    totals: sectorTotals,
    count: totalCount,
  };
}
const screeModuleNamespace = Object.freeze(
  Object.defineProperty(
    {
      __proto__: null,
      buildScree: buildScree,
      split: SCREE_SIZE_SPLIT,
    },
    Symbol.toStringTag,
    {
      value: "Module",
    },
  ),
);
export {
  LIGHT_PROBE_CENTERS,
  addExtrudedShapeMesh,
  ceramicMug,
  atlasQuadUv,
  assembleBathsCourtyard,
  paintWallMarkings,
  populateRubbleLayer,
  buildNorthAnnexRooms,
  buildAnnexRooms,
  buildPoolProps,
  assembleSquatScene,
  buildServicesArea,
  populateGalleryLevel,
  assembleRoofVault,
  buildPoolBasin,
  buildPoolHallShell,
  buildYardOldSignage,
  createSceneBuilderKit,
  COURT_LIGHTMAP_RECTS,
  splitDrawRangesBySector,
  SURFACE_MATERIAL_TABLE,
  applyContactShadowBake,
  LIGHT_VOLUME_GRID,
  POOL_WATER_SURFACE_Y,
  GARDEN_LIGHT_GRID,
  createMulberry32Rng,
  SCREE_GLSL_PROFILE,
  SCREE_ROCK_INDICES,
  PAPER_LABEL_TEXTS,
  SUN_POWER_RGB,
  screeModuleNamespace as screeModule,
  placeGraffitiDecal,
  buildBrokenWindowWall,
  upholsteryTextureProps,
  addCylinderMesh,
  poolFloorYAtZ,
  addTubeAlongPath,
  addTorusMesh,
  addPropsGroup,
  addBeveledSlabMesh,
  ephemeraAtlasTiles,
  splineTubeMesh,
  createLitterPlacer,
  addParametricGridMesh,
  upholsteryAtlasTiles,
  GRAFFITI_ATLASES,
  tinCan,
  labeledBottle,
  KEYCAP_GLYPH_LABELS,
  latheProfileMesh,
  stitchedCushion,
  scatterFloorLitter,
  createPoolPropMaterials,
  litterPaperSheet,
  paperTopBox,
  addPropsMesh,
};
