import "./style.css";
import {
  AdditiveBlending,
  Box2,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DataUtils,
  DepthTexture,
  DoubleSide,
  Float16BufferAttribute,
  Float32BufferAttribute,
  Frustum,
  GLSL3,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LessEqualCompare,
  LessEqualDepth,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipMapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  NearestFilter,
  NoColorSpace,
  OneFactor,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  Points,
  RawShaderMaterial,
  RedFormat,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  Sphere,
  SrcColorFactor,
  SRGBColorSpace,
  Texture,
  Uint8BufferAttribute,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  ZeroFactor,
} from "three";
import {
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
  GARDEN_LIGHT_GRID,
  createMulberry32Rng,
  SCREE_GLSL_PROFILE,
  SCREE_ROCK_INDICES,
  POOL_WATER_SURFACE_Y,
  LIGHT_PROBE_CENTERS,
  SUN_POWER_RGB,
} from "./scene/pool.js";
import {
  buildClutterScene,
  buildInteriorRooms,
  buildCourtyardDebris,
  buildAnnexAndHallRooms,
  buildBasinCollapse,
  buildDemolitionYard,
} from "./scene/debris.js";
import {
  buildFiltrationRoom,
  buildInfirmary,
  buildShowers,
  buildLockerRoom,
  buildFoyer,
  addNorthEnamelSigns,
} from "./scene/wing.js";
import "./data/textiles.js";
const sunDirection = new Vector3(-0.873, 0.29, -0.405).normalize(),
  startPose = {
    x: -3.18,
    y: 1.58,
    z: 15.28,
    yaw: 0.412,
    pitch: -0.089,
  };
function assembleScene() {
  const scene = new Scene(),
    kit = createSceneBuilderKit(),
    sectionBuilders = {
      shell: buildPoolHallShell,
      basin: buildPoolBasin,
      roof: assembleRoofVault,
      gallery: populateGalleryLevel,
      services: buildServicesArea,
      squat: assembleSquatScene,
      poolProps: buildPoolProps,
      annex: buildAnnexRooms,
      north: buildNorthAnnexRooms,
      foyer: buildFoyer,
      lockers: buildLockerRoom,
      showers: buildShowers,
      infirmary: buildInfirmary,
      filtration: buildFiltrationRoom,
      rubble: populateRubbleLayer,
      drifts: buildBasinCollapse,
      overflow: buildAnnexAndHallRooms,
      wreckage: buildCourtyardDebris,
      abandon: buildInteriorRooms,
      leftovers: buildClutterScene,
      marks: paintWallMarkings,
      yard: assembleBathsCourtyard,
    };
  for (const [sectionName, buildSection] of Object.entries(sectionBuilders)) {
    const group = new Group();
    group.name = sectionName;
    buildSection(group, kit);
    if (sectionName === "north") addNorthEnamelSigns(group, kit);
    if (sectionName === "yard") {
      buildYardOldSignage(group, kit);
      buildDemolitionYard(group, kit);
    }
    scene.add(group);
  }
  scene.updateMatrixWorld(true);
  return {
    scene: scene,
    blockers: kit.blockers,
  };
}
const atlasSize = 4096,
  chartPadding = 2,
  worldVertex = (attribute, index, matrix) =>
    new Vector3().fromBufferAttribute(attribute, index).applyMatrix4(matrix);
function layoutLightmapCharts(scene, bakedLayout) {
  const charts = [];
  scene.traverse((i) => {
    const h = i.userData;
    if (!h.chart) return;
    const c = i.geometry.attributes.position;
    h.charts = [];
    for (let l = 0; l < 6; l++) {
      if (Array.isArray(h.chart) && !h.chart.includes(l)) continue;
      const u = worldVertex(c, l * 4, i.matrixWorld);
      let s = worldVertex(c, l * 4 + 1, i.matrixWorld).sub(u),
        d = worldVertex(c, l * 4 + 2, i.matrixWorld).sub(u);
      const f = u.clone().addScaledVector(s, 0.5).addScaledVector(d, 0.5),
        p = s.length(),
        lengthV = d.length();
      if (
        p * lengthV < 0.025 ||
        p < 0.045 ||
        lengthV < 0.045 ||
        f.x < -14.87 ||
        f.x > 10.59 ||
        f.z > 17.85 ||
        f.z < -31.92
      )
        continue;
      const normal = new Vector3().crossVectors(d, s).normalize(),
        texelDensity = h.density ?? (h.wet ? 32 : normal.y < -0.9 || f.y > 4.5 ? 14 : h.pillar ? 26 : 21);
      if (lengthV > p) {
        u.add(d);
        const swap = s;
        s = d.negate();
        d = swap;
      }
      const texelsU = Math.max(2, Math.ceil(s.length() * texelDensity)),
        texelsV = Math.max(2, Math.ceil(d.length() * texelDensity)),
        chart = {
          origin: u,
          u: s,
          v: d,
          w: texelsU,
          h: texelsV,
          normal: normal,
        };
      h.charts[l] = chart;
      charts.push(chart);
    }
  });
  for (const [i, { x: h, z: c, width: l, length: u, density: s }] of COURT_LIGHTMAP_RECTS.entries())
    charts.push({
      court: i,
      origin: new Vector3(h, -1.5, c),
      normal: new Vector3(0, 1, 0),
      u: new Vector3(0, 0, u),
      v: new Vector3(-l, 0, 0),
      w: Math.ceil(u * s),
      h: Math.ceil(l * s),
    });
  if (bakedLayout) {
    const i = new Map(bakedLayout.charts);
    let h = 0;
    for (const s of charts) {
      const d = [...s.origin, ...s.u, ...s.v].map((p) => Math.round(Math.fround(p) * 1e4)).join(","),
        f = i.get(d);
      if (!f) {
        s.missing = true;
        h++;
        continue;
      }
      [s.x, s.y, s.w, s.h] = f;
    }
    const { width: c, height: l, signature: u } = bakedLayout;
    return {
      charts: charts,
      width: c,
      height: l,
      signature: u,
      missing: h,
    };
  }
  let cursorX = 0,
    cursorY = 0,
    rowHeight = 0;
  for (const i of charts.sort((h, c) => c.h - h.h || c.w - h.w)) {
    if (cursorX + i.w + 2 * chartPadding > atlasSize) {
      cursorX = 0;
      cursorY = rowHeight;
    }
    i.x = cursorX + chartPadding;
    i.y = cursorY + chartPadding;
    cursorX += i.w + 2 * chartPadding;
    rowHeight = Math.max(rowHeight, cursorY + i.h + 2 * chartPadding);
  }
  return {
    charts: charts,
    width: atlasSize,
    height: Math.ceil(rowHeight / 4) * 4,
  };
}
function findDecalChart(object, atlas) {
  const position = new Vector3().setFromMatrixPosition(object.matrixWorld),
    facing = new Vector3(0, 0, 1).transformDirection(object.matrixWorld),
    offset = new Vector3();
  for (const chart of atlas.charts) {
    if (
      chart.normal.dot(facing) < 0.999 ||
      (offset.subVectors(position, chart.origin), Math.abs(offset.dot(chart.normal)) > 0.011)
    )
      continue;
    const coordU = offset.dot(chart.u) / chart.u.lengthSq(),
      coordV = offset.dot(chart.v) / chart.v.lengthSq();
    if (coordU >= 0 && coordU <= 1 && coordV >= 0 && coordV <= 1) return chart;
  }
  return null;
}
function buildBatchGeometry(batch, atlas) {
  let vertexCount = 0,
    indexCount = 0;
  for (const g of batch.list) {
    const k = g.geometry;
    vertexCount += k.attributes.position.count;
    indexCount += k.index?.count ?? k.attributes.position.count;
  }
  const geometry = new BufferGeometry(),
    positions = new Float32Array(vertexCount * 3),
    normals = new Float32Array(vertexCount * 3),
    colors = new Float32Array(vertexCount * 3),
    uvs = new Float32Array(vertexCount * 2),
    lightData = new Float32Array(vertexCount * 3),
    indices = vertexCount >= 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount),
    normalMatrix = new Matrix3(),
    tmpPosition = new Vector3(),
    tmpNormal = new Vector3(),
    tmpOffset = new Vector3(),
    tmpColor = new Color();
  let vertexOffset = 0,
    indexCursor = 0,
    sourceMeshIndex = 0;
  const sectorRanges = [];
  for (const g of batch.list) {
    const k = g.userData.renderSector ?? batch.sector;
    if (sectorRanges.at(-1)?.sector !== k)
      sectorRanges.push({
        sector: k,
        start: indexCursor,
        end: indexCursor,
      });
    const P = g.geometry,
      meshData = g.userData,
      meshMaterial = g.material,
      attributes = P.attributes,
      meshVertexCount = attributes.position.count;
    if (!attributes.normal) P.computeVertexNormals();
    const textureScale = meshMaterial.userData.size,
      uvOffsetX = meshData.uvOffset?.[0] ?? 0,
      uvOffsetY = meshData.uvOffset?.[1] ?? 0,
      decalChart = meshMaterial.name.startsWith("graf") || meshData.decal ? findDecalChart(g, atlas) : null;
    normalMatrix.getNormalMatrix(g.matrixWorld);
    for (let z = 0; z < meshVertexCount; z++) {
      const S = vertexOffset + z;
      tmpPosition
        .fromBufferAttribute(attributes.position, z)
        .applyMatrix4(g.matrixWorld)
        .toArray(positions, S * 3);
      tmpNormal.fromBufferAttribute(attributes.normal, z).applyNormalMatrix(normalMatrix);
      if (tmpNormal.lengthSq() < 0.5) tmpNormal.set(0, 1, 0);
      tmpNormal.toArray(normals, S * 3);
      if (attributes.color)
        tmpColor
          .fromBufferAttribute(attributes.color, z)
          .multiply(meshMaterial.color)
          .toArray(colors, S * 3);
      else meshMaterial.color.toArray(colors, S * 3);
      uvs[S * 2] = ((attributes.uv?.getX(z) ?? 0) + uvOffsetX) / textureScale;
      uvs[S * 2 + 1] = ((attributes.uv?.getY(z) ?? 0) + uvOffsetY) / textureScale;
      const F = meshData.charts?.[Math.floor(z / 4)] ?? decalChart;
      if (F && !F.missing) {
        tmpOffset.subVectors(tmpPosition, F.origin);
        const chartU = Math.max(0, Math.min(1, tmpOffset.dot(F.u) / F.u.lengthSq())),
          chartV = Math.max(0, Math.min(1, tmpOffset.dot(F.v) / F.v.lengthSq()));
        lightData[S * 3] = (F.x + F.w * chartU) / atlas.width;
        lightData[S * 3 + 1] = (F.y + F.h * chartV) / atlas.height;
      } else lightData[S * 3] = -1;
      lightData[S * 3 + 2] = meshData.coating || 0;
    }
    const mirrored = g.matrixWorld.determinant() < 0,
      meshIndexCount = P.index?.count ?? meshVertexCount;
    for (let z = 0; z < meshIndexCount; z += 3) {
      indices[indexCursor++] = vertexOffset + (P.index ? P.index.getX(z) : z);
      const S = z + (mirrored ? 2 : 1),
        F = z + (mirrored ? 1 : 2);
      indices[indexCursor++] = vertexOffset + (P.index ? P.index.getX(S) : S);
      indices[indexCursor++] = vertexOffset + (P.index ? P.index.getX(F) : F);
    }
    sectorRanges.at(-1).end = indexCursor;
    // Debug/showcase only: remember which assembleScene section each vertex range came from.
    const sourceSection = batch.sections?.[sourceMeshIndex++],
      sourceRanges = (geometry.userData.sourceSections ??= []);
    if (sourceRanges.at(-1)?.name !== sourceSection)
      sourceRanges.push({ name: sourceSection, vertexStart: vertexOffset, vertexEnd: vertexOffset });
    sourceRanges.at(-1).vertexEnd = vertexOffset + meshVertexCount;
    vertexOffset += meshVertexCount;
  }
  for (const [g, k, P] of [
    ["position", positions, 3],
    ["normal", normals, 3],
    ["color", colors, 3],
    ["uv", uvs, 2],
    ["lightData", lightData, 3],
  ])
    geometry.setAttribute(g, new BufferAttribute(k, P));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  if (batch.optimize) batch.ranges = splitDrawRangesBySector(geometry, sectorRanges);
  return geometry;
}
function buildStaticWorld(bakedLayout = null, mergeOpaque = !!bakedLayout) {
  const { scene: scene, blockers: blockers } = assembleScene(),
    atlas = layoutLightmapCharts(scene, bakedLayout),
    batchMap = new Map(),
    triangleSummary = {},
    namedSections = new Set([
      "shell",
      "north",
      "annex",
      "foyer",
      "lockers",
      "showers",
      "infirmary",
      "filtration",
      "yard",
    ]);
  for (const l of scene.children) {
    const u = namedSections.has(l.name) ? l.name : "hall";
    let triangleCount = 0;
    l.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      const material = mesh.material,
        sector = mesh.userData.sector ?? u,
        isOutside = l.name === "yard" && !mesh.userData.interior,
        optimizable = mergeOpaque && !material.transparent;
      if (optimizable) mesh.userData.renderSector = sector;
      const batchKey = [
        optimizable ? "*" : sector,
        !!mesh.userData.coating,
        material.name,
        material.userData.map,
        material.userData.normalMap,
        material.userData.bump,
        material.side,
        material.transparent,
        material.opacity,
        material.roughness,
        material.metalness,
        material.alphaTest,
        material.depthWrite,
        mesh.renderOrder,
        !!mesh.userData.noShadow,
        !!mesh.userData.noBake,
        mesh.userData.wet || 0,
        isOutside,
      ].join("/");
      if (!batchMap.has(batchKey))
        batchMap.set(batchKey, {
          list: [],
          material: material,
          sector: sector,
          optimize: optimizable,
          finished: false,
          order: mesh.renderOrder,
          shadow: !mesh.userData.noShadow && !material.transparent,
          bake: !mesh.userData.noBake && !material.transparent,
          wet: mesh.userData.wet || 0,
          outside: isOutside,
        });
      const batch = batchMap.get(batchKey);
      batch.list.push(mesh);
      (batch.sections ??= []).push(l.name);
      if (mesh.userData.coating) batch.finished = true;
      triangleCount += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    });
    triangleSummary[l.name] = triangleCount;
  }
  const batches = [];
  for (const l of batchMap.values()) {
    const u = buildBatchGeometry(l, atlas);
    delete l.list;
    batches.push({
      ...l,
      geometry: u,
    });
  }
  return {
    batches: batches,
    blockers: blockers,
    atlas: atlas,
    summary: triangleSummary,
  };
}
const wingNorthZ = -31.5,
  doorClearance = 0.054,
  doorJambWidth = 0.065,
  wingCrossDoors = [
    [-29.98, -28.38],
    [-22.15, -20.45],
  ],
  wingPartitions = [
    {
      alongX: true,
      min: -17.9,
      max: -17.5,
      from: -14.5,
      to: 5.5,
      doors: [[-7.5, -5.3]],
    },
    {
      alongX: false,
      min: -9.1,
      max: -8.9,
      from: wingNorthZ,
      to: -17.9,
      doors: wingCrossDoors,
    },
    {
      alongX: false,
      min: -3.9,
      max: -3.7,
      from: wingNorthZ,
      to: -17.9,
      doors: wingCrossDoors,
    },
    {
      alongX: true,
      min: -24.7,
      max: -24.5,
      from: -8.9,
      to: 5.5,
      doors: [
        [-7.22, -5.58],
        [2.26, 4.11],
      ],
    },
  ],
  partitionColliders = wingPartitions.flatMap(
    ({ alongX: alongX, min: wallMin, max: wallMax, from: spanFrom, to: spanTo, doors: doors }) => {
      function segmentBox(segStart, segEnd, padding = 0) {
        const center = (wallMin + wallMax) / 2,
          thickness = wallMax - wallMin + 2 * padding;
        return alongX
          ? {
              x: (segStart + segEnd) / 2,
              z: center,
              width: segEnd - segStart,
              depth: thickness,
            }
          : {
              x: center,
              z: (segStart + segEnd) / 2,
              width: thickness,
              depth: segEnd - segStart,
            };
      }
      const segments = [];
      let cursor = spanFrom;
      for (const [segStart, segEnd] of doors) {
        segments.push(
          segmentBox(cursor, segStart),
          segmentBox(segStart - doorJambWidth, segStart + doorClearance, doorJambWidth),
          segmentBox(segEnd - doorClearance, segEnd + doorJambWidth, doorJambWidth),
        );
        cursor = segEnd;
      }
      return [...segments, segmentBox(cursor, spanTo)];
    },
  );
function doorwayOffset(wall, coord) {
  if (coord < wall.from || coord > wall.to) return 0;
  let nearestOffset = 1 / 0;
  for (const [doorStart, doorEnd] of wall.doors) {
    const offset = Math.max(doorStart + doorClearance, Math.min(doorEnd - doorClearance, coord)) - coord;
    if (Math.abs(offset) < Math.abs(nearestOffset)) nearestOffset = offset;
  }
  return nearestOffset;
}
function wingRoomBounds(x, z) {
  let left = -14.5,
    right = 5.5,
    north = wingNorthZ,
    south = 17.5;
  for (const wall of wingPartitions) {
    if (!doorwayOffset(wall, wall.alongX ? x : z)) continue;
    const wallCenter = (wall.min + wall.max) / 2;
    if (wall.alongX) {
      if (z > wallCenter) north = Math.max(north, wall.max);
      else south = Math.min(south, wall.min);
    } else {
      if (x > wallCenter) left = Math.max(left, wall.max);
      else right = Math.min(right, wall.min);
    }
  }
  return {
    left: left,
    right: right,
    north: north,
    south: south,
  };
}
function soundPathThroughDoors(fromX, fromZ, toX, toZ) {
  const result = {
    gain: 1,
    dx: toX - fromX,
    dz: toZ - fromZ,
  };
  if (Math.min(fromZ, toZ) > -17.5) return result;
  let nearestT = 1 / 0;
  for (const wall of wingPartitions) {
    const wallCenter = (wall.min + wall.max) / 2,
      fromSide = (wall.alongX ? fromZ : fromX) - wallCenter,
      toSide = (wall.alongX ? toZ : toX) - wallCenter;
    if (fromSide * toSide >= 0) continue;
    const crossT = fromSide / (fromSide - toSide),
      crossCoord = wall.alongX ? fromX + (toX - fromX) * crossT : fromZ + (toZ - fromZ) * crossT,
      doorOffset = doorwayOffset(wall, crossCoord);
    if (!doorOffset) continue;
    const openness = Math.exp(-1.92 * Math.abs(doorOffset));
    result.gain *= 0.22 + 0.78 * openness;
    if (crossT >= nearestT) continue;
    nearestT = crossT;
    const toDoorX = (wall.alongX ? crossCoord + doorOffset : wallCenter) - fromX,
      toDoorZ = (wall.alongX ? wallCenter : crossCoord + doorOffset) - fromZ,
      distanceRatio = Math.hypot(toX - fromX, toZ - fromZ) / Math.max(0.15, Math.hypot(toDoorX, toDoorZ)),
      bendAmount = 0.81 * (1 - openness);
    result.dx = (toX - fromX) * (1 - bendAmount) + toDoorX * distanceRatio * bendAmount;
    result.dz = (toZ - fromZ) * (1 - bendAmount) + toDoorZ * distanceRatio * bendAmount;
  }
  return result;
}
const galleryFloorY = 4.62,
  galleryThresholdY = galleryFloorY / 2,
  basinPuddleY = -2.645,
  poolBasin = {
    left: -11.5,
    right: -1.5,
    north: -12.5,
    south: 12.5,
  },
  poolEntrySteps = {
    left: -9.1,
    right: -3.9,
    start: 12.5,
    end: 10.12,
    run: 0.34,
    count: 7,
    height: -1.12,
  },
  galleryStairs = {
    left: 3.5,
    right: 5.48,
    start: 8.5,
    end: 15.78,
    run: 0.28,
    count: 26,
    height: galleryFloorY,
  },
  inOpenRange = (value, low, high) => value > low && value < high,
  clamp01 = (value) => Math.max(0, Math.min(1, value));
function wallBox(x0, z0, x1, z1, minY = -1 / 0, maxY = 1 / 0) {
  return {
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    width: Math.abs(x0 - x1),
    depth: Math.abs(z0 - z1),
    minY: minY,
    maxY: maxY,
  };
}
const fixedColliders = [
  wallBox(poolBasin.left, poolBasin.north, poolBasin.right, poolBasin.north),
  wallBox(poolBasin.left, poolBasin.north, poolBasin.left, poolBasin.south),
  wallBox(poolBasin.right, poolBasin.north, poolBasin.right, poolBasin.south),
  wallBox(poolBasin.left, poolBasin.south, poolEntrySteps.left, poolBasin.south),
  wallBox(poolEntrySteps.right, poolBasin.south, poolBasin.right, poolBasin.south),
  ...[poolEntrySteps, galleryStairs].flatMap((e) => [
    wallBox(e.left, e.start, e.left, e.end),
    wallBox(e.right, e.start, e.right, e.end),
  ]),
  wallBox(1.13, -17.5, 1.3, 17.5, 4.5),
  wallBox(
    galleryStairs.left,
    galleryStairs.start,
    galleryStairs.right,
    galleryStairs.start,
    galleryThresholdY,
  ),
  wallBox(
    galleryStairs.left,
    galleryStairs.end,
    galleryStairs.right,
    galleryStairs.end,
    -1 / 0,
    galleryThresholdY,
  ),
  wallBox(5.5, wingNorthZ, 16, -10.5),
  wallBox(5.5, 10.5, 16, 27),
  ...[
    [-10.5, -8],
    [-6, -1],
    [1, 6],
    [8, 10.5],
  ].map(([e, t]) => wallBox(5.5, e, 5.8, t)),
  ...partitionColliders,
];
function isInPoolBasin(x, z) {
  return inOpenRange(x, poolBasin.left, poolBasin.right) && inOpenRange(z, poolBasin.north, poolBasin.south);
}
function stairsAt(x, z) {
  return inOpenRange(x, galleryStairs.left, galleryStairs.right) &&
    inOpenRange(z, galleryStairs.start, galleryStairs.end)
    ? galleryStairs
    : inOpenRange(x, poolEntrySteps.left, poolEntrySteps.right) &&
        inOpenRange(z, poolEntrySteps.end, poolEntrySteps.start)
      ? poolEntrySteps
      : null;
}
function groundHeightAt(x, z, y, snapToStep = false) {
  const stairs = stairsAt(x, z);
  if (stairs) {
    const stepPosition = Math.abs(z - stairs.start) / stairs.run,
      stepProgress = snapToStep
        ? Math.ceil(stepPosition)
        : stepPosition + 0.5 * Math.min(1, stepPosition, stairs.count - stepPosition);
    return stairs.height * Math.min(1, stepProgress / stairs.count);
  }
  return isInPoolBasin(x, z)
    ? poolEntrySteps.height - 1.6 * clamp01((5.5 - z) / 12)
    : y > galleryThresholdY
      ? galleryFloorY
      : 0;
}
function stairWalkSpeed(position, forwardZ, speed, quick, crouch) {
  const stairs = inOpenRange(position.x, galleryStairs.left, galleryStairs.right)
    ? galleryStairs
    : inOpenRange(position.x, poolEntrySteps.left, poolEntrySteps.right)
      ? poolEntrySteps
      : null;
  if (!stairs || !forwardZ) return speed;
  const fromStart = (position.z - stairs.start) * Math.sign(stairs.height),
    fromEnd = (stairs.end - position.z) * Math.sign(stairs.height);
  if (
    stairs === galleryStairs &&
    ((fromStart < 0 && position.y > galleryThresholdY) || (fromEnd < 0 && position.y < galleryThresholdY))
  )
    return speed;
  const stairBlend = clamp01(1 + Math.min(fromStart, fromEnd) / 0.45) * Math.abs(forwardZ),
    stepsPerSecond = (quick ? 3.04 : 2.12) * (forwardZ > 0 ? 1 : 1.1) * (1 - 0.34 * crouch);
  return speed + stairBlend * (stairs.run * stepsPerSecond - speed);
}
const bodyRadius = 0.255,
  pitchLimit = 1.41,
  clamp = (value, low, high) => Math.max(low, Math.min(high, value)),
  damp = (current, target, rate, dt) => target + (current - target) * Math.exp(-rate * dt),
  { hypot, sin, cos, abs, PI } = Math;
function toCollider({ x: x, z: z, width: width, depth: depth, rotationY = 0, minY = -0.2, maxY = 3.9 }) {
  const cosY = cos(rotationY),
    sinY = sin(rotationY),
    halfWidth = width * 0.5,
    halfDepth = depth * 0.5;
  return {
    x: x,
    z: z,
    w: halfWidth,
    d: halfDepth,
    c: cosY,
    s: sinY,
    minY: minY,
    maxY: maxY,
    extentX: abs(cosY) * halfWidth + abs(sinY) * halfDepth + bodyRadius,
    extentZ: abs(sinY) * halfWidth + abs(cosY) * halfDepth + bodyRadius,
  };
}
function clampToInterior(position) {
  const upper = position.y > galleryThresholdY,
    canEnterAnnex = !upper && abs(position.z) < 10.5;
  position.x = clamp(
    position.x,
    (upper ? 1.13 : -14.5) + bodyRadius,
    (canEnterAnnex ? 10.3 : 5.5) - bodyRadius,
  );
  position.z = clamp(position.z, (upper ? -17.5 : wingNorthZ) + bodyRadius, 17.5 - bodyRadius);
}
function resolveCollisions(position, boxes) {
  for (let n = 0; n < 12; n++) {
    clampToInterior(position);
    let moved = false;
    for (const box of boxes) {
      if (position.y < box.minY || position.y > box.maxY) continue;
      const dx = position.x - box.x,
        dz = position.z - box.z;
      if (abs(dx) >= box.extentX || abs(dz) >= box.extentZ) continue;
      const localX = box.c * dx - box.s * dz,
        localZ = box.s * dx + box.c * dz;
      let pushX = localX - clamp(localX, -box.w, box.w),
        pushZ = localZ - clamp(localZ, -box.d, box.d);
      const distSq = pushX * pushX + pushZ * pushZ;
      if (!(distSq >= bodyRadius * bodyRadius - 1e-10)) {
        if (distSq > 1e-14) {
          const scale = bodyRadius / Math.sqrt(distSq) - 1;
          pushX *= scale;
          pushZ *= scale;
        } else {
          if (box.w - abs(localX) < box.d - abs(localZ))
            pushX = (localX < 0 ? -1 : 1) * (box.w + bodyRadius) - localX;
          else pushZ = (localZ < 0 ? -1 : 1) * (box.d + bodyRadius) - localZ;
        }
        position.x += box.c * pushX + box.s * pushZ;
        position.z += box.c * pushZ - box.s * pushX;
        moved = true;
      }
    }
    if (!moved) break;
  }
  clampToInterior(position);
}
class WalkMotion {
  constructor(t, n, a) {
    this.boxes = [...t, ...fixedColliders].map(toCollider);
    this.spawn = {
      x: -3.78,
      y: 1.58,
      z: 15.86,
      yaw: 0,
      pitch: 0,
      ...n,
    };
    this.onStep = a;
    this.position = {};
    this.eye = {};
    this.amount = 1;
    this.reset();
  }
  reset() {
    this.teleport({
      ...this.spawn,
      y: 0,
    });
  }
  teleport({ x: t, z: n, y: a = 0, pitch: o = this.pitch, yaw: r = this.yaw }) {
    const i = this.position;
    Object.assign(i, {
      x: t,
      y: groundHeightAt(t, n, a),
      z: n,
    });
    resolveCollisions(i, this.boxes);
    i.y = this.lensFloor = groundHeightAt(i.x, i.z, i.y);
    this.pitch = this.targetPitch = clamp(o, -pitchLimit, pitchLimit);
    this.yaw = this.targetYaw = r;
    this.vx = this.vz = this.speed = this.crouch = this.time = 0;
    this.roll = this.nod = this.weight = this.incline = 0;
    this.exertion = this.breathPhase = 0;
    this.stride = 0.47;
    this.heelAge = 1;
  }
  stop() {
    this.vx = this.vz = 0;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }
  look(t, n) {
    this.targetYaw -= t;
    this.targetPitch = clamp(this.targetPitch - n, -pitchLimit, pitchLimit);
  }
  advance(t, n) {
    const a = Math.min(t, 0.25),
      o = Math.ceil(a * 120);
    for (let r = 0; r < o; r++) this.integrate(a / o, n);
  }
  integrate(t, { forward: n, right: a, turn: o, tilt: r, quick: i, low: h }) {
    this.time += t;
    this.look(o * 1.82 * t, r * 1.34 * t);
    const c = this.yaw;
    this.yaw = damp(this.yaw, this.targetYaw, 65, t);
    this.pitch = damp(this.pitch, this.targetPitch, 65, t);
    this.crouch = damp(this.crouch, h ? 1 : 0, 10, t);
    const l = sin(this.yaw),
      u = cos(this.yaw),
      s = this.position,
      d = s.x,
      f = s.y,
      p = s.z,
      x = (i ? 2.67 : 1.48) * (1 - this.crouch) + this.crouch * 0.78,
      b = hypot(n, a),
      moveZ = -n * u - a * l,
      speedScale = stairWalkSpeed(s, moveZ / (b || 1), x, i, this.crouch) / Math.max(1, b),
      targetVx = (a * u - n * l) * speedScale,
      targetVz = moveZ * speedScale,
      responsiveness = a || n ? 10.4 : 13;
    this.vx = damp(this.vx, targetVx, responsiveness, t);
    this.vz = damp(this.vz, targetVz, responsiveness, t);
    s.x += this.vx * t;
    s.z += this.vz * t;
    resolveCollisions(s, this.boxes);
    s.y = groundHeightAt(s.x, s.z, f);
    this.lensFloor = damp(this.lensFloor, s.y, 23, t);
    this.incline = damp(this.incline, clamp((s.y - f) / t, -0.62, 0.62), 6, t);
    this.vx = (s.x - d) / t;
    this.vz = (s.z - p) / t;
    const planarSpeed = hypot(this.vx, this.vz),
      forwardVelocity = -this.vx * l - this.vz * u,
      strafeVelocity = this.vx * u - this.vz * l;
    this.speed = damp(this.speed, planarSpeed, 14, t);
    const effort = Math.min(1, 0.27 * planarSpeed + 1.3 * Math.max(0, this.incline));
    this.exertion = damp(this.exertion, effort, effort > this.exertion ? 0.44 : 0.135, t);
    this.breathPhase += t * (1.39 + 1.07 * this.exertion);
    this.weight = damp(this.weight, forwardVelocity, 8, t);
    this.nod = damp(this.nod, clamp((this.weight - forwardVelocity) * 0.014, -0.024, 0.024), 12, t);
    const yawRate = (this.yaw - c) / t,
      rollTarget = clamp(0.006 * yawRate - 0.009 * strafeVelocity, -0.028, 0.028);
    this.roll = damp(this.roll, rollTarget, 9.5, t);
    this.heelAge += t;
    const strideIndex = Math.floor(this.stride),
      strideLength = (0.48 + 0.17 * planarSpeed) * (1 - 0.14 * this.crouch),
      strideJitter =
        1 +
        0.035 * sin(1.717 * strideIndex) +
        0.019 * sin(2.897 * strideIndex) +
        0.02 * sin(0.566 * strideIndex),
      stairsBefore = stairsAt(d, p),
      stairsAfter = stairsAt(s.x, s.z),
      stairs = stairsBefore || stairsAfter;
    let advanceBefore = (planarSpeed * t) / (strideLength * strideJitter),
      advanceAfter = advanceBefore,
      stairBlend = 1;
    if (stairs) {
      const O = hypot((s.z - p) / stairs.run, (s.x - d) / strideLength);
      if (stairsBefore) advanceBefore = O;
      if (stairsAfter) advanceAfter = O;
      if (stairsBefore !== stairsAfter && s.z !== p) {
        const X = abs(p - stairs.start) < abs(p - stairs.end) ? stairs.start : stairs.end;
        stairBlend = clamp((X - p) / (s.z - p), 0, 1);
      }
    }
    const strideRemainder = strideIndex + 1 - this.stride;
    this.stride += stairBlend * advanceBefore + (1 - stairBlend) * advanceAfter;
    if (Math.floor(this.stride) !== strideIndex) {
      const O = strideIndex % 2 ? 1 : -1,
        X = clamp(
          strideRemainder <= stairBlend * advanceBefore
            ? strideRemainder / advanceBefore
            : stairBlend + (strideRemainder - stairBlend * advanceBefore) / advanceAfter,
          0,
          1,
        );
      this.heelAge = t * (1 - X);
      const footX = d + (s.x - d) * X + O * u * 0.104,
        footZ = p + (s.z - p) * X - O * l * 0.104;
      this.onStep(footX, footZ, planarSpeed, O, this.crouch, groundHeightAt(footX, footZ, s.y, true));
    }
  }
  pose(t) {
    const n = this.time,
      a = this.speed,
      o = this.amount,
      r = this.stride * PI,
      i = 1 + 0.062 * sin(0.77 * this.stride + 1) + 0.037 * sin(2.03 * this.stride),
      h = o * i * Math.min(1, a * 1.6) * (0.49 + 0.34 * a) * (1 - 0.45 * this.crouch),
      c = 0.9 + 0.18 * sin(0.91 * Math.floor(this.stride) + 1.47),
      l = c * sin(this.heelAge * (41 + 4 * c)) * Math.exp(-this.heelAge * 19),
      u = h * (0.021 * sin(r + 0.36) + 0.0027 * sin(3 * r)),
      s = h * (-0.021 * cos(2 * r - 0.65) - 0.005 * l + 0.003 * sin(r)),
      d = this.breathPhase + 0.19 * sin(0.93 * n),
      f = (sin(d) + 0.29 * sin(2 * d + 0.35 * sin(0.81 * n))) * (1 + 0.31 * this.exertion),
      p = sin(0.49 * n + 0.71 * sin(0.235 * n)) * sin(1.32 * n),
      x = o * this.crouch * 0.047,
      b = this.crouch * this.crouch * (3 - 2 * this.crouch);
    this.eye.y = this.position.y;
    this.eye.x = this.position.x + cos(this.yaw) * u - sin(this.yaw) * x;
    this.eye.z = this.position.z - sin(this.yaw) * u - cos(this.yaw) * x;
    resolveCollisions(this.eye, this.boxes);
    t.position.set(this.eye.x, this.lensFloor + this.spawn.y - 0.57 * b + s + 0.0048 * o * f, this.eye.z);
    t.rotation.set(
      this.pitch +
        o * (this.nod + 0.047 * this.incline + 0.00145 * f + 31e-5 * sin(8.7 * n)) +
        h * (0.0042 * sin(2 * r - 0.21) - 0.0052 * l + 0.0016 * sin(r)),
      this.yaw +
        o * (0.0011 * sin(1.17 * n) + 26e-5 * sin(6.7 * n) + 0.0013 * p) +
        h * (0.0054 * sin(r - 0.68) + 0.0019 * sin(2 * r)),
      o * (this.roll + 0.0019 * sin(1.04 * n) - 0.0011 * p) +
        h * (0.0118 * sin(r - 0.26) + 0.0025 * cos(2 * r)),
      "YXZ",
    );
  }
}
const synthRate = 24e3,
  reverbSeconds = 3.15,
  nearReverbSeconds = 1.25,
  { exp, max, min } = Math,
  tau = 2 * PI,
  allocSeconds = (seconds) => new Float32Array(Math.ceil(synthRate * seconds));
function xorshift(state) {
  return () => (
    (state ^= state << 13),
    (state ^= state >>> 17),
    (state ^= state << 5),
    (state >>> 0) / 4294967296
  );
}
function normalizeTo(samples, targetNorm) {
  let sumSquares = 0;
  for (let o = 0; o < samples.length; o++) sumSquares += samples[o] * samples[o];
  const scale = targetNorm / Math.sqrt(sumSquares || 1);
  for (let o = 0; o < samples.length; o++) samples[o] *= scale;
  return samples;
}
function ambientNoiseLoop(rng, bright) {
  const loopSamples = Math.floor(synthRate * (7.2 + rng() * 2.7)),
    fadeSamples = synthRate / 4,
    samples = new Float32Array(loopSamples);
  let r = 0,
    i = 0,
    h = 0,
    c = 0,
    l = 0,
    u = 0;
  for (let s = 0; s < loopSamples + fadeSamples; s++) {
    const d = 2 * rng() - 1;
    r += 0.008 * (d - r);
    i += 0.033 * (d - i);
    h += 0.165 * (d - h);
    c += 0.56 * (d - c);
    l += 26e-5 * (rng() - 0.5 - l);
    u += 0.0031 * (rng() - 0.5 - u);
    const f = 1 + 36 * l,
      p = bright ? (0.86 * (h - i) + (0.25 + 4.1 * u) * (c - h)) * f : (i - r + 0.12 * (h - i)) * f;
    if (s < loopSamples) samples[s] = p;
    else {
      const x = (s - loopSamples) / fadeSamples;
      samples[s - loopSamples] = x * samples[s - loopSamples] + (1 - x) * p;
    }
  }
  return normalizeTo(samples, 0.1 * Math.sqrt(loopSamples));
}
function resonantDroneLoop(rng) {
  const noise = ambientNoiseLoop(rng, true),
    length = noise.length,
    output = new Float32Array(length);
  for (const [frequency, bandwidth, level] of [
    [109, 36, 1],
    [184, 15, 0.55],
    [378, 23, 0.36],
    [713, 48, 0.12],
  ]) {
    const radius = exp((-PI * bandwidth) / synthRate),
      coefA = 2 * radius * cos((tau * frequency) / synthRate),
      coefB = radius * radius;
    let y1 = 0,
      y2 = 0;
    for (let d = -synthRate / 3; d < length; d++) {
      const f = noise[d < 0 ? d + length : d] - noise[d < 2 ? d + length - 2 : d - 2],
        p = coefA * y1 - coefB * y2 + (1 - radius) * f;
      if (d >= 0) output[d] += level * p;
      y2 = y1;
      y1 = p;
    }
  }
  return normalizeTo(output, 0.1 * Math.sqrt(length));
}
function reverbImpulse(sampleRate, rng, rightChannel, short = false) {
  const duration = short ? nearReverbSeconds : reverbSeconds,
    impulse = new Float32Array(Math.ceil(sampleRate * duration)),
    timeScale = duration / reverbSeconds;
  let h = 0,
    c = 0,
    l = 0;
  for (let s = Math.floor(0.026 * sampleRate * timeScale); s < impulse.length; s++) {
    const d = s / (sampleRate * timeScale) - 0.026,
      f = 2 * rng() - 1;
    h += min(0.9, 5e3 / sampleRate) * (f - h);
    c += min(0.9, 19e3 / sampleRate) * (f - c);
    l += min(0.9, 460 / sampleRate) * (f - l);
    const p = (h - l) * exp(-2.38 * d),
      x = (c - h) * 0.49 * exp(-4.53 * d) + (f - c) * 0.135 * exp(-7.9 * d);
    impulse[s] = min(1, d * 21) * (p + x);
  }
  const reflectionTimes = [
    0.0087, 0.0251, 0.0318, 0.0395, 0.0468, 0.0558, 0.0635, 0.0729, 0.087, 0.108, 0.123, 0.147, 0.185,
  ];
  for (let s = 0; s < reflectionTimes.length; s++) {
    const d = timeScale * reflectionTimes[s] + (rightChannel ? 53e-5 : -53e-5) * sin(s * 2.64 + 0.71),
      f = Math.floor(d * sampleRate),
      p = (s % 3 === 1 ? -1 : 1) * (s === 5 ? 2.45 : 1.72 - 0.105 * s);
    for (let x = 0; x < 13; x++) impulse[f + x] += p * exp(-0.28 * x);
  }
  return normalizeTo(impulse, 1);
}
function addDampedTone(buffer, rng, startSec, frequency, decaySec, amplitude, chirp = 0) {
  const startSample = Math.floor(synthRate * startSec),
    endSample = min(buffer.length, startSample + Math.round(6 * synthRate * decaySec)),
    decayPerSample = exp(-1 / (decaySec * synthRate)),
    phaseStep = (tau * frequency) / synthRate,
    chirpStep = (phaseStep * chirp) / synthRate,
    d = sin(chirpStep),
    f = cos(chirpStep);
  let p = 1,
    x = 0,
    b = cos(phaseStep),
    y = sin(phaseStep);
  for (let m = startSample; m < endSample; m++) {
    const g = p,
      k = b;
    p = p * b - x * y;
    x = g * y + x * b;
    b = b * f - y * d;
    y = k * d + y * f;
    buffer[m] += amplitude * (x + (rng() - 0.5) * 0.59);
    amplitude *= decayPerSample;
  }
}
function synthFootstep(rng, wetness, grit, side, speed = 1.48) {
  const speedFactor = min(1, max(0, (speed - 1.18) / 1.45)),
    buffer = allocSeconds(0.59),
    heelOnset = 0.024 + 0.017 * rng(),
    toeOnset = heelOnset + (0.036 + 0.041 * rng()) * (1 - 0.63 * speedFactor),
    scuffOnset = toeOnset + 0.019 + 0.05 * rng(),
    u = 0.59 + 0.64 * rng() + 0.101 * side,
    s = (0.92 - 0.35 * u + 0.31 * rng()) * (1 - 0.37 * speedFactor),
    d = 0.865 + rng() * 0.263 + side * 0.023,
    f = 0.46 + rng() * 1.21,
    decayFor = (z) => exp(-z / synthRate),
    x = decayFor(33 + 12 * speedFactor),
    b = decayFor(28 + 9 * speedFactor),
    y = decayFor(18 + 5 * speedFactor),
    m = decayFor(22),
    g = decayFor(53),
    k = decayFor(46);
  let P = u,
    q = s,
    L = 1,
    M = 1,
    C = 48,
    E = 42,
    T = 0,
    D = 0,
    I = 0,
    W = 0,
    w = 0;
  for (let z = 0; z < buffer.length; z++) {
    const S = z / synthRate,
      F = max(0, S - heelOnset),
      U = max(0, S - toeOnset),
      N = max(0, S - scuffOnset),
      _ = rng() * 2 - 1;
    D += 0.045 * (_ - D);
    T += 0.048 * (D - T);
    I += 0.242 * (_ - I);
    W += 0.74 * (_ - W);
    w += 0.011 * (rng() - 0.5 - w);
    if (F) {
      P *= x;
      C *= g;
    }
    if (U) {
      q *= b;
      E *= k;
    }
    if (N) L *= y;
    M *= m;
    const O = P * min(1, F * (250 + 21 * side)),
      X = q * min(1, U * (128 - 21 * side)),
      ce = min(1, N * 33) * L,
      Le = min(1, S * 43) * M,
      it = sin(tau * d * F * (88 + C)),
      he = sin(tau * d * U * (122 + E)),
      Pn = (0.135 * it + 1.03 * T) * O + (0.053 * he + 0.59 * T) * X,
      kn = (0.19 * D + 0.028 * I) * (O + X),
      Sn = (0.178 * I + 0.057 * (W - I)) * max(0, 1 + 16 * w) * (0.51 * Le + 0.76 * f * ce + 0.26 * X),
      Cn = (0.25 * I + 0.19 * W) * (0.49 * O + 0.61 * X + 1.07 * ce);
    buffer[z] = (Pn + kn) * (0.464 + wetness * 0.054) + 0.186 * Sn + wetness * 0.239 * Cn;
  }
  for (let z = 0; z < 12 + 91 * grit; z++) {
    const S = (rng() < 0.52 ? heelOnset : scuffOnset) + rng() ** 1.25 * 0.158,
      F = (0.004 + rng() ** 2.45 * 0.034) * (1 - 0.9 * S) * (1 - wetness * 0.91),
      U = Math.floor(S * synthRate),
      N = 0.922 + 0.055 * rng();
    let _ = F * 1.19,
      O = 0;
    for (let X = 0; X < 137; X++) {
      O += 0.73 * (rng() * 2 - 1 - O);
      buffer[U + X] += O * _;
      _ *= N;
    }
  }
  if (rng() < 0.18 + 0.52 * grit)
    for (let z = 0; z < 5; z++)
      addDampedTone(
        buffer,
        rng,
        scuffOnset + rng() * 0.21,
        1020 + rng() * 2450,
        0.00157,
        0.005 + rng() * 0.017,
      );
  if (rng() < 0.21 * (1 - grit) * (1 - wetness)) {
    const z = Math.floor(scuffOnset * synthRate),
      S = Math.floor((0.043 + 0.077 * rng()) * synthRate),
      F = 342 + 401 * rng();
    let U = 0,
      N = 0;
    for (let _ = 0; _ < S; _++) {
      const O = _ / S;
      N += 0.32 * (rng() - 0.5 - N);
      U += (tau * F * (1 + 0.21 * sin(O * PI) + N + 0.12 * O)) / synthRate;
      buffer[z + _] += (0.015 + 0.12 * N) * sin(O * PI) ** 2 * (sin(U) + 0.43 * sin(U * 2.01));
    }
  }
  for (let z = 0; z < 83 * wetness; z++) {
    const S = (rng() < 0.58 ? heelOnset : scuffOnset) + rng() ** 1.4 * 0.248,
      F = (0.008 + rng() ** 2 * 0.058) * wetness * (1 - S * 1.52);
    addDampedTone(buffer, rng, S, 410 + rng() ** 1.6 * 3090, 0.0014 + rng() * 0.0057, F, 6 + rng() * 22);
  }
  for (let z = 0; z < buffer.length; z++) {
    const S = buffer[z] * 1.31;
    buffer[z] = S / Math.sqrt(1 + S * S);
  }
  return buffer;
}
function synthCreak(rng, pitch = 1) {
  const buffer = allocSeconds(1.13),
    baseFreq = (125 + 173 * rng()) * pitch;
  let time = 0;
  const hitCount = 4 + Math.floor(rng() * 16);
  for (let i = 0; i < hitCount; i++) {
    const amplitude = (0.33 + rng() * 0.65) * (1 - i / hitCount);
    addDampedTone(buffer, rng, time, baseFreq, 0.019, amplitude * 0.18);
    addDampedTone(buffer, rng, time, baseFreq * 2.73, 0.034, amplitude * 0.098);
    addDampedTone(buffer, rng, time, baseFreq * 4.48, 0.069, amplitude * 0.046);
    addDampedTone(buffer, rng, time, baseFreq * 8.31, 0.013, amplitude * 0.056);
    time += 0.002 + (0.016 + (0.077 * i) / hitCount) * rng();
  }
  return buffer;
}
function synthRattle(rng) {
  const buffer = allocSeconds(1.33),
    duration = 0.35 + 0.52 * rng(),
    baseFreq = 186 + 113 * rng();
  let time = 0.027;
  for (; time < duration;) {
    const r = sin((PI * time) / duration),
      amplitude = r * (0.37 + 0.63 * rng()),
      freq = baseFreq * (0.986 + 0.032 * rng() + 0.036 * r);
    addDampedTone(buffer, rng, time, freq, 0.021, 0.097 * amplitude);
    addDampedTone(buffer, rng, time, freq * 3.14, 0.025, 0.134 * amplitude);
    addDampedTone(buffer, rng, time, freq * 6.93, 0.013, 0.063 * amplitude);
    addDampedTone(buffer, rng, time, freq * 11.6, 0.004, 0.048 * amplitude);
    time += (0.051 - 0.039 * r) * (0.53 + 0.97 * rng());
  }
  for (const r of [0, 0.018, 0.029]) {
    addDampedTone(buffer, rng, time + r, baseFreq * 0.69, 0.035, 0.097);
    addDampedTone(buffer, rng, time + r, baseFreq * 1.84, 0.017, 0.081);
  }
  return normalizeTo(buffer, 3.62);
}
function synthBirdCall(rng) {
  const buffer = allocSeconds(2.6),
    baseFreq = 1340 + 500 * rng(),
    noteCount = 3 + Math.floor(rng() * 4);
  let time = 0.01;
  for (let r = 0; r < noteCount; r++) {
    const noteDuration = 0.07 + rng() * 0.19,
      startSample = Math.floor(time * synthRate),
      noteSamples = Math.floor(noteDuration * synthRate),
      startFreq = baseFreq * (0.82 + 0.53 * rng()),
      sweep = baseFreq * (-0.22 + 0.44 * rng()),
      arch = baseFreq * (0.05 + 0.42 * rng()),
      vibratoDepth = rng() > 0.55 ? 80 + rng() * 185 : 12,
      vibratoRate = 13 + 19 * rng(),
      amplitude = 0.15 + rng() * 0.145;
    let phase = 0,
      jitter = 0;
    for (let y = 0; y < noteSamples && startSample + y < buffer.length; y++) {
      const seconds = y / synthRate,
        progress = y / noteSamples;
      jitter += 0.053 * (rng() - 0.5 - jitter);
      const vibrato = sin(tau * vibratoRate * seconds),
        freq =
          startFreq +
          sweep * progress +
          arch * sin(progress * PI) +
          progress * vibrato * vibratoDepth +
          jitter * 150;
      phase += (tau * freq) / synthRate;
      const envelope = min(1, seconds * 42) * (1 - progress ** 1.65) * (1 - progress * 0.31 * vibrato),
        wave = sin(phase) + 0.118 * sin(phase * 2.004) + jitter * 0.69;
      buffer[startSample + y] += wave * amplitude * envelope;
    }
    time += noteDuration + 0.019 + rng() ** 3 * 0.32;
  }
  return buffer;
}
function synthClothRustle(rng, speed) {
  const buffer = allocSeconds(0.51),
    onset = 0.07 + rng() * 0.094,
    duration = (0.16 + 0.14 * rng()) * min(1.09, 1.65 / speed),
    startSample = Math.floor(onset * synthRate),
    amplitude = 0.4 + rng() * 0.63;
  let h = 0,
    c = 0,
    l = 0;
  for (let u = startSample; u < startSample + synthRate * duration; u++) {
    const s = (u - startSample) / (synthRate * duration),
      d = 2 * rng() - 1;
    h += 0.061 * (d - h);
    c += 0.251 * (d - c);
    l += 0.0085 * (rng() - 0.5 - l);
    const f = sin(PI * s) ** 2 * max(0, 0.84 + 17 * l);
    buffer[u] = f * amplitude * (0.49 * h + 0.22 * (c - h));
  }
  return buffer;
}
function synthDebrisRustle(rng) {
  const buffer = allocSeconds(1.51),
    burstCount = 2 + Math.floor(3 * rng());
  let time = 0.01;
  for (let o = 0; o < burstCount; o++) {
    const startSample = Math.floor(time * synthRate),
      burstSamples = Math.floor((0.087 + 0.257 * rng()) * synthRate);
    let h = 0,
      c = 0,
      l = 0;
    for (let u = 0; u < burstSamples && startSample + u < buffer.length; u++) {
      const s = rng() - 0.5;
      h += 0.21 * (s - h);
      c += 0.84 * (s - c);
      l += 0.007 * (rng() - 0.5 - l);
      const d = sin((PI * u) / burstSamples) ** 2 * max(0, 0.61 + 29 * l);
      buffer[startSample + u] += d * (0.08 * h + 0.27 * (c - h));
    }
    for (let u = 0; u < 13; u++)
      addDampedTone(
        buffer,
        rng,
        time + (rng() * burstSamples) / synthRate,
        890 + 3400 * rng(),
        0.0018,
        0.03 + 0.087 * rng(),
      );
    time += burstSamples / synthRate + 0.14 * rng();
  }
  return normalizeTo(buffer, 2.93);
}
function synthDrip(rng, resonant = false) {
  const buffer = allocSeconds(0.51),
    baseFreq = 630 + 720 * rng();
  addDampedTone(buffer, rng, 0.003, baseFreq, 0.013, 0.193, 13);
  addDampedTone(buffer, rng, 0.011, baseFreq * 1.84, 0.008, 0.076, 8);
  for (let o = 0; o < 7; o++)
    addDampedTone(buffer, rng, 0.003 + 0.033 * rng(), 2100 + 3900 * rng(), 0.0018, 0.026);
  if (rng() < 0.47) addDampedTone(buffer, rng, 0.118 + 0.136 * rng(), baseFreq * 1.22, 0.009, 0.11, 12);
  if (resonant) {
    addDampedTone(buffer, rng, 0.004, 473, 0.034, 0.052);
    addDampedTone(buffer, rng, 0.008, 1473, 0.018, 0.075);
  }
  return buffer;
}
function synthTorchClick(rng, switchOn) {
  const buffer = allocSeconds(0.158);
  let lowNoise = 0,
    highNoise = 0;
  for (let c = 0; c < 0.056 * synthRate; c++) {
    const l = 2 * rng() - 1;
    lowNoise += 0.105 * (l - lowNoise);
    highNoise += 0.58 * (l - highNoise);
    buffer[c] = (0.19 * lowNoise + 0.047 * highNoise) * sin((PI * c) / (0.056 * synthRate)) ** 2;
  }
  const firstClick = 0.009 + rng() * 0.004,
    secondClick = firstClick + (switchOn ? 0.026 : 0.016) + 0.005 * rng(),
    pitch = (switchOn ? 0.89 : 1.15) * (0.96 + 0.08 * rng());
  for (const [c, l] of [
    [firstClick, 0.62],
    [secondClick, 1],
    [secondClick + 0.004, 0.29],
  ]) {
    addDampedTone(buffer, rng, c, 465 * pitch, 0.0045, 0.164 * l);
    addDampedTone(buffer, rng, c, 1745 * pitch, 0.0017, 0.206 * l);
    addDampedTone(buffer, rng, c, 4146 * pitch, 0.00118, 0.16 * l);
    addDampedTone(buffer, rng, c + 0.0013, 246 * pitch, 0.009, 0.073 * l);
  }
  return normalizeTo(buffer, 1.24);
}
const saturate = (value) => Math.max(0, Math.min(1, value));
function wetnessAt(x, z, y) {
  return z < -17.9
    ? 0.19 * saturate(1 - Math.hypot(x + 9.57, z + 24.65) / 1.86) +
        0.12 * saturate(1 - Math.hypot(x - 4.2, z + 28.45) / 1.27)
    : isInPoolBasin(x, z)
      ? saturate((basinPuddleY - y) / 0.034)
      : 0;
}
function earlyReflections(posX, posZ, posY, yaw, crouch) {
  const earHeight = 1.58 - 0.57 * crouch,
    inBasin = posY < -earHeight / 2 && isInPoolBasin(posX, posZ),
    inAnnex = posX > 5.65,
    atAnnexDoor = posY < 0.8 && Math.abs(posZ) < 8 && Math.abs(posZ - Math.round(posZ / 7) * 7) < 1,
    bounds = inBasin
      ? poolBasin
      : posZ < -10.5 && posY < 0.8
        ? wingRoomBounds(posX, posZ)
        : {
            left: inAnnex && !atAnnexDoor ? 5.8 : -14.5,
            right: inAnnex || atAnnexDoor ? 10.3 : 5.5,
            north: inAnnex ? -10.5 : -17.5,
            south: inAnnex ? 10.5 : 17.5,
          },
    reflections = [];
  function addReflection(wallDistance, panAxis) {
    const pathLength = Math.hypot(earHeight, 2 * wallDistance);
    if (pathLength > 13) return;
    const strength = (((inBasin ? 0.255 : 0.18) * earHeight) / pathLength) * saturate((13 - pathLength) / 4),
      pan = (0.84 * panAxis * (2 * wallDistance)) / pathLength;
    reflections.push({
      delay: (pathLength - earHeight) / 343,
      strength: strength,
      pan: pan,
    });
  }
  const panX = Math.cos(yaw),
    panZ = -Math.sin(yaw);
  if (bounds.left > -14.5 || Math.abs(posZ + 1.75) > 1.42) addReflection(bounds.left - posX, panX);
  addReflection(bounds.right - posX, panX);
  addReflection(bounds.north - posZ, panZ);
  if (!inBasin || posX < poolEntrySteps.left || posX > poolEntrySteps.right)
    addReflection(bounds.south - posZ, panZ);
  return reflections;
}
const glideParam = (param, value, time, timeConstant = 0.055) =>
  param.setTargetAtTime(value, time, timeConstant);
class Soundscape {
  constructor(t, n) {
    this.win = t;
    this.onDrip = n;
    this.rng = xorshift(2097458105);
    this.shoes = xorshift(945392159);
    this.clothes = xorshift(850702833);
    this.switches = xorshift(1923901265);
    this.north = xorshift(452746683);
    this.ambient = [];
    this.events = new Set();
    this.playing = false;
  }
  init() {
    const t = this.win.AudioContext || this.win.webkitAudioContext;
    if (!t) return false;
    const n = (this.ctx = new t({
      latencyHint: "interactive",
    }));
    this.master = n.createGain();
    this.master.gain.value = 0;
    const a = n.createBiquadFilter();
    a.type = "highpass";
    a.frequency.value = 36;
    this.master.connect(a).connect(n.destination);
    this.room = n.createGain();
    const o = (i, h) => {
      const c = n.createConvolver(),
        l = n.createGain(),
        u = Math.ceil(n.sampleRate * (h ? nearReverbSeconds : reverbSeconds)),
        s = n.createBuffer(2, u, n.sampleRate);
      for (let d = 0; d < 2; d++) s.copyToChannel(reverbImpulse(n.sampleRate, i, d, h), d);
      c.normalize = false;
      c.buffer = s;
      l.gain.value = h ? 0 : 0.31;
      this.room.connect(l).connect(c).connect(this.master);
      return l;
    };
    this.reflections = o(this.rng, false);
    this.nearRoom = o(this.north, true);
    for (const [i, h, c] of [
      [-5.8, -20.2, false],
      [-16.2, -1.8, true],
      [12.4, 3.8, true],
    ]) {
      const l = this.source(ambientNoiseLoop(this.rng, c), 0, 0, {
        loop: true,
      });
      this.ambient.push({
        x: i,
        z: h,
        leaves: c,
        ...l,
      });
    }
    for (const [i, h, c] of [
      [-14.86, -24.9, true],
      [4.23, -28.35, false],
    ]) {
      const l = c ? ambientNoiseLoop(this.north, true) : resonantDroneLoop(this.north),
        u = this.source(l, 0, 0, {
          loop: true,
        });
      this.ambient.push({
        x: i,
        z: h,
        leaves: c,
        local: true,
        ...u,
      });
    }
    const r = n.currentTime;
    this.nextBird = r + 3.2 + this.rng() * 2.5;
    this.nextCreak = r + 8.2 + this.rng() * 6;
    this.nextDrip = r + 5.3 + this.rng() * 4.7;
    this.nextUpdate = r;
    this.nextRose = 0;
    return true;
  }
  source(t, n, a, { loop: o = false, dry: r = false, filter: i = false, early: h = [] } = {}) {
    const c = this.ctx,
      l = c.createBufferSource();
    l.buffer = c.createBuffer(1, t.length, synthRate);
    l.buffer.copyToChannel(t, 0);
    l.loop = o;
    const u = c.createGain();
    u.gain.value = n;
    const s = c.createStereoPanner();
    s.pan.value = a;
    const d = o || i ? c.createBiquadFilter() : null;
    if (d) {
      d.frequency.value = 1400;
      d.Q.value = -0.5;
      l.connect(d).connect(u);
    } else l.connect(u);
    u.connect(s);
    s.connect(this.master);
    if (!r) u.connect(this.room);
    if (h.length) {
      const f = c.createBiquadFilter();
      f.frequency.value = 3950;
      u.connect(f);
      for (const p of h) {
        const x = c.createDelay(0.04),
          b = c.createGain(),
          y = c.createStereoPanner();
        x.delayTime.value = p.delay;
        b.gain.value = p.strength;
        y.pan.value = p.pan;
        f.connect(x).connect(b).connect(y).connect(this.master);
        l.addEventListener("ended", () => y.disconnect(), {
          once: true,
        });
      }
    }
    if (!o)
      l.addEventListener(
        "ended",
        () => {
          l.disconnect();
          u.disconnect();
          s.disconnect();
        },
        {
          once: true,
        },
      );
    l.start();
    return {
      src: l,
      gain: u,
      panner: s,
      lowpass: d,
    };
  }
  resume() {
    if (!this.playing)
      try {
        if (!this.ctx && !this.init()) return;
        clearTimeout(this.sleep);
        this.playing = true;
        this.ctx.resume().catch(() => {
          this.playing = false;
        });
        glideParam(this.master.gain, 1.28, this.ctx.currentTime, 0.052);
      } catch {
        this.dispose();
      }
  }
  pause() {
    if (this.playing) {
      this.playing = false;
      glideParam(this.master.gain, 0, this.ctx.currentTime, 0.017);
      this.sleep = setTimeout(() => {
        if (!this.playing) this.ctx?.suspend().catch(() => {});
      }, 140);
    }
  }
  dispose() {
    clearTimeout(this.sleep);
    this.playing = false;
    this.ambient.length = 0;
    this.events.clear();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
  step(t, n, a, o, r, i = 0, h = 0) {
    if (!this.playing) return;
    const c = wetnessAt(t, n, i);
    let l;
    if (n < -17.5) {
      const f = wingRoomBounds(t, n);
      l = Math.min(t - f.left, f.right - t, n - f.north, f.south - n);
    } else if (isInPoolBasin(t, n))
      l = Math.min(t - poolBasin.left, poolBasin.right - t, poolBasin.south - Math.abs(n));
    else {
      const f = Math.hypot(t - 1.35, n - Math.round(n / 3.5) * 3.5);
      l = Math.min(14.5 + t, 10.3 - t, Math.abs(t - 5.65), 17.5 - Math.abs(n), f);
    }
    const u = saturate(0.94 - 0.48 * l + 0.17 * this.shoes()),
      s = (0.34 + 0.144 * a) * saturate(a * 2.8) * (1 - 0.34 * r) * (1 - 0.08 * c),
      d = earlyReflections(t, n, i, h, r);
    this.source(synthFootstep(this.shoes, c, u, o, a), s, o * 0.17, {
      early: d,
    });
    this.source(synthClothRustle(this.clothes, a), s * 0.219, -o * 0.23, {
      dry: true,
    });
  }
  flashlight(t) {
    if (this.playing) this.source(synthTorchClick(this.switches, t), 0.36, 0.29);
  }
  pointSound(t, n, a, o, r) {
    const i = this.source(t, 0, 0, {
      filter: true,
    });
    Object.assign(i, {
      x: n,
      z: a,
      y: o,
      level: r,
    });
    this.events.add(i);
    i.src.onended = () => this.events.delete(i);
  }
  dripAt(t, n, a, o, r) {
    this.pointSound(t, n, a, o, r);
    this.onDrip?.(n, a, o);
  }
  northEvents(t, n, a) {
    const o = this.north;
    if (!this.nextRose) {
      this.nextRose = a + 1.4 + o() * 2.7;
      this.nextPipe = a + 3.7 + o() * 4.2;
      this.nextRustle = a + 4.4 + o() * 3.2;
    }
    if (a >= this.nextRose) {
      this.dripAt(synthDrip(o, true), -9.57, -24.65, 0.025, 0.24 + 0.11 * o());
      this.nextRose = a + 1.84 + 4.7 * o() ** 2;
    }
    if (a >= this.nextPipe) {
      this.dripAt(synthDrip(o, true), 4.2, -28.45, 0.025, 0.22 + 0.12 * o());
      this.nextPipe = a + 3.29 + 7.4 * o();
    }
    if (n < -17.9 && a >= this.nextRustle) {
      if (t < -9) this.pointSound(synthCreak(o, 1.28), -9.57, -24.65, 1.997, 0.18);
      else {
        if (t < -3.8) {
          if (n < -24.6) this.pointSound(synthDebrisRustle(o), -6.1, -30.95, 0.92, 0.164);
          else this.pointSound(synthDebrisRustle(o), -6.68, -23.19, 0.035, 0.189);
        } else {
          if (n < -24.6) this.pointSound(synthCreak(o, 0.64), 4.2, -28.45, 1.46, 0.28);
          else this.pointSound(synthRattle(o), -1.52, -21.45, 1.57, 0.243);
        }
      }
      this.nextRustle = a + 7.5 + o() * 12.5;
    }
  }
  update(t, n, a, o = 0, r = 0) {
    if (!this.playing) return;
    const i = this.ctx.currentTime;
    if (i < this.nextUpdate) return;
    this.nextUpdate = i + 0.025;
    const h = this.rng;
    if (i >= this.nextBird) {
      this.pointSound(synthBirdCall(h), h() < 0.72 ? -19 : 14, h() * 38 - 19, 5, 0.177 + 0.081 * h());
      this.nextBird = i + 9 + h() * 19;
    }
    if (i >= this.nextCreak) {
      this.pointSound(
        synthCreak(h),
        h() < 0.6 ? -9.8 : 1.3,
        (Math.floor(h() * 9) - 4) * 3.5,
        7.6,
        0.29 + 0.19 * h(),
      );
      this.nextCreak = i + 14 + h() * 26;
    }
    if (i >= this.nextDrip) {
      this.dripAt(synthDrip(h), -10.5 + 8 * h(), -11.9 + 4.64 * h(), basinPuddleY, 0.21 + 0.09 * h());
      this.nextDrip = i + 6 + h() * 17;
    }
    const c = saturate(6.14 - t),
      l = Math.cos(a),
      u = Math.sin(a),
      s = saturate(-o / 2.72),
      d = saturate(o / galleryFloorY),
      f = saturate((-17.12 - n) / 1.46) * (1 - d),
      p = saturate((-12.55 - n) / 5.9) * (1 - d),
      x = saturate(-8.5 - t),
      b = saturate(-24.1 - n) * saturate(-3.3 - t) * (1 - x);
    if (p > 0) this.northEvents(t, n, i);
    else this.nextRose = 0;
    const y = 0.114 + 0.268 * c + 0.091 * s - 0.042 * d;
    glideParam(this.reflections.gain, y * (1 - 0.89 * f), i, 0.19);
    glideParam(this.nearRoom.gain, 0.14 * (1 - c) + f * (0.316 + 0.148 * x - 0.105 * b), i, 0.14);
    for (const m of this.ambient) {
      const g = Math.hypot(m.x - t, m.z - n, o - 2, 1.5),
        k = m.x < 5 ? c : 1 - c,
        P = 0.82 + 0.28 * Math.sin(0.56 * i + m.x) + 0.26 * Math.sin(0.311 * i + m.z);
      if (m.local) {
        const { gain: pathGain, dx: pathDx, dz: pathDz } = soundPathThroughDoors(t, n, m.x, m.z),
          localPan = (pathDx * l - pathDz * u) / g,
          localLevel = m.leaves
            ? (0.112 * (0.08 + 0.92 * pathGain) * P) / (1 + 0.136 * g)
            : 0.063 * (0.64 + 0.36 * pathGain) * (0.69 + 0.33 * P);
        if (!m.leaves)
          glideParam(m.src.playbackRate, 0.992 + 0.018 * (P - 1) + 0.014 * Math.sin(0.131 * i), i, 0.72);
        glideParam(m.lowpass.frequency, m.leaves ? 375 + 1280 * pathGain * P : 610 + 530 * pathGain, i, 0.22);
        glideParam(m.gain.gain, p * localLevel, i, 0.16);
        glideParam(m.panner.pan, localPan * (m.leaves ? 0.71 : 0.35), i);
        continue;
      }
      const q = ((m.x - t) * l - (m.z - n) * u) / g,
        L = m.leaves ? (0.135 * (0.25 + 0.75 * k) * P) / (1 + g * 0.066) : 0.074 * (0.75 + 0.25 * c) * P,
        M = m.leaves ? 660 + k * (780 + 9200 / g) * P : 650;
      glideParam(m.lowpass.frequency, M * (1 - 0.47 * s - 0.44 * f), i, 0.21);
      glideParam(m.gain.gain, L * (1 - 0.29 * s - 0.79 * f), i, 0.14);
      glideParam(m.panner.pan, q * (m.leaves ? 0.85 : 0.44), i);
    }
    for (const m of this.events) {
      const g = Math.hypot(m.x - t, m.z - n, m.y - (o + 1.58 - 0.57 * r), 1.2),
        { gain: k, dx: P, dz: q } = soundPathThroughDoors(t, n, m.x, m.z),
        L = (P * l - q * u) / g,
        M = m.x < 5 ? c : 1 - c;
      glideParam(m.lowpass.frequency, 410 + 10090 * k, i, 0.034);
      glideParam(m.gain.gain, (k * m.level * (0.38 + 0.62 * M)) / (1 + g * 0.104), i, 0.008);
      glideParam(m.panner.pan, L * 0.81, i);
    }
  }
}
const walkKeys = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "KeyC",
]);
class Walker {
  constructor(t, n, a, o, r) {
    this.camera = t;
    this.canvas = n;
    this.doc = n.ownerDocument;
    this.win = this.doc.defaultView;
    this.onActiveChange = r;
    this.active = false;
    this.audio = true;
    this.disposed = false;
    this.onDrip = null;
    this.sound = new Soundscape(this.win, (c, l, u) => this.onDrip?.(c, l, u));
    this.onStep = null;
    this.motion = new WalkMotion(a, o, (c, l, u, s, d, f) => {
      this.onStep?.(c, l, f, s, u);
      this.sound.step(c, l, u, s, d, f, this.motion.yaw);
    });
    this.pressed = new Set();
    this.stick = null;
    this.drag = null;
    this.locked = false;
    this.previousTouchAction = n.style.touchAction;
    n.style.touchAction = "none";
    this.listeners = new this.win.AbortController();
    const i = (c, l, u) =>
      c.addEventListener(l, u, {
        signal: this.listeners.signal,
      });
    i(this.win, "keydown", (c) => {
      if (!(!this.active || c.defaultPrevented)) {
        if (c.key === "Escape") return this.pause();
        if (!(
          !walkKeys.has(c.code) ||
          c.metaKey ||
          c.altKey ||
          c.target?.isContentEditable ||
          c.target?.matches?.("input, textarea, select")
        )) {
          c.preventDefault();
          this.pressed.add(c.code);
        }
      }
    });
    i(this.win, "keyup", (c) => this.pressed.delete(c.code));
    i(this.win, "blur", () => this.pause());
    i(this.doc, "visibilitychange", () => {
      if (this.doc.hidden) this.pause();
    });
    i(this.doc, "pointerlockchange", () => {
      const c = this.locked;
      this.locked = this.doc.pointerLockElement === this.canvas;
      if (this.locked && !this.active) this.doc.exitPointerLock();
      if (c && !this.locked) this.pause();
    });
    i(this.doc, "mousemove", (c) => {
      if (this.active && this.locked) this.motion.look(c.movementX * 0.00215, c.movementY * 0.00215);
    });
    i(n, "pointerdown", (c) => this.beginDrag(c));
    i(n, "pointermove", (c) => this.moveDrag(c));
    const h = (c) => {
      if (this.stick?.id === c.pointerId) this.stick = null;
      if (this.drag?.id === c.pointerId) this.drag = null;
    };
    for (const c of ["pointerup", "pointercancel", "lostpointercapture"]) i(n, c, h);
    this.motion.pose(t);
  }
  get position() {
    return this.motion.position;
  }
  start() {
    if (!(this.active || this.disposed)) {
      this.active = true;
      if (this.audio) this.sound.resume();
      if (this.canvas.requestPointerLock && this.win.matchMedia("(pointer: fine)").matches)
        try {
          this.canvas
            .requestPointerLock()
            ?.then(() => {
              if (!this.active && this.doc.pointerLockElement === this.canvas) this.doc.exitPointerLock();
            })
            .catch(() => {});
        } catch {}
      this.onActiveChange?.(true);
    }
  }
  clearInput() {
    this.pressed.clear();
    this.drag = this.stick = null;
  }
  pause() {
    if (this.active) {
      this.active = false;
      this.clearInput();
      this.motion.stop();
      this.sound.pause();
      if (this.doc.pointerLockElement === this.canvas) this.doc.exitPointerLock();
      this.onActiveChange?.(false);
    }
  }
  reset() {
    this.clearInput();
    this.motion.reset();
    this.motion.pose(this.camera);
  }
  teleport(t) {
    this.clearInput();
    this.motion.teleport(t);
    this.motion.pose(this.camera);
  }
  setAudio(t) {
    this.audio = !!t;
    if (this.audio && this.active) this.sound.resume();
    else this.sound.pause();
  }
  flashlight(t) {
    if (this.active && this.audio) this.sound.flashlight(t);
  }
  setMotion(t) {
    this.motion.amount = Math.max(0, Math.min(1, t));
  }
  beginDrag(t) {
    if (!this.active || this.locked || t.button !== 0) return;
    const { left: n, width: a, height: o } = this.canvas.getBoundingClientRect(),
      r = {
        id: t.pointerId,
        x: t.clientX,
        y: t.clientY,
      },
      i = t.pointerType === "touch";
    if (i && t.clientX - n < a / 2 && !this.stick) {
      const h = Math.max(38, Math.min(78, Math.min(a, o) * 0.14));
      this.stick = {
        ...r,
        radius: h,
        right: 0,
        forward: 0,
      };
    } else if (!this.drag)
      this.drag = {
        ...r,
        scale: i ? 2.7 / Math.max(320, Math.min(a, o)) : 0.0034,
      };
    else return;
    this.canvas.setPointerCapture(t.pointerId);
    t.preventDefault();
  }
  moveDrag(t) {
    if (!this.active || this.locked) return;
    const n = this.stick,
      a = this.drag;
    if (t.pointerId === n?.id) {
      const o = t.clientX - n.x,
        r = t.clientY - n.y,
        i = Math.hypot(o, r),
        h = Math.min(1, Math.max(0, (i / n.radius - 0.085) / 0.915));
      n.right = (h * o) / (i || 1);
      n.forward = (-h * r) / (i || 1);
      if (i > n.radius) {
        n.x = t.clientX - n.right * n.radius;
        n.y = t.clientY + n.forward * n.radius;
      }
    } else {
      if (t.pointerId === a?.id) {
        this.motion.look((t.clientX - a.x) * a.scale, (t.clientY - a.y) * a.scale);
        a.x = t.clientX;
        a.y = t.clientY;
      }
    }
  }
  update(t) {
    if (!this.active || !Number.isFinite(t) || t <= 0) return;
    const n = this.pressed,
      a = this.stick;
    this.motion.advance(t, {
      forward: n.has("KeyW") - n.has("KeyS") + (a?.forward || 0),
      right: n.has("KeyD") - n.has("KeyA") + (a?.right || 0),
      turn: n.has("ArrowRight") - n.has("ArrowLeft"),
      tilt: n.has("ArrowDown") - n.has("ArrowUp"),
      quick: n.has("ShiftLeft") || n.has("ShiftRight"),
      low: n.has("KeyC") || n.has("ControlLeft") || n.has("ControlRight"),
    });
    this.motion.pose(this.camera);
    this.sound.update(this.position.x, this.position.z, this.motion.yaw, this.position.y, this.motion.crouch);
  }
  dispose() {
    if (!this.disposed) {
      this.disposed = true;
      this.pause();
      this.listeners.abort();
      this.canvas.style.touchAction = this.previousTouchAction;
      this.sound.dispose();
    }
  }
}
function buildBeamProfile(size = 384) {
  const pixels = new Uint8Array(4 * size * size),
    smoothstep = (row, col, nx) => {
      const ny = Math.max(0, Math.min(1, (row - col) / (nx - col)));
      return ny * ny * (3 - 2 * ny);
    };
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const nx = ((col + 0.5) * 2) / size - 1,
        ny = ((row + 0.5) * 2) / size - 1,
        angle = Math.atan2(ny, nx),
        wobble =
          Math.sin(angle * 19) * 0.003 + Math.cos(angle * 7) * 0.006 + 0.012 * Math.sin(3 * angle + 0.61),
        radius = Math.hypot(nx, ny) * (1 + wobble),
        offset = (row * size + col) * 4,
        core = Math.exp(-((radius / 0.276) ** 3)) * 0.67 + 0.23 * Math.exp(-2.44 * radius * radius),
        ring = Math.exp(-(((radius - 0.438 - 0.005 * Math.sin(angle * 4)) / 0.029) ** 2)),
        outerRing = Math.exp(-(((radius - 0.81 - wobble) / 0.051) ** 2)),
        ripple =
          (0.042 + 0.016 * Math.cos(21 * radius + 0.2 * Math.cos(angle * 7))) * Math.min(1, radius * 2),
        spokes = 0.986 + 0.014 * Math.cos(37 * angle) * Math.min(1, radius * 4),
        falloff =
          (0.74 * smoothstep(1 - radius, 0.025, 0.395) + 0.26 * smoothstep(1 - radius, 0.104, 0.184)) *
          spokes,
        brightness = core + ripple,
        rgb = [
          0.872 * brightness + 0.041 * ring + 0.009 * outerRing,
          0.964 * brightness + 0.036 * ring + 0.014 * outerRing,
          1.076 * brightness + 0.022 * ring + 0.025 * outerRing,
        ];
      for (let g = 0; g < 3; g++) pixels[offset + g] = Math.min(255, Math.round(255 * falloff * rgb[g]));
      pixels[offset + 3] = 255;
    }
  return pixels;
}
function createOpticsTable(glazeTable, shadowRanks) {
  if (shadowRanks && shadowRanks.byteLength !== 128 * 256 * 4) throw Error("Incorrect shadow ranks");
  if (glazeTable.byteLength !== 16384 * 4) throw Error("Incorrect glaze table size");
  const beamProfile = buildBeamProfile(),
    pixels = new Uint8Array(512 * 384 * 4);
  for (let row = 0; row < 384; row++) {
    pixels.set(beamProfile.subarray(row * 1536, (row + 1) * 1536), row * 2048);
    if (row >= 128 && shadowRanks)
      pixels.set(shadowRanks.subarray((row - 128) * 512, (row - 127) * 512), row * 2048 + 1536);
    if (row < 128) pixels.set(glazeTable.subarray(row * 512, (row + 1) * 512), row * 2048 + 1536);
  }
  const texture = new DataTexture(pixels, 512, 384);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
function createNoiseTexture() {
  const pixels = new Uint8Array(1048576),
    random = createMulberry32Rng(4392884),
    lerp = (channel, accum, amplitude) => channel + (accum - channel) * amplitude;
  for (let channel = 0; channel < 4; channel++) {
    const accum = new Float32Array(262144);
    let amplitude = 1,
      totalWeight = 0;
    for (let l = [4, 8, 2, 64][channel]; l <= 512; l *= 2) {
      const lattice = Float32Array.from(
        {
          length: l * l,
        },
        random,
      );
      for (let row = 0; row < 512; row++) {
        const fy = (row * l) / 512,
          row0 = (fy | 0) * l,
          row1 = (((fy + 1) | 0) % l) * l;
        let ty = fy % 1;
        ty *= ty * (3 - 2 * ty);
        for (let col = 0; col < 512; col++) {
          const fx = (col * l) / 512,
            col0 = fx | 0,
            col1 = (col0 + 1) % l;
          let tx = fx % 1;
          tx *= tx * (3 - 2 * tx);
          accum[row * 512 + col] +=
            lerp(
              lerp(lattice[row0 + col0], lattice[row0 + col1], tx),
              lerp(lattice[row1 + col0], lattice[row1 + col1], tx),
              ty,
            ) * amplitude;
        }
      }
      totalWeight += amplitude;
      amplitude *= [0.59, 0.78, 0.51, 0.63][channel];
    }
    for (let l = 0; l < accum.length; l++)
      pixels[l * 4 + channel] = Math.max(0, Math.min(255, 128 + (accum[l] / totalWeight - 0.5) * 410));
  }
  const o = new DataTexture(pixels, 512, 512);
  o.wrapS = o.wrapT = RepeatWrapping;
  o.minFilter = LinearMipMapLinearFilter;
  o.magFilter = LinearFilter;
  o.generateMipmaps = true;
  o.needsUpdate = true;
  return o;
}
async function fetchLightField(versionQuery, fieldName) {
  const response = await fetch("./light/" + fieldName + ".bin.gz" + versionQuery);
  if (!response.ok) throw Error("Missing lighting field " + fieldName);
  let buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
    buffer = await new Response(stream).arrayBuffer();
  }
  return buffer;
}
async function loadProbeVolume(versionQuery, grid, fieldName) {
  const buffer = await fetchLightField(versionQuery, fieldName),
    [sizeX, sizeY, sizeZ] = grid.size;
  if (buffer.byteLength !== sizeX * sizeY * sizeZ * 6 * 4) throw Error("Invalid irradiance volume");
  const texture = new Data3DTexture(new Uint8Array(buffer), sizeX * 2, sizeY * 3, sizeZ);
  texture.format = RGBAFormat;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
async function loadSurfaces(world, renderer, onProgress, limitSize = false) {
  const requests = new Map(),
    request = (m, g = "color", k = false) => {
      if (!(!m || requests.has(m)))
        requests.set(m, {
          mode: g,
          repeat: k,
        });
    };
  for (const m of world.batches) {
    const { name: g, userData: k } = m.material,
      P = !!k.repeat || !!SURFACE_MATERIAL_TABLE[g] || g === "yardPaving";
    request(k.map, "color", P);
    request(k.normalMap, "normal", P);
  }
  request("/light/irradiance.webp", "bake");
  request("/light/specular.webp", "spec");
  request("/surface/weather.webp");
  request("/surface/weather-n.webp", "normal");
  request("/surface/hardware-n.webp", "normal", true);
  request("/surface/traces.webp", "normal", true);
  const textures = new Map();
  let loadedCount = 0;
  const totalCount = requests.size + 4,
    tick = () => onProgress?.(++loadedCount / totalCount),
    versionQuery = world.atlas.signature ? "?v=" + world.atlas.signature : "",
    opticsPromise = Promise.all(
      ["glaze", "stipple"].map(async (m) => {
        const g = await fetch("./surface/" + m + ".bin");
        if (!g.ok) throw Error("Missing " + m + " table");
        return new Uint8Array(await g.arrayBuffer());
      }),
    ).then((m) => {
      const g = createOpticsTable(...m);
      tick();
      return g;
    }),
    contactsPromise = fetchLightField(versionQuery, "contact").then((m) => {
      world.contacts = applyContactShadowBake(world, m);
      if (!world.contacts) console.warn("New props are using ambient probes until the next bake");
      tick();
    }),
    volumePromise = loadProbeVolume(versionQuery, LIGHT_VOLUME_GRID, "volume").then((m) => (tick(), m)),
    gardenPromise = loadProbeVolume(versionQuery, GARDEN_LIGHT_GRID, "garden").then((m) => (tick(), m)),
    queue = [...requests.entries()],
    drainQueue = async () => {
      for (; queue.length;) {
        const [m, { mode: g, repeat: k }] = queue.shift(),
          P = g === "bake" || g === "spec",
          response = await fetch("." + m + (P ? versionQuery : ""));
        if (!response.ok) throw Error("Missing " + m);
        let bitmap = await createImageBitmap(await response.blob(), {
          imageOrientation: P ? "none" : "flipY",
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        });
        if (limitSize && !P && Math.max(bitmap.width, bitmap.height) > 1024) {
          const C = 1024 / Math.max(bitmap.width, bitmap.height),
            resized = await createImageBitmap(bitmap, {
              resizeWidth: Math.round(C * bitmap.width),
              resizeHeight: Math.round(C * bitmap.height),
              resizeQuality: "high",
              premultiplyAlpha: "none",
              colorSpaceConversion: "none",
            });
          bitmap.close();
          bitmap = resized;
        }
        const texture = new Texture(bitmap);
        texture.name = m;
        texture.flipY = false;
        texture.colorSpace = g === "color" ? SRGBColorSpace : NoColorSpace;
        if (k) texture.wrapS = texture.wrapT = RepeatWrapping;
        if (P) {
          if (g === "spec" && (bitmap.width !== 1280 || bitmap.height !== 1984))
            throw Error("Incorrect specular atlas size");
          if (
            g === "bake" &&
            (bitmap.width !== world.atlas.width || bitmap.height !== world.atlas.height * 2)
          )
            throw Error("Lighting layout changed. Re-run npm run bake.");
          texture.generateMipmaps = false;
          texture.minFilter = LinearFilter;
        } else texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate = true;
        texture.onUpdate = (C) => {
          C.image.close();
          C.onUpdate = null;
        };
        renderer.initTexture(texture);
        textures.set(m, texture);
        tick();
      }
    };
  await Promise.all([
    ...Array.from(
      {
        length: 8,
      },
      drainQueue,
    ),
    volumePromise,
    gardenPromise,
    opticsPromise,
    contactsPromise,
  ]);
  const noise = createNoiseTexture();
  return {
    textures: textures,
    noise: noise,
    optics: await opticsPromise,
    volume: await volumePromise,
    garden: await gardenPromise,
    atlas: textures.get("/light/irradiance.webp"),
  };
}
const surfaceFamilies = {
  polyfilm: 1,
  "litter-polyfilm": 1,
  castEnamel: 2,
  "litter-kraft": 3,
  metal: 4,
  plastic: 5,
  gloss: 6,
  matte: 7,
  "litter-packaging": 8,
  "litter-film": 9,
  "litter-rags": 10,
  fabric: 10,
  "squat-fabric": 10,
  "poolprops-canvas": 10,
  "gallery-lin": 10,
  "squat-rug": 10,
  iron: 11,
  rust: 11,
  "annex-steel": 11,
  "annex-enamel": 11,
  "litter-papers": 12,
  recepPapier: 12,
  "annex-papers": 12,
  "infirmary-forms": 12,
  "poolprops-tickets": 12,
  "squat-printed": 12,
  "infirmary-fieldbook": 12,
};
function surfaceFamily(materialName) {
  const family = surfaceFamilies[materialName] ?? 0;
  let normalPath = null;
  if (family === 9) normalPath = "/surface/polyfilm-n.webp";
  else {
    if (family === 10) normalPath = "/surface/fabric-n.webp";
    else {
      if (family === 12) normalPath = "/surface/paper-n.webp";
      else {
        if (family >= 4) normalPath = "/surface/hardware-n.webp";
      }
    }
  }
  return {
    family: family,
    path: normalPath,
  };
}
function addEdgeMargins(geometry) {
  const positions = geometry.attributes.position,
    normals = geometry.attributes.normal,
    indices = geometry.index.array,
    valence = new Uint8Array(positions.count);
  for (const s of indices) {
    if (valence[s] < 3) valence[s]++;
  }
  const origin = new Vector3(),
    normal = new Vector3(),
    scratch = new Vector3(),
    edges = [null, new Vector3(), new Vector3(), new Vector3()];
  let margins,
    quadCount = 0;
  for (let s = 0; s < indices.length - 5; s += 3) {
    const d = indices[s],
      f = indices[s + 1],
      p = indices[s + 2],
      x = indices[s + 3],
      b = indices[s + 4],
      y = indices[s + 5],
      base = Math.min(d, f, p, x, b, y);
    if (
      Math.max(d, f, p, x, b, y) - base !== 3 ||
      valence[base] + valence[base + 1] + valence[base + 2] + valence[base + 3] !== 6 ||
      ((1 << (d - base)) |
        (1 << (f - base)) |
        (1 << (p - base)) |
        (1 << (x - base)) |
        (1 << (b - base)) |
        (1 << (y - base))) !==
        15
    )
      continue;
    origin.fromBufferAttribute(positions, base);
    normal.fromBufferAttribute(normals, base);
    let diagonal = 1,
      coplanar = true;
    for (let D = 1; D <= 3; D++) {
      if (normal.dot(scratch.fromBufferAttribute(normals, base + D)) < 0.99999) {
        coplanar = false;
        break;
      }
      edges[D].fromBufferAttribute(positions, base + D).sub(origin);
      if (edges[D].lengthSq() > edges[diagonal].lengthSq()) diagonal = D;
    }
    if (!coplanar) continue;
    const sideA = (diagonal % 3) + 1,
      sideB = (sideA % 3) + 1,
      lengthA = edges[sideA].length(),
      lengthB = edges[sideB].length();
    if (
      lengthA < 0.0016 ||
      lengthB < 0.0016 ||
      lengthA > 2 ||
      lengthB > 2 ||
      Math.abs(edges[sideA].dot(edges[sideB])) > 0.002 * lengthA * lengthB ||
      scratch.addVectors(edges[sideA], edges[sideB]).distanceToSquared(edges[diagonal]) > 1e-10
    )
      continue;
    if (!margins) margins = new Uint16Array(positions.count * 4);
    const packedA = Math.round(lengthA * 32767.5),
      packedB = Math.round(lengthB * 32767.5),
      offset = base * 4;
    margins[offset + 1] =
      margins[offset + 4 * diagonal] =
      margins[offset + 4 * sideA] =
      margins[offset + 4 * sideB + 1] =
        packedA;
    margins[offset + 3] =
      margins[offset + 4 * diagonal + 2] =
      margins[offset + 4 * sideA + 3] =
      margins[offset + 4 * sideB + 2] =
        packedB;
    quadCount++;
    s += 3;
  }
  if (margins) geometry.setAttribute("margins", new BufferAttribute(margins, 4, true));
  return quadCount;
}
function toHalfFloat(attribute) {
  const source = attribute.array,
    half = new Float16BufferAttribute(source.length, attribute.itemSize);
  for (let a = 0; a < source.length; a++) half.array[a] = DataUtils.toHalfFloat(source[a]);
  return half;
}
function packBatchStreams(world) {
  let savedBytes = 0,
    edgeCount = 0;
  for (const { geometry: geometry, material: material } of world.batches) {
    const attributes = geometry.attributes;
    if (attributes.normal.normalized) continue;
    const { family: family } = surfaceFamily(material.name);
    if (
      !material.transparent &&
      !material.alphaTest &&
      ([4, 5, 6, 7, 11].includes(family) || material.name === "wood")
    ) {
      edgeCount += addEdgeMargins(geometry);
      if (attributes.margins) savedBytes -= attributes.margins.array.byteLength;
    }
    const normals = attributes.normal.array,
      packedNormals = new Int16Array(normals.length);
    for (let s = 0; s < normals.length; s++)
      packedNormals[s] = Math.round(32767 * Math.max(-1, Math.min(normals[s], 1)));
    geometry.setAttribute("normal", new BufferAttribute(packedNormals, 3, true));
    geometry.setAttribute("color", toHalfFloat(attributes.color));
    savedBytes += packedNormals.byteLength * 2;
    const lightData = attributes.lightData.array;
    let hasChart = false;
    for (let s = 0; s < lightData.length; s += 3)
      if (lightData[s] >= 0) {
        hasChart = true;
        break;
      }
    if (!hasChart) {
      geometry.setAttribute("lightData", toHalfFloat(attributes.lightData));
      savedBytes += lightData.byteLength / 2;
    }
  }
  return {
    saved: savedBytes,
    edges: edgeCount,
  };
}
function jitterPattern(count) {
  const stride = {
    8: 3,
    16: 7,
    32: 13,
    64: 27,
  }[count];
  if (!stride) throw Error("Use 8, 16, 32 or 64 samples");
  return Array.from(
    {
      length: count,
    },
    (n, a) => [(a + 0.5) / count - 0.5, (((a * stride + count / 2) % count) + 0.5) / count - 0.5],
  );
}
function apertureOffset(index, count, aspect, fov, fStop) {
  if (!fStop) return [0, 0];
  const apertureScale = 0.018 / (aspect * Math.tan((fov * Math.PI) / 360)),
    ring = index % (count / 2),
    radius =
      (apertureScale / (2 * fStop)) * Math.sqrt(((ring + 0.5) * 2) / count) * (index < count / 2 ? 1 : -1),
    angle = ring * 2.399963229728653;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
}
function waitForGpu(gl) {
  if (gl.isContextLost()) throw Error("Graphics context lost");
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw Error("Unable to queue photograph");
  gl.flush();
  return new Promise((resolve, reject) => {
    const poll = () => {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        requestAnimationFrame(poll);
        return;
      }
      gl.deleteSync(fence);
      if (status === gl.WAIT_FAILED) reject(Error("Camera exposure interrupted"));
      else resolve();
    };
    requestAnimationFrame(poll);
  });
}
async function takePhotograph(
  pipeline,
  camera,
  time,
  {
    samples = 16,
    pause = 0,
    type = "image/png",
    quality = 0.96,
    onProgress: onProgress,
    focus = 1,
    fStop = 0,
  } = {},
) {
  const jitter = jitterPattern(samples),
    { renderer: renderer, width: width, height: height, settings: baseSettings } = pipeline,
    gl = renderer.getContext(),
    settings = {
      ...baseSettings,
      temporal: true,
      hdr: false,
      still: true,
    };
  if (!(focus > 0 && fStop >= 0)) throw Error("Invalid lens focus or aperture");
  const lensCamera = camera.clone();
  pipeline.reset();
  try {
    for (let sampleIndex = 0; sampleIndex < samples; sampleIndex++) {
      if (width !== pipeline.width || height !== pipeline.height)
        throw Error("Window resized during exposure");
      const isLast = sampleIndex === samples - 1,
        [offsetX, offsetY] = apertureOffset(sampleIndex, samples, camera.aspect, camera.fov, fStop);
      lensCamera.position.copy(camera.position);
      lensCamera.translateX(offsetX);
      lensCamera.translateY(offsetY);
      pipeline.render(lensCamera, time, 0, {
        offset: jitter[sampleIndex],
        settings: settings,
        last: isLast,
        shiftX: offsetX / focus,
        shiftY: offsetY / focus,
      });
      onProgress?.(sampleIndex + 1, samples);
      if (isLast)
        return await new Promise((resolve, reject) =>
          renderer.domElement.toBlob(
            (blob) => {
              if (blob) resolve(blob);
              else reject(Error("Could not encode photograph"));
            },
            type,
            quality,
          ),
        );
      await waitForGpu(gl);
      if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
    }
  } finally {
    pipeline.reset();
  }
}
const uniform = (value) => ({
  value: value,
});
function createTarget(width = 1, height = 1, withDepth = false, count = 1) {
  const target = new WebGLRenderTarget(width, height, {
    type: HalfFloatType,
    depthBuffer: withDepth,
    count: count,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  if (withDepth) target.depthTexture = new DepthTexture(width, height, UnsignedIntType);
  return target;
}
function rawMaterial(vertexShader, fragmentShader, uniforms, options = {}) {
  return new RawShaderMaterial({
    vertexShader: vertexShader,
    fragmentShader: fragmentShader,
    uniforms: uniforms,
    glslVersion: GLSL3,
    ...options,
  });
}
const fullscreenTriangle = new BufferGeometry();
fullscreenTriangle.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const fullscreenCamera = new Camera(),
  fullscreenVertexShader = `
precision highp float;
in vec3 position;
out vec2 uv;
void main(){
  uv=position.xy*.5+.5;
  gl_Position=vec4(position.xy,1.,1.);
}`;
function fullscreenPass(fragmentShader, uniforms) {
  const material = rawMaterial(fullscreenVertexShader, fragmentShader, uniforms, {
      depthTest: false,
      depthWrite: false,
    }),
    mesh = new Mesh(fullscreenTriangle, material);
  mesh.frustumCulled = false;
  return {
    uniforms: uniforms,
    material: material,
    render(renderer, target = null) {
      renderer.setRenderTarget(target);
      renderer.render(mesh, fullscreenCamera);
    },
  };
}
const surfaceVertexShader = `precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
in vec3 color;
in vec2 uv;
in vec3 lightData;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
out vec3 vLight;
#if EDGE_FINISH
in vec4 margins;
out vec4 vMargins;
#endif
void main(){
  #if EDGE_FINISH
  vMargins=margins*2.;
  #endif
  vWorld=position;
  vNormal=normal;
  vColor=color;
  vUV=uv;
  vLight=lightData;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}
`,
  surfaceFragmentTemplate = `in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;
in vec3 vLight;
#if EDGE_FINISH
in vec4 vMargins;
#endif
out vec4 fragColor;
uniform vec3 cameraPosition;
uniform sampler2D albedoMap;
uniform sampler2D normalMap;
uniform sampler2D microMap;
uniform sampler2D bleedMap;
uniform sampler2D atlas;
uniform sampler3D volume;
uniform sampler2D mirrorMap;
uniform mat4 mirrorVP;
uniform vec4 mirrorRegion;
uniform float roughness,metalness,opacity,alphaTest,gain,normalGain;
uniform float reflectionPass;
uniform int propFamily;
uniform float indirect;
const int kind=SURFACE;
uniform float shadowPhase;
uniform bool hasMap,hasNormal,exterior;
uniform vec2 shadowStep;
uniform vec3 gridOrigin,gridSize,sunRight,sunUp;
uniform float gridStep,shadowTexel;
uniform bool hasReflection,earlyShadow;
uniform sampler2D weather,weatherN,traces;
uniform vec4 stepWave[6],drip[3];

#if SURFACE == 12
uniform vec4 courtBounds[2],courtCharts[2];
#endif
vec4 sideLight(vec3 p,float axis,float cosine){
  float side=step(cosine,0.);
  return texture(volume,vec3((p.x+side)*.5,(p.y+axis*.5)/3.,p.z));
}

// The probe field stores the six lobes of an ambient cube, with cosine
// weighting already integrated. Blend at the perturbed shading normal.
vec3 probeLight(vec3 P,vec3 n) {
  vec3 dims=gridSize;
  vec3 p=clamp((P-gridOrigin)/gridStep+.5,vec3(.5),dims-.5)/dims;
  vec4 a=sideLight(p,0.,n.x);
  vec4 b=sideLight(p,2.,n.y);
  vec4 c=sideLight(p,4.,n.z);
  vec3 w=n*n;
  return 2.*(w.x*a.rgb*a.rgb*mix(a.a,1.,indirect)+
             w.y*b.rgb*b.rgb*mix(b.a,1.,indirect)+
             w.z*c.rgb*c.rgb*mix(c.a,1.,indirect));
}

vec3 chartLight(vec2 tex,vec3 N,vec3 detail) {
  vec2 uv=tex*vec2(1.,.5);
  vec4 skylight=texture(atlas,uv);
  vec4 bounce=texture(atlas,uv+vec2(0.,.5));
  // The two atlas alpha channels are a signed, local derivative of
  // irradiance. Tilt bevels and cracks into the actual incoming light.
  vec3 up=abs(N.y)>.8?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec3 U=normalize(cross(up,N)),W=cross(N,U);
  vec2 slope=(vec2(skylight.a,bounce.a)*255.-128.)/63.;
  if(min(skylight.a,bounce.a)>.999)slope=vec2(0.); // legacy RGB atlases
  float response=dot(N,detail)+dot(slope,vec2(dot(U,detail),dot(W,detail)));
  return 2.*(skylight.rgb*skylight.rgb+bounce.rgb*bounce.rgb*indirect)*
      clamp(response,.36,1.75);
}

vec3 bounceLight(vec3 P, vec3 N, vec3 detail) {
  if(exterior){
    vec3 q=P+N*.278;
    q.y=max(q.y,gridOrigin.y);
    vec3 irradiance=probeLight(q,detail);
    #if SURFACE == 12
    int court=P.x<.0?0:1;
    vec4 bounds=courtBounds[court];
    vec2 coord=vec2(P.z-bounds.y,bounds.x-P.x)/bounds.wz;
    float edge=max(abs(coord.x-.5),abs(coord.y-.5));
    if(edge<.5){
      vec4 c=courtCharts[court];
      vec3 pavement=chartLight(c.xy+c.zw*coord,N,detail);
      irradiance=mix(pavement,irradiance,smoothstep(.458,.5,edge));
    }
    #endif
    // Fade back into the open sky beyond the sampled courts. Near the pool
    // the occupation of each sky lobe is traced through branches and walls.
    vec3 edgeDistance=min(P-gridOrigin,gridOrigin+gridStep*(gridSize-1.)-P);
    float cover=smoothstep(.1,2.4,min(edgeDistance.x,edgeDistance.z));
    vec3 farSky=mix(vec3(.19,.178,.14),vec3(.52,.67,1.),.5+.5*detail.y);
    return mix(farSky,irradiance*1.13,.955*cover);
  }
  if(vLight.x>=0.)return chartLight(vLight.xy,N,detail);
  vec3 q=P+N*.072;
  // Constrain the lookup to the appropriate side of the solid boundary.
  bool annex=q.x>5.65;
  float arch=(q.x+4.5)*.1;
  bool wing=P.z< -17.7;
  float upper=annex?3.26:wing?3.88:11.-3.4*arch*arch;
  bool basinSurface=P.y<-.01&&abs(P.x+6.5)<5.11&&abs(P.z)<12.6;
  float floorY=basinSurface?clamp(-2.72+(q.z+6.5)/7.5,-2.72,-1.12):0.;
  q.y=clamp(q.y,floorY+.147,upper);
  float limit=annex?10.32:17.335;
  bool portal=abs(P.x+6.40)<1.07&&P.y<2.45;
  q.z=wing?clamp(q.z,-31.33,portal?-17.6:-18.046):clamp(q.z,portal?-17.92:-limit,limit);
  q.x=annex?clamp(q.x,5.95,10.14):clamp(q.x,-14.35,5.34);
  if(basinSurface){
    q.x=clamp(q.x,-11.34,-1.66);
    q.z=clamp(q.z,-12.34,12.34);
  }
  if(P.x>1.15&&!annex&&q.y>3.9)q.y=P.y>4.5?max(q.y,4.78):min(q.y,4.18);
  return probeLight(q,detail);
}

// Derivative tangent frame avoids a second authored tangent stream and
// supports the mirrored, metre-scaled UV islands used by the architecture.
vec3 mappedNormal(vec3 N,vec3 ts, vec3 dpdx, vec3 dpdy,vec2 du,vec2 dv) {
  vec3 c1=cross(dpdy,N),c2=cross(N,dpdx);
  vec3 T=c1*du.x+c2*dv.x;
  vec3 B=c1*du.y+c2*dv.y;
  float m=inversesqrt(max(1.e-24,max(dot(T,T),dot(B,B))));
  return normalize(ts.x*T*m+ts.y*B*m+max(.18,ts.z)*N);
}

float penumbra(vec3 P,vec3 N,float cosine) {
  // A bilinear depth comparison tests the same reference against four
  // neighbours. Bound their displacement along the surface normal. At
  // grazing angles a constant world bias leaves a stationary crosshatch.
  vec2 gradient=vec2(dot(sunRight,N),dot(sunUp,N));
  float footprint=shadowTexel*(abs(gradient.x)+abs(gradient.y));
  float offsetN=clamp(footprint,.003,.018);
  vec3 q=(sunMatrix*vec4(P+N*offsetN,1.)).xyz;
  q.z-=.000007+.000009*(1.-cosine);
  if(any(greaterThan(abs(q.xy-.5),vec2(.497))))return 1.;
  if(exterior) return texture(shadowMap,q);
  #if SURFACE == 13 && FINE
  return visibility(q);
  #endif
  if(reflectionPass>.5) return visibility(q);
  vec2 slope=gradient*(.01*shadowTexel/max(.084,cosine));
  vec4 center=texture(shadowData,q.xy);
  // R is the high depth byte. Account for the entire unknown low byte,
  // receiver-plane shift and a roundoff guard. The fallback is exact PCF.
  if(earlyShadow&&q.z>center.a+.0041+16.*length(slope))return 0.;
  // A finite solar disc. Estimate the distance to the caster and project
  // its soft edge onto the local receiver plane. This keeps contact edges
  // tight even when the nearby window bar casts a much broader shadow.
  float a=samplePhase(gl_FragCoord.xy,int(shadowPhase))*6.2831853;
  float s=sin(a),c=cos(a);
  mat2 rot=mat2(c,s,-s,c);
  float total=0.,blockers=0.;
  float pen=clamp(.055/shadowTexel,2.,10.);
  for(int i=0;i<6;i++) {
    vec2 delta=rot*vec2(cos(float(i)*2.39996323),sin(float(i)*2.39996323))*sqrt(float(i)*.187)*pen;
    vec2 depth=texture(shadowData,q.xy+delta*shadowStep).rg;
    float dz=q.z+dot(delta,slope)-dot(depth,vec2(1.,1./255.));
    float valid=step(.00017,dz);
    total+=max(0.,dz)*valid;
    blockers+=valid;
  }
  float distCaster=100.*total/max(1.,blockers);
  pen=clamp(.64+.00465*distCaster/shadowTexel,.85,16.);
  float value=texture(shadowMap,q)*center.b;
  for(int i=0;i<12;i++){
    float angle=float(i)*2.39996323;
    vec2 offset=rot*(vec2(cos(angle),sin(angle))*sqrt(float(i)+.5)*.289)*pen;
    value+=visibility(q+vec3(shadowStep*offset,dot(offset,slope)));
  }
  return value/13.;
}

vec3 fresnel(vec3 base,float a){
  float m=sat(1.-a),m2=m*m;
  return base+(1.-base)*m2*m2*m;
}
vec3 microfacet(vec3 base,vec3 N,vec3 H, vec3 V, float nl,float r) {
  float nv=max(.01,dot(N,V)), nh=max(0.,dot(H,N)),vh=sat(dot(V,H));
  float a2=r*r*r*r;
  float q=nh*nh*(a2-1.)+1.;
  float D=a2/(q*q);
  float G=.5/max(.0001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
  return fresnel(base,vh)*min(15.,G*D);
}

#include <finish>
#if SURFACE == 0
#include <props>
#endif
#include <handlight>
#if SURFACE != 4
uniform float environmentGain;
#include <specular>
#endif

float basin(vec2 p,vec2 center,vec2 radii) {
  vec2 q=(p-center)/radii;
  return 1.-dot(q,q);
}
vec2 wetPatch(vec3 p, vec3 dc, vec4 variation) {
  vec2 xz=p.xz;
  float pool=basin(xz,vec2(-2.31,13.43),vec2(1.54,.71));
  if(vLight.z>4.5&&vLight.z<7.5){
    pool=basin(xz,vec2(-8.5,8.48),vec2(1.66,1.67));
    pool=max(pool,basin(xz,vec2(-5.71,7.),vec2(1.33,.81)));
    pool=max(pool,basin(xz,vec2(-10.87,10.65),vec2(.77,1.48)));
    pool=max(pool,basin(xz,vec2(-2.11,9.52),vec2(.55,.94)));
  }else{
    pool=max(pool,basin(xz,vec2(-9.57,-24.65),vec2(.46,.79)));
    pool=max(pool,basin(xz,vec2(4.2,-28.45),vec2(.64,.42)));
    pool=max(pool,basin(xz,vec2(-6.42,-20.3),vec2(1.33,1.10)));
    pool=max(pool,basin(xz,vec2(1.48,-29.12),vec2(2.40,1.67)));
    pool=max(pool,basin(xz,vec2(-10.8,-19.87),vec2(.82,1.58)));
    pool=max(pool,basin(xz,vec2(-12.72,-24.86),vec2(1.39,2.52)));
    pool=max(pool,basin(xz,vec2(-11.41,-29.44),vec2(.91,2.22)));
    pool=max(pool,basin(xz,vec2(-6.52,-28.26),vec2(.94,.48)));
    pool=max(pool,basin(xz,vec2(-7.28,14.95),vec2(1.13,1.17)));
    pool=max(pool,basin(xz,vec2(-12.79,-1.79),vec2(1.26,2.84)));
    pool=max(pool,basin(xz,vec2(-13.42,6.42),vec2(.69,1.91)));
    pool=max(pool,basin(xz,vec2(-.13,4.27),vec2(.81,2.25)));
    pool=max(pool,basin(xz,vec2(.04,-8.51),vec2(1.1,2.17)));
    pool=max(pool,basin(xz,vec2(-5.68,-14.5),vec2(1.42,.82)));
    pool=max(pool,basin(xz,vec2(8.97,-7.72),vec2(1.11,1.77)));
  }
  vec4 breaks=texture(noiseMap,xz*.28+vec2(.33,.86));
  vec4 stains=texture(noiseMap,xz*.83);
  float hollow=pool*.39+(variation.g-.5)*.94+(breaks.r-.5)*.975+(stains.g-.5)*.38;
  hollow+=(stains.a-.5)*.23+(breaks.a-.5)*.17;
  hollow-=max(0.,luminance(dc)-.15)*(vLight.z>4.5?.24:.93);
  float film=smoothstep(-.55,.12,hollow);
  float lake=smoothstep(.108,.151,hollow);
  return vec2(max(film,.0),lake);
}

void main(){
  vec3 P=vWorld;
  vec3 dpdx=dFdx(P),dpdy=dFdy(P);
  vec2 du=dFdx(vUV),dv=dFdy(vUV);
  #if SURFACE == 13
  vec4 texel=vec4(1.);
  #else
  vec4 texel=hasMap?texture(albedoMap,vUV):vec4(1.);
  #endif
  #if CUTOUT
  if(texel.a<alphaTest)discard;
  #endif
  #if SURFACE == 11
  fragColor=vec4(vec3(.00004),opacity*texel.a);
  return;
  #endif
  vec3 V=normalize(cameraPosition-P);
  float dist=length(cameraPosition-P);
  #if SURFACE == 13
  vec3 N=normalize(cross(dpdx,dpdy)+vec3(0.,1.e-19,0.));
  #else
  vec3 N=normalize(vNormal);
  if(!gl_FrontFacing)N=-N;
  #endif
  vec3 H=normalize(V+sun);
  vec3 dc=texel.rgb*vColor;
  float a=opacity*texel.a;
  float r=roughness;
  vec2 coords=faceCoords(P,N);
  vec4 variation=texture(noiseMap,coords*.157);
  #if SURFACE == 13
  vec3 tangent=vec3(0.,0.,1.);
  #else
  vec3 tangent=hasNormal?texture(normalMap,vUV).xyz*2.-1.:vec3(0.,0.,1.);
  #endif
  float metal=metalness;
  tangent.xy*=normalGain;
  #if SURFACE == 0
  propFinish(P,N,dpdx,dpdy,du,dv,dc,tangent,r,metal);
  #endif
  if(kind==5||kind==8) {
    // Suspended dirt and fragmented, uncoated old window glass.
    float dirt=sqrt(luminance(texel.rgb));
    if(kind==8&&dirt<.079)discard;
    float edge=pow(sat(1.-abs(dot(N,V))),4.);
    float toward=pow(max(0.,dot(-V,sun)),12.);
    vec3 haze=mix(vec3(.041,.062,.069),vec3(.39,.435,.39),dirt);
    fragColor=vec4((haze+vec3(1.52,.92,.44)*toward)*vColor,
      sat((kind==8?.43:.19)+dirt*.79+edge*.37));
    return;
  }
  if(kind==6){
    fragColor=vec4(vec3(.62,.69,.63)+vec3(4.,2.8,1.55)*pow(sat(dot(-V,sun)),9.),1.);
    return;
  }
  #if SURFACE == 4
  if(kind==4){
    vec3 chips=texture(microMap,coords*.48).xyz*2.-1.;
    tangent.xy=chips.xy*.72;
    du=dFdx(coords);dv=dFdy(coords);
    float stains=texture(bleedMap,coords*.32).r;
    dc*=.59+.69*stains+.28*(variation.a-.35);
    a*=smoothstep(.025,.24,stains+variation.a*.25);
  }
  #endif
  if(kind==0||kind==7) {
    float mottling=(variation.b-.5)*.39+(variation.g-.5)*.18;
    dc*=1.+mottling;
  }
  float glaze=0.;
  vec2 water=vec2(0.);
  #if SURFACE == 13
  // Only the face of broken glass or ceramic retains the smooth finish.
  glaze=(1.-step(.4,vLight.z))*smoothstep(.66,.93,N.y);
  float tooth=texture(noiseMap,vUV).a;
  dc*=.75+.42*tooth;
  r=mix(max(.67,vLight.z),vLight.z+.16*tooth,glaze);
  r=max(r,mix(.55,.17,smoothstep(.003,.024,vLight.y)));
  #endif
  #if HAS_FINISH
  if(vLight.z>9.5) {
    faience(coords,P,variation,dc,tangent,r,glaze);
  } else if(vLight.z>3.5&&(vLight.z<7.5||vLight.z>8.5||P.y<=1.55)) {
    ceramic(coords,P,N,variation,dc,tangent,r,glaze);
    du=dFdx(coords);dv=dFdy(coords);
  } else if(vLight.z>.5||(kind==10&&abs(N.z)>.94&&abs(P.z)>17.)) {
    weathering(coords,P,N,variation,dc,tangent,r);
    du=dFdx(coords);dv=dFdy(coords);
  }
  #endif
  #if LOOSE_GLAZE
  // Detached fragments, step nosings and coloured trim have no grout
  // pattern. Their flat, intact faces have the same fired clear finish.
  float scuff=smoothstep(.33,.80,variation.g*.71+variation.a*.29);
  glaze=(1.-smoothstep(.064,.30,length(tangent.xy)))*(.94-.43*scuff);
  tangent.xy*=1.-glaze*.69;
  r=mix(.53,.139+.083*scuff,glaze);
  #endif
  if(kind==1&&N.y>.81) {
    bool tile=vLight.z>4.5;
    bool inclined=tile&&P.z<5.49&&P.z>-14.;
    water=wetPatch(P,dc,variation);
    vec4 extra=texture(noiseMap,P.xz*.305+.17);
    if(!tile){
      groundFinish(coords,variation,dc,tangent);
      du=dFdx(coords);dv=dFdy(coords);
      vec2 cell=abs(fract((P.xz+vec2(1.23,.046))/3.5)-.5)*3.5;
      float seam=1.-smoothstep(.004,.012,min(cell.x,cell.y)+.006*(variation.a-.5));
      float grime=1.-.43*smoothstep(.30,.75,variation.b*extra.g+.33*extra.r);
      dc*=grime*(1.-.61*seam);
      dc*=.71+.36*variation.r+.12*extra.b;
      r=.81;
    }
    if(inclined) {
      water.x=max(smoothstep(1.95,2.685,-P.y),.1+.2*extra.r);
      water.y=0.;
    }
    dc*=mix(1.,.34,water.x);
    r=mix(r,min(r,.21),water.x);
    r=mix(r,.087,water.y);
    tangent.xy*=mix(1.,.016,water.y);
    if(P.z< -17.9&&water.x>.01)tangent.xy+=dropSlope(P.xz,P.x<0.?1:2)*water.x;
  }
  if(kind==12){
    float damp=smoothstep(.39,.75,.49*variation.b+.35*variation.r+
        .16*texture(noiseMap,P.xz*.617).g);
    r=mix(.92,.44,damp);
    dc*=1.-.36*damp;
  }
  if(kind==9){
    // Very shallow, organically stained water beneath the diving platforms.
    float depth=clamp((-5.9375-P.z)/7.5,0.,.075);
    float dirt=smoothstep(.34,.79,variation.g*.68+variation.r*.32+.17*variation.a);
    dc=mix(vec3(.016,.031,.028),vec3(.044,.045,.02),dirt);
    r=.055+.073*dirt;
    vec2 wave=texture(noiseMap,P.xz*.347+vec2(.004,.009)*time).rg-.5;
    vec2 ripple=wave*.017+rippleSlope(P.xz)+dropSlope(P.xz,0);
    tangent=vec3(ripple,1.);
    du=dFdx(coords);dv=dFdy(coords);
    a=mix(.26,.64,smoothstep(.002,.061,depth))*smoothstep(0.,.009,depth);
    water=vec2(1.);
  }
  #if SURFACE == 13
  vec3 detail=N;
  #else
  vec3 detail=mappedNormal(N,tangent,dpdx,dpdy,du,dv);
  #endif
  #if HAS_FINISH || LOOSE_GLAZE
  // Convert the subpixel normal variance to a wider GGX slope distribution.
  // This suppresses single-pixel sparks on distant chips and grout edges.
  vec3 dxN=dFdx(detail),dyN=dFdy(detail);
  float variance=.068*(dot(dxN,dxN)+dot(dyN,dyN));
  r=sqrt(sqrt(min(1.,r*r*r*r+min(.016,variance))));
  #endif
  #if SURFACE == 0
  // Smooth normals may point through the back of a folded, two-sided
  // sheet. A reflection from there sees the contents, never an open window.
  vec3 geometric=normalize(cross(dpdx,dpdy)+vec3(1e-21));
  float geoFacing=sat(dot(geometric,V));
  float invalid=1.-smoothstep(.0,.32,abs(dot(geometric,N)));
  float correction=max(.0,.14*geoFacing-dot(detail,V));
  detail=normalize(mix(detail,geometric,invalid)+V*correction);
  #endif
  #if EDGE_FINISH
  roundEdge(detail,geometric,dpdx,dpdy,dc,r,metal);
  #endif
  float nl=dot(N,sun),nv=sat(dot(detail,V));
  float lit=kind!=3&&nl>-.04?penumbra(P,N,max(0.,nl)):0.;
  float diff=max(0.,dot(detail,sun))*smoothstep(-.045,.082,nl);
  vec3 indirectLight=bounceLight(P,N,detail);
  // Lightmap faces already include the visibility integral. Probe-lit
  // meshes carry separate front/back contact factors in their spare UVs.
  float cavity=0.;
  #if SURFACE != 13
  if(vLight.x<0.)cavity=sat(gl_FrontFacing?-1.-vLight.x:vLight.y);
  indirectLight*=1.-.72*cavity;
  #endif
  if(kind==3) {
    // The thin blade and canopy meshes transmit warm side light.
    lit=penumbra(P,N*sign(nl),abs(nl));
    diff=.125+.658*abs(nl);
    float transmission=pow(sat(dot(-V,sun)),6.);
    // Thin leaves pass warm light between the veins. Limit forward gain
    // to keep crowns against the sky from washing out to flat yellow.
    dc*=vec3(1.,1.,.91)*(1.+.87*transmission);
  }
  // A lead-free vitreous glaze with IOR 1.52 over diffuse ceramic,
  // transitioning to IOR 1.33 where continuous water covers the surface.
  float dielectric=mix(mix(.036,.04258,glaze),.02006,water.y);
  vec3 f0=mix(vec3(dielectric),dc,metal);
  vec3 sunTerm=lit*sunPower;
  vec3 brdf=dc*(1.-metal*.88);
  vec3 fresnelIBL=vec3(0.);
  if(kind!=3){
    vec2 dfg=integratedGGX(nv,r);
    fresnelIBL=f0*dfg.x+dfg.y;
    // Energy returned by the clear layer never reaches the pigment.
    brdf*=1.-fresnelIBL*max(glaze,water.x);
  }
  vec3 result=brdf*(indirectLight+sunTerm*diff);
  if(kind!=3) {
    vec3 spec=microfacet(f0,detail,H,V,max(0.,dot(detail,sun)),max(.09,r));
    result+=spec*sunTerm*diff;
    vec3 incoming=indirectLight*(.68-.36*r);
    #if SURFACE != 4 && SURFACE != 9
    if(reflectionPass<.5&&hasReflection&&environmentGain>.0&&(r<.69||metal>.05)) {
      vec3 R=reflect(-V,detail);
      // Fresnel rotation at chipped edges must not send a ray back into
      // the substrate. Keep it on the illuminated side of the triangle.
      #if SURFACE == 0
      float horizon=smoothstep(-.21,.16,dot(R,geometric));
      #else
      float horizon=1.;
      #endif
      R=normalize(R+N*max(.0,.018-dot(R,N)));
      vec3 room=environmentReflection(P,R,r);
      float surface=max(max(glaze,metal),1.-smoothstep(.42,.70,r));
      float range=smoothstep(.0,.011,luminance(indirectLight)+diff*lit*.14);
      float weight=environmentGain*surface*(.38+.62*range);
      incoming=mix(incoming,room,weight*horizon)*mix(.56,1.,horizon);
    }
    #endif
    // The projected reflection replaces the local environment where valid.
    // Apply Fresnel once, after selecting the source of incident radiance.
    if((kind==1||kind==9)&&reflectionPass<.5&&hasReflection&&N.y>.84&&
        (kind==9||water.x>0.||glaze>0.)&&mirrorRegion.z>mirrorRegion.x&&
        (kind==9||vLight.z<4.5||vLight.z>8.5||P.z>=5.49)) {
      vec4 ref=mirrorVP*vec4(P,1.);
      vec2 mirror=ref.xy/ref.w*.5+.5;
      vec2 wav=textureLod(noiseMap,P.xz*.48,0.).rg-.5;
      vec2 offset=wav*.0027+detail.xz*(kind==9?.47:.089);
      vec2 uv=mirror+offset;
      vec2 pixels=vec2(textureSize(mirrorMap,0));
      vec2 border=min(uv-mirrorRegion.xy,mirrorRegion.zw-uv)*pixels;
      float radius=kind==9?1.:max(1.,.232*r*r*pixels.y);
      // Avoid reading stale pixels across the cropped viewport, including
      // the complete footprint at the coarser of the two mipmap levels.
      float trust=smoothstep(1.,3.,min(border.x,border.y)/radius);
      float strength=mix(max(.38*water.x,.83*glaze),1.,water.y);
      vec3 reflected=textureLod(mirrorMap,uv,log2(radius)).rgb;
      incoming=mix(incoming,reflected,trust*strength);
    }
    if(kind==9){
      float refl=fresnelIBL.x;
      a+=refl*(1.-a);
      result=mix(result,incoming,refl/max(.001,a));
    }else {
      // A neighbouring object masks grazing rays before they reach the room.
      float masking=1.-cavity*(.94-.22*nv);
      result+=incoming*fresnelIBL*masking;
    }
  }
  if(torchPower>.0){
    vec3 lamp=torchPosition-P;
    float d=max(.02,length(lamp));
    vec3 L=lamp/d;
    float front=dot(N,L);
    if(front>0.||kind==3) {
      vec3 l=directHandLight(P,front<0.?-N:N,L,d);
      float nL=kind==3?.74*abs(front):max(0.,dot(detail,L))*smoothstep(.0,.11,front);
      vec3 spec=microfacet(f0,detail,normalize(V+L),V,nL,max(.094,r));
      result+=(brdf+spec)*nL*l;
    }
    if(indirect>.001&&reflectionPass<.5)
      result+=brdf*secondaryHandLight(P,detail)*(indirect*(1.-.67*cavity));
  }
  if(kind==2) {
    result+=min(vec3(.29,.42,.49),indirectLight*vec3(.37,.54,.67)+sunTerm*.07)*pow(1.-nv,3.);
  }
  if(exterior){
    float fog=1.-exp(-.0025*max(0.,dist-6.));
    float forward=pow(max(0.,dot(-V,sun)),4.);
    result=mix(result,vec3(1.18,1.46,1.8)+vec3(1.84,1.21,.59)*forward,fog);
  }
  fragColor=vec4(max(vec3(0.),result)*gain,a);
}
`,
  propFinishChunk = `// Small props need detail at hand distance. Use their own UVs for an
// individual garment or wrapper and metric texture projection for hard
// surfaces. Preserve clean label ink, clean enamel and worn metal as
// different materials even when the light catches only a narrow edge.
void propFinish(vec3 p, vec3 n, vec3 dx, vec3 dy, inout vec2 du, inout vec2 dv,
    inout vec3 dc,inout vec3 tangent,inout float r,inout float metal) {
  int k=propFamily;
  if(k==0)return;
  if(k<=3) {
    r=clamp(.5+.5*tangent.z,.18,.96);
    tangent.z=sqrt(max(.05,1.-dot(tangent.xy,tangent.xy)));
    float wear=texture(noiseMap,vUV*vec2(1.43,.86)).a;
    dc*=.80+.35*wear;
    if(k==2) {
      float oxide=smoothstep(.22,.67,dc.r-dc.b);
      r=mix(r,.735,oxide);
    }
    return;
  }
  if(k==9||k==10||k==12) {
    bool film=k==9;
    vec3 grain=texture(microMap,vUV*(film?2.:k==12?1.73:3.26)).rgb*2.-1.;
    if(film){
      tangent.xy=grain.xy*1.03;
      r=clamp(.565+.48*grain.z,.284,.56);
    }else{
      tangent.xy+=grain.xy*(k==12?.21:.50);
      r=clamp(r+.18*dot(grain.xy,grain.xy),.62,.98);
      dc*=1.-.41*dot(grain.xy,grain.xy);
    }
    return;
  }
  // Triplanar scratches follow the curved shells of lamp sockets, valves
  // and bottles. Explicit gradients keep seams out of the texture LOD.
  vec3 w=n*n; w*=w; w/=max(1.e-6,w.x+w.y+w.z);
  vec3 q=p*3.125;
  dx*=3.125;dy*=3.125;
  vec3 a=textureGrad(microMap,q.zy,dx.zy,dy.zy).xyz*2.-1.;
  vec3 b=textureGrad(microMap,q.xz,dx.xz,dy.xz).xyz*2.-1.;
  vec3 c=textureGrad(microMap,q.xy,dx.xy,dy.xy).xyz*2.-1.;
  vec3 gradient=w.x*vec3(0.,a.g,a.r)+w.y*vec3(b.r,0.,b.g)+w.z*vec3(c.rg,0.);
  float wear=dot(w,vec3(a.b,b.b,c.b));
  float scratch=smoothstep(.065,.64,wear);
  float pit=smoothstep(.065,.67,-wear);
  vec4 stain=texture(noiseMap,p.xz*1.37+p.y*vec2(-.81,.69));
  float oxide=smoothstep(.47,.752,stain.r*.48+stain.a*.23+stain.g*.29);
  float dust=stain.a*.32+stain.g*.51+.17*max(0.,n.y);
  float hard=(k==4||k==11?1.:.28);
  float patina=hard*(.33*oxide+.52*pit);
  metal*=1.-patina;
  dc=mix(dc,dc*vec3(.61,.32,.137)+vec3(.024,.012,.004),patina);
  dc*=1.08-.22*dust-.27*pit;
  if(k>=4 && k<=7) {
    // Mottled deposits and fine abrasions interrupt the reflections on
    // old phenolic casings, enamelware, painted fittings and glass.
    float dried=smoothstep(.50,.73,stain.r*.48+stain.b*.32+stain.a*.20);
    float soil=clamp(.19*dried+.11*stain.g+.49*pit,0.,.77);
    dc=mix(dc,dc*vec3(.46,.305,.154)+vec3(.012,.008,.003),soil);
    r=mix(r,max(r,.71),soil);
    metal*=1.-soil;
  }
  dc+=vec3(.015,.012,.008)*smoothstep(.48,.84,dust)*max(0.,n.y);
  dc+=scratch*(k==4||k==8?.09:.015);
  r=clamp(r+.06*oxide+.119*pit+.24*(dust-.47)+scratch*(k==4?-.075:.123),.115,.983);
  // Add small world-space perturbations to the tangent normal on the
  // existing UV chart, even when the original mesh has no authored UVs.
  if(k!=8&&k!=11){
    float bump=k==4?.31:k==5?.24:k==6?.157:.42;
    vec3 d=normalize(n+bump*gradient);
    vec3 up=abs(n.y)>.9?vec3(0.,0.,1.):vec3(0.,1.,0.);
    vec3 t=normalize(cross(up,n)),v=cross(n,t);
    du=vec2(dot(t,dx),dot(v,dx));dv=vec2(dot(t,dy),dot(v,dy));
    tangent=vec3(dot(d,t),dot(d,v),dot(d,n));
  } else tangent.xy+=.123*(w.x*a.rg+w.y*b.rg+w.z*c.rg);
}

#if EDGE_FINISH
void roundEdge(inout vec3 detail,vec3 geometric,vec3 px,vec3 py,
               inout vec3 dc,inout float rough,inout float metal) {
  // Analytic rolled edge. Gradients of the two in-plane distances give
  // the tangent directions even on rotated and mirrored props. Fade the
  // roll as it becomes subpixel to avoid distant sparkling highlights.
  vec2 du=dFdx(vMargins.xz),dv=dFdy(vMargins.xz);
  vec2 span=vMargins.xz+vMargins.yw;
  float shortest=min(span.x,span.y);
  float limit=propFamily==0?.0032:propFamily==5?.0018:.00125;
  float radius=min(limit,.18*shortest);
  vec2 dist=min(vMargins.xz,vMargins.yw);
  vec2 footprint=max(vec2(.00003),abs(du)+abs(dv));
  vec2 visible=clamp((radius+.5*footprint-dist)/(.87*radius+footprint),0.,1.);
  if(shortest<.001||max(visible.x,visible.y)<.022)return;
  vec2 signedWidth=visible*visible*sign(vMargins.xz-vMargins.yw);
  vec3 gradient=cross(py,geometric)*dot(signedWidth,du)+cross(geometric,px)*dot(signedWidth,dv);
  detail=normalize(detail+.89*gradient/max(.000000000001,length(cross(px,py))));
  float wear=max(visible.x,visible.y);
  dc+=wear*mix(vec3(.026,.019,.012),vec3(.057,.049,.039),metal);
  rough=mix(rough,max(.22,rough*.78),wear);
}
#endif
`,
  weatheringChunk = `// Surface coordinates are in metres. Use the same seed space for contiguous
// sections of the same wall, rather than restarting the patina on each mesh.
vec3 hashCell(vec2 p){
  vec3 h=fract(p.xyx*vec3(.1031,.11369,.13787));
  h+=dot(h,h.yzx+19.19);
  return fract((h.xxy+h.yzz)*h.zyx);
}
vec2 faceCoords(vec3 p,vec3 n) {
  if(abs(n.y)>.68)return p.xz;
  return vec2(abs(n.z)>abs(n.x)?p.x:p.z,p.y);
}
float brokenLine(float x,float edge,float aa) {
  return 1.-smoothstep(edge-aa,edge+aa,abs(x));
}
vec3 unpackN(vec2 uv) { return texture(weatherN,uv).xyz*2.-1.; }

// Barycentric weights over a triangular lattice. Each vertex anchors an
// independently shifted, mirrored and scaled piece of physical material.
// In contrast to sampling fract(uv), derivatives stay continuous at a seam.
void triGrid(vec2 p,out vec3 weights,out vec2 a,out vec2 b,out vec2 c){
  vec2 q=vec2(p.x-.57735027*p.y,1.15470054*p.y);
  vec2 id=floor(q), f=fract(q);
  float lower=1.-f.x-f.y;
  a=id+vec2(lower<0.?1.:0.);
  b=id+vec2(1.,0.);c=id+vec2(0.,1.);
  weights=vec3(abs(lower),lower<0.?1.-f.y:f.x,lower<0.?1.-f.x:f.y);
}
void plasterLayer(vec2 coord,vec2 cell,vec2 dx,vec2 dy,vec2 seed,
                  out vec3 paint,out vec3 slope,out float hardness){
  vec3 rand=hashCell(cell+seed), q=hashCell(cell-seed+28.75);
  vec2 center=vec2(cell.x+cell.y*.5,.8660254*cell.y);
  float flip=rand.x<.5?-1.:1.;
  vec2 scale=vec2(flip,1.)*(.318+.086*rand.y);
  vec2 local=(coord-center)*scale+.5+(q.xy-.5)*.167;
  // Strips are cropped inside the silhouette of the lattice tent.
  float id=rand.z<.34?0.:rand.z<.665?1.:2.;
  vec2 uv=vec2(local.x,(3.-id+local.y)*.25);
  vec2 ds=scale*vec2(1.,.25);
  paint=textureGrad(weather,uv,ds*dx,ds*dy).rgb*(.84+.26*q.z);
  slope=textureGrad(weatherN,uv,ds*dx,ds*dy).xyz*2.-1.;
  slope.x*=flip;
  hardness=1.-smoothstep(.06,.68,luminance(paint));
}
void weathering(vec2 st,vec3 P,vec3 N,vec4 fine,inout vec3 dc,inout vec3 ts,inout float r) {
  bool west=P.x<-13.98;
  bool endWall=abs(P.z)>17.;
  bool east=P.x>5.28;
  vec2 seed=vec2(endWall?7.:west?12.:east?27.:44.,endWall?sign(P.z)*12.4:20.);
  vec2 q=(st+seed)*vec2(.332,.645);
  vec4 climate=texture(noiseMap,st*vec2(.058,.093)+seed*.173);
  vec4 crust=texture(noiseMap,st*.83+climate.gr*.13);
  vec4 weep=texture(noiseMap,st*vec2(.57,.056)+seed*.114);
  vec2 a,b,c;
  vec3 w;
  triGrid(q,w,a,b,c);
  vec2 dx=dFdx(q),dy=dFdy(q);
  vec3 pa,pb,pc,sa,sb,sc,distress;
  plasterLayer(q,a,dx,dy,seed,pa,sa,distress.r);
  plasterLayer(q,b,dx,dy,seed,pb,sb,distress.g);
  plasterLayer(q,c,dx,dy,seed,pc,sc,distress.b);
  // Height and flake boundaries erode the blend line between samples.
  w*=.23+.72*distress+crust.grb*.45;
  w=w*w*w;
  w/=max(.000001,dot(w,vec3(1.)));
  vec3 patina=pa*w.x+pb*w.y+pc*w.z;
  vec3 slope=sa*w.x+sb*w.y+sc*w.z;
  float bare=smoothstep(.22,.69,climate.g*.46+crust.b*.19+fine.r*.33+distress.r*.15);
  float amount=clamp(.65+.37*bare,.38,1.);
  dc=mix(dc,patina*vColor,amount);
  ts=mix(ts,slope,amount);
  ts.xy+=texture(microMap,st*.97).xy*.28-.14;
  // Two generations of paint, with a surviving line above the glazed dado.
  float oldLine=vLight.z<1.5?1.39:1.55;
  float oldHeight=oldLine-P.y+.012*(fine.a-.5)+.01*(crust.g-.5);
  float coverage=smoothstep(.22,.43,patina.g*.54+crust.r*.34+fine.g*.24+crust.a*.18-.15);
  vec3 lower=vLight.z>1.5&&vLight.z<2.5?vec3(.37,.545,.399):vec3(.126,.506,.483);
  if(endWall)lower*=vec3(1.42,.84,.83);
  dc*=mix(vec3(1.),lower,smoothstep(-.008,.008,oldHeight)*coverage);
  dc*=1.-.77*brokenLine(oldHeight-.07,.024,.004)*coverage;
  float foot=1.-smoothstep(.045,.15+.95*climate.g+.26*crust.r,P.y);
  float water=foot*(.21+.53*weep.g+.37*fine.a);
  // Run-off follows sills, the underside of the gallery and storm damage
  // at the roof spring. The stretch and phase vary from bay to bay.
  float bay=floor((st.x+.018)/3.5);
  vec3 bayData=hashCell(vec2(bay,seed.x));
  float top=west?1.375:endWall?4.06:4.34;
  if(P.x>6.)top=1.;
  if(P.y>top)top=P.x>5.79?3.44:west?7.46:endWall?7.81:7.8;
  float run=(top-P.y)/(.64+bayData.y*3.13);
  vec2 drips=vec2(st.x*(.192+.097*bayData.x)+bayData.z,1.-clamp(run,.004,.997));
  float stain=texture(traces,drips).r*smoothstep(-.008,.03,run)*(1.-smoothstep(.62,1.,run));
  float damp=water+.59*smoothstep(.28,.61,weep.g*.67+fine.g*.28+.37*crust.a-.22);
  damp+=smoothstep(.32,.68,climate.r*weep.b+.28*crust.g)*.62;
  vec3 tint=mix(vec3(.47,.35,.27),vec3(.17,.199,.12),climate.g);
  dc*=mix(vec3(1.),tint,sat(damp));
  dc*=mix(vec3(1.),vec3(.355,.135,.048),sat(pow(stain,.64)*1.46));
  dc*=(.73+.39*climate.b+.25*crust.g)*(.71+.50*fine.b);
  // A fracture is tied to a single structural region, independent of how
  // often the underlying plaster has been replastered.
  vec2 cellSize=vec2(3.5,4.32),cell=floor((st+seed.xy)/cellSize);
  vec3 crackId=hashCell(cell);
  vec2 fracture=fract((st+seed.xy)/cellSize);
  fracture.x+=.38*(crackId.x-.5);
  float crack=texture(traces,fracture).g;
  crack*=smoothstep(.0,.13,min(fracture.y,1.-fracture.y))*smoothstep(.39,.66,crackId.g);
  dc*=1.-min(.96,crack*3.2);
  r=clamp(.88+.21*(crust.g-.5)-.19*damp,.46,.99);
}

void stoneLayer(vec2 p,vec2 id,vec2 dx,vec2 dy,out vec3 color,out vec3 slope){
  vec3 rnd=hashCell(id);
  vec2 flips=step(.5,rnd.xy)*2.-1.;
  vec2 scale=flips*(.91+.28*rnd.z);
  vec2 uv=p*scale+rnd.yz;
  color=textureGrad(albedoMap,uv,dx*scale,dy*scale).rgb*(.87+.28*rnd.x);
  slope=textureGrad(normalMap,uv,dx*scale,dy*scale).xyz*2.-1.;
  slope.xy*=flips;
}
void groundFinish(vec2 coord,vec4 field,inout vec3 color,inout vec3 ts){
  vec2 a,b,c;
  vec3 w;
  vec2 q=coord/(vWorld.x>5.61?3.2:1.85);
  triGrid(q*.77,w,a,b,c);
  vec2 dx=dFdx(q),dy=dFdy(q);
  vec3 ca,cb,cc,sa,sb,sc;
  stoneLayer(q,a,dx,dy,ca,sa);
  stoneLayer(q,b,dx,dy,cb,sb);
  stoneLayer(q,c,dx,dy,cc,sc);
  w*=.54+field.rgb;
  w=w*w*w;
  w/=max(.00001,dot(w,vec3(1.)));
  color=(ca*w.x+cb*w.y+cc*w.z)*vColor;
  ts=sa*w.x+sb*w.y+sc*w.z;
  ts.xy*=normalGain;
}

// The lower row of the material atlas contains the rough tile bed and
// saturated organic film. These scans are periodic; mips use true gradients.
vec2 wetUV(vec2 q,float slot){
  return (vec2(.5,.25)*(.005+.99*fract(q)))+vec2(slot*.5,0.);
}
vec3 substrateColor(vec2 q,float slot){
  return textureGrad(weather,wetUV(q,slot),dFdx(q)*vec2(.5,.25),dFdy(q)*vec2(.5,.25)).rgb;
}
vec3 substrateNormal(vec2 q,float slot){
  return textureGrad(weatherN,wetUV(q,slot),dFdx(q)*vec2(.5,.25),dFdy(q)*vec2(.5,.25)).xyz*2.-1.;
}

void ceramic(vec2 st,vec3 P,vec3 N,vec4 variation,inout vec3 dc,inout vec3 ts,
             inout float r,out float glaze) {
  bool wall=abs(N.y)<.68;
  bool bath=vLight.z>4.5&&vLight.z<7.5;
  bool stepTile=vLight.z>6.5&&vLight.z<7.5;
  bool north=vLight.z>=7.5;
  vec2 size=stepTile?vec2(.13,wall?.16:.17):vec2(.125);
  vec2 base=wall?vec2(-11.50,-.086):vec2(-11.50,-12.5);
  if(wall&&abs(N.x)>.7)base.x=-12.5;
  if(stepTile)base=vec2(-9.1,wall?0.:12.5);
  if(north)base=vec2(0.,wall?1.55:0.);
  vec2 tile=(st-base)/size;
  vec2 id=floor(tile);
  vec2 seed=vec2(wall?71.22:4.7,wall?P.x< -6.5?54.:52.:17.8);
  vec3 tone=hashCell(id+seed);
  vec2 center=(id+.5)*size+base;
  vec4 erosion=texture(noiseMap,st*.761+seed*.43);
  vec4 climate=texture(noiseMap,st*.091+seed*.47);
  vec4 island=textureLod(noiseMap,center*.237+seed,0.);
  vec4 salt=texture(noiseMap,st*2.85+.22);
  vec2 f=(fract(tile)-.5)*size;
  vec2 edge=size*.5-abs(f);
  float chip=.0021*(salt.a-.5)+.001*(erosion.g-.5);
  float radius=min(edge.x,edge.y)+chip;
  float corner=length(max(abs(f)-size*.5+.011,vec2(0.)));
  radius=min(radius,.011-corner+chip);
  float joint=.0017+.00065*tone.z;
  vec2 fw=fwidth(st);
  float width=min(.064,mix(fw.x,fw.y,step(edge.y,edge.x))*.55+.00045);
  float mortar=1.-smoothstep(joint-width,joint+width,radius);
  float flatness=1.-smoothstep(.007,.048,width);
  mortar=mix(.053,mortar,flatness);
  // Four cobalt lane lines, terminals at each end and crosses on the end
  // walls. Paint and grout age together; broken tiles interrupt the stripe.
  float ux=abs(mod(P.x+11.5,2.50)-1.25);
  float longitudinal=abs(P.z+.375);
  float ink=0.;
  float stripe=0.;
  if(!wall&&!stepTile&&bath) {
    ink=max(brokenLine(ux,.1249,fw.x*.58+.00016)*brokenLine(longitudinal,10.375,fw.y*.6+.0003),
      brokenLine(ux,.625,fw.x*.58+.0003)*brokenLine(longitudinal-10.25,.126,fw.y*.61+.0003));
    stripe=smoothstep(4.47,4.52,abs(P.x+6.5));
  } else if(wall&&!stepTile) {
    if(abs(N.z)>.85&&bath){
      ink=max(brokenLine(ux,.124,fw.x*.56+.0003),brokenLine(ux,.5,fw.x*.6+.0001)*
         brokenLine(P.y+.84,.124,fw.y*.58+.0001))*smoothstep(.17,.23,-P.y);
    }
    float sy=bath?-P.y-.086:north?1.55-P.y:1.38-P.y;
    stripe=brokenLine(sy-.125,.124,.004+fw.y*.5)+brokenLine(sy-.56,.061,.003+fw.y*.5)*.81;
  }
  float floorY=clamp(-2.72+(P.z+6.5)/7.5,-2.72,-1.12);
  float nearBottom=wall?1.-smoothstep(0.,.39+.32*erosion.g,bath?P.y-floorY:P.y):
    1.-smoothstep(.05,.71,min(5.-abs(P.x+6.5),12.5-abs(P.z)));
  if(north&&!wall)nearBottom=0.;
  float nearTide=bath&&wall?brokenLine(P.y+.352+(variation.r-.5)*.061,.014,.026):0.;
  float damage=.36*island.r+.36*island.g+.13*island.b+.115*tone.z+.08*erosion.r;
  damage+=nearBottom*.09+.06*climate.g;
  if(stepTile)damage-=.07;
  float gap=smoothstep(.689,.70,damage);
  float crack=texture(traces,st*vec2(.39,.46)+vec2(.11,.34)*floor(st.y/2.5)).g;
  gap=max(gap,step(.88,tone.r)*smoothstep(.47,.52,crack*.62+erosion.g*.32+salt.r*.18));
  gap=max(gap,smoothstep(.73,.80,(1.-smoothstep(.0,.012,radius))*.28+erosion.r*.22+salt.g*.48));
  // Discrete tile tilt remains coherent as the viewer moves. Create a
  // distinct narrow bevel on both sides of the dark recessed joint.
  vec2 bevel=sign(f)*(1.-smoothstep(vec2(joint),vec2(joint+.0042+width),edge));
  ts.xy=ts.xy*.23+(tone.xy-.5)*.043+bevel*.39*flatness;
  ts.xy+=(texture(microMap,st*1.72).xy-.5)*.11;
  float shade=.86+.23*tone.y+.09*(tone.z-.5);
  dc*=shade*mix(vec3(1.),vec3(.69,.77,.744),step(.901,tone.z));
  if(wall&&bath){
    float blue=smoothstep(.36,.6,climate.g*.4+island.r*.42+tone.z*.10);
    dc*=mix(vec3(1.14,1.05,.94),vec3(.311,.658,.926),blue);
  }
  if(!wall)dc*=vec3(.835,.907,.961);
  dc*=mix(vec3(1.),vec3(.145,.435,.671),sat(stripe));
  dc=mix(dc,vec3(.008,.015,.021)*(.48+variation.r*.94)+dc*.012,ink);
  float browning=sat(.36*climate.g+.4*variation.b+.24*erosion.g);
  dc*=mix(vec3(1.1),vec3(.48,.345,.216),smoothstep(.34,.84,browning));
  dc*=1.-min(.89,crack*3.42);
  vec2 dCoord=st*.54+.12*climate.rb;
  vec3 bed=substrateColor(dCoord,0.);
  vec3 bedNormal=substrateNormal(dCoord,0.);
  vec3 jointTint=vec3(.038,.041,.039)*(.35+erosion.g*1.5)+bed*.07;
  dc=mix(dc,jointTint,mortar*.97);
  dc=mix(dc,bed*.94,gap);
  float mildew=smoothstep(.39,.72,island.g*.21+variation.g*.23+erosion.g*.28+nearBottom*.37+.17*salt.g);
  if(bath){
    mildew=max(mildew,smoothstep(2.42,2.77,-P.y+.123*(erosion.r-.5))*.89);
    mildew=max(mildew,nearTide*(.59+.33*erosion.r));
  }
  if(wall){
    float height=bath?-.086:north?1.55:1.38;
    float run=clamp((height-P.y)/2.,.01,.99);
    float seep=texture(traces,vec2(st.x*.256+seed.x,1.-run)).r;
    dc*=mix(vec3(1.),vec3(.42,.123,.062),sat(seep*1.85+nearTide*.16));
    // Local rust streaks under the metal water-return rings.
    if(bath&&abs(N.x)>.8) {
      float inlet=round((P.z+10.89)/3.13);
      float z=3.13*inlet-10.89;
      float y=mod(inlet,2.)>.5?-.68:max(-1.23,clamp(-2.72+(z+6.5)/7.5,-2.72,-1.12)+.37);
      float rust=brokenLine(P.z-z+(erosion.r-.5)*.083,.022,.04+.06*salt.g);
      rust*=smoothstep(0.,.071,y-P.y)*(1.-smoothstep(.12,.72,y-P.y));
      dc*=mix(vec3(1.),vec3(.55,.146,.039),rust);
    }
  }
  vec2 mossUV=st*.572+.41*variation.rg+.31;
  vec3 film=substrateColor(mossUV,1.);
  dc=mix(dc,film*vec3(1.25,1.06,.92),mildew);
  float roughSpot=max(mildew,max(gap,mortar));
  ts=mix(ts,bedNormal*.94,roughSpot);
  glaze=(1.-max(gap,mortar))*(1.-mildew);
  float scale=smoothstep(.55,.78,.62*erosion.g+.38*salt.r);
  r=mix(.115+tone.x*.094+.048*erosion.r+.083*scale,.84+.11*salt.g,roughSpot);
}

// Original 18 cm faience in the smaller washroom. Respect the authored
// tile joints and broken-out sections, including the 7 cm sawn first row.
// The enamel crown, slope and wear vary independently for every tile.
void faience(vec2 wall,vec3 P,vec4 variation,inout vec3 dc,inout vec3 ts,
              inout float r,out float glaze){
  vec2 q=vUV*10.;
  vec2 uv=fract(q)-.5;
  vec3 tone=hashCell(floor(q)+vec2(4.,.713)*round(dot(P,normalize(vNormal))*10.));
  vec2 edge=.5-abs(uv),fw=fwidth(q);
  vec2 bevel=1.-smoothstep(vec2(.012),.034+fw*.36,edge);
  float mouth=min(edge.x,edge.y);
  float w=min(.24,.51*max(fw.x,fw.y))+.0002;
  float grout=1.-smoothstep(.012-w,.012+w,mouth);
  float etched=smoothstep(.078,.25,length(ts.xy));
  float crust=texture(noiseMap,wall*2.7).g;
  float damage=smoothstep(.54,.84,etched*.68+crust*.24+.16*variation.g);
  float dry=smoothstep(.32,.68,.53*variation.g+.33*crust+.14*tone.z);
  glaze=(1.-max(grout,damage))*(.98-.19*dry);
  vec2 enamel=(tone.xy-.5)*.032+uv*.019+sign(uv)*bevel*.16;
  ts.xy=ts.xy*mix(1.,.32,glaze)+enamel*glaze;
  dc*=mix(.96,1.05,tone.z)*(1.-.26*grout);
  r=mix(.88,.105+.072*tone.z+.068*dry,glaze);
}

vec2 dropSlope(vec2 p,int slot) {
  vec4 impact=drip[slot];
  float age=time-impact.w;
  if(age<0.||age>2.7)return vec2(0.);
  vec2 q=p-impact.xz;
  float d=length(q);
  if(d>.14+age*.64)return vec2(0.);
  float x=d-.526*age;
  float wave=sin(x*109.-7.*age)*exp(-x*x*142.)
            +.45*sin(x*137.-3.*age)*exp(-pow(abs(x+.09),2.)*81.);
  return q*(wave*.033*exp(-age*1.82)/max(.015,d));
}

vec2 rippleSlope(vec2 p) {
  vec2 ripple=vec2(0.);
  for(int k=0;k<6;k++){
    vec4 stepHit=stepWave[k];
    vec2 delta=p-stepHit.xy;
    float d=length(delta);
    float t=time-stepHit.z;
    if(t<0.||t>3.1)continue;
    float r=d-.89*t;
    float w=sin(59.*r-6.*t)*exp(-r*r*22.)+.47*sin(98.*r+2.*t)*exp(-r*r*41.);
    ripple+=delta/max(.01,d)*w*exp(-1.47*t)*stepHit.w*.073;
  }
  return ripple;
}
`,
  specularChunk = `// The same octahedral packing and guard bands as tools/baker/specular.hpp.
// Use explicit LOD because work inside the glossy branch is divergent.
uniform sampler2D specularMap;
uniform vec3 centers[20];
vec2 toOct(vec3 w) {
  w/=max(.000001,abs(w.x)+abs(w.y)+abs(w.z));
  vec2 p=w.xz;
  if(w.y<0.)p=(1.-abs(p.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),p));
  return p*.5+.5;
}
vec3 roughLevel(vec2 uv,vec2 cell,float size) {
  vec2 base=cell*size+vec2(0.,8.*(256.-size))+2.;
  vec3 enc=textureLod(specularMap,(base+(size-4.)*uv)/vec2(1280.,1984.),0.).rgb;
  return (exp2(10.*enc)-1.)/64.;
}
vec3 localSpecular(vec3 hit,int i,float roughness) {
  vec2 uv=toOct(hit-centers[i]);
  float level=clamp(roughness/.18,.0,3.999);
  vec2 cell=vec2(i%5,i/5);
  float size=256.*exp2(-floor(level));
  vec3 a=roughLevel(uv,cell,size);
  vec3 b=roughLevel(uv,cell,size*.5);
  return mix(a,b,fract(level));
}
vec3 boxExit(vec3 p,vec3 r,vec3 low,vec3 high) {
  vec3 o=clamp(p,low+.002,high-.002);
  vec3 side=mix(low,high,step(vec3(0.),r));
  vec3 t=abs(side-o)/max(abs(r),vec3(.000001));
  return o+r*min(t.x,min(t.y,t.z));
}

// Project the ray onto the dominant enclosing surfaces before looking it
// up. Nearby reflections move with the observer. The pool is a concave
// space: a ray crossing the rim keeps travelling inside the nave.
vec3 environmentReflection(vec3 p,vec3 r,float rough) {
  vec3 hit;
  int i=0;
  float blend=0.;
  if(exterior) {
    i=p.x<0.?18:19;
    hit=boxExit(p,r,vec3(-45.,-1.,-50.),vec3(34.,18.,39.));
  } else if(p.z< -17.73) {
    bool rear=p.z< -24.60;
    if(p.x< -9.) {
      float t=clamp((-p.z-20.56)/7.98,0.,1.);
      i=14;
      blend=t*t*(3.-2.*t);
      hit=boxExit(p,r,vec3(-14.5,0.,-31.50),vec3(-9.1,4.05,-17.90));
    } else {
      bool central=p.x< -3.8;
      i=(central?12:16)+(rear?1:0);
      hit=boxExit(p,r,vec3(central?-8.9:-3.7,0.,rear?-31.5:-24.5),
        vec3(central?-3.9:5.5,4.05,rear?-24.7:-17.9));
    }
  } else if(p.x>5.65&&p.y<3.65) {
    float z=clamp(round(p.z/7.),-1.,1.);
    i=10+int(z);
    hit=boxExit(p,r,vec3(5.8,0.,z*7.-3.4),vec3(10.3,3.45,z*7.+3.4));
  } else if(p.x>1.15&&p.y>4.50) {
    i=8;
    hit=boxExit(p,r,vec3(-14.5,0.,-17.5),vec3(5.5,8.52,17.5));
  } else {
    bool tank=p.y<-.024&&abs(p.x+6.5)<5.11&&abs(p.z)<12.63;
    float t=clamp(p.z/(tank?6.:8.)+1.5,0.,3.);
    i=(tank?0:4)+int(t);
    blend=smoothstep(.03,.97,fract(t));
    hit=boxExit(p,r,vec3(-14.5,tank?-2.72:0.,-17.5),vec3(5.5,9.73,17.5));
    if(tank){
      vec3 lower=boxExit(p,r,vec3(-11.5,-2.72,-12.5),vec3(-1.5,0.,12.5));
      if(lower.y<-.001)hit=lower;
    }
  }
  vec3 color=localSpecular(hit,i,rough);
  if(blend>.001)color=mix(color,localSpecular(hit,i+1,rough),blend);
  return color;
}
`,
  handLightChunk = `uniform sampler2D torchBounce;
uniform vec3 bounceOrigin;
uniform float bounceStep;

vec3 directHandLight(vec3 P, vec3 N, vec3 L, float distanceToLamp) {
  vec4 h=torchVP*vec4(P+N*(.0026+.00116*distanceToLamp),1.);
  if(h.w<.066||h.w>33.)return vec3(0.);
  vec3 q=h.xyz/h.w;
  vec2 d=q.xy-.5;
  if(dot(d,d)>.25)return vec3(0.);
  vec3 profile=profileOfBeam(q.xy);
  q.z-=.0000024+.0000036*(1.-sat(dot(N,L)));
  vec2 delta=vec2(1.19)/vec2(textureSize(torchDepth,0));
  // Paired bilinear comparisons prevent single-pixel shadow crawling on
  // railings. The lit side of a receiver uses a normal-dependent offset.
  float v=texture(torchDepth,q)*.24;
  v+=.19*texture(torchDepth,q+vec3(delta*vec2(-.83,.56),0.));
  v+=.19*texture(torchDepth,q+vec3(delta*vec2(.56,.83),0.));
  v+=.19*texture(torchDepth,q+vec3(delta*vec2(.83,-.56),0.));
  v+=.19*texture(torchDepth,q+vec3(delta*vec2(-.56,-.83),0.));
  return v*torchPower*profile/(.67+distanceToLamp*distanceToLamp);
}
vec3 secondaryHandLight(vec3 P,vec3 N) {
  vec3 pos=(P+N*.185-bounceOrigin)/bounceStep;
  vec3 bound=min(pos,31.-pos);
  float mask=smoothstep(.03,2.,min(min(bound.x,bound.z),bound.y));
  if(mask<=0.)return vec3(0.);
  vec2 a=(pos.xy+.5+vec2(floor(pos.z)*32.,0.))/vec2(1024.,64.);
  vec2 b=a+vec2(1./32.,0.);
  vec2 off=vec2(0.,.5);
  vec3 flux=mix(texture(torchBounce,a).rgb,texture(torchBounce,b).rgb,fract(pos.z));
  vec3 moment=mix(texture(torchBounce,a+off).rgb,texture(torchBounce,b+off).rgb,fract(pos.z));
  vec3 direction=moment/max(.00001,luminance(flux));
  float cosine=max(0.,dot(N,direction));
  float diffusion=.26*(1.-min(1.,length(direction)));
  return flux*(cosine+diffusion)*mask;
}
`,
  depthReducePrelude = `
precision highp float;
precision highp int;
uniform sampler2D source;
out vec4 result;
float depthByte(ivec2 p) {
  return texelFetch(source,clamp(p,ivec2(0),textureSize(source,0)-1),0).r;
}
`;
function depthMaxReduceShader(blockSize, overlap = 0) {
  return (
    depthReducePrelude +
    `
  void main(){
    ivec2 base=ivec2(gl_FragCoord.xy)*${blockSize - 2 * overlap}-${overlap};
    float a=0.;
    for(int y=0;y<${blockSize};y++)for(int x=0;x<${blockSize};x++)
      a=max(a,depthByte(base+ivec2(x,y)));
    result=vec4(a,0.,0.,1.);
  }`
  );
}
const depthToAlphaShader =
  depthReducePrelude +
  `
void main(){
  result=vec4(0.,0.,0.,depthByte(ivec2(gl_FragCoord.xy)/20));
}`;
function bakeShadowBlockerDepth(renderer, shadowTarget) {
  const { width: width, height: height } = shadowTarget,
    autoClear = renderer.autoClear,
    previousTarget = renderer.getRenderTarget(),
    targets = [],
    materials = [];
  function reducePass(l, u, s) {
    const d = s
      ? new WebGLRenderTarget(Math.ceil(width / s), Math.ceil(height / s), {
          format: RedFormat,
          minFilter: NearestFilter,
          magFilter: NearestFilter,
          depthBuffer: false,
        })
      : shadowTarget;
    if (s) targets.push(d);
    const f = fullscreenPass(u, {
      source: uniform(l.texture),
    });
    materials.push(f.material);
    if (!s)
      Object.assign(f.material, {
        transparent: true,
        blending: CustomBlending,
        blendSrc: ZeroFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: ZeroFactor,
      });
    f.render(renderer, d);
    return d;
  }
  renderer.autoClear = false;
  try {
    const l = reducePass(shadowTarget, depthMaxReduceShader(5), 5),
      u = reducePass(l, depthMaxReduceShader(4), 20),
      s = reducePass(u, depthMaxReduceShader(3, 1), 20);
    reducePass(s, depthToAlphaShader, 0);
  } finally {
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(previousTarget);
    for (const l of materials) l.dispose();
    for (const l of targets) l.dispose();
  }
}
const sharedShaderPrelude = `precision highp float;
precision highp int;
precision highp sampler2DShadow;
precision highp sampler3D;
uniform mat4 sunMatrix;
uniform sampler2DShadow shadowMap;
uniform sampler2D shadowData;
uniform vec3 sun;
uniform float time;
uniform sampler2D noiseMap;
uniform vec3 sunPower;
float sat(float v){return clamp(v,0.,1.);}
float luminance(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
uniform sampler2D opticsTable;
float samplePhase(vec2 pixel,int frame){
  int i=frame&7;
  ivec2 tile=ivec2(pixel)&127;
  vec4 channel=texelFetch(opticsTable,tile+ivec2(384,i<4?128:256),0);
  return (channel[i&3]*255.+.5)/256.;
}
float visibility(vec3 p){
  if(any(greaterThan(abs(p.xy-.5),vec2(.5))))return 1.;
  return texture(shadowMap,p)*texture(shadowData,p.xy).b;
}
uniform sampler2DShadow torchDepth;
vec3 profileOfBeam(vec2 uv) {
  return textureLod(opticsTable,(.5+uv*383.)/vec2(512.,384.),0.).rgb;
}
vec2 integratedGGX(float cosine,float roughness){
  vec2 texel=vec2(384.5,.5)+clamp(vec2(cosine,roughness),0.,1.)*127.;
  vec4 v=textureLod(opticsTable,texel/vec2(512.,384.),0.);
  return v.xy+v.zw/255.;
}
uniform float torchPower;
uniform vec3 torchPosition;
uniform mat4 torchVP;

// A finite spotlight. UV is already mapped to [0,1] in torchVP.
// A single comparison suffices for dust and the volume march.
vec3 beam(vec4 h) {
  if(h.w<.065||h.w>33.)return vec3(0.);
  vec3 q=h.xyz/h.w;
  vec2 d=q.xy-.5;
  if(dot(d,d)>.25)return vec3(0.);
  vec3 profile=profileOfBeam(q.xy);
  float visible=texture(torchDepth,vec3(q.xy,q.z-.0000024));
  return torchPower*profile*visible/(.67+h.w*h.w);
}
// Clip each sightline to the actual air volumes it visits. The volumes
// share faces, so the total stays continuous while crossing a portal.
// Selecting one ceiling by the viewer's room would pop the distant shafts.
float airSpan(vec3 p,vec3 invRay,float limit,vec3 lo,vec3 hi){
  vec3 a=(lo-p)*invRay,b=(hi-p)*invRay;
  vec3 n=min(a,b),f=max(a,b);
  float nearT=max(0.,max(n.x,max(n.y,n.z)));
  float farT=min(limit,min(f.x,min(f.y,f.z)));
  return max(0.,farT-nearT);
}
vec2 airDistances(vec3 eye,vec3 ray,float d){
  vec3 invRay=mix(vec3(-1.),vec3(1.),step(vec3(0.),ray))/max(abs(ray),vec3(.000001));
  float limit=min(36.,d);
  float hall=airSpan(eye,invRay,limit,vec3(-14.74,-2.74,-17.70),vec3(5.65,11.54,17.73));
  float wing=airSpan(eye,invRay,limit,vec3(-14.74,-.05,-31.71),vec3(5.65,4.36,-17.70));
  float side=airSpan(eye,invRay,limit,vec3(5.65,-.05,-10.65),vec3(10.49,3.55,10.65));
  return vec2(hall+wing+side,hall+wing+.32*side);
}
`,
  dripSplashVertexShader =
    sharedShaderPrelude +
    `
uniform float pxScale;
uniform vec4 drip[3];
uniform mat4 projectionMatrix,viewMatrix;
out vec3 light;
void main(){
  int slot=gl_VertexID/15;
  vec4 origin=drip[slot];
  float age=time-origin.w;
  float k=float(gl_VertexID);
  float phase=k*2.39996323+origin.w*1.17;
  float a=fract(phase*.56541),b=fract(phase*1.722371);
  float dy=age*(.38+.96*a-4.905*age);
  if(age<0.||dy<=0.){
    gl_Position=vec4(-2.,-2.,-2.,1.);gl_PointSize=1.;return;
  }
  vec2 radius=(.16+b*.62)*age*vec2(cos(phase),sin(phase));
  vec3 p=origin.xyz+vec3(radius.x,dy,radius.y);
  vec4 v=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*v;
  gl_PointSize=clamp(pxScale*(.0011+.002*b)/max(.01,-v.z),.75,7.);
  float sunlit=visibility((sunMatrix*vec4(p,1.)).xyz);
  vec3 torch=torchPower>0.?beam(torchVP*vec4(p,1.)):vec3(0.);
  light=(vec3(.118,.144,.171)+sunlit*sunPower*.19+.88*torch)
    *(.36+.67*b)*smoothstep(.0,.012,dy)*(1.-smoothstep(4.,12.,-v.z));
}`,
  dripSplashFragmentShader = `
precision highp float;
in vec3 light;
out vec4 color;
void main(){
  vec2 q=gl_PointCoord*2.-1.;
  float r=dot(q,q);
  color=vec4(light,1.-smoothstep(.21,1.,r));
}`;
function createDripSplash(uniforms) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(135), 3));
  const material = rawMaterial(dripSplashVertexShader, dripSplashFragmentShader, uniforms, {
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 11;
  return points;
}
const roomHall = 1,
  roomAnnex = 2,
  roomFoyer = 4,
  roomShowers = 8,
  roomInfirmary = 16,
  roomLockers = 32,
  roomFiltration = 64,
  roomsNorthWing = roomFoyer | roomShowers | roomInfirmary | roomLockers | roomFiltration,
  roomsAll = roomHall | roomAnnex | roomsNorthWing,
  emptyClipRect = () => ({
    l: 1,
    r: -1,
    b: 1,
    t: -1,
  }),
  portals = [];
function addPortal(roomA, roomB, axis, plane, spanStart, spanEnd, height = 2.49) {
  const corner = (s, d) => (axis === "x" ? new Vector4(plane, d, s, 1) : new Vector4(s, d, plane, 1)),
    start = spanStart - 0.075,
    end = spanEnd + 0.075,
    corners = [
      corner(start, -0.06),
      corner(start, height + 0.07),
      corner(end, height + 0.07),
      corner(end, -0.06),
    ];
  portals.push({
    a: roomA,
    b: roomB,
    corners: corners,
    clip: corners.map((s) => s.clone()),
    rect: emptyClipRect(),
  });
}
addPortal(roomHall, roomFoyer, "z", -17.7, -7.5, -5.3);
for (const e of [-7, 0, 7]) addPortal(roomHall, roomAnnex, "x", 5.65, e - 1, e + 1);
addPortal(roomShowers, roomFoyer, "x", -9, -22.15, -20.45);
addPortal(roomShowers, roomInfirmary, "x", -9, -29.98, -28.38);
addPortal(roomLockers, roomFoyer, "x", -3.8, -22.15, -20.45);
addPortal(roomFiltration, roomInfirmary, "x", -3.8, -29.98, -28.38);
addPortal(roomFoyer, roomInfirmary, "z", -24.6, -7.22, -5.58);
addPortal(roomLockers, roomFiltration, "z", -24.6, 2.26, 4.11);
function extendClipRect(rect, x, y, w) {
  rect.l = Math.min(rect.l, x / w);
  rect.r = Math.max(rect.r, x / w);
  rect.b = Math.min(rect.b, y / w);
  rect.t = Math.max(rect.t, y / w);
}
function projectPortal(portal, viewProj, floorY) {
  const { rect: rect, clip: clip, corners: corners } = portal;
  rect.l = rect.b = 1 / 0;
  rect.r = rect.t = -1 / 0;
  for (let c = 0; c < 4; c++) {
    const l = clip[c].copy(corners[c]);
    if (c === 0 || c === 3) l.y = floorY;
    l.applyMatrix4(viewProj);
  }
  const nearW = 1e-4;
  let previous = clip[3];
  for (const c of clip) {
    if (previous.w < nearW != c.w < nearW) {
      const l = (nearW - previous.w) / (c.w - previous.w);
      extendClipRect(rect, previous.x + l * (c.x - previous.x), previous.y + l * (c.y - previous.y), nearW);
    }
    if (c.w >= nearW) extendClipRect(rect, c.x, c.y, c.w);
    previous = c;
  }
}
function roomsContaining({ x: x, z: z }) {
  let mask = 0;
  if (z >= -17.94) mask |= x < 5.85 ? roomHall : 0;
  if (x >= 5.45 && z >= -10.87 && z <= 10.87) mask |= roomAnnex;
  if (z <= -17.46) {
    if (x <= -8.8) mask |= roomShowers;
    if (x >= -9.2 && x <= -3.6) {
      if (z >= -24.8) mask |= roomFoyer;
      if (z <= -24.4) mask |= roomInfirmary;
    }
    if (x >= -4) {
      if (z >= -24.8) mask |= roomLockers;
      if (z <= -24.4) mask |= roomFiltration;
    }
  }
  return mask || roomsAll;
}
function visibleRooms(eye, viewProj, rects = null) {
  const floorY = Math.min(-0.06, (eye.y ?? 0) - 0.02);
  for (const h of portals) projectPortal(h, viewProj, floorY);
  let mask = roomsContaining(eye);
  function flood(h, c, l, u, s, d) {
    if (rects) {
      const f = rects[h];
      f.l = Math.min(l, f.l);
      f.r = Math.max(u, f.r);
      f.t = Math.max(f.t, d);
      f.b = Math.min(f.b, s);
    }
    mask |= h;
    c |= h;
    for (const f of portals) {
      const p = f.a === h ? f.b : f.b === h ? f.a : 0;
      if (!p || c & p) continue;
      const x = f.rect,
        b = Math.max(l, x.l),
        y = Math.min(u, x.r),
        m = Math.max(s, x.b),
        g = Math.min(d, x.t);
      if (b <= y && m <= g) flood(p, c, b, y, m, g);
    }
  }
  const startMask = mask;
  for (let h = 1; h <= roomFiltration; h <<= 1) {
    if (startMask & h) flood(h, 0, -1, 1, -1, 1);
  }
  return mask;
}
const sectorRooms = {
  hall: roomHall,
  annex: roomAnnex,
  foyer: roomFoyer,
  lockers: roomLockers,
  showers: roomShowers,
  infirmary: roomInfirmary,
  filtration: roomFiltration,
  north: roomsNorthWing,
  shell: roomsAll,
  yard: roomsAll,
};
function updateRoomFrusta(rects, mask, cropMatrix, viewProj, frustum) {
  for (let room = 1; room <= roomFiltration; room <<= 1) {
    if (!(mask & room)) continue;
    const rect = rects[room];
    if (rect.l <= -1 && rect.r >= 1 && rect.b <= -1 && rect.t >= 1) {
      rect.clip = frustum;
      continue;
    }
    const invWidth = 1 / Math.max(1e-7, rect.r - rect.l),
      invHeight = 1 / Math.max(1e-7, rect.t - rect.b);
    cropMatrix.set(
      2 * invWidth,
      0,
      0,
      -(rect.l + rect.r) * invWidth,
      0,
      2 * invHeight,
      0,
      -(rect.b + rect.t) * invHeight,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
    );
    rect.clip = rect.local.setFromProjectionMatrix(cropMatrix.multiply(viewProj));
  }
}
function roomsForSector(sector, box) {
  const mask = sectorRooms[sector] ?? roomsAll;
  return mask === roomHall && box.max.x > 5.65 && box.min.y < 3.51 && box.min.z < 10.5 && box.max.z > -10.5
    ? roomHall | roomAnnex
    : mask;
}
function registerCulledMesh(mesh, batch, multiDraw) {
  const ranges = (
      batch.ranges ?? [
        {
          sector: batch.sector,
          box: batch.geometry.boundingBox,
          start: 0,
          end: batch.geometry.index.count,
        },
      ]
    ).map((r) => ({
      ...r,
      mask: roomsForSector(r.sector, r.box),
    })),
    batched = multiDraw && ranges.length > 1;
  if (batched)
    Object.assign(mesh, {
      isBatchedMesh: true,
      boundingSphere: batch.geometry.boundingSphere,
      colorTexture: null,
      _multiDrawCounts: new Int32Array(ranges.length),
      _multiDrawStarts: new Int32Array(ranges.length),
      _multiDrawCount: 0,
      _matricesTexture: null,
      _indirectTexture: null,
      _colorsTexture: null,
    });
  return {
    mesh: mesh,
    ranges: ranges,
    batched: batched,
    bytes: batch.geometry.index.array.BYTES_PER_ELEMENT,
    water: batch.wet === 3,
    box: batch.geometry.boundingBox,
  };
}
function createRoomCuller(renderer) {
  const multiDraw = !!renderer?.extensions.has("WEBGL_multi_draw"),
    viewProj = new Matrix4(),
    cropMatrix = new Matrix4(),
    frustum = new Frustum(),
    rects = {};
  for (let u = 1; u <= roomFiltration; u <<= 1)
    rects[u] = {
      ...emptyClipRect(),
      local: new Frustum(),
    };
  const entries = [];
  let visibleMask = 0,
    uncullAll = false;
  function includes(u, s) {
    return uncullAll || (!!(u & visibleMask) && (rects[u]?.clip ?? frustum).intersectsBox(s));
  }
  return {
    includes: includes,
    add(u, s) {
      u.frustumCulled = false;
      u.matrixAutoUpdate = false;
      entries.push(registerCulledMesh(u, s, multiDraw));
    },
    update(u, s = false, d = false) {
      viewProj.multiplyMatrices(u.projectionMatrix, u.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProj);
      for (let f = 1; f <= roomFiltration; f <<= 1) {
        const p = rects[f];
        p.l = p.b = 1;
        p.r = p.t = -1;
      }
      visibleMask = visibleRooms(u.position, viewProj, rects);
      uncullAll = d;
      updateRoomFrusta(rects, visibleMask, cropMatrix, viewProj, frustum);
      for (const { mesh: f, ranges: p, batched: x, bytes: b, box: y, water: m } of entries) {
        f.visible = false;
        if ((s && m) || (!d && !frustum.intersectsBox(y))) continue;
        let g = -1,
          k = -1,
          P = 0;
        for (const { start: q, end: L, mask: M, box: C } of p) {
          if (includes(M, C)) {
            if (g < 0) g = q;
            if (x) {
              if (k === q) f._multiDrawCounts[P - 1] += L - q;
              else {
                f._multiDrawStarts[P] = q * b;
                f._multiDrawCounts[P++] = L - q;
              }
            }
            k = L;
          }
        }
        if (!(g < 0)) {
          f.visible = true;
          if (x) f._multiDrawCount = P;
          else {
            if (p.length > 1) f.geometry.setDrawRange(g, k - g);
          }
        }
      }
      return visibleMask;
    },
    mask(u) {
      return visibleRooms(u.position, viewProj.multiplyMatrices(u.projectionMatrix, u.matrixWorldInverse));
    },
  };
}
const solidsGrid = {
  origin: [-15.15, -3.15, -32.35],
  dims: [132, 79, 253],
  pitch: 0.2,
};
function buildSolidsDistanceField(charts) {
  const {
      origin: [originX, originY, originZ],
      dims: [dimX, dimY, dimZ],
      pitch: pitch,
    } = solidsGrid,
    distance = new Uint8Array(dimX * dimY * dimZ).fill(35),
    sliceSize = dimX * dimY;
  for (const { origin: s, u: d, v: f } of charts) {
    if (d.length() * f.length() < 0.1) continue;
    const p = Math.ceil(d.length() / (pitch * 0.44)),
      x = Math.ceil(f.length() / (pitch * 0.44));
    for (let b = 0; b <= x; b++)
      for (let y = 0; y <= p; y++) {
        const m = y / p,
          g = b / x,
          k = Math.floor((s.x + m * d.x + g * f.x - originX) / pitch),
          P = Math.floor((s.y + m * d.y + g * f.y - originY) / pitch),
          q = Math.floor((s.z + m * d.z + g * f.z - originZ) / pitch);
        if (k >= 0 && k < dimX && P >= 0 && P < dimY && q >= 0 && q < dimZ)
          distance[(q * dimY + P) * dimX + k] = 0;
      }
  }
  function sweep(s, d, f) {
    for (let p = 1; p < d; p++) {
      s += f;
      if (distance[s] > distance[s - f] + 1) distance[s] = distance[s - f] + 1;
    }
    for (let p = 1; p < d; p++) {
      s -= f;
      if (distance[s] > distance[s + f] + 1) distance[s] = distance[s + f] + 1;
    }
  }
  for (let s = 0; s < distance.length; s += dimX) sweep(s, dimX, 1);
  for (let s = 0; s < dimZ; s++) for (let d = 0; d < dimX; d++) sweep(s * sliceSize + d, dimY, dimX);
  for (let s = 0; s < sliceSize; s++) sweep(s, dimZ, sliceSize);
  return distance;
}
function createSolidsTexture(charts) {
  const field = buildSolidsDistanceField(charts),
    texture = new Data3DTexture(field, ...solidsGrid.dims);
  texture.format = RedFormat;
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
const torchFluxFragmentShader = `precision highp float;
in vec2 tex;
in vec3 tint;
uniform sampler2D surface;
uniform float alphaCut, diffuse;
uniform bool mapped;
out vec4 flux;
void main(){
  vec4 pixel=mapped?texture(surface,tex):vec4(1.);
  if(pixel.a<alphaCut)discard;
  // 1 / fragment reciprocal W is axial distance for this perspective lens.
  // Albedo is linear. Gloss and metal do not return their full colour as
  // diffuse energy, so apply a material-dependent scattering coefficient.
  flux=vec4(clamp(pixel.rgb*tint*diffuse,0.,.86),1./gl_FragCoord.w);
}
`,
  torchVplFragmentShader = `precision highp float;
precision highp int;
uniform sampler2D flux, opticsTable;
uniform mat4 torchWorld;
uniform float cone, power;
out vec4 data;

vec3 unproject(ivec2 cell) {
  vec2 p=(vec2(cell)+.5)/vec2(textureSize(flux,0))*2.-1.;
  float z=texelFetch(flux,cell,0).w;
  return vec3(p*cone,-1.)*z;
}
vec3 derivative(ivec2 pixel,vec3 p,ivec2 d) {
  vec3 left=p-unproject(pixel-d),right=unproject(pixel+d)-p;
  return (dot(left,left)<dot(right,right))?left:right;
}
void main() {
  // 32 equal-area surface samples, stratified across the reflector. A
  // surface-sample's projected area absorbs the first cosine and 1/rÂ²
  // in the light transport equation. Only its solid angle remains.
  float i=floor(gl_FragCoord.x), count=32.;
  float a=2.39996323*i+.34;
  float r=sqrt((i+.5)/count);
  vec2 uv=vec2(cos(a),sin(a))*(.5*r)+.5;
  ivec2 pixel=ivec2(uv*vec2(textureSize(flux,0)));
  vec4 hit=texelFetch(flux,pixel,0);
  if(hit.w<.04||hit.w>19.){data=vec4(0.);return;}
  vec3 pos=unproject(pixel);
  vec3 dx=derivative(pixel,pos,ivec2(1,0)), dy=derivative(pixel,pos,ivec2(0,1));
  vec3 normal=normalize(cross(dx,dy)+vec3(0.,0.,1e-10));
  float cosTheta=inversesqrt(1.+r*r*cone*cone);
  float area=cone*cone/count*cosTheta*cosTheta*cosTheta;
  vec3 light=textureLod(opticsTable,(.5+uv*383.)/vec2(512.,384.),0.).rgb*hit.rgb*power*area;
  if(gl_FragCoord.y<1.)data=torchWorld*vec4(pos+.056*normal,1.);
  else if(gl_FragCoord.y<2.)data=torchWorld*vec4(normal,0.);
  else data=vec4(light,1.);
}
`,
  bounceHistoryFragmentShader = `precision highp float;
precision highp int;
uniform sampler2D irradiance,moment,history;
uniform ivec3 cellShift;
uniform float retention;
out vec4 light;
void main(){
  ivec2 pixel=ivec2(gl_FragCoord.xy),p=ivec2(pixel.x,pixel.y%32);
  // Keep the moment next to the flux to use just one scene sampler. Both
  // are linear quantities, blended before any directional normalization.
  light=pixel.y<32?texelFetch(irradiance,p,0):texelFetch(moment,p,0);
  if(retention>0.){
    ivec3 old=ivec3(p.x%32,p.y,p.x/32)+cellShift;
    if(all(greaterThanEqual(old,ivec3(0)))&&all(lessThan(old,ivec3(32)))){
      ivec2 src=ivec2(old.x+32*old.z,old.y+(pixel.y/32)*32);
      light=mix(light,texelFetch(history,src,0),retention);
    }
  }
}
`,
  bounceGatherFragmentShader = `precision highp float;
precision highp int;
precision highp sampler3D;
uniform sampler2D points;
uniform sampler3D solids;
uniform vec3 gridMin, gridExtent;
uniform float cellSize;
uniform vec3 bounceOrigin;
uniform float bounceStep;
layout(location=0) out vec4 light;
layout(location=1) out vec4 moment;
float visibility(vec3 p,vec3 wi,float d) {
  // Reject secondary paths through closed partitions. Stop just short of
  // the source and receiver to avoid hitting their own occupied cells.
  float t=.202;
  for(int j=0;j<14;j++){
    if(t>=d-.198)return 1.;
    float dist=texture(solids,(p+t*wi-gridMin)/gridExtent).r*255.;
    if(dist<.5)return 0.;
    t+=max(1.,(dist-1.)*.57735)*cellSize;
  }
  // Don't light through a wall just because the march ran out of steps.
  return smoothstep(d-.41,d-.198,t);
}
void main(){
  ivec2 cell=ivec2(gl_FragCoord.xy);
  vec3 p=bounceOrigin+bounceStep*vec3(cell.x%32,cell.y%32,cell.x/32);
  vec3 total=vec3(0.),axis=vec3(0.);
  for(int i=0;i<32;i++){
    vec4 hit=texelFetch(points,ivec2(i,0),0);
    if(hit.w==0.)continue;
    vec3 dp=hit.xyz-p;
    float sq=dot(dp,dp)+.0001;
    if(sq>64.)continue;
    vec3 n=texelFetch(points,ivec2(i,1),0).xyz;
    vec3 wi=dp*inversesqrt(sq);
    float weight=max(0.,dot(n,-wi));
    if(weight<.002)continue;
    float d=sqrt(sq);
    vec3 flux=texelFetch(points,ivec2(i,2),0).xyz;
    float k=weight*(1.-smoothstep(20.,64.,sq))/(sq+.196);
    if(k*max(max(flux.r,flux.g),flux.b)<.000032)continue;
    vec3 v=k*flux*visibility(p,wi,d);
    total+=v;
    axis+=wi*dot(v,vec3(.2126,.7152,.0722));
  }
  // Both outputs share all 32 visibility tests.
  light=vec4(total,1.);
  moment=vec4(axis,0.);
}
`,
  torchFluxVertexShader = `
precision highp float;
in vec3 position;
in vec3 color;
in vec2 uv;
uniform mat4 projectionMatrix,viewMatrix;
out vec2 tex;
out vec3 tint;
void main() {
  tex=uv;
  tint=color;
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}
`;
function createTorch(renderer, world, assets, placeholderDepth, scree, lowQuality = false) {
  const shadowSize = lowQuality ? 768 : 1536,
    coneTan = Math.tan((33.5 * Math.PI) / 180),
    culler = createRoomCuller(renderer),
    torchCamera = new PerspectiveCamera(67, 1, 0.018, 34),
    fluxTarget = createTarget(shadowSize, shadowSize, true);
  fluxTarget.depthTexture.compareFunction = LessEqualCompare;
  fluxTarget.depthTexture.magFilter = fluxTarget.depthTexture.minFilter = LinearFilter;
  const fluxScene = new Scene(),
    opticsTexture = assets.optics,
    vplTarget = createTarget(32, 3),
    gatherTarget = createTarget(1024, 32, false, 2),
    bounceTargets = [createTarget(1024, 64), createTarget(1024, 64)];
  let bounceIndex = 0;
  const historyPass = fullscreenPass(bounceHistoryFragmentShader, {
      irradiance: uniform(gatherTarget.textures[0]),
      moment: uniform(gatherTarget.textures[1]),
      history: uniform(bounceTargets[1].texture),
      cellShift: uniform(new Int32Array(3)),
      retention: uniform(0),
    }),
    previousOrigin = new Vector3();
  vplTarget.texture.minFilter = vplTarget.texture.magFilter = NearestFilter;
  const uniforms = {
      torchPower: uniform(0),
      torchPosition: uniform(torchCamera.position),
      torchVP: uniform(new Matrix4()),
      opticsTable: uniform(opticsTexture),
      torchDepth: uniform(placeholderDepth),
      bounceOrigin: uniform(new Vector3()),
      bounceStep: uniform(0.46),
      torchBounce: uniform(bounceTargets[0].texture),
    },
    vplPass = fullscreenPass(torchVplFragmentShader, {
      flux: uniform(fluxTarget.texture),
      torchWorld: uniform(torchCamera.matrixWorld),
      cone: uniform(coneTan),
      power: uniforms.torchPower,
      opticsTable: uniforms.opticsTable,
    });
  let gatherPass = null;
  function buildFluxScene() {
    const z = new Map();
    for (const U of world.batches) {
      if (!U.shadow) continue;
      const N = U.material,
        _ = N.userData,
        O = assets.textures.get(_.map),
        X = [_.map || "", N.alphaTest, N.metalness, N.name === "lagoon"].join("/");
      if (!z.has(X))
        z.set(
          X,
          rawMaterial(
            torchFluxVertexShader,
            torchFluxFragmentShader,
            {
              mapped: uniform(!!O),
              surface: uniform(O ?? null),
              alphaCut: uniform(N.alphaTest),
              diffuse: uniform((1 - 0.83 * N.metalness) * (N.name === "lagoon" ? 0.66 : 0.83)),
            },
            {
              side: DoubleSide,
            },
          ),
        );
      const ce = new Mesh(U.geometry, z.get(X));
      culler.add(ce, U);
      fluxScene.add(ce);
    }
    scree.attachLamp(fluxScene);
    const S = new Vector3(...solidsGrid.origin),
      F = new Vector3(...solidsGrid.dims).multiplyScalar(solidsGrid.pitch);
    gatherPass = fullscreenPass(bounceGatherFragmentShader, {
      points: uniform(vplTarget.texture),
      solids: uniform(createSolidsTexture(world.atlas.charts)),
      gridMin: uniform(S),
      gridExtent: uniform(F),
      cellSize: uniform(solidsGrid.pitch),
      bounceOrigin: uniforms.bounceOrigin,
      bounceStep: uniforms.bounceStep,
    });
  }
  const smoothedDir = new Vector3(),
    targetDir = new Vector3(),
    aimPoint = new Vector3(),
    lastDir = new Vector3(),
    lastPosition = new Vector3();
  let switchOnTime = -20,
    lastGi = false;
  const biasMatrix = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  function draw(z, S, F, U, N) {
    if (!S.torch) {
      uniforms.torchPower.value = 0;
      return;
    }
    if (!gatherPass) buildFluxScene();
    const _ = !uniforms.torchPower.value;
    if (_) switchOnTime = F;
    const O = S.motion,
      X = S.still ? 1 : Math.max(0, F - switchOnTime);
    uniforms.torchPower.value = 12.65 * (1 + 0.11 * Math.exp(-X * 19));
    torchCamera.position
      .set(0.139 + Math.sin(F * 1.77) * 0.011 * O, -0.168 + 0.013 * Math.sin(F * 2.35) * O, -0.096)
      .applyQuaternion(z.quaternion)
      .clampLength(0, 0.222)
      .add(z.position);
    targetDir
      .set(0.008 + 0.013 * Math.cos(F * 2.1) * O, -0.027 + 0.009 * Math.sin(F * 2.93) * O, -1)
      .applyQuaternion(z.quaternion)
      .normalize();
    if (_ || N || !O) smoothedDir.copy(targetDir);
    else {
      smoothedDir.lerp(targetDir, 1 - Math.exp(-U * 14)).normalize();
      const he = smoothedDir.angleTo(targetDir);
      if (he > 0.167)
        smoothedDir.lerp(targetDir, 1 - (0.167 + 0.092 * Math.tanh((he - 0.167) / 0.092)) / he).normalize();
    }
    if (
      !_ &&
      !N &&
      lastGi === S.gi &&
      X > 0.46 &&
      torchCamera.position.distanceToSquared(lastPosition) < 1e-7 &&
      smoothedDir.distanceToSquared(lastDir) < 2e-8
    )
      return;
    const ce =
      _ || N || !lastGi
        ? 0
        : Math.min(
            0.8,
            Math.exp(
              -U * 18 -
                7 * smoothedDir.distanceTo(lastDir) -
                2 * torchCamera.position.distanceTo(lastPosition),
            ),
          );
    lastDir.copy(smoothedDir);
    lastPosition.copy(torchCamera.position);
    lastGi = S.gi;
    aimPoint.copy(z.position).addScaledVector(smoothedDir, 4.85);
    torchCamera.lookAt(aimPoint);
    torchCamera.updateMatrixWorld();
    uniforms.torchVP.value
      .copy(biasMatrix)
      .multiply(torchCamera.projectionMatrix)
      .multiply(torchCamera.matrixWorldInverse);
    const previousClearColor = renderer.getClearColor(new Color()),
      previousClearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(fluxTarget);
    culler.update(torchCamera, false, S.uncull);
    scree.updateLamp(torchCamera, culler, shadowSize);
    renderer.render(fluxScene, torchCamera);
    uniforms.torchDepth.value = fluxTarget.depthTexture;
    renderer.setClearColor(previousClearColor, previousClearAlpha);
    if (S.gi) {
      const he = uniforms.bounceStep.value;
      previousOrigin.copy(uniforms.bounceOrigin.value);
      uniforms.bounceOrigin.value
        .copy(z.position)
        .addScaledVector(smoothedDir, 4.03)
        .divideScalar(he)
        .round()
        .addScalar(-16)
        .multiplyScalar(he);
      previousOrigin.subVectors(uniforms.bounceOrigin.value, previousOrigin).divideScalar(he).round();
      previousOrigin.toArray(historyPass.uniforms.cellShift.value);
      historyPass.uniforms.retention.value = ce;
      historyPass.uniforms.history.value = bounceTargets[bounceIndex].texture;
      bounceIndex = 1 - bounceIndex;
      vplPass.render(renderer, vplTarget);
      gatherPass.render(renderer, gatherTarget);
      historyPass.render(renderer, bounceTargets[bounceIndex]);
      uniforms.torchBounce.value = bounceTargets[bounceIndex].texture;
    }
  }
  return {
    draw: draw,
    uniforms: uniforms,
    readBounce() {
      if (!gatherPass || !lastGi || !uniforms.torchPower.value) return null;
      const z = new Uint16Array(1024 * 32 * 4);
      renderer.readRenderTargetPixels(bounceTargets[bounceIndex], 0, 0, 1024, 32, z);
      let S = 0,
        F = 0,
        U = 0;
      for (let N = 0; N < z.length; N += 4) {
        const _ = Math.max(z[N], z[N + 1], z[N + 2]);
        if (_ >= 31744) {
          U++;
          continue;
        }
        if (_ > 1024) S++;
        F = Math.max(F, _);
      }
      return {
        lit: S,
        peak: DataUtils.fromHalfFloat(F),
        nonfinite: U,
      };
    },
  };
}
const screeVertexTemplate = `precision highp float;
precision highp int;
uniform mat4 viewMatrix,projectionMatrix;
uniform vec3 cameraPosition;
uniform float limitPerMetre;
in float position;
in vec4 fragmentData;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
out vec3 vLight;

// Fracture the same small index template in a different way per instance.
// Cap and side vertices share an outline to avoid cracks. The base sinks
// into the true support plane, including the continuous 1:7.5 fall.
uint noise(uint a) {
  a^=a>>16u; a*=0x7feb352du; a^=a>>15u;
  a*=0x846ca68bu; a^=a>>16u;
  return a;
}
vec4 unpackRand(uint v){
  return vec4(uvec4(v,v>>8u,v>>16u,v>>24u)&255u)/255.;
}
#include <profile>
const float rough[8]=float[](.86,.78,.85,.25,.19,.82,.67,.91);
void main(){
  int data=int(fragmentData.z),family=(data>>11)&7;
  int level=data>>14;
  vec2 xz=fragmentData.xy*.001-vec2(38.,36.);
  float y=level==1?clamp(-2.72+(xz.y+6.5)/7.5,-2.72,-1.12):level==2?4.62:level==3?-1.5:0.;
  float slope=float(level==1&&xz.y> -6.5&&xz.y<5.5)/7.5;
  float diameter=float(data&2047)*.0001;
  vec3 center=vec3(xz.x,y,xz.y);
  #if !CAST
  // Fade projected area continuously. The CPU culls only pieces that have
  // already shrunk to zero, irrespective of how a cell crosses a room.
  float cutoff=limitPerMetre*distance(center,cameraPosition);
  diameter*=smoothstep(cutoff,cutoff*2.15+.00001,diameter);
  #endif
  uint seed=uint(fragmentData.w);
  vec4 a=unpackRand(noise(seed+41u));
  vec4 b=unpackRand(noise(seed+497u));
  float turn=fragmentData.w*.0000958738;
  float c=cos(turn),s=sin(turn);
  int id=int(position);
  float height=gauge[family]*(.54+.71*b.x);
  float span=(family==5?.13:.34)+.59*a.x;
  vec2 point;
  float H,occlusion;
  #if FINE
    // Tiny shards have three low edges and an off-centre ridge.
    point=id==0?vec2(1.,-.24):id==1?vec2(-.61,-.94):
      id==2?vec2(-.83,.91):vec2(.73*a.z-.48,.45*b.z-.22);
    H=id==3?height+.11:.023;
    occlusion=id==3?.94:.43;
  #else
    int j=id%5;
    bool top=id<5;
    vec2 p=corners[j];
    p*=.63+.55*fract(float(j+3)*b.y+3.16*a.z);
    p.x+=.16*(p.y*b.w-.4);
    point=p*(top?.63+.34*a.y:1.);
    H=top?height*(.98+.77*p.x*(a.w-.5)+.74*p.y*(b.z-.5)):-.024;
    occlusion=top?.91+.08*p.x:.17;
  #endif
  vec2 offset=mat2(c,s,-s,c)*(point*vec2(.5,.5*span)*diameter);
  vWorld=center+vec3(offset.x,H*diameter+offset.y*slope,offset.y);
  #if !CAST
  vec3 color=swatch[family]*(.46+.76*a.y);
  if(family==3&&a.z>.57)color*=vec3(.14,.46,.51);
  if(family==1&&b.z>.45)color*=vec3(1.47,1.22,1.02);
  color*=mix(.67,1.,smoothstep(.004,.027,diameter));
  vColor=color*occlusion*(level==1&&y< -2.35?.64:1.);
  vNormal=vec3(0.,1.,0.);
  vUV=vWorld.xz*1.83+a.xy;
  vLight=vec3(-1.,diameter,rough[family]);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
}
`,
  screeVertexShader = screeVertexTemplate.replace("#include <profile>", SCREE_GLSL_PROFILE),
  fineScreeIndex = [0, 1, 3, 1, 2, 3, 2, 0, 3],
  screeDepthFragmentShader = `
precision highp float;
out vec4 color;
void main(){
  vec2 d=fract(gl_FragCoord.z*vec2(1.,255.));
  color=vec4(d.x-d.y/255.,d.y,1.,1.);
}`;
function countScreeAbove(values, minSize) {
  let lo = 0,
    hi = values.length >> 2;
  for (; lo < hi;) {
    const mid = (lo + hi) >> 1;
    if ((values[4 * mid + 2] & 2047) >= minSize) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function createScreeGeometry(values, fine, support) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new Uint8BufferAttribute(fine ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 1),
  );
  geometry.setIndex(fine ? fineScreeIndex : SCREE_ROCK_INDICES);
  geometry.setAttribute("fragmentData", new InstancedBufferAttribute(values, 4));
  geometry.instanceCount = values.length / 4;
  let minX = 65535,
    minZ = 65535,
    maxX = 0,
    maxZ = 0;
  for (let u = 0; u < values.length; u += 4) {
    minX = Math.min(values[u], minX);
    maxX = Math.max(values[u], maxX);
    minZ = Math.min(values[u + 1], minZ);
    maxZ = Math.max(values[u + 1], maxZ);
  }
  const supportHeight = (u) =>
      support === 1
        ? Math.max(-2.72, Math.min(-1.12, -2.72 + (u + 6.5) / 7.5))
        : support === 2
          ? 4.62
          : support === 3
            ? -1.5
            : 0,
    padding = fine ? 0.019 : 0.129;
  geometry.boundingBox = new Box3(
    new Vector3(minX * 0.001 - 38, supportHeight(minZ * 0.001 - 36), minZ * 0.001 - 36),
    new Vector3(maxX * 0.001 - 38, supportHeight(maxZ * 0.001 - 36), maxZ * 0.001 - 36),
  ).expandByScalar(padding);
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  return geometry;
}
function createScreeField({ cells: cells, data: data, count: count, totals: totals }) {
  const groups = [];
  for (const { sector: c, support: l, start: u, partition: s, end: d } of cells)
    for (const f of [false, true]) {
      const p = data.subarray((f ? s : u) * 4, (f ? d : s) * 4);
      if (!p.length) continue;
      const x = createScreeGeometry(p, f, l),
        b = x.boundingBox,
        y = roomsForSector(c, b);
      groups.push({
        fine: f,
        values: p,
        geometry: x,
        bounds: b,
        mask: y,
        outside: c === "yard",
      });
    }
  const lampLimit = uniform(1),
    viewLimit = uniform(1);
  let submitted = 0;
  return {
    count: count,
    totals: totals,
    get submitted() {
      return submitted;
    },
    cast(c) {
      const l = rawMaterial(
        screeVertexShader,
        screeDepthFragmentShader,
        {},
        {
          defines: {
            FINE: 0,
            CAST: 1,
          },
          side: DoubleSide,
        },
      );
      for (const u of groups) {
        if (!u.fine) c.add(new Mesh(u.geometry, l));
      }
      return l;
    },
    attachLamp(c) {
      const l = rawMaterial(
        screeVertexShader,
        `
        precision highp float;
        in vec3 vColor;
        out vec4 flux;
        void main(){flux=vec4(.81*vColor,1./gl_FragCoord.w);}
      `,
        {
          limitPerMetre: lampLimit,
        },
        {
          defines: {
            FINE: 0,
            CAST: 0,
          },
          side: DoubleSide,
        },
      );
      for (const u of groups) {
        if (u.fine || u.outside) continue;
        const s = new Mesh(u.geometry, l);
        s.frustumCulled = s.matrixAutoUpdate = false;
        u.lamp = s;
        c.add(s);
      }
    },
    updateLamp(c, l, u) {
      const s = 2.8 / u;
      lampLimit.value = s;
      for (const d of groups) {
        if (!d.lamp || ((d.lamp.visible = false), !l.includes(d.mask, d.bounds))) continue;
        const f = d.bounds.distanceToPoint(c.position);
        if (f > 14) continue;
        const p = countScreeAbove(d.values, 1e4 * s * f);
        d.geometry.instanceCount = p;
        d.lamp.visible = p > 0;
      }
    },
    add(c, l, u, s) {
      const d = new Map();
      for (const f of groups) {
        const p = Number(f.fine) + Number(f.outside) * 2;
        if (!d.has(p)) {
          const b = rawMaterial(
            screeVertexShader,
            l,
            {
              ...u,
              ...(f.outside ? s : {}),
              limitPerMetre: viewLimit,
              exterior: uniform(f.outside),
              mirrorMap: uniform(null),
              albedoMap: uniform(null),
              normalMap: uniform(null),
              hasMap: uniform(false),
              hasNormal: uniform(false),
              metalness: uniform(0),
              opacity: uniform(1),
              gain: uniform(1),
            },
            {
              defines: {
                SURFACE: 13,
                EDGE_FINISH: 0,
                CAST: 0,
                FINE: Number(f.fine),
                HAS_FINISH: 0,
                LOOSE_GLAZE: 0,
                CUTOUT: 0,
              },
            },
          );
          b.name = "Scree / " + p;
          d.set(p, b);
        }
        const x = new Mesh(f.geometry, d.get(p));
        x.matrixAutoUpdate = false;
        x.frustumCulled = false;
        x.renderOrder = f.outside ? 6 : 1;
        c.add(x);
        f.mesh = x;
      }
    },
    update(c, l, u, s, d) {
      const f = (0.5 * u.height) / Math.tan((c.fov * Math.PI) / 360),
        p = (s ? 2.45 : d.quality === "low" ? 1.65 : d.quality === "ultra" ? 0.77 : 1.04) / Math.max(330, f);
      viewLimit.value = p;
      submitted = 0;
      for (const { mesh: x, geometry: b, values: y, bounds: m, mask: g } of groups) {
        x.visible = false;
        if (d.scree === false || !l.includes(g, m)) continue;
        const k = 1e4 * p * m.distanceToPoint(c.position);
        if ((y[2] & 2047) < k) continue;
        const P = countScreeAbove(y, k);
        x.visible = P > 0;
        b.instanceCount = P;
        submitted += P;
      }
    },
  };
}
const clipLeft = (v) => v.w + v.x,
  clipRight = (v) => v.w - v.x,
  clipBottom = (v) => v.w + v.y,
  clipTop = (v) => v.w - v.y,
  clipNear = (v) => v.w + v.z,
  clipFar = (v) => v.w - v.z,
  clipPlanes = [clipNear, clipFar, clipLeft, clipRight, clipBottom, clipTop];
function accumulatePatchBounds(patch, planeY, viewProj, bounds) {
  const [minX, minZ, maxX, maxZ] = patch;
  let polygon = [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ].map(([l, u]) => new Vector4(l, planeY, u, 1).applyMatrix4(viewProj));
  for (const l of clipPlanes) {
    if (!polygon.length) return;
    let u = polygon.at(-1),
      s = l(u);
    const clipped = [];
    for (const vertex of polygon) {
      const distance = l(vertex);
      if (s < 0 != distance < 0) clipped.push(u.clone().lerp(vertex, s / (s - distance)));
      if (distance >= 0) clipped.push(vertex);
      u = vertex;
      s = distance;
    }
    polygon = clipped;
  }
  for (const l of polygon) {
    const u = (l.x / l.w) * 0.5 + 0.5,
      s = (l.y / l.w) * 0.5 + 0.5;
    bounds.min.x = Math.min(bounds.min.x, u);
    bounds.min.y = Math.min(bounds.min.y, s);
    bounds.max.x = Math.max(bounds.max.x, u);
    bounds.max.y = Math.max(bounds.max.y, s);
  }
}
function cropCameraToBounds(camera, target, bounds, margin) {
  const { width: fullWidth, height: fullHeight } = target,
    left = Math.max(0, Math.floor(fullWidth * (bounds.min.x - margin))),
    bottom = Math.max(0, Math.floor(fullHeight * (bounds.min.y - margin))),
    regionWidth = Math.min(fullWidth, Math.ceil(fullWidth * (bounds.max.x + margin))) - left,
    regionHeight = Math.min(fullHeight, Math.ceil(fullHeight * (bounds.max.y + margin))) - bottom;
  target.viewport.set(left, bottom, regionWidth, regionHeight);
  target.scissor.copy(target.viewport);
  target.scissorTest = true;
  const cropMatrix = new Matrix4().set(
    fullWidth / regionWidth,
    0,
    0,
    (fullWidth - 2 * left - regionWidth) / regionWidth,
    0,
    fullHeight / regionHeight,
    0,
    (fullHeight - 2 * bottom - regionHeight) / regionHeight,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
  );
  camera.projectionMatrix.premultiply(cropMatrix);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
function applyObliqueClip(camera, planeY) {
  const plane = new Plane(new Vector3(0, 1, 0), -planeY - 0.001);
  plane.applyMatrix4(camera.matrixWorldInverse);
  const clipPlane = new Vector4(...plane.normal, plane.constant),
    scale = new Vector4(Math.sign(clipPlane.x) || 1, Math.sign(clipPlane.y) || 1, 1, 1)
      .applyMatrix4(camera.projectionMatrixInverse)
      .dot(clipPlane);
  if (scale <= 1e-6) return false;
  clipPlane.multiplyScalar(2 / scale);
  const projection = camera.projectionMatrix.elements;
  projection[2] = clipPlane.x - projection[3];
  projection[6] = clipPlane.y - projection[7];
  projection[10] = clipPlane.z - projection[11];
  projection[14] = clipPlane.w - projection[15];
  return true;
}
function createMirror(planeY, patches, margin) {
  return {
    y: planeY,
    patches: patches,
    margin: margin,
    map: uniform(null),
    vp: uniform(new Matrix4()),
    valid: false,
    cached: new Matrix4(),
    bounds: new Box2(),
    region: uniform(new Vector4()),
  };
}
function createMirrors() {
  const mirrors = [
      createMirror(
        0,
        [
          [-14.5, -17.5, -11.82, 17.5],
          [-1.18, -17.5, 5.5, 17.5],
          [-11.82, -17.5, -1.18, -12.82],
          [-11.82, 12.82, -1.18, 17.5],
          [5.8, -10.5, 10.3, 10.5, roomAnnex],
          [-14.5, -31.5, 5.5, -17.9, roomsNorthWing],
        ],
        0.115,
      ),
      createMirror(-1.12, [[-11.5, 5.5, -1.5, 12.5]], 0.109),
      createMirror(POOL_WATER_SURFACE_Y, [[-11.5, -12.5, -1.5, -5.93]], 0.069),
    ],
    mirrorCamera = new PerspectiveCamera(),
    viewProj = new Matrix4();
  function render(camera, targets, renderSettings, drawScene, forceUpdate, roomMask = roomsAll) {
    for (const u of mirrors) u.map.value = null;
    if (renderSettings.reflections) {
      mirrorCamera.copy(camera, false);
      mirrorCamera.quaternion.x *= -1;
      mirrorCamera.quaternion.z *= -1;
      for (const [u, mirror] of mirrors.entries()) {
        const target = targets[u];
        mirror.visible = false;
        if (camera.position.y <= mirror.y + 0.001) continue;
        mirrorCamera.position.y = 2 * mirror.y - camera.position.y;
        mirrorCamera.updateMatrixWorld();
        mirrorCamera.updateProjectionMatrix();
        viewProj.multiplyMatrices(mirrorCamera.projectionMatrix, mirrorCamera.matrixWorldInverse);
        if (
          !forceUpdate &&
          !renderSettings.torch &&
          !mirror.torch &&
          mirror.valid &&
          mirror.cached.equals(viewProj)
        ) {
          mirror.visible = true;
          continue;
        }
        mirror.valid = false;
        mirror.region.value.set(0, 0, 0, 0);
        mirror.bounds.makeEmpty();
        for (const patch of mirror.patches) {
          if (roomMask & (patch[4] ?? roomHall))
            accumulatePatchBounds(patch, mirror.y, viewProj, mirror.bounds);
        }
        if (
          mirror.bounds.isEmpty() ||
          (mirror.vp.value.copy(viewProj),
          cropCameraToBounds(mirrorCamera, target, mirror.bounds, mirror.margin),
          !applyObliqueClip(mirrorCamera, mirror.y))
        )
          continue;
        drawScene(mirrorCamera, target, mirror.y);
        const { x: f, y: p, z: x, w: b } = target.viewport;
        mirror.region.value.set(
          f / target.width,
          p / target.height,
          (f + x) / target.width,
          (p + b) / target.height,
        );
        mirror.visible = mirror.valid = true;
        mirror.torch = renderSettings.torch;
        mirror.cached.copy(viewProj);
      }
      for (const [u, mirror] of mirrors.entries()) {
        if (mirror.visible) mirror.map.value = targets[u].texture;
      }
    }
  }
  return {
    mirrors: mirrors,
    render: render,
  };
}
const surfaceFragmentShader = surfaceFragmentTemplate
    .replace("#include <props>", propFinishChunk)
    .replace("#include <finish>", weatheringChunk)
    .replace("#include <handlight>", handLightChunk)
    .replace("#include <specular>", specularChunk),
  shadowCasterVertexShader = `
precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 projectionMatrix,viewMatrix;
out vec2 tex;
void main(){tex=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
`,
  shadowCasterFragmentShader = `
precision highp float;
in vec2 tex;
uniform sampler2D map;
uniform float cutoff;
uniform int pane;
out vec4 color;
void main(){
  float z=gl_FragCoord.z;
  if(pane>0){
    float dust=sqrt(texture(map,tex).r);
    if(pane==2&&dust<.079)discard;
    float transmit=pane==2?clamp(.65-.8*dust,.12,.79):clamp(.84-1.11*dust,.16,.89);
    color=vec4(1.,1.,transmit,1.);
    return;
  }
  if(cutoff>0. && texture(map,tex).a<cutoff)discard;
  // Retain a linearly filterable blocker depth in RG. Blue is the
  // separately accumulated transmission through overlapping glass.
  vec2 d=fract(z*vec2(1.,255.));
  color=vec4(d.x-d.y/255.,d.y,1.,1.);
}
`;
function renderSunShadow(renderer, batches, assets, shadowSize, scree) {
  const casterScene = new Scene(),
    casterMaterials = new Map();
  for (const y of batches) {
    const { userData: userData, alphaTest: alphaTest, name: materialName } = y.material,
      paneKind = materialName === "paneBroken" ? 2 : materialName.startsWith("pane") ? 1 : 0;
    if (!y.shadow && !paneKind) continue;
    const materialKey = paneKind || alphaTest ? materialName : "solid";
    if (!casterMaterials.has(materialKey))
      casterMaterials.set(
        materialKey,
        rawMaterial(
          shadowCasterVertexShader,
          shadowCasterFragmentShader,
          {
            map: uniform(assets.textures.get(userData.map) ?? null),
            cutoff: uniform(alphaTest),
            pane: uniform(paneKind),
          },
          {
            side: DoubleSide,
            forceSinglePass: true,
            ...(paneKind
              ? {
                  depthWrite: false,
                  transparent: true,
                  blending: CustomBlending,
                  blendSrc: ZeroFactor,
                  blendDst: SrcColorFactor,
                }
              : {}),
          },
        ),
      );
    casterScene.add(new Mesh(y.geometry, casterMaterials.get(materialKey)));
  }
  const screeMaterial = scree.cast(casterScene),
    sunCamera = new OrthographicCamera(-28.125, 28.125, 15, -15, 1, 101),
    focus = new Vector3(-3.32, 3.34, -7.12);
  sunCamera.position.copy(focus).addScaledVector(sunDirection, 53);
  sunCamera.lookAt(focus);
  sunCamera.updateMatrixWorld();
  const shadowMatrix = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  shadowMatrix.multiply(sunCamera.projectionMatrix).multiply(sunCamera.matrixWorldInverse);
  const shadowHeight = Math.round((shadowSize * 8) / 15),
    depthTexture = new DepthTexture(shadowSize, shadowHeight, UnsignedIntType);
  depthTexture.compareFunction = LessEqualCompare;
  depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
  const renderTarget = new WebGLRenderTarget(shadowSize, shadowHeight, {
      depthTexture: depthTexture,
    }),
    previousClearColor = renderer.getClearColor(new Color()),
    previousClearAlpha = renderer.getClearAlpha();
  renderer.setClearColor(16777215, 1);
  renderer.setRenderTarget(renderTarget);
  renderer.render(casterScene, sunCamera);
  renderer.setRenderTarget(null);
  bakeShadowBlockerDepth(renderer, renderTarget);
  renderer.setClearColor(previousClearColor, previousClearAlpha);
  for (const y of casterMaterials.values()) y.dispose();
  screeMaterial.dispose();
  const texelSize = 56.25 / shadowSize;
  return {
    rt: renderTarget,
    matrix: shadowMatrix,
    step: new Vector2(1 / shadowSize, 1 / shadowHeight),
    texel: texelSize,
    right: new Vector3().setFromMatrixColumn(sunCamera.matrixWorld, 0),
    up: new Vector3().setFromMatrixColumn(sunCamera.matrixWorld, 1),
  };
}
const skyFragmentShader =
  sharedShaderPrelude +
  `
in vec2 uv;
uniform mat4 skyMatrix;
uniform vec3 cameraPosition;
out vec4 fragColor;
void main(){
  vec4 w=skyMatrix*vec4(uv*2.-1.,1.,1.);
  vec3 ray=normalize(w.xyz/w.w-cameraPosition);
  float toward=max(dot(sun,ray),0.);
  float horizon=1.-smoothstep(-.05,.72,ray.y);
  vec2 dome=ray.xz/max(ray.y+.25,.01)*.24;
  vec4 haze=texture(noiseMap,dome);
  float clouds=smoothstep(.35,.76,haze.x*.56+haze.y*.44);
  vec3 color=mix(vec3(.48,.97,2.25),vec3(2.12,2.43,2.87),horizon);
  color=mix(color,vec3(3.21,3.54,3.94),clouds*.33);
  color+=vec3(3.79,2.17,1.05)*pow(toward,7.);
  color+=vec3(17.,8.35,3.76)*pow(toward,195.);
  color+=vec3(135.,79.,27.)*smoothstep(.999926,.999966,toward);
  fragColor=vec4(color,1.);
}`;
function createDustMotes(uniforms) {
  const random = createMulberry32Rng(1826),
    geometry = new BufferGeometry(),
    positions = new Float32Array(52800 * 3);
  for (let index = 0; index < 52800; index++) {
    const inWing = index >= 25900 && index < 31700,
      inHall = index < 25900;
    positions[3 * index] = inHall || inWing ? -14.45 + random() * 19.94 : 5.86 + random() * 4.25;
    positions[3 * index + 1] = inHall ? -2.45 + random() * 11.57 : 0.18 + random() * (inWing ? 3.81 : 3);
    positions[3 * index + 2] = inHall
      ? -17.45 + random() * 34.9
      : inWing
        ? -31.43 + random() * 13.48
        : -10.3 + random() * 20.6;
    if (index >= 34600) for (let d = 0; d < 3; d++) positions[3 * index + d] = random() * 12;
  }
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const vertexShader =
      sharedShaderPrelude +
      `
  in vec3 position;
  uniform mat4 projectionMatrix,viewMatrix;
  uniform float pxScale;
  uniform vec3 cameraPosition;
  out float alpha;
  out float cold;
  out float scratch;
  void main(){
    float phase=position.x*113.42+position.z*5.7;
    vec3 p=position+vec3(.103*cos(.28*time+phase),.148*sin(.472*time+phase),.12*sin(.22*time+phase));
    bool local=gl_VertexID>=34600;
    if(local) {
      if(torchPower<=0.){gl_Position=vec4(-2.,-2.,-2.,1.);gl_PointSize=1.;return;}
      p=mod(p-cameraPosition+6.,12.)-6.+cameraPosition;
    }
    vec4 v=viewMatrix*vec4(p,1.);
    float d=length(v.xyz);
    float sz=.41+.59*fract(phase*12.69);
    float focus=1.-smoothstep(.29,1.74,d);
    gl_PointSize=clamp(pxScale*sz*(.0058+focus*.004)/d,.76,9.+focus*13.);
    scratch=step(.93,fract(phase*.42));
    gl_Position=projectionMatrix*v;
    float sunlit=visibility((sunMatrix*vec4(p,1.)).xyz);
    float drift=smoothstep(.19,.62,d)*(1.-smoothstep(local?4.1:5.,local?5.9:14.,d));
    float glint=.33+.52*pow(abs(sin(time+phase)),8.);
    float flash=torchPower>0.?luminance(beam(torchVP*vec4(p,1.))):0.;
    float glow=flash/(1.+flash*.35);
    alpha=((local?0.:sunlit*.89)+glow)*sz*drift*glint*(1.-.7*focus);
    cold=smoothstep(.0,.24,glow);
  }`,
    material = rawMaterial(
      vertexShader,
      `
  precision highp float;
  in float alpha;
  in float cold;
  in float scratch;
  out vec4 color;
  void main(){
    vec2 d=gl_PointCoord*2.-1.;
    vec2 wick=vec2((d.x+d.y*.28)*2.65,d.y);
    d=mix(d,wick,scratch);
    float r=dot(d,d);
    float shape=1.-smoothstep(.07,1.,r);
    color=vec4(mix(vec3(.86,.61,.32),vec3(.71,.91,1.1),cold),min(1.,alpha*shape));
  }`,
      uniforms,
      {
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      },
    ),
    points = new Points(geometry, material);
  points.renderOrder = 10;
  return points;
}
function surfaceKind(batch) {
  const name = batch.material.name;
  return batch.wet === 3
    ? 9
    : batch.wet
      ? 1
      : name === "yardShade" || name === "courtyardContact"
        ? 11
        : name === "yardPaving"
          ? 12
          : name === "glass"
            ? 2
            : name.startsWith("yardLeaf")
              ? 3
              : name.startsWith("graf")
                ? 4
                : name === "paneBroken"
                  ? 8
                  : name.startsWith("pane")
                    ? 5
                    : name === "glint"
                      ? 6
                      : name === "ceiling"
                        ? 10
                        : name === "plaster" || name === "paint" || name === "damaged"
                          ? 7
                          : 0;
}
function createWorldView(renderer, world, assets, shadowSize) {
  const scene = new Scene(),
    scree = createScreeField(world.scree),
    sunShadow = renderSunShadow(renderer, world.batches, assets, shadowSize, scree),
    reflections = createMirrors(),
    torch = createTorch(renderer, world, assets, sunShadow.rt.depthTexture, scree, shadowSize < 4096),
    courtCharts = COURT_LIGHTMAP_RECTS.map((M, C) => {
      const E = world.atlas.charts.find((S) => S.court === C);
      if (!E || E.missing) throw Error("Missing courtyard lighting");
      const { x: T, y: D, w: I, h: W } = E,
        { width: w, height: z } = world.atlas;
      return new Vector4(T / w, D / z, I / w, W / z);
    }),
    exteriorUniforms = {
      volume: uniform(assets.garden),
      gridSize: uniform(new Vector3(...GARDEN_LIGHT_GRID.size)),
      gridOrigin: uniform(new Vector3(...GARDEN_LIGHT_GRID.corner)),
      gridStep: uniform(GARDEN_LIGHT_GRID.spacing),
      courtCharts: uniform(courtCharts),
      courtBounds: uniform(COURT_LIGHTMAP_RECTS.map((M) => new Vector4(M.x, M.z, M.width, M.length))),
    },
    shared = {
      ...torch.uniforms,
      earlyShadow: uniform(true),
      sun: uniform(sunDirection),
      time: uniform(0),
      shadowPhase: uniform(0),
      shadowMap: uniform(sunShadow.rt.depthTexture),
      sunMatrix: uniform(sunShadow.matrix),
      shadowStep: uniform(sunShadow.step),
      shadowData: uniform(sunShadow.rt.texture),
      shadowTexel: uniform(sunShadow.texel),
      sunRight: uniform(sunShadow.right),
      sunUp: uniform(sunShadow.up),
      sunPower: uniform(new Vector3(...SUN_POWER_RGB)),
      gridSize: uniform(new Vector3(...LIGHT_VOLUME_GRID.size)),
      gridOrigin: uniform(new Vector3(...LIGHT_VOLUME_GRID.corner)),
      gridStep: uniform(LIGHT_VOLUME_GRID.spacing),
      weather: uniform(assets.textures.get("/surface/weather.webp")),
      weatherN: uniform(assets.textures.get("/surface/weather-n.webp")),
      traces: uniform(assets.textures.get("/surface/traces.webp")),
      drip: uniform(
        Array.from(
          {
            length: 3,
          },
          () => new Vector4(0, 0, 0, -12),
        ),
      ),
      stepWave: uniform(
        Array.from(
          {
            length: 6,
          },
          () => new Vector4(0, 0, -12, 0),
        ),
      ),
      hasReflection: uniform(false),
      specularMap: uniform(assets.textures.get("/light/specular.webp")),
      centers: uniform(LIGHT_PROBE_CENTERS.map((M) => new Vector3(...M))),
      environmentGain: uniform(1),
      reflectionPass: uniform(0),
      indirect: uniform(1),
      pxScale: uniform(1),
      atlas: uniform(assets.atlas),
      volume: uniform(assets.volume),
      noiseMap: uniform(assets.noise),
      microMap: uniform(assets.textures.get("/surface/paint-n.webp")),
      bleedMap: uniform(assets.textures.get("/surface/plaster.webp")),
    },
    { mirrors: mirrors } = reflections,
    culler = createRoomCuller(renderer);
  let uncull = false,
    stepWaveIndex = 0;
  for (const M of world.batches) {
    const C = M.material,
      E = C.userData,
      T = surfaceKind(M),
      { family: D, path: I } = surfaceFamily(C.name),
      W = {
        ...shared,
        propFamily: uniform(D),
        microMap: I ? uniform(assets.textures.get(I)) : shared.microMap,
        ...(M.outside ? exteriorUniforms : {}),
        mirrorMap: M.wet ? mirrors[M.wet - 1].map : uniform(null),
        mirrorRegion: mirrors[Math.max(0, M.wet - 1)].region,
        mirrorVP: mirrors[Math.max(0, M.wet - 1)].vp,
        exterior: uniform(M.outside),
        albedoMap: uniform(assets.textures.get(E.map) ?? null),
        hasMap: uniform(!!E.map),
        normalMap: uniform(assets.textures.get(E.normalMap) ?? null),
        hasNormal: uniform(!!E.normalMap),
        normalGain: uniform(E.bump),
        gain: uniform(1),
        roughness: uniform(C.roughness),
        metalness: uniform(C.metalness),
        opacity: uniform(C.opacity),
        alphaTest: uniform(C.alphaTest),
      },
      w = rawMaterial(surfaceVertexShader, sharedShaderPrelude + surfaceFragmentShader, W, {
        defines: {
          SURFACE: T,
          EDGE_FINISH: +(T === 0 && !!M.geometry.attributes.margins),
          LOOSE_GLAZE: Number(!M.finished && ["ivory", "lagoon", "tile", "gallery-faience"].includes(C.name)),
          HAS_FINISH: Number(M.finished || T === 10),
          CUTOUT: +(C.alphaTest > 0),
        },
        side: C.side,
        transparent: C.transparent,
        depthWrite: C.depthWrite,
        forceSinglePass: true,
      });
    w.name = C.name;
    const z = new Mesh(M.geometry, w);
    z.renderOrder = C.transparent ? M.order : M.outside ? 5 : 0;
    culler.add(z, M);
    scene.add(z);
  }
  scree.add(scene, sharedShaderPrelude + surfaceFragmentShader, shared, exteriorUniforms);
  const skyMatrix = uniform(new Matrix4()),
    skyMaterial = rawMaterial(
      fullscreenVertexShader,
      skyFragmentShader,
      {
        ...shared,
        skyMatrix: skyMatrix,
      },
      {
        depthWrite: false,
        depthTest: true,
        depthFunc: LessEqualDepth,
      },
    ),
    skyGeometry = new BufferGeometry();
  skyGeometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const skyMesh = new Mesh(skyGeometry, skyMaterial);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 8;
  scene.add(skyMesh);
  const dustMotes = createDustMotes(shared),
    dripSplash = createDripSplash(shared);
  scene.add(dustMotes, dripSplash);
  let currentSettings;
  function renderView(M, C) {
    const E = shared.reflectionPass.value === 1;
    culler.update(M, E, uncull);
    scree.update(M, culler, C, E, currentSettings);
    skyMatrix.value.multiplyMatrices(M.matrixWorld, M.projectionMatrixInverse);
    renderer.setRenderTarget(C);
    renderer.render(scene, M);
  }
  return {
    scene: scene,
    shared: shared,
    stones: scree,
    readBounce: torch.readBounce,
    drop(M, C, E, T) {
      const D = C < 0 ? 0 : M < 0 ? 1 : 2;
      shared.drip.value[D].set(M, C < 0 ? POOL_WATER_SURFACE_Y + 0.002 : 0.005, E, T);
    },
    step(M, C, E, T, D) {
      if (!(C > POOL_WATER_SURFACE_Y + 0.02)) {
        shared.stepWave.value[stepWaveIndex].set(M, E, T, Math.min(1.25, D * 0.49));
        stepWaveIndex = (stepWaveIndex + 1) % shared.stepWave.value.length;
      }
    },
    draw(M, C, E, T, D, I) {
      currentSettings = T;
      uncull = !!T.uncull;
      torch.draw(M, T, shared.time.value, D, I);
      shared.earlyShadow.value = T.earlyShadow !== false;
      shared.indirect.value = T.gi;
      shared.environmentGain.value = T.environment;
      shared.pxScale.value = C.height;
      shared.reflectionPass.value = 1;
      dustMotes.visible = dripSplash.visible = false;
      reflections.render(M, E, T, renderView, I, culler.mask(M));
      shared.reflectionPass.value = 0;
      shared.hasReflection.value = !!T.reflections;
      dustMotes.visible = T.dust;
      dripSplash.visible = shared.drip.value.some((W) => shared.time.value - W.w < 0.31);
      renderView(M, C);
    },
  };
}
const atmosphereFragmentShader = `in vec2 uv;
out vec4 result;
uniform sampler2D depthTex;
uniform mat4 invVP;
uniform vec3 eye;
uniform vec2 pixel;
uniform float frame;
uniform float air;
uniform int steps;
uniform bool ao;
vec3 position(vec2 xy) {
  float depth=texture(depthTex,xy).r;
  vec4 p=invVP*vec4(xy*2.-1.,depth*2.-1.,1.);
  return p.xyz/p.w;
}
vec3 nearer(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
float ambient(vec3 P,float d,vec2 coord,float jitter) {
  if(!ao||d>26.)return 1.;
  vec3 dx=nearer(position(coord+vec2(pixel.x,0.))-P,P-position(coord-vec2(pixel.x,0.)));
  vec3 dy=nearer(position(coord+vec2(0.,pixel.y))-P,P-position(coord-vec2(0.,pixel.y)));
  vec3 n=normalize(cross(dx,dy)+vec3(1e-14));
  float freq=clamp(.19/d,pixel.y*3.,.15);
  float occlusion=0.;
  float phi=jitter*6.283;
  vec2 dir=vec2(cos(phi),sin(phi));
  for(int i=0;i<12;i++){
    float s=(float(i)+.51)/12.;
    vec2 offset=dir*vec2(pixel.x/pixel.y,1.)*(freq*s*s+pixel.y*1.5);
    vec3 dp=position(coord+offset)-P;
    float q=dot(dp,dp)+.000001;
    occlusion+=max(0.,(dot(n,dp)-.0024)*inversesqrt(q)-.105)*max(0.,1.-q*5.8);
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
  }
  return 1.-min(.74,occlusion*.159);
}
void main() {
  vec2 coord=(floor(uv/pixel)+.5)*pixel;
  vec3 pos=position(coord);
  vec3 ray=pos-eye;
  float d=length(ray);
  ray/=d;
  // Stop integrating at plaster, glass, or the boundary of the dusty interior.
  float len=airDistances(eye,ray,d).x;
  float jitter=samplePhase(gl_FragCoord.yx+vec2(23.,71.),int(frame));
  float occult=ambient(pos,d,coord,jitter);
  float shaft=0.;
  if(air>0.){
    vec3 sp=(sunMatrix*vec4(eye,1.)).xyz;
    vec3 stride=(sunMatrix*vec4(ray*len/float(steps),0.)).xyz;
    sp+=stride*jitter;
    for(int i=0;i<72;i++){
      if(i>=steps)break;
      float t=(float(i)+jitter)*(len/float(steps));
      vec3 p=eye+ray*t;
      float plume=smoothstep(-2.,3.2,p.y)*smoothstep(-4.,11.4,-p.x);
      float density=.15+plume*.83+smoothstep(1.38,7.2,p.y)*.22;
      shaft+=visibility(sp)*density*smoothstep(.1,2.5,t);
      sp+=stride;
    }
    shaft*=len/float(steps);
  }
  float cone=0.;
  if(torchPower>0.){
    float farT=min(16.,len);
    int count=min(steps,28);
    vec4 origin=torchVP*vec4(eye,1.);
    vec4 line=torchVP*vec4(ray,0.);
    // Use quadratic spacing to resolve the bright air close to the lamp.
    for(int i=0;i<28;i++){
      if(i>=count)break;
      float u=(float(i)+jitter)/float(count);
      float t=farT*u*u;
      vec3 illumination=beam(origin+line*t);
      cone+=luminance(illumination)*smoothstep(.31,1.3,t)*u;
    }
    cone*=2.*farT/float(count);
  }
  result=vec4(shaft,occult,cone,d);
}
`,
  resolveFragmentShader = `in vec2 uv;
out vec4 result;
uniform vec3 eye;
uniform mat4 invVP,previousVP;
uniform sampler2D depthTex;
uniform sampler2D radiance;
uniform sampler2D atmosphere;
uniform sampler2D history;
uniform vec2 pixel;
uniform float stable,air;
uniform bool stationary;

vec3 airSample(float depth){
  vec2 dims=vec2(textureSize(atmosphere,0));
  vec2 xy=uv*dims-.5;
  vec2 f=fract(xy);
  vec3 total=vec3(0.);
  float sum=0.;
  for(int i=0;i<4;i++){
    vec2 offset=vec2(i&1,i>>1);
    vec4 s=texture(atmosphere,(floor(xy)+offset+.5)/dims);
    vec2 weight=mix(vec2(1.)-f,f,offset);
    float delta=(s.a-depth)/(.08+.041*depth);
    float amount=weight.x*weight.y/(1.+delta*delta);
    sum+=amount;
    total+=amount*s.rgb;
  }
  return total/max(1e-12,sum);
}
void main(){
  float z=texture(depthTex,uv).r;
  vec4 pos=invVP*vec4(uv*2.-1.,z*2.-1.,1.);
  pos/=pos.w;
  vec3 ray=pos.xyz-eye;
  float d=length(ray);
  ray/=d;
  vec3 fog=airSample(d);
  float scatter=dot(sun,ray);
  float phase=.255+.68*pow(max(0.,scatter),1.6)+.76*pow(max(0.,scatter),7.);
  float optical=air*airDistances(eye,ray,d).y;
  vec3 extinction=exp(-vec3(.006,.007,.0085)*optical);
  vec3 shafts=vec3(.0112,.0066,.0032)*phase*fog.x*air;
  vec3 freeLight=shafts+vec3(.027,.033,.039)*(1.-extinction);
  freeLight+=vec3(.00122,.00139,.00172)*fog.z*mix(.52,1.,air);
  vec3 transfer=extinction*fog.y;
  vec3 rawColor=texture(radiance,uv).rgb;
  vec3 color=transfer*rawColor+freeLight;
  if(stationary && stable>0.) {
    // All samples land on the same sensor pixel. Average once in linear
    // scene radiance before exposure, bloom, lens effects and the tone curve.
    color=mix(color,texelFetch(history,ivec2(gl_FragCoord.xy),0).rgb,stable);
  } else if(stable>0.) {
    // Reproject the current surface into the prior camera. Restrict its
    // history in radiance space to the footprint of this actual surface.
    vec4 prev=previousVP*pos;
    vec2 oldUV=prev.xy/prev.w*.5+.5;
    vec4 old=texture(history,oldUV);
    vec3 low=rawColor, high=rawColor;
    for(int i=0;i<4;i++){
      vec2 axis=i<2?vec2(1.,0.):vec2(0.,1.);
      vec3 nearColor=texture(radiance,uv+axis*pixel*(i%2==0?1.:-1.)).rgb;
      low=min(nearColor,low);
      high=max(nearColor,high);
    }
    vec3 lo=low*transfer+freeLight;
    vec3 hi=high*transfer+freeLight;
    vec3 slack=.008+.135*color+.14*(hi-lo);
    vec3 past=clamp(old.rgb,max(vec3(0.),lo-slack),hi+slack);
    float mixFactor=stable*exp(-.009*length((uv-oldUV)/pixel));
    mixFactor*=1.-smoothstep(.007,.12,abs(old.a-prev.w)/max(.3,prev.w));
    if(prev.w<0.||any(greaterThan(abs(oldUV-.5),vec2(.5))))mixFactor=0.;
    color=mix(color,past,mixFactor);
  }
  result=vec4(color,1.);
  // Clip W is positive view depth for a perspective projection.
  result.a=1./(invVP*vec4(uv*2.-1.,z*2.-1.,1.)).w;
}
`,
  compositeFragmentShader = `in vec2 uv;
out vec4 result;
uniform sampler2D sceneColor,bloom0,bloom1,bloom2,bloom3,bloom4,meter;
uniform float ev,grain,distort,fringe,halo,hdr,aspect,sharpness,bodycam;
uniform vec2 blur,disc;
uniform float tick;
#ifdef RECORDING
// Offline camera only. Reconstruct the visible point at the centre of
// the exposure. Its projections in the previous and following camera give
// the shutter path, including translation, yaw, breathing and roll.
uniform mat4 invVP,beforeVP,afterVP;
uniform vec3 eye;
uniform float shutter,blackout;
vec3 exposed(vec2 st,vec2 px,out float detail){
  vec4 centre=texture(sceneColor,st);
  vec4 f=invVP*vec4(st*2.-1.,1.,1.);
  vec4 P=vec4(eye+(f.xyz-eye*f.w)*centre.a,1.);
  vec4 start=beforeVP*P,end=afterVP*P;
  vec2 v=(end.xy/max(.03,end.w)-start.xy/max(.03,start.w))*.25;
  float speed=length(v/px);
  v*=min(1.,.139/(speed*px.x+.00001));
  // A short readout delay bends verticals slightly on a whip turn.
  vec2 tap=st+v*(.112*(st.y-.5));
  float extent=length(v/px)*shutter;
  detail=1.-smoothstep(.72,4.,extent);
  if(extent<.68)return centre.rgb;
  int n=int(clamp(ceil(extent)+2.,4.,32.));
  float j=samplePhase(gl_FragCoord.xy,int(tick))-.5;
  float sum=0.;
  vec3 accum=vec3(0.);
  for(int i=0;i<32;i++){
    if(i>=n)break;
    float t=(float(i)+.5+.68*j)/float(n)-.5;
    vec4 s=textureLod(sceneColor,tap+t*shutter*v,0.);
    float outside=smoothstep(.15,.55,abs(centre.a-s.a)/(.05+centre.a));
    float w=(1.-.56*t*t)*(1.-.65*outside);
    accum+=s.rgb*w;
    sum+=w;
  }
  return accum/sum;
}
#endif
float rnd(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 film(vec3 x){
  // Filmic shoulder and measured, neutral shadows. The secondary shoulder
  // is kept above reference white only for the extended-range compositor.
  x=max(vec3(0.),x-.0022);
  vec3 m=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);
  vec3 extra=2.3*(1.-exp(-.23*max(vec3(0.),x-.89)));
  return clamp(m+hdr*extra,0.,1.+2.4*hdr);
}
vec3 sunFlare(vec2 st,float visible){
  if(visible<.003)return vec3(0.);
  vec2 size=vec2(aspect,1.);
  vec2 d=(st-disc)*size;
  float r=length(d);
  float a=atan(d.y,d.x);
  float shape=pow(abs(cos(a*5.+.32)),38.);
  float blades=shape*.72/(1.+r*r*426.);
  float glow=.037/(r*r*235.+.019);
  vec3 color=vec3(1.,.51,.155)*(blades+glow);
  // Low-contrast internal reflections on two opposite elements.
  vec2 v=(disc-.5)*size;
  vec2 p=(st-.5)*size;
  float ring=length(p+.77*v);
  color+=vec3(.23,.45,.36)*.012*(1.-smoothstep(.028,.046,abs(ring-.073)));
  color+=vec3(.95,.49,.21)*.056*(1.-smoothstep(0.,.137,length(p-.42*v)));
  return color*visible;
}
void main(){
  vec2 p=uv*2.-1.;
  vec2 aspectScale=vec2(aspect,1.);
  float r2=dot(p*aspectScale,p*aspectScale)/dot(aspectScale,aspectScale);
  // Inverse radial distortion in sensor coordinates. Keep the centre of
  // the image sharp; chromatic offsets are limited to the outer image.
  float bend=1.+bodycam*distort*(r2+.31*r2*r2-.968);
  vec2 st=.5+.5*p*bend;
  st+=bodycam*blur*(.62*p.y);
  vec2 px=1./vec2(textureSize(sceneColor,0));
  vec2 drift=p*r2*r2*min(fringe,px.x*1.8)*bodycam;
  float crisp=1.;
  #ifdef RECORDING
  vec3 c=exposed(st,px,crisp);
  #else
  vec3 c=texture(sceneColor,st).rgb;
  if(dot(blur,blur)>px.y*px.y*.23){
    c+=texture(sceneColor,st+blur*.33).rgb;
    c+=texture(sceneColor,st-blur*.34).rgb;
    c/=3.;
  }
  #endif
  vec3 around=.25*(texture(sceneColor,st+vec2(px.x,0.)).rgb + texture(sceneColor,st-vec2(px.x,0.)).rgb
                   +texture(sceneColor,st+vec2(0.,px.y)).rgb + texture(sceneColor,st-vec2(0.,px.y)).rgb);
  c.r=mix(c.r,texture(sceneColor,st+drift).r,.67*crisp);
  c.b=mix(c.b,texture(sceneColor,st-drift).b,.72*crisp);
  vec3 high=c-around;
  c+=crisp*clamp(high*sharpness,-c*.20,c*.29);
  vec3 b=texture(bloom0,st).rgb*.26+texture(bloom1,st).rgb*.26
    +texture(bloom2,st).rgb*.22+texture(bloom3,st).rgb*.16+texture(bloom4,st).rgb*.10;
  vec4 smears=texture(noiseMap,st*aspectScale*.48);
  c+=b*(.84+.3*smears.a+.35*(smears.g-.5))*halo;
  vec3 reading=texture(meter,vec2(.5)).rgb;
  c+=sunFlare(st,reading.y)*mix(.53,1.35,bodycam);
  float overshoot=clamp((reading.x-reading.z)/max(.2,reading.x),-.5,.62);
  c*=exp2(ev+.245*bodycam*overshoot)*reading.x;
  c*=mix(1.-.16*r2,1.-.26*r2-.29*r2*r2,bodycam);
  float l=luminance(c);
  // Cool white balance at the low end preserves the amber light source.
  float toe=1.-smoothstep(.038,.43,l);
  vec3 balance=mix(vec3(1.,1.,1.02),vec3(.805,1.014,1.27),toe*bodycam);
  c=max(vec3(0.),mix(vec3(l),c,.92+.16*bodycam)*balance);
  c=film(c);
  c=pow(c,vec3(1./2.2));
  c+=vec3(-.011,.004,.021)*toe*bodycam;
  float noise=rnd(gl_FragCoord.xy+tick)-rnd(gl_FragCoord.yx-tick+14.);
  c+=noise*grain*(1.-.71*min(1.,luminance(c)))*mix(.35,1.,bodycam);
  // Soft fall-off at the physical edge of a small wide-angle lens. A
  // thin rounded housing masks the unused area beyond the image circle.
  vec2 d=abs(p*aspectScale)-aspectScale+.158*min(1.,aspect);
  float edge=min(min(st.x,st.y),min(1.-st.x,1.-st.y));
  float corner=length(max(d,vec2(0.)))-.158*min(1.,aspect);
  float bound=(1.-smoothstep(-.032,.003,corner))*smoothstep(-.003,.009,edge);
  c*=mix(1.,(.97+.03*bound)*bound,bodycam);
  // A bounded transfer through the SDR WebGL swap chain in HDR mode.
  c/=mix(1.,pow(3.4,1./2.2),hdr);
  #ifdef RECORDING
  c*=1.-blackout;
  #endif
  result=vec4(c,1.);
}
`,
  bloomFragmentShader = `precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float first;
out vec4 fragColor;
void main(){
  vec2 pixel=1./vec2(textureSize(src,0));
  vec3 sum=vec3(0.);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec3 c=texture(src,uv+vec2(i,j)*pixel*1.28).rgb;
    if(first>.5){
      float y=max(max(c.x,c.y),c.z);
      c*=smoothstep(.16,1.15,y)*min(1.,8./max(.0001,y));
    }
    sum+=c*float((2-abs(i))*(2-abs(j)));
  }
  fragColor=vec4(sum*.0625,1.);
}
`,
  exposureFragmentShader = `precision highp float;
uniform sampler2D src, previousMeter;
uniform float dt, torchPower;
uniform vec2 disc;
uniform mat4 torchVP,invVP;
uniform vec3 eye;
uniform int initial;
out vec4 result;
float luminance(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){
  // Highlight-weighted auto exposure. Measure the actual HDR image, with
  // a ceiling on any single light source to keep the camera from hunting.
  float total=0.,weight=0.,bright=0.,spot=0.;
  float spotWeight=0.,hot=0.,closeWeight=0.;
  for(int y=0;y<20;y++)for(int x=0;x<32;x++){
    vec2 uv=(vec2(x,y)+.5)/vec2(32.,20.);
    vec4 sampleColor=texture(src,uv);
    float l=luminance(sampleColor.rgb);
    float w=1.1-.91*length(uv-.5);
    total+=w*log2(.0025+min(l,1.96));
    bright+=w*smoothstep(.86,4.,l);
    // The light sits below and to the right of the camera. Meter the
    // projected beam itself (including wrist lag and near-field parallax)
    // so the iris follows a close white object anywhere in that cone.
    if(torchPower>0.){
      vec4 f=invVP*vec4(uv*2.-1.,1.,1.);
      vec3 p=eye+(f.xyz-eye*f.w)*sampleColor.a;
      vec4 h=torchVP*vec4(p,1.);
      vec2 offset=h.xy/max(h.w,.03)-.5;
      float wLamp=(1.-smoothstep(.085,.344,length(offset)))*step(.065,h.w);
      float near=1.-smoothstep(1.16,4.7,h.w);
      float clipped=min(l,3.8);
      spot+=wLamp*clipped;
      hot+=wLamp*clipped*clipped;
      closeWeight+=wLamp*near;
      spotWeight+=wLamp;
    }
    weight+=w;
  }
  float avg=exp2(total/weight);
  float target=clamp(pow(.104/avg,.62+(.29*(1.-smoothstep(.017,.068,avg)))),.385,7.8);
  target/=1.+.69*smoothstep(.064,.39,bright/weight);
  float protect=0.;
  if(torchPower>0.) {
    float norm=1./max(4.,spotWeight);
    float mean=spot*norm;
    float rms=sqrt(hot*norm);
    protect=smoothstep(.03,.61,closeWeight*norm);
    float limitNear=.138+.613/(.076+mix(mean,rms,.82));
    float limitFar=.68+1.23/(.064+mean);
    target=min(target,mix(limitFar,limitNear,protect));
  }
  vec3 last=texture(previousMeter,vec2(.5)).rgb;
  float adapt=1.-exp(-dt*(target>last.x?1.69:3.47+8.8*protect));
  float value=mix(last.x,target,adapt);
  // A fast iris response with a short, damped overshoot relative to the
  // slower exposure estimate. Stored independently of user compensation.
  float trail=mix(last.z,value,1.-exp(-dt*1.72));
  float sun=0.;
  if(all(lessThan(abs(disc-.5),vec2(.5)))){
    vec2 size=vec2(textureSize(src,0));
    for(int k=0;k<16;k++){
      float a=float(k)*2.39996323;
      vec2 uv=disc+vec2(cos(a),sin(a))*sqrt(float(k))*.00095*size.y/size;
      sun+=smoothstep(8.7,30.,luminance(texture(src,uv).rgb))*.0625;
    }
  }
  float visible=mix(last.y,sun,1.-exp(-dt*31.));
  result=initial>0?vec4(target,sun,target,1.):vec4(value,visible,trail,1.);
}
`,
  Vec2 = Vector2,
  Mat4 = Matrix4,
  haltonOffsets = [
    [0.5, 1 / 3],
    [0.25, 2 / 3],
    [0.75, 1 / 9],
    [0.125, 4 / 9],
    [0.625, 7 / 9],
    [0.375, 2 / 9],
    [0.875, 5 / 9],
    [0.0625, 8 / 9],
  ];
function createDefaultSettings(lowEnd = false) {
  return {
    gi: 1,
    air: 1,
    ao: true,
    reflections: true,
    environment: 1,
    dust: true,
    exposure: 0,
    quality: lowEnd ? "low" : "high",
    grain: 0.019,
    halo: 0.032,
    fringe: 62e-5,
    distort: 0.103,
    sharpness: 0.95,
    bodycam: 1,
    hdr: false,
    motion: 1,
    temporal: true,
    torch: false,
  };
}
const qualityPresets = {
  low: {
    maxPixels: 975e3,
    rayScale: 0.333,
    steps: 25,
    reflectionScale: 0.35,
  },
  balanced: {
    maxPixels: 37e5,
    rayScale: 0.43,
    steps: 36,
    reflectionScale: 0.45,
  },
  high: {
    maxPixels: 1 / 0,
    rayScale: 0.5,
    steps: 48,
    reflectionScale: 0.56,
  },
  ultra: {
    maxPixels: 1 / 0,
    rayScale: 0.66,
    steps: 72,
    reflectionScale: 0.85,
  },
};
class FramePipeline {
  constructor(t, n, a, o) {
    this.renderer = t;
    this.settings = o;
    const r = o.quality === "low" ? 3840 : 7680;
    this.set = createWorldView(t, n, a, Math.min(r, t.capabilities.maxTextureSize));
    this.frame = 0;
    this.main = createTarget(1, 1, true);
    this.mirror = Array.from(
      {
        length: 3,
      },
      (l, u) => {
        const s = createTarget(1, 1, true);
        if (u < 2) {
          s.texture.generateMipmaps = true;
          s.texture.minFilter = LinearMipmapLinearFilter;
        }
        return s;
      },
    );
    this.atmo = createTarget();
    this.frames = [createTarget(), createTarget()];
    this.glow = Array.from(
      {
        length: 5,
      },
      () => createTarget(),
    );
    this.reading = [createTarget(), createTarget()];
    const i = {
      ...this.set.shared,
      invVP: uniform(new Mat4()),
      previousVP: uniform(new Mat4()),
      pixel: uniform(new Vec2()),
      eye: uniform(new Vector3()),
      frame: uniform(0),
      air: uniform(1),
      depthTex: uniform(this.main.depthTexture),
    };
    this.uniforms = i;
    this.volume = fullscreenPass(sharedShaderPrelude + atmosphereFragmentShader, {
      ...i,
      steps: uniform(48),
      ao: uniform(true),
    });
    this.resolve = fullscreenPass(sharedShaderPrelude + resolveFragmentShader, {
      ...i,
      atmosphere: uniform(this.atmo.texture),
      radiance: uniform(this.main.texture),
      history: uniform(null),
      stable: uniform(0),
      stationary: uniform(false),
    });
    this.bloom = fullscreenPass(bloomFragmentShader, {
      src: uniform(null),
      first: uniform(0),
    });
    this.toDisc = new Vector4();
    const h = uniform(new Vec2()),
      c = uniform(1);
    this.expose = fullscreenPass(exposureFragmentShader, {
      disc: h,
      torchVP: i.torchVP,
      invVP: i.invVP,
      eye: i.eye,
      torchPower: i.torchPower,
      src: uniform(null),
      previousMeter: uniform(null),
      dt: uniform(0.016),
      initial: uniform(1),
    });
    this.final = fullscreenPass(sharedShaderPrelude + compositeFragmentShader, {
      ...i,
      disc: h,
      bodycam: c,
      ev: uniform(0),
      sharpness: uniform(0.95),
      halo: uniform(0.12),
      grain: uniform(0.025),
      fringe: uniform(73e-5),
      distort: uniform(0.036),
      hdr: uniform(0),
      blur: uniform(new Vec2()),
      tick: uniform(0),
      meter: uniform(null),
      sceneColor: uniform(null),
      aspect: uniform(1),
      bloom0: uniform(this.glow[0].texture),
      bloom1: uniform(this.glow[1].texture),
      bloom2: uniform(this.glow[2].texture),
      bloom3: uniform(this.glow[3].texture),
      bloom4: uniform(this.glow[4].texture),
    });
    this.previousLook = new Vector3();
    this.cameraDirection = new Vector3();
    this.stats = {};
    this.renderer.info.autoReset = false;
  }
  resize(t, n, a = 1) {
    const o = qualityPresets[this.settings.quality],
      r = this.renderer.capabilities.maxTextureSize,
      i = Math.min(a, r / Math.max(t, n), Math.sqrt(o.maxPixels / (t * n))),
      h = Math.max(2, Math.round(t * i)),
      c = Math.max(2, Math.round(n * i));
    this.width = h;
    this.height = c;
    this.renderer.setSize(h, c, false);
    this.uniforms.pixel.value.set(1 / h, 1 / c);
    this.final.uniforms.aspect.value = h / c;
    this.volume.uniforms.steps.value = o.steps;
    const l = (u, s = 1) => u.setSize(Math.max(1, Math.floor(h * s)), Math.max(1, Math.floor(c * s)));
    l(this.main);
    this.mirror.forEach((u, s) => l(u, o.reflectionScale * (s === 2 ? 1 : 0.86)));
    l(this.atmo, o.rayScale);
    this.frames.forEach((u) => l(u));
    this.glow.forEach((u, s) => l(u, 1 / 2 ** (s + 1)));
    this.uniforms.depthTex.value = this.main.depthTexture;
    this.reset();
  }
  invalidate() {
    this.cut = true;
  }
  reset() {
    this.frame = 0;
    this.invalidate();
  }
  render(t, n, a, o = null) {
    const r = this.renderer,
      i = this.frame,
      h = this.uniforms,
      c = o?.settings ?? this.settings;
    r.info.reset();
    t.updateMatrixWorld();
    const l = haltonOffsets[i % haltonOffsets.length];
    t.updateProjectionMatrix();
    if (c.temporal) {
      t.projectionMatrix.elements[8] += (2 * (o ? o.offset[0] : l[0] - 0.45)) / this.width;
      t.projectionMatrix.elements[9] += (2 * (o ? o.offset[1] : l[1] - 0.5)) / this.height;
      if (o) {
        const g = t.projectionMatrix.elements;
        g[8] -= o.shiftX * g[0];
        g[9] -= o.shiftY * g[5];
      }
      t.projectionMatrixInverse.copy(t.projectionMatrix).invert();
    }
    h.time.value = n;
    h.frame.value = i % 1024;
    h.shadowPhase.value = c.temporal ? i % 8 : 0;
    h.air.value = c.air;
    h.eye.value.copy(t.position);
    h.invVP.value.multiplyMatrices(t.matrixWorld, t.projectionMatrixInverse);
    this.set.draw(t, this.main, this.mirror, c, a, !i || this.cut);
    this.volume.uniforms.ao.value = c.ao;
    this.volume.render(r, this.atmo);
    const u = i % 2,
      s = 1 - u,
      d = this.frames[u];
    this.resolve.uniforms.history.value = this.frames[s].texture;
    this.resolve.uniforms.stationary.value = !!o;
    this.resolve.uniforms.stable.value =
      i && !this.cut && c.temporal ? Math.min(i / (i + 1), o ? 1 : 0.73) : 0;
    this.resolve.render(r, d);
    if (o && !o.last) {
      this.cut = false;
      this.frame++;
      return;
    }
    h.previousVP.value.multiplyMatrices(t.projectionMatrix, t.matrixWorldInverse);
    const f = this.expose.uniforms,
      p = this.toDisc.set(...h.sun.value, 0);
    p.applyMatrix4(t.matrixWorldInverse).applyMatrix4(t.projectionMatrix);
    if (p.w > 0.01) f.disc.value.set((p.x / p.w) * 0.5 + 0.5, (p.y / p.w) * 0.5 + 0.5);
    else f.disc.value.set(-4, -4);
    this.final.uniforms.bodycam.value = c.bodycam;
    f.src.value = d.texture;
    f.previousMeter.value = this.reading[s].texture;
    f.initial.value = i && !o ? 0 : 1;
    f.dt.value = a;
    this.expose.render(r, this.reading[u]);
    let x = d;
    for (const g of this.glow) {
      this.bloom.uniforms.src.value = x.texture;
      this.bloom.uniforms.first.value = x === d ? 1 : 0;
      this.bloom.render(r, g);
      x = g;
    }
    const b = this.final.uniforms;
    b.sceneColor.value = d.texture;
    b.meter.value = this.reading[u].texture;
    b.tick.value = ((n * 30) | 0) % 32768;
    b.ev.value = c.exposure;
    b.hdr.value = c.hdr ? 1 : 0;
    for (const g of ["halo", "grain", "fringe", "distort", "sharpness"]) b[g].value = c[g];
    t.getWorldDirection(this.cameraDirection);
    const y = this.previousLook.transformDirection(t.matrixWorldInverse),
      m = b.blur.value;
    if (i && a > 0)
      m.set(y.x / t.aspect, y.y)
        .multiplyScalar(Math.min(0.51, 0.0021 / a) * c.motion)
        .clampLength(0, 0.004);
    else m.set(0, 0);
    this.previousLook.copy(this.cameraDirection);
    this.final.render(r);
    this.stats = {
      draws: r.info.render.calls,
      triangles: r.info.render.triangles,
      textures: r.info.memory.textures,
      resolution: [this.width, this.height],
    };
    this.cut = false;
    this.frame++;
  }
}
const hdrPresentShader = `
@group(0) @binding(0) var frame: texture_2d<f32>;

@vertex fn vertex(@builtin(vertex_index) n: u32) -> @builtin(position) vec4f {
  let uv = vec2f(f32((n<<1u)&2u),f32(n&2u));
  return vec4f(uv*2.-vec2f(1.),0.,1.);
}

@fragment fn present(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let signal = textureLoad(frame, vec2i(pos.xy), 0).rgb;
  let scale = pow(3.4,1./2.2);
  return vec4f(signal * scale, 1.);
}
`;
async function createHdrPresenter(sourceCanvas, hdrCanvas, onDisable) {
  if (!navigator.gpu || !isSecureContext) return null;
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: "high-performance",
  });
  if (!adapter) return null;
  const gpuContext = hdrCanvas.getContext("webgpu");
  if (!gpuContext || typeof gpuContext.getConfiguration != "function") return null;
  const device = await adapter.requestDevice(),
    format = "rgba16float",
    {
      RENDER_ATTACHMENT: renderAttachment,
      COPY_SRC: copySrc,
      COPY_DST: copyDst,
      TEXTURE_BINDING: textureBinding,
    } = GPUTextureUsage;
  device.pushErrorScope("validation");
  gpuContext.configure({
    device: device,
    format: format,
    colorSpace: "srgb",
    alphaMode: "opaque",
    usage: renderAttachment | copySrc,
    toneMapping: {
      mode: "extended",
    },
  });
  if ((await device.popErrorScope()) || gpuContext.getConfiguration()?.toneMapping?.mode !== "extended") {
    gpuContext.unconfigure();
    device.destroy();
    return null;
  }
  const shaderModule = device.createShaderModule({
      code: hdrPresentShader,
    }),
    pipeline = await device.createRenderPipelineAsync({
      layout: "auto",
      vertex: {
        module: shaderModule,
        entryPoint: "vertex",
      },
      fragment: {
        module: shaderModule,
        entryPoint: "present",
        targets: [
          {
            format: format,
          },
        ],
      },
    });
  let frameTexture,
    bindGroup,
    enabled = true;
  function disable(g) {
    if (enabled) {
      enabled = false;
      console.warn("Disabling extended-range presentation", g?.message);
      hdrCanvas.hidden = true;
      onDisable();
    }
  }
  device.lost.then(disable);
  device.addEventListener("uncapturederror", (g) => disable(g.error));
  function draw(g = false) {
    if (enabled)
      try {
        const width = sourceCanvas.width,
          height = sourceCanvas.height;
        if (!frameTexture || frameTexture.width !== width || frameTexture.height !== height) {
          hdrCanvas.width = width;
          hdrCanvas.height = height;
          frameTexture?.destroy();
          frameTexture = device.createTexture({
            size: [width, height],
            format: "rgba8unorm",
            usage: textureBinding | copyDst | renderAttachment,
          });
          bindGroup = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              {
                binding: 0,
                resource: frameTexture.createView(),
              },
            ],
          });
        }
        device.queue.copyExternalImageToTexture(
          {
            source: sourceCanvas,
          },
          {
            texture: frameTexture,
            colorSpace: "srgb",
          },
          [width, height],
        );
        const currentTexture = gpuContext.getCurrentTexture(),
          encoder = device.createCommandEncoder(),
          pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: currentTexture.createView(),
                loadOp: "clear",
                storeOp: "store",
                clearValue: [0, 0, 0, 1],
              },
            ],
          });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        let readback;
        const bytesPerRow = Math.ceil((width * 8) / 256) * 256;
        if (g) {
          readback = device.createBuffer({
            size: bytesPerRow * height,
            usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
          });
          encoder.copyTextureToBuffer(
            {
              texture: currentTexture,
            },
            {
              buffer: readback,
              bytesPerRow: bytesPerRow,
            },
            [width, height],
          );
        }
        device.queue.submit([encoder.finish()]);
        hdrCanvas.hidden = false;
        if (readback)
          return (async () => {
            await readback.mapAsync(GPUMapMode.READ);
            const halfPixels = new Uint16Array(readback.getMappedRange());
            let overWhite = 0,
              peakBits = 0;
            for (let W = 0; W < height; W++)
              for (let w = 0; w < width; w++) {
                const z = (W * bytesPerRow) / 2 + w * 4,
                  S = Math.max(halfPixels[z], halfPixels[z + 1], halfPixels[z + 2]);
                if (S > 15360) overWhite++;
                peakBits = Math.max(peakBits, S);
              }
            readback.unmap();
            readback.destroy();
            return {
              format: format,
              mode: gpuContext.getConfiguration().toneMapping.mode,
              overWhite: overWhite,
              pixels: width * height,
              peak: (1 + (peakBits & 1023) / 1024) * 2 ** ((peakBits >> 10) - 15),
            };
          })();
      } catch (width) {
        disable(width);
      }
  }
  return {
    draw: draw,
    hide() {
      hdrCanvas.hidden = true;
    },
  };
}
const byId = (id) => document.getElementById(id),
  worldCanvas = byId("world"),
  query = new URLSearchParams(location.search),
  coarsePointer = matchMedia("(pointer:coarse)").matches,
  appSettings = createDefaultSettings(coarsePointer),
  qaMode = query.has("qa"),
  showHints = !(query.has("clean") || qaMode);
let toastTimer,
  contextLost = false,
  activeWalker;
const recoverKey = "afterlight-recover";
function takeRecoveryState() {
  try {
    const state = JSON.parse(sessionStorage.getItem(recoverKey));
    sessionStorage.removeItem(recoverKey);
    if (state && Date.now() - state.time < 12e4) return state;
  } catch {}
}
const recovered = qaMode ? null : takeRecoveryState();
function onContextLost(event) {
  event.preventDefault();
  contextLost = true;
  activeWalker?.pause();
  for (const t of ["intro", "panel", "edr", "pause", "torch-toggle"]) byId(t).hidden = true;
  byId("loading").textContent = "Graphics interrupted. Reopening the poolâ€¦";
  byId("loader").hidden = false;
  byId("reopen").hidden = false;
  if (!qaMode && activeWalker) {
    const { x: t, y: n, z: a } = activeWalker.position,
      { yaw: o, pitch: r } = activeWalker.motion;
    try {
      sessionStorage.setItem(
        recoverKey,
        JSON.stringify({
          time: Date.now(),
          pose: {
            x: t,
            y: n,
            z: a,
            yaw: o,
            pitch: r,
          },
          torch: appSettings.torch,
        }),
      );
    } catch {}
  }
}
worldCanvas.addEventListener("webglcontextlost", onContextLost);
worldCanvas.addEventListener("webglcontextrestored", () => {
  if (!qaMode && !recovered) location.reload();
  else byId("loading").textContent = "Graphics interrupted. Reload to try again.";
});
byId("reopen").onclick = () => location.reload();
function toast(message) {
  if (showHints) {
    byId("toast").textContent = message;
    byId("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => byId("toast").classList.remove("show"), 1350);
  }
}
function loadScree() {
  return new Promise((e, t) => {
    const worker = new Worker(new URL("./workers/scree.worker.js", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data: a }) => {
      worker.terminate();
      e(a);
    };
    worker.onerror = (a) => {
      worker.terminate();
      t(a);
    };
    worker.postMessage(null);
  }).catch(async () =>
    (
      await (async () => {
        const { buildScree: e } = await import("./scene/pool.js").then((t) => t.screeModule);
        return {
          buildScree: e,
        };
      })()
    ).buildScree(),
  );
}
async function boot() {
  if (["high", "low", "balanced", "ultra"].includes(query.get("quality")))
    appSettings.quality = query.get("quality");
  const renderer = new WebGLRenderer({
    canvas: worldCanvas,
    alpha: false,
    antialias: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: qaMode,
  });
  if (
    !renderer.extensions.has("EXT_color_buffer_float") &&
    !renderer.extensions.has("EXT_color_buffer_half_float")
  )
    throw Error("This scene needs a browser with floating-point WebGL 2 color buffers.");
  const camera = new PerspectiveCamera(69, 1, 0.038, 148),
    bakedCharts = await fetch("./light/charts.json", {
      cache: "no-cache",
    }).then((w) => w.json()),
    screePromise = loadScree(),
    world = buildStaticWorld(bakedCharts);
  if (world.atlas.missing) console.info("New faces using volume lighting", world.atlas.missing);
  byId("progress").style.width = "14%";
  byId("loading").textContent = "Loading surfaces and light";
  const assets = await loadSurfaces(
    world,
    renderer,
    (w) => {
      byId("progress").style.width = 14 + 70 * w + "%";
    },
    coarsePointer && appSettings.quality === "low",
  );
  if (contextLost) return;
  world.streams = packBatchStreams(world);
  world.scree = await screePromise;
  byId("loading").textContent = "Developing the first frame";
  const pipeline = new FramePipeline(renderer, world, assets, appSettings);
  let isActive = false,
    suspended = false,
    capturing = false,
    elapsed = 0,
    lastFrameTime = performance.now(),
    idleFrames = 0;
  const walker = new Walker(camera, worldCanvas, world.blockers, startPose, (w) => {
    isActive = w;
    suspended = !w;
    document.body.classList.toggle("active", w);
    byId("panel").hidden = w;
    byId("intro").hidden = true;
    byId("pause").hidden = byId("torch-toggle").hidden = !(w && coarsePointer);
    if (w) worldCanvas.focus();
  });
  activeWalker = walker;
  if (recovered?.pose) walker.teleport(recovered.pose);
  walker.onStep = (w, z, S, F, U) => pipeline.set.step(w, S, z, elapsed, U);
  walker.onDrip = (w, z, S) => pipeline.set.drop(w, S, z, elapsed);
  const demoDrips = [
    [-7.71, -2.645, -8.49],
    [-9.57, 0.025, -24.65],
    [4.2, 0.025, -28.45],
  ];
  let nextDemoDrip = 1.5,
    demoDripCount = 0,
    hdrPresenter = null,
    hdrOverride = null;
  const hdrQuery = matchMedia("(dynamic-range: high)");
  function updateHdrState() {
    appSettings.hdr = !!hdrPresenter && (hdrOverride ?? hdrQuery.matches);
    if (!appSettings.hdr) hdrPresenter?.hide();
    byId("hdr").disabled = !hdrPresenter;
    byId("hdr").checked = appSettings.hdr;
    byId("display").textContent =
      "16-bit scene Â· " +
      (appSettings.hdr ? "Extended HDR output" : hdrPresenter ? "SDR output" : "SDR tone mapping");
    idleFrames = 0;
  }
  function onHdrLost() {
    hdrPresenter = null;
    updateHdrState();
  }
  async function setupHdr() {
    if (!hdrPresenter && (hdrQuery.matches || qaMode || query.has("hdr")))
      try {
        hdrPresenter = await createHdrPresenter(worldCanvas, byId("edr"), onHdrLost);
      } catch (w) {
        console.warn("Extended HDR unavailable", w.message);
      }
    updateHdrState();
  }
  if (query.has("hdr")) hdrOverride = query.get("hdr") !== "0";
  hdrQuery.addEventListener("change", setupHdr);
  byId("hdr").onchange = (w) => {
    hdrOverride = w.target.checked;
    updateHdrState();
  };
  const handleResize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 1 ? 83 : 74;
    pipeline.resize(innerWidth, innerHeight, devicePixelRatio);
    const w = Math.abs(pipeline.width - innerWidth * devicePixelRatio) < 1.1;
    byId("dimensions").textContent =
      pipeline.width + " Ã— " + pipeline.height + (w ? " Â· Native" : " Â· Scaled");
    idleFrames = 0;
  };
  handleResize();
  window.addEventListener("resize", handleResize);
  function watchPixelRatio() {
    matchMedia("(resolution: " + devicePixelRatio + "dppx)").addEventListener(
      "change",
      () => {
        handleResize();
        watchPixelRatio();
      },
      {
        once: true,
      },
    );
  }
  watchPixelRatio();
  function advanceFrame(w) {
    if (isActive) walker.update(w);
    elapsed += w;
    if (isActive && !walker.audio && elapsed > nextDemoDrip) {
      const z = demoDrips[demoDripCount % 3];
      pipeline.set.drop(...z, elapsed);
      nextDemoDrip = elapsed + 1.63 + Math.sin(++demoDripCount * 1.617) * 0.97;
    }
    pipeline.render(camera, elapsed, w);
    if (appSettings.hdr) hdrPresenter.draw();
  }
  let idleStart = 0;
  function animationLoop(w) {
    requestAnimationFrame(animationLoop);
    if (
      contextLost ||
      document.hidden ||
      capturing ||
      (idleFrames || (idleStart = w),
      !isActive && idleFrames > 15 && (suspended || w - idleStart > 6500 || w - lastFrameTime < 1e3 / 12))
    )
      return;
    const z = Math.max(5e-4, Math.min(0.1, (w - lastFrameTime) / 1e3));
    lastFrameTime = w;
    idleFrames = isActive ? 0 : idleFrames + 1;
    advanceFrame(z);
  }
  function startExploring() {
    if (!isActive && !capturing && !contextLost) walker.start();
  }
  function showPanel() {
    if (isActive) walker.pause();
    suspended = true;
    idleFrames = 0;
    byId("intro").hidden = true;
    byId("panel").hidden = false;
    byId("resume").textContent = elapsed > 1 ? "Resume" : "Explore";
  }
  byId("still").onclick = async () => {
    if (capturing || isActive) return;
    capturing = true;
    const w = byId("panel");
    w.setAttribute("aria-busy", "true");
    w.inert = true;
    try {
      const z = await takePhotograph(pipeline, camera, elapsed, {
          samples: 8,
          type: "image/jpeg",
          quality: 0.96,
          onProgress: (F, U) => {
            byId("shutter").textContent = "Saving " + F + " / " + U;
          },
        }),
        S = document.createElement("a");
      S.href = URL.createObjectURL(z);
      S.download = "Afterlight-" + new Date().toISOString().slice(0, 19).replaceAll(":", "-") + ".jpg";
      S.click();
      setTimeout(() => URL.revokeObjectURL(S.href), 3e4);
    } catch (z) {
      toast(z.message);
    } finally {
      w.inert = false;
      w.removeAttribute("aria-busy");
      byId("shutter").textContent = "Save still";
      capturing = false;
      idleFrames = 0;
    }
  };
  byId("enter").onclick = startExploring;
  byId("resume").onclick = startExploring;
  byId("controls").onclick = showPanel;
  byId("pause").onclick = showPanel;
  byId("close").onclick = startExploring;
  function setTorch(w) {
    appSettings.torch = w;
    byId("torch").checked = w;
    byId("torch-toggle").setAttribute("aria-pressed", String(w));
    walker.flashlight(w);
    pipeline.invalidate();
    idleFrames = 0;
  }
  byId("torch").onchange = (w) => setTorch(w.target.checked);
  byId("torch-toggle").onclick = () => {
    setTorch(!appSettings.torch);
    worldCanvas.focus();
  };
  byId("reset").onclick = () => {
    walker.reset();
    setTorch(false);
    pipeline.reset();
    startExploring();
  };
  if (query.has("torch") || recovered?.torch) setTorch(true);
  worldCanvas.addEventListener("click", () => {
    if (!isActive) startExploring();
  });
  byId("quality").value = appSettings.quality;
  byId("quality").onchange = (w) => {
    appSettings.quality = w.target.value;
    handleResize();
  };
  byId("sharpness").oninput = (w) => {
    appSettings.sharpness = +w.target.value;
    idleFrames = 0;
  };
  byId("bodycam").oninput = (w) => {
    appSettings.bodycam = +w.target.value;
    idleFrames = 0;
  };
  byId("motion").oninput = (w) => {
    appSettings.motion = +w.target.value;
    walker.setMotion(appSettings.motion);
  };
  byId("exposure").oninput = (w) => {
    appSettings.exposure = +w.target.value;
    byId("stops").textContent = (appSettings.exposure > 0 ? "+" : "") + appSettings.exposure + " EV";
    idleFrames = 0;
  };
  byId("sound").onchange = (w) => walker.setAudio(w.target.checked);
  for (const w of ["gi", "air", "reflections"])
    byId(w).onchange = (z) => {
      appSettings[w] = +z.target.checked;
      pipeline.invalidate();
      idleFrames = 0;
    };
  await setupHdr();
  if (coarsePointer) {
    byId("guide").textContent = "Drag left side to walk Â· Drag right side to look";
    byId("keys").textContent = byId("guide").textContent;
  }
  document.addEventListener("keydown", (w) => {
    if (!(contextLost || capturing || w.repeat || w.metaKey || w.altKey || w.ctrlKey)) {
      if (w.code === "Escape" && !isActive && !suspended) showPanel();
      if (!w.target.matches("input,select,button")) {
        if ((w.code === "Enter" || w.code === "Space") && !isActive) {
          w.preventDefault();
          startExploring();
        }
        if (w.code === "KeyG") {
          appSettings.gi = 1 - appSettings.gi;
          byId("gi").checked = !!appSettings.gi;
          pipeline.invalidate();
          idleFrames = 0;
          toast(appSettings.gi ? "Bounced light on" : "Bounced light off");
        }
        if ((w.code === "KeyF" && !w.shiftKey) || w.code === "KeyL") {
          w.preventDefault();
          setTorch(!appSettings.torch);
        }
        if (w.code === "KeyF" && w.shiftKey) {
          if (document.fullscreenElement) document.exitFullscreen();
          else document.documentElement.requestFullscreen?.().catch(() => toast("Full screen unavailable"));
        }
      }
    }
  });
  byId("progress").style.width = "95%";
  await new Promise((w) => requestAnimationFrame(w));
  if (!contextLost) {
    advanceFrame(0);
    byId("loader").hidden = true;
    byId("intro").hidden = !showHints;
    if (qaMode)
      window.afterlight = {
        world: world,
        renderer: renderer,
        camera: camera,
        pipeline: pipeline,
        walker: walker,
        s: appSettings,
        draw: advanceFrame,
        photograph: (w, z) => takePhotograph(pipeline, camera, w, z),
        async checkHDR() {
          if (!hdrPresenter) return null;
          const w = appSettings.hdr;
          appSettings.hdr = true;
          pipeline.render(camera, elapsed, 1 / 60);
          const z = await hdrPresenter.draw(true);
          appSettings.hdr = w;
          if (!w) hdrPresenter.hide();
          return z;
        },
        pose(w, z, S, F, U, N = 0) {
          camera.position.set(w, z, S);
          camera.rotation.set(U, F, N, "YXZ");
          pipeline.reset();
        },
        render(w = 1, z = 1 / 60) {
          for (let S = 0; S < w; S++) advanceFrame(z);
          return pipeline.stats;
        },
        resize: handleResize,
      };
    if (!qaMode || query.has("auto")) requestAnimationFrame(animationLoop);
    console.info("Afterlight ready", world.summary, pipeline.stats);
  }
}
boot().catch((e) => {
  console.error(e);
  byId("loading").textContent = e.message;
  byId("reopen").hidden = false;
  byId("loader").hidden = false;
});
