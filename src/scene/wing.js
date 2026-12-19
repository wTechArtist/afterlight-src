import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  createLitterPlacer,
  GRAFFITI_ATLASES,
  placeGraffitiDecal,
  KEYCAP_GLYPH_LABELS,
  PAPER_LABEL_TEXTS,
  upholsteryTextureProps,
  createPoolPropMaterials,
  addCylinderMesh,
  addTubeAlongPath,
  addTorusMesh,
  addPropsGroup,
  addBeveledSlabMesh,
  ephemeraAtlasTiles,
  splineTubeMesh,
  addParametricGridMesh,
  stitchedCushion,
  upholsteryAtlasTiles,
  tinCan,
  labeledBottle,
  latheProfileMesh,
  scatterFloorLitter,
  litterPaperSheet,
  paperTopBox,
  addPropsMesh,
  addExtrudedShapeMesh,
  ceramicMug,
  atlasQuadUv,
} from "./pool.js";
const { PI, sin, cos, min, max } = Math,
  halfPi = PI / 2,
  foyerPrintCells = {},
  foyerPrintSheets = {};
for (const [r, o] of [
  "accueil",
  "soins",
  "douches",
  "vestiaires",
  "local",
  "bassin",
  "caisse",
  "ferme",
].entries()) {
  const n = r % 2,
    x = r >> 1;
  foyerPrintCells[o] = [11 + n * 792, 10 + x * 200, 770, 181];
  foyerPrintSheets[o] = ["plaques", n * 768 + 4, [16, 267, 521, 774][x], 761, 238];
}
for (const [r, o] of ["tarifs", "bains", "recettes", "breche"].entries()) {
  const n = r % 2,
    x = r >> 1;
  foyerPrintCells[o] = [10 + r * 396, 811, 376, 555];
  foyerPrintSheets[o] = ["papers", n * 504 + 4, 7 + x * 766, n ? 514 : 500, 762];
}
const foyerPrintAtlas = {
  width: 1584,
  height: 1376,
  cells: foyerPrintCells,
};
function addChild(parentGroup, child, posX = 0, posY = 0, posZ = 0, rotationY = 0) {
  child.position.set(posX, posY, posZ);
  child.rotation.y = rotationY;
  parentGroup.add(child);
  return child;
}
function addGroup(parentGroup, ...transform) {
  return addChild(parentGroup, new Group(), ...transform);
}
function transformUvs(geometry, uOffset, vOffset, uScale, vScale) {
  const { uv: b } = geometry.attributes;
  for (let i = 0; i < b.count; i++) b.setXY(i, uOffset + b.getX(i) * uScale, vOffset + b.getY(i) * vScale);
  return geometry;
}
function scaleUvs(geometry, uScale, vScale, uOffset = 0, vOffset = 0) {
  return transformUvs(geometry, uOffset, vOffset, uScale, vScale);
}
function markNoBake(object, castShadow = false) {
  object.userData.noBake = true;
  object.userData.noShadow = !castShadow;
  return object;
}
function createFoyerKit(ctx) {
  const rand = ctx.rng(47211),
    { mat: mat, box: box, rod: rod } = ctx,
    mesh = (d, g, h, ...w) => addChild(d, new Mesh(g, h), ...w),
    block = (d, g, h, w, y, k, z, M, j, A = 0) => {
      const T = box(d, g, h, w, y, k, z, M, j, A);
      T.userData.uvOffset = [rand() * 2, rand() * 2];
      return T;
    },
    round = (d, g, h, w, y, k, z, M, j, A, T = 0) => {
      const X = new RoundedBoxGeometry(z, M, j, 1, min(z * 0.48, M * 0.48, j * 0.48, A));
      return mesh(d, scaleUvs(X, z, max(M, j), rand(), rand()), mat(g, h), w, y, k, T);
    },
    lathe = (d, g, h, w, y, k, z, M = 20, j = false) => {
      const A = new LatheGeometry(
          z.map(([Y, R]) => new Vector2(Y, R)),
          M,
        ),
        T = 2 * PI * max(...z.map((Y) => Y[0])),
        X = max(...z.map((Y) => Y[1])) - min(...z.map((Y) => Y[1]));
      return mesh(
        d,
        scaleUvs(A, T, X, rand(), rand()),
        mat(
          g,
          h,
          j
            ? {
                side: 2,
              }
            : {},
        ),
        w,
        y,
        k,
      );
    },
    loop = (d, g, h, w, y, k, z, M, j = 20) => {
      const A = new TorusGeometry(z, M, 5, j);
      return mesh(d, scaleUvs(A, 2 * PI * z, 2 * PI * M, rand(), rand()), mat(g, h), w, y, k);
    },
    pipe = (d, g, h, w, y, k = 10, z = 6) => {
      const M = new CatmullRomCurve3(w.map((j) => new Vector3(...j)));
      return mesh(d, scaleUvs(new TubeGeometry(M, k, y, z), M.getLength(), y * 2 * PI), mat(g, h));
    },
    enamelPrintMat = mat("recepEmail", 16775664, {
      map: "/art/graf-foyer.webp",
      roughness: 0.43,
      alphaTest: 0.42,
      side: 2,
    }),
    paperPrintMat = mat("recepPapier", 16775664, {
      map: "/art/graf-foyer.webp",
      roughness: 0.89,
      alphaTest: 0.43,
      side: 2,
    }),
    ticket = mat("poolprops-tickets", 16777215, {
      map: "/art/poolprops-tickets.webp",
      roughness: 0.89,
      side: 2,
    });
  return {
    kit: ctx,
    rand: rand,
    mat: mat,
    rod: rod,
    mesh: mesh,
    block: block,
    round: round,
    lathe: lathe,
    loop: loop,
    pipe: pipe,
    print: (d, g, h, w, y, k, z, M) => {
      const [j, A, T, X] = foyerPrintCells[g],
        Y = M || new PlaneGeometry(k, z);
      transformUvs(
        Y,
        j / foyerPrintAtlas.width,
        1 - (A + X) / foyerPrintAtlas.height,
        T / foyerPrintAtlas.width,
        X / foyerPrintAtlas.height,
      );
      const R = foyerPrintSheets[g][0] === "papers",
        f0 = markNoBake(mesh(d, Y, R ? paperPrintMat : enamelPrintMat, h, w, y));
      f0.name = "Réception/" + g;
      return f0;
    },
    letters: (d, g, h, w, y, k, z, M, j = false) => {
      const A = KEYCAP_GLYPH_LABELS.includes(g),
        T = A ? KEYCAP_GLYPH_LABELS.indexOf(g) : PAPER_LABEL_TEXTS.indexOf(g);
      if (T < 0) throw Error("Missing inscription " + g);
      const X = A ? 16 : 4,
        Y = (A ? 0 : 8) + Math.floor(T / X),
        R = transformUvs(
          new PlaneGeometry(k, z),
          ((T % X) + 0.012) / X,
          1 - (Y + 0.976) / 16,
          0.976 / X,
          0.952 / 16,
        ),
        f0 = mesh(
          d,
          R,
          mat("annex-letters", M, {
            map: "/art/annex-letters.webp",
            alphaTest: 0.32,
            roughness: 0.88,
          }),
          h,
          w,
          y,
        );
      if (j) f0.rotation.x = -halfPi;
      return markNoBake(f0);
    },
    ticket: ticket,
  };
}
function addEnamelSign(kit, parentGroup, cell, width, height, skipBoltIndex = -1) {
  const { block: block, print: printSheet, rod: rod } = kit,
    e = width * 0.011,
    geometry = new PlaneGeometry(width, height, 6, 3),
    a = geometry.attributes.position;
  for (let f = 0; f < a.count; f++) {
    const u = a.getX(f) / width,
      l = a.getY(f) / height;
    a.setZ(f, 0.004 * (1 - 4 * u * u) * (1 - 4 * l * l));
  }
  geometry.computeVertexNormals();
  block(parentGroup, "rust", 8937793, 0, 0, e / 2, width * 0.966, height * 0.927, e);
  printSheet(parentGroup, cell, 0, 0, e + 75e-5, width, height, geometry);
  for (const [f, [u, l]] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].entries()) {
    if (f === skipBoltIndex) continue;
    const p = width * 0.456 * u,
      d = height * 0.357 * l,
      g = e + 0.0016,
      h = height * 0.039;
    rod(parentGroup, "iron", 8942934, [p, d, g - 0.002], [p, d, g + 0.002], h, 9);
    rod(parentGroup, "metal", 8742216, [p, d, g + 0.002], [p, d, g + 0.007], h * 0.72, 9);
    block(parentGroup, "matte", 3549985, p, d, g + 0.0073, h * 0.94, 0.0017, 7e-4).rotation.z = f * 0.913;
  }
}
function addNorthEnamelSigns(parentGroup, ctx) {
  const kit = createFoyerKit(ctx),
    x = (m, b, i, s, t = 0, e = -1) => {
      const c = addGroup(parentGroup, b, 2.846, i, s);
      c.rotation.z = t;
      c.name = "Émail / " + m;
      addEnamelSign(kit, c, m, 1.235, 0.369, e);
    };
  x("bassin", -6.4, -17.9, PI, 0.012);
  x("soins", -6.4, -24.5, 0, -0.018);
  x("accueil", -6.4, -24.7, PI, 0.062, 3);
  x("local", 3.185, -24.5, 0, 0.006);
  x("vestiaires", 3.185, -24.7, PI, -0.041, 2);
  x("douches", -8.9, -21.3, halfPi, 0.021);
  x("accueil", -9.1, -21.3, -halfPi, -0.012);
  x("vestiaires", -3.9, -21.3, -halfPi, -0.019);
  x("accueil", -3.7, -21.3, halfPi, 0.014);
  x("douches", -8.9, -29.18, halfPi, -0.087, 2);
  x("soins", -9.1, -29.18, -halfPi, 0.02);
  x("local", -3.9, -29.18, -halfPi, -0.017);
  x("soins", -3.7, -29.18, halfPi, -0.009);
}
const woodLightColor = 11569762,
  woodDarkColor = 6965298,
  brassColor = 13146964,
  bronzeColor = 8874308,
  charcoalColor = 3222569;
function addPaperPrint(
  kit,
  parentGroup,
  cell,
  posX,
  posY,
  posZ,
  width,
  height,
  rotationZ = 0,
  lying = false,
) {
  const root = addGroup(parentGroup, posX, posY, posZ);
  root.rotation.set(lying ? -halfPi : 0, 0, rotationZ);
  const geometry = new PlaneGeometry(width, height, 10, 14),
    f = geometry.attributes.position,
    u = cell === "breche" ? -1 : 1;
  for (let l = 0; l < f.count; l++) {
    const p = f.getX(l) / width,
      d = f.getY(l) / height,
      g = max(0, (u * p - d - 0.58) / 0.42);
    f.setZ(l, 0.0036 + width * (0.097 * g ** 2 + 0.0021 * cos(57 * p + 31 * d) + 0.0023 * sin(28 * d)));
    f.setY(l, height * d + 0.018 * g ** 2);
  }
  geometry.computeVertexNormals();
  kit.print(root, cell, 0, 0, 0, width, height, geometry);
  if (!lying)
    for (const l of [-1, 1]) {
      const p = (cell === "bains" ? 0.28 : 0.403) * width * l,
        d = height * 0.415;
      kit.rod(root, "rust", 12554599, [p, d, 0], [p, d, 0.011], 0.008, 7);
      kit.rod(root, "metal", 9860182, [p, d, 0.011], [p, d, 0.0126], 0.004, 7);
    }
}
function addTicket(kit, parentGroup, posX, posY, posZ, yaw, cellIndex = 0, width = 0.102, bulge = 0.004) {
  const geometry = new PlaneGeometry(width, width * 0.5, 4, 3),
    { uv: c, position: a } = geometry.attributes;
  for (let u = 0; u < c.count; u++) {
    const l = c.getX(u),
      p = c.getY(u);
    a.setZ(u, 0.001 + bulge * (0.58 + 0.35 * sin(l * 6.1 + p * 5.2) + 0.84 * max(0, l + p - 1.6)));
  }
  geometry.computeVertexNormals();
  transformUvs(geometry, 0.006 + (cellIndex % 2) * 0.5, 0.756 - (cellIndex >> 1) * 0.25, 0.488, 0.237);
  const f = kit.mesh(parentGroup, geometry, kit.ticket, posX, posY, posZ);
  f.rotation.set(-halfPi, 0, yaw);
  return markNoBake(f);
}
function addArcSlab(kit, parentGroup, material, color, innerRadius, outerRadius, posY, depth, segments = 16) {
  const e = (f, u) => new Vector2(f * sin((u * halfPi) / segments), -f * cos((u * halfPi) / segments)),
    c = [];
  for (let f = 0; f <= segments; f++) c.push(e(outerRadius, f));
  if (innerRadius === 0) c.push(new Vector2());
  else for (let f = segments; f >= 0; f--) c.push(e(innerRadius, f));
  const geometry = new ExtrudeGeometry(new Shape(c), {
    bevelEnabled: false,
    depth: depth,
  });
  geometry.rotateX(-halfPi);
  return kit.mesh(parentGroup, geometry, kit.mat(material, color), 0, posY, 0);
}
function addBrokenGlassPane(kit, parentGroup, posX, posY, posZ, width, height, variant = 0) {
  const root = addGroup(parentGroup, posX, posY, posZ),
    e = (c, a = []) => {
      const geometry = new ShapeGeometry(new Shape(c.map(([l, p]) => new Vector2(l * width, p * height)))),
        u = markNoBake(kit.mesh(root, geometry, kit.mat("glass", 8230544)));
      u.renderOrder = 4;
      for (const l of a) {
        const p = (d) => [c[d][0] * width, c[d][1] * height, 8e-4];
        markNoBake(kit.rod(root, "metal", 12045251, p(l), p(l + 1), 0.0014, 4));
      }
    };
  if (variant) {
    e(
      [
        [-0.5, -0.5],
        [-0.5, 0.12],
        [-0.393, -0.09],
        [-0.369, -0.226],
        [-0.267, -0.19],
        [-0.183, -0.276],
        [-0.244, -0.253],
        [-0.161, -0.389],
        [0.23, -0.5],
      ],
      [1, 2, 3, 4, 5, 6, 7],
    );
    e(
      [
        [0.5, 0.5],
        [0.5, -0.18],
        [0.383, -0.076],
        [0.418, 0.043],
        [0.305, 0.164],
        [0.232, 0.119],
        [0.17, 0.345],
        [-0.31, 0.5],
      ],
      [1, 2, 3, 4, 5, 6],
    );
    if (variant === 2) root.rotation.z = PI;
  } else
    e([
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ]);
}
function buildTicketCounter(kit, parentGroup) {
  const { block: block, rod: rod, round: round } = kit,
    root = addGroup(parentGroup, -7.862, 0, -23.09);
  root.name = "Guichet";
  const frontSection = addGroup(root, 0, 0, -0.644, halfPi),
    sideSection = addGroup(root, -0.509, 0, 0);
  kit.kit.block(-8.028, -23.383, 1.719, 2.008);
  const layerSpecs = [
    ["wood", woodDarkColor, 0.495, 0.569, 0.013, 0.142],
    ["wood", woodLightColor, 0.506, 0.546, 0.155, 0.765],
    ["wood", woodDarkColor, 0.491, 0.574, 0.915, 0.064],
    ["wood", woodLightColor, 0, 0.679, 0.973, 0.057],
    ["metal", bronzeColor, 0.659, 0.685, 0.981, 0.027],
    ["metal", brassColor, 0.664, 0.686, 1.018, 0.009],
    ["wood", woodLightColor, 0.476, 0.576, 1.932, 0.062],
    ["metal", brassColor, 0.515, 0.584, 1.976, 0.009],
    ["wood", woodDarkColor, 0.472, 0.585, 2.298, 0.062],
    ["paint", 3695453, 0.478, 0.587, 2.349, 0.346],
    ["wood", woodDarkColor, 0.454, 0.617, 2.683, 0.068],
    ["metal", brassColor, 0.572, 0.626, 2.677, 0.016],
    ["wood", woodLightColor, 0.428, 0.645, 2.74, 0.049],
    ["metal", bronzeColor, 0.623, 0.649, 2.776, 0.016],
  ];
  for (const [a, f, u, l, p, d] of layerSpecs) {
    addArcSlab(kit, root, a, f, u, l, p, d);
    const g = p < 1.9;
    for (const [h, w, y] of [
      [frontSection, 1.288, 0],
      [sideSection, g ? 0.222 : 1.018, g ? 0.398 : 0],
    ]) {
      const k = block(h, a, f, y, p + d / 2, (u + l) / 2, w, d, l - u);
      if (d > 0.2 || u === 0)
        Object.assign(k.userData, {
          chart: u === 0 ? [2, 3] : [4, 5],
          density: 18,
        });
    }
  }
  for (const [a, f] of [
    [frontSection, 1.288],
    [sideSection, 1.018],
  ]) {
    for (const l of [-1, 1]) {
      const p = l * (f / 2 - 0.039);
      block(a, "wood", woodLightColor, p, 1.019, 0.543, 0.078, 2.02, 0.087);
      block(a, "wood", woodDarkColor, p, 1.015, 0.591, 0.049, 1.742, 0.014);
      block(a, "metal", brassColor, p, 1.035, 0.6, 0.009, 1.618, 0.006);
      block(a, "wood", woodDarkColor, p, 2.153, 0.54, 0.055, 0.33, 0.083);
    }
    const u = a === frontSection ? 5 : 3;
    for (let l = 0; l < u; l++) {
      const p = (f - 0.08) / u,
        d = (l - (u - 1) * 0.5) * p;
      addBrokenGlassPane(kit, a, d, 2.147, 0.536, p - 0.015, 0.305, l === 0 && a === sideSection ? 1 : 0);
      if (l) block(a, "metal", bronzeColor, d - p / 2, 2.15, 0.543, 0.018, 0.318, 0.041);
      if (l !== 0 || a === frontSection)
        rod(a, "metal", brassColor, [d - p * 0.46, 2.01, 0.551], [d + p * 0.46, 2.286, 0.551], 0.0046, 6);
    }
  }
  for (const a of [0.172, 0.196, 0.86, 0.884]) {
    block(frontSection, "wood", woodDarkColor, 0, a, 0.552, 1.268, 0.012, 0.014);
    addArcSlab(kit, root, "wood", woodDarkColor, 0.545, 0.554, a - 0.006, 0.012);
  }
  for (let a = 0; a < 15; a++) {
    const f = (halfPi * (a + 0.5)) / 15,
      u = 0.547,
      l = addGroup(root, u * sin(f), 0.524, u * cos(f), f);
    block(l, "wood", a % 3 === 0 ? 10317642 : woodLightColor, 0, 0, 0.003, 0.052, 0.642, 0.013);
    block(l, "wood", woodDarkColor, 0.025, 0, 0.01, 0.004, 0.605, 0.006);
  }
  for (let a = 0; a < 13; a++) {
    const f = (a - 6) * 0.086;
    if (!(a === 2 || a === 7)) {
      block(frontSection, "wood", a === 4 ? 9331777 : woodLightColor, f, 0.522, 0.55, 0.082, 0.649, 0.013);
      block(frontSection, "wood", woodDarkColor, f + 0.036, 0.522, 0.561, 0.005, 0.626, 0.009);
    }
  }
  rod(frontSection, "metal", bronzeColor, [-0.631, 0.208, 0.666], [0.632, 0.208, 0.666], 0.019, 12);
  kit.pipe(
    root,
    "metal",
    bronzeColor,
    [
      [0.666, 0.208, 0],
      [0.616, 0.208, 0.255],
      [0.47, 0.208, 0.47],
      [0.24, 0.208, 0.616],
      [0, 0.208, 0.666],
      [-0.189, 0.208, 0.666],
    ],
    0.019,
    16,
    10,
  );
  for (const a of [-0.516, 0.532])
    rod(frontSection, "iron", bronzeColor, [a, 0.161, 0.55], [a, 0.208, 0.666], 0.016, 8);
  const e = addGroup(sideSection, -0.078, 0, 0.537);
  block(e, "wood", woodDarkColor, 0, 0.993, 0, 0.685, 1.934, 0.062);
  for (const a of [0.5, 1.428]) {
    block(e, "wood", woodLightColor, 0, a, 0.033, 0.554, 0.771, 0.029);
    for (const f of [-1, 1]) {
      block(e, "wood", 9597003, f * 0.281, a, 0.045, 0.026, 0.81, 0.019);
      block(e, "wood", 9597003, 0, a + f * 0.395, 0.045, 0.563, 0.026, 0.019);
    }
  }
  block(e, "metal", bronzeColor, 0, 0.127, 0.056, 0.643, 0.138, 0.007);
  for (const a of [0.33, 1.7]) {
    block(e, "metal", bronzeColor, -0.341, a, 0.038, 0.115, 0.056, 0.013);
    rod(e, "metal", brassColor, [-0.345, a - 0.054, 0.055], [-0.345, a + 0.04, 0.055], 0.011, 9);
  }
  round(e, "metal", bronzeColor, 0.272, 0.974, 0.052, 0.056, 0.213, 0.019, 0.012);
  rod(e, "metal", brassColor, [0.272, 1.021, 0.052], [0.272, 1.021, 0.131], 0.027, 12);
  round(e, "metal", brassColor, 0.232, 1.016, 0.138, 0.124, 0.031, 0.034, 0.014);
  rod(e, "matte", charcoalColor, [0.27, 0.927, 0.058], [0.27, 0.927, 0.063], 0.009, 8);
  addPaperPrint(kit, e, "tarifs", -0.015, 1.454, 0.056, 0.48, 0.733, -0.017);
  addEnamelSign(kit, addGroup(sideSection, 0, 2.522, 0.59), "caisse", 0.881, 0.269);
  for (let a = 0; a < 5; a++) {
    const f = (a * PI) / 10,
      u = 0.543,
      l = addGroup(root, u * sin(f), 0, u * cos(f), f);
    if (a !== 2) {
      rod(l, "metal", bronzeColor, [0, 1.021, 0], [0, 2.316, 0], 0.0145, 9);
      for (const g of [1.046, 1.915, 2.012, 2.285])
        rod(l, "metal", brassColor, [0, g - 0.012, 0], [0, g + 0.012, 0], 0.023, 9);
    }
    const p = ((a + 0.5) * PI) / 10,
      d = addGroup(root, 0.534 * sin(p), 0, 0.534 * cos(p), p);
    addBrokenGlassPane(kit, d, 0, 2.15, 0, 0.172, 0.315, a === 1 ? 1 : 0);
    if (a !== 2) addBrokenGlassPane(kit, d, 0, 1.483, 0, 0.172, 0.905, [0, 1, 0, 2, 0][a]);
    block(d, "metal", brassColor, 0, 2.519, 0.057, 0.127, 0.013, 0.005);
  }
  for (let a = 0; a < 2; a++) {
    const f = a ? 0.493 : -0.493;
    addBrokenGlassPane(kit, frontSection, f, 1.482, 0.547, 0.174, 0.913, a + 1);
    block(frontSection, "metal", bronzeColor, f * 0.796, 1.487, 0.546, 0.026, 0.916, 0.042);
  }
  for (let a = -5; a <= 5; a++) {
    const f = a * 0.071;
    if (a === -3 || a === 2 || a === 3 || a === 4) continue;
    const u = a === -2 ? 1.527 : 1.244,
      l = a === -2 ? 0.031 : 0;
    rod(frontSection, "metal", 10257232, [f, 1.946, 0.548], [f + l, u, 0.55 + l], 0.0058, 7);
  }
  rod(frontSection, "metal", brassColor, [-0.399, 1.243, 0.55], [0.392, 1.243, 0.55], 0.012, 10);
  rod(frontSection, "metal", brassColor, [-0.399, 1.791, 0.55], [0.392, 1.791, 0.55], 0.009, 9);
  block(frontSection, "metal", bronzeColor, 0, 1.032, 0.57, 0.422, 0.006, 0.182);
  block(frontSection, "matte", charcoalColor, 0, 1.036, 0.57, 0.36, 0.004, 0.144);
  for (const a of [-0.196, 0.196])
    block(frontSection, "metal", brassColor, a, 1.045, 0.57, 0.008, 0.024, 0.173);
  const c = addGroup(frontSection, 0.105, 1.57, 0.587);
  c.rotation.z = -0.106;
  addEnamelSign(kit, c, "ferme", 0.491, 0.146);
  for (const a of [-1, 1])
    rod(
      frontSection,
      "iron",
      7559231,
      [0.12, 1.814, 0.55],
      [0.116 + a * 0.214, 1.626 - a * 0.024, 0.589],
      0.0024,
      4,
    );
  for (const a of [0.66, 1.16, 1.65, 2.01]) {
    block(root, "wood", woodDarkColor, -0.546, a, -1.194, 0.863, 0.027, 0.297);
    for (const f of [-0.938, -0.14]) block(root, "iron", 5658441, f, a - 0.066, -1.32, 0.031, 0.124, 0.081);
    for (let f = 0; f < 8; f++) {
      const u = -0.873 + f * 0.083;
      if (kit.rand() < 0.3) continue;
      const l = 0.214 + kit.rand() * 0.109,
        p = [8942421, 5470055, 9520951, 11640169][f % 4],
        d = addGroup(root, u, a + 0.015, -1.209);
      d.rotation.z = 0.05 * (kit.rand() - 0.5);
      block(d, "paper", p, 0, l / 2, 0, 0.066, l, 0.225);
      block(d, "paper", 15458500, 0, l * 0.73, 0.114, 0.05, 0.058, 0.004);
      rod(d, "matte", charcoalColor, [0, 0.05, 0.112], [0, 0.05, 0.118], 0.011, 8);
    }
  }
  for (const a of [-0.988, -0.105]) block(root, "wood", woodDarkColor, a, 1.394, -1.188, 0.033, 1.89, 0.301);
  block(root, "wood", woodDarkColor, -0.223, 2.701, -0.663, 1.567, 0.043, 1.294);
  block(root, "wood", woodDarkColor, -0.502, 2.701, 0.294, 1.003, 0.043, 0.592);
  addArcSlab(kit, root, "wood", woodDarkColor, 0, 0.58, 2.679, 0.041);
  kit.pipe(
    root,
    "matte",
    3485223,
    [
      [-0.832, 2.772, 0.286],
      [-0.78, 2.84, 0.261],
      [-0.51, 2.917, 0.339],
      [0.371, 2.903, 0.346],
      [0.59, 2.652, 0.381],
      [0.689, 2.221, 0.524],
      [0.677, 2.063, 0.45],
    ],
    0.006,
    24,
  );
  return root;
}
function addExtrudedProfile(kit, parentGroup, material, color, posX, depth, profile) {
  const shape = new Shape(profile.map(([e, c]) => new Vector2(-e, c))),
    geometry = new ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelSize: 0.0025,
      bevelThickness: 0.002,
      bevelSegments: 1,
    });
  geometry.rotateY(halfPi);
  return kit.mesh(parentGroup, geometry, kit.mat(material, color), posX - depth / 2, 0, 0);
}
function buildCashRegister(kit, parentGroup) {
  const { rod: rod, block: block, round: round, letters: letters, loop: loop } = kit,
    registerGroup = addGroup(parentGroup, 0.172, 1.031, 0.163, 0.636),
    t = 6190439;
  round(registerGroup, "iron", 3618349, 0, 0.017, 0, 0.405, 0.032, 0.362, 0.012);
  block(registerGroup, "iron", t, 0, 0.055, -0.155, 0.376, 0.076, 0.031);
  for (const l of [-0.181, 0.181]) block(registerGroup, "iron", t, l, 0.059, 0, 0.022, 0.068, 0.343);
  block(registerGroup, "wood", woodDarkColor, 0, 0.036, 0.066, 0.329, 0.007, 0.312);
  for (let l = 0; l < 6; l++)
    block(registerGroup, "wood", woodLightColor, (l - 2.5) * 0.064, 0.056, 0.159, 0.006, 0.034, 0.117);
  block(registerGroup, "wood", woodDarkColor, 0, 0.056, 0.103, 0.33, 0.041, 0.008);
  round(registerGroup, "iron", t, 0, 0.055, 0.223, 0.348, 0.056, 0.023, 0.009);
  block(registerGroup, "metal", bronzeColor, 0, 0.061, 0.235, 0.137, 0.026, 0.004);
  kit.pipe(
    registerGroup,
    "metal",
    brassColor,
    [
      [-0.059, 0.063, 0.235],
      [-0.045, 0.066, 0.256],
      [0, 0.066, 0.261],
      [0.047, 0.066, 0.255],
      [0.06, 0.063, 0.236],
    ],
    0.0058,
    10,
  );
  block(registerGroup, "metal", brassColor, 0, 0.09, 0, 0.39, 0.01, 0.343);
  const bodyProfile = [
    [0.158, 0.096],
    [0.158, 0.122],
    [0.153, 0.13],
    [-0.041, 0.209],
    [-0.054, 0.229],
    [-0.055, 0.279],
    [-0.063, 0.299],
    [-0.143, 0.299],
    [-0.155, 0.284],
    [-0.16, 0.093],
  ];
  addExtrudedProfile(kit, registerGroup, "iron", t, 0, 0.363, bodyProfile);
  for (const l of [-1, 1]) {
    const p = l * 0.176;
    addExtrudedProfile(
      kit,
      registerGroup,
      "metal",
      bronzeColor,
      p,
      0.008,
      bodyProfile.map(([d, g]) => [d, g + 0.004]),
    );
    for (let d = 0; d < 3; d++)
      rod(
        registerGroup,
        "metal",
        brassColor,
        [p, 0.267 - d * 0.013, -0.044],
        [p, 0.267 - d * 0.013, -0.058],
        0.0042,
        7,
      );
    for (let d = 0; d < 4; d++)
      block(registerGroup, "matte", charcoalColor, p * 0.92, 0.251 + d * 0.009, -0.052, 0.019, 0.004, 0.004);
  }
  block(registerGroup, "metal", bronzeColor, 0, 0.269, -0.053, 0.237, 0.061, 0.009);
  block(registerGroup, "matte", 1973787, 0, 0.273, -0.047, 0.209, 0.041, 0.006);
  for (const [l, p] of [..."01200"].entries()) {
    const d = -0.068 + l * 0.034;
    block(registerGroup, "iron", 2434334, d, 0.273, -0.041, 0.029, 0.035, 0.01);
    letters(registerGroup, p, d, 0.272, -0.034, 0.024, 0.031, 15656898);
  }
  letters(registerGroup, "F", 0.124, 0.273, -0.044, 0.021, 0.027, brassColor);
  const keypadGroup = addGroup(registerGroup, 0, 0.173, 0.058);
  keypadGroup.rotation.x = 0.39;
  block(keypadGroup, "matte", 1909025, 0, 0, 0, 0.303, 0.006, 0.151);
  for (let l = 0; l < 4; l++)
    for (let p = 0; p < 8; p++) {
      const d = (p - 3.5) * 0.036,
        g = (l - 1.5) * 0.035 + ((p & 1) - 0.5) * 0.003;
      rod(keypadGroup, "iron", 10519651, [d, 0.001, g], [d, 0.022, g], 0.0053, 6);
      if ((l === 2 && p === 3) || (l === 0 && p === 7)) continue;
      const h = addGroup(keypadGroup, d, 0.022, g);
      if (p === 0 && l === 1) h.rotation.z = 0.36;
      const w = p > 5 ? 8403756 : l === 3 ? 2571058 : 15128491;
      rod(h, "metal", brassColor, [0, 0, 0], [0, 0.006, 0], 0.013, 10);
      rod(h, "gloss", w, [0, 0.0056, 0], [0, 0.0078, 0], 0.0111, 10);
      letters(
        h,
        p > 5 ? ["+", "-", "F", "X"][l] : String((l * 3 + p) % 10),
        0,
        0.00815,
        0,
        0.013,
        0.015,
        l === 3 || p > 5 ? 15653564 : 2958877,
        true,
      );
    }
  rod(registerGroup, "iron", t, [0.172, 0.153, -0.059], [0.211, 0.153, -0.059], 0.046, 14);
  rod(registerGroup, "metal", bronzeColor, [0.204, 0.153, -0.059], [0.225, 0.153, -0.059], 0.032, 16);
  const crankWheel = loop(registerGroup, "metal", brassColor, 0.222, 0.153, -0.059, 0.034, 0.0055, 18);
  crankWheel.rotation.y = halfPi;
  for (let l = 0; l < 16; l++) {
    if (l === 2 || l === 10) continue;
    const p = (PI * l) / 8;
    block(
      registerGroup,
      "metal",
      bronzeColor,
      0.222,
      0.153 + cos(p) * 0.04,
      -0.059 + sin(p) * 0.04,
      0.012,
      0.009,
      0.006,
    ).rotation.x = p;
  }
  rod(registerGroup, "metal", brassColor, [0.226, 0.153, -0.059], [0.229, 0.115, 0.049], 0.009, 8);
  rod(registerGroup, "wood", woodDarkColor, [0.229, 0.115, 0.049], [0.284, 0.115, 0.049], 0.013, 9);
  block(registerGroup, "matte", charcoalColor, -0.074, 0.304, -0.09, 0.091, 0.004, 0.011);
  const geometry = new PlaneGeometry(0.072, 0.138, 3, 14),
    u = geometry.attributes.position;
  for (let l = 0; l < u.count; l++) {
    const p = geometry.attributes.uv.getY(l);
    u.setXYZ(l, u.getX(l), 0.303 + 0.076 * sin(p * 2.39) + p * 0.026, -0.09 - 0.12 * p * p);
  }
  geometry.computeVertexNormals();
  kit.print(registerGroup, "recettes", -0.074, 0, 0, 0, 0, geometry);
}
function buildTicketCounterProps(kit, parentGroup) {
  const { lathe: lathe, loop: loop, rod: rod, block: block } = kit;
  buildCashRegister(kit, parentGroup);
  const bellGroup = addGroup(parentGroup, 0.611, 1.031, -0.206);
  lathe(bellGroup, "iron", 4999232, 0, 0, 0, [
    [0, 0],
    [0.062, 0],
    [0.065, 0.004],
    [0.065, 0.009],
    [0.057, 0.012],
    [0.056, 0.017],
    [0, 0.017],
  ]);
  lathe(bellGroup, "metal", brassColor, 0, 0.017, 0, [
    [0.058, 0.005],
    [0.061, 0.012],
    [0.057, 0.015],
    [0.055, 0.027],
    [0.046, 0.045],
    [0.033, 0.055],
    [0.021, 0.06],
    [0.006, 0.062],
  ]);
  rod(bellGroup, "metal", bronzeColor, [0, 0.012, 0], [0, 0.092, 0], 0.0055, 10);
  rod(bellGroup, "metal", 9925952, [0, 0.092, 0], [0, 0.099, 0], 0.016, 16);
  const bellRing = loop(bellGroup, "metal", 15254403, 0, 0.029, 0, 0.059, 0.0018);
  bellRing.rotation.x = halfPi;
  const ticketRollGroup = addGroup(parentGroup, 0.288, 1.03, -1.052, halfPi);
  block(ticketRollGroup, "wood", 9925204, 0, 0.013, 0, 0.248, 0.025, 0.201);
  for (const f of [-0.108, 0, 0.108])
    block(ticketRollGroup, "iron", bronzeColor, f, 0.062, 0, 0.009, 0.119, 0.099);
  rod(ticketRollGroup, "iron", 12038035, [-0.14, 0.093, 0], [0.143, 0.093, 0], 0.009, 8);
  for (const [f, u, l] of [
    [-0.055, 0.068, 14659710],
    [0.055, 0.029, 7953215],
  ]) {
    rod(ticketRollGroup, "paper", l, [f - 0.043, 0.093, 0], [f + 0.043, 0.093, 0], u, 20);
    rod(ticketRollGroup, "paper", 8479553, [f - 0.045, 0.093, 0], [f + 0.045, 0.093, 0], 0.021, 12);
    rod(ticketRollGroup, "matte", 3223331, [f - 0.046, 0.093, 0], [f + 0.046, 0.093, 0], 0.015, 12);
  }
  const curve = new CatmullRomCurve3(
    [
      [-0.059, 0.156, 0.016],
      [-0.067, 0.105, 0.139],
      [-0.082, 0.025, 0.238],
      [-0.136, 0.006, 0.352],
      [-0.163, -0.053, 0.401],
      [-0.167, -0.188, 0.387],
      [-0.128, -0.297, 0.431],
      [-0.093, -0.31, 0.453],
      [-0.078, -0.28, 0.462],
    ].map((f) => new Vector3(...f)),
  );
  for (let f = 0; f < 8; f++) {
    const u = new PlaneGeometry(1, 1, 1, 5),
      l = u.attributes.position;
    for (let p = 0; p < l.count; p++) {
      const d = u.attributes.uv,
        g = d.getX(p),
        h = d.getY(p),
        w = curve.getPointAt((f + h) / 8);
      l.setXYZ(p, w.x + (g - 0.5) * 0.069, w.y - 0.0011 * (g - 0.5) ** 2, w.z);
    }
    transformUvs(u, 0.006, 0.756, 0.488, 0.237);
    u.computeVertexNormals();
    markNoBake(kit.mesh(ticketRollGroup, u, kit.ticket));
  }
  const ledgerGroup = addGroup(parentGroup, 0.209, 1.03, -0.562, 1.72);
  block(ledgerGroup, "fabric", 7820610, 0, 0.012, 0, 0.241, 0.022, 0.31);
  block(ledgerGroup, "paper", 14601904, 0, 0.025, 0, 0.229, 0.014, 0.301);
  addPaperPrint(kit, ledgerGroup, "recettes", -0.004, 0.033, 0.004, 0.216, 0.294, -0.032, true);
  for (let f = 0; f < 3; f++) {
    const u = loop(ledgerGroup, "metal", bronzeColor, -0.103, 0.029, (f - 1) * 0.112, 0.014, 0.0021, 9);
    u.rotation.y = 0.041;
  }
  addTicket(kit, parentGroup, 0.494, 1.039, -0.516, 1.21, 0);
  addTicket(kit, parentGroup, 0.481, 1.044, -0.593, 1.01, 2);
  addTicket(kit, parentGroup, 0.066, 1.037, -0.815, 0.26, 1);
  const stoolGroup = addGroup(parentGroup, -0.48, 0, -0.441, 0.323);
  lathe(stoolGroup, "iron", 3491388, 0, 0.625, 0, [
    [0, 0],
    [0.166, 0],
    [0.18, 0.015],
    [0.184, 0.031],
    [0, 0.044],
  ]);
  lathe(stoolGroup, "fabric", 7946031, 0, 0.657, 0, [
    [0.184, 0],
    [0.188, 0.027],
    [0.161, 0.046],
    [0.049, 0.043],
    [0.001, 0.038],
  ]);
  for (const f of [0, halfPi, PI, -halfPi]) {
    const u = addGroup(stoolGroup, 0, 0, 0, f);
    rod(u, "metal", 9466956, [0, 0.022, 0.193], [0, 0.654, 0.119], 0.013, 8);
    rod(u, "matte", charcoalColor, [0, 0.004, 0.193], [0, 0.037, 0.193], 0.019, 8);
  }
  loop(stoolGroup, "metal", bronzeColor, 0, 0.231, 0, 0.17, 0.011, 24).rotation.x = halfPi;
}
function buildLeftLuggageOffice(kit, parentGroup) {
  const { block: block, letters: letters, loop: loop, rod: rod, pipe: pipe, rand: rand, kit: sceneKit } = kit,
    root = addGroup(parentGroup, -4.779, 0, -24.452);
  root.name = "Consigne";
  const cubbyUnit = addGroup(root, 0, 0, 0.228);
  sceneKit.block(-4.779, -24.091, 1.173, 0.745);
  block(cubbyUnit, "wood", woodDarkColor, 0, 0.071, 0, 1.122, 0.132, 0.425);
  const a = block(cubbyUnit, "wood", woodDarkColor, 0, 0.5, -0.202, 1.156, 0.787, 0.023);
  a.userData.chart = [4];
  for (const d of [-0.569, -0.192, 0.192, 0.569])
    block(cubbyUnit, "wood", woodLightColor, d, 0.506, 0, 0.027, 0.819, 0.431);
  for (const d of [0.123, 0.316, 0.506, 0.699, 0.899])
    block(cubbyUnit, "wood", woodLightColor, 0, d, 0, 1.153, 0.016, 0.43);
  const f = block(cubbyUnit, "wood", 9466963, 0, 0.918, 0, 1.205, 0.052, 0.478);
  f.userData.chart = [2, 4];
  block(cubbyUnit, "metal", bronzeColor, 0, 0.918, 0.241, 1.181, 0.018, 0.009);
  const cubbyLabels = [
    "ARCHIVES",
    "VENTES 94",
    "DÉCLARÉS",
    "DÉPÔT 05",
    "FACTURES",
    "BONS 1990",
    "JAN. 1987",
    "JUIL. 1993",
    "MARS 1991",
    "OCT. 1989",
    "COMMANDES",
    "CAISSE 3",
  ];
  for (let d = 0; d < 12; d++) {
    const g = ((d % 3) - 1) * 0.38,
      h = [0.222, 0.409, 0.602, 0.8][(d / 3) | 0];
    if (d === 3) continue;
    const w =
        {
          1: 0.078,
          8: 0.15,
          10: 0.242,
        }[d] || rand() * 0.015,
      y = addGroup(cubbyUnit, g, h, 0.21 + w, (rand() - 0.5) * 0.022);
    block(y, "wood", d % 3 === 0 ? 10055749 : woodLightColor, 0, 0, 0, 0.338, 0.157, 0.028);
    if (w > 0.04) {
      for (const k of [-1, 1])
        block(y, "wood", woodLightColor, k * 0.153, -0.016, -0.171, 0.012, 0.112, 0.341);
      block(y, "wood", woodDarkColor, 0, -0.071, -0.167, 0.307, 0.009, 0.334);
      for (let k = 0; k < 9; k++) {
        const z = addGroup(y, 0.01 * rand(), -0.003, -0.039 - 0.018 * k);
        z.rotation.x = rand() * 0.16 - 0.057;
        block(z, "paper", k % 3 === 0 ? 13212779 : 13220513, 0, 0, 0, 0.276, 0.108 + rand() * 0.022, 0.015);
        if (k % 2) block(z, "paper", 12421477, -0.108 + 0.028 * k, 0.065, 0, 0.061, 0.018, 0.005);
      }
    }
    block(y, "metal", bronzeColor, 0, 0.023, 0.017, 0.155, 0.052, 0.007);
    block(y, "paper", 13023384, 0, 0.023, 0.021, 0.129, 0.036, 0.003);
    letters(y, cubbyLabels[d], 0, 0.023, 0.023, 0.124, 0.031, 4470305);
    if (!(d === 6 || d === 2))
      pipe(
        y,
        "metal",
        brassColor,
        [
          [-0.062, -0.026, 0.011],
          [-0.052, -0.032, 0.044],
          [0, -0.039, 0.044],
          [0.051, -0.032, 0.044],
          [0.062, -0.023, 0.011],
        ],
        0.0078,
        8,
        6,
      );
  }
  const keyRack = addGroup(root, 0, 1.797, -0.044);
  keyRack.rotation.z = 0.014;
  const p = block(keyRack, "wood", woodDarkColor, 0, 0, 0.024, 1.161, 1.388, 0.052);
  Object.assign(p.userData, {
    chart: [4],
    density: 18,
  });
  for (const d of [-1, 1]) {
    block(keyRack, "wood", woodLightColor, d * 0.581, 0, 0.051, 0.056, 1.482, 0.113);
    block(keyRack, "wood", woodLightColor, 0, d * 0.703, 0.055, 1.168, 0.064, 0.116);
    block(keyRack, "metal", bronzeColor, 0, d * 0.674, 0.113, 1.165, 0.009, 0.007);
  }
  for (let d = 0; d < 6; d++) {
    const g = 0.61 - d * 0.217;
    block(keyRack, "wood", 9464646, 0, g, 0.057, 1.089, 0.065, 0.022);
    for (let h = 0; h < 6; h++) {
      const w = d * 6 + h + 2,
        y = (h - 2.5) * 0.18;
      if (w === 18 || w === 25 || w === 32) continue;
      const k = addGroup(keyRack, y, g, 0.068);
      k.rotation.z = (rand() - 0.5) * 0.08;
      block(k, "metal", bronzeColor, 0, 0, 0.003, 0.073, 0.042, 0.006);
      block(k, "paper", w % 5 ? 13941639 : 10324580, 0, 0, 0.008, 0.059, 0.034, 0.002);
      for (const [T, X] of [...String(w).padStart(2, "0")].entries())
        letters(k, X, (T - 0.5) * 0.021, 0, 0.0095, 0.024, 0.029, charcoalColor);
      pipe(
        k,
        "metal",
        9729090,
        [
          [0, -0.037, -0.021],
          [0, -0.067, 0.016],
          [0, -0.071, 0.029],
          [0, -0.052, 0.044],
        ],
        0.0036,
        6,
        5,
      );
      if (![3, 7, 10, 13, 16, 24, 29, 30, 34, 37].includes(w)) continue;
      const z = addGroup(k, 0, -0.084, 0.029);
      z.rotation.y = rand() * 0.94 - 0.46;
      z.rotation.z = (rand() - 0.5) * 0.33;
      loop(z, "metal", brassColor, 0, 0, 0, 0.016, 0.0025, 12);
      const M = addGroup(z, 0.009, -0.02, 0);
      M.rotation.z = 0.31;
      loop(M, "metal", brassColor, 0, 0, 0, 0.011, 0.0037, 10);
      block(M, "metal", brassColor, 0, -0.036, 0, 0.008, 0.063, 0.004);
      block(M, "metal", brassColor, 0.009, -0.058, 0, 0.012, 0.012, 0.004);
      block(M, "metal", brassColor, 0.007, -0.048, 0, 0.006, 0.007, 0.004);
      const j = addGroup(z, -0.011, -0.049, 0.005);
      j.rotation.z = -0.37;
      const A = [10832183, 3436910, 9661250][w % 3];
      kit.round(j, "plastic", A, 0, 0, 0, 0.038, 0.071, 0.008, 0.005);
      rod(j, "iron", bronzeColor, [0, 0.029, -0.006], [0, 0.029, 0.006], 0.006, 7);
      for (const [T, X] of [...String(w).padStart(2, "0")].entries())
        letters(j, X, (T - 0.5) * 0.014, -0.006, 0.0044, 0.015, 0.022, 15128494);
    }
  }
  for (const d of [0, 1, 2, 3])
    block(
      cubbyUnit,
      "paper",
      d % 2 ? 10979936 : 12891281,
      -0.31 + 0.026 * d,
      0.951 + d * 0.011,
      0.033,
      0.349,
      0.01,
      0.238,
      -0.04 - 0.046 * d,
    );
  addPaperPrint(kit, cubbyUnit, "recettes", -0.249, 0.99, 0.043, 0.202, 0.275, 0.074, true);
  addTicket(kit, cubbyUnit, 0.224, 0.948, 0.043, 0.381, 1);
  addTicket(kit, cubbyUnit, 0.268, 0.951, 0.063, 0.107, 3);
}
function buildWallTelephone(kit, parentGroup) {
  const { rod: rod, block: block, loop: loop, round: round, letters: letters, pipe: pipe } = kit,
    root = addGroup(parentGroup, -3.901, 0, -22.79, -halfPi);
  root.name = "Téléphone";
  const telephoneBody = addGroup(root, 0, 1.553, 0.044);
  telephoneBody.rotation.z = -0.07;
  block(telephoneBody, "wood", 10188886, 0, 0, -0.023, 0.45, 0.681, 0.042);
  for (let p = 0; p < 7; p++)
    block(telephoneBody, "wood", woodDarkColor, (p - 3) * 0.06, 0, 0.002, 0.003, 0.649, 0.008);
  const c = 9188139;
  round(telephoneBody, "iron", 4932409, 0, 0.005, 0.041, 0.33, 0.477, 0.076, 0.031);
  round(telephoneBody, "gloss", c, 0, 0, 0.089, 0.323, 0.454, 0.108, 0.043);
  for (const p of [-0.091, 0.091]) {
    block(telephoneBody, "metal", bronzeColor, p, 0.151, 0.158, 0.057, 0.046, 0.035);
    pipe(
      telephoneBody,
      "iron",
      7286818,
      [
        [p, 0.164, 0.143],
        [p, 0.154, 0.205],
        [p, 0.189, 0.221],
      ],
      0.016,
      6,
    );
  }
  const dialGroup = addGroup(telephoneBody, 0, -0.016, 0.138);
  rod(dialGroup, "matte", charcoalColor, [0, 0, 0], [0, 0, 0.021], 0.104, 30);
  rod(dialGroup, "plastic", 14600350, [0, 0, 0.021], [0, 0, 0.025], 0.097, 30);
  loop(dialGroup, "metal", 12299671, 0, 0, 0.03, 0.095, 0.006, 30);
  rod(dialGroup, "metal", bronzeColor, [0, 0, 0.024], [0, 0, 0.032], 0.05, 24);
  rod(dialGroup, "paper", 15256995, [0, 0, 0.032], [0, 0, 0.035], 0.044, 24);
  letters(dialGroup, "18", 0, 0.001, 0.036, 0.057, 0.04, 7350295);
  for (let p = 0; p < 10; p++) {
    const d = 1.061 - p * 0.51,
      g = 0.07 * sin(d),
      h = 0.07 * cos(d);
    rod(dialGroup, "matte", charcoalColor, [g, h, 0.024], [g, h, 0.029], 0.0137, 10);
    letters(dialGroup, String((p + 1) % 10), g, h, 0.0294, 0.017, 0.019, 15918527);
  }
  block(dialGroup, "metal", brassColor, 0.079, -0.04, 0.04, 0.055, 0.013, 0.012).rotation.z = 0.64;
  for (let p = -2; p <= 2; p++)
    block(telephoneBody, "matte", charcoalColor, p * 0.024, -0.175, 0.143, 0.012, 0.029, 0.003);
  pipe(
    root,
    "matte",
    2762785,
    [
      [-0.103, 1.362, 0.12],
      [-0.108, 1.281, 0.161],
      [-0.164, 1.212, 0.201],
      [-0.161, 1.021, 0.18],
    ],
    0.005,
    11,
  );
  const cordPoints = [];
  for (let p = 0; p <= 133; p++) {
    const d = p / 133;
    cordPoints.push([
      -0.161 + 0.097 * d + 0.014 * sin(d * PI * 38),
      1.021 - 0.304 * d,
      0.18 + 0.014 * cos(d * PI * 38),
    ]);
  }
  pipe(root, "matte", 2631200, cordPoints, 0.0035, 152, 5);
  pipe(
    root,
    "matte",
    charcoalColor,
    [
      [-0.064, 0.717, 0.194],
      [-0.056, 0.684, 0.187],
      [-0.024, 0.655, 0.161],
    ],
    0.005,
  );
  const handsetGroup = addGroup(root, 0, 0.517, 0.146, 0.146);
  handsetGroup.rotation.z = 0.148;
  const l = 5712419;
  pipe(
    handsetGroup,
    "gloss",
    l,
    [
      [0, -0.123, 0.006],
      [0, -0.086, -0.007],
      [0, 0, -0.015],
      [0, 0.09, -0.004],
      [0, 0.13, 0.017],
    ],
    0.02,
    15,
    12,
  );
  for (const p of [-1, 1]) {
    const d = addGroup(handsetGroup, 0, 0.116 * p, 0);
    d.rotation.x = -p * 0.252;
    rod(d, "gloss", c, [0, 0, -0.021], [0, 0, 0.041], 0.041, 16);
    rod(d, "matte", l, [0, 0, 0.041], [0, 0, 0.051], 0.047, 16);
    loop(d, "plastic", 8663848, 0, 0, 0.051, 0.042, 0.0051, 14);
    for (let g = 0; g < 7; g++) {
      const h = (g * PI) / 3,
        w = g === 6 ? 0 : 0.019 * sin(h),
        y = g === 6 ? 0 : 0.019 * cos(h);
      rod(d, "matte", 1512978, [w, y, 0.05], [w, y, 0.053], 0.0035, 6);
    }
  }
  pipe(
    root,
    "iron",
    bronzeColor,
    [
      [0.114, 1.853, 0.053],
      [0.114, 2.095, 0.035],
      [0.205, 2.179, 0.035],
      [0.205, 3.664, 0.035],
    ],
    0.0125,
    18,
  );
  for (const p of [2.484, 3.206]) block(root, "iron", 9664352, 0.205, p, 0.032, 0.069, 0.023, 0.055);
  block(root, "paint", 12038030, 0.205, 3.632, 0.045, 0.147, 0.147, 0.084);
  kit.kit.block(-4.023, -22.79, 0.245, 0.452);
}
function buildDrapedCloth(kit, parentGroup) {
  const root = addGroup(parentGroup, 0.387, 0, 0, 0.137),
    curve = new CatmullRomCurve3(
      [
        [0.01, 0.506, -0.139],
        [0, 0.49, 0.038],
        [0, 0.493, 0.213],
        [0.005, 0.448, 0.267],
        [-0.016, 0.366, 0.284],
        [0, 0.188, 0.289],
        [-0.026, 0.061, 0.302],
        [-0.039, 0.014, 0.366],
        [-0.064, 0.017, 0.427],
      ].map((e) => new Vector3(...e)),
    ),
    clothWidth = 0.498,
    geometry = new PlaneGeometry(clothWidth, 1, 24, 28),
    { position: i, uv: s } = geometry.attributes,
    colors = [];
  for (let e = 0; e < i.count; e++) {
    const c = s.getX(e),
      a = s.getY(e),
      f = a + 0.062 * sin(17 * c) * a ** 5,
      u = curve.getPointAt(min(1, f)),
      l = sin(c * 32 + a * 3.1) + 0.38 * cos(c * 63 - a * 6.4) + 0.24 * sin(a * 37 + c * 7),
      p = a < 0.052 || a > 0.955 || c < 0.03 || c > 0.97,
      d = (a > 0.78 && a < 0.87) || (a > 0.122 && a < 0.169),
      g = 0.017 + 0.011 * l;
    i.setXYZ(
      e,
      u.x + (c - 0.5) * clothWidth * (1 + 0.128 * sin(a * PI)),
      u.y + g * (a < 0.34 || a > 0.739 ? 1 : 0.04),
      u.z + g * (a > 0.26 && a < 0.86 ? 1 : 0.11),
    );
    const h = new Color(p ? 7628617 : d ? 11117181 : 6124660);
    colors.push(...h.multiplyScalar(0.94 + 0.209 * l).toArray());
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  kit.mesh(
    root,
    scaleUvs(geometry, clothWidth, 0.851),
    kit.mat("fabric", 16777215, {
      side: 2,
    }),
  );
}
function buildSlumpedBag(kit, parentGroup) {
  const { pipe: pipe, loop: loop, rod: rod } = kit,
    bagGroup = addGroup(parentGroup, -0.42, 0.482, 0.007, -0.103),
    profilePoints = [];
  for (let u = 0; u <= 28; u++) {
    const l = u / 28,
      p = PI * (l - 0.5),
      d = 0.085 + 0.924 * cos(p) ** 0.37;
    profilePoints.push([0.258 * sin(p), d]);
  }
  const geometry = new PlaneGeometry(1, 1, 28, 28),
    { uv: t, position: e } = geometry.attributes;
  function c(u, l) {
    const [p, d] = profilePoints[u],
      g = 2 * PI * l,
      h = 1 - 0.211 * sin((PI * u) / 28) ** 3,
      w = 0.011 * cos(6 * g + 0.7 * u) + 0.007 * sin(9 * g + 0.9 * u),
      y = 0.141 * cos(g) * h * d + 0.142 + w;
    return [p, max(0.002, y), (0.142 * d + w) * sin(g) + 0.01 * sin(u * 0.31)];
  }
  for (let u = 0; u < e.count; u++) {
    const l = Math.round(28 * t.getX(u)),
      p = t.getY(u);
    e.setXYZ(u, ...c(l, p));
  }
  geometry.computeVertexNormals();
  kit.mesh(
    bagGroup,
    scaleUvs(geometry, 0.58, 0.86),
    kit.mat("fabric", 7879720, {
      side: 2,
    }),
  );
  for (const u of [0, 5, 23, 28]) {
    const l = Array.from(
      {
        length: 21,
      },
      (p, d) => c(u, d / 20),
    );
    if (u === 0 || u === 28)
      rod(bagGroup, "wood", 6701620, [u ? 0.253 : -0.253, 0.141, 0], [u ? 0.26 : -0.26, 0.141, 0], 0.0145, 9);
    else pipe(bagGroup, "fabric", 12296556, l, 0.0038, 28, 5);
  }
  for (const u of [-1, 1]) {
    const l = u < 0 ? 10 : 18,
      p = Array.from(
        {
          length: 16,
        },
        (d, g) => c(l, g / 15),
      );
    pipe(bagGroup, "fabric", 4471854, p, 0.012, 26, 6);
    loop(bagGroup, "metal", bronzeColor, u * 0.116, 0.244, 0.09, 0.019, 0.004, 12);
  }
  pipe(
    bagGroup,
    "fabric",
    2959137,
    [
      [0.114, 0.246, 0.088],
      [0.082, 0.276, 0.127],
      [0, 0.269, 0.132],
      [-0.083, 0.252, 0.14],
      [-0.108, 0.239, 0.09],
    ],
    0.011,
    18,
    7,
  );
  pipe(
    bagGroup,
    "fabric",
    4997423,
    [
      [-0.209, 0.178, 0.028],
      [-0.244, 0.086, 0.146],
      [-0.176, 0.021, 0.194],
      [0.03, 0.024, 0.193],
      [0.224, 0.013, 0.21],
      [0.256, 0.079, 0.127],
      [0.206, 0.195, 0.053],
    ],
    0.012,
    20,
    6,
  );
  const f = profilePoints.map((u, l) => c(l, 0.004));
  pipe(bagGroup, "metal", 5717806, f, 0.0032, 30, 5);
  loop(bagGroup, "metal", bronzeColor, 0.031, 0.262, 0.011, 0.014, 0.0026, 10).rotation.x = 0.612;
  kit.block(bagGroup, "fabric", 12428663, 0, 0.142, 0.143, 0.117, 0.05, 0.009);
  kit.letters(bagGroup, "LYON  1962", 0, 0.142, 0.148, 0.1, 0.041, 5650223);
}
function buildWaitingBench(kit, parentGroup) {
  const { block: block, rod: rod, pipe: pipe, loop: loop } = kit,
    root = addGroup(parentGroup, -4.228, 0, -19.187, -halfPi);
  root.name = "Banc d'attente";
  kit.kit.block(-4.254, -19.187, 0.691, 1.975);
  const s = 4610124;
  for (const c of [-0.798, 0.798]) {
    const a = addGroup(root, c, 0, 0);
    for (const f of [-1, 1]) {
      pipe(
        a,
        "iron",
        s,
        [
          [0, 0.013, 0.229 * f],
          [0, 0.057, 0.206 * f],
          [0, 0.121, 0.156 * f],
          [0, 0.24, 0.119 * f],
          [0, 0.401, 0.175 * f],
        ],
        0.026,
        11,
        8,
      );
      block(a, "rust", 10320721, 0, 0.014, f * 0.219, 0.124, 0.026, 0.13);
      for (const u of [-1, 1])
        rod(a, "metal", bronzeColor, [u * 0.04, 0.021, 0.226 * f], [u * 0.04, 0.039, 0.226 * f], 0.012, 6);
    }
    loop(a, "iron", s, 0, 0.272, 0, 0.122, 0.016).rotation.y = halfPi;
    loop(a, "rust", 9266758, 0, 0.272, 0, 0.063, 0.009).rotation.y = halfPi;
    for (const f of [0, halfPi, PI, -halfPi])
      rod(
        a,
        "iron",
        s,
        [0, 0.272 + 0.063 * cos(f), 0.063 * sin(f)],
        [0, 0.272 + 0.121 * cos(f), 0.121 * sin(f)],
        0.009,
        6,
      );
    block(a, "iron", s, 0, 0.405, 0.016, 0.076, 0.059, 0.488);
    pipe(
      a,
      "iron",
      s,
      [
        [0, 0.315, -0.147],
        [0, 0.462, -0.194],
        [0, 0.603, -0.219],
        [0, 0.846, -0.273],
        [0, 0.956, -0.286],
      ],
      0.025,
      13,
    );
    pipe(
      a,
      "iron",
      s,
      [
        [0, 0.741, -0.253],
        [0, 0.689, -0.136],
        [0, 0.652, 0.153],
        [0, 0.591, 0.207],
        [0, 0.546, 0.166],
        [0, 0.564, 0.11],
        [0, 0.611, 0.115],
        [0, 0.584, 0.144],
      ],
      0.017,
      21,
      7,
    );
    rod(a, "wood", woodDarkColor, [0, 0.689, -0.086], [0, 0.667, 0.128], 0.025, 10);
    rod(a, "iron", s, [0, 0.438, 0.116], [0, 0.57, 0.163], 0.017, 7);
  }
  rod(root, "iron", s, [-0.808, 0.337, 0], [0.808, 0.337, 0], 0.016, 8);
  for (const [c, a] of [-0.151, -0.066, 0.018, 0.105, 0.19].entries()) {
    const f = [8943954, 8937783, 9724725, 11565380, 7951157][c];
    block(root, "wood", f, 0, 0.456, a, 1.904, 0.048, 0.077);
    for (const u of [-0.797, 0.797]) rod(root, "metal", bronzeColor, [u, 0.456, a], [u, 0.483, a], 0.0078, 7);
  }
  const t = addGroup(root, 0, 0.481, -0.154);
  t.rotation.x = -0.19;
  for (let c = 0; c < 5; c++) {
    const a = 0.075 + c * 0.086;
    if (c === 2) {
      block(t, "wood", woodDarkColor, -0.369, a, 0, 1.133, 0.075, 0.037).rotation.z = 0.023;
      block(t, "wood", woodLightColor, 0.804, a, 0.003, 0.302, 0.072, 0.036);
      for (let f = 0; f < 6; f++)
        rod(
          t,
          "wood",
          woodLightColor,
          [0.153, a + (f - 2) * 0.012, 0],
          [0.221 + kit.rand() * 0.06, a + (f - 1) * 0.012, 0.013],
          0.0051,
          4,
        );
    } else block(t, "wood", c % 3 === 0 ? 11103814 : woodLightColor, 0, a, 0, 1.902, 0.074, 0.042);
    for (const f of [-0.8, 0.8]) rod(t, "metal", bronzeColor, [f, a, 0.015], [f, a, 0.025], 0.0077, 8);
  }
  buildDrapedCloth(kit, root);
  buildSlumpedBag(kit, root);
  addTicket(kit, root, -0.07, 0.483, 0.121, 0.451, 1);
  const litter = createLitterPlacer(parentGroup, kit.kit, 0.482, 91888);
  litter.can(-4.302, -19.265, 0.07, 2, false);
  litter.finish();
}
function buildDrinkingFountain(kit, parentGroup) {
  const { rod: rod, round: round, loop: loop, lathe: lathe, pipe: pipe, block: block } = kit,
    root = addGroup(parentGroup, -8.897, 0, -19.637, halfPi);
  root.name = "Fontaine d'eau";
  kit.kit.block(-8.592, -19.637, 0.614, 0.827);
  const e = 11777185,
    c = addGroup(root, 0, 0.817, 0.294);
  c.scale.z = 0.753;
  lathe(
    c,
    "tile",
    e,
    0,
    0,
    0,
    [
      [0.052, -0.15],
      [0.153, -0.118],
      [0.209, -0.086],
      [0.288, -0.011],
      [0.327, 0.026],
      [0.344, 0.072],
      [0.356, 0.087],
      [0.359, 0.098],
      [0.357, 0.106],
      [0.337, 0.112],
      [0.318, 0.093],
      [0.309, 0.065],
      [0.287, 0.039],
      [0.21, -0.022],
      [0.149, -0.048],
      [0.105, -0.051],
      [0.069, -0.066],
      [0.035, -0.068],
    ],
    40,
  );
  loop(c, "tile", 6783100, 0, 0.094, 0, 0.357, 0.0032, 44).rotation.x = halfPi;
  rod(c, "metal", bronzeColor, [0, -0.078, 0], [0, -0.064, 0], 0.042, 20);
  for (let u = 0; u < 8; u++) {
    const l = (PI * u) / 4,
      p = 0.026 * sin(l),
      d = 0.026 * cos(l);
    rod(c, "matte", charcoalColor, [p, -0.065, d], [p, -0.061, d], 0.0053, 7);
  }
  for (const [u, l] of [
    [0.913, 6],
    [1.773, 3],
    [-0.642, 4],
  ])
    for (let p = 0; p < l; p++) {
      const d = u + p * 0.038,
        g = 0.008 + kit.rand() * 0.022;
      block(c, "concrete", 11305299, 0.349 * sin(d), 0.105, 0.349 * cos(d), 0.019, 0.009, g, d).rotation.x =
        -0.15;
    }
  round(root, "tile", e, 0, 0.857, 0.055, 0.733, 0.483, 0.107, 0.049);
  block(root, "metal", bronzeColor, 0, 0.89, 0.113, 0.691, 0.017, 0.007);
  const a = 10121026;
  pipe(
    root,
    "metal",
    a,
    [
      [0, 0.991, 0.074],
      [0, 0.993, 0.197],
      [0, 1.078, 0.272],
      [0, 1.086, 0.316],
      [0, 1.035, 0.342],
    ],
    0.0177,
    18,
    8,
  );
  rod(root, "iron", 9593662, [0, 1.023, 0.342], [0, 1.052, 0.342], 0.022, 10);
  rod(root, "matte", charcoalColor, [0, 1.022, 0.342], [0, 1.025, 0.342], 0.015, 10);
  for (const u of [-1, 1]) {
    const l = u * 0.175;
    rod(root, "iron", 10325614, [l, 0.992, 0.073], [l, 0.992, 0.137], 0.043, 14);
    rod(root, "metal", a, [l, 0.992, 0.123], [l, 0.992, 0.183], 0.017, 9);
    if (u === 1) rod(root, "rust", a, [l, 0.992, 0.177], [l, 0.992, 0.197], 0.0091, 5);
    else {
      for (let d = 0; d < 4; d++) {
        const g = d * halfPi + 0.248;
        rod(
          root,
          "metal",
          12882789,
          [l, 0.992, 0.183],
          [l + 0.059 * cos(g), 0.992 + 0.059 * sin(g), 0.183],
          0.009,
          7,
        );
      }
      rod(root, "tile", e, [l, 0.992, 0.18], [l, 0.992, 0.207], 0.022, 10);
      kit.letters(root, "F", l, 0.992, 0.2075, 0.017, 0.022, 2374488);
    }
    const p = 0.242 * u;
    pipe(
      root,
      "iron",
      6974304,
      [
        [p, 0.976, 0.056],
        [p, 0.567, 0.085],
        [p, 0.311, 0.074],
        [p, 0.057, 0.091],
      ],
      0.0143,
      14,
    );
    for (const d of [0.12, 0.4, 0.59]) {
      rod(root, "metal", bronzeColor, [p, d - 0.018, 0.081], [p, d + 0.018, 0.081], 0.023, 8);
      block(root, "rust", 9003839, p, d, 0.042, 0.087, 0.015, 0.069);
    }
    pipe(
      root,
      "iron",
      7035712,
      [
        [p, 0.469, 0.082],
        [p, 0.623, 0.191],
        [p, 0.787, 0.335],
      ],
      0.018,
      9,
    );
  }
  pipe(
    root,
    "iron",
    7041382,
    [
      [0, 0.72, 0.294],
      [0, 0.398, 0.294],
      [0, 0.311, 0.263],
      [0, 0.367, 0.194],
      [0, 0.436, 0.165],
      [0, 0.448, 0],
    ],
    0.033,
    16,
    10,
  );
  for (const u of [0.493, 0.634])
    rod(root, "metal", bronzeColor, [0, u - 0.014, 0.294], [0, u + 0.014, 0.294], 0.042, 12);
  addTicket(kit, c, 0.047, -0.055, -0.019, 0.213, 2, 0.079, 0.014);
  const f = [];
  for (let u = 0; u <= 26; u++) {
    const l = u / 26;
    f.push([0.245 - 0.154 * l + 0.013 * sin(PI * l), 0.924 - 0.151 * l ** 0.7, 0.156 + 0.074 * l]);
  }
  pipe(root, "metal", bronzeColor, f, 0.002, 26, 4);
}
function buildTimeClock(kit, parentGroup) {
  const { block: block, round: round, rod: rod, loop: loop, letters: letters } = kit,
    root = addGroup(parentGroup, -8.892, 1.584, -18.54, halfPi);
  root.name = "Pointeuse";
  const t = 5464148;
  round(root, "iron", t, 0, 0, 0.106, 0.461, 0.688, 0.204, 0.039);
  block(root, "wood", woodDarkColor, 0, 0.002, 0.212, 0.426, 0.639, 0.018);
  for (const a of [-1, 1]) {
    block(root, "metal", bronzeColor, 0.212 * a, 0, 0.227, 0.009, 0.63, 0.009);
    block(root, "metal", bronzeColor, 0, 0.308 * a, 0.227, 0.426, 0.009, 0.009);
  }
  const faceGroup = addGroup(root, 0, 0.09, 0.221);
  rod(faceGroup, "tile", 12759955, [0, 0, 0], [0, 0, 0.012], 0.177, 36);
  loop(faceGroup, "metal", brassColor, 0, 0, 0.021, 0.173, 0.012, 36);
  for (let a = 0; a < 60; a++) {
    const f = (a * PI) / 30,
      u = 0.155 * sin(f),
      l = 0.155 * cos(f);
    block(
      faceGroup,
      "matte",
      charcoalColor,
      u,
      l,
      0.013,
      a % 5 ? 0.0021 : 0.005,
      a % 5 ? 0.009 : 0.017,
      0.002,
    ).rotation.z = -f;
    if (!(a % 5))
      for (const [p, d] of [...String(a ? a / 5 : 12)].entries()) {
        const g = a === 0 || a > 45 ? (p - 0.5) * 0.014 : 0;
        letters(faceGroup, d, 0.125 * sin(f) + g, 0.125 * cos(f), 0.0141, 0.021, 0.028, 3485475);
      }
  }
  for (const [a, f, u, l] of [
    [2.3, 0.145, 0.0047, 0.016],
    [4.36, 0.091, 0.01, 0.021],
  ]) {
    const p = addGroup(faceGroup, 0, 0, l);
    p.rotation.z = -a;
    block(p, "matte", charcoalColor, 0, f * 0.42, 0, u, f, 0.003);
  }
  rod(faceGroup, "metal", bronzeColor, [0, 0, 0.014], [0, 0, 0.027], 0.011, 12);
  const c = markNoBake(
    kit.mesh(faceGroup, new CircleGeometry(0.164, 36), kit.mat("glass", 8095107), 0, 0, 0.033),
  );
  c.renderOrder = 4;
  round(root, "iron", t, 0, -0.209, 0.252, 0.397, 0.169, 0.108, 0.023);
  block(root, "matte", charcoalColor, 0, -0.204, 0.307, 0.245, 0.023, 0.005);
  round(root, "metal", bronzeColor, 0, -0.229, 0.321, 0.297, 0.013, 0.081, 0.006);
  block(root, "paper", 13548954, 0, -0.214, 0.332, 0.131, 0.004, 0.114).rotation.z = -0.052;
  rod(root, "iron", t, [-0.213, -0.174, 0.253], [-0.293, -0.174, 0.253], 0.018, 10);
  rod(root, "metal", brassColor, [-0.286, -0.174, 0.253], [-0.286, -0.073, 0.289], 0.009, 8);
  rod(root, "wood", woodDarkColor, [-0.313, -0.07, 0.289], [-0.272, -0.07, 0.289], 0.023, 9);
  kit.pipe(
    root,
    "matte",
    3289643,
    [
      [0.089, 0.332, 0.106],
      [0.108, 0.446, 0.09],
      [0.151, 0.501, 0.04],
      [0.112, 0.662, 0.027],
      [0.12, 0.817, 0.036],
    ],
    0.0062,
    14,
  );
  block(root, "paint", 12038030, 0.12, 0.868, 0.045, 0.112, 0.115, 0.088);
  rod(root, "iron", 7826003, [0.12, 0.898, 0.042], [0.12, 2.079, 0.042], 0.0091, 8);
  kit.kit.block(-8.726, -18.54, 0.332, 0.514);
}
function buildFoyerRadiator(kit, parentGroup) {
  const { rod: rod, block: block, pipe: pipe } = kit,
    root = addGroup(parentGroup, -8.178, 0, -17.905, PI);
  root.name = "Radiateur";
  const i = 12368031;
  for (let s = 0; s < 13; s++) {
    const t = (s - 6) * 0.071,
      e = addGroup(root, t, 0, 0.142),
      c = s === 7 ? 9532502 : s === 2 ? 11117709 : i;
    kit.round(e, "paint", c, 0, 0.548, 0, 0.046, 0.712, 0.154, 0.021);
    for (const f of [-1, 1]) {
      rod(e, "paint", c, [0, 0.246, 0.07 * f], [0, 0.842, 0.07 * f], 0.0231, 8);
      rod(e, "iron", c, [-0.036, 0.55 + 0.302 * f, 0], [0.036, 0.55 + 0.302 * f, 0], 0.042, 12);
    }
    const a = kit.rand() * 0.092;
    if (s % 3 === 1) rod(e, "rust", 11766365, [0, 0.192, 0.062], [0, 0.207 + a, 0.069], 0.021, 6);
    if (s === 2 || s === 10)
      for (const f of [-1, 1]) {
        pipe(
          e,
          "paint",
          9860704,
          [
            [0, 0.243, f * 0.046],
            [0, 0.115, f * 0.041],
            [0, 0.023, f * 0.071],
          ],
          0.018,
          6,
        );
        block(e, "rust", bronzeColor, 0, 0.015, f * 0.072, 0.064, 0.03, 0.067);
      }
  }
  for (const s of [-1, 1])
    pipe(
      root,
      "iron",
      8812113,
      [
        [s * 0.44, s > 0 ? 0.852 : 0.248, 0.142],
        [s * 0.54, s > 0 ? 0.852 : 0.248, 0.142],
        [s * 0.555, s > 0 ? 0.924 : 0.149, 0.096],
        [s * 0.555, s > 0 ? 3.645 : 0.007, 0.092],
      ],
      0.0175,
      12,
      8,
    );
  for (const s of [1.32, 2.29, 3.349]) block(root, "iron", 8938820, 0.555, s, 0.048, 0.095, 0.023, 0.067);
  rod(root, "metal", bronzeColor, [-0.547, 0.231, 0.16], [-0.547, 0.231, 0.271], 0.017, 9);
  kit.loop(root, "iron", 8601128, -0.547, 0.231, 0.274, 0.062, 0.007, 18);
  for (let s = 0; s < 3; s++) {
    const t = (s * 2 * PI) / 3;
    rod(
      root,
      "iron",
      8275246,
      [-0.547, 0.231, 0.274],
      [-0.547 + 0.062 * sin(t), 0.231 + 0.062 * cos(t), 0.274],
      0.004,
      6,
    );
  }
  kit.kit.block(-8.178, -18.062, 1.172, 0.324);
}
function buildWallPosters(kit, parentGroup) {
  const root = addGroup(parentGroup);
  root.name = "Affichage";
  function x(e, c, a) {
    const f = addGroup(root, e, 0, c, a);
    return {
      print: (u, l, p, d, g, h) => addPaperPrint(kit, f, u, l, p, 0.0013, d, g, h),
      tag: (u, l, p, d, g, h) => placeGraffitiDecal(f, kit.kit, u, l, p, 0, 0, d, g, h),
      damp: (u, l, p, d, g) => {
        const h = GRAFFITI_ATLASES.sprays,
          [w, y, k, z] = h.rects[u],
          M = transformUvs(
            new PlaneGeometry(d, g),
            w / h.width,
            1 - (y + z) / h.height,
            k / h.width,
            z / h.height,
          ),
          grafBasin0Mat = kit.mat("grafBasin0", 16777215, {
            map: "/art/graf-sprays.webp",
            roughness: 0.87,
            alphaTest: 0.025,
            transparent: true,
            depthWrite: false,
            opacity: 0.69,
          });
        markNoBake(kit.mesh(f, M, grafBasin0Mat, l, p, 0.002)).name = "Ormes/" + u;
      },
    };
  }
  const m = x(-8.9, -20.45, halfPi);
  m.damp("lime", -0.72, 2.24, 1.32, 2.66);
  m.damp("runs", -0.428, 0.78, 0.615, 1.23);
  m.tag("t10", -1.42, 2.49, 0.891, 0.574, 0.12);
  m.tag("t3", -1.82, 1.062, 0.971, 0.706, -0.04);
  m.tag("post2", -0.534, 1.66, 0.541, 0.813, -0.071);
  m.print("breche", -0.843, 1.774, 0.555, 0.801, 0.043);
  m.tag("p1", -0.214, 1.58, 0.248, 1.04, -0.055);
  m.tag("m1", -1.85, 3.012, 0.634, 0.62, 0.053);
  const b = x(-3.9, -22.15, -halfPi),
    i = x(-6.4, -24.5, 0);
  b.damp("scar", -0.681, 2.73, 0.648, 1.64);
  b.damp("runs", -0.68, 0.658, 0.926, 1.023);
  b.tag("t6", -0.394, 2.324, 0.634, 0.492, -0.05);
  b.tag("t2", -1.222, 0.991, 0.876, 0.648, 0.112);
  b.tag("m4", -1.749, 2.278, 1.011, 0.976, -0.061);
  b.print("bains", -1.664, 1.704, 0.834, 1.263, -0.019);
  b.tag("p2", -2.161, 1.614, 0.225, 1.031, -0.112);
  i.damp("leak", 0.657, 3.419, 0.996, 1.218);
  i.damp("scar", 1.68, 2.983, 1.44, 1.57);
  i.tag("t4", 1.53, 2.929, 1.046, 0.707, 0.068);
  i.tag("p5", 0.933, 1.408, 0.162, 1.245, 0);
  const s = x(-3.9, -19.142, -halfPi);
  s.damp("leak", -0.839, 2.308, 0.841, 2.316);
  s.damp("lime", 0.089, 1.831, 1.393, 2.69);
  s.tag("scrawl", -0.036, 1.445, 2.189, 1.055, -0.052);
  s.tag("m5", 0.558, 2.134, 0.838, 0.851, -0.114);
  s.tag("t7", -0.663, 1.972, 0.838, 0.518, 0.117);
  s.tag("post4", -0.958, 1.26, 0.308, 0.436, -0.187);
  s.tag("t11", 0.317, 0.918, 1.198, 0.643, -0.068);
  const t = x(-6.4, -17.9, PI);
  t.damp("runs", 1.784, 1.268, 0.938, 1.619);
  t.damp("leak", -1.689, 2.477, 0.948, 1.729);
  t.tag("p3", 1.404, 1.784, 0.373, 1.436, 0.048);
  t.tag("t1", 1.901, 1.374, 0.87, 0.634, -0.121);
  t.tag("post3", 2.073, 1.698, 0.414, 0.602, 0.044);
  t.tag("t12", 1.963, 2.553, 0.813, 0.6, 0.127);
  t.tag("m6", -1.757, 1.331, 1.122, 1.352, 0.058);
  t.tag("t9", -1.936, 1.842, 0.655, 0.644, -0.089);
  t.tag("post1", -1.505, 2.182, 0.458, 0.63, 0.201);
  t.tag("post4", -1.711, 2.326, 0.404, 0.58, -0.079);
  t.tag("t7", -0.011, 3.427, 1.044, 0.558, -0.078);
}
function buildCeilingLights(kit, parentGroup) {
  const { block: block, rod: rod, pipe: pipe, lathe: lathe, loop: loop } = kit,
    root = addGroup(parentGroup);
  root.name = "Plafonnier";
  for (const [a, f, u, l] of [
    [-8.9, -21.2, halfPi, 6.6],
    [-3.9, -21.2, -halfPi, 6.6],
    [-6.4, -24.5, 0, 5],
    [-6.4, -17.9, PI, 5],
  ]) {
    const p = addGroup(root, a, 0, f, u);
    block(p, "concrete", 13747364, 0, 3.964, 0.061, l, 0.172, 0.12);
    block(p, "paint", 6783606, 0, 3.885, 0.087, l - 0.109, 0.046, 0.078);
    block(p, "concrete", 9996146, 0, 3.833, 0.029, l - 0.089, 0.029, 0.064);
    rod(p, "iron", 9799798, [-l * 0.5 + 0.047, 3.647, 0.05], [l * 0.5 - 0.047, 3.647, 0.05], 0.0145, 9);
    for (let d = 0; d < 5; d++) {
      const g = l * (-0.45 + d * 0.213);
      block(p, "iron", 10983541, g, 3.647, 0.032, 0.031, 0.067, 0.067);
    }
  }
  const t = addGroup(root, -5.192, 4.049, -22.94);
  rod(t, "iron", 6843226, [0, 0, 0], [0, -0.061, 0], 0.139, 20);
  lathe(t, "iron", 5788739, 0, 0, 0, [
    [0.032, -0.114],
    [0.067, -0.109],
    [0.097, -0.069],
    [0.119, -0.061],
  ]);
  rod(t, "metal", bronzeColor, [0, -0.11, 0], [-0.016, -0.594, 0.041], 0.015, 10);
  pipe(
    t,
    "matte",
    charcoalColor,
    [
      [0, -0.083, 0],
      [0.076, -0.178, 0.03],
      [0.083, -0.264, 0.093],
      [-0.029, -0.434, 0.14],
      [0.007, -0.57, 0.026],
    ],
    0.008,
    13,
  );
  const e = addGroup(t, -0.013, -0.6, 0.049);
  e.rotation.z = 0.173;
  lathe(
    e,
    "paint",
    7504237,
    0,
    0,
    0,
    [
      [0.266, -0.143],
      [0.274, -0.137],
      [0.259, -0.12],
      [0.209, -0.094],
      [0.123, -0.079],
      [0.075, -0.018],
      [0.058, 0.044],
      [0.025, 0.044],
    ],
    28,
    true,
  );
  loop(e, "rust", 12755319, 0, -0.135, 0, 0.269, 0.0067, 30).rotation.x = halfPi;
  lathe(
    e,
    "gloss",
    7832696,
    0,
    -0.131,
    0,
    [
      [0, -0.2],
      [0.077, -0.192],
      [0.138, -0.14],
      [0.163, -0.071],
      [0.163, -0.002],
      [0.116, 0.038],
      [0.043, 0.056],
    ],
    22,
  );
  for (let a = 0; a < 9; a++) {
    const f = (2 * PI * a) / 9,
      u = addGroup(e, 0, 0, 0, f);
    pipe(
      u,
      "iron",
      5132867,
      [
        [0, -0.132, 0.194],
        [0, -0.23, 0.181],
        [0, -0.312, 0.137],
        [0, -0.343, 0.084],
        a === 5 ? [0.038, -0.434, 0.026] : [0, -0.351, 0],
      ],
      0.0045,
      9,
      5,
    );
  }
  loop(e, "iron", 6972748, 0, -0.28, 0, 0.162, 0.0055, 23).rotation.x = halfPi;
  pipe(
    root,
    "iron",
    9206882,
    [
      [-3.95, 3.652, -22.585],
      [-3.997, 3.747, -22.594],
      [-4.071, 3.985, -22.625],
      [-4.304, 4.006, -22.909],
      [-5.192, 4.012, -22.94],
    ],
    0.011,
    18,
  );
  pipe(
    root,
    "matte",
    3419944,
    [
      [-4.02, 3.63, -22.55],
      [-4.252, 3.317, -22.69],
      [-4.619, 3.373, -22.786],
      [-5.012, 3.756, -22.877],
      [-5.211, 3.988, -22.936],
    ],
    0.006,
    18,
  );
  const c = addGroup(root, -6.581, 3.552, -18.589);
  for (const a of [-1, 1]) {
    rod(c, "metal", bronzeColor, [a * 0.47, 0, 0], [a * 0.47, 0.49, 0], 0.0051, 6);
    block(c, "iron", 6841176, a * 0.47, 0.48, 0, 0.139, 0.031, 0.081);
    block(c, "paint", 12038556, a * 0.622, -0.067, 0, 0.034, 0.132, 0.188);
    block(c, "tile", 13420193, a * 0.604, -0.108, 0, 0.027, 0.058, 0.151);
  }
  block(c, "paint", 12499358, 0, -0.024, 0, 1.288, 0.081, 0.224);
  for (const a of [-0.049, 0.057]) {
    const f = a < 0 ? -0.601 : 0.151;
    rod(c, "tile", 10921618, [f, -0.101, a], [0.6, -0.101, a], 0.0185, 10);
    rod(c, "metal", bronzeColor, [0.566, -0.101, a], [0.61, -0.101, a], 0.0197, 9);
    rod(c, "metal", bronzeColor, [f, -0.101, a], [f + 0.024, -0.101, a], 0.0197, 9);
  }
  pipe(
    c,
    "matte",
    3550499,
    [
      [-0.462, 0.491, 0],
      [-0.452, 0.028, 0.06],
      [-0.563, -0.143, 0.04],
      [-0.411, -0.472, -0.064],
      [-0.248, -0.517, -0.129],
      [-0.157, -0.418, -0.131],
    ],
    0.0057,
    18,
  );
}
function buildWireWasteBin(kit, parentGroup) {
  const root = addGroup(parentGroup, -4.239, 0, -23.54, -0.27);
  kit.kit.block(-4.239, -23.54, 0.409, 0.409);
  const { rod: rod, loop: loop } = kit;
  rod(root, "iron", 5461315, [0, 0.004, 0], [0, 0.033, 0], 0.139, 20);
  for (const [b, i] of [
    [0.14, 0.033],
    [0.158, 0.23],
    [0.182, 0.465],
  ])
    loop(root, "rust", 9399361, 0, i, 0, b, 0.0074, 20).rotation.x = halfPi;
  for (const b of [-1, 1])
    for (let i = 0; i < 16; i++) {
      const s = (PI * i) / 8;
      for (const t of [0, 1]) {
        const e = (c) => [
          (0.14 + 0.02 * c) * cos(s + b * 0.3 * c),
          0.023 + 0.219 * c,
          (0.14 + 0.02 * c) * sin(s + b * 0.3 * c),
        ];
        rod(root, "iron", 7432523, e(t), e(t + 1), 0.003, 4);
      }
    }
  for (let b = 0; b < 8; b++) {
    const i = 0.058 + b * 0.054,
      s = addGroup(root, 0, i, 0, b * 1.217),
      t = new PlaneGeometry(0.216, 0.184, 5, 4),
      e = t.attributes.position;
    for (let a = 0; a < e.count; a++) {
      const f = t.attributes.uv.getX(a) - 0.5;
      e.setZ(a, 0.021 * kit.rand() + f * f * 0.134);
    }
    t.computeVertexNormals();
    const c = kit.print(s, b % 2 ? "recettes" : "breche", 0, 0, 0, 0, 0, t);
    c.rotation.x = -1.24;
  }
}
function scatterFloorChips(kit, parentGroup) {
  const { rand: rand } = kit,
    chipColors = [13418409, 8478272, 9149331].map((e) => new Color(e)),
    positions = [],
    uvs = [],
    colors = [];
  function s(e, c, a, f) {
    const u = chipColors[f],
      l = 3 + ((rand() * 4) | 0),
      p = a * (0.084 + rand() * 0.31),
      d = 2 * PI * rand(),
      g = 0.3 + rand() * 0.56,
      h = [],
      w = [];
    for (let z = 0; z < l; z++) {
      const M = (2 * PI * (z + rand() * 0.32)) / l,
        j = a * cos(M) * (0.73 + 0.4 * rand()),
        A = a * sin(M) * g,
        T = j * cos(d) - A * sin(d),
        X = j * sin(d) + A * cos(d);
      h.push([e + T, 0.002 + p * (0.89 + rand() * 0.3), c + X]);
      w.push([e + T * 0.937, 4e-4, c + X * 0.964]);
    }
    const y = 0.61 + rand() * 0.56,
      k = (z, M, j, A) => {
        for (const T of [z, M, j]) {
          positions.push(...T);
          uvs.push(T[0] + T[1], T[2] - 0.5 * T[1]);
          colors.push(A * u.r, A * u.g, A * u.b);
        }
      };
    for (let z = 0; z < l; z++) {
      const M = (z + 1) % l;
      k(h[M], h[z], [e, p * 1.03 + 0.003, c], y);
      k(h[z], h[M], w[M], y * 0.61);
      k(h[z], w[M], w[z], y * 0.54);
    }
  }
  for (const [e, c, a, f, u] of [
    [-7.37, -22.291, 0.71, 0.415, 40],
    [-8.021, -22.107, 0.688, 0.291, 26],
    [-4.479, -23.344, 0.496, 0.623, 61],
    [-7.659, -19.646, 1.173, 0.74, 65],
    [-4.871, -19.566, 0.544, 0.778, 32],
    [-5.745, -20.347, 1.411, 0.912, 74],
    [-6.639, -21.509, 1.326, 1.857, 49],
    [-4.692, -18.281, 0.689, 0.271, 42],
  ])
    for (let l = 0; l < u; l++) {
      const p = e + a * (rand() + rand() - 1),
        d = c + f * (rand() + rand() - 1);
      if (p < -8.783 || p > -4.01 || d < -24.39 || d > -18.01) continue;
      const g = rand();
      s(p, d, 0.007 + 0.059 * rand() ** 3, g < 0.65 ? 0 : g < 0.81 ? 1 : 2);
    }
  const geometry = new BufferGeometry();
  for (const [e, c, a] of [
    ["position", positions, 3],
    ["uv", uvs, 2],
    ["color", colors, 3],
  ])
    geometry.setAttribute(e, new Float32BufferAttribute(c, a));
  geometry.computeVertexNormals();
  markNoBake(kit.mesh(parentGroup, geometry, kit.mat("concrete")));
}
function buildSkylightDebris(kit, parentGroup) {
  const root = addGroup(parentGroup);
  root.name = "Sous la verrière";
  const { rand: rand } = kit,
    litter = createLitterPlacer(root, kit.kit, 0, 21125),
    b = {
      mud: {
        alphaTest: 0.11,
        roughness: 0.63,
        opacity: 0.66,
        transparent: true,
        depthWrite: false,
      },
      grit: {
        alphaTest: 0.37,
        roughness: 0.96,
      },
      squalor: {
        alphaTest: 0.39,
        roughness: 0.88,
      },
      sweepings: {
        alphaTest: 0.39,
        roughness: 0.96,
      },
      leaves: {
        alphaTest: 0.35,
        roughness: 0.61,
      },
    };
  for (const [e, c, a, f, u, l] of [
    ["mud", -6.553, -20.262, 2.788, 1.761, 0.086],
    ["grit", -6.217, -20.779, 2.671, 1.772, 0.37],
    ["mud", -7.971, -19.61, 1.704, 2.39, -0.029],
    ["leaves", -7.31, -19.72, 1.491, 1.344, 0.11],
    ["sweepings", -4.763, -19.163, 1.387, 1.696, 0.15],
    ["mud", -4.533, -19.459, 1.104, 2.267, 0.046],
    ["grit", -5.127, -18.365, 1.551, 0.65, -0.119],
    ["squalor", -4.179, -21.583, 0.424, 0.896, 0.104],
    ["mud", -4.899, -22.48, 1.653, 2.37, 0.047],
    ["squalor", -4.652, -23.054, 1.188, 1.451, -0.129],
    ["sweepings", -4.964, -23.838, 1.74, 0.972, 0.098],
    ["grit", -5.609, -22.369, 2.814, 1.548, 0.381],
    ["mud", -6.538, -23.601, 1.48, 1.47, 0.112],
    ["mud", -7.578, -22.348, 2.39, 1.47, -0.047],
    ["sweepings", -7.694, -22.147, 2.125, 0.93, -0.079],
    ["leaves", -5.454, -20.185, 1.697, 1.151, -0.14],
    ["grit", -7.883, -21.032, 1.362, 2.12, -0.164],
  ]) {
    const p = kit.mat("litter-" + e, 12102296, {
        map: "/art/litter-" + e + ".webp",
        ...b[e],
      }),
      d = 8e-4 + (e === "mud" ? 0 : e === "grit" ? 85e-5 : 0.0017) + rand() * 44e-5,
      g = markNoBake(kit.mesh(root, new PlaneGeometry(f, u), p, c, d, a));
    g.rotation.set(-halfPi, 0, l);
    g.userData.decal = true;
  }
  scatterFloorChips(kit, root);
  buildWireWasteBin(kit, root);
  for (const [e, c, a, f, u, l] of [
    [-4.622, -22.837, 0.214, 0.319, -0.263, 0],
    [-4.54, -23.858, 0.221, 0.275, 0.58, 1],
    [-4.941, -22.659, 0.282, 0.226, 0.59, 4],
    [-5.376, -22.852, 0.173, 0.231, 0.298, 2],
    [-5.68, -22.216, 0.201, 0.276, 0.85, 0],
    [-4.533, -22.465, 0.111, 0.072, 0.77, 3],
    [-7.525, -21.77, 0.181, 0.261, 0.311, 0],
    [-8.241, -22.09, 0.192, 0.204, 0.523, 4],
    [-5.052, -19.433, 0.197, 0.282, -0.419, 5],
    [-4.727, -18.406, 0.24, 0.307, -0.671, 1],
    [-7.173, -18.553, 0.256, 0.324, 0.801, 3],
    [-8.138, -19.216, 0.222, 0.269, 0.291, 2],
  ])
    litter.sheet(e, c, a, f, u, l);
  for (let e = 0; e < 20; e++) {
    const c = -4.682 + rand() * 0.91 - 0.455,
      a = -22.947 + 0.983 * (rand() - 0.5);
    litter.sheet(c, a, 0.044 + rand() * 0.149, 0.073 + rand() * 0.087, rand() * 6.28, e % 6, true);
  }
  for (const [e, c, a, f] of [
    [-4.92, -18.63, 0.37, 0],
    [-4.24, -20.174, -0.983, 3],
    [-5.239, -22.739, 0.321, 0],
    [-4.72, -20.111, 0.29, 1],
    [-8.106, -18.793, -0.14, 3],
    [-7.218, -22.304, 0.79, 2],
  ])
    litter.can(e, c, a, f, true, 0.28 + 0.69 * rand());
  for (const [e, c, a, f, u] of [
    [-4.516, -19.776, 0.451, 1, true],
    [-4.559, -19.851, 0.011, 2, false],
    [-4.725, -22.976, 1.092, 0, true],
    [-7.858, -22.101, 0.414, 2, true],
    [-7.881, -18.324, 0.257, 3, false],
  ])
    litter.bottle(e, c, a, f, u);
  litter.finish();
  addPaperPrint(kit, root, "breche", -5.976, 0.003, -20.585, 0.269, 0.396, 0.681, true);
  for (let e = 0; e < 25; e++) {
    const c = -7.367 + rand() * 0.58 + (e % 6) * 0.093,
      a = -22.296 + rand() * 0.162 + rand() ** 2 * 0.938;
    addTicket(kit, root, c, 0.0031 + rand() * 0.003, a, rand() * 6.28, e % 4, 0.096, 0.0035 + rand() * 0.027);
  }
  const i = addGroup(root, -5.01, 0.026, -23.482, -0.631);
  i.rotation.x = 0.12;
  const { block: block, rod: rod } = kit;
  block(i, "wood", woodDarkColor, 0, 0.005, 0, 0.313, 0.01, 0.329);
  for (const e of [-1, 1]) {
    block(i, "wood", woodLightColor, e * 0.15, 0.059, 0, 0.013, 0.112, 0.329);
    block(i, "wood", woodLightColor, 0, 0.066, 0.164 * e, 0.324, 0.126, 0.014);
  }
  block(i, "metal", bronzeColor, 0, 0.074, 0.177, 0.135, 0.048, 0.009);
  block(i, "paper", 13615526, 0, 0.074, 0.183, 0.112, 0.037, 0.006);
  kit.letters(i, "ARCHIVES", 0, 0.074, 0.187, 0.109, 0.029, charcoalColor);
  for (let e = 0; e < 5; e++)
    block(i, "paper", 12297602, 0, 0.052, -0.121 + 0.025 * e, 0.274, 0.109, 0.014).rotation.x = -0.418;
  for (let e = 0; e < 17; e++) {
    const c = addGroup(root, -4.865 + rand() * 0.525, 0.007, -19.808 + 0.818 * rand(), rand() * PI * 2),
      a = 0.007 + 0.033 * rand();
    rod(c, "paper", 13467965, [0, 0, 0], [0, 0, 0.019], 0.005, 6);
    rod(c, "paper", 14537922, [0, 0, 0.019], [0, 0, 0.019 + a], 0.0048, 6);
    rod(c, "matte", charcoalColor, [0, 0, 0.019 + a], [0, 0, 0.024 + a], 0.0042, 6);
  }
}
function scatterBrokenGlass(kit, parentGroup) {
  const root = addGroup(parentGroup);
  root.name = "Verre brisé";
  const rand = kit.kit.rng(48111),
    m = [],
    b = [];
  for (const [i, s, t, e, c] of [
    [-7.521, -22.134, 0.482, 0.328, 14],
    [-7.329, -20.214, 0.671, 0.722, 19],
  ])
    for (let a = 0; a < c; a++) {
      const f = PI * 2 * rand(),
        u = 0.012 + 0.084 * rand() ** 2,
        l = i + (rand() + rand() - 1) * t,
        p = s + (rand() + rand() - 1) * e,
        d = [l, 0.0036, p],
        g = [l + u * cos(f), 0.0042, p + u * sin(f)],
        h = f + 0.17 + rand() * 1.28,
        w = u * (0.25 + rand() * 0.77),
        y = [l + w * cos(h), 0.0042 + 0.006 * rand(), p + w * sin(h)];
      m.push(...d, ...y, ...g);
      const k = [d[0], 0.0012, d[2]],
        z = [g[0], 0.0012, g[2]];
      b.push(...d, ...g, ...z, ...d, ...z, ...k);
    }
  for (const [i, s, t] of [
    [m, "glass", 8493200],
    [b, "metal", 10006951],
  ]) {
    const e = new BufferGeometry();
    e.setAttribute("position", new Float32BufferAttribute(i, 3));
    e.setAttribute("uv", new Float32BufferAttribute(new Float32Array((i.length / 3) * 2), 2));
    e.computeVertexNormals();
    const c = markNoBake(kit.mesh(root, e, kit.mat(s, t)));
    if (s === "glass") c.renderOrder = 4;
  }
}
function buildFoyer(parentGroup, ctx) {
  const kit = createFoyerKit(ctx),
    x = buildTicketCounter(kit, parentGroup);
  buildTicketCounterProps(kit, x);
  buildLeftLuggageOffice(kit, parentGroup);
  buildWallTelephone(kit, parentGroup);
  buildWaitingBench(kit, parentGroup);
  buildDrinkingFountain(kit, parentGroup);
  buildTimeClock(kit, parentGroup);
  buildFoyerRadiator(kit, parentGroup);
  buildWallPosters(kit, parentGroup);
  buildCeilingLights(kit, parentGroup);
  buildSkylightDebris(kit, parentGroup);
  scatterBrokenGlass(kit, parentGroup);
}
const { abs, exp, floor } = Math,
  lockersTau = 2 * PI,
  lockersHalfPi = PI * 0.5,
  lockersVec3FromArray = (values) => new Vector3(...values);
function lockersAddChild(parentGroup, child, posX = 0, posY = 0, posZ = 0, rotationY = 0) {
  child.position.set(posX, posY, posZ);
  child.rotation.y = rotationY;
  parentGroup.add(child);
  return child;
}
const lockersAddGroup = (parentGroup, ...transform) =>
    lockersAddChild(parentGroup, new Group(), ...transform),
  lockersAddMesh = (parentGroup, geometry, material, ...transform) =>
    lockersAddChild(parentGroup, new Mesh(geometry, material), ...transform),
  atlasCellUv =
    (cellIndex, columns, rows = columns, inset = 0.019) =>
    (m, b) => [
      ((cellIndex % columns) + inset + m * (1 - 2 * inset)) / columns,
      1 - (floor(cellIndex / columns) + inset + b * (1 - 2 * inset)) / rows,
    ],
  noteAtlasRects = {
    rules: [0, 280, 303, 110],
    note: [311, 280, 232, 110],
    valuables: [551, 280, 216, 110],
    tally: [0, 400, 359, 110],
    date: [369, 400, 187, 110],
    dial: [561, 400, 206, 110],
    sugar: [480, 225, 288, 54],
  };
function addGridMesh(parentGroup, material, segmentsU, segmentsV, pointFn, uvFn = (i, s) => [i, 1 - s]) {
  const i = [],
    s = [],
    colors = [],
    indices = [];
  for (let a = 0; a <= segmentsV; a++)
    for (let f = 0; f <= segmentsU; f++) {
      const u = f / segmentsU,
        l = a / segmentsV,
        [p, d, g, h = 1] = pointFn(u, l);
      i.push(p, d, g);
      colors.push(h, h, h);
      s.push(...uvFn(u, l));
      if (f === segmentsU || a === segmentsV) continue;
      const w = a * (segmentsU + 1) + f,
        y = w + segmentsU + 1;
      indices.push(w, y, w + 1, w + 1, y, y + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(i, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(s, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return lockersAddMesh(parentGroup, geometry, material);
}
function createLockerKit(ctx) {
  const rand = ctx.rng(14095962),
    pick = (p) => p[floor(rand() * p.length)],
    range = (p, d) => p + (d - p) * rand(),
    box = (p, d, g, h, w, y, k, z, M, j = 0) => {
      const A = ctx.box(p, d, g, h, w, y, k, z, M, j);
      A.userData.uvOffset = [rand(), rand()];
      if (k * z + k * M + z * M < 0.017) A.userData.noBake = true;
      return A;
    };
  function rod(p, d, g, h, w, y, k = 8) {
    const z = ctx.rod(p, d, g, h, w, y, k);
    z.userData.uvOffset = [rand(), rand()];
    if (y < 0.012) z.userData.noBake = true;
    return z;
  }
  function tube(p, d, g, h, w, y, k = 6, z = false) {
    const M = new CatmullRomCurve3(h.map(lockersVec3FromArray), z),
      j = new TubeGeometry(M, y, w, k, z),
      { uv: A } = j.attributes,
      T = M.getLength(),
      X = rand(),
      Y = rand();
    for (let f0 = 0; f0 < A.count; f0++) A.setXY(f0, A.getX(f0) * T + X, A.getY(f0) * lockersTau * w + Y);
    const R = lockersAddMesh(p, j, ctx.mat(d, g));
    if (w < 0.012) R.userData.noBake = true;
    return R;
  }
  function card(p, d, g, h, w, y, k, z, M = 0, j = 0) {
    const A = new PlaneGeometry(k, z),
      T = A.attributes.uv;
    for (let Y = 0; Y < 4; Y++) T.setXY(Y, ...g(T.getX(Y), 1 - T.getY(Y)));
    const X = lockersAddMesh(p, A, d, h, w, y, M);
    X.rotation.z = j;
    X.userData.noShadow = X.userData.noBake = true;
    return X;
  }
  function label(p, d, g, ...h) {
    const w = ctx.mat("lockerInk", g, {
        map: "/art/locker-ink.webp",
        alphaTest: 0.31,
        roughness: 0.72,
      }),
      y = d - 41,
      [k, z, M, j] = noteAtlasRects[d] ?? [(y % 8) * 96, floor(y / 8) * 56, 96, 56];
    return card(p, w, (A, T) => [(k + A * M) / 768, 1 - (z + j * T) / 512], ...h);
  }
  const squatPrintedMat = ctx.mat("squat-printed", 15655366, {
      map: "/art/ephemera.webp",
      roughness: 0.779,
      side: 2,
    }),
    galleryArgentiqueMat = ctx.mat("gallery-argentique", 15261128, {
      map: "/art/gallery-argentique.webp",
      roughness: 0.472,
    }),
    cloth = (p) =>
      ctx.mat("squat-fabric", p, {
        map: "/art/upholstery.webp",
        normalMap: "/art/upholstery-n.webp",
        roughness: 0.91,
        bump: 0.67,
        side: 2,
      }),
    rags = (p) =>
      ctx.mat("litter-rags", p, {
        map: "/art/litter-rags.webp",
        roughness: 0.72,
        side: 2,
      }),
    steel = (p) =>
      ctx.mat("lockerSteel", p, {
        map: "/art/locker-enamel.webp",
        normalMap: "/art/locker-enamel-n.webp",
        roughness: 0.64,
        metalness: 0.34,
        bump: 0.84,
        side: 2,
      });
  function block(p, d, g, h, w, y = 0) {
    p.updateWorldMatrix(true, false);
    const k = new Vector3(d, 0, g).applyMatrix4(p.matrixWorld),
      z = new Vector3(0, 0, 1).transformDirection(p.matrixWorld);
    ctx.block(k.x, k.z, h, w, Math.atan2(z.x, z.z) + y);
  }
  return {
    kit: ctx,
    rand: rand,
    pick: pick,
    range: range,
    box: box,
    rod: rod,
    tube: tube,
    card: card,
    label: label,
    print: squatPrintedMat,
    photograph: galleryArgentiqueMat,
    cloth: cloth,
    rags: rags,
    steel: steel,
    block: block,
  };
}
const lockerWidth = 0.455,
  lockerFrameColors = [13226438, 14867388, 12635350, 13944221, 12371898],
  lockerDoorColors = [9617842, 13100233, 13098730, 11387585, 13092503, 14208700],
  sandColor = 13018496,
  paleBrassColor = 11705453,
  blackPlasticColor = 2763042;
function addDoorVents(kit, parentGroup, color, isDented, hasBackplate) {
  const { box: box, kit: sceneKit } = kit;
  for (const s of [-1, 1]) {
    const t = s * 0.579;
    box(parentGroup, "matte", 1972757, 0, t, 0.003, 0.242, 0.152, 0.004);
    if (hasBackplate) box(parentGroup, "iron", color, 0, t, -0.009, 0.257, 0.178, 0.009);
    for (let e = 0; e < 5; e++) {
      const c = isDented && e === 2;
      if (c && s === -1) continue;
      const a = t + (2 - e) * 0.032,
        f = sceneKit.mat(e === 4 && isDented ? "rust" : "iron", color),
        u = addGridMesh(
          parentGroup,
          f,
          c ? 5 : 1,
          3,
          (l, p) => {
            const d = c ? 0.028 * sin(PI * l) : 0;
            return [
              0.244 * (l - 0.5),
              a + (0.016 - 0.025 * p) - d,
              0.003 + [0, 0.009, 0.014, 0.011][Math.round(3 * p)] + d,
              p === 1 ? 0.57 : 0.95,
            ];
          },
          (l, p) => [0.314 + l * 0.247, 0.1 + a - p * 0.032],
        );
      u.userData.noBake = true;
      if (hasBackplate) box(parentGroup, "matte", 2366747, 0, a, -0.014, 0.221, 0.013, 0.003);
    }
  }
}
function buildLockerDoor(kit, parentGroup, number, openAngle, labelCell, frameColor) {
  const {
      box: box,
      rod: rod,
      tube: tube,
      steel: steel,
      label: label,
      rand: rand,
      pick: pick,
      range: range,
      block: block,
    } = kit,
    p = number === 47 || number === 66 || number === 72,
    d = number === 47 || number === 54 || number === 62 || number === 76,
    g = lockersAddGroup(parentGroup, -0.196, 1.748, 0.472, -openAngle);
  g.rotation.order = "YXZ";
  if (p) g.rotation.z = number === 47 ? 0.017 : 0.011;
  const h = lockersAddGroup(g, 0.196, -0.724),
    y = number % 11 === 0 ? 14669251 : pick(lockerDoorColors),
    k = 0.393,
    z = 1.722,
    M = p ? 0.064 : range(0.004, 0.023),
    j = range(0.28, 0.65),
    A = range(0.41, 0.6),
    T = atlasCellUv(labelCell, 6, 1),
    X = rand() < 0.38,
    Y = range(0.86, 0.997),
    R = p ? 10 : 4,
    f0 = p ? 29 : 14,
    doorPanel = addGridMesh(
      h,
      steel(y),
      R,
      f0,
      (x0, P0) => {
        const T1 = exp(-((x0 - j) ** 2 * 27 + (P0 - A) ** 2 * 132)),
          q1 = sin(PI * x0) * sin(PI * P0),
          _1 = sin(P0 * 37 + x0 * 3) + 0.72 * sin(P0 * 19 - x0 * 11),
          I1 = q1 * (0.00125 * _1 - M * T1);
        return [(x0 - 0.5) * k, (0.5 - P0) * z, I1, 0.82 + 0.17 * q1 - 0.26 * T1];
      },
      (x0, P0) => T(X ? 1 - x0 : x0, 1 - (1 - P0) * Y),
    );
  doorPanel.name = "Casier " + number;
  const M0 = (x0, P0) => {
    const T1 = min(R, max(0, (x0 / k + 0.5) * R)),
      q1 = min(f0, max(0, (0.5 - P0 / z) * f0)),
      _1 = min(R - 1, floor(T1)),
      I1 = min(f0 - 1, floor(q1)),
      W1 = I1 * (R + 1) + _1,
      l2 = W1 + R + 1,
      D1 = T1 - _1,
      S1 = q1 - I1,
      p1 = (uo) => doorPanel.geometry.attributes.position.getZ(uo);
    return D1 + S1 <= 1
      ? p1(W1) * (1 - D1 - S1) + p1(W1 + 1) * D1 + p1(l2) * S1
      : p1(l2 + 1) * (D1 + S1 - 1) + p1(W1 + 1) * (1 - S1) + p1(l2) * (1 - D1);
  };
  for (const x0 of [-1, 1]) {
    box(h, "iron", frameColor, x0 * 0.195, 0, -0.007, 0.005, z, 0.021);
    box(h, "rust", sandColor, 0, x0 * 0.86, -0.009, k, 0.007, 0.023);
    if (openAngle > 0.25) box(h, "iron", frameColor, x0 * 0.188, 0, -0.018, 0.017, z, 0.004);
    const P0 = x0 * 0.659;
    rod(h, "iron", frameColor, [-0.2, P0 - 0.051, 0], [-0.2, P0 + 0.051, 0], 0.009, 7);
    box(h, "rust", sandColor, -0.176, P0, 0.003, 0.037, 0.061, 0.005);
    if (p && x0 === -1) box(h, "iron", 7825238, -0.173, P0, 0.011, 0.036, 0.023, 0.005).rotation.z = 0.76;
  }
  addDoorVents(kit, h, frameColor, p, openAngle > 0.36);
  const Q = lockersAddGroup(h, 0, 0.737, 0.006);
  if (p) Q.rotation.z = 0.057;
  box(Q, "iron", 6120287, 0, 0, 0, 0.143, 0.073, 0.009);
  box(Q, "paint", 12567732, 0, 0, 0.006, 0.132, 0.066, 0.005);
  label(Q, number, 3288101, 0, 0, 0.0091, 0.109, 0.063);
  for (const x0 of [-1, 1]) box(Q, "rust", 12558205, x0 * 0.057, 0, 0.009, 0.006, 0.006, 0.002);
  const Z0 = lockersAddGroup(h, 0.135, 0.027, 0.005);
  Z0.rotation.z = p ? 0.13 : 0.003;
  const j1 = min(-0.004, M0(0.135, 0.027) - 0.003);
  kit.kit.box(Z0, "iron", 5326908, 0, 0, j1 * 0.5 - 0.003, 0.042, 0.083, -j1);
  box(Z0, "iron", 7169112, 0, 0, 0, 0.076, 0.172, 0.016);
  box(Z0, "rust", sandColor, 0, -0.004, 0.009, 0.065, 0.149, 0.007);
  rod(Z0, "metal", paleBrassColor, [0, 0.038, 0.009], [0, 0.038, 0.026], 0.022, 10);
  box(Z0, "matte", 2629658, 0, 0.038, 0.027, 0.004, 0.018, 0.002);
  tube(
    Z0,
    "iron",
    14865339,
    [
      [0, 0.003, 0],
      [0, 0.002, 0.033],
      [0, -0.017, 0.041],
      [0, -0.066, 0.039],
      [0, -0.072, 0.002],
    ],
    0.006,
    9,
    5,
  );
  if (d) {
    const x0 = lockersAddGroup(Z0, 0.001, -0.059, 0.024);
    x0.rotation.z = number === 47 ? 0.31 : -0.084;
    tube(
      x0,
      "metal",
      9336149,
      [
        [-0.017, -0.027, 0],
        [-0.015, 0.009, 0],
        [0, 0.017, 0],
        [0.015, 0.009, 0],
        [0.017, -0.029, 0],
      ],
      0.0048,
      11,
    );
    box(x0, "metal", 10715986, 0, -0.038, 0, 0.049, 0.043, 0.027);
    box(x0, "iron", 9009510, 0, -0.045, 0.014, 0.038, 0.014, 0.002);
  }
  if (number === 46) addDoorNote(kit, h, M0);
  const A1 = {
    42: "t1",
    53: "t4",
    58: "t11",
    60: "m6",
    65: "t8",
    68: "t6",
    76: "t10",
  }[number];
  if (A1) {
    const x0 = placeGraffitiDecal(h, kit.kit, A1, -0.041, -0.156, 0, 0, 0.278, 0.303, kit.range(-0.21, 0.16));
    reshapePlaneByHeight(x0, 7, 9, M0);
  }
  if (openAngle > 0.22) block(h, 0, 0.016, 0.411, 0.069);
  return h;
}
function addCoatHanger(kit, parentGroup, posY, posX, rotationY) {
  const root = lockersAddGroup(parentGroup, posX, posY, 0.226, rotationY);
  kit.tube(
    root,
    "iron",
    12101511,
    [
      [0.025, -0.017, 0],
      [0.018, 0.017, 0],
      [-0.006, 0.023, 0],
      [-0.024, 0.012, 0],
      [0, -0.041, 0],
      [0, -0.067, 0],
      [-0.137, -0.111, 0],
      [-0.172, -0.127, 0],
      [-0.15, -0.151, 0],
      [0.16, -0.149, 0],
      [0.175, -0.124, 0],
      [0.137, -0.106, 0],
      [0.009, -0.069, 0],
    ],
    0.0026,
    29,
    5,
  );
  return root;
}
function buildLockerBank(kit, parentGroup, count, firstNumber, doorStates, labelCells) {
  const { box: box, rod: rod, block: block, range: range, rand: rand, pick: pick } = kit,
    bankWidth = count * lockerWidth;
  box(parentGroup, "iron", 7836557, 0, 1.021, 0.009, bankWidth, 1.819, 0.018);
  for (const u of [-1, 1]) {
    const l = u === 1 ? 1.923 : 0.133;
    box(parentGroup, "iron", 9546660, 0, l, 0.243, bankWidth, 0.049, 0.481);
    box(parentGroup, "rust", sandColor, 0, l - 0.018, 0.484, bankWidth, 0.011, 0.008);
    box(parentGroup, "iron", 11577490, 0, l + 0.021, 0.473, bankWidth, 0.009, 0.036);
  }
  for (const u of [-bankWidth * 0.5 + 0.047, 0, bankWidth * 0.5 - 0.047])
    for (const l of [0.055, 0.418]) {
      box(parentGroup, "rust", sandColor, u, 0.061, l, 0.056, 0.12, 0.064);
      box(parentGroup, "iron", 8484459, u, 0.006, l, 0.063, 0.012, 0.077);
    }
  box(parentGroup, "iron", 7307902, 0, 0.069, 0.411, bankWidth - 0.086, 0.077, 0.022);
  block(parentGroup, 0, 0.247, bankWidth, 0.517);
  for (let u = 0; u <= count; u++) {
    const l = (u - count * 0.5) * lockerWidth,
      p = pick(lockerFrameColors);
    box(parentGroup, "iron", p, l, 1.029, 0.235, 0.011, 1.777, 0.466);
    box(parentGroup, "iron", p, l, 1.029, 0.466, 0.044, 1.783, 0.021);
    box(parentGroup, "rust", 12362377, l + 0.015, 1.029, 0.479, 0.005, 1.767, 0.006);
    if (u === count) continue;
    const d = firstNumber + u,
      g = lockersAddGroup(parentGroup, l + lockerWidth * 0.5),
      h = doorStates[u];
    if (h !== null) buildLockerDoor(kit, g, d, h, labelCells[u], p);
    if (h !== null && h < 0.118) continue;
    const w = lockersAddGroup(g, 0, 1.57, 0.231);
    if (h === null) w.rotation.x = -0.113;
    box(w, "iron", p, 0, 0, 0.01, 0.444, 0.016, 0.424);
    box(w, "rust", 12233100, 0, -0.008, 0.222, 0.445, 0.024, 0.009);
    rod(g, "iron", 12038039, [-0.223, 1.48, 0.226], [0.223, 1.48, 0.226], 0.011, 7);
    if (d === 47) {
      const y = addCoatHanger(kit, g, 1.48, 0, 0.131);
      buildLockerGarment(kit, y);
    } else {
      if (d === 65 || d === 59)
        addHungRag(kit, g, 0.022, 1.48, 0.226, 0.277, 0.866, d === 65 ? 10006957 : 12496792);
      else {
        if (rand() < 0.74) addCoatHanger(kit, g, 1.48, range(-0.057, 0.042), range(-1.43, 1.07));
      }
    }
    if (d === 51 || d === 70 || d === 47 || d === 73) addPaperStack(kit, w, 0, 0.008, 0.013, 0.21, 4);
  }
}
function placeLockerBanks(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, -0.94, 0, -22.39, -lockersHalfPi),
    x = lockersAddGroup(parentGroup, 1.65, 0, -19.83, -lockersHalfPi),
    m = lockersAddGroup(parentGroup, 5.483, 0, -22.75, -lockersHalfPi);
  buildLockerBank(
    kit,
    root,
    8,
    41,
    [0.037, 0.094, 0.92, null, 0.29, 0.012, 1.39, 0.018],
    [4, 2, 1, 3, 5, 0, 5, 3],
  );
  buildLockerBank(
    kit,
    lockersAddGroup(root, 0, 0, 0, PI),
    8,
    49,
    [0.125, 0.009, null, 0.039, 0.334, 0.14, 0.012, 0.91],
    [1, 3, 5, 0, 2, 1, 0, 4],
  );
  buildLockerBank(kit, x, 7, 57, [0.021, 0.413, 0.773, 0.016, 0.034, 0.02, null], [4, 0, 1, 3, 4, 0, 2]);
  buildLockerBank(
    kit,
    lockersAddGroup(x, 0, 0, 0, PI),
    7,
    64,
    [0.084, 0.34, 1.07, 0.008, 0.024, null, 0.61],
    [2, 1, 3, 5, 2, 4, 0],
  );
  buildLockerBank(kit, m, 7, 71, [0.03, 1.24, null, 0.035, 0.43, 0.018, 0.027], [1, 5, 4, 3, 0, 2, 1]);
}
function buildLockerGarment(kit, parentGroup) {
  const fabricMat = kit.kit.mat("fabric", 13739607, {
      side: 2,
    }),
    x = (b, i) => {
      const s = 0.12 + b * (lockersTau - 0.24) + (0.07 + i * 0.17) * sin(9 * i),
        t = min(1, i / 0.073),
        e = 0.043 + 0.109 * t - 0.039 * sin(PI * i),
        c = 0.012 * sin(8 * s + i * 5) + 0.004 * sin(s * 13 - 6 * i),
        a = (e + c) * sin(s) + i * 0.025,
        f = (0.048 + 0.025 * t + c * 1.14) * cos(s) + 0.013 * sin(i * 8),
        u = -0.065 - 0.94 * i + i * i * (0.013 * sin(s * 3) + 0.011 * cos(8 * s)),
        l = (0.86 + 0.18 * cos(9 * s + 4 * i)) * (1 - 0.47 * i ** 6);
      return [a, u, f, l];
    };
  addGridMesh(parentGroup, fabricMat, 34, 22, x, (b, i) => [b * 0.85, i * 0.95]);
  for (const b of [-1, 1]) {
    addGridMesh(
      parentGroup,
      fabricMat,
      12,
      16,
      (s, t) => {
        const e = s * lockersTau,
          c = 0.029 + 0.019 * (1 - t) + 0.003 * cos(9 * e + 12 * t);
        return [
          b * (0.139 + 0.012 * sin(4 * t)) + c * sin(e),
          -0.13 - 0.596 * t + 0.014 * cos(9 * e) * t,
          0.007 + 0.049 * t + c * cos(e),
          0.77 + 0.22 * sin(21 * t + 4 * e),
        ];
      },
      (s, t) => [s * 0.27, t * 0.72],
    );
    const i = [];
    for (let s = 0; s < 13; s++) i.push(x(b === 1 ? 0 : 1, s / 12).slice(0, 3));
    kit.tube(parentGroup, "fabric", 6637356, i, 0.0043, 23, 5);
  }
  for (let b = 0; b < 5; b++) {
    const [i, s, t] = x(0.033, 0.13 + b * 0.143);
    kit.rod(parentGroup, "plastic", 5650978, [i, s, t - 0.006], [i, s, t + 0.004], 0.0078, 8);
  }
  const m = lockersAddGroup(parentGroup, 0, -0.071, -0.059);
  addGridMesh(
    m,
    fabricMat,
    14,
    12,
    (b, i) => {
      const s = b * lockersTau;
      return [
        (0.072 + 0.04 * i) * sin(s),
        -0.226 * i + 0.032 * cos(s * 3 + i * 4),
        -0.037 * i + 0.043 * cos(s),
        0.62 + 0.2 * sin(17 * b + i),
      ];
    },
    (b, i) => [b * 0.5, i * 0.28],
  );
}
function addHungRag(kit, parentGroup, posX, posY, posZ, width, ragLength, color) {
  const root = lockersAddGroup(parentGroup, posX, posY, posZ);
  addGridMesh(
    root,
    kit.rags(color),
    14,
    23,
    (e, c) => {
      const a = PI * (e - 0.5),
        f = (c - 0.39) * ragLength * 1.39,
        u = f < 0,
        l = 0.012 * sin(e * 24 + 3 * c) + 0.006 * sin(e * 42 - c * 5),
        p = 0.013 - Math.hypot(f, 0.013) + 0.026 * sin(3 * a + 1.24 * c) * abs(f);
      return [
        width * (e - 0.5) * (0.91 + 0.034 * sin(12 * c)) + 0.041 * sin(f * 4),
        p,
        (u ? -1 : 1) * (0.016 + 0.058 * abs(f)) + l,
        0.76 + 11 * l + 0.09 * cos(11 * e),
      ];
    },
    atlasCellUv(2, 2),
  );
}
function addPaperStack(kit, parentGroup, posX, posY, posZ, size, count) {
  const root = lockersAddGroup(parentGroup, posX, posY, posZ, kit.range(-0.17, 0.23));
  for (let t = 0; t < count; t++) {
    const e = kit.pick([3, 3, 4, 5]),
      c = lockersAddGroup(
        root,
        kit.range(-0.016, 0.016),
        0.0027 * t + 0.001,
        kit.range(-0.021, 0.021),
        kit.range(-0.14, 0.11),
      ),
      a = size * kit.range(0.78, 1.04),
      f = a * kit.range(1.13, 1.42);
    kit.box(c, "paper", t % 2 ? 13746854 : 11507318, 0, 0, 0, a, 0.0026, f);
    kit.card(c, kit.print, atlasCellUv(e, 3), 0, 0.00186, 0, a * 0.996, f * 0.998).rotation.x =
      -lockersHalfPi;
  }
}
function reshapePlaneByHeight(mesh, segmentsX, segmentsY, heightAt) {
  const { width: width, height: height } = mesh.geometry.parameters,
    geometry = new PlaneGeometry(width, height, segmentsX, segmentsY),
    { position: s, uv: t } = geometry.attributes,
    e = mesh.geometry.attributes.uv,
    c = cos(mesh.rotation.z),
    a = sin(mesh.rotation.z);
  for (let f = 0; f < s.count; f++) {
    const u = s.getX(f),
      l = s.getY(f);
    s.setZ(f, heightAt(mesh.position.x + c * u - a * l, mesh.position.y + a * u + c * l));
    t.setXY(
      f,
      e.getX(0) + (e.getX(1) - e.getX(0)) * t.getX(f),
      e.getY(2) + (e.getY(0) - e.getY(2)) * t.getY(f),
    );
  }
  geometry.computeVertexNormals();
  mesh.geometry = geometry;
}
function addDoorNote(kit, parentGroup, heightAt) {
  const root = lockersAddGroup(parentGroup, -0.043, 0.219, 0.001);
  root.rotation.z = -0.109;
  const m = cos(root.rotation.z),
    b = sin(root.rotation.z),
    i = (t, e) => {
      const c = 0.023 * max(0, 0.5 - e / 0.131) ** 6 * (0.68 + 3 * t + 0.07 * sin(33 * t));
      return heightAt(root.position.x + m * t - b * e, root.position.y + b * t + m * e) + c;
    };
  function s(t, e, c, a, f, u, l = 0) {
    const p = kit.rand(),
      d = kit.rand(),
      g = kit.kit.mat(t, e, {
        side: 2,
      }),
      h = kit.card(root, g, (w, y) => [p + w * a, d - y * f], 0, c, u, a, f, 0, l);
    reshapePlaneByHeight(h, 9, 9, i);
    if (t === "paper") h.userData.noShadow = false;
  }
  s("paper", 11640185, 0, 0.203, 0.131, 0);
  reshapePlaneByHeight(kit.label(root, "note", 1382949, 0, 0, 72e-5, 0.19, 0.111), 9, 9, i);
  s("fabric", 12820071, 0.062, 0.081, 0.024, 0.00145, 0.15);
}
function buildChangingBench(kit, parentGroup, posX, posZ, rotationY, benchLength, variant = -1) {
  const { box: box, rod: rod, tube: tube, block: block, range: range, pick: pick } = kit,
    u = lockersAddGroup(parentGroup, posX, 0, posZ, rotationY),
    l = benchLength / 2 - 0.172,
    p = [12030567, 13741699, 9600096, 12624764, 10059870],
    d = pick([5796457, 7233106, 7959647]);
  block(u, 0, 0, benchLength, 0.402);
  for (const g of [-1, 1]) {
    const h = g * l;
    tube(
      u,
      "iron",
      d,
      [
        [h, 0.023, -0.153],
        [h, 0.113, -0.139],
        [h, 0.313, -0.117],
        [h, 0.369, -0.09],
        [h, 0.372, 0.088],
        [h, 0.311, 0.117],
        [h, 0.112, 0.138],
        [h, 0.023, 0.153],
      ],
      0.022,
      17,
      7,
    );
    box(u, "iron", d, h, 0.374, 0, 0.068, 0.035, 0.398);
    box(u, "rust", sandColor, h, 0.379, 0, 0.073, 0.012, 0.401);
    for (const w of [-1, 1]) {
      const y = w * 0.153;
      box(u, "iron", d, h, 0.011, y, 0.103, 0.022, 0.083);
      rod(u, "rust", sandColor, [h, y * 0.12 * w, y], [h, 0.061, y], 0.028);
      rod(u, "iron", d, [h, 0.255, y * 0.784], [h - g * 0.18, 0.371, y * 0.468], 0.012, 6);
      for (const k of [-1, 1])
        rod(u, "rust", sandColor, [h + k * 0.036, 0.018, y], [h + k * 0.036, 0.033, y], 0.009, 6);
    }
  }
  rod(u, "iron", d, [-l, 0.263, 0], [l, 0.263, 0], 0.017, 7);
  for (const g of [-l, l]) rod(u, "iron", d, [g, 0.263, -0.119], [g, 0.263, 0.119], 0.017, 7);
  for (let g = 0; g < 4; g++) {
    const h = 0.101 * (g - 1.5),
      w = benchLength + range(-0.009, 0.008),
      y = pick(p);
    if (g === variant)
      for (const k of [-1, 1]) {
        const z = w * range(0.22, 0.37);
        box(u, "wood", y, k * (w - z) * 0.5, 0.409, h, z, 0.036, 0.091);
        for (let M = 0; M < 7; M++) {
          const j = range(0.021, 0.126);
          box(
            u,
            "wood",
            pick(p),
            k * (w * 0.5 - z - j * 0.49),
            0.408,
            h + (M - 3) * 0.012,
            j,
            0.033 + range(-0.005, 0.004),
            0.012,
          ).rotation.z = range(-0.061, 0.06);
        }
      }
    else {
      box(u, "wood", y, 0, 0.407, h, w, 0.032, 0.091);
      box(u, "wood", y, 0, 0.425, h, w - 0.001, 0.006, 0.083);
      for (const k of [-1, 1])
        rod(u, "wood", y, [-w * 0.5, 0.422, h + k * 0.04], [w * 0.5, 0.422, h + k * 0.04], 0.0058, 7);
    }
    for (const k of [-l, l]) {
      rod(u, "rust", sandColor, [k, 0.424, h], [k, 0.43, h], 0.008, 8);
      box(u, "matte", blackPlasticColor, k, 0.4303, h, 0.011, 9e-4, 0.002, range(-1.41, 1.47));
    }
  }
  return lockersAddGroup(u, 0, 0.428, 0);
}
function buildHookRail(kit, parentGroup, railLength, hookCount) {
  const { box: box, rod: rod, tube: tube } = kit;
  box(parentGroup, "wood", 10190943, 0, 0, 0.025, railLength, 0.171, 0.044);
  box(parentGroup, "wood", 13020040, 0, 0.083, 0.045, railLength, 0.009, 0.019);
  box(parentGroup, "rust", sandColor, 0, -0.078, 0.047, railLength, 0.009, 0.007);
  const s = [];
  for (let t = 0; t < hookCount; t++) {
    const e = railLength * ((t + 0.5) / hookCount - 0.5),
      c = lockersAddGroup(parentGroup, e, 0, 0.048);
    s.push(c);
    if (t === 2) c.rotation.z = 0.308;
    box(c, "iron", 12038817, 0, 0, 0, 0.042, 0.098, 0.009);
    for (const a of [-0.032, 0.032]) rod(c, "rust", sandColor, [0, a, 0], [0, a, 0.009], 0.006, 6);
    if (t !== 4) {
      tube(
        c,
        "iron",
        12035730,
        [
          [0, 0.003, 0],
          [0, -0.008, 0.029],
          [0, -0.005, 0.073],
          [0, 0.054, 0.107],
          [0, 0.087, 0.113],
        ],
        0.008,
        9,
        6,
      );
      rod(c, "iron", 11509369, [0, 0.081, 0.113], [0, 0.099, 0.113], 0.012);
      tube(
        c,
        "rust",
        sandColor,
        [
          [0, -0.027, 0],
          [0, -0.058, 0.066],
          [0, -0.039, 0.078],
        ],
        0.006,
        6,
        5,
      );
    }
  }
  return s;
}
function buildCeilingLight(kit, parentGroup, posX, posZ, rotationY, width, variant) {
  const { box: box, rod: rod, tube: tube } = kit,
    c = lockersAddGroup(parentGroup, posX, 3.54, posZ, rotationY),
    a = width / 2;
  for (const f of [-1, 1]) {
    box(c, "iron", 8549992, f * a * 0.67, 0.477, 0, 0.106, 0.066, 0.081);
    rod(c, "rust", sandColor, [f * a * 0.67, 0.452, 0], [f * a * 0.67, 0.036, 0], 0.0085, 7);
    rod(c, "iron", 9468009, [f * a * 0.67, 0.035, 0], [f * a * 0.67, 0.106, 0], 0.013);
    box(c, "iron", 12036495, 0, -0.018, 0.117 * f, width, 0.021, 0.047).rotation.x = 0.55 * f;
    box(c, "iron", 12100500, a * f, -0.013, 0, 0.021, 0.132, 0.231);
    for (const u of [-1, 1]) {
      box(c, "plastic", 11772811, (a - 0.025) * f, -0.041, 0.051 * u, 0.043, 0.081, 0.044);
      rod(
        c,
        "iron",
        8218971,
        [(a - 0.035) * f, -0.065, 0.051 * u],
        [(a - 0.075) * f, -0.065, 0.051 * u],
        0.023,
        8,
      );
    }
  }
  box(c, "iron", 13549484, 0, 0.015, 0, width, 0.068, 0.159);
  box(c, "paint", 12167314, 0, -0.022, 0, width, 0.008, 0.208);
  for (const f of [-1, 1]) {
    const u = f * 0.051;
    if (variant && f === 1) {
      tube(
        c,
        "plastic",
        3618351,
        [
          [-a + 0.03, -0.05, u],
          [-0.38, -0.144, u + 0.022],
          [-0.42, -0.267, 0.154],
          [-0.35, -0.323, 0.191],
          [-0.28, -0.35, 0.174],
        ],
        0.0043,
        13,
      );
      continue;
    }
    rod(c, "plastic", 12433826, [-a + 0.061, -0.065, u], [a - 0.061, -0.065, u], 0.019, 11);
  }
  for (const f of [-0.29, 0.29]) {
    const u = lockersAddGroup(c, f * width, 0, 0);
    if (variant && f > 0) u.rotation.x = 0.71;
    tube(
      u,
      "rust",
      sandColor,
      [
        [0, 0.016, -0.075],
        [0, -0.029, -0.111],
        [0, -0.093, -0.126],
        [0, -0.127, -0.099],
        [0, -0.131, 0.079],
        [0, -0.116, 0.104],
        [0, -0.017, 0.11],
      ],
      0.0036,
      12,
      5,
    );
  }
  kit.kit.box(c, "iron", 8616811, 0, 0.487, 0, 0.079, 0.046, 0.078);
  tube(
    c,
    "plastic",
    4340016,
    [
      [0, 0.476, 0],
      [0.088, 0.431, 0.031],
      [0.105, 0.302, 0.13],
      [0.031, 0.213, 0.086],
      [0.023, 0.047, 0],
    ],
    0.008,
    15,
    6,
  );
}
function buildCeilingPipesAndLights(kit, parentGroup) {
  const { box: box, rod: rod, tube: tube, block: block } = kit;
  for (const [s, t, e] of [
    [-2.85, 3.771, 0.054],
    [-2.63, 3.82, 0.031],
    [4.28, 3.84, 0.041],
  ]) {
    rod(parentGroup, "iron", 11774870, [s, t, -24.497], [s, t, -17.905], e, 11);
    for (const c of [-24.36, -23.18, -21.26, -19.08, -18.04]) {
      rod(parentGroup, "rust", sandColor, [s, t, c - 0.037], [s, t, c + 0.04], e * 1.17, 10);
      if (c > -24.2 && c < -18.19) {
        rod(parentGroup, "iron", 7826265, [s, t + 0.016, c], [s, 4.049, c], 0.009);
        box(parentGroup, "iron", 10324852, s, 4.034, c, 0.127, 0.032, 0.089);
      }
    }
  }
  for (const [s, t] of [
    [-23.62, 3.952],
    [-20.47, 3.942],
  ]) {
    rod(parentGroup, "iron", 9538172, [-3.694, t, s], [5.488, t, s], 0.019);
    for (const e of [-2.27, -0.23, 1.62, 3.47, 5.22])
      box(parentGroup, "iron", 10391157, e, 3.985, s, 0.042, 0.129, 0.072);
  }
  rod(parentGroup, "iron", 8546388, [0.5, 3.945, -19.39], [0.5, 4.049, -19.39], 0.009);
  tube(
    parentGroup,
    "plastic",
    4602674,
    [
      [-3.692, 3.911, -19.43],
      [-2.27, 3.49, -19.39],
      [-1.17, 3.29, -19.3],
      [0.012, 3.672, -19.385],
      [0.5, 3.95, -19.39],
      [1.84, 3.28, -19.81],
      [2.77, 3.14, -20.47],
      [4.276, 3.826, -20.47],
    ],
    0.011,
    32,
    6,
  );
  const i = lockersAddGroup(parentGroup, 0.904, 0, -24.494);
  block(i, 0, 0.143, 1.572, 0.242);
  for (const s of [-1, 1]) {
    const t = s * 0.743;
    for (const e of [0.186, 0.771]) {
      if (s === 1) rod(i, "iron", 11246974, [-0.725, e, 0.139], [0.725, e, 0.139], 0.041, 9);
      rod(i, "rust", sandColor, [t, e, 0.139], [s * 0.685, e, 0.139], 0.055, 8);
    }
    rod(i, "iron", 11901051, [t, 0.768, 0.14], [t, 0.858, 0.14], 0.016, 6);
    rod(i, "plastic", 7227709, [t, 0.839, 0.14], [t, 0.872, 0.14], 0.026, 8);
    tube(
      i,
      "rust",
      sandColor,
      [
        [t, 0.186, 0.139],
        [t * 1.061, 0.181, 0.14],
        [t * 1.11, 0.139, 0.136],
        [t * 1.12, 0.115, 0.002],
      ],
      0.019,
      9,
      7,
    );
    box(i, "iron", 7759960, s * 0.597, 0.071, 0.139, 0.057, 0.142, 0.138);
    box(i, "iron", 7366230, s * 0.597, 0.014, 0.139, 0.119, 0.028, 0.172);
  }
  for (let s = 0; s < 18; s++) {
    const t = (s - 8.5) * 0.078,
      e = s === 4 || s === 5 || s === 15 ? "rust" : "iron",
      c = e === "rust" ? 14993065 : 12432536;
    box(i, e, c, t, 0.478, 0.139, 0.048, 0.578, 0.132);
    for (const a of [0.189, 0.767]) rod(i, e, c, [t - 0.024, a, 0.139], [t + 0.024, a, 0.139], 0.066, 8);
    for (const a of [0.085, 0.189]) rod(i, e, c, [t, 0.173, a], [t, 0.785, a], 0.031, 7);
  }
  for (const [s, t] of [
    [-2.777, -20.04],
    [3.745, -18.69],
    [0.105, -21.39],
  ]) {
    const e = lockersAddGroup(parentGroup, s, 0, t);
    rod(e, "iron", 9340023, [0, 1e-4, 0], [0, 0.004, 0], 0.103, 32);
    rod(e, "matte", 2169876, [0, 0.0041, 0], [0, 0.005, 0], 0.092, 28);
    for (let c = -5; c <= 5; c++) {
      if (c === 4 && s < 0) continue;
      const a = c * 0.016;
      box(e, "rust", 13611924, a, 0.006, 0, 0.009, 0.005, 2 * Math.sqrt(0.092 ** 2 - a * a));
    }
  }
  buildCeilingLight(kit, parentGroup, -2.23, -21.45, lockersHalfPi, 1.387, true);
  buildCeilingLight(kit, parentGroup, 0.37, -20.47, lockersHalfPi, 1.497, false);
  buildCeilingLight(kit, parentGroup, 3.51, -22.68, 0.083, 1.334, true);
  buildCeilingLight(kit, parentGroup, 3.706, -19.41, 0, 1.284, false);
}
function placeFallenLockerDoor(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, 0.629, 0, -23.46, -1.34),
    x = buildLockerDoor(kit, root, 51, 0, 5, 10528663),
    m = root.children[0];
  root.add(x);
  x.position.set(0, 0.0204, 0);
  x.rotation.set(-lockersHalfPi, 0, 0);
  root.remove(m);
}
function placeBenches(kit, parentGroup) {
  const n = buildChangingBench(kit, parentGroup, -3.368, -23.371, lockersHalfPi, 1.836, 1),
    x = buildChangingBench(kit, parentGroup, -1.08, -18.296, PI, 3.359),
    m = buildChangingBench(kit, parentGroup, 5.035, -19.754, -lockersHalfPi, 2.371),
    b = buildChangingBench(kit, parentGroup, 2.795, -19.712, lockersHalfPi, 2.536, 2),
    i = buildHookRail(kit, lockersAddGroup(parentGroup, -1.08, 1.619, -17.897, PI), 3.372, 9);
  addHungRag(kit, i[7], 0, 0.016, 0.096, 0.218, 0.574, 10199151);
  addCoatHanger(kit, i[0], 0.012, -0.015, 0.145).position.z = 0.071;
  return {
    west: n,
    south: x,
    east: m,
    seat: b,
  };
}
function buildPrivacyScreen(kit, parentGroup) {
  const { box: box, rod: rod, tube: tube, block: block } = kit,
    railPointAt = (p) => [2.058 + 3.42 * p, 2.351 + 0.027 * p - 0.754 * p * (1 - p), -21.287 + 0.189 * p],
    startPoint = railPointAt(0),
    endPoint = railPointAt(1);
  box(parentGroup, "wood", 9466451, startPoint[0], 2.152, startPoint[2], 0.04, 0.47, 0.057);
  box(parentGroup, "rust", sandColor, startPoint[0], 1.949, startPoint[2], 0.11, 0.039, 0.096);
  box(parentGroup, "iron", 11576712, endPoint[0], endPoint[1], endPoint[2], 0.032, 0.121, 0.092);
  rod(
    parentGroup,
    "metal",
    paleBrassColor,
    [5.441, endPoint[1], endPoint[2]],
    [5.49, endPoint[1], endPoint[2]],
    0.012,
  );
  tube(
    parentGroup,
    "fabric",
    12627331,
    Array.from(
      {
        length: 11,
      },
      (p, d) => railPointAt(d * 0.1),
    ),
    0.0056,
    33,
    6,
  );
  const e = [0.598, 0.679, 0.744, 0.864, 0.959];
  for (const p of e) {
    const d = lockersAddGroup(parentGroup, ...railPointAt(p));
    d.rotation.z = kit.range(-0.37, 0.31);
    for (const g of [-1, 1])
      box(d, "wood", 12422766, 0, 0.019, 0.009 * g, 0.014, 0.078, 0.011).rotation.x = 0.081 * g;
    rod(d, "iron", 7168085, [-0.011, 0.016, 0], [0.011, 0.016, 0], 0.006, 6);
  }
  const c = (p, d) => {
      const g = e[0] + p * (e.at(-1) - e[0]),
        [h, w, y] = railPointAt(g),
        k = min(...e.map((A) => abs(A - g))),
        z = sin(39 * p + d * 1.68 + sin(7 * p + d * 3)) + 0.42 * sin(73 * p - d * 3),
        M = 0.061 * sin(6 * p + 2 * d) + 0.019 * sin(11 * d + p * 5),
        j = 1.523 + 0.074 * sin(p * 8) + 0.072 * cos(p * 18) + 0.015 * z;
      return [
        h + 0.051 * d * sin(d * 6 + p * 3),
        w - d * j - 0.055 * sin(min(1, k * 19) * lockersHalfPi) * (1 - d),
        y + min(1, d * 7) * (0.046 * z + M) + 0.01 * sin(k * 64),
        0.8 + 0.15 * z - 0.37 * d ** 7,
      ];
    },
    curtainMesh = addGridMesh(parentGroup, kit.cloth(14408401), 48, 28, c, atlasCellUv(0, 2)),
    indices = [],
    u = curtainMesh.geometry.index.array;
  for (let p = 0; p < u.length; p += 3) {
    const d = u[p],
      g = d % 49,
      h = floor(d / 49);
    if (!(((g === 39 || g === 40) && h > 22) || (g === 41 && h === 23) || (g === 10 && h === 25)))
      indices.push(u[p], u[p + 1], u[p + 2]);
  }
  curtainMesh.geometry.setIndex(indices);
  curtainMesh.name = "Privacy screen";
  block(parentGroup, 4.76, -21.145, 1.346, 0.234, -0.048);
  for (const p of [0, 1])
    tube(
      parentGroup,
      "fabric",
      11246717,
      Array.from(
        {
          length: 15,
        },
        (d, g) => c(p, g / 14).slice(0, 3),
      ),
      0.004,
      27,
      5,
    );
  const l = lockersAddGroup(parentGroup, ...railPointAt(0.219));
  l.rotation.z = -0.106;
  addHungRag(kit, l, 0, 0, 0, 0.205, 0.501, 8560298);
}
function addCloth(kit, parentGroup, posX, posY, posZ, width, height, depth, cellIndex, color, rotationY = 0) {
  const root = lockersAddGroup(parentGroup, posX, posY, posZ, rotationY),
    f = kit.cloth(color),
    u = kit.range(0, lockersTau),
    l = (h, w) => {
      const y = h * 2 - 1,
        k = w * 2 - 1,
        z = abs(y * k) ** 6,
        M = 0.025 * sin(3.21 * y + 9 * k + u) + 0.014 * sin(19 * y + 7 * k),
        j = (1 - y ** 4) * (1 - k ** 4),
        A = sin(26 * y + 13 * k + u) * cos(8 * y - 17 * k) * 0.044;
      return [
        width * y * 0.5 * (1 - 0.067 * z) + 0.01 * sin(w * 2),
        height * (0.75 + 0.25 * j + 0.17 * M + A),
        depth * k * 0.5 * (1 - 0.098 * z + M),
        0.78 + 0.19 * j + A,
      ];
    },
    p = width > 1 ? 27 : 13,
    d = 11;
  addGridMesh(root, f, p, d, l, atlasCellUv(cellIndex, 2));
  addGridMesh(
    root,
    f,
    p,
    d,
    (h, w) => {
      const [y, , k] = l(1 - h, w);
      return [y * 0.9937, 0.0011 * sin(PI * h) * sin(PI * w), k * 0.988, 0.48];
    },
    atlasCellUv(cellIndex, 2),
  );
  const g = [];
  for (let h = 0; h < p; h++) g.push(l(h / p, 0));
  for (let h = 0; h < d; h++) g.push(l(1, h / d));
  for (let h = p; h > 0; h--) g.push(l(h / p, 1));
  for (let h = d; h > 0; h--) g.push(l(0, h / d));
  g.push(g[0]);
  addGridMesh(
    root,
    f,
    g.length - 1,
    4,
    (h, w) => {
      const [y, k, z] = g[Math.round(h * (g.length - 1))],
        M = sin(w * PI) - 0.18 * w;
      return [y * (1 + 0.035 * M), k * (1 - w), z * (1 + 0.067 * M), 0.79 - 0.38 * w * w];
    },
    (h, w) => atlasCellUv(cellIndex, 2)(h, 0.41 + w * 0.236),
  );
  kit.tube(
    root,
    "fabric",
    10190951,
    g.slice(0, -1).map((h) => h.slice(0, 3)),
    0.0047,
    g.length,
    5,
    true,
  );
  return root;
}
function buildEastBenchBlanket(kit, parentGroup) {
  addCloth(kit, parentGroup, 0.018, 0, 0, 1.936, 0.088, 0.528, 0, 12759194);
  addCloth(kit, parentGroup, 0.704, 0.077, -0.014, 0.408, 0.126, 0.461, 3, 15256995, 0.125);
  const n = (x, m) => {
    const b = sin(x * 6.82) + 0.46 * cos(x * 13),
      i = sin(x * 33 + 0.53 * cos(m * 5.2)) + 0.4 * sin(x * 58 + m * 3),
      s = -0.977 + 1.432 * x + 0.042 * sin(8 * m + x * 5) + 0.028 * b,
      t = m * (0.912 + 0.091 * b) - 0.256,
      e = max(0, t - 0.241),
      c = min(lockersHalfPi, e / 0.053),
      a = min(0.241, t) + 0.053 * sin(c) + 0.017 * i * sin(c),
      f = 0.053 * (1 - cos(c)) + max(0, e - 0.053 * lockersHalfPi),
      u = 0.067 * exp(-((x - 0.838) ** 2 * 177)) + 0.024 * exp(-((x - 0.103) ** 2 * 316)),
      p =
        0.077 +
        0.021 * (max(0, 1 - ((s - 0.018) / 0.966) ** 4) * max(0, 1 - (a / 0.265) ** 4)) +
        max(-0.011, u + 0.013 * b + 0.011 * i) -
        f;
    return [s, p, a, 0.89 + 0.114 * i - 0.23 * (e / 0.521)];
  };
  addGridMesh(parentGroup, kit.cloth(14599348), 41, 27, n, atlasCellUv(2, 2));
  for (const x of [0, 1])
    kit.tube(
      parentGroup,
      "fabric",
      5387306,
      Array.from(
        {
          length: 28,
        },
        (m, b) => n(x, b / 27).slice(0, 3),
      ),
      0.005,
      33,
      5,
    );
  addGridMesh(
    parentGroup,
    kit.cloth(13812651),
    7,
    27,
    (x, m) => {
      const [b, i, s, t] = n(0.854 + x * 0.14, m);
      return [b, i + 0.006 + 0.008 * sin(x * PI), s + 0.009 * m * m, t];
    },
    (x, m) => atlasCellUv(0, 2)(0.41 + 0.196 * x, m),
  );
}
function buildSouthBenchBundle(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, 0.41, 0, 0.031, -0.108),
    { box: box, rod: rod, tube: tube } = kit;
  addCloth(kit, root, 0, 0, 0, 0.475, 0.264, 0.296, 1, 8680804);
  addCloth(kit, root, 0.023, 0.014, 0.164, 0.299, 0.138, 0.074, 1, 9730918);
  for (const i of [-1, 1]) {
    const s = i * 0.147;
    tube(
      root,
      "fabric",
      6705986,
      [
        [s, 0.016, 0.147],
        [s, 0.126, 0.148],
        [s, 0.198, 0.127],
        [s, 0.226, 0.083],
        [s, 0.257, -0.017],
        [s, 0.23, -0.098],
        [s, 0.175, -0.159],
        [s, 0.017, -0.15],
      ],
      0.013,
      17,
      5,
    );
    box(root, "metal", 10454112, s, 0.156, 0.154, 0.034, 0.029, 0.008);
    box(root, "fabric", 4208432, s, 0.156, 0.159, 0.024, 0.021, 0.005);
    rod(root, "metal", paleBrassColor, [s, 0.148, 0.157], [s, 0.148, 0.166], 0.004, 6);
  }
  tube(
    root,
    "fabric",
    6572600,
    [
      [-0.229, 0.126, 0],
      [-0.357, 0.046, 0.071],
      [-0.319, 0.008, 0.182],
      [-0.28, -0.091, 0.239],
      [-0.231, -0.266, 0.256],
      [-0.041, -0.309, 0.27],
      [0.135, -0.291, 0.262],
      [0.294, -0.146, 0.23],
      [0.297, 0.036, 0.152],
      [0.24, 0.129, 0.036],
    ],
    0.0118,
    35,
    6,
  );
  tube(
    root,
    "iron",
    9337955,
    [
      [-0.217, 0.177, 0.021],
      [-0.197, 0.242, 0.013],
      [-0.108, 0.26, 0.011],
      [0.038, 0.266, 0.017],
      [0.144, 0.247, 0.013],
      [0.209, 0.219, 0.017],
      [0.247, 0.157, 0.021],
    ],
    0.0054,
    17,
    6,
  );
  box(root, "metal", 9995100, -0.117, 0.267, 0.023, 0.034, 0.006, 0.014);
  box(root, "paper", 14402967, 0.037, 0.103, 0.207, 0.091, 0.053, 0.001).rotation.z = 0.046;
  kit.label(root, 47, 4799016, 0.037, 0.103, 0.208, 0.073, 0.042, 0, 0.046);
}
function addShoePair(kit, parentGroup, posX, posZ, rotationY) {
  const root = lockersAddGroup(parentGroup, posX, 0, posZ, rotationY);
  for (const i of [-1, 1]) {
    const s = lockersAddGroup(root, i * 0.082, 0, 0.047 * i, kit.range(-0.33, 0.25)),
      t = [
        [0.038, 0.051, -0.052, 0.128, 0.61],
        [0.044, 0.056, -0.052, 0.134, 0.94],
        [0.047, 0.062, -0.046, 0.129, 0.83],
        [0.049, 0.076, -0.032, 0.107, 0.86],
        [0.05, 0.098, -0.021, 0.091, 0.84],
        [0.051, 0.131, 0.004, 0.065, 0.72],
        [0.053, 0.135, 0.007, 0.054, 0.83],
        [0.054, 0.143, 0.003, 0.041, 0.72],
      ],
      e = ([a, f, u, l, p], d) => {
        const g = lockersTau * d,
          h = cos(g),
          w = 0.0021 * sin(g * 7 + l * 150);
        return [a * sin(g) * (1 + 0.106 * h), l + w * (0.4 + h * 0.6), u + h * f, p];
      },
      squatHideMat = kit.kit.mat("squat-hide", 11112822, {
        map: "/art/upholstery.webp",
        normalMap: "/art/upholstery-n.webp",
        roughness: 0.576,
        bump: 0.86,
        side: 2,
      });
    addGridMesh(s, squatHideMat, 20, 7, (a, f) => e(t[Math.round(f * 7)], a), atlasCellUv(1, 2));
    addGridMesh(s, kit.kit.mat("plastic", 3615525), 20, 2, (a, f) => {
      const [u, , l] = e(t[7], a);
      return [u * (1 + 0.046 * sin(f * PI)), 0.041 * (1 - f), l * (1 + 0.028 * sin(PI * f)), 0.73 - f * 0.31];
    });
    kit.rod(s, "matte", 2103574, [0, 0.047, -0.053], [0, 0.089, -0.053], 0.039, 13);
    addGridMesh(
      s,
      kit.kit.mat("matte", 2366745, {
        side: 2,
      }),
      20,
      1,
      (a, f) => {
        const [u, , l] = e(t[0], a);
        return [u * (1 - 0.16 * f), 0.129 - 0.055 * f, l, 0.51];
      },
    );
    for (let a = 0; a < 4; a++) {
      const f = 0.015 + a * 0.015,
        u = 0.106 - a * 0.009;
      for (const l of [-1, 1])
        kit.tube(
          s,
          "fabric",
          11378055,
          [
            [l * 0.028, u - 0.018, f],
            [-l * 0.006, u + 0.003, f + 0.007],
            [-l * 0.028, u - 0.023, f + 0.015],
          ],
          0.0024,
          4,
          4,
        );
    }
  }
}
function dressBenches(kit, parentGroup, { east: east, south: south, west: west }) {
  buildPrivacyScreen(kit, parentGroup);
  buildEastBenchBlanket(kit, east);
  buildSouthBenchBundle(kit, south);
  addShoePair(kit, parentGroup, 4.756, -18.874, -0.74);
  addShoePair(kit, parentGroup, -0.58, -18.369, 2.79);
  addPaperStack(kit, west, 0.542, 0, 0.008, 0.168, 4);
}
function buildPortableRadio(kit, parentGroup) {
  const { box: box, rod: rod, tube: tube, label: label, card: card, print: printMat } = kit,
    t = lockersAddGroup(parentGroup, 0.081, 0, -0.013, -0.156),
    e = 1512979,
    c = 4999489,
    a = 12893609;
  for (const d of [-1, 1]) {
    box(t, "plastic", blackPlasticColor, d * 0.147, 0.009, 0, 0.048, 0.018, 0.098);
    rod(t, "metal", paleBrassColor, [d * 0.173, 0.144, 0], [d * 0.188, 0.144, 0], 0.014, 9);
  }
  box(t, "plastic", 3618611, 0, 0.107, 0, 0.355, 0.186, 0.106);
  box(t, "iron", 7827561, 0, 0.105, 0.054, 0.349, 0.177, 0.011);
  box(t, "plastic", c, 0, 0.104, 0.063, 0.331, 0.166, 0.008);
  box(t, "metal", a, 0, 0.106, 0.07, 0.329, 0.004, 0.004);
  box(t, "plastic", e, 0.062, 0.157, 0.068, 0.186, 0.048, 0.007);
  label(t, "dial", 15255435, 0.062, 0.157, 0.072, 0.178, 0.047);
  box(t, "plastic", 12145707, 0.082, 0.159, 0.073, 0.0014, 0.037, 0.001);
  for (const d of [-0.018, 0.061, 0.142]) {
    rod(t, "plastic", e, [d, 0.122, 0.067], [d, 0.122, 0.082], 0.012, 12);
    rod(t, "metal", a, [d, 0.122, 0.08], [d, 0.122, 0.084], 0.0095, 12);
    box(t, "matte", e, d, 0.129, 0.085, 0.002, 0.006, 0.001).rotation.z = kit.range(-1.1, 1.3);
  }
  rod(t, "metal", 6906703, [-0.096, 0.105, 0.067], [-0.096, 0.105, 0.071], 0.068, 28);
  rod(t, "matte", e, [-0.096, 0.105, 0.07], [-0.096, 0.105, 0.074], 0.062, 28);
  for (let d = 0; d < 24; d++) {
    const g = (d - 11.5) * 0.005;
    if (!(d === 9 || d === 11))
      box(t, "plastic", 5131072, -0.096, g + 0.105, 0.0745, 2 * Math.sqrt(0.064 ** 2 - g * g), 0.0026, 0.003);
  }
  box(t, "plastic", 2959653, 0.062, 0.064, 0.071, 0.133, 0.079, 0.014);
  box(t, "matte", e, 0.062, 0.064, 0.079, 0.11, 0.061, 0.004);
  for (const d of [0.041, 0.083]) {
    rod(t, "plastic", 10917753, [d, 0.068, 0.078], [d, 0.068, 0.086], 0.006, 9);
    rod(t, "metal", 13088395, [d, 0.068, 0.086], [d, 0.068, 0.088], 0.003, 6);
  }
  const f = lockersAddGroup(t, 0.062, 0.026, 0.081);
  f.rotation.x = 0.71;
  box(f, "plastic", 4144181, 0, 0.033, 0, 0.13, 0.067, 0.006);
  box(f, "gloss", 2830381, 0, 0.036, 0.004, 0.091, 0.022, 0.004);
  for (let d = 0; d < 6; d++) {
    const g = d === 3 ? 0.002 : 0.014;
    box(
      t,
      "plastic",
      d === 1 ? 9517355 : 10130307,
      d * 0.019 + 0.014,
      0.202 + g * 0.5,
      0.014,
      0.017,
      0.007 + g,
      0.037,
    );
  }
  tube(
    t,
    "plastic",
    2828582,
    [
      [-0.183, 0.147, 0],
      [-0.183, 0.224, -0.048],
      [-0.161, 0.242, -0.053],
      [0.163, 0.242, -0.053],
      [0.181, 0.224, -0.048],
      [0.181, 0.147, 0],
    ],
    0.008,
    28,
    5,
  );
  rod(t, "metal", 11838865, [-0.139, 0.182, -0.034], [-0.227, 0.356, -0.06], 0.0042, 7);
  rod(t, "iron", 11838865, [-0.227, 0.356, -0.06], [-0.295, 0.478, -0.117], 0.0024, 7);
  const u = lockersAddGroup(parentGroup, 0.398, 0.0065, -0.076, 0.362);
  box(u, "plastic", 3288101, 0, 0, 0, 0.102, 0.013, 0.064);
  card(u, printMat, atlasCellUv(7, 3), 0, 0.007, 0, 0.099, 0.063).rotation.x = -lockersHalfPi;
  for (const d of [-0.02, 0.02]) rod(u, "matte", 1973012, [d, 0.006, 0], [d, 0.008, 0], 0.006, 12);
  box(u, "paper", 14666151, 0, 0.0075, 0.021, 0.079, 0.001, 0.02);
  label(u, "date", 4404010, 0, 0.0083, 0.021, 0.068, 0.018).rotation.x = -lockersHalfPi;
  tube(
    parentGroup,
    "plastic",
    2038552,
    [
      [-0.091, 0.081, 0.017],
      [-0.124, 0.016, 0.045],
      [-0.186, 0.003, 0.138],
      [-0.348, 0.003, 0.224],
      [-0.412, -0.067, 0.257],
      [-0.457, -0.158, 0.236],
      [-0.536, -0.168, 0.238],
      [-0.601, -0.011, 0.233],
      [-0.596, 0.006, 0.137],
      [-0.584, 0.013, -0.009],
    ],
    0.0028,
    39,
    5,
  );
  const l = lockersAddGroup(parentGroup, -0.523, -94e-5, -0.079, 0.308),
    p = Array.from(
      {
        length: 13,
      },
      (d, g) => {
        const h = PI * ((g / 12) * 1.24 - 0.12);
        return [0.091 * cos(h), 0.024, -0.103 * sin(h)];
      },
    );
  tube(l, "metal", 8484198, p, 0.005, 26, 6);
  for (const d of [-1, 1]) {
    const g = d * 0.08,
      h = 0.051;
    box(l, "plastic", 3222569, g, 0.025, h, 0.03, 0.021, 0.054);
    rod(l, "plastic", 4932408, [g, 0.006, h], [g, 0.026, h], 0.033, 16);
    rod(l, "fabric", 3551274, [g, 0.001, h], [g, 0.014, h], 0.035, 16);
    rod(l, "iron", 12236200, [g, 0.026, h], [g, 0.031, h], 0.021, 12);
  }
}
function buildCorkBoard(kit, parentGroup) {
  const {
      box: box,
      rod: rod,
      card: card,
      photograph: photograph,
      print: printMat,
      kit: sceneKit,
      range: range,
      pick: pick,
    } = kit,
    c = lockersAddGroup(parentGroup, -3.7025, 1.674, -23.367, lockersHalfPi);
  box(c, "wood", 9925977, 0, 0, 0.022, 1.692, 1.135, 0.039);
  box(c, "fabric", 9791561, 0, 0, 0.047, 1.61, 1.064, 0.018);
  for (const u of [-1, 1]) {
    box(c, "wood", 7359538, 0, u * 0.543, 0.039, 1.704, 0.051, 0.056);
    box(c, "wood", 7687988, u * 0.823, 0, 0.039, 0.047, 1.045, 0.056);
    box(c, "iron", 9930093, u * 0.793, 0, 0.067, 0.013, 1.047, 0.005);
  }
  function a(u, l, p = 0.058) {
    const d = pick([8798506, 2702675, 7628101, 7821642]);
    rod(c, "iron", 11371633, [u, l, 0.054], [u, l, p + 0.009], 0.0024, 5);
    rod(c, "plastic", d, [u, l, p + 0.008], [u, l, p + 0.013], 0.0067, 7);
  }
  for (const [u, l, p, d, g, h] of [
    [-0.579, 0.273, 0.342, 0.265, 1, 1],
    [-0.229, 0.286, 0.315, 0.207, 0, 1],
    [0.153, 0.108, 0.364, 0.453, 3, 0],
    [0.553, 0.273, 0.271, 0.217, 5, 1],
    [-0.474, -0.156, 0.264, 0.337, 4, 0],
    [0.368, -0.285, 0.283, 0.226, 3, 1],
    [-0.201, -0.286, 0.239, 0.139, 2, 1],
    [0.632, -0.114, 0.193, 0.261, 5, 0],
  ]) {
    const w = range(0.061, 0.069),
      y = lockersAddGroup(c, u, l, w);
    y.rotation.z = range(-0.16, 0.124);
    box(y, "paper", 13744019, 0, 0, 0, p, 0.001 + d, 0.002);
    const k = h ? photograph : printMat,
      z = h ? atlasCellUv(g, 3, 2) : atlasCellUv(g, 3),
      M = range(0.014, 0.047);
    addGridMesh(
      y,
      k,
      4,
      7,
      (A, T) => [
        (A - 0.5) * (p - 0.018),
        (0.5 - T) * (d - 0.018),
        0.0015 + M * T ** 5 * A ** 3 + 9e-4 * sin(17 * A + 13 * T),
        0.96 - 0.13 * T,
      ],
      z,
    );
    const j = (d - 0.019) / 2;
    a(u - j * sin(y.rotation.z), l + j * cos(y.rotation.z), w);
  }
  for (let u = 0; u < 18; u++) a(range(-0.77, 0.76), range(-0.406, 0.487));
  placeGraffitiDecal(c, sceneKit, "t7", -0.384, -0.312, 0.069, 0, 0.813, 0.352, 0.163);
  const f = lockersAddGroup(parentGroup, 0.743, 2.284, -24.4845);
  box(f, "iron", 3759709, 0, 0, 0, 1.318, 0.492, 0.031);
  box(f, "paint", 12236695, 0, 0, 0.017, 1.28, 0.455, 0.008);
  kit.label(f, "rules", 2703679, 0, 0, 0.022, 1.197, 0.427);
  for (const u of [-1, 1])
    for (const l of [-1, 1])
      rod(f, "rust", sandColor, [u * 0.606, l * 0.191, 0.014], [u * 0.606, l * 0.191, 0.029], 0.009, 7);
}
function buildValuablesDoors(kit, parentGroup) {
  for (const [n, x, m, b] of [
    [-0.94, -20.543, 0, 0],
    [1.65, -21.449, PI, 1],
  ]) {
    const i = lockersAddGroup(parentGroup, n, 0, x, m);
    kit.box(i, "iron", 6585209, 0, 1.026, 0, 0.934, 1.771, 0.014);
    kit.card(i, kit.steel(11323328), atlasCellUv(b ? 1 : 3, 6, 1), 0, 1.026, 0.0076, 0.924, 1.762);
    for (const t of [-1, 1]) {
      kit.box(i, "rust", sandColor, t * 0.43, 1.024, 0.012, 0.014, 1.757, 0.012);
      for (const e of [0.246, 1.844])
        kit.rod(i, "iron", 11773837, [t * 0.43, e, 0.009], [t * 0.43, e, 0.027], 0.008, 6);
    }
    const s = lockersAddGroup(i, 0.047, 1.596, 0.0125);
    s.rotation.z = b ? -0.179 : 0.028;
    kit.box(s, "iron", 5259578, 0, 0, 0, 0.369, 0.237, 0.011);
    kit.box(s, "paint", 13681326, 0, 0, 0.007, 0.348, 0.216, 0.005);
    kit.label(s, "valuables", 6304553, 0, 0, 0.01, 0.332, 0.201);
    if (b) {
      placeGraffitiDecal(i, kit.kit, "post2", -0.072, 1.147, 0.01, 0, 0.412, 0.527, -0.071);
      placeGraffitiDecal(i, kit.kit, "t9", 0.121, 0.809, 0.014, 0, 0.589, 0.452, 0.093);
    } else {
      placeGraffitiDecal(i, kit.kit, "p3", -0.239, 0.992, 0.009, 0, 0.276, 1.151, -0.031);
      placeGraffitiDecal(i, kit.kit, "m4", 0.134, 0.708, 0.012, 0, 0.45, 0.549, 0.124);
    }
  }
}
function addWallPosters(kit, parentGroup) {
  const n = (x, m, b, i, s, t, e, c = 0) => placeGraffitiDecal(parentGroup, kit.kit, x, m, b, i, s, t, e, c);
  n("silver", -1.071, 2.406, -17.905, PI, 3.613, 1.571, -0.043);
  n("t3", -2.85, 1.298, -17.906, PI, 0.832, 0.642, 0.117);
  n("t11", 0.324, 1.025, -17.906, PI, 1.006, 0.723, -0.049);
  n("t8", -3.694, 1.918, -19.406, lockersHalfPi, 1.242, 1.032, -0.129);
  n("p4", -3.693, 1.492, -18.456, lockersHalfPi, 0.447, 1.842, 0.079);
  n("post3", -3.69, 1.411, -19.959, lockersHalfPi, 0.45, 0.563, 0.065);
  n("m5", 5.49, 1.612, -19.774, -lockersHalfPi, 0.97, 0.987, -0.086);
  n("t5", 5.492, 1.003, -20.649, -lockersHalfPi, 0.481, 0.42, 0.032);
  n("p2", 5.494, 1.669, -18.372, -lockersHalfPi, 0.379, 1.496, 0.11);
  n("scrawl", 0.671, 1.41, -24.494, 0, 1.882, 0.731, 0.013);
  n("p1", 1.946, 1.476, -24.493, 0, 0.331, 1.968, 0.006);
  n("post1", -2.434, 2.065, -24.492, 0, 0.579, 0.849, 0.09);
  n("t2", -2.667, 1.158, -24.491, 0, 1.364, 0.921, -0.06);
  n("t6", 4.523, 1.379, -17.906, PI, 1.217, 0.931, -0.063);
  kit.label(parentGroup, "tally", 13220762, 5.495, 1.165, -19.114, 0.633, 0.185, -lockersHalfPi, -0.133);
  kit.label(parentGroup, "tally", 12298377, 5.495, 0.948, -19.163, 0.606, 0.151, -lockersHalfPi, 0.051);
}
function scatterFloorDebris(kit, parentGroup) {
  const litter = createLitterPlacer(parentGroup, kit.kit, 0, 61254);
  for (const [x, m, b, i, s] of [
    [-3.33, -18.17, 0.449, 0.393, 1.14],
    [-3.052, -18.493, 0.377, 0.345, 0.359],
    [-3.408, -18.611, 0.347, 0.26, 0.745],
    [5.16, -18.172, 0.427, 0.346, 0.19],
    [4.461, -18.191, 0.316, 0.239, 2.17],
    [-2.702, -24.108, 0.461, 0.347, 0.44],
  ]) {
    litter.sack(x, m, b, i, s);
    kit.kit.block(x, m, b * 0.9, b * 0.83, s, 0, i);
  }
  for (const [x, m, b, i, s, t] of [
    [-2.919, -20.765, -1.23, 1, 0, 0.61],
    [-1.85, -23.058, 1.23, 2, 0, 0.37],
    [-3.365, -19.072, -0.784, 1, 1, 0.28],
    [-2.948, -18.854, -0.19, 1, 0, 0.79],
    [-2.486, -18.264, 1.31, 0, 1, 0.048],
    [-0.275, -18.817, -1.96, 2, 0, 0.38],
    [0.709, -21.145, -0.321, 3, 0, 0.87],
    [4.665, -22.184, 2.71, 0, 0, 0.85],
    [4.516, -19.056, 1.321, 0, 1, 0.11],
    [3.102, -18.746, 0.567, 2, 0, 0.85],
    [4.694, -18.302, -0.748, 0, 0, 0.54],
    [4.184, -18.145, 1.154, 0, 0, 0.16],
  ])
    litter.can(x, m, b, i, !s, t);
  for (const [x, m, b, i, s, t] of [
    [-2.734, -23.689, 0.187, 1, 0, 1],
    [-1.832, -20.457, 2.086, 0],
    [-3.452, -19.798, -0.53, 3],
    [-1.836, -18.252, 0.31, 2, 1],
    [-1.766, -18.135, -0.105, 2, 1],
    [0.429, -19.064, 1.907, 0],
    [0.096, -23.853, -1.012, 2],
    [4.45, -23.443, 0.742, 3, 0, 1],
    [4.806, -20.175, -1.187, 2, 1],
    [4.367, -19.347, 0.942, 2],
    [3.172, -18.321, 0.174, 3, 1, 1],
    [3.181, -18.212, 0.413, 1, 1],
    [3.296, -18.291, 0.874, 2, 1],
    [3.948, -18.489, -0.573, 2],
  ])
    litter.bottle(x, m, b, i, !s, t);
  for (const [x, m, b, i, s, t] of [
    [-3.092, -22.179, 0.197, 0.26, -1.379, 1],
    [-2.796, -22.424, 0.169, 0.241, 0.414, 4],
    [-2.519, -21.903, 0.156, 0.23, 0.356, 3],
    [-1.758, -20.098, 0.136, 0.241, 0.648, 3],
    [-3.354, -20.193, 0.179, 0.251, 0.741, 0],
    [-1.852, -18.953, 0.264, 0.378, 2.56, 0],
    [-1.038, -18.61, 0.163, 0.258, -0.418, 4],
    [-1.413, -18.674, 0.115, 0.2, -0.728, 2],
    [-2.574, -18.747, 0.13, 0.213, 0.233, 2],
    [0.02, -20.038, 0.169, 0.141, 1.772, 1],
    [0.815, -20.873, 0.186, 0.255, 0.716, 4],
    [-0.182, -21.257, 0.118, 0.213, 0.121, 2],
    [-0.25, -22.476, 0.218, 0.327, 0.98, 0],
    [0.157, -22.874, 0.177, 0.221, -0.582, 5],
    [2.468, -23.768, 0.169, 0.235, 2.384, 1],
    [4.66, -21.67, 0.17, 0.215, 2.11, 4],
    [4.639, -20.264, 0.232, 0.313, 1.26, 3],
    [4.58, -19.941, 0.123, 0.179, 0.758, 4],
    [4.051, -18.226, 0.114, 0.213, 0.197, 2],
    [3.994, -18.734, 0.167, 0.235, 0.787, 5],
    [3.312, -19.863, 0.269, 0.392, -0.428, 0],
    [3.248, -19.568, 0.171, 0.218, -0.74, 2],
  ])
    litter.sheet(x, m, b, i, s, t);
  for (const [x, m, b, i] of litterPatchRects)
    for (let s = 0; s < 8; s++) {
      const t = x + b * (kit.rand() - kit.rand()),
        e = m + i * (kit.rand() - kit.rand());
      if (!(t < -3.58 || t > 5.38 || e < -24.38 || e > -18.02))
        litter.sheet(
          t,
          e,
          kit.range(0.029, 0.106),
          kit.range(0.027, 0.121),
          kit.range(0, lockersTau),
          kit.pick([0, 1, 2, 3, 4, 4, 5]),
          true,
        );
    }
  litter.finish();
}
const litterPatchRects = [
  [-1.598, -21.767, 0.51, 1.291],
  [-3.013, -23.962, 0.752, 0.525],
  [-3.322, -22.258, 0.669, 0.682],
  [-3.135, -19.387, 0.664, 1.251],
  [-2.794, -18.536, 0.969, 0.591],
  [-1.08, -18.529, 1.223, 0.555],
  [-0.969, -20.337, 0.631, 0.527],
  [0.993, -18.603, 0.47, 0.676],
  [-0.224, -21.447, 0.45, 1.273],
  [0.869, -21.544, 0.43, 0.796],
  [0.918, -24.063, 1.189, 0.443],
  [4.591, -23.947, 0.524, 0.546],
  [4.768, -21.879, 0.699, 0.651],
  [4.314, -20.715, 0.733, 0.483],
  [4.573, -19.293, 0.526, 0.804],
  [3.688, -18.276, 1.388, 0.468],
  [3.066, -19.738, 0.698, 0.977],
];
function scatterLitterDecals(kit, parentGroup) {
  const n = {
    grit: {
      alphaTest: 0.37,
      roughness: 0.96,
    },
    sweepings: {
      alphaTest: 0.39,
      roughness: 0.96,
    },
    squalor: {
      alphaTest: 0.39,
      roughness: 0.88,
    },
    mud: {
      alphaTest: 0.11,
      roughness: 0.63,
      opacity: 0.66,
      transparent: true,
      depthWrite: false,
    },
  };
  function x(m, b, i, s, t, e = 0) {
    const c = kit.kit.mat("litter-" + m, 16777215, {
        map: "/art/litter-" + m + ".webp",
        ...n[m],
      }),
      a = m === "squalor" || m === "sweepings",
      f = cos(e),
      u = sin(e),
      l =
        {
          mud: 51e-5,
          grit: 0.0011,
          squalor: 0.00171,
          sweepings: 0.00235,
        }[m] +
        kit.rand() * 54e-5,
      p = kit.range(0.58, 0.98),
      d = kit.rand() < 0.5,
      g = addGridMesh(
        parentGroup,
        c,
        1,
        1,
        (h, w) => {
          const y = s * (a ? h - w : 2 * h - 1),
            k = t * (a ? h + w - 1 : 2 * w - 1),
            z = b + f * y + u * k,
            M = i + f * k - u * y;
          return [min(5.493, max(-3.693, z)), l, min(-17.907, max(-24.493, M)), p * kit.range(0.77, 1.04)];
        },
        (h, w) => (d ? [1 - h, w] : [h, 1 - w]),
      );
    g.userData.noShadow = g.userData.noBake = true;
  }
  for (const [m, [b, i, s, t]] of litterPatchRects.entries()) {
    x("mud", b, i, s * 1.249, t * 1.049, kit.range(-0.39, 0.38));
    x("grit", b, i, s * 1.401, t * 1.211, kit.range(-0.16, 0.19));
    const e = (s > t ? 0 : lockersHalfPi) + kit.range(-0.416, 0.41);
    x(m % 4 === 0 ? "sweepings" : "squalor", b, i, max(s, t) * 1.246, min(s, t) * 1.249, e);
  }
  x("grit", -2.614, -21.276, 0.91, 0.92, -0.105);
  x("sweepings", -2.943, -19.225, 0.698, 0.49, 0.56);
  x("grit", -1.228, -19.824, 1.127, 0.497, -0.146);
  x("grit", 1.506, -22.486, 1.218, 0.598, 0.218);
  x("grit", 3.439, -23.629, 0.875, 0.986, -0.118);
  x("grit", 3.795, -20.418, 0.628, 1.007, 0.28);
  x("squalor", 4.467, -18.891, 0.759, 0.518, -1.185);
  x("sweepings", 3.186, -18.617, 0.756, 0.537, -0.602);
  x("mud", 3.866, -19.035, 0.681, 0.844, -1.15);
}
function buildSugarTin(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, -0.847, 0, -0.041, -0.204),
    { box: box, rod: rod, tube: tube, label: label, print: printMat, card: card } = kit,
    e = 0.179,
    c = 0.132,
    a = 0.119,
    f = 10108466,
    u = 11901287;
  box(root, "iron", u, 0, 0.002, 0, e, 0.004, c);
  const l = (w, y, k) => {
    for (const z of [-1, 1]) {
      rod(w, "iron", k, [-e * 0.5, y, z * c * 0.5], [e * 0.5, y, z * c * 0.5], 0.0025, 6);
      rod(w, "iron", k, [z * e * 0.5, y, -c * 0.5], [z * e * 0.5, y, c * 0.5], 0.0025, 6);
    }
  };
  for (const w of [-1, 1]) {
    box(root, "iron", f, w * (e * 0.5 - 0.001), a * 0.5, 0, 0.002, a, c);
    box(root, "iron", f, 0, a * 0.5, w * (c * 0.5 - 0.001), e, a, 0.002);
    box(root, "paint", 12036997, 0, 0.061, w * (c * 0.5 + 9e-4), e - 0.007, 0.061, 0.002);
  }
  l(root, 0.003, 10582348);
  l(root, a, 12627329);
  for (const w of [0.022, 0.1]) box(root, "paint", u, 0, w, 0.067, e, 0.004, 0.002);
  label(root, "sugar", 7811365, 0, 0.06, 0.0687, 0.165, 0.035);
  const p = lockersAddGroup(root, 0, 0.116, -0.066);
  p.rotation.x = -0.553;
  box(p, "iron", f, 0, c * 0.5, 0, e + 0.006, c + 0.004, 0.004);
  box(p, "iron", u, 0, c * 0.5, 0.002, e - 0.009, c - 0.012, 0.003);
  box(p, "rust", sandColor, 0, c * 0.5, 0.004, e * 0.914, c * 0.853, 0.001);
  for (const w of [-0.058, 0.058])
    rod(root, "iron", 11703911, [w - 0.02, a, -0.066], [w + 0.02, a, -0.066], 0.004);
  box(root, "paper", u, 0, 0.044, 0, e - 0.01, 0.084, c - 0.013);
  const d = lockersAddGroup(root, 0.004, 0.088, -0.002, 0.063);
  box(d, "paper", 13085307, 0, 0, 0, e - 0.028, 0.004, c - 0.027);
  card(d, printMat, atlasCellUv(4, 3), 0, 0.00255, 0, 0.145, 0.103).rotation.x = -lockersHalfPi;
  const g = lockersAddGroup(d, -0.015, 0.004, -0.005, -0.423),
    h = (w, y) =>
      Array.from(
        {
          length: 11,
        },
        (k, z) => [w + y * cos((lockersTau * z) / 11), 0.001, y * sin((lockersTau * z) / 11)],
      );
  tube(g, "metal", paleBrassColor, h(0, 0.012), 0.0016, 17, 6, true);
  tube(g, "iron", 11771770, h(-0.019, 0.011), 0.0011, 17, 5, true);
  box(g, "metal", paleBrassColor, 0.032, 0.001, 0, 0.046, 0.003, 0.009);
  for (let w = 0; w < 4; w++)
    box(g, "metal", 9992520, 0.038 + w * 0.005, 0.001, -0.004, 0.003, 0.003, 0.004 + 0.003 * (w % 2));
  box(g, "plastic", 6039840, -0.041, 0.001, 0, 0.033, 0.004, 0.023);
  label(g, 47, 15519115, -0.041, 0.00341, 0, 0.028, 0.018).rotation.x = -lockersHalfPi;
}
function buildCan(kit, parentGroup, posX, posZ, variant, rotationY) {
  const { rod: rod, tube: tube, kit: sceneKit } = kit,
    e = lockersAddGroup(parentGroup, posX, 0, posZ, rotationY),
    c = variant === 1,
    a = variant === 2,
    f = c ? 0.041 : 0.047,
    u = c ? 0.112 : 0.084,
    l = c ? 12035730 : a ? 9215367 : 12434590,
    p = c ? "metal" : "iron",
    d = [
      [0, f - 0.008, 0.55],
      [0.002, f - 0.004, 0.91],
      [0.004, f, 0.96],
      [0.007, f - 0.002, 0.87],
      [u - 0.008, f - 0.002, 0.86],
      [u - 0.004, f, 0.91],
      [u - 0.001, f + 5e-4, 1],
      [u, f - 0.001, 1],
      [u - 0.002, f - 0.003, 0.85],
      [u - 0.012, f - 0.004, 0.73],
      [0.006, f - 0.006, 0.33],
      [0.004, f - 0.008, 0.21],
    ],
    g = d.length - 1;
  addGridMesh(
    e,
    sceneKit.mat(p, l),
    21,
    g,
    (h, w) => {
      const [y, k, z] = d[g - Math.round(w * g)],
        M = lockersTau * h;
      return [k * sin(M), y, k * cos(M), z];
    },
    (h, w) => [h * f * lockersTau, w * u * 2],
  );
  rod(e, p, l, [0, 1e-4, 0], [0, 0.006, 0], f - 0.0061, 19);
  rod(e, "matte", c ? 5713173 : 4797475, [0, 0.006, 0], [0, 0.007, 0], f - 0.007, 18);
  if (c) {
    for (const w of [0, PI])
      addGridMesh(
        e,
        kit.print,
        12,
        2,
        (y, k) => {
          const z = w + (y - 0.5) * PI;
          return [(f - 0.0015) * sin(z), u - 0.009 - k * (u - 0.018), (f - 0.0015) * cos(z)];
        },
        atlasCellUv(8, 3),
      );
    const h = lockersAddGroup(e, 0, u - 0.001, -f + 0.001);
    h.rotation.x = -1.98;
    rod(h, "metal", 11378828, [0, -0.001, f - 0.004], [0, 0.001, f - 0.004], f - 0.004, 18);
    rod(h, "iron", 7497818, [0, -0.0012, f - 0.004], [0, 0.0012, f - 0.004], f - 0.009, 18);
  } else {
    tube(
      e,
      "iron",
      l,
      [
        [f - 0.005, u - 0.018, 0],
        [f + 0.021, u - 0.022, 0],
        [f + 0.026, u - 0.043, 0],
        [f + 0.016, u - 0.058, 0],
        [f - 0.006, u - 0.066, 0],
      ],
      0.006,
      15,
      7,
    );
    for (const h of [u - 0.005, 0.009])
      addGridMesh(
        e,
        sceneKit.mat("iron", 3430504),
        21,
        1,
        (w, y) => {
          const k = f - 25e-5;
          return [k * sin(lockersTau * w), h + 0.0015 - y * 0.003, k * cos(lockersTau * w)];
        },
        (w, y) => [w * f * lockersTau, y * 0.003],
      );
  }
}
function buildPlate(kit, parentGroup, posX, posZ, radius, height) {
  const root = lockersAddGroup(parentGroup, posX, 0, posZ),
    matteMat = kit.kit.mat("matte", 13745043),
    t = Array.from(
      {
        length: 8,
      },
      () => kit.range(0.012, radius * 0.97),
    );
  addGridMesh(root, matteMat, 28, 5, (e, c) => {
    const a = e * lockersTau,
      f = sin(5 * a) + 0.7 * cos(2 * a + 0.77),
      u = height + 0.0015 * f,
      l = radius + 0.002 * f,
      [p, d, g] = [
        [l - 0.007, u * 0.052, 0.61],
        [l - 0.005, u * 0.52, 0.69],
        [l, u * 0.93, 0.93],
        [l - 0.003, u, 1],
        [0.005, u, 0.92],
        [0, u + 0.008 + 0.004 * f, 0.84],
      ][Math.round(5 * c)];
    return [d * sin(a), p, d * cos(a), g];
  });
  kit.rod(root, "matte", 3221278, [0, radius - 0.01, 0], [0.002, radius + 0.005, 0], 0.00177, 6);
  for (let e = 0; e < 8; e++) {
    const c = (e / 8) * lockersTau,
      a = height * sin(c),
      f = height * cos(c);
    kit.rod(root, "matte", 12823689, [a, radius - t[e], f], [a, radius - 0.003, f], 0.0026, 5);
  }
  for (let e = 0; e < 5; e++) {
    const c = kit.range(-0.023, 0.022),
      a = kit.range(-0.018, 0.027);
    kit.rod(root, "matte", 12954758, [c, 0, a], [c, 0.003, a], kit.range(0.009, 0.021), 7);
  }
}
function buildTableWithItems(kit, parentGroup, { seat: seat }) {
  const root = lockersAddGroup(parentGroup, 3.664, 0, -18.17, 2.935),
    { box: box, rod: rod, pick: pick, range: range } = kit,
    t = 0.525,
    e = 0.331,
    c = 0.184,
    a = [11307366, 12624764, 10253912, 8217160];
  kit.block(root, 0, 0, t, e);
  for (const d of [-1, 1]) {
    for (const g of [-1, 1]) box(root, "wood", pick(a), d * 0.232, c * 0.5, g * 0.135, 0.031, c, 0.038);
    for (let g = 0; g < 3; g++) {
      const h = 0.032 + g * 0.059;
      box(root, "wood", pick(a), 0, h, d * 0.161, t, 0.051, 0.009);
      if (g < 2) box(root, "wood", pick(a), d * 0.253, h, 0, 0.012, 0.051, e - 0.019);
      else for (const w of [-1, 1]) box(root, "wood", pick(a), d * 0.253, h, w * 0.102, 0.012, 0.051, 0.102);
      for (const w of [-1, 1])
        rod(root, "rust", sandColor, [w * 0.232, h, d * 0.163], [w * 0.232, h, d * 0.168], 0.0042, 6);
    }
  }
  for (let d = 0; d < 5; d++) {
    const g = (d - 2) * 0.066;
    box(root, "wood", pick(a), 0, c + 0.006, g, t + range(-0.006, 0.002), 0.012, 0.063);
    for (const h of [-1, 1])
      rod(root, "iron", paleBrassColor, [h * 0.234, c + 0.01, g], [h * 0.234, c + 0.013, g], 0.0035, 6);
  }
  const f = lockersAddGroup(root, 0, c + 0.012);
  buildCan(kit, f, 0.009, -0.058, 1, 0.431);
  buildCan(kit, f, 0.138, 0.046, 0, 0.806);
  buildCan(kit, f, -0.097, -0.061, 1, -1.13);
  buildPlate(kit, f, -0.173, 0.073, 0.082, 0.026);
  buildPlate(kit, f, -0.101, 0.055, 0.034, 0.021);
  const u = lockersAddGroup(f, -0.087, 0.049, -0.062, -0.35);
  u.rotation.z = 0.347;
  rod(u, "iron", 10852484, [0, 0, 0], [0, 0.144, 0], 0.003, 7);
  rod(u, "metal", 11510668, [0, 0.134, 0], [0, 0.162, 0], 0.006, 9).scale.set(1, 1, 0.46);
  buildCan(kit, parentGroup, 4.274, -18.355, 2, 2.47);
  buildSugarTin(kit, seat);
  buildCan(kit, seat, 0.712, -0.061, 0, 0.475);
  const litter = createLitterPlacer(seat, kit.kit, 0, 8712);
  litter.bottle(0.943, -0.108, -0.284, 0, false, false);
  litter.sheet(0.728, 0.104, 0.132, 0.155, -0.173, 2);
  litter.finish();
}
function scatterPlasterFlakes(kit, parentGroup) {
  const positions = [],
    colors = [],
    uvs = [],
    b = new Color();
  function i(e, c, a, f) {
    positions.push(...e);
    colors.push(b.r * f, b.g * f, b.b * f);
    uvs.push(c, a);
  }
  for (const [e, c, a, f] of litterPatchRects)
    for (let u = 0; u < 22; u++) {
      const l = e + a * (kit.rand() - kit.rand()),
        p = c + f * (kit.rand() - kit.rand());
      if (l < -3.64 || l > 5.44 || p < -24.44 || p > -17.96) continue;
      const d = kit.pick([3, 3, 4, 4, 5, 6]),
        g = lockersTau * kit.rand(),
        h = 0.006 + 0.036 * kit.rand() ** 2,
        w = min(0.017, h * kit.range(0.26, 0.64)),
        y = kit.rand(),
        k = kit.rand(),
        z = [],
        M = [];
      b.setHex(kit.pick([11510401, 12038290, 9732713, 7367004, 8228994, 5135960, 14668730]));
      for (let j = 0; j < d; j++) {
        const A = g + ((j + kit.range(-0.175, 0.15)) * lockersTau) / d,
          T = h * cos(A) * kit.range(0.47, 1.12),
          X = -h * sin(A) * kit.range(0.45, 1.216),
          Y = kit.range(0.71, 0.972);
        M.push([l + T, 0, p + X]);
        z.push([l + T * Y, w * kit.range(0.79, 1.163), p + X * Y]);
      }
      for (let j = 1; j < d - 1; j++) for (const A of [z[0], z[j], z[j + 1]]) i(A, A[0] + y, A[2] + k, 1.07);
      for (let j = 0; j < d; j++) {
        const A = (j + 1) % d,
          T = z[j],
          X = M[j],
          Y = M[A],
          R = z[A];
        i(T, y, k + T[1], 0.72);
        i(X, y, k, 0.36);
        i(Y, y + h, k, 0.36);
        i(Y, y + h, k, 0.36);
        i(R, y + h, k + R[1], 0.72);
        i(T, y, k + T[1], 0.72);
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const flakeMesh = lockersAddMesh(parentGroup, geometry, kit.kit.mat("plaster"));
  flakeMesh.userData.noBake = true;
  flakeMesh.name = "Flaked-off render";
}
function scatterBenchPapers(kit, parentGroup, { south: south, west: west }) {
  const { box: box, rod: rod, print: printMat, card: card } = kit,
    t = lockersAddGroup(south, -1.289, 0, -0.074, 0.527);
  box(t, "paper", 11967351, 0, 0.012, 0, 0.056, 0.024, 0.091);
  box(t, "matte", 6904385, 0, 0.012, -0.046, 0.049, 0.018, 0.002);
  card(t, printMat, atlasCellUv(6, 3), 0, 0.02445, 0, 0.055, 0.089).rotation.x = -lockersHalfPi;
  for (let a = 0; a < 5; a++) {
    const f = a * 0.009 - 0.019,
      u = kit.range(-0.068, -0.052);
    rod(t, "paper", 11896908, [f, 0.011, u], [f, 0.011, -0.044], 0.004, 7);
  }
  const e = lockersAddGroup(t, 0, 0.001, -0.046);
  e.rotation.x = 0.417;
  box(e, "paper", 12300179, 0, 0, -0.009, 0.055, 0.002, 0.018);
  function c(a, f, u, l) {
    const p = lockersAddGroup(a, f, 0.0043, u, l),
      d = kit.range(0.019, 0.032);
    rod(p, "paper", 11890994, [0, 0, 0], [0.015, 0, 0], 0.0042, 6);
    rod(p, "paper", 13024935, [0.015, 0, 0], [d, 0, 0], 0.0043, 6);
    rod(p, "matte", 3683376, [d, 0, 0], [d + 0.004, 0.0012, 0], 0.0047, 6);
  }
  c(south, -1.197, -0.056, -0.59);
  c(west, 0.177, 0.153, 0.693);
  for (const [a, f, u] of [
    [-2.67, -22.805, 4],
    [-0.059, -18.747, 6],
    [3.327, -20.47, 7],
  ])
    for (let l = 0; l < u; l++)
      c(parentGroup, a + kit.range(-0.154, 0.128), f + kit.range(-0.123, 0.116), kit.range(0, lockersTau));
}
function buildWestBenchCloth(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, -0.422, 0, -0.013),
    fabricMat = kit.kit.mat("fabric", 5531505, {
      side: 2,
    }),
    m = (c, a) => {
      const f = 2 * c - 1,
        u = 2 * a - 1,
        l = sin(21 * c - 6 * a) + 0.67 * sin(34 * c + 5 * a),
        p = 0.061 + 0.022 * l + 0.009 * cos(16 * a - 13 * c) + 0.021 * sin(14 * a + 11 * c),
        d = (1 - f ** 6) * (1 - u ** 8);
      return [
        0.198 * f + 0.025 * sin(4 * a + c * 6) + 0.006 * sin(a * 13),
        0.001 + max(0.013, p) * d,
        0.166 * u + 0.012 * l + 0.025 * sin(6 * c - 2.5 * a),
        0.73 + 0.13 * l,
      ];
    };
  addGridMesh(root, fabricMat, 24, 17, m, (c, a) => [c * 0.553, a * 0.431]);
  const b = Array.from(
    {
      length: 18,
    },
    (c, a) => m(0.5, a / 17).slice(0, 3),
  );
  kit.tube(root, "iron", 13022363, b, 0.0034, 23, 5);
  const i = Array.from(
    {
      length: 13,
    },
    (c, a) => {
      const f = (lockersTau * a) / 12;
      return [0.017 + 0.068 * sin(f), 0.047 + 0.026 * cos(f), -0.119 + 0.043 * cos(f)];
    },
  );
  kit.tube(root, "fabric", 4410194, i.slice(0, -1), 0.012, 19, 6, true);
  const [s, t, e] = b[4];
  kit.box(root, "metal", paleBrassColor, s, t + 0.002, e, 0.014, 0.006, 0.02, -0.26);
  for (const c of [-1, 1]) {
    const a = (f, u) => {
      const l = lockersTau * f,
        p = max(0, u - 0.563),
        d = min(1, p * 14),
        g = 0.058 - 0.021 * u + 0.003 * sin(4 * l + u * 17),
        h = c > 0 ? 0.168 - 0.242 * u * u : -0.165 - 0.06 * sin(5 * u),
        w = c > 0 ? -0.133 + 0.227 * u : -0.113 + 0.588 * min(0.562, u) + 0.016 * d + 0.004 * sin(18 * u),
        y = c > 0 ? 0.049 + 0.031 * sin(u * PI) + 0.028 * u : 0.046 - 0.657 * p,
        k = 0.017 * sin(l) * (1 + 0.18 * sin(12 * u));
      return [h + g * cos(l), y + k * (1 - d), w + k * d, 0.86 + 0.13 * sin(u * 27 + l * 5)];
    };
    addGridMesh(root, fabricMat, 13, 16, a, (f, u) => [f * 0.33, u * 0.661]);
    for (const f of [0.203, 0.304]) {
      const u = Array.from(
        {
          length: 17,
        },
        (l, p) => a(f, p / 16).slice(0, 3),
      );
      kit.tube(root, "fabric", 12696484, u, 0.004, 20, 5);
    }
    kit.tube(
      root,
      "fabric",
      3753549,
      Array.from(
        {
          length: 13,
        },
        (f, u) => a(u / 13, 1).slice(0, 3),
      ),
      0.006,
      16,
      5,
      true,
    );
  }
}
function buildSouthBenchRags(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, 1.173, 0, -0.015),
    x = kit.rags(12634058),
    m = (b, i, s) => {
      const t = (i - 0.5) * 0.216 + b * (0.097 + 0.024 * s) + 0.021 * sin(10 * s + i * 5) + 0.011 * s,
        e = sin(17 * i + s * 7) + 0.4 * sin(11 * s + 23 * i),
        c = 0.003 + 0.031 * max(0, 1 - (i * 2 - 1) ** 6) * (0.54 + e * 0.31 + 0.19 * sin(11 * s)),
        a = -0.151 + 0.688 * s + 0.02 * sin(i * 6 + s * 5),
        f = max(0, a - 0.183),
        u = min(lockersHalfPi, f / 0.047),
        l = 0.047 * (1 - cos(u)) + max(0, f - 0.047 * lockersHalfPi);
      return [
        t,
        c - l + (b > 0 ? 0.004 : 0),
        min(0.183, a) + 0.047 * sin(u) + 0.017 * e * min(1, 3 * f),
        0.78 + 0.21 * e - 0.24 * s,
      ];
    };
  for (const b of [-1, 1]) {
    addGridMesh(root, x, 15, 23, (c, a) => m(b, c, a), atlasCellUv(3, 2));
    kit.tube(
      root,
      "fabric",
      5727334,
      Array.from(
        {
          length: 24,
        },
        (c, a) => m(b, b > 0 ? 1 : 0, a / 23).slice(0, 3),
      ),
      0.0034,
      24,
      5,
    );
    const i = (c, a) => {
      const [f, u, l, p] = m(b, 0.181 + 0.611 * c, 0.042 + 0.18 * a);
      return [f, u + 0.006, l - 0.023 * a * abs(2 * c - 1), p];
    };
    addGridMesh(root, kit.rags(10266791), 6, 5, i, (c, a) => atlasCellUv(3, 2)(c * 0.43, a * 0.36 + 0.29));
    const [s, t, e] = i(0.13, 0.21);
    kit.rod(root, "metal", paleBrassColor, [s, t - 0.005, e], [s, t + 0.002, e], 0.005, 6);
  }
}
function buildHangingStrap(kit, parentGroup) {
  const root = lockersAddGroup(parentGroup, 3.456, 1.482, -17.9, PI),
    x = (b) => [1.293 * (b - 0.5), -0.327 * b * (1 - b) + 0.106 * b, 0.031 + 0.016 * sin(PI * b)];
  kit.tube(
    root,
    "fabric",
    9800050,
    Array.from(
      {
        length: 8,
      },
      (b, i) => x(i / 7),
    ),
    0.0032,
    14,
    6,
  );
  for (const b of [0, 1]) {
    const [i, s, t] = x(b);
    kit.rod(root, "rust", sandColor, [i, s, 0], [i, s, t + 0.014], 0.0043, 6);
    kit.rod(root, "iron", 9207146, [i, s, t + 0.014], [i, s, t + 0.017], 0.008, 7);
  }
  for (const [b, i, s] of [
    [0.096, 2, -0.114],
    [0.282, 4, 0.063],
    [0.52, -1, -0.143],
    [0.72, 3, 0.134],
    [0.876, 5, -0.129],
  ]) {
    const t = lockersAddGroup(root, ...x(b));
    t.rotation.z = s;
    const e = 0.179,
      c = i === -1 ? 0.026 : 0.135,
      a = (u, l) => [(u - 0.5) * e, 0.007 - l * c, 0.001 + 0.013 * l * l + 0.013 * l * l * sin(u * 5)];
    addGridMesh(
      t,
      kit.kit.mat("paper", 13484195, {
        side: 2,
      }),
      5,
      6,
      a,
      (u, l) => [u * e, c * l],
    );
    if (i !== -1)
      addGridMesh(
        t,
        kit.photograph,
        5,
        6,
        (u, l) => {
          const [p, d, g] = a(0.049 + 0.902 * u, 0.061 + 0.839 * l);
          return [p, d, g + 0.0017];
        },
        atlasCellUv(i, 3, 2),
      );
    const f = i === -1 ? [-0.046, 0.048] : [0];
    for (const u of f) {
      for (const l of [-1, 1])
        kit.box(t, "wood", 11768946, u, 0.008, l * 0.006, 0.011, 0.045, 0.009).rotation.x = 0.142 * l;
      kit.rod(t, "iron", 7825491, [u - 0.008, 0.005, 0], [u + 0.008, 0.005, 0], 0.0045, 6);
    }
  }
  const m = lockersAddGroup(root, 0.073, -0.427, 55e-5);
  m.rotation.z = -0.131;
  addGridMesh(
    m,
    kit.print,
    6,
    9,
    (b, i) => [0.187 * (b - 0.5), 0.26 * (0.5 - i), 0.023 * i ** 4 * (1 + 0.521 * sin(5 * b))],
    atlasCellUv(4, 3),
  );
  for (const b of [-1, 1])
    kit.box(m, "fabric", 11440740, b * 0.074, 0.116, 0.001, 0.079, 0.023, 0.002).rotation.z = -0.618 * b;
}
function buildLockerRoom(parentGroup, ctx) {
  const kit = createLockerKit(ctx);
  placeLockerBanks(kit, parentGroup);
  buildCeilingPipesAndLights(kit, parentGroup);
  placeFallenLockerDoor(kit, parentGroup);
  const x = placeBenches(kit, parentGroup);
  dressBenches(kit, parentGroup, x);
  buildValuablesDoors(kit, parentGroup);
  buildCorkBoard(kit, parentGroup);
  addWallPosters(kit, parentGroup);
  buildPortableRadio(kit, x.seat);
  scatterLitterDecals(kit, parentGroup);
  scatterFloorDebris(kit, parentGroup);
  buildTableWithItems(kit, parentGroup, x);
  scatterPlasterFlakes(kit, parentGroup);
  scatterBenchPapers(kit, parentGroup, x);
  buildWestBenchCloth(kit, x.west);
  buildSouthBenchRags(kit, x.south);
  buildHangingStrap(kit, parentGroup);
}
const pi = Math.PI,
  filtrationHalfPi = pi * 0.5,
  filtrationTau = 2 * pi,
  makeVec3 = (posX, posY, posZ) => new Vector3(posX, posY, posZ),
  unitY = makeVec3(0, 1, 0),
  unitZ = makeVec3(0, 0, 1),
  tanColor = 13876898,
  darkGreyColor = 3683888,
  nearBlackColor = 2433822,
  goldColor = 12818522,
  mintColor = 10141105,
  paleGreenColor = 12240811,
  warmGreyColor = 11905943,
  warningRedColor = 13193009,
  greenGreyColor = 6452590,
  filtrationAtlasRects = {
    dial: [1088, 0, 224, 224],
    cracked: [1312, 0, 224, 224],
    plate1: [1088, 224, 448, 128],
    plate2: [1088, 352, 448, 128],
    amps: [1088, 480, 224, 128],
    volts: [1312, 480, 224, 128],
    intake: [1088, 608, 224, 53],
    return: [1312, 608, 224, 53],
    air: [1088, 661, 224, 53],
    purge: [1312, 661, 224, 53],
    pump1: [1088, 714, 224, 53],
    pump2: [1312, 714, 224, 53],
    plan: [0, 768, 568, 424],
    log: [568, 768, 269, 424],
    danger: [837, 768, 286, 180],
    filters: [837, 948, 286, 70],
    pump: [837, 1018, 286, 74],
    motors: [837, 1092, 286, 100],
    closed: [1123, 768, 413, 424],
  };
function filtrationAddGroup(parentGroup, posX, posY, posZ, rotationY = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.y = rotationY;
  parentGroup.add(group);
  return group;
}
function filtrationAddMesh(parentGroup, geometry, material, posX = 0, posY = 0, posZ = 0) {
  const i = new Mesh(geometry, material);
  i.position.set(posX, posY, posZ);
  parentGroup.add(i);
  return i;
}
function filtrationScaleUvs(geometry, uScale, vScale, uOffset = 0, vOffset = 0) {
  const b = geometry.attributes.uv;
  for (let i = 0; i < b.count; i++) b.setXY(i, uOffset + b.getX(i) * uScale, vOffset + b.getY(i) * vScale);
  return geometry;
}
function buildIndexedGeometry(positions, uvs, indices, normals, m) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  if (normals) geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  else geometry.computeVertexNormals();
  return geometry;
}
function buildFilletedPipeGeometry(points, radius, maxFillet, sides) {
  const m = points.map((f) => makeVec3(...f)),
    b = [m[0]];
  for (let f = 1; f < m.length - 1; f++) {
    const u = m[f],
      l = m[f - 1].clone().sub(u),
      p = m[f + 1].clone().sub(u),
      d = Math.min(maxFillet, l.length() * 0.483, p.length() * 0.483),
      g = u.clone().addScaledVector(l.normalize(), d),
      h = u.clone().addScaledVector(p.normalize(), d),
      w = radius < 0.034 ? 3 : 5;
    for (let y = 0; y <= w; y++) {
      const k = y / w;
      b.push(
        g
          .clone()
          .multiplyScalar((1 - k) ** 2)
          .addScaledVector(u, 2 * k * (1 - k))
          .addScaledVector(h, k * k),
      );
    }
  }
  b.push(m.at(-1));
  const positions = [],
    uvs = [],
    normals = [],
    indices = [];
  let c,
    a = 0;
  for (let f = 0; f < b.length; f++) {
    const u = b[f],
      l = b[f + 1],
      p = b[f - 1],
      d = makeVec3(0, 0, 0);
    if (p) {
      a += p.distanceTo(u);
      d.add(u.clone().sub(p).normalize());
    }
    if (l) d.add(l.clone().sub(u).normalize());
    d.normalize();
    if (!c) c = Math.abs(d.y) > 0.9 ? unitZ.clone() : unitY.clone();
    c.addScaledVector(d, -d.dot(c)).normalize();
    const g = d.clone().cross(c);
    for (let h = 0; h <= sides; h++) {
      const w = (h * filtrationTau) / sides,
        y = c.clone().multiplyScalar(Math.cos(w)).addScaledVector(g, Math.sin(w)),
        k = u.clone().addScaledVector(y, radius),
        z = positions.length / 3;
      positions.push(k.x, k.y, k.z);
      normals.push(y.x, y.y, y.z);
      uvs.push(w * radius, a);
      if (f && h) indices.push(z - sides - 2, z - sides - 1, z - 1, z - sides - 1, z, z - 1);
    }
  }
  return buildIndexedGeometry(positions, uvs, indices, normals);
}
function createFilterKit(ctx) {
  const rand = ctx.rng(174339),
    { mat: mat, box: box, rod: rod } = ctx,
    tank = mat("filterVessel", 16777215, {
      map: "/art/filtration.webp",
      normalMap: "/surface/iron-n.webp",
      roughness: 0.58,
      metalness: 0.19,
      bump: 0.89,
    }),
    i = mat("filterPlate", 16777215, {
      map: "/art/filtration.webp",
      roughness: 0.53,
      metalness: 0.1,
    });
  function s(h) {
    h.userData.uvOffset = [rand(), rand()];
    return h;
  }
  function slab(h, w, y, k, z, M, j, A, T, X = 0) {
    return s(box(h, w, y, k, z, M, j, A, T, X));
  }
  function pipe(h, w, y, k = warmGreyColor, z = "iron", M = y * 2.35, j = y > 0.082 ? 12 : 8) {
    return s(filtrationAddMesh(h, buildFilletedPipeGeometry(w, y, M, j), mat(z, k)));
  }
  function ring(h, w, y, k, z, M, j = warmGreyColor, A = "iron", T = 20, X = 5) {
    const Y = new TorusGeometry(z, M, X, T);
    return s(
      filtrationAddMesh(h, filtrationScaleUvs(Y, filtrationTau * z, filtrationTau * M), mat(A, j), w, y, k),
    );
  }
  function turn(h, w, y, k, z, M, j = "iron", A = 24, T = "y") {
    const X = new LatheGeometry(
      z.map((Q) => new Vector2(...Q)),
      A,
    );
    X.normalizeNormals();
    const { uv: Y } = X.attributes,
      R = z.length,
      f0 = Math.max(...z.map((Q) => Q[0])),
      X0 = [0];
    for (let Q = 1; Q < R; Q++) X0[Q] = X0[Q - 1] + Math.hypot(z[Q][0] - z[Q - 1][0], z[Q][1] - z[Q - 1][1]);
    for (let Q = 0; Q < Y.count; Q++) Y.setXY(Q, Y.getX(Q) * filtrationTau * f0, X0[Q % R]);
    const M0 = s(filtrationAddMesh(h, X, mat(j, M), w, y, k));
    if (T === "z") M0.rotation.x = filtrationHalfPi;
    if (T === "x") M0.rotation.z = -filtrationHalfPi;
    return M0;
  }
  function printPlate(h, w, y, k, z, M, j, A = 0) {
    const [T, X, Y, R] = filtrationAtlasRects[w],
      X0 =
        w === "dial" || w === "cracked" ? new CircleGeometry(M / 2, 24) : new PlaneGeometry(M, j, A ? 8 : 1);
    if (A) {
      const Q = X0.attributes.position;
      for (let Z0 = 0; Z0 < Q.count; Z0++) Q.setZ(Z0, Math.sqrt(A * A - Q.getX(Z0) ** 2) - A);
      X0.computeVertexNormals();
    }
    filtrationScaleUvs(X0, (Y - 4) / 1536, (R - 4) / 1192, (T + 2) / 1536, 1 - (X + R - 2) / 1192);
    const M0 = filtrationAddMesh(h, X0, i, y, k, z);
    M0.userData.noShadow = M0.userData.noBake = true;
    return M0;
  }
  function board(h, w, y, k, z, M, j, A = darkGreyColor) {
    const T = filtrationAddGroup(h, y, k, z);
    slab(T, "iron", A, 0, 0, 0, M + 0.011, j + 0.011, 0.019);
    printPlate(T, w, 0, 0, 0.0105, M, j);
    return T;
  }
  function cover(h, w, y, k, z, M, j, A = "concrete", T = 12167057) {
    const X = slab(h, A, T, w, y, k, z, M, j);
    X.userData.chart = [0, 1, 2, 4, 5];
    X.userData.density = 16;
    return X;
  }
  function wheel(h, w, y, k, z = 0.14, M = warningRedColor) {
    const j = filtrationAddGroup(h, w, y, k);
    ring(j, 0, 0, 0, z, 0.088 * z, M, "iron", 18, 5);
    for (let A = 0; A < 5; A++) {
      const T = (filtrationTau * A) / 5 + 0.31;
      rod(j, "iron", M, [0, 0, -0.12 * z], [Math.cos(T) * z, Math.sin(T) * z, 0], 0.062 * z, 5);
    }
    rod(j, "iron", M, [0, 0, -z * 0.19], [0, 0, z * 0.09], z * 0.202, 10);
    rod(j, "metal", goldColor, [0, 0, z * 0.07], [0, 0, z * 0.18], z * 0.134, 6);
    return j;
  }
  function dial(h, w, y, k, z = 0.125, M = false, j = -2.21) {
    const A = filtrationAddGroup(h, w, y, k);
    A.scale.setScalar(z / 0.125);
    rod(A, "iron", darkGreyColor, [0, 0, -0.082], [0, 0, -0.001], 0.124, 24);
    ring(A, 0, 0, 0, 0.119, 0.009, goldColor, "metal", 24);
    ring(A, 0, 0, -0.069, 0.124, 0.006, tanColor, "rust", 20);
    printPlate(A, M ? "cracked" : "dial", 0, 0, 0.001, 0.232, 0.232);
    const T = filtrationAddGroup(A, 0, 0, 0.004);
    T.rotation.z = -j;
    box(T, "matte", nearBlackColor, 0, 0.031, 0, 0.0048, 0.125, 0.003);
    rod(A, "metal", goldColor, [0, 0, 0.003], [0, 0, 0.01], 0.011, 9);
    rod(A, "metal", darkGreyColor, [0, 0, 0.009], [0, 0, 0.014], 0.005, 6);
    return A;
  }
  function joint(h, w, y, k, z, M = "y", j = 0) {
    const A = filtrationAddGroup(h, w, y, k);
    if (M === "z") A.rotation.x = filtrationHalfPi;
    if (M === "x") A.rotation.z = -filtrationHalfPi;
    const T = 0.267 * z;
    turn(
      A,
      0,
      0,
      0,
      [
        [0.95 * z, -T],
        [1.41 * z, -T],
        [1.46 * z, -T * 0.79],
        [1.46 * z, T * 0.79],
        [1.41 * z, T],
        [0.95 * z, T],
      ],
      tanColor,
      "rust",
      12,
    );
    if (j)
      for (let X = 0; X < j; X++) {
        const Y = (filtrationTau * (X + 0.36)) / j,
          R = 1.214 * z * Math.sin(Y),
          f0 = 1.214 * z * Math.cos(Y);
        rod(A, "iron", warmGreyColor, [R, -1.47 * T, f0], [R, 1.47 * T, f0], 0.113 * z, 6);
      }
  }
  return {
    ...ctx,
    tank: tank,
    random: rand,
    slab: slab,
    pipe: pipe,
    ring: ring,
    turn: turn,
    print: printPlate,
    board: board,
    cover: cover,
    wheel: wheel,
    dial: dial,
    joint: joint,
  };
}
const vesselRadius = 0.852,
  vesselFloorY = 0.514,
  vesselCeilingY = 2.382,
  vesselMidY = 1.265,
  vesselBulgeHalfHeight = 0.318;
function buildTankShell(parentGroup, kit, tankIndex) {
  const positions = [],
    uvs = [],
    normals = [],
    indices = [];
  function s(e, c, a, f, u) {
    const l = positions.length / 3;
    for (let p = 0; p <= a; p++) {
      const d = e + ((c - e) * p) / a,
        g = Math.sin(d),
        h = Math.cos(d),
        w = Math.sqrt(
          Math.max(0, vesselBulgeHalfHeight * vesselBulgeHalfHeight - g * g * vesselRadius * vesselRadius),
        );
      for (const k of [f ?? vesselMidY + w, u ?? vesselMidY - w]) {
        positions.push(g * vesselRadius, k, h * vesselRadius);
        normals.push(g, 0, h);
        uvs.push(
          (3 + 1082 * (0.5 + d / filtrationTau)) / 1536,
          1 - (tankIndex * 384 + 3 + (378 * (vesselCeilingY - k)) / (vesselCeilingY - vesselFloorY)) / 1192,
        );
      }
      const y = l + p * 2;
      if (p) indices.push(y - 2, y, y - 1, y, y + 1, y - 1);
    }
  }
  const t = Math.asin(vesselBulgeHalfHeight / vesselRadius);
  s(-pi, -t, 18, vesselFloorY, vesselCeilingY);
  s(t, pi, 18, vesselFloorY, vesselCeilingY);
  s(-t, t, 18, vesselFloorY, null);
  s(-t, t, 18, null, vesselCeilingY);
  filtrationAddMesh(parentGroup, buildIndexedGeometry(positions, uvs, indices, normals), kit.tank);
}
function buildTankHead(parentGroup, kit, isFirst) {
  const { turn: turn, rod: rod, ring: ring, slab: slab, wheel: wheel, pipe: pipe } = kit,
    e = filtrationAddGroup(parentGroup, 0, vesselMidY, 0);
  turn(
    e,
    0,
    0,
    0,
    [
      [0.305, 0.913],
      [0.305, 0.55],
      [0.383, 0.55],
      [0.383, 0.806],
      [0.417, 0.815],
      [0.417, 0.88],
      [0.403, 0.891],
      [0.352, 0.891],
      [0.352, 0.918],
      [0.305, 0.918],
    ],
    warmGreyColor,
    "iron",
    32,
    "z",
  );
  ring(e, 0, 0, 0.915, 0.334, 0.018, darkGreyColor, "matte", 32);
  for (let u = 0; u < 16; u++) {
    const l = ((u + 0.5) * filtrationTau) / 16,
      p = 0.382 * Math.sin(l),
      d = 0.382 * Math.cos(l);
    rod(e, "rust", tanColor, [p, d, 0.871], [p, d, 0.919], 0.021, 6);
  }
  if (isFirst) {
    rod(e, "dirt", 3418145, [0, 0, 0.43], [0, 0, 0.56], 0.308, 26);
    turn(
      e,
      0,
      0,
      0,
      [
        [0.309, 0.896],
        [0.309, 0.562],
      ],
      6444107,
      "rust",
      28,
      "z",
    );
    for (let u = -4; u <= 4; u++) {
      const l = u * 0.052,
        p = Math.sqrt(0.285 ** 2 - l * l);
      rod(e, "iron", 4866097, [l, -p, 0.581], [l, p, 0.581], 0.009, 6);
    }
    for (let u = 0; u < 21; u++) {
      const l = (kit.random() - 0.5) * 0.436,
        p = -Math.sqrt(0.304 ** 2 - l * l) + kit.random() * 0.025,
        d = filtrationAddMesh(
          e,
          new IcosahedronGeometry(0.019 + kit.random() * 0.021),
          kit.mat("dirt", 10057551),
          l,
          p,
          0.71 + kit.random() * 0.18,
        );
      d.scale.z = 0.75 + kit.random();
    }
  }
  for (const u of [-1, 1]) {
    const l = u * 0.125;
    slab(e, "rust", tanColor, 0.401, l, 0.862, 0.135, 0.071, 0.122);
    rod(e, "iron", warmGreyColor, [0.426, l - 0.048, 0.964], [0.426, l + 0.048, 0.964], 0.032, 10);
  }
  const c = filtrationAddGroup(e, 0.426, 0, 0.964, isFirst ? 1.115 : 0),
    a = filtrationAddGroup(c, -0.426, 0, 0);
  turn(
    a,
    0,
    0,
    0,
    [
      [0.001, -0.034],
      [0.354, -0.034],
      [0.371, -0.017],
      [0.371, 0.016],
      [0.355, 0.032],
      [0.314, 0.033],
      [0.311, 0.046],
      [0.264, 0.062],
      [0.193, 0.076],
      [0.001, 0.083],
    ],
    mintColor,
    "iron",
    28,
    "z",
  );
  ring(a, 0, 0, -0.031, 0.312, 0.013, darkGreyColor, "matte", 24);
  for (const u of [-1, 1]) {
    slab(a, "rust", tanColor, 0.352, u * 0.13, 0.004, 0.119, 0.051, 0.056);
    const l = 0.193 * u;
    pipe(
      a,
      [
        [l, -0.087, 0.041],
        [l, -0.087, 0.135],
        [l, 0.087, 0.135],
        [l, 0.087, 0.041],
      ],
      0.013,
      goldColor,
      "iron",
      0.033,
      7,
    );
  }
  const f = slab(a, "iron", warmGreyColor, 0, 0, 0.102, 0.828, 0.061, 0.061);
  f.rotation.z = isFirst ? -0.118 : 0.021;
  rod(a, "metal", goldColor, [0, 0, 0.023], [0, 0, 0.217], 0.024, 9);
  wheel(a, 0, 0, 0.202, 0.151, isFirst ? warmGreyColor : warningRedColor);
}
function buildFilterTank(parentGroup, kit, tankIndex) {
  const {
      slab: slab,
      cover: cover,
      turn: turn,
      ring: ring,
      rod: rod,
      pipe: pipe,
      print: printSheet,
      board: board,
      joint: joint,
      dial: dial,
      wheel: wheel,
    } = kit,
    bodyColor = tankIndex ? paleGreenColor : mintColor;
  cover(parentGroup, 0, 0.079, 0, 1.865, 0.158, 1.842);
  cover(parentGroup, 0, 0.182, 0, 1.783, 0.056, 1.75, "concrete", 9208433);
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.59, 0.208],
      [0.823, 0.208],
      [0.823, 0.242],
      [0.734, 0.25],
      [0.734, 0.414],
      [0.843, 0.504],
      [0.85, 0.573],
      [0.803, 0.577],
    ],
    greenGreyColor,
    "iron",
    32,
  );
  buildTankShell(parentGroup, kit, tankIndex);
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.824, 2.351],
      [0.852, 2.391],
      [0.849, 2.453],
      [0.821, 2.523],
      [0.756, 2.607],
      [0.645, 2.702],
      [0.507, 2.788],
      [0.336, 2.856],
      [0.192, 2.887],
      [0.152, 2.887],
      [0.152, 2.943],
      [0.218, 2.943],
      [0.218, 2.992],
      [0.002, 2.992],
    ],
    bodyColor,
    "iron",
    36,
  );
  for (const h of [0.544, 1.699, 2.381]) {
    const w = h > 2;
    turn(
      parentGroup,
      0,
      h,
      0,
      [
        [0.845, -0.046],
        [0.875, -0.046],
        [0.881, -0.037],
        [0.881, 0.037],
        [0.875, 0.046],
        [0.845, 0.046],
      ],
      w ? tanColor : bodyColor,
      w ? "rust" : "iron",
      36,
    );
    const y = w ? 24 : 16;
    for (let k = 0; k < y; k++) {
      const z = ((k + 0.5) * filtrationTau) / y,
        M = Math.sin(z),
        j = Math.cos(z);
      rod(
        parentGroup,
        "iron",
        k % 4 ? bodyColor : tanColor,
        [M * 0.872, h, j * 0.872],
        [M * 0.903, h, j * 0.903],
        0.016,
        6,
      );
    }
  }
  for (let h = 0; h < 8; h++) {
    const w = ((h + 0.5) * filtrationTau) / 8,
      y = Math.sin(w),
      k = Math.cos(w),
      z = filtrationAddGroup(parentGroup, 0.739 * y, 0.315, 0.739 * k, w);
    slab(z, "rust", tanColor, 0, 0, 0, 0.052, 0.186, 0.101);
    slab(z, "iron", warmGreyColor, 0, -0.079, 0.077, 0.171, 0.035, 0.157);
    rod(z, "rust", tanColor, [0, -0.077, 0.111], [0, -0.027, 0.111], 0.023, 6);
  }
  for (const h of [-1, 1]) {
    const w = ring(parentGroup, 0.553 * h, 2.761, 0, 0.069, 0.021, tanColor, "rust", 13, 5);
    w.rotation.z = h * 0.51;
    joint(parentGroup, h * 0.356, 2.769, 0.221, 0.067, "y", 4);
    pipe(
      parentGroup,
      [
        [h * 0.356, 2.692, 0.221],
        [h * 0.356, 2.906, 0.221],
        [h * 0.025, 2.906, 0.221],
      ],
      0.034,
      goldColor,
      "iron",
      0.061,
    );
  }
  buildTankHead(parentGroup, kit, tankIndex === 0);
  printSheet(
    parentGroup,
    tankIndex ? "plate2" : "plate1",
    0,
    1.827,
    vesselRadius + 0.008,
    0.435,
    0.124,
    vesselRadius,
  );
  for (const h of [-0.192, 0.192])
    for (const w of [1.79, 1.866])
      rod(parentGroup, "metal", goldColor, [h, w, 0.837], [h, w, 0.848], 0.006, 6);
  const p = tankIndex ? 0.614 : -0.612,
    d = 0.944;
  pipe(
    parentGroup,
    [
      [p, 0.154, d],
      [p, 2.21, d],
      [p, 2.21, 0.483],
    ],
    0.075,
    bodyColor,
    "iron",
    0.185,
    12,
  );
  pipe(
    parentGroup,
    [
      [p, 0.758, d],
      [p, 0.758, 0.44],
    ],
    0.065,
    bodyColor,
    "iron",
    0.1,
    10,
  );
  for (const h of [0.491, 0.879, 1.425, 1.964]) joint(parentGroup, p, h, d, 0.075, "y", h > 0.9 ? 6 : 0);
  for (const h of [1.047, 1.643]) {
    turn(
      parentGroup,
      p,
      h,
      d,
      [
        [0.072, -0.108],
        [0.095, -0.088],
        [0.124, -0.031],
        [0.131, 0.017],
        [0.103, 0.081],
        [0.072, 0.104],
      ],
      tanColor,
      "rust",
      14,
    );
    rod(parentGroup, "iron", warmGreyColor, [p, h, d], [p, h, d + 0.168], 0.064, 12);
    rod(parentGroup, "metal", goldColor, [p, h, d + 0.15], [p, h, d + 0.256], 0.022, 8);
    wheel(parentGroup, p, h, d + 0.238, 0.139, h > 1.3 ? warningRedColor : warmGreyColor);
  }
  const g = tankIndex ? 0.171 : 0;
  pipe(
    parentGroup,
    [
      [p, 2.12, d],
      [p, 2.12, d + 0.155],
      [p, 2.265 + g, d + 0.155],
    ],
    0.017,
    goldColor,
    "metal",
    0.039,
  );
  dial(
    parentGroup,
    p,
    2.338 + g,
    d + 0.176,
    tankIndex ? 0.151 : 0.137,
    tankIndex === 0,
    tankIndex ? 0.91 : -2.28,
  );
  board(parentGroup, tankIndex ? "return" : "intake", p, 1.29, d + 0.084, 0.28, 0.066);
  rod(parentGroup, "iron", darkGreyColor, [0, 2.976, 0], [0, 3.124, 0], 0.086, 16);
  joint(parentGroup, 0, 3.072, 0, 0.086, "y", 8);
}
function buildPumpUnit(parentGroup, kit, isFirst) {
  const {
      slab: slab,
      cover: cover,
      turn: turn,
      rod: rod,
      pipe: pipe,
      board: board,
      dial: dial,
      wheel: wheel,
      joint: joint,
    } = kit,
    f = isFirst ? 10193518 : 6851973;
  cover(parentGroup, 0, 0.114, 0, 2.218, 0.228, 1.043);
  slab(parentGroup, "iron", greenGreyColor, 0, 0.236, 0, 2.143, 0.031, 0.91);
  for (const g of [-1, 1]) {
    slab(parentGroup, "rust", tanColor, 0, 0.289, g * 0.259, 2.075, 0.062, 0.107);
    slab(parentGroup, "iron", greenGreyColor, 0, 0.326, g * 0.259, 2.076, 0.023, 0.163);
    for (const h of [-0.926, -0.55, -0.155, 0.288, 0.746, 0.987]) {
      const w = g * 0.281;
      rod(parentGroup, "iron", warmGreyColor, [h, 0.331, w], [h, 0.368, w], 0.029, 6);
      rod(parentGroup, "rust", tanColor, [h, 0.36, w], [h, 0.385, w], 0.016, 6);
    }
    for (const h of [-0.57, -0.186, 0.525]) {
      const w = slab(parentGroup, "iron", f, h, 0.416, g * 0.188, 0.132, 0.231, 0.074);
      w.rotation.x = -g * 0.512;
      slab(parentGroup, "iron", f, h, 0.348, g * 0.252, 0.177, 0.034, 0.148);
    }
  }
  const u = filtrationAddGroup(parentGroup, 0, 0.689, 0);
  turn(
    u,
    0,
    0,
    0,
    [
      [0.001, -0.989],
      [0.201, -0.979],
      [0.258, -0.956],
      [0.28, -0.928],
      [0.281, -0.801],
      [0.303, -0.787],
      [0.306, -0.735],
      [0.279, -0.714],
      [0.279, -0.173],
      [0.296, -0.156],
      [0.296, -0.118],
      [0.246, -0.107],
      [0.148, -0.065],
      [0.119, -0.02],
      [0.081, 0.011],
      [0.055, 0.011],
    ],
    f,
    "iron",
    22,
    "x",
  );
  for (let g = 0; g < 18; g++) {
    const h = (filtrationTau * g) / 18,
      w = filtrationAddGroup(u, 0, 0, 0);
    w.rotation.x = h;
    slab(w, "iron", f, -0.447, 0.292, 0, 0.558, 0.052, 0.025);
  }
  for (let g = -5; g <= 5; g++) {
    const h = g * 0.033,
      w = Math.sqrt(0.2 ** 2 - h * h);
    slab(u, "matte", nearBlackColor, -0.993, h, 0, 0.011, 0.014, 2 * w);
  }
  const l = filtrationAddGroup(u, -0.428, 0.349, -0.015);
  slab(l, "iron", warmGreyColor, 0, 0, 0, 0.304, 0.144, 0.262);
  const p = slab(l, "rust", tanColor, 0, 0.08, 0, 0.323, 0.023, 0.284);
  p.rotation.z = isFirst ? 0.126 : 0;
  for (const g of [-0.121, 0.121])
    for (const h of [-0.097, 0.097]) rod(l, "iron", warmGreyColor, [g, 0.066, h], [g, 0.099, h], 0.011, 6);
  board(u, "pump", -0.452, 0, 0.327, 0.321, 0.079);
  pipe(
    l,
    [
      [0.104, 0.012, 0],
      [0.194, 0.012, -0.218],
      [0.204, -0.406, -0.392],
      [0.264, -0.686, -0.479],
      [-0.145, -0.701, -0.595],
      [-0.186, 0.413, -0.69],
      [-0.186, 1.3, -0.69],
    ],
    0.021,
    darkGreyColor,
    "matte",
    0.078,
  );
  rod(u, "metal", 8221794, [-0.021, 0, 0], [0.421, 0, 0], 0.053, 12);
  for (const g of [0.026, 0.196]) joint(u, g, 0, 0, 0.084, "x", 5);
  rod(u, "matte", nearBlackColor, [0.063, 0, 0], [0.154, 0, 0], 0.089, 12);
  if (!isFirst) {
    const g = filtrationScaleUvs(
        new CylinderGeometry(0.166, 0.166, 0.251, 15, 1, true, -0.56, 4.351),
        0.78,
        0.251,
      ),
      h = filtrationAddMesh(
        u,
        g,
        kit.mat("iron", 12225100, {
          side: 2,
        }),
        0.119,
      );
    h.rotation.z = -filtrationHalfPi;
    for (const w of [0.041, 0.19])
      for (let y = -2; y <= 2; y++)
        slab(u, "matte", nearBlackColor, w, y * 0.035, 0.163 - y * y * 0.004, 0.049, 0.008, 0.006);
  }
  turn(
    u,
    0,
    0,
    0,
    [
      [0.042, 0.239],
      [0.136, 0.239],
      [0.169, 0.307],
      [0.244, 0.328],
      [0.298, 0.354],
      [0.327, 0.405],
      [0.343, 0.511],
      [0.342, 0.568],
      [0.305, 0.65],
      [0.247, 0.704],
      [0.149, 0.734],
      [0.118, 0.791],
      [0.118, 0.852],
    ],
    f,
    "iron",
    27,
    "x",
  );
  for (let g = 0; g < 12; g++) {
    const h = (filtrationTau * g) / 12;
    rod(
      u,
      "rust",
      tanColor,
      [0.608, 0.254 * Math.sin(h), 0.254 * Math.cos(h)],
      [0.708, 0.254 * Math.sin(h), 0.254 * Math.cos(h)],
      0.016,
      6,
    );
  }
  pipe(
    u,
    [
      [0.812, 0, 0],
      [1.013, 0, 0],
      [1.013, -0.688, 0],
    ],
    0.102,
    greenGreyColor,
    "iron",
    0.16,
    12,
  );
  joint(u, 0.819, 0, 0, 0.116, "x", 8);
  const d = 0.185;
  pipe(
    u,
    [
      [0.489, 0.154, d],
      [0.489, 1.162, d],
      [0.489, 1.162, -0.828],
    ],
    0.094,
    f,
    "iron",
    0.172,
    12,
  );
  for (const g of [0.391, 0.702, 0.964]) joint(u, 0.489, g, d, 0.094, "y", 6);
  turn(
    u,
    0.489,
    0.542,
    d,
    [
      [0.09, -0.116],
      [0.121, -0.086],
      [0.15, -0.019],
      [0.141, 0.053],
      [0.123, 0.081],
      [0.087, 0.112],
    ],
    tanColor,
    "rust",
    16,
  );
  rod(u, "iron", warmGreyColor, [0.489, 0.542, d], [0.489, 0.542, 0.433], 0.043, 9);
  wheel(u, 0.489, 0.542, 0.449, 0.163);
  pipe(
    u,
    [
      [0.492, 0.818, 0.189],
      [0.492, 0.818, 0.318],
      [0.202, 0.818, 0.318],
      [0.202, 1.003, 0.318],
    ],
    0.017,
    goldColor,
    "metal",
    0.05,
  );
  dial(u, 0.202, 1.091, 0.366, 0.113, isFirst, isFirst ? -1.814 : -2.287);
  board(parentGroup, isFirst ? "pump2" : "pump1", -0.112, 0.124, 0.534, 0.369, 0.084);
}
function buildExhaustFan(parentGroup, kit) {
  const { slab: slab, rod: rod, turn: turn, ring: ring } = kit;
  slab(parentGroup, "rust", tanColor, 0, 0, 0.026, 2.106, 2.07, 0.05);
  slab(parentGroup, "iron", greenGreyColor, 0, 0, 0.063, 2.039, 2.009, 0.041);
  rod(parentGroup, "dirt", 1579032, [0, 0, 0.084], [0, 0, 0.098], 0.924, 40);
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.884, 0.384],
      [0.884, 0.086],
      [0.94, 0.085],
      [0.942, 0.33],
      [0.963, 0.33],
      [0.963, 0.38],
      [0.884, 0.384],
    ],
    warmGreyColor,
    "iron",
    40,
    "z",
  );
  for (const i of [-1, 1])
    for (const s of [-1, 1]) {
      rod(
        parentGroup,
        "rust",
        tanColor,
        [i * 0.913, s * 0.911, 0.064],
        [i * 0.913, s * 0.911, 0.118],
        0.029,
        6,
      );
      rod(parentGroup, "iron", greenGreyColor, [0, 0, 0.137], [i * 0.61, s * 0.61, 0.137], 0.041, 6);
    }
  for (let i = 0; i < 7; i++) {
    const s = new PlaneGeometry(1, 1, 5, 7),
      { position: t, uv: e } = s.attributes;
    for (let a = 0; a < t.count; a++) {
      const f = e.getX(a),
        u = e.getY(a),
        l = f - 0.5,
        p = i === 2 ? u * 0.67 : u,
        d = (i * filtrationTau) / 7 - 0.347 * p + l * (0.61 - 0.23 * p),
        g = 0.134 + p * (0.705 - 0.151 * l * l),
        h = i === 2 ? 0.154 * Math.max(0, u - 0.56) : 0;
      t.setXYZ(a, g * Math.cos(d), g * Math.sin(d), 0.239 + l * (0.091 + p * 0.083) - h);
    }
    s.computeVertexNormals();
    const c = filtrationAddMesh(
      parentGroup,
      filtrationScaleUvs(s, 0.355, 0.78),
      kit.mat("iron", i === 2 ? tanColor : 8616552, {
        side: 2,
      }),
    );
    c.userData.uvOffset = [kit.random(), kit.random()];
  }
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.183, 0.119],
      [0.199, 0.204],
      [0.193, 0.298],
      [0.152, 0.339],
      [0.076, 0.351],
      [0.004, 0.356],
    ],
    greenGreyColor,
    "iron",
    22,
    "z",
  );
  rod(parentGroup, "metal", goldColor, [0, 0, 0.351], [0, 0, 0.407], 0.053, 6);
  for (let i = 0; i < 14; i++) {
    const s = (filtrationTau * i) / 14;
    if (!(i === 9 || i === 10))
      rod(
        parentGroup,
        "iron",
        darkGreyColor,
        [0.11 * Math.cos(s), 0.11 * Math.sin(s), 0.432],
        [0.941 * Math.cos(s), 0.941 * Math.sin(s), 0.38],
        0.012,
        5,
      );
  }
  for (let i = 0; i < 9; i++) {
    const s = 0.126 + 0.099 * i;
    if (i < 2 || i === 8)
      ring(parentGroup, 0, 0, 0.435 - 0.055 * s, s, i === 8 ? 0.022 : 0.012, tanColor, "rust", 36, 5);
    else {
      const t = 0.49 + i * 0.035,
        e = new TorusGeometry(s, 0.0085, 4, 36, filtrationTau - t),
        c = filtrationAddMesh(
          parentGroup,
          filtrationScaleUvs(e, filtrationTau * s, 0.055),
          kit.mat("iron", darkGreyColor),
          0,
          0,
          0.435 - 0.055 * s,
        );
      c.rotation.z = 4.49 + i * 0.027;
    }
  }
}
function buildMainManifold(parentGroup, kit) {
  const {
      rod: rod,
      slab: slab,
      pipe: pipe,
      joint: joint,
      turn: turn,
      dial: dial,
      wheel: wheel,
      board: board,
    } = kit,
    c = filtrationAddGroup(parentGroup, 0, 0, -31.49);
  buildExhaustFan(filtrationAddGroup(c, 3.257, 2.627, 0), kit);
  for (const [a, f] of [0.391, 0.813, 1.246].entries()) {
    const u = [greenGreyColor, warmGreyColor, paleGreenColor][a],
      l = -1.945 + a * 0.321,
      p = 0.226 + a * 0.097;
    pipe(
      c,
      [
        [l, 0.009, p],
        [l, f, p],
        [4.889 - a * 0.059, f, p],
        [4.889 - a * 0.059, f, 0.001],
      ],
      0.091,
      u,
      "iron",
      0.212,
      12,
    );
    for (const d of [l + 0.32, 0.987, 2.473, 4.201]) joint(c, d, f, p, 0.091, "x", a === 1 ? 6 : 0);
    for (const d of [-0.677, 1.519, 3.31]) {
      turn(
        c,
        d,
        f,
        p,
        [
          [0.085, -0.122],
          [0.109, -0.086],
          [0.129, -0.01],
          [0.125, 0.05],
          [0.095, 0.12],
        ],
        tanColor,
        "rust",
        12,
        "x",
      );
      rod(c, "iron", greenGreyColor, [d, f, p], [d, f, p + 0.155], 0.059, 8);
      rod(c, "metal", goldColor, [d, f, p + 0.141], [d, f, p + 0.24], 0.021, 7);
      if (a !== 0 || d < 2) wheel(c, d, f, p + 0.243, 0.139, a === 1 ? warmGreyColor : warningRedColor);
    }
    board(c, ["purge", "intake", "return"][a], 0.266, f, p + 0.092, 0.342, 0.081);
  }
  for (const a of [-1.188, 0.876, 2.573, 4.038]) {
    slab(c, "rust", tanColor, a, 0.848, 0.065, 0.09, 1.439, 0.128);
    for (const f of [0.387, 0.813, 1.249]) {
      slab(c, "iron", darkGreyColor, a, f - 0.097, 0.233, 0.08, 0.046, 0.45);
      slab(c, "iron", warmGreyColor, a, f, 0.029, 0.253, 0.061, 0.055);
    }
  }
  for (const [a, f] of [-0.942, -0.268, 0.376].entries()) {
    const u = 1.926 + 0.155 * (a === 1);
    pipe(
      c,
      [
        [f, 1.257, 0.408],
        [f, 1.52, 0.403],
        [f, 1.52, 0.175],
        [f, u, 0.175],
      ],
      0.023,
      goldColor,
      "metal",
      0.083,
    );
    dial(c, f, u, 0.217, a === 1 ? 0.222 : 0.154, a === 2, a === 2 ? 1.27 : -2.251);
    board(c, ["intake", "air", "return"][a], f, 1.627, 0.199, 0.232, 0.054);
  }
  slab(c, "wood", 6574912, -0.278, 1.923, 0.053, 2.126, 0.872, 0.106);
  slab(c, "iron", 5529690, -0.278, 1.923, 0.121, 2.066, 0.797, 0.043);
  board(c, "filters", -0.278, 2.417, 0.047, 0.916, 0.196);
  kit.block(1.47, -31.139, 7.221, 0.742);
}
function buildOverheadPipework(parentGroup, kit) {
  const { slab: slab, rod: rod, pipe: pipe, ring: ring, joint: joint, wheel: wheel, board: board } = kit,
    e = -26.173;
  for (const c of [-0.806, 1.256]) {
    rod(parentGroup, "iron", greenGreyColor, [c, 3.073, e], [c, 3.432, e], 0.091, 16);
    joint(parentGroup, c, 3.29, e, 0.093, "y", 8);
  }
  pipe(
    parentGroup,
    [
      [-2.116, 0.016, -25.03],
      [-2.116, 3.412, -25.03],
      [-2.116, 3.412, e],
      [4.993, 3.412, e],
      [4.993, 3.412, -30.87],
      [4.993, 0.076, -30.87],
    ],
    0.113,
    greenGreyColor,
    "iron",
    0.31,
    14,
  );
  pipe(
    parentGroup,
    [
      [-2.37, 0.102, -24.94],
      [-2.37, 3.65, -24.94],
      [4.656, 3.65, -24.94],
      [4.656, 3.65, -31.214],
      [4.656, 1.246, -31.214],
    ],
    0.094,
    tanColor,
    "rust",
    0.265,
    12,
  );
  pipe(
    parentGroup,
    [
      [-1.42, 0.156, -27.083],
      [-1.42, 0.27, -27.179],
      [2.277, 0.27, -27.179],
      [2.28, 0.27, -26.91],
      [2.28, 0.013, -26.91],
    ],
    0.082,
    paleGreenColor,
    "iron",
    0.119,
    12,
  );
  for (const c of [-1.561, -0.274, 0.669, 1.782, 3.135, 4.075]) {
    joint(parentGroup, c, 3.412, e, 0.113, "x", c === 3.135 ? 8 : 0);
    if (c < 2) joint(parentGroup, c, 0.27, -27.179, 0.082, "x", 6);
  }
  for (const c of [-27.239, -28.844, -29.876]) {
    joint(parentGroup, 4.993, 3.412, c, 0.113, "z", 6);
    joint(parentGroup, 4.656, 3.65, c, 0.094, "z");
    slab(parentGroup, "rust", tanColor, 4.901, 3.191, c, 1.172, 0.057, 0.12);
    slab(parentGroup, "iron", warmGreyColor, 5.455, 3.194, c, 0.074, 0.429, 0.229);
    rod(parentGroup, "iron", greenGreyColor, [4.394, 3.16, c], [4.394, 4.048, c], 0.017, 6);
    for (const a of [4.656, 4.993])
      rod(parentGroup, "iron", greenGreyColor, [a, 3.191, c], [a, 3.623, c], 0.026, 7);
  }
  for (const c of [-1.836, 0.213, 2.104, 3.766]) {
    slab(parentGroup, "iron", warmGreyColor, c, 3.209, -25.674, 0.109, 0.064, 1.728);
    for (const f of [-26.472, -24.849]) {
      rod(parentGroup, "rust", tanColor, [c, 3.141, f], [c, 4.05, f], 0.016, 6);
      slab(parentGroup, "iron", warmGreyColor, c, 4.023, f, 0.182, 0.047, 0.193);
    }
    slab(parentGroup, "rust", tanColor, c, 3.266, e, 0.116, 0.085, 0.134);
    slab(parentGroup, "rust", tanColor, c, 3.386, -24.94, 0.104, 0.291, 0.123);
    const a = ring(parentGroup, c, 3.412, e, 0.119, 0.017, tanColor, "rust", 16, 5);
    a.rotation.y = filtrationHalfPi;
  }
  for (const [c, a, f] of [
    [-2.116, 1.207, -25.03],
    [-2.37, 2.158, -24.94],
  ]) {
    joint(parentGroup, c, a - 0.131, f, 0.116, "y", 6);
    joint(parentGroup, c, a + 0.131, f, 0.116, "y", 6);
    rod(parentGroup, "iron", darkGreyColor, [c, a, f], [c, a, f - 0.191], 0.067, 10);
    wheel(parentGroup, c, a, f - 0.22, 0.127, warningRedColor);
  }
  for (const c of [-1, 1]) {
    const a = e + c * 0.237;
    pipe(
      parentGroup,
      [
        [1.933, 0.333, a],
        [2.313, 0.333, a],
        [2.313, 2.771, a],
        [2.204, 2.903, a],
        [1.983, 2.903, a],
        [1.924, 2.634, a],
      ],
      0.022,
      warmGreyColor,
      "iron",
      0.113,
    );
    for (const f of [1.223, 2.145])
      rod(parentGroup, "rust", tanColor, [2.016, f, a], [2.327, f, a], 0.016, 6);
  }
  for (let c = 0; c < 9; c++) {
    const a = 0.381 + c * 0.275;
    if (c !== 2)
      rod(
        parentGroup,
        "iron",
        c % 3 ? warmGreyColor : tanColor,
        [2.316, a, e - 0.255],
        [2.316, a, e + 0.255],
        0.018,
        8,
      );
  }
  for (const [c, a] of [-26.577, -29.378].entries()) {
    slab(parentGroup, "rust", tanColor, 5.485, 1.851, a + 0.489, 0.03, 0.398, 0.378);
    joint(parentGroup, 5.343, 1.851, a + 0.489, 0.097, "x", 8);
    slab(parentGroup, "iron", warmGreyColor, 5.416, 2.386, a - 0.614, 0.151, 0.426, 0.291);
    slab(parentGroup, "rust", tanColor, 5.329, 2.386, a - 0.614, 0.029, 0.451, 0.306);
    pipe(
      parentGroup,
      [
        [5.392, 2.489, a - 0.614],
        [5.392, 3.018, a - 0.614],
        [5.392, 3.018, -31.488],
      ],
      0.027,
      darkGreyColor,
      "matte",
      0.102,
    );
    const u = board(parentGroup, c ? "pump2" : "pump1", 5.303, 2.441, a - 0.614, 0.264, 0.063);
    u.rotation.y = -filtrationHalfPi;
  }
  for (const c of [2.591, 2.968])
    slab(parentGroup, "iron", greenGreyColor, c, 3.757, -28.08, 0.036, 0.087, 6.724);
  for (let c = 0; c < 21; c++) {
    const a = -24.848 - c * 0.322;
    slab(parentGroup, "rust", tanColor, 2.78, 3.747, a, 0.391, 0.024, 0.048);
    if (c % 5 === 0)
      for (const f of [2.547, 3.014])
        rod(parentGroup, "iron", warmGreyColor, [f, 3.706, a], [f, 4.049, a], 0.012, 6);
  }
  for (let c = 0; c < 4; c++) {
    const a = 2.667 + c * 0.064;
    pipe(
      parentGroup,
      [
        [a, 3.808, -24.703],
        [a, 3.817, -31.486],
      ],
      0.026,
      c === 1 ? tanColor : darkGreyColor,
      "matte",
    );
  }
  for (let c = 0; c < 3; c++) {
    const a = c * 0.023;
    pipe(
      parentGroup,
      [
        [2.668 + a, 3.798, -25.648],
        [2.311, 3.784, -26.159],
        [2.22, 3.522, -26.831],
        [2.238, 3.096 - a * 5, -27.683],
        [2.37, 3.021 - a * 6, -28.354],
        [2.511 + a, 3.465, -29.289],
        [2.642, 3.808, -29.89],
      ],
      0.013,
      darkGreyColor,
      "matte",
      0.343,
      6,
    );
  }
}
function buildControlPanel(parentGroup, kit) {
  const { slab: slab, rod: rod, board: board, print: printSheet, pipe: pipe, ring: ring } = kit,
    panelGroup = filtrationAddGroup(parentGroup, -2.83, 0, -31.487),
    panelWidth = 1.243,
    panelHeight = 1.633;
  slab(panelGroup, "rust", tanColor, 0, 1.367, 0.184, panelWidth, panelHeight, 0.352);
  slab(panelGroup, "iron", greenGreyColor, 0, 1.378, 0.37, panelWidth - 0.034, panelHeight - 0.055, 0.039);
  for (const u of [-1, 1]) {
    slab(panelGroup, "iron", warmGreyColor, 0.59 * u, 1.369, 0.396, 0.041, panelHeight - 0.038, 0.028);
    slab(panelGroup, "iron", warmGreyColor, 0, 1.368 + 0.785 * u, 0.398, panelWidth - 0.039, 0.041, 0.028);
  }
  for (const [u, l] of [-0.367, -0.112, 0.144, 0.399].entries()) {
    slab(panelGroup, "matte", darkGreyColor, l, 1.833, 0.419, 0.233, 0.176, 0.052);
    printSheet(panelGroup, u % 2 ? "amps" : "volts", l, 1.832, 0.447, 0.21, 0.128);
    for (const [p, d] of [1.519, 1.315].entries()) {
      rod(panelGroup, "rust", tanColor, [l, d, 0.392], [l, d, 0.431], 0.082, 14);
      rod(panelGroup, "matte", nearBlackColor, [l, d, 0.431], [l, d, 0.491], 0.057, 12);
      const g = slab(
        panelGroup,
        "plastic",
        p ? darkGreyColor : u === 3 ? warningRedColor : warmGreyColor,
        l,
        d,
        0.509,
        0.034,
        0.109,
        0.047,
      );
      g.rotation.z = 0.312 * (u - 2) + 0.741 * p;
    }
    rod(panelGroup, "matte", darkGreyColor, [l, 1.669, 0.384], [l, 1.669, 0.429], 0.031, 9);
    rod(panelGroup, "gloss", u === 2 ? 6307882 : 5582629, [l, 1.669, 0.421], [l, 1.669, 0.443], 0.022, 9);
  }
  board(panelGroup, "motors", 0, 2.041, 0.411, 0.489, 0.151);
  slab(panelGroup, "matte", nearBlackColor, 0, 0.92, 0.405, 1.059, 0.476, 0.017);
  for (let u = 0; u < 6; u++) {
    const l = -0.444 + 0.178 * u;
    for (const p of [0.803, 1.037]) {
      rod(panelGroup, "paint", 12235674, [l, p, 0.396], [l, p, 0.461], 0.058, 10);
      if (u !== 3 || p < 1) rod(panelGroup, "metal", goldColor, [l, p, 0.461], [l, p, 0.49], 0.036, 6);
      else ring(panelGroup, l, p, 0.465, 0.026, 0.008, tanColor, "rust", 10, 4);
    }
  }
  const a = filtrationAddGroup(panelGroup, 0, 0.659, 0.427);
  a.rotation.x = 2.081;
  slab(a, "iron", warmGreyColor, 0, 0.249, 0, 1.097, 0.495, 0.026);
  slab(a, "rust", tanColor, 0, 0.488, 0, 1.116, 0.04, 0.034);
  for (const u of [-0.518, 0.518]) slab(a, "iron", greenGreyColor, u, 0.246, 0.024, 0.02, 0.483, 0.053);
  for (let u = 0; u < 6; u++) {
    const l = (u - 2.5) * 0.177;
    pipe(
      panelGroup,
      [
        [l, 0.564, 0.199],
        [l, 0.303, 0.199],
        [l, 0.226, 0.103],
        [l, 0.011, 0.078],
      ],
      0.033,
      u % 2 ? darkGreyColor : greenGreyColor,
      "iron",
      0.069,
    );
    pipe(
      panelGroup,
      [
        [l, 2.154, 0.155],
        [l, 2.543 + 0.121 * u, 0.155],
        [l - 0.235, 2.669 + 0.121 * u, 0.155],
        [l - 0.235, 4.048, 0.136],
      ],
      0.027,
      u === 2 ? tanColor : darkGreyColor,
      "iron",
      0.091,
    );
  }
  slab(panelGroup, "rust", tanColor, -0.213, 3.653, 0.047, 1.183, 0.055, 0.092);
  const f = board(panelGroup, "danger", 0.164, 2.634, 0.213, 0.481, 0.302);
  f.rotation.z = -0.064;
  kit.block(-2.831, -31.043, 1.36, 0.903);
}
function buildFluorescentFixture(parentGroup, kit) {
  const { slab: slab, rod: rod, pipe: pipe, ring: ring } = kit,
    i = filtrationAddGroup(parentGroup, -0.192, 3.308, -28.411, -0.112);
  i.rotation.z = -0.121;
  slab(i, "rust", tanColor, 0, 0, 0, 1.592, 0.078, 0.241);
  slab(i, "paint", 13025960, 0, -0.049, 0, 1.579, 0.022, 0.285);
  for (const s of [-1, 1]) {
    const t = 0.766 * s;
    slab(i, "iron", warmGreyColor, t, -0.093, 0, 0.047, 0.103, 0.257);
    const e = makeVec3(s * 0.586, 0.04, 0)
      .applyEuler(i.rotation)
      .add(i.position);
    rod(parentGroup, "iron", darkGreyColor, e.toArray(), [e.x - 0.041, 4.049, e.z], 0.008, 5);
    slab(parentGroup, "rust", tanColor, e.x - 0.041, 4.028, e.z, 0.124, 0.038, 0.112);
  }
  for (const s of [-0.067, 0.067]) {
    if (s < 0) rod(i, "paint", 13750978, [-0.744, -0.093, s], [0.744, -0.093, s], 0.021, 12);
    else rod(i, "paint", 9341047, [0.56, -0.094, s], [0.744, -0.094, s], 0.022, 10);
  }
  pipe(
    i,
    [
      [0.731, -0.081, 0.067],
      [0.621, -0.185, 0.06],
      [0.691, -0.351, 0.098],
      [0.773, -0.417, 0.109],
    ],
    0.006,
    darkGreyColor,
    "matte",
    0.071,
    5,
  );
  pipe(
    parentGroup,
    [
      [-0.146, 3.335, -28.41],
      [0.296, 3.225, -28.454],
      [0.804, 3.131, -28.374],
      [1.607, 3.163, -28.417],
      [2.287, 3.492, -28.419],
      [2.698, 3.786, -28.482],
    ],
    0.012,
    darkGreyColor,
    "matte",
    0.333,
  );
  for (const [s, t, e, c] of [
    [-3.699, 2.71, -26.342, filtrationHalfPi],
    [5.495, 2.61, -28.257, -filtrationHalfPi],
  ]) {
    const a = filtrationAddGroup(parentGroup, s, t, e, c);
    rod(a, "rust", tanColor, [0, 0, 0.011], [0, 0, 0.114], 0.161, 18);
    const f = filtrationAddMesh(a, new SphereGeometry(0.142, 14, 8), kit.mat("paint", 13222826), 0, 0, 0.123);
    f.scale.z = 0.682;
    for (const u of [0.134, 0.155])
      ring(a, 0, 0, u === 0.134 ? 0.198 : 0.134, u, 0.009, warmGreyColor, "iron", 17, 5);
    for (const u of [-0.084, 0, 0.084])
      pipe(
        a,
        [
          [u, -0.118, 0.11],
          [u, -0.106, 0.227],
          [u, 0.106, 0.227],
          [u, 0.118, 0.11],
        ],
        0.008,
        darkGreyColor,
        "iron",
        0.051,
        5,
      );
  }
}
function addKey(parentGroup, kit, posX, posY, posZ, scale, rotationZ, lying = false) {
  const root = filtrationAddGroup(parentGroup, posX, posY, posZ);
  root.rotation.set(lying ? -filtrationHalfPi : 0, 0, rotationZ);
  root.scale.setScalar(scale);
  const shape = new Shape();
  shape.moveTo(-0.008, -0.078);
  shape.bezierCurveTo(-0.042, -0.087, -0.023, -0.122, 0, -0.121);
  shape.bezierCurveTo(0.032, -0.122, 0.034, -0.087, 0.008, -0.078);
  shape.lineTo(0.009, 0.051);
  shape.lineTo(0.033, 0.077);
  shape.lineTo(0.034, 0.1);
  shape.lineTo(0.018, 0.119);
  shape.lineTo(0.009, 0.079);
  shape.lineTo(-0.022, 0.088);
  shape.lineTo(-0.013, 0.124);
  shape.lineTo(-0.031, 0.109);
  shape.lineTo(-0.038, 0.081);
  shape.lineTo(-0.009, 0.048);
  shape.closePath();
  shape.holes.push(new Path().absarc(0, -0.098, 0.013, 0, filtrationTau, true));
  const geometry = new ExtrudeGeometry(shape, {
    bevelSize: 0.001,
    bevelThickness: 0.001,
    depth: 0.007,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geometry.clearGroups();
  filtrationAddMesh(root, geometry, kit.mat("iron", 12563873));
  kit.slab(root, "rust", tanColor, 0, -0.021, 0.007, 0.007, 0.09, 0.002);
}
function buildBenchVise(parentGroup, kit) {
  const { turn: turn, rod: rod, slab: slab } = kit;
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.108, 0],
      [0.111, 0.026],
      [0.099, 0.033],
      [0.075, 0.042],
      [0.065, 0.104],
    ],
    greenGreyColor,
    "iron",
    16,
  );
  slab(parentGroup, "iron", greenGreyColor, 0.012, 0.104, 0, 0.261, 0.083, 0.116);
  for (const b of [-1, 1]) {
    slab(parentGroup, "iron", greenGreyColor, b * 0.069, 0.166, 0, 0.053, 0.095, 0.135);
    slab(parentGroup, "iron", warmGreyColor, b * 0.037, 0.187, 0, 0.018, 0.062, 0.141);
    for (const i of [-0.04, 0.04])
      rod(parentGroup, "metal", goldColor, [b * 0.04, 0.184, i], [b * 0.024, 0.184, i], 0.007, 7);
  }
  rod(parentGroup, "metal", darkGreyColor, [-0.144, 0.112, 0], [0.22, 0.112, 0], 0.024, 9);
  rod(parentGroup, "iron", warmGreyColor, [0.211, 0.112, 0], [0.241, 0.112, 0], 0.036, 10);
  rod(parentGroup, "metal", warmGreyColor, [0.226, 0.036, -0.034], [0.226, 0.298, 0.086], 0.009, 7);
  for (const [b, i] of [
    [0.036, -0.034],
    [0.298, 0.086],
  ])
    filtrationAddMesh(
      parentGroup,
      new SphereGeometry(0.016, 7, 5),
      kit.mat("iron", warmGreyColor),
      0.226,
      b,
      i,
    );
}
function buildGooseneckLamp(parentGroup, kit) {
  const { turn: turn, rod: rod, ring: ring, slab: slab, pipe: pipe } = kit;
  turn(
    parentGroup,
    0,
    0,
    0,
    [
      [0.121, 0],
      [0.121, 0.018],
      [0.082, 0.04],
      [0.041, 0.051],
      [0.023, 0.068],
    ],
    greenGreyColor,
    "iron",
    16,
  );
  for (const t of [-0.014, 0.014]) {
    rod(parentGroup, "iron", darkGreyColor, [0, 0.06, t], [0.176, 0.298, t], 0.009, 6);
    rod(parentGroup, "iron", greenGreyColor, [0.176, 0.298, t], [-0.092, 0.437, t], 0.011, 6);
  }
  for (const [t, e] of [
    [0, 0.06],
    [0.176, 0.298],
    [-0.092, 0.437],
  ]) {
    rod(parentGroup, "iron", warmGreyColor, [t, e, -0.031], [t, e, 0.031], 0.025, 10);
    rod(parentGroup, "metal", goldColor, [t, e, 0.03], [t, e, 0.041], 0.013, 6);
  }
  const s = filtrationAddGroup(parentGroup, -0.093, 0.439, 0);
  s.rotation.z = -0.66;
  turn(
    s,
    0,
    0,
    0,
    [
      [0.031, -0.139],
      [0.122, -0.153],
      [0.129, -0.141],
      [0.126, -0.133],
      [0.092, -0.069],
      [0.038, -0.049],
      [0.032, -0.019],
      [0.015, 0.002],
    ],
    greenGreyColor,
    "iron",
    18,
  );
  filtrationAddMesh(s, new SphereGeometry(0.042, 12, 8), kit.mat("paint", 12433313), 0, -0.148, 0);
  ring(s, 0, -0.145, 0, 0.126, 0.005, tanColor, "rust", 18, 4).rotation.x = filtrationHalfPi;
  pipe(
    parentGroup,
    [
      [0, 0.013, 0],
      [0.142, 0.014, -0.052],
      [0.347, 0.014, 0.013],
      [0.559, 0.013, -0.009],
      [0.615, 0.022, -0.138],
      [0.619, 0.24, -0.151],
    ],
    0.006,
    nearBlackColor,
    "matte",
    0.039,
    5,
  );
  slab(parentGroup, "paint", warmGreyColor, 0.619, 0.228, -0.159, 0.075, 0.092, 0.03);
}
function addDrapedRag(parentGroup, kit, posX, posY, posZ, width, i) {
  const geometry = new PlaneGeometry(1, 1, 16, 19),
    { position: t, uv: e } = geometry.attributes,
    colors = [],
    curve = new CatmullRomCurve3([
      makeVec3(0, 0.035, -0.261),
      makeVec3(0, 0.021, -0.131),
      makeVec3(0, 0.011, -0.042),
      makeVec3(0, 0.005, 0.009),
      makeVec3(0, -0.046, 0.028),
      makeVec3(0, -0.31, 0.047),
    ]);
  for (let f = 0; f < t.count; f++) {
    const u = e.getX(f),
      l = 1 - e.getY(f),
      p = curve.getPointAt(l),
      d = u * 19 + l * 1.6 + Math.cos(u * 11 + l * 4),
      g = 0.023 * (0.77 + 0.53 * Math.cos(d) + 0.31 * Math.sin(d * 1.68)),
      h = curve.getTangentAt(l).cross(makeVec3(1, 0, 0));
    p.addScaledVector(h, g);
    p.x += width * (u - 0.5) * (1 - 0.19 * l) + 0.024 * Math.sin(5 * l);
    t.setXYZ(f, p.x, p.y - 0.026 * l * l * u, p.z);
    const w = 0.22 + 0.16 * Math.sin(u * 11 + l * 3) ** 2 + 0.21 * Math.cos(u * 4 - l * 7) ** 2;
    colors.push(w, w * (u > 0.78 && u < 0.91 ? 0.31 : 0.81), w * 0.46);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  filtrationAddMesh(
    parentGroup,
    geometry,
    kit.mat("fabric", 15256999, {
      side: 2,
    }),
    posX,
    posY,
    posZ,
  );
}
function buildWorkDesk(parentGroup, kit) {
  const { slab: slab, turn: turn, pipe: pipe, board: board, rod: rod, ring: ring, print: printSheet } = kit,
    deskGroup = filtrationAddGroup(parentGroup, -3.695, 0, -26.565, filtrationHalfPi);
  for (const h of [-1.091, 1.083]) {
    for (const w of [0.118, 0.609]) {
      slab(deskGroup, "iron", greenGreyColor, h, 0.447, w, 0.056, 0.879, 0.089);
      slab(deskGroup, "rust", tanColor, h, 0.019, w, 0.128, 0.037, 0.129);
    }
    slab(deskGroup, "iron", greenGreyColor, h, 0.281, 0.373, 0.063, 0.071, 0.588);
    slab(deskGroup, "iron", warmGreyColor, h, 0.828, 0.379, 0.078, 0.09, 0.647);
  }
  for (const h of [0.081, 0.672]) slab(deskGroup, "iron", greenGreyColor, 0, 0.837, h, 2.38, 0.092, 0.048);
  for (let h = 0; h < 4; h++) {
    const w = slab(
      deskGroup,
      "wood",
      h % 2 ? 10916471 : 11706237,
      0,
      0.889,
      0.123 + 0.173 * h,
      2.42,
      0.057,
      0.168,
    );
    w.userData.chart = [2];
    w.userData.density = 22;
  }
  slab(deskGroup, "wood", 9468242, 0, 0.959, 0.05, 2.44, 0.151, 0.047);
  const deskTopGroup = filtrationAddGroup(deskGroup, 0, 0.921, 0);
  for (let h = 0; h < 3; h++) {
    const w = filtrationAddGroup(deskGroup, 0.691 * (h - 1), 0.719, h === 1 ? 0.083 : h === 2 ? 0.033 : 0);
    slab(w, "wood", 6572345, 0, -0.079, 0.372, 0.661, 0.02, 0.57);
    for (const y of [-1, 1]) slab(w, "wood", 7954763, y * 0.321, 0, 0.363, 0.026, 0.153, 0.579);
    slab(w, "wood", 6902073, 0, 0, 0.665, 0.672, 0.18, 0.036);
    pipe(
      w,
      [
        [-0.093, 0.017, 0.683],
        [-0.093, 0.017, 0.728],
        [0.093, 0.017, 0.728],
        [0.093, 0.017, 0.683],
      ],
      0.01,
      warmGreyColor,
      "iron",
      0.026,
      6,
    );
    slab(w, "rust", tanColor, 0, -0.044, 0.687, 0.12, 0.028, 0.008);
    slab(w, "paper", 12761506, 0, -0.044, 0.693, 0.091, 0.018, 0.003);
  }
  const planBoard = board(deskGroup, "plan", 0.516, 1.786, 0.046, 1.011, 0.75, 4341297);
  planBoard.rotation.z = -0.023;
  for (const h of [-0.384, 0.384]) slab(planBoard, "wood", 11835765, 0, h, 0.013, 1.065, 0.029, 0.036);
  for (const h of [-0.514, 0.514]) slab(planBoard, "wood", 11835765, h, 0, 0.013, 0.028, 0.752, 0.036);
  const logBoard = board(deskGroup, "log", -0.218, 1.563, 0.036, 0.276, 0.435, 10521193);
  logBoard.rotation.z = 0.074;
  slab(logBoard, "iron", warmGreyColor, 0, 0.207, 0.022, 0.128, 0.034, 0.021);
  ring(logBoard, 0, 0.246, 0.017, 0.02, 0.006, tanColor, "rust", 10, 4);
  slab(deskGroup, "wood", 8546644, -0.773, 1.728, 0.035, 0.681, 0.083, 0.069);
  for (let h = 0; h < 5; h++) {
    const w = -1.026 + h * 0.127;
    rod(deskGroup, "iron", warmGreyColor, [w, 1.735, 0.057], [w, 1.735, 0.123], 0.008, 6);
    if (h === 1) continue;
    const y = 1.28 - h * 0.139;
    addKey(deskGroup, kit, w, 1.735 - 0.099 * y, 0.087, y, pi - 0.063 * h);
  }
  buildBenchVise(filtrationAddGroup(deskTopGroup, 0.717, 0, 0.492, -0.178), kit);
  buildGooseneckLamp(filtrationAddGroup(deskTopGroup, -0.735, 0, 0.198, 0.01), kit);
  addDrapedRag(deskTopGroup, kit, 0.072, 0, 0.736, 0.288);
  addKey(deskTopGroup, kit, -0.493, 0.002, 0.469, 1.06, 1.15, true);
  addKey(deskTopGroup, kit, -0.442, 0.018, 0.478, 0.81, 0.41, true);
  printSheet(deskTopGroup, "log", 0.257, 0.003, 0.316, 0.242, 0.355).rotation.set(
    -filtrationHalfPi,
    0,
    0.188,
  );
  kit.dial(deskTopGroup, 0.25, 0.082, 0.296, 0.092, true, 1.484).rotation.set(-1.442, 0, 0.786);
  for (let h = 0; h < 18; h++) {
    const w = 0.552 + (kit.random() - 0.5) * 0.381,
      y = 0.201 + (kit.random() - 0.5) * 0.184;
    rod(deskTopGroup, "rust", tanColor, [w, 0.002, y], [w, 0.017, y], 0.013, 6);
    if (h % 3 === 0) rod(deskTopGroup, "metal", goldColor, [w, 0.016, y], [w, 0.042, y], 0.008, 7);
  }
  const p = filtrationAddGroup(deskTopGroup, -0.978, 0, 0.418, 0.694);
  turn(
    p,
    0,
    0,
    0,
    [
      [0.069, 0],
      [0.073, 0.017],
      [0.067, 0.106],
      [0.041, 0.129],
      [0.022, 0.134],
      [0.021, 0.166],
      [0.009, 0.17],
    ],
    warningRedColor,
    "iron",
    15,
  );
  pipe(
    p,
    [
      [0.009, 0.162, 0],
      [0.028, 0.24, 0],
      [0.128, 0.287, 0],
    ],
    0.009,
    goldColor,
    "metal",
    0.039,
  );
  pipe(
    p,
    [
      [-0.04, 0.117, 0],
      [-0.111, 0.134, 0],
      [-0.11, 0.056, 0],
      [-0.067, 0.031, 0],
    ],
    0.009,
    darkGreyColor,
    "iron",
    0.032,
  );
  const d = filtrationAddGroup(deskTopGroup, -0.128, 0, 0.324);
  turn(
    d,
    0,
    0,
    0,
    [
      [0.036, 0],
      [0.041, 0.017],
      [0.045, 0.098],
      [0.041, 0.098],
      [0.037, 0.018],
      [0.001, 0.018],
    ],
    13418145,
    "paint",
    16,
  );
  ring(d, 0, 0.098, 0, 0.043, 0.003, 4809298, "iron", 16, 4).rotation.x = filtrationHalfPi;
  ring(d, 0.052, 0.059, 0, 0.026, 0.007, 14604486, "paint", 13, 5);
  ring(deskTopGroup, 0.916, 0.014, 0.193, 0.097, 0.012, nearBlackColor, "matte", 19, 6).rotation.x =
    filtrationHalfPi;
  const g = filtrationAddGroup(deskGroup, 0.244, 0, 0.558, 0.27);
  for (let h = 0; h < 3; h++) {
    const w = Math.cos((h * filtrationTau) / 3),
      y = Math.sin((h * filtrationTau) / 3);
    rod(g, "iron", greenGreyColor, [w * 0.182, 0.016, y * 0.182], [w * 0.122, 0.46, y * 0.122], 0.014, 7);
  }
  ring(g, 0, 0.196, 0, 0.162, 0.011, tanColor, "rust").rotation.x = filtrationHalfPi;
  turn(
    g,
    0,
    0,
    0,
    [
      [0.002, 0.441],
      [0.177, 0.441],
      [0.193, 0.454],
      [0.184, 0.477],
      [0.002, 0.477],
    ],
    9466960,
    "wood",
    21,
  );
  kit.block(-3.286, -26.554, 0.822, 2.464);
}
function buildHookRailWithCloth(parentGroup, kit) {
  const root = filtrationAddGroup(parentGroup, 5.493, 2.218, -28.048, -filtrationHalfPi);
  kit.slab(root, "wood", 8937793, 0, 0.048, 0.036, 0.919, 0.139, 0.064);
  for (const m of [-0.361, 0, 0.358]) {
    kit.pipe(
      root,
      [
        [m, 0.039, 0.037],
        [m, -0.039, 0.111],
        [m, 0.018, 0.158],
        [m, 0.099, 0.156],
      ],
      0.012,
      warmGreyColor,
      "iron",
      0.041,
      6,
    );
    kit.rod(root, "iron", goldColor, [m, 0.077, 0.156], [m, 0.112, 0.156], 0.018, 7);
  }
  const x = (m, b, i) => {
    const s = pi * (2 * m - 1) + pi + 0.142 * b,
      t = i ? b * 0.704 : b * 1.122,
      e =
        0.012 * Math.sin(6 * s + b * 3) + 0.014 * Math.cos(s * 4 + b * 8) + 0.004 * Math.sin(11 * s - 4 * b),
      a =
        (i ? 0.061 - 0.018 * b : 0.035 + 0.176 * Math.min(1, b * 6.2) - 0.075 * b + 0.022 * Math.sin(b * 7)) +
        e,
      f =
        Math.sin(s) * a +
        0.034 * Math.sin(b * 5) -
        0.023 * b +
        i * (0.173 - 0.031 * b + 0.028 * Math.sin(5 * b)),
      u = 0.088 - t - 0.027 * Math.cos(s * 2 + 4 * b) - 0.038 * b * b * Math.sin(3 * s) - 0.216 * Math.abs(i),
      l = 0.127 + Math.cos(s) * a * 0.508 + 0.012 * Math.sin(b * 13) + 0.043 * b + 0.019 * Math.abs(i);
    return makeVec3(f, u, l);
  };
  for (const m of [-1, 0, 1]) {
    const b = new PlaneGeometry(1, 1, m ? 14 : 38, m ? 16 : 27),
      i = [],
      { position: s, uv: t } = b.attributes;
    for (let c = 0; c < s.count; c++) {
      const a = t.getX(c),
        f = 1 - t.getY(c),
        u = x(a, f, m);
      s.setXYZ(c, u.x, u.y, u.z);
      const l = (0.9 + 0.08 * Math.sin(34 * a + 3 * f) + 0.06 * kit.random()) * (1 - 0.645 * f ** 4);
      i.push(l, l, l * 0.86);
      t.setXY(c, a * (m ? 0.351 : 0.951), f * (m ? 0.617 : 1.101));
    }
    b.setAttribute("color", new Float32BufferAttribute(i, 3));
    b.computeVertexNormals();
    const e = filtrationAddMesh(
      root,
      b,
      kit.mat("fabric", m ? 12227133 : 12819538, {
        side: 2,
      }),
    );
    e.userData.uvOffset = [m * 0.23, 0.017];
  }
  for (const m of [0.016, 0.977]) {
    const b = Array.from(
      {
        length: 15,
      },
      (i, s) =>
        x(m, s / 14, 0)
          .add(makeVec3(0, 0, 0.004))
          .toArray(),
    );
    kit.pipe(root, b, 0.005, 6965296, "fabric", 0.08, 4);
  }
  for (let m = 0; m < 7; m++) {
    const b = x(0.018, 0.19 + 0.113 * m, 0);
    kit.rod(
      root,
      "metal",
      goldColor,
      b.toArray(),
      b
        .clone()
        .add(makeVec3(0, 0, 0.012))
        .toArray(),
      0.011,
      7,
    );
  }
}
function addGraffitiDecals(parentGroup, kit) {
  const { width: width, height: height, rects: rects } = GRAFFITI_ATLASES.sprays,
    grafBasin0Mat = kit.mat("grafBasin0", 13741709, {
      map: "/art/graf-sprays.webp",
      roughness: 0.87,
      alphaTest: 0.025,
      transparent: true,
      opacity: 0.69,
      depthWrite: false,
    });
  for (const [s, t, e, c, a, f, u] of [
    ["leak", 3.31, 1.968, -31.498, 0, 2.41, 3.713],
    ["runs", -0.281, 1.373, -31.498, 0, 3.393, 2.682],
    ["scar", -2.86, 1.628, -31.498, 0, 1.512, 3.196],
    ["lime", 5.498, 1.893, -29.761, -filtrationHalfPi, 2.763, 3.659],
    ["runs", 5.498, 1.322, -26.751, -filtrationHalfPi, 3.279, 2.596],
    ["leak", -3.698, 1.711, -26.48, filtrationHalfPi, 3.26, 3.341],
    ["scar", -0.76, 1.872, -24.702, pi, 5.435, 3.686],
    ["lime", 4.831, 1.731, -24.702, pi, 1.236, 3.413],
  ]) {
    const [l, p, d, g] = rects[s],
      h = filtrationScaleUvs(new PlaneGeometry(f, u), d / width, g / height, l / width, 1 - (p + g) / height),
      w = filtrationAddMesh(parentGroup, h, grafBasin0Mat, t, e, c);
    w.rotation.y = a;
    w.userData.noShadow = w.userData.noBake = true;
  }
  placeGraffitiDecal(parentGroup, kit, "t6", 1.489, 2.141, -31.5, 0, 1.248, 0.695, -0.106);
  placeGraffitiDecal(parentGroup, kit, "m4", -3.7, 1.743, -28.026, filtrationHalfPi, 0.337, 0.616, -0.021);
  placeGraffitiDecal(parentGroup, kit, "p3", 5.5, 1.235, -25.072, -filtrationHalfPi, 0.491, 1.917, 0.013);
  placeGraffitiDecal(parentGroup, kit, "t11", 5.5, 2.189, -29.988, -filtrationHalfPi, 1.31, 0.699, 0.063);
  placeGraffitiDecal(parentGroup, kit, "t1", -1.383, 3.285, -24.7, pi, 2.291, 1.105, 0.036);
  const i = kit.board(parentGroup, "closed", 1.633, 1.597, -31.465, 0.492, 0.508);
  i.rotation.z = 0.116;
}
function buildGratingRow(parentGroup, kit, posX, posZ, rotationY, count, displacedIndex = -1) {
  const root = filtrationAddGroup(parentGroup, posX, 0, posZ, rotationY),
    t = count * 0.574;
  kit.slab(root, "matte", 1381137, 0, 0.004, 0, 0.306, 0.006, t);
  for (const e of [-1, 1]) {
    kit.slab(root, "rust", tanColor, e * 0.162, 0.014, 0, 0.022, 0.028, t + 0.044);
    kit.slab(root, "iron", darkGreyColor, e * 0.073, 0.012, 0, 0.012, 0.014, t);
  }
  for (let e = 0; e < count; e++) {
    const c = filtrationAddGroup(root, 0, 0.021, (e + 0.5) * 0.574 - t * 0.5);
    if (e === displacedIndex) {
      c.position.x -= 0.128;
      c.position.z += 0.141;
      c.position.y += 0.045;
      c.rotation.set(-0.073, -0.348, 0.127);
    }
    for (const a of [-1, 1]) kit.slab(c, "iron", greenGreyColor, a * 0.137, 0, 0, 0.016, 0.018, 0.553);
    for (let a = 0; a < 12; a++)
      kit.slab(c, a % 4 ? "iron" : "rust", warmGreyColor, 0, 0.003, a * 0.0475 - 0.261, 0.278, 0.021, 0.022);
  }
}
function addFloorLitterDecals(parentGroup, kit) {
  const litterMudMat = kit.mat("litter-mud", 9139805, {
      map: "/art/litter-mud.webp",
      alphaTest: 0.11,
      roughness: 0.63,
      opacity: 0.66,
      transparent: true,
      depthWrite: false,
    }),
    litterGritMat = kit.mat("litter-grit", 11246976, {
      map: "/art/litter-grit.webp",
      alphaTest: 0.37,
      roughness: 0.96,
    }),
    courtyardContactMat = kit.mat("courtyardContact", 591364, {
      map: "/art/courtyard-contact.webp",
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
      roughness: 1,
    });
  function b(s, t, e, c, a, f, u = 0.004) {
    const l = new PlaneGeometry(c, a);
    l.rotateX(-filtrationHalfPi);
    const p = filtrationAddMesh(parentGroup, l, s, t, u, e);
    p.rotation.y = f;
    p.userData.noShadow = p.userData.noBake = true;
  }
  for (const [s, t, e, c, a] of [
    [-0.864, -27.115, 2.439, 1.159, 0.158],
    [1.235, -27.387, 1.903, 1.435, -0.133],
    [3.716, -28.12, 1.783, 2.571, 0.109],
    [-2.118, -28.08, 2.118, 1.961, 0.239],
    [-2.342, -26.294, 1.631, 2.392, 0.177],
    [-2.422, -30.445, 1.828, 1.739, -0.122],
    [0.477, -30.269, 3.262, 1.922, 0.099],
    [3.233, -30.287, 2.332, 1.764, -0.011],
    [3.275, -25.612, 1.659, 1.361, 0.193],
    [3.113, -26.855, 1.518, 1.976, 0.711],
  ]) {
    b(litterMudMat, s, t, e, c, a);
    b(litterGritMat, s - 0.057, t + 0.076, 0.672 * e, 0.73 * c, -a, 0.0057);
  }
  for (const [s, t, e, c] of [
    [-0.821, -26.384, 2.573, 2.876],
    [1.277, -26.32, 2.479, 2.749],
    [4.568, -26.572, 1.697, 3.247],
    [4.61, -29.374, 1.624, 3.34],
    [-3.201, -26.517, 0.93, 2.701],
    [-2.71, -30.889, 1.834, 1.172],
    [3.291, -30.955, 3.31, 1.012],
    [-0.008, -30.933, 3.527, 1.107],
  ])
    b(courtyardContactMat, s, t, e, c, 0, 0.003);
  b(litterMudMat, -1.05, -28.23, 1.421, 1.095, -0.228, 0.006);
  b(litterMudMat, -0.623, -27.858, 0.947, 1.566, 0.742, 0.0061);
  b(litterGritMat, -1.241, -28.026, 0.918, 0.771, -0.232, 0.0065);
  b(courtyardContactMat, -1.542, -27.46, 0.537, 0.283, -0.464);
  b(courtyardContactMat, 0.747, -28.436, 0.229, 0.257, 0.41);
  const litter = createLitterPlacer(parentGroup, kit, 0, 32841);
  for (const [s, t, e, c, a] of [
    [-2.778, -30.47, 0.45, 0.296, 0.34],
    [-2.357, -30.41, 0.349, 0.251, 0.18],
    [4.454, -28.054, 0.45, 0.328, 0.694],
    [4.771, -28.026, 0.413, 0.303, 0.171],
  ]) {
    litter.sack(s, t, e, c, a);
    b(courtyardContactMat, s, t, e * 1.44, e * 1.29, a);
  }
  for (const [s, [t, e, c]] of [
    [-2.152, -30.317, 0.16],
    [-2.338, -30.118, 1.538],
    [3.793, -29.052, 0.31],
    [-1.144, -27.786, 2.319],
    [-2.712, -27.406, -1.662],
    [2.697, -26.264, -0.486],
  ].entries())
    litter.can(t, e, c, s % 4, s !== 3, s % 2 ? 0.13 : 0.61);
  for (const [s, t, e] of [
    [1.576, -30.548, -0.678],
    [-2.772, -30.058, -1.469],
    [-2.538, -27.953, 0.263],
  ])
    litter.bottle(s, t, e, 2, true);
  for (const [s, [t, e, c, a, f]] of [
    [-1.834, -28.276, 0.24, 0.317, -0.917],
    [-2.122, -27.79, 0.215, 0.302, 0.61],
    [-2.176, -27.566, 0.176, 0.21, -0.739],
    [1.831, -30.48, 0.117, 0.125, 0.095],
    [1.73, -30.375, 0.224, 0.299, 0.614],
    [2.108, -29.89, 0.209, 0.266, -0.288],
    [3.649, -27.318, 0.214, 0.27, -0.877],
    [2.792, -25.423, 0.18, 0.255, 0.226],
    [0.697, -27.852, 0.226, 0.183, 0.994],
  ].entries())
    litter.sheet(t, e, c, a, f, s % 6);
  litter.finish();
  for (let s = 0; s < 135; s++) {
    const t = (s / 135) * filtrationTau,
      e = 0.15 + kit.random() * 0.694,
      c = [-1.766, 2.371, 3.864, -2.253, 1.393][s % 5] + e * Math.sin(t),
      a = [-27.802, -27.258, -29.14, -27.691, -30.344][s % 5] + e * Math.cos(t),
      f = 0.009 + kit.random() ** 3 * 0.063,
      u = new IcosahedronGeometry(f),
      l = filtrationAddMesh(
        parentGroup,
        u,
        kit.mat(s % 3 ? "concrete" : "rust", s % 2 ? 11117202 : tanColor),
        c,
        f * 0.219,
        a,
      );
    l.scale.set(1, 0.291, 0.587 + kit.random() * 0.44);
    l.rotation.y = kit.random() * filtrationTau;
  }
}
function buildCableRun(parentGroup, kit) {
  const n = [
    [-1.684, 0.046, -27.42],
    [-1.872, 0.031, -27.75],
    [-2.033, 0.031, -28.151],
    [-1.876, 0.031, -28.554],
    [-1.294, 0.031, -28.741],
    [-0.792, 0.031, -28.663],
    [-0.461, 0.047, -28.326],
    [-0.419, 0.066, -27.981],
    [-0.672, 0.037, -27.75],
    [-0.976, 0.037, -27.824],
    [-1.146, 0.067, -28.216],
    [-0.999, 0.092, -28.574],
    [-0.567, 0.043, -28.962],
    [0.053, 0.031, -29.035],
    [0.641, 0.031, -28.739],
    [0.738, 0.046, -28.454],
  ];
  kit.pipe(parentGroup, n, 0.029, 3486512, "matte", 0.264, 9);
  for (const [x, m] of [
    [n[0], n[1]],
    [n.at(-1), n.at(-2)],
  ]) {
    const b = filtrationAddGroup(parentGroup, ...x);
    b.quaternion.setFromUnitVectors(
      unitY,
      makeVec3(...m)
        .sub(makeVec3(...x))
        .normalize(),
    );
    kit.turn(
      b,
      0,
      0,
      0,
      [
        [0.025, 0.041],
        [0.031, 0.041],
        [0.031, 0.018],
        [0.041, 0.014],
        [0.041, -0.015],
        [0.036, -0.018],
        [0.036, -0.051],
        [0.043, -0.055],
        [0.043, -0.067],
        [0.025, -0.067],
        [0.025, 0.041],
      ],
      goldColor,
      "iron",
      13,
    );
    for (const i of [0.054, 0.077]) {
      const s = kit.ring(b, 0, i, 0, 0.029, 0.004, warmGreyColor, "iron", 13, 4);
      s.rotation.x = filtrationHalfPi;
    }
    for (const i of [-1, 1]) kit.slab(b, "iron", goldColor, 0.038 * i, -0.013, 0, 0.018, 0.057, 0.032);
  }
  for (const [x, m, b] of [
    [-1.583, -27.49, 0.083],
    [-1.423, -27.58, 0.043],
    [-0.133, -27.709, 0.069],
  ]) {
    const i = kit.ring(parentGroup, x, 0.014, m, b, 0.011, darkGreyColor, "matte", 17, 5);
    i.rotation.x = filtrationHalfPi;
  }
  for (let x = 0; x < 17; x++) {
    const m = 2.79 + x * 0.732,
      b = -1.173 + Math.cos(m) * (0.241 + 0.341 * kit.random()),
      i = -27.464 - 0.338 * kit.random(),
      s = filtrationAddGroup(parentGroup, b, 0.013, i, m);
    kit.rod(s, "iron", warmGreyColor, [0, 0, 0], [0, 0, 0.043], 0.008, 6);
    kit.rod(s, "rust", tanColor, [0, 0, -0.013], [0, 0, 0.005], 0.015, 6);
  }
}
function buildFloorFixtures(parentGroup, kit) {
  buildCableRun(parentGroup, kit);
  buildGratingRow(parentGroup, kit, 4.008, -28.168, 0, 9, 4);
  buildGratingRow(parentGroup, kit, 0.176, -28.11, filtrationHalfPi, 7);
  buildGratingRow(parentGroup, kit, 1.114, -30.541, filtrationHalfPi, 4);
  kit.pipe(
    parentGroup,
    [
      [5.492, 1.318, -28.45],
      [5.184, 1.318, -28.45],
      [5.184, 0.432, -28.45],
      [4.198, 0.432, -28.45],
      [4.198, 0.297, -28.45],
    ],
    0.033,
    tanColor,
    "rust",
    0.075,
  );
  kit.ring(parentGroup, 4.198, 0.294, -28.45, 0.038, 0.009, warmGreyColor, "iron", 12, 4).rotation.x =
    filtrationHalfPi;
  for (const [n, x] of [4.283, 4.839].entries())
    kit.joint(parentGroup, x, 0.432, -28.45, 0.034, "x", n ? 4 : 0);
  addFloorLitterDecals(parentGroup, kit);
}
function buildFiltrationRoom(parentGroup, ctx) {
  const kit = createFilterKit(ctx),
    root = filtrationAddGroup(parentGroup, 0, 0, 0);
  root.name = "Les Ormes · salle des filtres";
  buildMainManifold(root, kit);
  buildHookRailWithCloth(root, kit);
  addGraffitiDecals(root, kit);
  buildFloorFixtures(root, kit);
  buildWorkDesk(root, kit);
  buildOverheadPipework(root, kit);
  buildFluorescentFixture(root, kit);
  buildControlPanel(root, kit);
  kit.block(0.22, -26.176, 4.242, 2.94);
  kit.block(-0.871, -27.74, 0.911, 0.427);
  kit.block(-2.219, -25.026, 0.536, 0.513);
  kit.block(4.78, -28.012, 1.367, 5.262);
  for (const [m, b] of [-26.577, -29.378].entries())
    buildPumpUnit(filtrationAddGroup(root, 4.669, 0, b, -filtrationHalfPi), kit, m === 0);
  for (const [m, b] of [-0.806, 1.256].entries())
    buildFilterTank(filtrationAddGroup(root, b, 0, -26.173, pi), kit, m);
}
const { sqrt } = Math,
  infirmaryTau = 2 * PI,
  clamp01 = (value) => min(1, max(0, value)),
  gaussian = (value) => exp(-value * value),
  lerp = (from, to, t) => from + (to - from) * t,
  infirmaryVec3FromArray = (values) => new Vector3(...values);
function createInfirmaryKit(ctx) {
  const { mat: mat } = ctx;
  return {
    ...createPoolPropMaterials(ctx),
    linen: mat("squat-fabric", 15263961, {
      ...upholsteryTextureProps,
      roughness: 0.91,
      bump: 0.67,
    }),
    vinyl: mat("squat-hide", 9349785, {
      ...upholsteryTextureProps,
      roughness: 0.576,
      bump: 0.86,
    }),
    paper: mat("squat-printed", 16777215, {
      map: "/art/ephemera.webp",
      roughness: 0.779,
      side: 2,
    }),
    journal: mat("infirmary-fieldbook", 16777215, {
      map: "/art/infirmary-fieldbook.webp",
      side: 2,
      roughness: 0.92,
    }),
    form: mat("infirmary-forms", 16777215, {
      map: "/art/infirmary-forms.webp",
      side: 2,
      roughness: 0.86,
    }),
    cream: mat("paint", 15065545, {
      side: 2,
    }),
    mint: mat("paint", 7443597, {
      side: 2,
    }),
    beech: mat("wood", 13739639, {
      side: 2,
    }),
    ivory: mat("paper", 15390886, {
      side: 2,
    }),
    sheet: mat("fabric", 11455682, {
      side: 2,
    }),
    wire: mat("metal", 6644577),
    rubber: mat("matte", 2499103),
    glass: mat("glass", 9482925),
    porcelain: mat("tile", 14934223, {
      side: 2,
    }),
  };
}
function addPaperSheet(
  parentGroup,
  material,
  posX,
  posY,
  posZ,
  width,
  height,
  uvFn,
  rotationZ = 0,
  curl = 0,
  phase = 0,
) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ);
  root.rotation.z = rotationZ;
  addParametricGridMesh(
    root,
    material,
    curl ? 8 : 1,
    curl ? 8 : 1,
    (f, u) => {
      const l = 2 * f - 1,
        p = 2 * u - 1,
        d = gaussian(7 * l + 0.9 * p + sin(phase)) + 0.43 * gaussian(7 * p - 2 * l),
        g = sin(15 * u + phase) * l ** 8;
      return [
        width * l * 0.5 + 0.117 * curl * g,
        -height * p * 0.5 + 0.16 * curl * sin(phase + 9 * f) * p ** 6,
        curl * (0.28 * d + 0.66 * u ** 4 * (1 + 0.428 * cos(7 * f + phase)) + 0.214 * l ** 6),
      ];
    },
    uvFn,
  );
  return root;
}
const journalCellUv = (cellIndex) => (o, n) => atlasQuadUv(cellIndex, o, n, 0.009);
function formCellUv(formIndex) {
  const o = [
      [0, 0, 2, 2],
      [2, 0, 2, 2],
      [0, 2, 2, 2],
      [2, 2, 2, 1],
      [2, 3, 1, 1],
      [3, 3, 1, 1],
    ],
    [n, x, m, b] = o[formIndex];
  return (i, s) => [(n + 0.016 + i * (m - 0.032)) * 0.25, 1 - (x + 0.016 + s * (b - 0.032)) * 0.25];
}
function addRoundedSlab(
  parentGroup,
  material,
  posX,
  posY,
  posZ,
  width,
  depth,
  height,
  cornerRadius = 0.012,
  bevel = 0.002,
) {
  const c = width / 2 - cornerRadius,
    a = depth / 2 - cornerRadius,
    f = [];
  for (let l = 0; l < 4; l++)
    for (let p = 0; p <= 3; p++) {
      const d = PI * 0.5 * (l + p / 3);
      f.push([
        c * (l === 0 || l === 3 ? 1 : -1) + cornerRadius * cos(d),
        a * (l < 2 ? 1 : -1) + cornerRadius * sin(d),
      ]);
    }
  const u = addExtrudedShapeMesh(parentGroup, material, f, height, {
    bevel: bevel,
    phase: 7 * posX + 43 * posZ,
  });
  u.position.set(posX, posY, posZ);
  return u;
}
function addHorizontalCylinder(parentGroup, material, posX, posY, posZ, radius, height, segments = 10) {
  const t = addCylinderMesh(parentGroup, material, posX, posY, posZ, radius, height, segments);
  t.rotation.x = PI / 2;
  return t;
}
const wingOutline = [
  [0.51, 0.311],
  [0.62, 0.242],
  [0.794, 0.127],
  [0.874, 0.119],
  [0.933, 0.133],
  [0.983, 0.194],
  [0.976, 0.254],
  [0.944, 0.368],
  [0.877, 0.455],
  [0.812, 0.492],
  [0.865, 0.601],
  [0.846, 0.663],
  [0.813, 0.739],
  [0.781, 0.771],
  [0.764, 0.808],
  [0.71, 0.834],
  [0.647, 0.842],
  [0.581, 0.816],
  [0.538, 0.779],
  [0.516, 0.725],
];
function addPaperMoth(parentGroup, kit, seed, size, wingAngle, material = kit.journal) {
  const root = addPropsGroup(parentGroup),
    positions = [],
    uvs = [],
    colors = [],
    indices = [],
    isJournal = material === kit.journal;
  for (const l of [-1, 1]) {
    let d = function (w, y, k) {
      const z = w - 0.5,
        M = z * 0.527 + y - 0.599,
        j = 0.056 * abs(M) + 0.117 * abs(z - 0.311 + y * 0.188),
        A = z * cos(p) - j * sin(p),
        T = j * cos(p) + z * sin(p),
        X = 0.42 - y,
        Y = isJournal ? 1 : 0.91 + 0.08 * sin(seed + 5 * y);
      positions.push(size * l * A, size * X, size * T);
      uvs.push(
        ...(isJournal ? atlasQuadUv(0, l > 0 ? w : 1 - w, y, 0.001) : [0.005 * seed + z * size, y * size]),
      );
      colors.push(k * Y, k * 0.972 * Y, k * 0.89 * Y);
    };
    const p = wingAngle + 0.083 * sin(3 * seed + l),
      g = positions.length / 3;
    d(0.548, 0.455, 0.635);
    const h = wingOutline.length;
    for (let w = 0; w < h; w++) {
      const [y, k] = wingOutline[w],
        z = (seed + 7 * w + l) % 23 === 2 ? 0.075 : 0;
      d(
        y - z * max(0.1, y - 0.512) * 2,
        k + 0.008 * sin(3 * w + seed + l),
        0.966 - 0.08 * abs(sin(w + seed)),
      );
      const M = g + 1 + w,
        j = g + 1 + ((w + 1) % h);
      indices.push(g, l > 0 ? j : M, l > 0 ? M : j);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  addPropsMesh(root, material, geometry);
  const paperMat = kit.mat("paper", isJournal ? 6770746 : 12756342, {
    side: 2,
  });
  addParametricGridMesh(
    root,
    paperMat,
    3,
    3,
    (l, p) => [
      (l - 0.5) * size * (0.089 - 0.052 * p * p),
      size * (0.202 - 0.506 * p),
      size * (0.025 + 0.021 * sin(PI * l) * sin(PI * p)),
    ],
    (l, p) => [l * 0.07, p * 0.16],
  );
  for (const l of [-1, 1])
    addParametricGridMesh(
      root,
      paperMat,
      1,
      3,
      (p, d) => [
        size * l * (0.017 + 0.125 * d ** 1.41 + 0.012 * p),
        size * (0.18 + 0.162 * d - 0.061 * d * d),
        size * (0.02 + 0.047 * d),
      ],
      (p, d) => [p * 0.012, d * 0.094],
    );
  return root;
}
function buildHangingMoths(parentGroup, kit) {
  const rand = kit.rng(803914);
  for (const [x, m] of [
    [-7.34, -29.031, -5.27, -28.668, 3.83, 0.214, 9],
    [-7.78, -28.39, -5.17, -27.59, 3.93, 0.346, 11],
    [-7.29, -27.783, -5.673, -27.09, 3.794, 0.313, 8],
    [-8.012, -27.83, -7.172, -26.387, 3.731, 0.297, 6],
  ].entries()) {
    const [b, i, s, t, e, c, a] = m,
      f = (u) => [lerp(b, s, u), e - 4 * u * (1 - u) * c, lerp(i, t, u)];
    for (const u of [0, 1]) {
      const [l, , p] = f(u);
      addCylinderMesh(parentGroup, kit.worn, l, 4.041, p, 0.037, 0.018, 8);
      addTubeAlongPath(
        parentGroup,
        kit.wire,
        [
          [l, 4.04, p],
          [l, e, p],
        ],
        0.0047,
        {
          sides: 5,
        },
      );
      addTorusMesh(parentGroup, kit.worn, l, e, p, 0.027, 0.0056, 12, 5).rotation.y = x * 0.937;
    }
    addTubeAlongPath(
      parentGroup,
      kit.twine,
      Array.from(
        {
          length: 15,
        },
        (u, l) => f(l / 14),
      ),
      0.0038,
      {
        sides: 5,
      },
    );
    for (let u = 0; u < a; u++) {
      const [l, p, d] = f((u + 0.288 + 0.37 * rand()) / a),
        g = (x === 3 ? 1.652 : 2.071) + 0.831 * rand(),
        h = sin(12 * u + x),
        w = [
          [l, p, d],
          [l + 0.009 * h, lerp(p, g, 0.7), d - 0.021 * rand()],
          [l + 0.013 * h, g, d],
        ];
      addTubeAlongPath(parentGroup, kit.twine, w, 0.00148, {
        sides: 3,
      });
      const y = 0.105 + 0.139 * rand(),
        k = u + x * 17,
        z = addPaperMoth(
          parentGroup,
          kit,
          k,
          y,
          0.123 + 0.7 * rand(),
          k % 3 === 1 ? kit.journal : k % 5 === 3 ? kit.sheet : kit.ivory,
        );
      z.rotation.set(-1.102 + 1.64 * rand(), (rand() - 0.5) * 3.81, -0.726 + 1.721 * rand(), "YXZ");
      z.position
        .copy(infirmaryVec3FromArray(w[2]))
        .sub(new Vector3(0, 0.034, 0.04).multiplyScalar(y).applyQuaternion(z.quaternion));
      addHorizontalCylinder(z, kit.bronze, 0, 0.034 * y, 0.04 * y, 0.0035, 0.004, 6);
    }
  }
}
function buildCaster(parentGroup, kit, posX, posZ, rotationY, scale = 1) {
  const root = addPropsGroup(parentGroup, posX, 0, posZ, rotationY);
  root.scale.setScalar(scale);
  addCylinderMesh(root, kit.worn, 0, 0.139, 0, 0.029, 0.02, 8);
  for (const s of [-1, 1]) {
    const t = addPropsGroup(root, 0.023 * s, 0.089, 0.009);
    t.rotation.x = -0.324;
    kit.box(t, "iron", 9468001, 0, 0, 0, 0.008, 0.088, 0.045);
  }
  addTorusMesh(root, kit.rubber, 0, 0.052, 0.022, 0.041, 0.011, 14, 7).rotation.y = PI / 2;
  for (const [s, t, e] of [
    [0.038, 0.022, kit.enamel],
    [0.011, 0.056, kit.worn],
  ]) {
    const c = addCylinderMesh(root, e, 0, 0.052, 0.022, s, t, 10);
    c.rotation.z = PI * 0.5;
  }
}
function buildRecordsBoard(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -6.343, 1.874, -31.447),
    rand = kit.rng(72180),
    boardPanel = kit.box(root, "wood", 9530193, 0, 0, -0.021, 2.447, 1.464, 0.047);
  boardPanel.userData.chart = [4];
  boardPanel.userData.density = 16;
  const woodMat = kit.mat("wood", 11111530, {
    side: 2,
  });
  for (const e of [-1, 1]) {
    kit.box(root, "wood", 6899767, e * 1.231, 0, 0, 0.041, 1.528, 0.063);
    addBeveledSlabMesh(root, woodMat, 0, e * 0.746, 0, 2.451, 0.034, 0.064, 0.003, e * 7);
    for (const c of [-1, 1])
      addHorizontalCylinder(root, kit.worn, e * 1.23, c * 0.741, 0.032, 0.006, 0.007, 7);
  }
  const pinnedItems = [
      [-0.83, 0.342, 0.417, 0.542, 0.056, kit.form, formCellUv(1)],
      [-0.986, -0.286, 0.391, 0.479, -0.062, kit.paper, ephemeraAtlasTiles[3]],
      [-0.611, -0.351, 0.296, 0.351, 0.117, kit.journal, journalCellUv(2)],
      [-0.489, 0.263, 0.224, 0.288, -0.132, kit.paper, ephemeraAtlasTiles[4]],
      [-0.022, 0.119, 0.746, 0.739, -0.054, kit.journal, journalCellUv(0)],
      [0.615, 0.41, 0.388, 0.427, 0.141, kit.journal, journalCellUv(1)],
      [0.972, 0.138, 0.384, 0.395, -0.076, kit.journal, journalCellUv(3)],
      [0.856, -0.391, 0.41, 0.474, 0.068, kit.paper, ephemeraAtlasTiles[4]],
      [0.021, -0.517, 0.438, 0.307, 0.084, kit.paper, ephemeraAtlasTiles[5]],
      [0.132, -0.431, 0.294, 0.307, -0.063, kit.journal, journalCellUv(2)],
      [0.456, -0.181, 0.324, 0.376, -0.078, kit.form, formCellUv(2)],
    ],
    s = [];
  for (const [e, [c, a, f, u, l, p, d]] of pinnedItems.entries()) {
    const g = 0.009 + e * 0.0034,
      h = addPaperSheet(root, p, c, a, g, f, u, d, l, 0.012 + 0.011 * rand(), 3 * e),
      w = e === 4 ? [-1, 1] : [0];
    for (const y of w) {
      const k = y * f * 0.414,
        z = u * 0.448,
        M = c + k * cos(l) - z * sin(l),
        j = a + k * sin(l) + z * cos(l);
      addHorizontalCylinder(root, kit.wire, M, j, g * 0.5 + 0.005, 0.0019, g + 0.015, 6);
      const plasticMat = kit.mat("plastic", e % 3 === 0 ? 10959396 : e % 3 === 1 ? 4544087 : 14595172);
      addHorizontalCylinder(root, plasticMat, M, j, g + 0.014, 0.008, 0.008, 7);
      s.push([M, j, g + 0.009]);
    }
    if (e === 2 || e === 4 || e === 6 || e === 9) {
      const y = addPropsGroup(h, f * 0.344, u * 0.394, 0.003);
      y.rotation.z = -0.736;
      addParametricGridMesh(
        y,
        kit.ivory,
        2,
        5,
        (k, z) => [
          0.022 * (k - 0.5),
          0.107 * (z - 0.5) + 0.003 * cos(33 * k),
          0.005 * Math.sin(z * PI) + 0.002 * abs(k - 0.5),
        ],
        (k, z) => [k * 0.039, z * 0.122],
      );
    }
  }
  const fabricMat = kit.mat("fabric", 12015410, {
    side: 2,
  });
  for (const [e, c] of [
    [0, 2],
    [2, 4],
    [5, 6],
    [9, 10],
    [2, 8],
    [6, 7],
  ]) {
    const a = s[e],
      f = s[c],
      u = Array.from(
        {
          length: 10,
        },
        (l, p) => {
          const d = p / 9;
          return [
            lerp(a[0], f[0], d),
            lerp(a[1], f[1], d) - 0.093 * sin(PI * d),
            lerp(a[2], f[2], d) + 0.048 * sin(PI * d),
          ];
        },
      );
    addTubeAlongPath(root, fabricMat, u, 0.0018, {
      sides: 4,
    });
  }
  for (const [e, [c, a, f, u]] of [
    [-0.967, 0.008, 0.161, 0.465],
    [-0.53, 0.552, 0.11, -0.36],
    [0.367, 0.184, 0.128, 0.33],
    [0.993, -0.185, 0.144, -0.289],
    [-0.319, -0.485, 0.169, 0.286],
  ].entries()) {
    const l = addPaperMoth(root, kit, 71 + e, f, 0.463, e === 1 || e === 3 ? kit.ivory : kit.journal);
    l.position.set(c, a, 0.066);
    l.rotation.z = u;
    addHorizontalCylinder(root, kit.bronze, c, a, 0.037, 0.002, 0.078, 6);
  }
  for (const e of [-1, 1]) {
    const c = addPaperSheet(
      root,
      kit.paper,
      0.872 * e,
      -0.831,
      0.057,
      0.118,
      0.218,
      ephemeraAtlasTiles[e > 0 ? 4 : 3],
      e * 0.183,
      0.013,
      e,
    );
    addHorizontalCylinder(c, kit.worn, 0, 0.094, -0.004, 0.008, 0.043, 8);
  }
}
function addOpenBook(parentGroup, kit, posX, posY, posZ, rotationY, size = 0.304) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ, rotationY),
    fabricMat = kit.mat("fabric", 4210481, {
      side: 2,
    }),
    e = size * 0.497,
    c = size * 0.693;
  for (const f of [-1, 1]) {
    const u = f * e * 0.5;
    addBeveledSlabMesh(root, fabricMat, u, 0.002, 0, e, 0.004, c, 0.001);
    kit.box(root, "paper", 13544309, u, 0.011, 0, e - 0.009, 0.017, c - 0.012);
    const l = (p, d) => {
      const g = clamp01(f > 0 ? p : 1 - p),
        h = 0.021 * sin(PI * g ** 0.8);
      return [
        e * f * (0.009 + 0.95 * g) + 0.003 * sin(5 * d) * g,
        0.021 + h + 0.0029 * cos(12 * d - 5 * p) * g,
        (d - 0.5) * (c - 0.009),
      ];
    };
    addParametricGridMesh(root, kit.journal, 14, 7, l, journalCellUv(f > 0 ? 1 : 2));
    for (const p of [-1, 1])
      addParametricGridMesh(
        root,
        kit.ivory,
        13,
        1,
        (d, g) => {
          const h = l(d, p > 0 ? 1 : 0);
          return [h[0], lerp(h[1], 0.017, g), h[2]];
        },
        (d, g) => [d * e, g * 0.026],
      );
  }
  const a = addPropsGroup(root, 0.023, 0.024, c * 0.5, -0.129);
  addParametricGridMesh(
    a,
    kit.mat("fabric", 8206633, {
      side: 2,
    }),
    1,
    10,
    (f, u) => [0.009 * (f - 0.5), 0.015 * sin(PI * u) - 0.02 * u, 0.121 * u - 0.058],
    (f, u) => [0.018 * f, 0.144 * u],
  );
}
function addPencil(parentGroup, kit, posX, posY, posZ, rotationY, standing, color) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ, rotationY);
  if (standing) root.rotation.x = 0.114 + 0.157 * sin(7 * rotationY);
  else {
    root.rotation.x = PI / 2;
    root.position.y += 0.0041;
  }
  addCylinderMesh(root, kit.mat("paint", color), 0, 0, 0, 0.004, 0.137, 6);
  addCylinderMesh(root, kit.beech, 0, 0.075, 0, 0.004, 0.013, 6, 0.0014);
  addCylinderMesh(root, kit.rubber, 0, 0.083, 0, 0.0014, 0.003, 6, 4e-4);
}
function buildDeskPapers(parentGroup, kit) {
  const rand = kit.rng(891);
  for (let b = 0; b < 6; b++) {
    const i = addPropsGroup(parentGroup, 0.894 - 0.022 * sin(b), b * 0.027, 0.06, rand() * 0.288 - 0.151),
      s = kit.mat("fabric", [6964008, 3491909, 4995631, 6775105][b % 4], {
        side: 2,
      });
    for (const t of [0.002, 0.025]) addBeveledSlabMesh(i, s, 0, t, 0, 0.212, 0.004, 0.274, 0.001);
    kit.box(i, "paper", 11638117, 0.003, 0.013, 0, 0.19, 0.021, 0.263);
    kit.box(i, "fabric", 6837052, -0.1, 0.014, 0, 0.011, 0.025, 0.269);
  }
  const x = addPropsGroup(parentGroup, 0.894, 0.164, 0.061, -0.088);
  addPaperSheet(x, kit.journal, 0, 0, 0, 0.191, 0.254, journalCellUv(3)).rotation.x = -PI / 2;
  addOpenBook(parentGroup, kit, -0.136, 0, 0.054, -0.187, 0.422);
  const m = addPropsGroup(parentGroup, 0.212, 0, -0.163);
  latheProfileMesh(
    m,
    kit.worn,
    [
      [0.001, 0.002],
      [0.042, 0.002],
      [0.043, 0.005],
      [0.04, 0.105],
      [0.042, 0.109],
      [0.04, 0.111],
      [0.037, 0.108],
      [0.036, 0.016],
    ],
    15,
  );
  addCylinderMesh(m, kit.rubber, 0, 0.027, 0, 0.038, 0.006, 12);
  for (let b = 0; b < 7; b++)
    addPencil(
      m,
      kit,
      0.023 * cos(b),
      0.105 + 0.009 * sin(2 * b),
      0.023 * sin(b),
      b * 1.472,
      true,
      [8468510, 14134343, 3420723, 4082762][b % 4],
    );
  addPencil(parentGroup, kit, 0.137, 0, 0.19, -0.437, false, 14132809);
  addPencil(parentGroup, kit, 0.169, 0, 0.195, -0.315, false, 9188378);
  for (const [b, [i, s, t, e]] of [
    [0.434, 0.067, 0.259, 0.372],
    [0.42, 0.106, 0.236, -0.22],
    [0.403, 0.073, 0.193, 0.114],
  ].entries())
    litterPaperSheet(
      parentGroup,
      {
        paper: kit.journal,
      },
      i,
      0.002 + 0.005 * b,
      s,
      e,
      0,
      t,
      t,
      0.003,
      journalCellUv([1, 0, 2][b]),
    );
  for (const [b, [i, s, t]] of [
    [0.527, 0.129, 0.347],
    [0.731, -0.184, -0.421],
    [-0.347, -0.169, 0.646],
  ].entries()) {
    const e = addPaperMoth(
      parentGroup,
      kit,
      143 + b,
      0.128 - 0.016 * b,
      0.61,
      b === 1 ? kit.journal : kit.ivory,
    );
    e.position.set(i, b === 0 ? 0.017 : 0.003, s);
    e.rotation.set(-PI / 2, t, 0, "YXZ");
  }
  ceramicMug(parentGroup, kit, -0.488, 0, 0.168, 0.973);
  for (let b = 0; b < 2; b++) {
    const i = addPropsGroup(parentGroup, 0.453 + b * 0.132, 0, -0.172 + 0.013 * b);
    latheProfileMesh(
      i,
      kit.glass,
      [
        [0.003, 0.003],
        [0.044, 0.003],
        [0.048, 0.013],
        [0.048, 0.129],
        [0.038, 0.143],
        [0.038, 0.157],
        [0.042, 0.16],
        [0.041, 0.167],
        [0.035, 0.166],
        [0.035, 0.161],
      ],
      16,
    );
    for (let t = 0; t < 3; t++)
      addTorusMesh(i, kit.wire, 0, 0.15 + 0.004 * t, 0, 0.039, 0.0015, 15, 4).rotation.x = PI / 2;
    addCylinderMesh(i, kit.mat("paper", 9467473), 0, 0.009, 0, 0.04, 0.01, 12);
    if (b === 1) addCylinderMesh(i, kit.worn, 0, 0.166, 0, 0.044, 0.014, 14);
    const s = addPaperMoth(i, kit, 156 + b, 0.073, 0.39, b ? kit.journal : kit.ivory);
    s.position.set(0, 0.044, 0);
    s.rotation.set(0.414, b - 0.609, 0.371);
  }
}
function buildLamp(parentGroup, kit, posX, posY, posZ, rotationY) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ, rotationY),
    paintMat = kit.mat("paint", 3627349, {
      side: 2,
    });
  latheProfileMesh(
    root,
    paintMat,
    [
      [0.001, 0.001],
      [0.117, 0.002],
      [0.123, 0.013],
      [0.122, 0.027],
      [0.099, 0.044],
      [0.03, 0.052],
      [0.023, 0.074],
      [0.006, 0.074],
    ],
    21,
  );
  addCylinderMesh(root, kit.worn, 0, 0.082, 0, 0.019, 0.052);
  for (const e of [-1, 1]) {
    const c = e * 0.026;
    for (const f of [-1, 1]) {
      const u = 0.026 * f;
      addTubeAlongPath(
        root,
        paintMat,
        [
          [u, 0.119, c],
          [-0.163 + u, 0.498, c],
          [0.276 + u, 0.721, c],
        ],
        0.008,
        {
          sides: 7,
        },
      );
    }
    const a = [];
    for (let f = 0; f < 66; f++) {
      const u = f / 65,
        l = u * infirmaryTau * 13;
      a.push([
        lerp(0.022, -0.093, u) + 0.008 * cos(l),
        0.128 + 0.174 * u + 0.003 * cos(l),
        c + 0.009 * e + 0.009 * sin(l),
      ]);
    }
    addTubeAlongPath(root, kit.wire, a, 0.0024, {
      sides: 4,
    });
  }
  for (const [e, c] of [
    [0, 0.118],
    [-0.163, 0.498],
    [0.276, 0.721],
  ]) {
    addHorizontalCylinder(root, paintMat, e, c, 0, 0.035, 0.068, 12);
    addHorizontalCylinder(root, kit.worn, e, c, 0, 0.011, 0.094, 6);
    addHorizontalCylinder(root, kit.bronze, e, c, 0.048, 0.016, 0.009, 7);
  }
  const t = addPropsGroup(root, 0.316, 0.704, 0, -0.157);
  t.rotation.order = "YXZ";
  t.rotation.z = 0.586;
  latheProfileMesh(
    t,
    paintMat,
    [
      [0.004, 0.096],
      [0.037, 0.091],
      [0.043, 0.08],
      [0.043, 0.023],
      [0.055, 0.019],
      [0.079, -0.012],
      [0.099, -0.059],
      [0.137, -0.111],
      [0.137, -0.116],
      [0.134, -0.116],
    ],
    24,
  );
  addTorusMesh(t, kit.worn, 0, -0.115, 0, 0.136, 0.004, 24, 5).rotation.x = PI / 2;
  addCylinderMesh(t, kit.rubber, 0, 0.106, 0, 0.015, 0.029, 9);
  addCylinderMesh(t, kit.worn, 0, -0.043, 0, 0.023, 0.039, 12);
  latheProfileMesh(
    t,
    kit.mat("gloss", 14208689),
    [
      [0.014, -0.051],
      [0.018, -0.077],
      [0.033, -0.099],
      [0.034, -0.112],
      [0.029, -0.127],
      [0.017, -0.136],
      [0.001, -0.141],
    ],
    14,
  );
  splineTubeMesh(
    root,
    kit.rubber,
    [
      [0.273, 0.733, 0],
      [0.202, 0.651, -0.024],
      [-0.188, 0.492, -0.031],
      [-0.119, 0.32, -0.027],
      [-0.145, 0.044, -0.026],
      [-0.127, 0.011, -0.163],
      [-0.271, 0.013, -0.092],
    ],
    0.0033,
    27,
    false,
    5,
  );
}
function buildDeskRadio(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -0.836, 0, 0.108, -0.429),
    plasticMat = kit.mat("plastic", 2763043);
  addBeveledSlabMesh(root, plasticMat, 0, 0.018, 0, 0.134, 0.036, 0.223, 0.003);
  addBeveledSlabMesh(root, kit.nickel, 0, 0.037, 0, 0.126, 0.004, 0.215, 0.001);
  addBeveledSlabMesh(root, plasticMat, 0, 0.042, -0.043, 0.119, 0.008, 0.127, 0.002);
  for (let s = 0; s < 12; s++)
    kit.box(root, "matte", 1118996, 0, 0.0461, -0.102 + 0.0031 * s, 0.099, 0.001, 0.0017);
  const m = addPaperSheet(root, kit.paper, 0, 0.047, -0.021, 0.096, 0.06, ephemeraAtlasTiles[7]);
  m.rotation.x = -PI / 2;
  kit.box(root, "glass", 6648170, 0, 0.048, -0.021, 0.097, 0.001, 0.062);
  for (let s = 0; s < 6; s++)
    kit.box(root, "plastic", s ? 3289647 : 10103832, -0.045 + 0.018 * s, 0.045, 0.086, 0.016, 0.014, 0.032);
  for (let s = 0; s < 3; s++)
    kit.box(root, "matte", 1251354, -0.041 + 0.01 * s, 0.039, 0.037, 0.007, 0.002, 0.013);
  kit.box(root, "plastic", 3684149, 0.033, 0.044, 0.037, 0.028, 0.012, 0.014);
  paperTopBox(parentGroup, kit, kit, -1.022, 0, 0.183, 0.217, 7, 0.101, 0.063, 0.012, 4341304);
  const b = [
    [-0.905, 0.014, 0.071],
    [-1.064, 0.014, 0.044],
    [-1.102, 0.008, 0.196],
    [-1.078, 0.011, 0.251],
    [-0.983, 0.008, 0.25],
    [-0.922, 0.011, 0.217],
    [-0.969, 0.019, 0.137],
    [-1.028, 0.018, 0.15],
    [-0.984, 0.022, 0.217],
    [-0.845, 0.009, 0.256],
    [-0.71, 0.003, 0.198],
    [-0.695, 0.006, 0.117],
  ];
  splineTubeMesh(parentGroup, kit.rubber, b, 0.002, 61, false, 4);
  const i = addPropsGroup(parentGroup, -0.693, 0.008, 0.116);
  addCylinderMesh(i, kit.rubber, 0, 0, 0, 0.011, 0.013, 12);
  addCylinderMesh(i, kit.nickel, 0, 0.008, 0, 0.008, 0.002, 9);
}
function buildConsultationDesk(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -6.343, 0, -31.037);
  kit.block(-6.343, -31.037, 2.453, 0.749);
  const deskTop = kit.box(root, "wood", 11771003, 0, 0.765, 0, 2.417, 0.044, 0.746);
  deskTop.userData.chart = [2, 4, 0, 1];
  deskTop.userData.density = 19;
  addBeveledSlabMesh(root, kit.beech, 0, 0.793, 0, 2.431, 0.012, 0.748, 0.003);
  for (const i of [-1, 1]) {
    for (const s of [-1, 1]) {
      const t = addPropsGroup(root, i * 1.126, 0, 0.303 * s);
      kit.box(t, "wood", 9795150, 0, 0.376, 0, 0.081, 0.743, 0.077);
      kit.box(t, "rust", 7562324, 0, 0.026, 0, 0.088, 0.052, 0.082);
    }
    kit.box(root, "wood", 10519905, 1.126 * i, 0.262, 0, 0.047, 0.067, 0.623);
  }
  kit.box(root, "wood", 9730136, 0, 0.271, -0.186, 2.223, 0.086, 0.044);
  kit.box(root, "wood", 7427905, 0, 0.664, -0.297, 2.26, 0.208, 0.052);
  for (let i = 0; i < 3; i++) {
    const s = addPropsGroup(root, 0.724 * (i - 1), 0.661, 0.312 + [0.159, 0, 0.021][i]);
    kit.box(s, "wood", 7493693, 0, 0, -0.261, 0.675, 0.129, 0.499);
    addRoundedSlab(s, kit.beech, 0, 0, 0, 0.706, 0.149, 0.034, 0.008, 0.002);
    addTubeAlongPath(
      s,
      kit.worn,
      [
        [-0.067, 0, 0.016],
        [-0.067, 0, 0.058, 0.024],
        [0.067, 0, 0.058, 0.024],
        [0.067, 0, 0.016],
      ],
      0.009,
      {
        sides: 7,
      },
    );
    for (const t of [-1, 1]) addHorizontalCylinder(s, kit.worn, t * 0.067, 0, 0.022, 0.019, 0.009, 9);
    if (i === 0)
      for (let t = 0; t < 4; t++) {
        const e = addPropsGroup(s, -0.129 + t * 0.108, 0.071, -0.059, 0.341 - 0.281 * t);
        kit.box(e, "paper", [11837540, 9003847, 9207122, 13351825][t], 0, 0, 0, 0.177, 0.008, 0.081);
        if (t !== 1)
          addPaperSheet(
            e,
            kit.paper,
            0,
            0.005,
            0,
            0.153,
            0.073,
            ephemeraAtlasTiles[t === 0 ? 4 : 3],
          ).rotation.x = -PI / 2;
      }
  }
  const m = addPropsGroup(root, 0, 0.799);
  buildLamp(m, kit, -0.863, 0, -0.143, -0.254);
  buildDeskRadio(m, kit);
  buildDeskPapers(m, kit);
  splineTubeMesh(
    root,
    kit.rubber,
    [
      [-1.128, 0.811, -0.171],
      [-1.219, 0.797, -0.098],
      [-1.263, 0.722, -0.082],
      [-1.273, 0.427, -0.041],
      [-1.313, 0.024, 0.002],
      [-1.408, 0.015, 0.164],
      [-1.315, 0.012, 0.273],
      [-1.237, 0.014, 0.428],
      [-1.433, 0.013, 0.59],
    ],
    0.0048,
    45,
    false,
    5,
  );
  const b = addPropsGroup(root, -1.433, 0.016, 0.59, -0.727);
  kit.box(b, "plastic", 2302238, 0, 0, 0, 0.034, 0.031, 0.047);
  for (const i of [-1, 1])
    kit.rod(b, "metal", 10390878, [0.009 * i, 0, 0.022], [0.009 * i, 0, 0.041], 0.0024, 6);
  buildRecordsBoard(parentGroup, kit);
}
function buildStool(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -6.472, 0, -30.241, 0.397);
  kit.block(-6.472, -30.241, 0.492, 0.492, 0.397);
  for (let i = 0; i < 4; i++) {
    const s = addPropsGroup(root, 0, 0, 0, (i * PI) / 2);
    addTubeAlongPath(
      s,
      kit.chipped,
      [
        [0.236, 0.008, 0],
        [0.212, 0.172, 0],
        [0.143, 0.371, 0, 0.092],
        [0.07, 0.401, 0],
        [0, 0.401, 0],
      ],
      0.013,
      {
        sides: 7,
        phase: i,
      },
    );
    addCylinderMesh(s, kit.rubber, 0.233, 0.014, 0, 0.018, 0.027, 9);
    addTubeAlongPath(
      s,
      kit.worn,
      [
        [0.206, 0.197, 0],
        [0.166, 0.216, 0],
      ],
      0.008,
      {
        sides: 5,
      },
    );
  }
  addTorusMesh(root, kit.worn, 0, 0.196, 0, 0.205, 0.01, 24, 7).rotation.x = PI / 2;
  addCylinderMesh(root, kit.worn, 0, 0.416, 0, 0.084, 0.032, 16);
  addCylinderMesh(root, kit.bronze, 0, 0.453, 0, 0.032, 0.066, 14);
  addCylinderMesh(root, kit.beech, 0, 0.491, 0, 0.181, 0.036, 26);
  const b = (i, s) => {
    const t = infirmaryTau * i,
      e = 2.382 * s,
      c = 0.181 * cos(e * 0.64),
      a = 0.018 * gaussian(7 * (t - 2.172));
    return [c * cos(t), 0.501 + 0.044 * sin(e * 0.674) + 0.009 * sin(e * 2) + a * s, c * sin(t)];
  };
  addParametricGridMesh(root, kit.vinyl, 28, 8, b, (i, s) => {
    const [t, , e] = b(i, s);
    return upholsteryAtlasTiles[1](0.5 + t * 2, 0.5 + e * 2);
  });
  addCylinderMesh(root, kit.vinyl, 0, 0.54, 0, 0.014, 0.008, 12);
  addTorusMesh(root, kit.worn, 0, 0.505, 0, 0.182, 0.004, 26, 6).rotation.x = PI / 2;
}
function buildExaminationBed(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -8.137, 0, -26.508, 0.043);
  kit.block(-8.137, -26.508, 1.017, 2.184, 0.043);
  for (const c of [-1, 1]) {
    const a = c === 1 ? 0.884 : 1.168,
      f = c * 1.028;
    addTubeAlongPath(
      root,
      kit.chipped,
      [
        [-0.465, 0.139, f],
        [-0.465, a, f, 0.114],
        [0.465, a, f, 0.114],
        [0.465, 0.139, f],
      ],
      0.023,
      {
        sides: 10,
        phase: c,
      },
    );
    for (const l of [-1, 1]) {
      const p = l * 0.465;
      buildCaster(root, kit, p, f, 0.64 + l * 0.748 + c);
      for (const d of [0.158, 0.561]) addCylinderMesh(root, kit.worn, p, d, f, 0.027, 0.049, 10);
      kit.box(root, "rust", 12822403, p, 0.488, f * 0.949, 0.071, 0.152, 0.04);
      addHorizontalCylinder(root, kit.nickel, p, 0.489, f * 0.974, 0.013, 0.036, 7);
    }
    const u = c > 0 ? 0.666 : 0.935;
    for (let l = -4; l <= 4; l++) {
      if (c > 0 && [1, 2, -3].includes(l)) continue;
      const p = c > 0 && l === 3,
        d = l * 0.088;
      addTubeAlongPath(
        root,
        kit.chipped,
        [
          [d, 0.576, f],
          [d, 0.62, f],
          [d + (p ? 0.036 : 0), p ? 0.734 : u, f + (p ? 0.049 : 0)],
        ],
        0.008,
        {
          sides: 7,
          phase: l,
        },
      );
      addCylinderMesh(root, kit.worn, d, 0.611, f, 0.013, 0.018, 8);
    }
    for (const l of [0.586, u])
      addTubeAlongPath(
        root,
        kit.chipped,
        [
          [-0.465, l, f],
          [0.465, l, f],
        ],
        0.014,
        {
          sides: 8,
          phase: l * 13,
        },
      );
    if (c < 0) {
      const l = addRoundedSlab(root, kit.enamel, 0, 1.036, f, 0.373, 0.163, 0.024);
      l.rotation.z = 0.027;
      addPaperSheet(l, kit.form, 0, 0, 0.013, 0.114, 0.114, formCellUv(4));
      for (const p of [-1, 1]) addHorizontalCylinder(l, kit.worn, p * 0.144, 0.017, 0.016, 0.009, 0.009, 7);
    }
    kit.box(root, "iron", 8941144, c * 0.441, 0.54, 0, 0.045, 0.089, 2.04);
    kit.box(root, "paint", 9676189, c * 0.46, 0.584, 0, 0.026, 0.004, 1.939);
  }
  for (let c = 0; c < 16; c++) {
    const a = 0.118 * (c - 7.5);
    if (!(c === 2 || c === 7)) {
      kit.box(root, "wood", 8941399, 0, 0.558, a, 0.886, 0.024, 0.069);
      for (const f of [-1, 1]) {
        const u = f * 0.442;
        addCylinderMesh(root, kit.worn, u, 0.593, a, 0.008, 0.019, 6);
      }
    }
  }
  for (const c of [-0.261, 0.71]) {
    const a = [];
    for (let f = 0; f < 67; f++) {
      const u = (f / 66) * infirmaryTau * 13;
      a.push([0.418 + 0.023 * sin(u), 0.544 + 0.023 * cos(u), c + (0.146 * f) / 66]);
    }
    addTubeAlongPath(root, kit.worn, a, 0.0027, {
      sides: 4,
    });
  }
  const squatFabricMat = kit.mat("squat-fabric", 14595722, {
    ...upholsteryTextureProps,
    roughness: 0.91,
    bump: 0.67,
  });
  stitchedCushion(root, squatFabricMat, kit.twine, upholsteryAtlasTiles[0], 0.903, 0.165, 1.973, {
    cols: 16,
    rows: 24,
    edge: 0.86,
    corner: 0.049,
    phase: 5,
    indent: (c, a) =>
      0.069 * gaussian(1.63 * c - 0.091) * gaussian(2 * a + 0.071) +
      0.013 * gaussian(15 * c) * gaussian(16 * a - 11),
    warp: (c, a, f) => [0.009 * cos(a * 7), 0.006 * sin(13 * a + 0.4 * c) * (1 - f), 0.006 * sin(14 * c)],
  }).body.position.set(-0.007, 0.653, -0.005);
  const mattress = stitchedCushion(root, kit.linen, kit.twine, upholsteryAtlasTiles[3], 0.705, 0.164, 0.421, {
    cols: 18,
    rows: 13,
    corner: 0.078,
    edge: 0.183,
    swell: 0.016,
    phase: 3,
    warp: (c, a, f) => [
      0.025 * sin(4 * a + 0.621 * c) + 0.011 * a * f,
      0.009 * sin(18 * c + 1.6 * a) * cos(8 * a) - 0.029 * f,
      0.014 * cos(7 * c),
    ],
    indent: (c, a) => 0.047 * gaussian(2.777 * c) * gaussian(3 * a - 0.184),
  });
  mattress.body.position.set(-0.028, 0.815, -0.725);
  mattress.body.rotation.set(-0.166, 0.084, -0.027, "YXZ");
  const e = addPaperMoth(root, kit, 31, 0.118, 0.433, kit.journal);
  e.rotation.set(-1.594, 0.482, 0.017, "YXZ");
  e.position.set(0.194, 0.855, -0.679);
  buildDrapedBlanket(root, kit);
}
function buildDrapedBlanket(parentGroup, kit) {
  const curve = new CatmullRomCurve3(
      [
        [-0.477, 0.599, 0],
        [-0.443, 0.739, 0],
        [-0.352, 0.786, 0],
        [-0.157, 0.759, 0],
        [0.006, 0.753, 0],
        [0.231, 0.748, 0],
        [0.414, 0.772, 0],
        [0.498, 0.711, 0],
        [0.507, 0.593, 0],
        [0.524, 0.431, 0],
        [0.538, 0.283, 0],
      ].map(infirmaryVec3FromArray),
    ),
    x = (s, t) => {
      const e = 2 * s - 1,
        c = 2 * t - 1,
        a = 0.16 * gaussian(2.62 * (t - 0.046)),
        f = clamp01(s * (1 - 0.13 * t ** 4 - 0.129 * gaussian(4 * t)) + s * (1 - s) * 0.083 * sin(8 * t)),
        u = curve.getPointAt(f),
        l = curve.getTangentAt(f),
        p =
          0.021 * sin(32 * s + 7 * t + 0.942 * sin(9 * t)) +
          0.012 * sin(46 * s - 3 * t + 0.733 * cos(12 * t)) +
          0.017 * cos(26 * t - 4 * s + 0.93 * cos(7 * s)) +
          0.008 * cos(36 * t + 17 * s) +
          a * 0.528,
        d = 0.009 * (sin(8 * PI * (s + t)) ** 2 * sin(8 * PI * (s - t)) ** 2),
        g = 0.025 + p + d + 0.013 * gaussian(37 * (s - 0.343)),
        h =
          -0.396 +
          1.134 * t +
          0.054 * e -
          0.053 * sin(PI * s) * sin(2 * PI * t) +
          0.029 * sin(14 * s + 1.7 * t) +
          0.018 * cos(37 * s - 2 * t) * abs(c) ** 3,
        w =
          0.78 +
          0.169 * sin(7 * t - 3 * s) +
          0.061 * sin(24 * s - 6 * t) -
          0.296 * gaussian(12 * s - 9) * gaussian(11 * t - 4);
      return [u.x - g * l.y, u.y + g * l.x, h, [w * 0.87, w, w * 0.946]];
    },
    fabricMat = kit.mat("fabric", 6850439, {
      side: 2,
    }),
    b = kit.mat("fabric", 12960168, {
      side: 2,
    });
  addParametricGridMesh(parentGroup, fabricMat, 55, 43, x, (s, t) => [s * 2.091, t * 1.561]);
  function i(s, t) {
    const e = x(s, t);
    return [e[0] + s ** 4 * 0.004, e[1] + 0.003 * (1 - s ** 6), e[2]];
  }
  for (const s of [0, 1]) {
    const t = Array.from(
      {
        length: 56,
      },
      (c, a) => x(a / 55, s).slice(0, 3),
    );
    addTubeAlongPath(parentGroup, kit.twine, t, 0.0039, {
      sides: 5,
    });
    const e = s === 0 ? 0.025 : -0.03;
    addParametricGridMesh(
      parentGroup,
      b,
      55,
      2,
      (c, a) => i(c, s + e * a),
      (c, a) => [c * 2.088, a * 0.047],
    );
  }
  for (const s of [0, 1]) {
    const t = Array.from(
      {
        length: 44,
      },
      (e, c) => x(s, c / 43).slice(0, 3),
    );
    addTubeAlongPath(parentGroup, kit.twine, t, 0.004, {
      sides: 5,
    });
  }
  for (let s = 0; s < 21; s++) {
    const t = x(1, 0.345 + 0.015 * s).slice(0, 3),
      e = 0.027 + 0.04 * sin(s * 14) ** 2;
    addTubeAlongPath(
      parentGroup,
      s % 2 ? kit.sheet : kit.twine,
      [t, [t[0] + 0.011, t[1] - 0.016, t[2] + 0.004], [t[0] + 0.005, t[1] - e, t[2] + 0.009 * cos(s)]],
      0.0014,
      {
        sides: 3,
      },
    );
  }
}
function buildScreenPartition(parentGroup, kit) {
  const screenPath = [
      [-8.734, -25.106],
      [-8.047, -24.912],
      [-7.384, -25.143],
      [-7.139, -25.821],
    ],
    rand = kit.rng(427598);
  for (let m = 0; m < 3; m++) {
    const [b, i] = screenPath[m],
      [s, t] = screenPath[m + 1],
      e = Math.hypot(s - b, t - i),
      c = Math.atan2(i - t, s - b),
      a = addPropsGroup(parentGroup, (b + s) / 2, 0, (i + t) / 2, c);
    kit.block((b + s) / 2, (i + t) / 2, e, 0.121, c);
    const f = e * 0.5 - 0.021;
    addTubeAlongPath(
      a,
      kit.chipped,
      [
        [-f, 0.079, 0],
        [-f, 1.833, 0, 0.091],
        [f, 1.833, 0, 0.091],
        [f, 0.079, 0],
      ],
      0.0147,
      {
        sides: 8,
        phase: m * 3,
      },
    );
    addTubeAlongPath(
      a,
      kit.enamel,
      [
        [-f, 0.238, 0],
        [f, 0.238, 0],
      ],
      0.011,
      {
        sides: 7,
      },
    );
    for (const p of [-1, 1]) {
      if ((p === -1 && m === 0) || p === 1) buildCaster(a, kit, p * f, 0, 0.387 * m, 0.58);
      for (const d of [0.311, 1.621]) {
        addCylinderMesh(a, kit.worn, p * f, d, 0, 0.019, 0.067, 9);
        kit.box(a, "rust", 11510413, p * (f + 0.012), d, 0, 0.048, 0.033, 0.016);
      }
    }
    const fabricMat = kit.mat("fabric", [11385005, 11322551, 12043963][m], {
        side: 2,
      }),
      l = (p, d) => {
        const g = 2 * p - 1,
          h = 2 * d - 1,
          w = m === 1 ? 0.417 * gaussian(6 * p - 3.612) : 0,
          y = m === 2 ? 0.832 * clamp01(p * 1.33 - 0.294) ** 1.831 : 0,
          k = 1.763 - y - 0.018 * sin(19 * p + 2 * m) ** 2,
          z = d * (1 + 0.032 * sin(3 * p + 5 * d)),
          M =
            0.274 +
            0.044 * sin(7 * p + 3 * m) +
            0.029 * cos(17 * p + 13 * m) +
            w * (0.78 + 0.22 * sin(147 * p)),
          j = lerp(k, M, z),
          A = (f - 0.029) * g - 0.123 * y * (1 - d) + 0.014 * sin(7 * d + m) * g,
          T =
            0.024 * sin(PI * p) +
            (0.013 + 0.051 * z) * sin(29 * p + 1.39 * sin(4 * d) + m) +
            0.017 * cos(43 * p + 7 * d) +
            0.026 * sin(6 * p + 5 * d) +
            y * 0.158 * cos(5 * d),
          X = 0.889 - 0.359 * gaussian(18 * d - 17) - 0.29 * gaussian(8 * g + m) * gaussian(5 * h - 1.6),
          Y = gaussian(9 * p - 3 * m) * gaussian(4 * d - 3.71);
        return [A, j, T, [X, X * (0.953 - 0.278 * Y), X * (0.869 - 0.427 * Y)]];
      };
    addParametricGridMesh(a, fabricMat, 36, 25, l, (p, d) => [p * 0.918 + m * 0.11, d * 1.94]);
    for (const p of [0, 1])
      addTubeAlongPath(
        a,
        kit.twine,
        Array.from(
          {
            length: 37,
          },
          (d, g) => l(g / 36, p).slice(0, 3),
        ),
        0.004,
        {
          sides: 4,
        },
      );
    for (let p = 0; p <= 6; p++) {
      const d = (p + 0.487) / 7,
        [g, h, w] = l(d, 0),
        y = m === 2 && p >= 2,
        k = addTorusMesh(a, kit.bronze, (d - 0.5) * (2 * f - 0.071), 1.826, 0, 0.029, 0.0033, 10, 5);
      k.rotation.y = PI / 2 - 0.271;
      const [z, M] = [k.position.x, k.position.y - 0.029],
        j = y
          ? [
              [z, M, 0],
              [z - 0.012, M - 0.049, 0.015],
              [z + 0.006, M - 0.079 * p * 0.4, 0.031],
            ]
          : [
              [z, M, 0],
              [g - 0.014, h - 0.016, w],
              [g + 0.009, h - 0.003, w - 0.014],
            ];
      addTubeAlongPath(a, kit.twine, j, 0.0053, {
        sides: 5,
      });
      addTorusMesh(a, kit.worn, g, h - 0.016, w, 0.013, 0.0034, 10, 4);
    }
    if (m === 1)
      for (let p = 0; p < 19; p++) {
        const [d, g, h] = l(0.404 + 0.021 * p, 1);
        addTubeAlongPath(
          a,
          kit.ivory,
          [
            [d, g, h],
            [d + 0.01, g - 0.027, h],
            [d + 0.006, g - 0.042 - rand() * 0.118, h + 0.012],
          ],
          0.0012,
          {
            sides: 3,
          },
        );
      }
  }
}
function addFoldedSheet(parentGroup, kit, width, depth, isIron = false) {
  const rand = kit.rng(isIron ? 191 : 881),
    [i, s] = [width * 0.5, depth * 0.5],
    t = i * 0.21,
    e = -s * 0.29,
    c = [
      [-i, -s],
      [i, -s],
      [i, s],
      [-i, s],
      [-i, -s],
    ],
    a = [];
  for (let l = 0; l < 4; l++)
    for (let p = 0; p < 4; p++) {
      const d = p === 0 ? 0 : (p + 0.566 * rand()) / 4;
      a.push([lerp(c[l][0], c[l + 1][0], d), lerp(c[l][1], c[l + 1][1], d)]);
    }
  const f = a.map(([l, p]) => {
      const d = 0.24 + 0.37 * rand();
      return [lerp(t, l, d), lerp(e, p, d)];
    }),
    u = isIron
      ? kit.mat("iron", 8492176, {
          side: 2,
        })
      : kit.glass;
  for (let l = 0; l < a.length; l++) {
    if (isIron ? l === 11 || l === 13 : (l > 1 && l < 6) || l === 13 || l === 14) continue;
    const p = (l + 1) % a.length,
      d = [a[l], a[p], f[p], f[l]],
      g = (rand() - 0.5) * 0.004,
      h = (rand() - 0.5) * 0.023,
      w = addParametricGridMesh(
        parentGroup,
        u,
        1,
        1,
        (k, z) => {
          const M = d[[0, 1, 3, 2][k + 2 * z]];
          return [M[0], M[1], g + 0.002 * rand()];
        },
        (k, z) => [k * width * 0.16, z * depth * 0.42],
      );
    w.rotation.z = h;
    const y = (k, z) => [cos(h) * k - sin(h) * z, sin(h) * k + cos(h) * z, g + 0.002];
    addTubeAlongPath(parentGroup, kit.nickel, [y(...f[p]), y(...f[l]), y(...a[l])], 0.0017, {
      sides: 4,
    });
  }
}
function buildTap(parentGroup, kit, posX, posY, posZ, variant) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ, variant ? 0.231 : -0.204);
  addCylinderMesh(root, kit.nickel, 0, 0.012, 0, 0.036, 0.023, 15, 0.026);
  addCylinderMesh(root, kit.worn, 0, 0.027, 0, 0.023, 0.011, 10);
  addCylinderMesh(root, kit.nickel, 0, 0.062, 0, 0.016, 0.072, 12);
  addCylinderMesh(root, kit.worn, 0, 0.076, 0, 0.022, 0.033, 10);
  addTubeAlongPath(
    root,
    kit.nickel,
    [
      [0, 0.073, 0.01],
      [0, 0.077, 0.136, 0.041],
      [0, 0.041, 0.138],
    ],
    0.013,
    {
      sides: 10,
    },
  );
  addCylinderMesh(root, kit.worn, 0, 0.039, 0.138, 0.016, 0.019, 10);
  addCylinderMesh(root, kit.rubber, 0, 0.029, 0.138, 0.012, 0.002, 10);
  addCylinderMesh(root, kit.nickel, 0, 0.114, 0, 0.009, 0.054, 12);
  addCylinderMesh(root, kit.nickel, 0, 0.142, 0, 0.021, 0.022, 10);
  addCylinderMesh(root, kit.mat("tile", variant ? 9320228 : 2575710), 0, 0.156, 0, 0.012, 0.005, 10);
  for (let s = 0; s < 4; s++) {
    const t = addPropsGroup(root, 0, 0.136, 0, s * PI * 0.5);
    addHorizontalCylinder(t, kit.nickel, 0, 0, 0.034, 0.007, 0.041, 8);
    addHorizontalCylinder(t, kit.porcelain, 0, 0, 0.055, 0.011, 0.015, 8);
  }
}
function buildWashBasin(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -3.919, 0, -25.542, -PI * 0.5);
  kit.block(-4.221, -25.542, 0.652, 1.121);
  const porcelain = kit.porcelain,
    basinGroup = addPropsGroup(root, 0, 0.829, 0.335),
    profileRows = [
      [0.027, 0.027, -0.13, 1],
      [0.036, 0.036, -0.142, 1],
      [0.126, 0.085, -0.136, 1],
      [0.184, 0.111, -0.121, 1],
      [0.249, 0.137, -0.073, 0.92],
      [0.287, 0.165, 0.006, 0.84],
      [0.311, 0.184, 0.023, 0.72],
      [0.339, 0.212, 0.025, 0.59],
      [0.374, 0.233, 0.021, 0.497],
      [0.385, 0.241, 0.014, 0.461],
      [0.388, 0.243, -0.009, 0.466],
      [0.383, 0.242, -0.063, 0.507],
      [0.371, 0.231, -0.078, 0.525],
      [0.322, 0.208, -0.079, 0.668],
      [0.263, 0.162, -0.134, 0.73],
      [0.116, 0.082, -0.185, 0.87],
      [0.036, 0.036, -0.194, 1],
    ],
    i = (l, p) => Math.sign(l) * abs(l) ** p,
    s = (l, p, d, g) => {
      const [h, w, y, k] = profileRows[g],
        z = infirmaryTau * l,
        M = gaussian(7 * (g / 16 - 0.18)) * (0.33 + 0.233 * sin(9 * z) + 0.113 * cos(33 * z)),
        j = 0.189 * gaussian(20 * (g / 16 - 0.114));
      return [h * i(cos(z), k), y, w * i(sin(z), k), [1 - M * 0.45 - j, 1 - M * 0.61 - j, 1 - M * 0.79 - j]];
    };
  addParametricGridMesh(
    basinGroup,
    porcelain,
    53,
    profileRows.length - 1,
    s,
    (l, p) => [l * 1.554, 1 - p * 0.714],
    true,
  );
  addCylinderMesh(basinGroup, kit.worn, 0, -0.128, 0, 0.035, 0.01, 18);
  addCylinderMesh(basinGroup, kit.nickel, 0, -0.12, 0, 0.027, 0.009, 18);
  for (let l = 0; l < 5; l++)
    addCylinderMesh(
      basinGroup,
      kit.rubber,
      0.014 * sin((l * infirmaryTau) / 5),
      -0.115,
      0.014 * cos((l * infirmaryTau) / 5),
      0.004,
      0.003,
      7,
    );
  addBeveledSlabMesh(root, porcelain, 0, 0.815, 0.095, 0.771, 0.079, 0.18, 0.009);
  addRoundedSlab(root, porcelain, 0, 0.934, 0.026, 0.82, 0.253, 0.046, 0.054, 0.005);
  for (const l of [-1, 1]) {
    buildTap(root, kit, l * 0.184, 0.853, 0.098, l > 0);
    const p = l * 0.218;
    addTubeAlongPath(
      root,
      kit.worn,
      [
        [p, 0.738, 0.372],
        [p, 0.741, 0.02],
        [p, 0.476, 0.017],
        [p, 0.733, 0.36],
      ],
      0.013,
      {
        sides: 8,
      },
    );
    addTubeAlongPath(
      root,
      kit.worn,
      [
        [l * 0.184, 0.805, 0.099],
        [l * 0.184, 0.637, 0.086, 0.073],
        [l * 0.184, 0.539, 0.008],
      ],
      0.011,
      {
        sides: 8,
      },
    );
    addHorizontalCylinder(root, kit.nickel, l * 0.184, 0.539, 0.015, 0.029, 0.021, 12);
  }
  addTubeAlongPath(
    root,
    kit.nickel,
    [
      [0, 0.672, 0.335],
      [0, 0.393, 0.335, 0.164],
      [0, 0.393, 0.152, 0.096],
      [0, 0.552, 0.152, 0.073],
      [0, 0.552, 0.014],
    ],
    0.026,
    {
      sides: 12,
    },
  );
  for (const l of [0.611, 0.509]) addCylinderMesh(root, kit.worn, 0, l, 0.335, 0.035, 0.027, 10);
  addHorizontalCylinder(root, kit.worn, 0, 0.55, 0.013, 0.067, 0.041, 14);
  const t = addPropsGroup(root, 0, 1.638, 0.044);
  addRoundedSlab(t, kit.mint, 0, 0, -0.015, 0.668, 0.867, 0.04, 0.074, 0.004);
  addRoundedSlab(t, kit.rubber, 0, 0, 0.008, 0.621, 0.804, 0.009, 0.052, 0.002);
  const e = addPropsGroup(t, 0, 0.003, 0.021);
  addFoldedSheet(e, kit, 0.579, 0.747, true);
  for (const l of [-1, 1])
    for (const p of [-1, 1])
      addHorizontalCylinder(t, kit.bronze, l * 0.301, p * 0.395, 0.009, 0.006, 0.023, 6);
  addBeveledSlabMesh(root, kit.enamel, 0, 1.158, 0.089, 0.709, 0.024, 0.154, 0.005);
  const c = addPropsGroup(root, 0.164, 1.17, 0.094, 0.17);
  kit.box(c, "paper", 12493679, 0, 0.027, 0, 0.081, 0.054, 0.072);
  addPaperSheet(c, kit.form, 0, 0.027, 0.037, 0.081, 0.053, formCellUv(5));
  const a = addBeveledSlabMesh(
    root,
    kit.mat("tile", 11241837, {
      side: 2,
    }),
    -0.143,
    1.182,
    0.096,
    0.088,
    0.023,
    0.047,
    0.005,
  );
  a.rotation.order = "YXZ";
  a.rotation.y = 0.27;
  const f = addPropsGroup(root, 0.551, 1.212, 0.049);
  addTubeAlongPath(
    f,
    kit.enamel,
    [
      [-0.067, 0, 0],
      [-0.067, 0, 0.113, 0.028],
      [0.127, 0, 0.113, 0.021],
      [0.128, 0, 0],
    ],
    0.01,
    {
      sides: 7,
    },
  );
  const u = (l, p) => {
    const d = 0.023 - 0.477 * abs(2 * p - 1) ** 1.213,
      g = 0.113 + 0.043 * Math.tanh((p - 0.5) * 21) + 0.026 * sin(14 * l + 1.3 * p) * (0.48 + abs(p - 0.5)),
      h = 0.916 - 0.386 * gaussian(15 * (p - 0.95));
    return [
      0.251 * l - 0.096 + 0.026 * sin(7 * p + 2 * l),
      d + 0.015 * sin(16 * l - p * 4),
      g,
      [h, h * 0.96, h * 0.887],
    ];
  };
  addParametricGridMesh(f, kit.chalk, 17, 28, u, (l, p) => [l * 0.46, p * 1.61]);
}
function buildBottle(parentGroup, kit, posX, posY, posZ, rotationY, variant) {
  const root = addPropsGroup(parentGroup, posX, posY, posZ, rotationY),
    t = [0.034, 0.032, 0.024, 0.029][variant % 4],
    e = [0.117, 0.164, 0.129, 0.093][variant % 4],
    glossMat = kit.mat("gloss", [4203027, 3425081, 7685666, 4138524][variant % 4]);
  latheProfileMesh(
    root,
    glossMat,
    [
      [0.001, 0.002],
      [t * 0.92, 0],
      [t, 0.009],
      [t, e * 0.764],
      [t * 0.89, e * 0.808],
      [t * 0.527, e * 0.868],
      [t * 0.536, e * 0.931],
      [t * 0.62, e * 0.952],
      [t * 0.581, e * 0.974],
      [t * 0.421, e],
    ],
    10,
  );
  addCylinderMesh(root, variant % 3 ? kit.cream : kit.worn, 0, e, 0, t * 0.593, 0.018, 10);
  if (variant % 5 !== 3)
    addParametricGridMesh(
      root,
      kit.form,
      7,
      1,
      (a, f) => {
        const u = 2.76 * (a - 0.5);
        return [sin(u) * (t + 9e-4), e * (0.666 - 0.411 * f), cos(u) * (t + 9e-4)];
      },
      formCellUv(variant % 4 === 0 ? 4 : 5),
    );
}
function buildMedicineCabinet(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -3.928, 0, -27.229, -PI / 2);
  kit.block(-4.169, -27.229, 0.521, 1.432);
  const rand = kit.rng(811036),
    cabinetBody = kit.box(root, "paint", 6653315, 0, 1.159, 0.032, 1.366, 2.073, 0.039);
  cabinetBody.userData.chart = [4];
  cabinetBody.userData.density = 16;
  for (const i of [-1, 1]) {
    kit.box(root, "paint", 6653570, i * 0.668, 1.155, 0.245, 0.031, 2.099, 0.437);
    for (const s of [0.082, 0.39]) {
      addCylinderMesh(root, kit.worn, i * 0.625, 0.089, s, 0.033, 0.178, 9, 0.044);
      addCylinderMesh(root, kit.rubber, i * 0.625, 0.008, s, 0.041, 0.014, 9);
    }
    kit.box(root, "rust", 13482640, i * 0.674, 1.179, 0.459, 0.028, 2.059, 0.017);
  }
  for (const i of [0.159, 0.433, 0.731, 0.962, 1.327, 1.628, 1.916, 2.184]) {
    const s = i === 0.159 || i === 2.184 || i === 0.962;
    addBeveledSlabMesh(
      root,
      s ? kit.mint : kit.cream,
      0,
      i,
      0.251,
      s ? 1.417 : 1.324,
      s ? 0.045 : 0.018,
      s ? 0.472 : 0.368,
      0.004,
      3 * i,
    );
    kit.box(root, "rust", 8942942, 0, i - 0.006, s ? 0.483 : 0.436, s ? 1.39 : 1.309, 0.019, 0.008);
  }
  for (const i of [-1, 1]) {
    const s = i === 1,
      t = addPropsGroup(root, i * 0.664, 1.572, 0.478, i * (s ? 0.967 : 0.133)),
      e = addPropsGroup(t, -i * 0.327, 0, 0);
    if (s) {
      e.rotation.z = 0.023;
      const f = e.localToWorld(new Vector3());
      kit.block(f.x, f.z, 0.652, 0.078, -PI / 2 + t.rotation.y);
    }
    for (const f of [-1, 1]) {
      kit.box(e, "paint", 8492426, f * 0.302, 0, 0, 0.051, 1.153, 0.038);
      kit.box(e, "paint", 9674892, 0, f * 0.539, 0, 0.59, 0.071, 0.041);
      kit.box(e, "rust", 7692359, f * 0.273, 0, 0.001, 0.012, 1.044, 0.039);
      addHorizontalCylinder(e, kit.worn, f * 0.301, 0.548, 0.02, 0.005, 0.006, 6);
      addCylinderMesh(t, kit.worn, 0, f * 0.436, 0, 0.015, 0.093, 10);
    }
    if (s) addFoldedSheet(e, kit, 0.553, 1.013);
    else kit.box(e, "glass", 7376259, 0, 0, 0.002, 0.541, 1.019, 0.005);
    addTubeAlongPath(
      e,
      kit.worn,
      [
        [-i * 0.306, -0.084, 0.019],
        [-i * 0.306, -0.084, 0.069, 0.021],
        [-i * 0.306, 0.068, 0.069, 0.021],
        [-i * 0.306, 0.068, 0.018],
      ],
      0.009,
      {
        sides: 7,
      },
    );
    const c = addPropsGroup(root, i * 0.333, 0.461, 0.483);
    addRoundedSlab(c, kit.mint, 0, 0, 0, 0.65, 0.517, 0.029, 0.015, 0.003);
    addRoundedSlab(c, kit.enamel, 0, 0, 0.017, 0.552, 0.416, 0.012, 0.023, 0.002);
    addHorizontalCylinder(c, kit.worn, -i * 0.235, 0.144, 0.052, 0.021, 0.055, 10);
    if (!s) addPaperSheet(c, kit.form, 0, 0, 0.027, 0.181, 0.181, formCellUv(4));
    const a = addPropsGroup(root, i * 0.334, 0.845, s ? 0.612 : 0.445);
    kit.box(a, "paint", 5796981, 0, 0, -0.166, 0.639, 0.14, 0.322);
    addRoundedSlab(a, kit.mint, 0, 0, 0.018, 0.65, 0.171, 0.033, 0.014, 0.004);
    addTubeAlongPath(
      a,
      kit.nickel,
      [
        [-0.069, 0, 0.031],
        [-0.069, 0, 0.061, 0.014],
        [0.069, 0, 0.061, 0.014],
        [0.069, 0, 0.032],
      ],
      0.007,
      {
        sides: 6,
      },
    );
  }
  for (const i of [0.09, 0.413]) kit.box(root, "rust", 10979690, 0, 0.825, i, 0.031, 0.199, 0.037);
  for (const [i, s] of [
    [0, 0.986],
    [1, 1.337],
    [2, 1.639],
    [3, 1.926],
  ])
    for (let t = 0; t < 9; t++) {
      const e = -0.566 + 0.141 * t;
      if (rand() < 0.4) continue;
      const c = 0.207 + rand() * 0.16,
        a = Math.floor(rand() * 7);
      if (a < 3) buildBottle(root, kit, e, s, c, rand() - 0.52, a + i);
      else {
        const f = a === 4 ? 0.163 : 0.084,
          u = addPropsGroup(root, e, s, c, (rand() - 0.5) * 0.636);
        kit.box(u, "paper", 13155476, 0, f * 0.5, 0, 0.099, f, 0.123);
        addPaperSheet(u, kit.form, 0, f * 0.518, 0.063, 0.089, f * 0.812, formCellUv(a === 5 ? 4 : 5));
        kit.box(u, "paper", 10393453, -0.017, f + 0.001, 0, 0.076, 0.002, 0.122);
      }
    }
  const b = addPropsGroup(root, 0, 2.325, 0.422);
  addRoundedSlab(b, kit.worn, 0, 0, 0, 0.482, 0.244, 0.017, 0.025, 0.002);
  addPaperSheet(b, kit.form, 0, 0, 0.01, 0.46, 0.225, formCellUv(3));
  for (const i of [-1, 1]) addHorizontalCylinder(b, kit.nickel, i * 0.206, 0.003, 0.014, 0.006, 0.007, 7);
}
function buildInstrumentTrolley(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -7.287, 0, -27.784, -0.263);
  kit.block(-7.287, -27.784, 0.621, 0.471, -0.263);
  for (const u of [-1, 1]) {
    const l = u * 0.269;
    addTubeAlongPath(
      root,
      kit.chipped,
      [
        [l, 0.103, -0.187],
        [l, 0.918, -0.187, 0.063],
        [l, 0.918, 0.187, 0.063],
        [l, 0.103, 0.187],
      ],
      0.014,
      {
        sides: 8,
      },
    );
    for (const p of [-1, 1]) buildCaster(root, kit, l, p * 0.187, 0.355 * u + 0.917 * p, 0.73);
  }
  for (const u of [0.196, 0.761]) {
    addBeveledSlabMesh(root, kit.enamel, 0, u, 0, 0.572, 0.038, 0.39, 0.005);
    for (const l of [-1, 1]) kit.box(root, "rust", 11699295, 0, u + 0.024, l * 0.186, 0.523, 0.022, 0.008);
    for (const l of [-1, 1]) kit.box(root, "iron", 9468774, l * 0.255, u + 0.024, 0, 0.008, 0.022, 0.356);
  }
  tinCan(root, kit, kit, 0.141, 0.215, -0.036, 0.176, "tomato");
  labeledBottle(root, kit, kit, -0.048, 0.215, -0.091, 0.179, false, true);
  const i = addPropsGroup(root, -0.158, 0.215, 0, -0.183);
  addRoundedSlab(i, kit.cream, 0, 0.076, 0, 0.122, 0.151, 0.239);
  addPaperSheet(i, kit.form, 0, 0.077, 0.121, 0.106, 0.114, formCellUv(5));
  const s = addPropsGroup(root, -0.091, 0.782, 0.053, 0.452);
  s.scale.z = 0.648;
  latheProfileMesh(
    s,
    kit.porcelain,
    [
      [0.001, 0.001],
      [0.077, 0.002],
      [0.105, 0.007],
      [0.123, 0.062],
      [0.117, 0.067],
      [0.109, 0.063],
      [0.098, 0.013],
      [0.003, 0.009],
    ],
    24,
  );
  addTorusMesh(s, kit.trim, 0, 0.065, 0, 0.119, 0.004, 23, 5).rotation.x = PI / 2;
  for (let u = 0; u < 5; u++) {
    const l = addPropsGroup(s, 0.061 * sin(u), 0.023, 0.047 * cos(u), u);
    addParametricGridMesh(l, kit.ivory, 5, 4, (p, d) => [
      (p - 0.5) * 0.084,
      0.014 * sin(7 * p + u) * cos(8 * d + u),
      (d - 0.5) * 0.076,
    ]);
  }
  const t = addPropsGroup(root, 0.14, 0.78, -0.043);
  addCylinderMesh(t, kit.worn, 0, 0.034, 0, 0.078, 0.068, 16);
  addTorusMesh(t, kit.nickel, 0, 0.071, 0, 0.077, 0.004, 16, 5).rotation.x = PI * 0.5;
  const e = (u, l) => {
    const p = infirmaryTau * u,
      d = 0.068 + 0.01 * l + 0.0037 * cos(21 * p) + 0.0023 * sin(7 * p + 4 * l);
    return [d * sin(p), 0.067 + 0.268 * l + 0.011 * l ** 5 * cos(17 * p), d * cos(p)];
  };
  addParametricGridMesh(t, kit.ivory, 56, 8, e, (u, l) => [u * 0.53, l * 0.267], true);
  const c = addPaperMoth(t, kit, 991, 0.127, 0.567);
  c.position.set(0, 0.204, 0.085);
  c.rotation.z = 0.208;
  addTorusMesh(t, kit.wire, 0, 0.337, 0, 0.076, 0.002, 24, 4).rotation.x = PI / 2;
  buildBottle(root, kit, -0.191, 0.78, -0.105, 0.021, 1);
  const a = addPropsGroup(parentGroup, -8.509, 0, -27.948, 0.628);
  kit.block(-8.509, -27.948, 0.397, 0.397);
  for (let u = 0; u < 4; u++) {
    const l = addPropsGroup(a, 0, 0, 0, u * PI * 0.5);
    addTubeAlongPath(
      l,
      kit.chipped,
      [
        [0, 0.106, 0],
        [0.212, 0.079, 0, 0.04],
        [0.212, 0.021, 0],
      ],
      0.013,
      {
        sides: 7,
      },
    );
    addCylinderMesh(l, kit.worn, 0.212, 0.013, 0, 0.023, 0.024, 8);
  }
  addCylinderMesh(a, kit.chipped, 0, 0.684, 0, 0.017, 1.255, 10);
  addCylinderMesh(a, kit.worn, 0, 1.286, 0, 0.028, 0.084);
  addCylinderMesh(a, kit.nickel, 0, 1.657, 0, 0.011, 0.743);
  for (const u of [-1, 1])
    addTubeAlongPath(
      a,
      kit.nickel,
      [
        [0, 2.016, 0],
        [u * 0.127, 2.032, 0, 0.081],
        [u * 0.136, 1.933, 0, 0.047],
        [u * 0.214, 1.937, 0, 0.041],
        [u * 0.203, 1.986, 0],
      ],
      0.006,
      {
        sides: 7,
      },
    );
  const f = [
    [-0.071, 0.19, -0.068],
    [-0.103, 0.474, -0.019],
    [-0.079, 1.591, -0.019],
    [-0.132, 1.951, 0.008],
    [-0.179, 1.936, 0],
    [-0.186, 1.807, 0],
    [-0.174, 0.652, 0.023],
    [-0.11, 0.185, 0.021],
    [0.005, 0.051, 0.041],
  ];
  splineTubeMesh(a, kit.twine, f, 0.0037, 58, false, 5);
}
function addWallNotices(parentGroup, kit) {
  const recepPapierMat = kit.mat("recepPapier", 16775664, {
      map: "/art/graf-foyer.webp",
      roughness: 0.89,
      alphaTest: 0.43,
      side: 2,
    }),
    x = addPaperSheet(
      parentGroup,
      recepPapierMat,
      -6.856,
      1.828,
      -31.356,
      0.209,
      0.277,
      (t, e) => [(1198 + 376 * (0.039 + 0.928 * t)) / 1584, 1 - (811 + 555 * (0.037 + 0.881 * e)) / 1376],
      0.174,
      0.009,
    );
  x.children[0].userData.noBake = true;
  addHorizontalCylinder(x, kit.bronze, 0, 0.11, -0.037, 0.005, 0.111, 8);
  const m = addPropsGroup(parentGroup, -8.889, 0, -26.528, PI / 2),
    b = addRoundedSlab(m, kit.beech, 0.731, 1.996, 0.013, 0.599, 0.803, 0.028);
  b.rotation.z = -0.064;
  addPaperSheet(b, kit.form, 0, 0, 0.018, 0.559, 0.775, formCellUv(0), 0.004, 0.012);
  for (const t of [-1, 1]) addHorizontalCylinder(b, kit.bronze, t * 0.237, 0.352, 0.021, 0.007, 0.013, 6);
  addPaperSheet(m, kit.form, 1.32, 1.847, 0.009, 0.327, 0.402, formCellUv(1), 0.177, 0.029);
  const paperMat = kit.mat("paper", 4406584, {
      side: 2,
    }),
    rand = kit.rng(1335);
  for (let t = 0; t < 8; t++) {
    const e = addPropsGroup(m, -0.747 + 0.031 * t, 1.445 + 0.107 * t, 0.006);
    e.rotation.z = 0.016 + 0.017 * sin(17 * t);
    const c = t === 7 ? 4 : 8;
    for (let a = 0; a < c; a++)
      for (let f = 0; f < 5; f++) {
        if (rand() < 0.093) continue;
        const u = 0.127 * a + 0.019 * f,
          l = rand() * 0.0015 + (f === 4 ? 0.002 : 0),
          p = rand() * 0.23;
        addParametricGridMesh(
          e,
          paperMat,
          1,
          3,
          (d, g) => [
            u + 0.005 * (d - 0.5) * (1 + 0.38 * rand()) + 0.004 * rand() - g * (f === 4 ? 0.101 : p * 0.069),
            0.077 * g + 0.019 * rand(),
            l,
          ],
          (d, g) => [d * 0.009, g * 0.073],
        );
      }
  }
  for (let t = 0; t < 12; t++) {
    const e = 0.869 + 0.851 * sin(t * 1.721),
      c = 2.408 + 0.031 * t + 0.193 * sin(13 * t),
      a = addPaperMoth(
        m,
        kit,
        74 + t,
        0.061 + 0.11 * rand(),
        0.158 + 0.274 * rand(),
        t % 3 === 0 ? kit.journal : kit.ivory,
      );
    a.position.set(e, c, 0.017);
    a.rotation.z = 0.944 * sin(t);
    addHorizontalCylinder(m, kit.worn, e, c, 0.011, 0.0024, 0.027, 6);
  }
}
function scatterInfirmaryLitter(parentGroup, kit) {
  const n = [
      [-6.639, -27.953, 3.664, 3.987, 0.021, "mud"],
      [-7.897, -26.338, 1.626, 2.693, 0.037, "squalor"],
      [-6.807, -30.584, 2.683, 1.497, 0.041, "sweepings"],
      [-5.149, -26.273, 1.653, 2.413, -0.144, "mud"],
      [-4.688, -25.698, 1.278, 1.393, 0.122, "sweepings"],
      [-6.392, -25.754, 2.738, 1.551, -0.044, "grit"],
      [-4.817, -29.741, 1.517, 2.291, 0.074, "grit"],
      [-7.992, -29.679, 1.512, 2.453, 0.016, "grit"],
      [-5.014, -30.718, 1.661, 1.269, 0.107, "squalor"],
      [-5.104, -28.168, 1.584, 2.382, -0.218, "sweepings"],
    ],
    x = {
      mud: {
        alphaTest: 0.11,
        roughness: 0.63,
        opacity: 0.66,
        transparent: true,
        depthWrite: false,
      },
      grit: {
        alphaTest: 0.37,
        roughness: 0.96,
      },
      squalor: {
        alphaTest: 0.39,
        roughness: 0.88,
      },
      sweepings: {
        alphaTest: 0.39,
        roughness: 0.96,
      },
    };
  for (const [b, [i, s, t, e, c, a]] of n.entries()) {
    const f = kit.mat("litter-" + a, 13748665, {
        map: "/art/litter-" + a + ".webp",
        ...x[a],
      }),
      u = addPropsGroup(parentGroup, i, 95e-5 + 26e-5 * b, s, c),
      l = addParametricGridMesh(u, f, 1, 1, (p, d) => [t * (p - 0.5), 0, e * (d - 0.5)]);
    l.userData.noShadow = l.userData.noBake = true;
  }
  scatterFloorLitter(parentGroup, kit, kit, 78932, [
    [-7.827, -25.28, 0, 0.462, 66],
    [-4.452, -26.617, 0, 0.452, 83],
    [-7.209, -27.382, 0, 0.319, 51],
    [-5.031, -30.822, 0, 0.421, 64],
    [-6.11, -30.475, 0, 0.291, 41],
    [-7.41, -29.946, 0, 0.444, 66],
    [-4.46, -25.243, 0, 0.352, 63],
    [-6.945, -25.012, 0, 0.211, 36],
    [-8.37, -27.776, 0, 0.352, 43],
    [-8.375, -30.845, 0, 0.43, 77],
    [-5.398, -27.147, 0, 0.383, 34],
    [-6.056, -28.071, 0, 0.211, 27],
  ]);
  const rand = kit.rng(453168);
  for (let b = 0; b < 19; b++) {
    const i = -7.978 + 0.681 * rand() + b * 0.157,
      s = -30.738 + 0.634 * rand() + 0.41 * sin(i * 3) ** 2,
      t = infirmaryTau * rand();
    if (b % 3 === 1)
      litterPaperSheet(parentGroup, kit, i, 0.002, s, t, rand() < 0.5 ? 3 : 4, 0.161, 0.219, 0.009);
    else if (b % 2 === 0) {
      const e = addPaperMoth(
        parentGroup,
        kit,
        b,
        0.067 + 0.101 * rand(),
        0.13 + 0.477 * rand(),
        b % 4 ? kit.ivory : kit.journal,
      );
      e.position.set(i, 0.004, s);
      e.rotation.set(-PI / 2, t, 0, "YXZ");
    } else
      litterPaperSheet(
        parentGroup,
        {
          paper: kit.journal,
        },
        i,
        0.003,
        s,
        t,
        0,
        0.158,
        0.171,
        0.011,
        journalCellUv(b % 4),
      );
  }
  for (const [b, i, s, t] of [
    [-5.341, -26.861, 0.123, 3],
    [-7.426, -26.083, 0.362, 0],
    [-4.807, -27.042, 0.7, 1],
    [-6.37, -28.279, -0.73, 2],
    [-7.802, -27.926, 0.496, 1],
    [-5.964, -28.593, 0.218, 3],
  ])
    litterPaperSheet(
      parentGroup,
      {
        paper: kit.journal,
      },
      b,
      0.002,
      i,
      s,
      0,
      0.119,
      0.157,
      0.007,
      journalCellUv(t),
    );
  labeledBottle(parentGroup, kit, kit, -7.113, 37e-5, -26.556, 1.184, true, true);
  tinCan(parentGroup, kit, kit, -7.127, 0, -26.974, 0.861, "tomato");
  labeledBottle(parentGroup, kit, kit, -5.144, 0, -31.273, 0.04, true);
  tinCan(parentGroup, kit, kit, -5.302, 0, -30.836, 2.068, "fallen");
  labeledBottle(parentGroup, kit, kit, -4.731, 39e-5, -26.671, 0.877, false, true);
  paperTopBox(parentGroup, kit, kit, -5.994, 0.004, -30.291, -0.681, 7, 0.103, 0.065, 0.012, 2237730);
  for (let b = 0; b < 19; b++) {
    const i = -4.475 - rand() * 0.684,
      s = -27.193 + rand() * 0.739,
      t = addPropsGroup(parentGroup, i, 0.003, s, rand() * infirmaryTau),
      e = 0.021 + 0.096 * rand(),
      c = 0.057 * rand() + 0.014;
    addParametricGridMesh(t, kit.glass, 1, 1, (a, f) => [
      (a - 0.5) * e * (1 - f * 0.913),
      0.008 * a * f,
      c * f,
    ]);
    addTubeAlongPath(
      t,
      kit.nickel,
      [
        [-0.5 * e, 0, 0],
        [0.5 * e, 0, 0],
        [0.043 * e, 0.008, c],
      ],
      0.0012,
      {
        sides: 3,
      },
    );
  }
}
function buildInfirmaryRadiator(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -8.259, 0, -31.284);
  kit.block(-8.259, -31.284, 1.176, 0.363);
  for (const i of [-1, 1]) {
    const s = addPropsGroup(root, 0, 0.512 + 0.312 * i, 0);
    s.rotation.z = PI / 2;
    addCylinderMesh(s, kit.worn, 0, 0, 0, 0.038, 1.019, 13);
    for (const t of [-1, 1]) addCylinderMesh(s, kit.worn, 0, t * 0.516, 0, 0.044, 0.032, 7);
    kit.box(root, "rust", 8941390, 0.326 * i, 0.096, 0, 0.058, 0.176, 0.117);
    addBeveledSlabMesh(root, kit.worn, 0.326 * i, 0.017, 0, 0.129, 0.033, 0.184, 0.004);
  }
  for (let i = 0; i < 13; i++) {
    const s = (i - 6) * 0.075,
      t = i % 4 === 0 ? kit.chipped : kit.cream;
    for (const e of [-1, 1]) {
      const c = [
        [s, 0.816, 0],
        [s, 0.811, e * 0.107, 0.079],
        [s, 0.212, e * 0.097, 0.081],
        [s, 0.203, 0],
      ];
      addTubeAlongPath(root, t, c, 0.029, {
        sides: 6,
        phase: 2.6 * i + e,
      });
      for (const a of [0.35, 0.681]) kit.box(root, "paint", 12036749, s, a, e * 0.037, 0.021, 0.022, 0.069);
    }
    for (const e of [0.831, 0.196]) kit.box(root, "paint", 11111279, s, e, 0, 0.05, 0.058, 0.17);
  }
  for (const i of [-1, 1]) {
    const s = i * 0.559;
    addTubeAlongPath(
      root,
      kit.worn,
      [
        [i * 0.492, 0.812, 0],
        [s, 0.817, 0, 0.062],
        [s, 0.718, -0.04],
        [s, 0.205, -0.041],
        [s, 0.19, -0.186, 0.057],
      ],
      0.018,
      {
        sides: 8,
      },
    );
    addCylinderMesh(root, kit.nickel, s, 0.8, 0, 0.027, 0.093, 8);
    addCylinderMesh(root, kit.worn, s, 0.879, 0, 0.013, 0.067, 9);
    addTorusMesh(root, kit.worn, s, 0.914, 0, 0.05, 0.011, 14, 6).rotation.x = PI / 2;
    for (let t = 0; t < 3; t++) {
      const e = (infirmaryTau * t) / 3;
      addTubeAlongPath(
        root,
        kit.worn,
        [
          [s, 0.914, 0],
          [s + 0.051 * sin(e), 0.914, 0.051 * cos(e)],
        ],
        0.006,
        {
          sides: 5,
        },
      );
    }
  }
  const curve = new CatmullRomCurve3(
    [
      [0, 0.761, -0.103],
      [0, 0.881, -0.073],
      [0, 0.87, 0.059],
      [0, 0.843, 0.142],
      [0, 0.744, 0.145],
      [0, 0.534, 0.142],
      [0, 0.466, 0.172],
    ].map(infirmaryVec3FromArray),
  );
  for (let i = 0; i < 2; i++) {
    const s = (t, e) => {
      const c = curve.getPointAt(e),
        a = curve.getTangentAt(e),
        f = 0.014 * sin(11 * t + 4 * e) + 0.009 * cos(16 * t - e),
        u = 0.063 + 0.029 * gaussian(11 * e - 10);
      return [
        i * 0.146 + 0.082 + u * (2 * t - 1) + 0.041 * sin(3 * e * i - 3 * t * e) + 0.048 * e ** 5,
        c.y + a.z * f + 0.027 * sin(i + 6 * t) * e ** 7,
        c.z - a.y * f + 0.01 * i,
      ];
    };
    addParametricGridMesh(root, kit.chalk, 11, 16, s, (t, e) => [t * 0.28, e * 0.739]);
    for (const t of [0.284, 0.314])
      addParametricGridMesh(
        root,
        kit.sheet,
        11,
        1,
        (e, c) => {
          const a = s(e, t + 0.016 * c);
          return [a[0], a[1] + 0.002, a[2]];
        },
        (e, c) => [e * 0.28, c * 0.04],
      );
  }
}
function buildWallPipes(parentGroup, kit) {
  for (const [i, s, t] of [
    [-8.794, 3.717, 0],
    [-8.75, 3.526, 1],
    [-4.021, 3.732, 2],
  ]) {
    const e = [
      [i, s, -24.709],
      [i, s, -26.003],
      [i, s, -27.021],
      [i, s, -28.917],
      [i, s, -30.624],
    ];
    if (t) e.push([i, s, -31.482]);
    else e.push([i, s, -31.136, 0.223], [i, 1.121, -31.136], [i, 0.839, -31.136, 0.099], [i, 0.839, -31.299]);
    addTubeAlongPath(parentGroup, t === 1 ? kit.worn : kit.chipped, e, t === 1 ? 0.028 : 0.052, {
      sides: 11,
      phase: t * 0.681,
    });
    for (const c of [-25.192, -26.976, -28.168, -30.364]) {
      const a = t === 1 ? 0.053 : 0.071;
      addHorizontalCylinder(parentGroup, kit.worn, i, s, c, a, 0.07, 12);
      addHorizontalCylinder(parentGroup, kit.iron, i, s, c + 0.039, a * 0.944, 0.016, 13);
      kit.box(parentGroup, "rust", 8942681, i + (t === 2 ? 0.061 : -0.049), s, c, 0.094, 0.069, 0.083);
    }
  }
  for (const [i, s] of [
    [-8.881, 1],
    [-3.918, -1],
  ])
    for (const [t, e] of [
      [-31.476, -30.061],
      [-28.297, -24.729],
    ]) {
      const c = (t + e) * 0.5;
      kit.box(parentGroup, "tile", 6519671, i, 1.567, c, 0.029, 0.046, e - t);
      kit.box(parentGroup, "rust", 6574916, i + 0.004 * s, 1.54, c, 0.027, 0.009, e - t);
    }
  for (const [i, s, t] of [
    [-31.481, -8.892, -3.909],
    [-24.719, -8.884, -7.305],
    [-24.719, -5.491, -3.913],
  ])
    kit.box(parentGroup, "tile", 4745062, (s + t) * 0.5, 1.567, i, t - s, 0.046, 0.026);
  const root = addPropsGroup(parentGroup, -5.239, 0, -24.733, PI);
  addTubeAlongPath(
    root,
    kit.cream,
    [
      [0, 1.243, 0],
      [0, 3.836, 0, 0.121],
      [0, 3.841, 0.481, 0.141],
      [0.56, 3.841, 0.487],
    ],
    0.013,
    {
      sides: 8,
    },
  );
  for (const i of [1.764, 2.426, 3.27]) kit.box(root, "rust", 9728595, 0, i, 0, 0.042, 0.026, 0.043);
  addRoundedSlab(root, kit.mint, 0, 1.316, 0.012, 0.123, 0.193, 0.055, 0.013, 0.003);
  addHorizontalCylinder(root, kit.worn, 0, 1.317, 0.042, 0.05, 0.026, 16);
  addHorizontalCylinder(root, kit.porcelain, 0, 1.317, 0.052, 0.043, 0.027, 16);
  const x = addRoundedSlab(root, kit.rubber, 0, 1.317, 0.081, 0.017, 0.058, 0.035, 0.005, 0.002);
  x.rotation.z = 0.744;
  for (const i of [-1, 1])
    addHorizontalCylinder(root, kit.worn, 0, 1.314 + 0.073 * i, 0.042, 0.005, 0.007, 6);
  const m = addPropsGroup(parentGroup, -5.086, 3.269, -26.346, 0.145);
  for (const i of [-1, 1]) {
    const s = 0.512 * i;
    addCylinderMesh(m, kit.worn, 0, 0.756, s, 0.044, 0.043, 12);
    addTubeAlongPath(
      m,
      kit.wire,
      [
        [0, 0.735, s],
        [0, 0.106, s],
      ],
      0.0048,
      {
        sides: 6,
      },
    );
    addCylinderMesh(m, kit.worn, 0, 0.108, s, 0.028, 0.063, 10);
    kit.box(m, "paint", 9606784, 0, 0.021, 0.683 * i, 0.289, 0.148, 0.026);
    for (const e of [-1, 1])
      addHorizontalCylinder(m, kit.cream, 0.067 * e, -0.023, i * 0.649, 0.024, 0.048, 10);
    const t = kit.box(m, "paint", 12960424, 0.124 * i, 0.035, 0, 0.011, 0.133, 1.376);
    t.rotation.z = 0.474 * i;
  }
  addBeveledSlabMesh(m, kit.cream, 0, 0.092, 0, 0.207, 0.064, 1.349, 0.004);
  addHorizontalCylinder(m, kit.mat("gloss", 14210761), 0.067, -0.023, 0, 0.019, 1.284, 14);
  for (let i = 0; i < 16; i++) {
    if (i === 4 || i === 6) continue;
    const s = 0.086 * (i - 7.5),
      t = max(0, 0.29 - abs(s + 0.227));
    addTubeAlongPath(
      m,
      kit.wire,
      [
        [-0.154, -0.027, s],
        [-0.129, -0.069 - t * 0.577, s + 0.21 * t, 0.022],
        [0.132, -0.069, s, 0.025],
        [0.152, -0.029, s],
      ],
      0.004,
      {
        sides: 5,
      },
    );
  }
  for (const i of [-1, 1])
    addTubeAlongPath(
      m,
      kit.worn,
      [
        [0.128 * i, -0.067, -0.682],
        [0.131 * i, -0.067, 0.681],
      ],
      0.0062,
      {
        sides: 6,
      },
    );
  splineTubeMesh(
    m,
    kit.rubber,
    [
      [0.005, 0.112, 0.188],
      [0.217, 0.397, 0.206],
      [0.352, 0.611, 0.196],
      [0.505, 0.698, 0.161],
      [0.877, 0.693, 0.12],
      [0.919, 0.437, 0.102],
    ],
    0.008,
    28,
    false,
    5,
  );
  const b = addPropsGroup(m, -0.065, -0.023, -0.621);
  for (const i of [-1, 1])
    splineTubeMesh(
      b,
      kit.rubber,
      [
        [0.009 * i, 0, 0],
        [0.023 * i, -0.06, 0.021],
        [0.068 * i, -0.181, 0.037],
        [0.049 * i, -0.24 + 0.022 * i, 0.081],
      ],
      0.0033,
      11,
      false,
      4,
    );
}
function buildSurgicalLamp(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -8.106, 0, -25.937, -0.23);
  addCylinderMesh(root, kit.mint, 0, 4.013, 0, 0.135, 0.071, 20, 0.158);
  addCylinderMesh(root, kit.worn, 0, 3.978, 0, 0.068, 0.12, 12);
  addCylinderMesh(root, kit.chipped, 0, 3.631, 0, 0.036, 0.68, 12);
  for (const [m, b, i] of [
    [0, 3.321, 0.079],
    [0.458, 3.131, 0.061],
    [0.26, 2.839, 0.052],
  ]) {
    addHorizontalCylinder(root, kit.enamel, m, b, 0, i, 0.106, 15);
    addHorizontalCylinder(root, kit.worn, m, b, 0.058, i * 0.66, 0.031, 10);
    addHorizontalCylinder(root, kit.bronze, m, b, 0.074, i * 0.31, 0.018, 7);
  }
  for (const m of [-1, 1]) {
    const b = m * 0.0361;
    addTubeAlongPath(
      root,
      kit.chipped,
      [
        [0, 3.321, b],
        [0.458, 3.131, b],
        [0.26, 2.839, b],
      ],
      0.019,
      {
        sides: 8,
      },
    );
    addTubeAlongPath(
      root,
      kit.nickel,
      [
        [0.26, 2.819, b],
        [0.26, 2.751, m * 0.29, 0.067],
        [0.26, 2.457, m * 0.291],
      ],
      0.014,
      {
        sides: 8,
      },
    );
  }
  const x = addPropsGroup(root, 0.26, 2.471, 0, -0.153);
  x.rotation.order = "YXZ";
  x.rotation.z = 1.069;
  latheProfileMesh(
    x,
    kit.mint,
    [
      [0.012, 0.21],
      [0.086, 0.199],
      [0.152, 0.167],
      [0.212, 0.139],
      [0.252, 0.086],
      [0.269, 0.031],
      [0.266, -0.008],
      [0.254, -0.014],
      [0.246, 0.009],
      [0.233, 0.051],
      [0.192, 0.092],
      [0.107, 0.145],
      [0.001, 0.15],
    ],
    29,
  );
  addTorusMesh(x, kit.worn, 0, -0.008, 0, 0.265, 0.011, 31, 7).rotation.x = PI / 2;
  addCylinderMesh(x, kit.nickel, 0, 0.077, 0, 0.019, 0.212, 11);
  addCylinderMesh(x, kit.rubber, 0, -0.055, 0, 0.023, 0.091, 10);
  addCylinderMesh(x, kit.worn, 0, -0.104, 0, 0.029, 0.017, 10);
  for (let m = 0; m < 5; m++) {
    const b = (infirmaryTau * m) / 5,
      i = addPropsGroup(x, 0.15 * sin(b), 0, 0.15 * cos(b)),
      s = addTorusMesh(i, kit.nickel, 0, 0.017, 0, 0.081, 0.009, 15, 6);
    s.rotation.x = PI / 2;
    addCylinderMesh(i, kit.worn, 0, 0.061, 0, 0.071, 0.072, 11, 0.041);
    if (m === 2) addCylinderMesh(i, kit.rubber, 0, 0.026, 0, 0.061, 0.012, 11);
    else
      latheProfileMesh(
        i,
        kit.mat("gloss", 12233100),
        [
          [0.004, -0.016],
          [0.036, -0.007],
          [0.055, 0.001],
          [0.069, 0.013],
          [0.073, 0.026],
        ],
        16,
      );
  }
  splineTubeMesh(
    root,
    kit.rubber,
    [
      [0.028, 3.546, 0.014],
      [0.147, 3.27, 0.022],
      [0.428, 3.077, 0.041],
      [0.267, 2.763, 0.048],
      [-0.028, 2.549, 0.101],
      [0.135, 2.56, 0.092],
    ],
    0.0068,
    21,
    false,
    6,
  );
}
function buildCardboardBoxes(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -4.55, 0, -30.906, -0.174);
  kit.block(-4.55, -30.906, 0.948, 0.833, -0.174);
  const rand = kit.rng(42718);
  for (const [t, [e, c, a, f]] of [
    [0.174, 0, -0.186, 0.029],
    [0.167, 0.311, -0.194, -0.124],
    [-0.256, 0, -0.011, 0.036],
    [0.127, 0, 0.232, 0.057],
  ].entries()) {
    const u = addPropsGroup(root, e, c, a, f),
      l = [13215869, 9597777, 7963253, 11372381][t];
    for (const g of [-1, 1]) {
      kit.box(u, "paper", l, 0.183 * g, 0.143, 0, 0.006, 0.285, 0.327);
      kit.box(u, "paper", l, 0, 0.143, 0.167 * g, 0.371, 0.285, 0.006);
      kit.box(u, "paper", 9791559, 0.158 * g, 0.142, 0.171, 0.037, 0.282, 0.002);
    }
    const p = addPropsGroup(u, 0, 0.167, 0.172);
    p.rotation.z = 0.063 * sin(t);
    addPaperSheet(p, kit.form, 0, 0, 0.003, 0.17, 0.061, formCellUv(3));
    if (t === 0) {
      kit.box(u, "paper", 13016679, 0, 0.295, 0, 0.384, 0.032, 0.346);
      continue;
    }
    kit.box(u, "paper", 9667173, 0, 0.123, 0, 0.361, 0.238, 0.319);
    for (let g = 0; g < 14; g++) {
      const h = 0.0205 * (g - 6.5),
        w = 0.104 + 0.063 * rand(),
        y = addPropsGroup(u, 0.013 * sin(t + g), 0.179 + w * 0.59, h);
      y.rotation.x = -0.043 - 0.161 * rand();
      y.rotation.z = 0.032 * sin(9 * t + g);
      kit.box(y, "paper", [12429943, 8228728, 13745043, 9738645, 14068844][g % 5], 0, 0, 0, 0.314, w, 0.019);
      kit.box(y, "paper", 12233096, -0.121 + 0.067 * (g % 4), w * 0.5, 0, 0.072, 0.022, 0.013);
      if (g % 3 === 0)
        addPaperSheet(
          y,
          g % 2 ? kit.paper : kit.journal,
          0,
          w * 0.31,
          0.011,
          0.297,
          0.097,
          g % 2 ? ephemeraAtlasTiles[3] : journalCellUv(2),
        );
    }
    const d = addPropsGroup(u, t % 2 ? 0.185 : -0.185, 0.285, 0);
    d.rotation.z = t % 2 ? -1.98 : 2.083;
    kit.box(d, "paper", l, 0, 0.058, 0, 0.006, 0.116, 0.318);
  }
  const m = addPropsGroup(parentGroup, -8.13, 0, -30.672, 0.182);
  kit.block(-8.13, -30.672, 0.74, 0.428, 0.182);
  const squatHideMat = kit.mat("squat-hide", 10520419, {
      ...upholsteryTextureProps,
      roughness: 0.576,
      bump: 0.86,
    }),
    i = stitchedCushion(m, squatHideMat, kit.worn, upholsteryAtlasTiles[1], 0.706, 0.214, 0.412, {
      cols: 11,
      rows: 7,
      edge: 0.916,
      swell: 0.003,
      corner: 0.046,
      cordRadius: 0.006,
      underside: true,
    });
  i.body.position.y = 0.107;
  for (const t of [-1, 1]) {
    kit.box(m, "fabric", 6438957, t * 0.23, 0.214, 0, 0.032, 0.009, 0.417);
    for (const e of [-1, 1]) kit.box(m, "fabric", 6438957, t * 0.23, 0.107, 0.208 * e, 0.032, 0.214, 0.009);
    addRoundedSlab(m, kit.bronze, t * 0.23, 0.125, 0.211, 0.066, 0.059, 0.013, 0.009, 0.002);
    addHorizontalCylinder(m, kit.worn, t * 0.23, 0.125, 0.221, 0.008, 0.009, 7);
  }
  addTubeAlongPath(
    m,
    kit.worn,
    [
      [-0.077, 0.148, 0.207],
      [-0.077, 0.125, 0.282, 0.043],
      [0.077, 0.125, 0.282, 0.043],
      [0.077, 0.148, 0.207],
    ],
    0.012,
    {
      sides: 8,
    },
  );
  const s = addPaperSheet(m, kit.form, -0.059, 0.22, 0.043, 0.146, 0.107, formCellUv(2), -0.242, 0.003);
  s.rotation.x = -PI / 2;
}
function buildCoatRack(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -4.722, 0, -24.89, PI);
  kit.block(-4.722, -24.89, 0.773, 0.306);
  kit.box(root, "wood", 9466713, 0, 2.1, -0.141, 0.886, 0.094, 0.069);
  for (const e of [-1, 0, 1]) {
    const c = e * 0.351;
    addHorizontalCylinder(root, kit.nickel, c, 2.106, -0.099, 0.028, 0.025, 9);
    addTubeAlongPath(
      root,
      kit.worn,
      [
        [c, 2.102, -0.109],
        [c, 2.042, -0.024, 0.044],
        [c, 2.117, 0.012],
      ],
      0.009,
      {
        sides: 7,
      },
    );
  }
  addTubeAlongPath(
    root,
    kit.wire,
    [
      [0, 1.937, 0],
      [0, 2.059, 0.013, 0.046],
      [0.031, 2.098, 0.004, 0.046],
      [0.059, 2.063, -0.016],
    ],
    0.0048,
    {
      sides: 6,
    },
  );
  addTubeAlongPath(
    root,
    kit.beech,
    [
      [-0.284, 1.812, 0],
      [-0.046, 1.95, 0, 0.048],
      [0.064, 1.948, 0, 0.055],
      [0.277, 1.814, 0],
    ],
    0.017,
    {
      sides: 7,
    },
  );
  const fabricMat = kit.mat("fabric", 15263190, {
      side: 2,
    }),
    i = kit.mat("fabric", 11515560, {
      side: 2,
    }),
    s = (e, c, a) => {
      const f = PI * e,
        u = 0.247 + 0.023 * c + 0.021 * sin(c * 4.716) - 0.019 * gaussian(7 * c - 3),
        l = 0.11 * gaussian(7 * c) + 0.079 * c ** 4,
        p =
          0.015 * cos(23 * e + 0.42 * sin(c * 7) + a) +
          0.009 * sin(35 * e + c * 4) +
          0.003 * cos(44 * e - 11 * c),
        d = a * ((u + p) * sin(f) + l * e - 0.017 * e) + 0.033 * c * c * sin(1 + e * 3),
        g = 1.957 - 0.127 * sin(f) - 0.128 * e ** 5,
        h = 0.94 - 0.28 * gaussian(6 * c - 5.73) - 0.159 * gaussian(e * 8 - 5.3) * gaussian(7 * c - 2),
        w = lerp(g, 0.786 + 0.027 * a, c) + 0.024 * c ** 3 * cos(f * 7 + a),
        y = -(0.087 + p) * cos(f) + 0.019 * sin(2.897 * c + e * 2) * c + 0.005 * a * e;
      return [d, w, y, [h, h * (1 - 0.092 * c), h * (1 - 0.186 * c)]];
    };
  for (const e of [-1, 1]) {
    addParametricGridMesh(
      root,
      fabricMat,
      23,
      22,
      (u, l) => s(u, l, e),
      (u, l) => [u * 0.92, l * 1.22],
    );
    const c = Array.from(
      {
        length: 23,
      },
      (u, l) => s(1, l / 22, e).slice(0, 3),
    );
    addTubeAlongPath(root, kit.twine, c, 0.0038, {
      sides: 4,
    });
    addParametricGridMesh(
      root,
      kit.chalk,
      5,
      11,
      (u, l) => {
        const p = s(1, l * 0.367, e),
          d = u * (0.079 - 0.061 * l);
        return [p[0] + e * d, p[1] + u * 0.059 * (1 - l), p[2] + 0.01 + 0.017 * sin(PI * u)];
      },
      (u, l) => [u * 0.147, l * 0.612],
    );
    const a = (u, l) => {
      const p = infirmaryTau * u,
        d = 0.074 + 0.011 * cos(5 * p + 2 * l) + 0.005 * sin(4 * p - 4 * l) - 0.027 * l ** 2,
        g = 1.801 - 0.594 * l + 0.052 * cos(p) * (1 - l) ** 3 + 0.061 * max(0, e) * l;
      return [
        ...[
          e * (0.222 + 0.062 * l + 0.052 * sin(PI * l) + d * cos(p)),
          g,
          0.015 + 0.044 * l + d * 0.83 * sin(p),
        ],
        [1 - 0.296 * l * l, 0.956 - 0.348 * l * l, 0.879 - 0.379 * l * l],
      ];
    };
    addParametricGridMesh(root, fabricMat, 16, 15, a, (u, l) => [u * 0.684, l * 0.81]);
    addParametricGridMesh(
      root,
      i,
      16,
      2,
      (u, l) => {
        const p = a(u, 0.939 + 0.061 * l);
        return [p[0] + 0.003 * cos(infirmaryTau * u) * e, p[1], p[2] + 0.003 * sin(infirmaryTau * u)];
      },
      (u, l) => [u * 0.417, l * 0.067],
    );
    const f = Array.from(
      {
        length: 17,
      },
      (u, l) => a(l / 16, 1).slice(0, 3),
    );
    addTubeAlongPath(root, kit.twine, f, 0.003, {
      sides: 4,
    });
    addParametricGridMesh(
      root,
      kit.chalk,
      9,
      7,
      (u, l) => {
        const p = s(0.704 + 0.194 * u, 0.515 + 0.147 * l, e);
        return [p[0] + 0.006 * e, p[1], p[2] + 0.012 + 0.009 * sin(u * PI) * sin(l * PI)];
      },
      (u, l) => [u * 0.171, l * 0.174],
    );
  }
  for (let e = 0; e < 5; e++) {
    if (e === 2) continue;
    const [c, a, f] = s(0.979, 0.286 + 0.092 * e, 1);
    addHorizontalCylinder(root, kit.porcelain, c, a, f + 0.004, 0.01, 0.006, 8);
    addHorizontalCylinder(root, kit.worn, c, a, f + 0.008, 0.002, 0.003, 6);
  }
  const t = addPaperSheet(root, kit.form, -0.119, 1.612, 0.096, 0.073, 0.06, formCellUv(4), 0.174, 0.004);
  t.rotation.y = -0.153;
}
function buildWallFan(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -4.619, 2.812, -31.443);
  addRoundedSlab(root, kit.mint, 0, 0, -0.013, 0.804, 0.821, 0.056, 0.069, 0.004);
  addHorizontalCylinder(root, kit.rubber, 0, 0, 0.038, 0.351, 0.049, 32);
  addTorusMesh(root, kit.worn, 0, 0, 0.051, 0.365, 0.021, 32, 8);
  for (const b of [-1, 1])
    for (const i of [-1, 1])
      addHorizontalCylinder(root, kit.worn, b * 0.351, i * 0.354, 0.018, 0.014, 0.017, 7);
  const paintMat = kit.mat("paint", 9871513, {
      side: 2,
    }),
    m = addPropsGroup(root, 0, 0, 0.077);
  for (let b = 0; b < 5; b++) {
    const i = addPropsGroup(m);
    i.rotation.z = (b * infirmaryTau) / 5 + 0.216;
    addParametricGridMesh(
      i,
      paintMat,
      4,
      8,
      (s, t) => [
        (s - 0.5) * (0.076 + 0.163 * sin(t * 2.489)) + 0.147 * t * t,
        0.063 + 0.249 * t - 0.066 * s ** 3 * t ** 5,
        0.028 * (s - 0.5) + 0.011 * t + 0.023 * gaussian(6 * s - 5) * gaussian(t * 7 - 4),
      ],
      (s, t) => [s * 0.23, t * 0.37],
    );
  }
  addHorizontalCylinder(root, kit.worn, 0, 0, 0.096, 0.081, 0.079, 18);
  addHorizontalCylinder(root, kit.enamel, 0, 0, 0.127, 0.057, 0.055, 13);
  addHorizontalCylinder(root, kit.bronze, 0, 0, 0.158, 0.016, 0.027, 6);
  for (let b = 0; b < 6; b++) {
    const i = 0.075 + b * 0.054;
    addTorusMesh(root, kit.worn, 0, 0, 0.176 - 0.143 * i, i, 0.0048, 21, 5);
  }
  for (let b = 0; b < 13; b++) {
    const i = (infirmaryTau * b) / 13;
    if (!(b === 4 || b === 5))
      addTubeAlongPath(
        root,
        kit.wire,
        [
          [0.073 * sin(i), 0.073 * cos(i), 0.165],
          [0.354 * sin(i), 0.354 * cos(i), 0.122],
          [0.365 * sin(i), 0.365 * cos(i), 0.054],
        ],
        0.004,
        {
          sides: 5,
        },
      );
  }
  splineTubeMesh(
    root,
    kit.rubber,
    [
      [-0.257, -0.379, 0.003],
      [-0.312, -0.416, 0.028],
      [-0.282, -0.626, 0.044],
      [-0.217, -0.861, 0.054],
      [-0.29, -1.247, 0.018],
      [-0.181, -1.551, 0.048],
    ],
    0.0045,
    24,
    false,
    5,
  );
  addRoundedSlab(root, kit.cream, -0.179, -1.612, 0.041, 0.117, 0.127, 0.044, 0.009, 0.002);
  addHorizontalCylinder(root, kit.rubber, -0.181, -1.617, 0.068, 0.035, 0.01, 12);
}
function buildFloorDrainAndBandage(parentGroup, kit) {
  const root = addPropsGroup(parentGroup, -4.779, 0, -25.564, 0.074);
  addCylinderMesh(root, kit.worn, 0, 0.0017, 0, 0.122, 0.0034, 23);
  addCylinderMesh(root, kit.rubber, 0, 0.0036, 0, 0.101, 0.0015, 22);
  addTorusMesh(root, kit.nickel, 0, 0.0055, 0, 0.105, 0.0046, 23, 5).rotation.x = PI / 2;
  for (let t = -6; t <= 6; t++) {
    const e = t * 0.015,
      c = 2 * sqrt(0.105 * 0.105 - e * e);
    kit.box(root, "rust", 13615012, e, 0.0057, 0, 0.009, 0.004, c);
  }
  for (const t of [0, 2.1, 4.2])
    addCylinderMesh(root, kit.nickel, 0.113 * sin(t), 0.0048, 0.113 * cos(t), 0.005, 0.0033, 6);
  const x = addPropsGroup(parentGroup, -4.607, 0.001, -27.726, -0.243),
    m = addPropsGroup(x, 0, 0.046, 0);
  m.rotation.x = PI / 2;
  latheProfileMesh(
    m,
    kit.chalk,
    [
      [0.014, -0.044],
      [0.043, -0.043],
      [0.045, -0.042],
      [0.045, 0.044],
      [0.041, 0.043],
      [0.014, 0.042],
      [0.013, 0.041],
      [0.013, -0.044],
    ],
    15,
  );
  for (const t of [-1, 1]) {
    const e = [];
    for (let c = 0; c < 39; c++) {
      const a = c / 38,
        f = 7.6 * PI * a,
        u = 0.043 - 0.03 * a;
      e.push([u * cos(f), t * 0.043, u * sin(f)]);
    }
    addTubeAlongPath(m, kit.ivory, e, 0.0017, {
      sides: 3,
    });
  }
  const curve = new CatmullRomCurve3(
      [
        [0, 0.003, 0],
        [-0.103, 0.004, -0.027],
        [-0.279, 0.009, -0.058],
        [-0.36, 0.007, -0.021],
        [-0.488, 0.009, 0.093],
        [-0.619, 0.011, 0.203],
        [-0.696, 0.006, 0.225],
        [-0.804, 0.012, 0.197],
        [-0.915, 0.007, 0.117],
        [-0.956, 0.009, 0.109],
      ].map(infirmaryVec3FromArray),
    ),
    i = (t, e) => {
      const c = 2 * t - 1,
        a = curve.getPointAt(e),
        f = curve.getTangentAt(e),
        u = 0.041 * c + 0.005 * e * e * cos(e * 33 + c),
        l = 0.021 * gaussian(28 * e - 9 + 0.56 * c) + 0.014 * gaussian(42 * e - 24 - 0.86 * c),
        p = 0.819 - 0.26 * gaussian(9 * e - 6.57) - 0.18 * gaussian(7 * e - 1);
      return [
        a.x - f.z * u,
        a.y + l + 0.003 * sin(33 * e + c) * c ** 2,
        a.z + f.x * u,
        [p, p * 0.91, p * 0.731],
      ];
    };
  addParametricGridMesh(x, kit.chalk, 5, 47, i, (t, e) => [t * 0.154, e * 1.78], true);
  for (let t = 0; t < 7; t++) {
    const e = i(t / 6, 1).slice(0, 3);
    addTubeAlongPath(
      x,
      kit.twine,
      [
        e,
        [e[0] - 0.021, e[1] + 0.006, e[2]],
        [e[0] - 0.029 - 0.014 * sin(7 * t), 0.003, e[2] + 0.009 * cos(t)],
      ],
      0.0013,
      {
        sides: 3,
      },
    );
  }
  const s = addPropsGroup(parentGroup, -4.53, 0.036, -27.907, 0.548);
  kit.box(s, "paper", 11967079, 0, 0, 0, 0.132, 0.072, 0.088);
  addPaperSheet(s, kit.form, 0, 0.037, 0, 0.118, 0.074, formCellUv(5)).rotation.x = -PI / 2;
  for (const t of [-1, 1]) {
    const e = addPropsGroup(s, -0.066, 0, t * 0.041);
    e.rotation.y = t * 0.718;
    kit.box(e, "paper", 10652261, -0.021, 0, 0, 0.042, 0.069, 0.002);
  }
}
function buildInfirmary(parentGroup, ctx) {
  const kit = createInfirmaryKit(ctx);
  buildHangingMoths(parentGroup, kit);
  buildConsultationDesk(parentGroup, kit);
  buildStool(parentGroup, kit);
  buildExaminationBed(parentGroup, kit);
  buildScreenPartition(parentGroup, kit);
  buildWashBasin(parentGroup, kit);
  buildMedicineCabinet(parentGroup, kit);
  buildInstrumentTrolley(parentGroup, kit);
  addWallNotices(parentGroup, kit);
  scatterInfirmaryLitter(parentGroup, kit);
  buildInfirmaryRadiator(parentGroup, kit);
  buildWallPipes(parentGroup, kit);
  buildSurgicalLamp(parentGroup, kit);
  buildCardboardBoxes(parentGroup, kit);
  buildCoatRack(parentGroup, kit);
  buildWallFan(parentGroup, kit);
  buildFloorDrainAndBandage(parentGroup, kit);
}
const { atan2, hypot } = Math,
  showersTau = 2 * PI,
  ironColor = 10197379,
  fixtureBronzeColor = 12162144,
  creamColor = 15129532,
  roomMinX = -14.5,
  roomMaxX = -9.1,
  roomMaxZ = -17.9,
  roomMinZ = -31.5,
  showersHalfPi = PI / 2,
  showersVec3FromArray = (values) => new Vector3(...values);
function showersAddGroup(parentGroup, posX = 0, posY = 0, posZ = 0, rotationY = 0) {
  const group = new Group();
  group.position.set(posX, posY, posZ);
  group.rotation.set(0, rotationY, 0, "YXZ");
  parentGroup.add(group);
  return group;
}
function buildGeometryFromArrays(positions, uvs, indices, colors) {
  const geometry = new BufferGeometry(),
    b = (i, s, t = 3) => geometry.setAttribute(i, new Float32BufferAttribute(s, t));
  b("position", positions);
  b("uv", uvs, 2);
  if (colors) b("color", colors);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function showersTransformUvs(geometry, uOffset, vOffset, uScale, vScale) {
  const b = geometry.attributes.uv;
  for (let i = 0; i < b.count; i++) b.setXY(i, uOffset + uScale * b.getX(i), vOffset + vScale * b.getY(i));
  return geometry;
}
function markChartTarget(object, chart = true, coating = 0) {
  object.userData.chart = chart;
  object.userData.density = 16;
  if (coating) object.userData.coating = coating;
  return object;
}
function markDecal(object, renderOrder = 2) {
  object.userData.noShadow = object.userData.noBake = true;
  object.userData.decal = true;
  object.renderOrder = renderOrder;
  return object;
}
const showerAtlasRegions = {
  enamel: ["annex-enamel", 0.5045, 0.504, 0.491, 0.492],
  silver: ["annex-mirror", 0.0045, 0.504, 0.491, 0.492],
  terry: ["gallery-lin", 0.508, 0.507, 0.486, 0.486],
  stripe: ["gallery-lin", 0.006, 0.006, 0.487, 0.486],
  fret: ["gallery-faience", 0.001, 0.011, 0.998, 0.212],
  sun: ["gallery-faience", 0.001, 0.242, 0.998, 0.23],
  heron: ["showers-heron", 0.002, 0.003, 0.996, 0.994],
  plate: ["showers-plate", 0, 0, 1, 1],
};
function createShowerKit(ctx, seed) {
  const rand = ctx.rng(seed),
    between = (d, g) => d + (g - d) * rand(),
    pick = (d) => d[floor(rand() * d.length)],
    { box: box, rod: rod, block: block } = ctx,
    t = {
      "annex-enamel": {
        map: "/art/annex-surfaces.webp",
        roughness: 0.54,
        metalness: 0.06,
        side: 2,
      },
      "annex-mirror": {
        map: "/art/annex-surfaces.webp",
        roughness: 0.39,
        metalness: 0.48,
        side: 2,
      },
      "gallery-lin": {
        map: "/art/gallery-lin.webp",
        normalMap: "/art/gallery-lin-n.webp",
        roughness: 0.96,
        bump: 0.48,
        side: 2,
      },
      "gallery-faience": {
        map: "/art/gallery-faience.webp",
        normalMap: "/art/gallery-faience-n.webp",
        roughness: 0.39,
        bump: 0.69,
        side: 0,
      },
      "showers-heron": {
        map: "/art/showers-heron.webp",
        normalMap: "/art/showers-heron-n.webp",
        roughness: 0.35,
        bump: 0.624,
      },
      "showers-plate": {
        map: "/art/showers-plate.webp",
        roughness: 0.43,
        metalness: 0.065,
      },
      roofLeach: {
        map: "/art/roof-weather.webp",
        side: 2,
        roughness: 0.98,
        alphaTest: 0.018,
        transparent: true,
        opacity: 0.637,
        depthWrite: false,
      },
    };
  function place(d, g, h, w, y = 0, k = 0, z = 0) {
    if (showerAtlasRegions[h]) {
      const [j, ...A] = showerAtlasRegions[h];
      showersTransformUvs(g, ...A);
      h = j;
    }
    const M = new Mesh(g, ctx.mat(h, w, t[h]));
    M.position.set(y, k, z);
    d.add(M);
    return M;
  }
  function slab(d, g, h, w, y, k, z, M, j, A) {
    if (!showerAtlasRegions[g]) return box(d, g, h, w, y, k, z, M, j);
    const T = new BoxGeometry(z, M, j);
    if (A) showersTransformUvs(T, ...A);
    return place(d, T, g, h, w, y, k);
  }
  function tube(d, g, h, w, y, k, z = 6) {
    const M = new CatmullRomCurve3(w.map(showersVec3FromArray)),
      j = new TubeGeometry(M, k, y, z, false);
    if (!showerAtlasRegions[g]) showersTransformUvs(j, rand(), rand(), M.getLength(), y * showersTau);
    return place(d, j, g, h);
  }
  function turn(d, g, h, w, y, k, z, M = 12) {
    const j = new LatheGeometry(
      z.map((A) => new Vector2(...A)),
      M,
    );
    j.normalizeNormals();
    if (!showerAtlasRegions[g]) {
      const A = z.map((T) => T[1]);
      showersTransformUvs(j, rand(), rand(), max(...z.map((T) => T[0])) * showersTau, max(...A) - min(...A));
    }
    return place(d, j, g, h, w, y, k);
  }
  function ring(d, g, h, w, y, k, z, M, j = 14, A = 5) {
    const T = new TorusGeometry(z, M, A, j);
    return place(d, showersTransformUvs(T, rand(), rand(), z * showersTau, M * showersTau), g, h, w, y, k);
  }
  function footprint(d, g, h, w, y) {
    d.updateWorldMatrix(true, false);
    const k = showersVec3FromArray([g, 0, h]).applyMatrix4(d.matrixWorld),
      { elements: z } = d.matrixWorld;
    block(k.x, k.z, w, y, atan2(z[8], z[10]));
  }
  function patch(d, g, h, w, y, k, z = 0, M = 0, j = 16773085) {
    const A = new PlaneGeometry(y, k),
      T = rand() > 0.5;
    showersTransformUvs(
      A,
      (z % 2) * 0.5 + 0.008 + (T ? 0.484 : 0),
      (z < 2 ? 0.5 : 0) + 0.006,
      T ? -0.484 : 0.484,
      0.488,
    );
    const X = markDecal(place(d, A, "roofLeach", j, g, h, w));
    X.rotation.z = M;
    return X;
  }
  return {
    kit: ctx,
    rand: rand,
    between: between,
    pick: pick,
    place: place,
    box: box,
    rod: rod,
    slab: slab,
    tube: tube,
    turn: turn,
    ring: ring,
    footprint: footprint,
    patch: patch,
    block: block,
  };
}
function buildValveHandle(kit, parentGroup, posX, posY, posZ, rotationX, small = false) {
  const { turn: turn, rod: rod, place: place } = kit,
    c = showersAddGroup(parentGroup, posX, posY, posZ);
  c.rotation.x = rotationX;
  if (small) c.scale.setScalar(0.81);
  turn(
    c,
    "iron",
    12887924,
    0,
    0,
    0,
    [
      [0.093, 0],
      [0.101, 0.003],
      [0.101, 0.012],
      [0.099, 0.015],
      [0.092, 0.018],
      [0.082, 0.031],
      [0.059, 0.047],
      [0.035, 0.056],
      [0.029, 0.064],
      [0.028, 0.076],
      [0.018, 0.081],
    ],
    18,
  );
  rod(c, "metal", 9466965, [0, 0.072, 0], [0, 0.094, 0], 0.021, 8);
  rod(c, "metal", 9339748, [0, -0.001, 0], [0, 0.008, 0], 0.094, 18);
  rod(c, "metal", 5456682, [0, -0.004, 0], [0, 0.001, 0], 0.009, 6);
  const positions = [],
    uvs = [],
    indices = [];
  for (const [l, p] of [6, 12, 18, 24].entries())
    for (let d = 0; d < p; d++) {
      const g = ((d + 0.25 * l) * showersTau) / p,
        h = 0.021 + l * 0.019,
        w = positions.length / 3,
        y = sin(g) * h,
        k = cos(g) * h;
      for (let z = 0; z < 4; z++) {
        const M = cos(z * showersHalfPi + g),
          j = sin(z * showersHalfPi + g);
        positions.push(y + 0.0024 * M, -0.00142, k + 0.0024 * j);
        uvs.push(M * 0.0024, j * 0.0024);
      }
      indices.push(w, w + 1, w + 2, w, w + 2, w + 3);
    }
  place(c, buildGeometryFromArrays(positions, uvs, indices), "matte", 2367510);
}
function buildPipeFlange(kit, parentGroup, posX, posY, posZ, size, color, rotationZ = 0) {
  const { rod: rod, ring: ring } = kit,
    c = showersAddGroup(parentGroup, posX, posY, posZ);
  c.rotation.z = rotationZ;
  rod(c, "metal", 8217918, [0, 0, -0.057], [0, 0, 0], size * 0.14);
  rod(c, "metal", 13016679, [0, 0, -0.015], [0, 0, 0.012], size * 0.24, 6);
  ring(c, "iron", color, 0, 0, 0, size, 0.12 * size, 15);
  for (let a = 0; a < 5; a++) {
    const f = (a * showersTau) / 5;
    rod(c, "iron", color, [0, 0, 0], [size * cos(f), size * sin(f), 0], 0.083 * size, 5);
  }
}
function buildPipeValve(kit, parentGroup, posX, posY, posZ, isPlain, colors) {
  const { rod: rod, turn: turn } = kit,
    e = showersAddGroup(parentGroup, posX, posY, posZ);
  turn(
    e,
    "rust",
    15255961,
    0,
    0,
    0,
    [
      [0.057, -0.003],
      [0.059, 0.004],
      [0.055, 0.012],
      [0.036, 0.022],
      [0.031, 0.034],
      [0.031, 0.046],
    ],
    12,
  ).rotation.x = showersHalfPi;
  rod(e, "metal", 11376238, [0, 0, 0.036], [0, 0, 0.059], 0.034, 6);
  if (isPlain) {
    rod(e, "matte", 2695707, [0, 0, 0.056], [0, 0, 0.061], 0.017);
    rod(e, "rust", 12819571, [0.003, 0, 0.051], [0.01, -0.007, 0.078], 0.006, 5);
  } else {
    rod(e, "iron", 12038030, [0, 0, 0.055], [0, 0, 0.084], 0.017, 10);
    rod(e, "metal", 11967351, [0, 0, 0.077], [0, 0, 0.104], 0.037, 12);
    rod(e, "gloss", colors, [0, 0, 0.1], [0, 0, 0.108], 0.027, 12);
  }
}
function buildRiserPipe(kit, parentGroup, variant, offsetX = 0.47, heightOffset = 0) {
  const { rod: rod, tube: tube, box: box, patch: patch, pick: pick, between: between } = kit,
    a = variant === 1 ? 10192477 : 13221527,
    f = 2.208 + heightOffset;
  rod(
    parentGroup,
    variant === 1 ? "rust" : "iron",
    a,
    [0, 0.314, 0.067],
    [0, variant === 2 ? 1.686 : f - 0.122, 0.067],
    0.0175,
    9,
  );
  for (const p of [0.607, 1.598, f - 0.257])
    if (!(variant === 2 && p > 1.68)) {
      box(parentGroup, "iron", 9732711, 0, p, 0.033, 0.024, 0.036, 0.066);
      rod(parentGroup, "iron", 10455398, [0, p - 0.012, 0.067], [0, p + 0.016, 0.067], 0.024);
      for (const d of [-1, 1])
        rod(parentGroup, "metal", 7558711, [0.029 * d, p, 0], [0.029 * d, p, 0.014], 0.006, 5);
      patch(parentGroup, 0, p - 0.115, 0.0022, between(0.118, 0.249), 0.326, 2);
    }
  rod(parentGroup, "rust", 15385224, [0, 1.01, 0.067], [0, 1.137, 0.067], 0.033, 8);
  for (const p of [0.996, 1.129, 0.287])
    rod(parentGroup, "metal", fixtureBronzeColor, [0, p, 0.067], [0, p + 0.026, 0.067], 0.033, 6);
  rod(parentGroup, "iron", 10783330, [0, 1.083, 0], [0, 1.083, 0.099], 0.038, 10);
  buildPipeValve(kit, parentGroup, 0, 1.083, 0.094, variant === 2, pick([9804662, 12627328, 4481372]));
  const u = showersAddGroup(parentGroup, 0, 1.68, 0.067, variant === 1 ? -0.243 : 0);
  if (variant === 2) {
    rod(u, "matte", 2959388, [0, 0, 0], [0, 0.008, 0], 0.011);
    patch(parentGroup, 0.01, 1.797, 0.002, 0.22, 0.71, 2);
    return;
  }
  const l = offsetX - 0.067;
  tube(
    u,
    "iron",
    a,
    [
      [0, f - 1.837, 0],
      [0, f - 1.746, 0.015],
      [0, f - 1.692, 0.071],
      [0, f - 1.687, l - 0.12],
      [0, f - 1.717, l - 0.038],
      [0, f - 1.774, l - 0.009],
      [0, f - 1.815, l],
    ],
    0.0177,
    13,
    9,
  );
  rod(u, "metal", 10454624, [0, f - 1.756, l - 0.014], [0, f - 1.823, l], 0.021, 8);
  buildValveHandle(kit, u, 0, f - 1.891, l, variant === 1 ? -0.22 : -0.0685);
  if (variant === 1) patch(parentGroup, -0.04, 1.177, 0.0023, 0.47, 1.79, 3);
}
function buildPipeBracket(kit, parentGroup, posX, posZ, bracketLength, flag = false) {
  const { rod: rod, box: box, between: between } = kit,
    e = showersAddGroup(parentGroup, posX, 0, posZ);
  box(e, "rust", 12686952, 0, 0.004, 0, bracketLength + 0.032, 0.008, 0.201);
  box(e, "matte", 1907476, 0, 0.0081, 0, bracketLength, 0.001, 0.171);
  for (const a of [-1, 1]) {
    box(e, "iron", 12036737, 0, 0.008, a * 0.086, bracketLength + 0.019, 0.009, 0.012);
    box(e, "metal", 6903876, 0, 0.009, a * 0.042, bracketLength, 0.003, 0.006);
  }
  const c = Math.round(bracketLength / 0.032);
  for (let a = 0; a < c; a++) {
    const f = ((a + 0.5) * bracketLength) / c - bracketLength / 2;
    if (flag && abs(f) < 0.136) continue;
    const u = box(e, a % 5 ? "iron" : "rust", a % 3 ? 12039059 : 14997163, f, 0.013, 0, 0.017, 0.007, 0.176);
    u.userData.uvOffset = [between(0.1, 1), 0.3];
    if (flag && abs(f) < 0.162) u.rotation.y = 0.122;
  }
  for (const a of [-1, 1]) {
    box(e, "iron", ironColor, (a * bracketLength) / 2, 0.01, 0, 0.026, 0.014, 0.188);
    for (const f of [-0.068, 0.068])
      rod(
        e,
        "metal",
        4797986,
        [(a * bracketLength) / 2, 0.014, f],
        [(a * bracketLength) / 2, 0.02, f],
        0.006,
        6,
      );
  }
}
function buildShowerBank(parentGroup, kit) {
  const root = showersAddGroup(parentGroup, roomMaxX, 0, -24.65, -showersHalfPi);
  root.name = "Batterie de douches";
  const { rod: rod, box: box, footprint: footprint, patch: patch, between: between } = kit;
  rod(root, "iron", 10853497, [-3.482, 0.313, 0.067], [1.895, 0.313, 0.067], 0.028, 10);
  rod(root, "rust", 14792063, [1.849, 0, 0.067], [1.849, 0.347, 0.067], 0.032, 10);
  rod(root, "rust", 12754289, [-3.459, 0.314, 0.067], [-3.459, 4.049, 0.067], 0.032, 10);
  rod(root, "iron", 9729875, [-3.343, 0, 0.097], [-3.343, 4.049, 0.097], 0.022);
  for (const t of [0.181, 0.527, 1.987, 3.717]) {
    box(root, "iron", 6836538, -3.396, t, 0.037, 0.239, 0.038, 0.071);
    rod(root, "iron", 9269584, [-3.459, t - 0.027, 0.067], [-3.459, t + 0.027, 0.067], 0.047);
    patch(root, -3.356, t - 0.052, 0.002, 0.277, 0.239, 2);
  }
  buildPipeFlange(kit, root, -3.459, 1.403, 0.151, 0.093, 11818553);
  for (const [t, e] of [0, -1.41, -2.82, 1.41].entries()) {
    const c = showersAddGroup(root, e);
    buildRiserPipe(kit, c, [0, 1, 0, 2][t]);
    footprint(c, 0, 0.092, 0.146, 0.207);
    for (const u of [-0.056, 0.055])
      rod(c, "metal", fixtureBronzeColor, [u - 0.014, 0.313, 0.067], [u + 0.014, 0.313, 0.067], 0.035, 6);
    patch(c, 0.063, 0.742, 0.0013, 0.746, 1.371, t === 3 ? 2 : 0);
    patch(c, 0.405, 0.261, 0.0024, 0.51, 0.51, 3);
    buildPipeBracket(kit, c, 0, 0.47, 1.353, t === 1);
    if (t === 2) continue;
    const f = showersAddGroup(c, 0.298, 0.918, 0.044);
    footprint(c, 0.298, 0.094, 0.186, 0.19);
    rod(f, "metal", 11705202, [0, 0, -0.042], [0, 0, 0.052], 0.014);
    kit.slab(f, "enamel", creamColor, 0, 0, 0.094, 0.174, 0.017, 0.141);
    for (const u of [-1, 1]) box(f, "iron", 11905936, u * 0.079, 0.009, 0.094, 0.009, 0.015, 0.142);
    if (t === 1) box(f, "gloss", 10391136, -0.012, 0.019, 0.106, 0.066, 0.023, 0.042, 0.149);
    patch(c, 0.313, 0.791, 0.0019, 0.207, 0.33, 2);
  }
  footprint(root, -3.397, 0.084, 0.257, 0.185);
  for (let t = 0; t < 7; t++) {
    const e = between(0.17, 0.61);
    patch(root, between(-3.129, 1.82), between(2.38, 3.26), 0.0025, e, between(0.68, 1.281), 0);
  }
}
function buildRainShower(parentGroup, kit) {
  const { turn: turn, rod: rod, box: box, tube: tube, ring: ring, footprint: footprint } = kit,
    root = showersAddGroup(parentGroup, -12.537, 0, -20.56, 0.252);
  root.name = "Pomme de pluie";
  footprint(root, 0, 0, 0.54, 0.54);
  turn(
    root,
    "concrete",
    11311478,
    0,
    0,
    0,
    [
      [0.337, 0],
      [0.337, 0.047],
      [0.309, 0.065],
      [0.283, 0.072],
      [0.281, 0.105],
      [0.239, 0.112],
    ],
    12,
  );
  turn(
    root,
    "iron",
    7903116,
    0,
    0,
    0,
    [
      [0.249, 0.073],
      [0.245, 0.133],
      [0.224, 0.145],
      [0.199, 0.181],
      [0.193, 0.259],
      [0.164, 0.286],
      [0.151, 0.332],
      [0.128, 0.424],
      [0.117, 0.84],
      [0.127, 0.892],
      [0.179, 0.926],
      [0.172, 0.994],
      [0.15, 1.005],
      [0.15, 1.233],
      [0.128, 1.259],
      [0.093, 1.292],
      [0.083, 1.928],
      [0.092, 1.962],
      [0.111, 2.104],
      [0.131, 2.129],
      [0.133, 2.226],
      [0.117, 2.257],
      [0.096, 2.279],
      [0.067, 2.313],
      [0.023, 2.322],
      [0.011, 2.324],
    ],
    20,
  );
  for (const [e, c, a] of [
    [0.132, 0.248, 0.019],
    [0.287, 0.171, 0.025],
    [0.88, 0.141, 0.029],
    [0.98, 0.19, 0.021],
    [1.226, 0.164, 0.021],
    [1.291, 0.113, 0.01],
    [2.125, 0.144, 0.019],
    [2.222, 0.143, 0.022],
  ])
    rod(root, "metal", 9008459, [0, e, 0], [0, e + a, 0], c, 20);
  for (let e = 0; e < 16; e++) {
    const c = showersAddGroup(root, 0, 0, 0, (showersTau * e) / 16);
    rod(c, e % 5 ? "iron" : "rust", 9349782, [0, 0.299, 0.157], [0, 0.881, 0.123], 0.012, 5);
    if (e % 2 === 0) {
      rod(c, "iron", 7967878, [0, 1.274, 0.095], [0, 2.112, 0.093], 0.011, 5);
      rod(c, "metal", 6836275, [0, 0.111, 0.227], [0, 0.159, 0.227], 0.015, 6);
    }
  }
  turn(
    root,
    "metal",
    8876106,
    0,
    2.321,
    0,
    [
      [0.033, 0],
      [0.033, 0.017],
      [0.017, 0.03],
      [0.031, 0.066],
      [0.026, 0.091],
      [0.001, 0.101],
    ],
    10,
  );
  for (let e = 0; e < 4; e++) {
    const c = showersAddGroup(root, 0, 0, 0, showersHalfPi * e),
      a = e === 2;
    buildPipeValve(kit, c, 0, 1.118, 0.147, a, [12568234, 4548447, 9536096, 12627328][e]);
    for (const u of [-1, 1]) {
      rod(c, "metal", 8943454, [u * 0.079, 1.037, 0.122], [u * 0.079, 1.037, 0.137], 0.008, 6);
      rod(c, "metal", 8943454, [u * 0.079, 1.186, 0.122], [u * 0.079, 1.186, 0.137], 0.008, 6);
    }
    const f = showersAddGroup(c, 0, 2.181, 0, e === 3 ? 0.168 : 0);
    rod(f, "iron", 11048046, [0, 0, 0.125], [0, 0, 0.193], 0.044, 10);
    rod(f, "metal", fixtureBronzeColor, [0, 0, 0.178], [0, 0, 0.207], 0.037, 6);
    if (a) {
      rod(f, "matte", 2760985, [0, 0, 0.205], [0, 0, 0.208], 0.021, 10);
      tube(
        f,
        "rust",
        13083264,
        [
          [0, -0.214, 0.095],
          [0, -0.221, 0.196],
          [-0.032, -0.288, 0.283],
          [-0.094, -0.416, 0.304],
        ],
        0.009,
        8,
      );
    } else {
      tube(
        f,
        "iron",
        12037250,
        [
          [0, 0, 0.188],
          [0, 0.011, 0.351],
          [0, 0.011, 0.561],
          [0, -0.013, 0.628],
          [0, -0.057, 0.666],
          [0, -0.094, 0.674],
        ],
        0.0235,
        12,
        10,
      );
      tube(
        f,
        "iron",
        7968129,
        [
          [0, -0.214, 0.095],
          [0, -0.197, 0.242],
          [0, -0.138, 0.356],
          [0, -0.005, 0.473],
        ],
        0.013,
        8,
      );
      ring(f, "iron", 11836273, 0, -0.084, 0.238, 0.068, 0.009).rotation.y = showersHalfPi;
      rod(f, "metal", 12558708, [0, -0.092, 0.674], [0, -0.064, 0.668], 0.029);
      buildValveHandle(kit, f, 0, -0.171, 0.678, e === 3 ? -0.173 : -0.047);
    }
    if (e === 2) {
      rod(c, "rust", 9862480, [0, 0.227, 0.157], [0, 0.227, 0.254], 0.039, 6);
      buildPipeFlange(kit, c, 0, 0.227, 0.291, 0.081, 7053455, 0.276);
    }
    buildPipeBracket(kit, c, 0, 0.698, 1.237, e === 3);
    box(c, "lagoon", 10725787, 0, 0.003, 0.826, 1.599, 0.006, 0.052);
    box(c, "tile", 8938808, 0, 0.003, 0.864, 1.697, 0.006, 0.012);
  }
}
function buildHeronMural(parentGroup, kit) {
  const { box: box, slab: slab, rod: rod, patch: patch } = kit,
    root = showersAddGroup(parentGroup, -11.954, 2.167, roomMinZ);
  root.name = "Le héron des marais";
  const s = 3.478,
    t = 1.739;
  markChartTarget(box(root, "screed", 10193263, 0, 0, 0.023, s + 0.176, t + 0.175, 0.046), [0, 1, 2, 3]);
  markChartTarget(slab(root, "heron", 15985631, 0, 0, 0.051, s, t, 0.017), [4]).userData.density = 20;
  for (const e of [-1, 1]) {
    box(root, "tile", 4283220, 0, e * (t / 2 + 0.033), 0.057, s + 0.132, 0.062, 0.032);
    box(root, "tile", 4348245, e * (s / 2 + 0.033), 0, 0.055, 0.064, t, 0.031);
    box(root, "tile", 12692085, e * (s / 2 + 0.072), 0, 0.051, 0.021, t + 0.155, 0.026);
    box(root, "tile", 12165991, 0, e * (t / 2 + 0.071), 0.053, s + 0.113, 0.021, 0.027);
    box(root, "iron", fixtureBronzeColor, 0, e * (t / 2 + 0.011), 0.062, s + 0.014, 0.008, 0.031);
    for (const c of [-1, 1]) {
      const a = e * (s / 2 + 0.034),
        f = c * (t / 2 + 0.032);
      box(root, "tile", 12167016, a, f, 0.074, 0.054, 0.054, 0.017).rotation.z = PI / 4;
      rod(root, "iron", 6379325, [a, f, 0.078], [a, f, 0.089], 0.01, 6);
    }
  }
  for (const [e, c, a, f, u] of [
    [-1.071, 0.41, 0.731, 0.889, 0],
    [-1.177, 0.074, 0.184, 1.36, 2],
    [0.176, -0.655, 0.344, 0.385, 3],
    [1.481, -0.154, 0.286, 0.944, 0],
  ])
    patch(root, e, c, 0.0609, a, f, u);
}
function buildCubicle(kit, parentGroup, index) {
  const {
      box: box,
      rod: rod,
      patch: patch,
      slab: slab,
      footprint: footprint,
      between: between,
      pick: pick,
    } = kit,
    c = index === 2,
    a = 2;
  footprint(parentGroup, 0, a * 0.5, 0.184, a + 0.017);
  function f(p, d, g) {
    const w = markChartTarget(
      box(
        parentGroup,
        "lagoon",
        index === 4 ? 12696484 : 14275515,
        0,
        (0.055 + g) / 2,
        (p + d) / 2,
        0.125,
        g - 0.055,
        d - p,
      ),
      [0, 1, 2, 4, 5],
      8,
    );
    w.userData.uvOffset = [index * 0.237 + p, 0.055];
  }
  f(0, c ? 1.25 : a, 1.925);
  box(parentGroup, "tile", 5532249, 0, 0.052, a * 0.5, 0.14, 0.104, a);
  const u = c ? 1.25 : a,
    l = c ? 5 : 8;
  for (let p = 0; p < l; p++) {
    const d = p * 0.25 + 0.125,
      g = box(parentGroup, "ivory", pick([13942433, 13285011, 15785653]), 0, 1.952, d, 0.153, 0.055, 0.248);
    g.userData.uvOffset = [between(0.281, 1.093), between(0.1, 0.79)];
    if (c && p === l - 1) g.rotation.x = 0.063;
  }
  for (const p of [-1, 1]) {
    const d = showersAddGroup(parentGroup, p * 0.0625, 0, u * 0.5, p * showersHalfPi);
    slab(d, "fret", 13482640, 0, 1.625, 0.008, u - 0.008, 0.151, 0.017, [0, 0, u / 2.5, 1]);
    for (const w of [1.535, 1.713]) box(d, "tile", 5531743, 0, w, 0.009, u, 0.025, 0.02);
    for (let w = 0; w < 4; w++) {
      const y = between(0.193, 0.614);
      patch(
        d,
        between(0.053 - (u - y) / 2, (u - y) / 2 - 0.053),
        between(0.408, 0.905),
        0.002,
        y,
        between(0.451, 0.78),
        pick([0, 2, 3]),
        between(-0.12, 0.12),
      );
    }
    const g = showersAddGroup(parentGroup, p * 0.063, 0, a - 0.269, p * showersHalfPi),
      h = c ? 0.904 : 1.817;
    rod(g, "iron", 8483415, [0, h, 0], [0, h, 0.019], 0.033, 8);
    kit.tube(
      g,
      "iron",
      11899751,
      [
        [0, h, 0.013],
        [0, h, 0.061],
        [0, h + 0.016, 0.081],
        [0, h + 0.049, 0.084],
      ],
      0.008,
      6,
    );
    patch(g, 0.018, h - 0.071, 0.003, 0.138, 0.176, 2);
  }
  if (c) {
    for (const [p, d] of [1.8, 1.55, 1.425, 1.175, 1.175, 1.05].entries()) {
      const g = 1.25 + p * 0.125;
      f(g, g + 0.125, d);
      for (let h = 0; h < 5; h++) {
        const w = box(
          parentGroup,
          "screed",
          pick([13737073, 11045731, 14003077]),
          between(-0.036, 0.036),
          d + 0.008,
          g + between(0.018, 0.107),
          between(0.031, 0.083),
          between(0.038, 0.106),
          between(0.012, 0.065),
        );
        w.rotation.x = between(-0.51, 0.51);
        w.rotation.z = between(-0.36, 0.36);
        w.userData.uvOffset = [between(0.2, 0.82), kit.rand()];
      }
    }
    kit.tube(
      parentGroup,
      "rust",
      12551766,
      [
        [0.024, 1.662, 1.432],
        [0.025, 1.579, 1.519],
        [0.009, 1.647, 1.601],
        [0.044, 1.618, 1.683],
      ],
      0.007,
      7,
    );
    kit.tube(
      parentGroup,
      "rust",
      13206624,
      [
        [-0.024, 1.425, 1.578],
        [-0.012, 1.508, 1.657],
        [-0.033, 1.434, 1.816],
        [-0.06, 1.248, 1.862],
      ],
      0.006,
      8,
    );
  } else {
    for (const p of [-1, 1])
      rod(
        parentGroup,
        "tile",
        9865066,
        [p * 0.049, 0.072, a - 0.005],
        [p * 0.049, 1.961, a - 0.005],
        0.023,
        8,
      );
    for (let p = 0; p < 7; p++) {
      const d = 0.1 + 0.25 * p,
        g = box(
          parentGroup,
          "ivory",
          p === 3 ? 13941655 : 15260614,
          0,
          d + 0.123,
          a + 0.003,
          0.088,
          0.247,
          0.017,
        );
      g.userData.uvOffset = [index * 0.173, p * 0.25];
    }
    rod(parentGroup, "iron", 8942168, [0, 1.862, 1.894], [0, 2.104, 1.894], 0.022);
    rod(parentGroup, "iron", 11768684, [0, 1.976, 1.894], [0, 1.993, 1.894], 0.041);
  }
}
function placeGridSurface(kit, parentGroup, material, color, columns, rows, pointFn, skipFn) {
  const positions = [],
    uvs = [],
    indices = [],
    colors = [];
  for (let u = 0; u <= rows; u++)
    for (let l = 0; l <= columns; l++) {
      const p = l / columns,
        d = u / rows,
        [g, h, w, y = 1, k = p, z = d] = pointFn(p, d, l, u);
      positions.push(g, h, w);
      colors.push(y, y, y);
      uvs.push(k, z);
      if (l && u && !(skipFn && skipFn(p, d, l, u))) {
        const M = u * (columns + 1) + l;
        indices.push(M - columns - 2, M - columns - 1, M, M, M - 1, M - columns - 2);
      }
    }
  const f = buildGeometryFromArrays(positions, uvs, indices, colors);
  if (skipFn) {
    const u = f.attributes.normal;
    for (let l = 0; l < u.count; l++) {
      if (!u.getX(l) && !u.getY(l) && !u.getZ(l)) u.setXYZ(l, 0, 0, 1);
    }
  }
  return kit.place(parentGroup, f, material, color);
}
function buildHangingTowel(kit, parentGroup, n, posX, posY, color, isStriped) {
  const root = showersAddGroup(parentGroup, posX, posY, 1.894),
    t = isStriped ? 7 : 5,
    e = t * 6,
    c = 19,
    a = Array.from(
      {
        length: e + 1,
      },
      () => kit.between(0.012, isStriped ? 0.151 : 0.055),
    ),
    u = placeGridSurface(
      kit,
      root,
      isStriped ? "stripe" : "terry",
      color,
      e,
      c,
      (l, p, d) => {
        const g = 1 - p,
          h = g ** 0.52,
          w = l * showersTau * t + 0.39 * g * sin(7 * l + g),
          y = sin(w) + 0.291 * g * cos(w + 2.316),
          k = isStriped ? 0.276 * max(0, l - 0.53) * 2 : 0,
          z = g ** 9 * (a[d] + 0.014 * sin(l * 22.4)),
          M = 0.044 * y * (0.33 + h) + 0.073 * sin(l * 6.107 + g * 2.7) * h,
          j =
            (l - 0.5) * (n + (isStriped ? 0.147 : 0.041) * h) +
            (isStriped ? 0.0542 : 0.0242) * h * sin(2.064 * l + g),
          A = -0.043 - 0.027 * (1 - cos(w)) * 0.5 - 1.752 * g - 0.012 * g * y - k * (1 - g) + z,
          T = (0.835 + 0.144 * y - 0.157 * g * g) * (1 - 0.341 * g ** 6);
        return [j, A, M, T];
      },
      (l, p, d, g) =>
        isStriped &&
        ((d === 6 && g < 5) ||
          (d === 31 && g < 3) ||
          (d === 21 && g === 7) ||
          ((l - 0.284) ** 2 + (p - 0.186) ** 2 < 0.0019 && g < 5) ||
          (l - 0.694) ** 2 + (p - 0.438) ** 2 < 0.0017),
    );
  for (let l = 0; l <= t; l++) {
    const p = (l / t - 0.5) * n;
    if (!(isStriped && l > t * 0.53))
      kit.ring(root, "iron", 12293724, p, -0.011, 0, 0.035, 0.0036, 10, 4).rotation.y = showersHalfPi;
  }
  for (let l = 0; l < 9; l++) {
    const p = 1 + floor(kit.rand() * (e - 1)),
      d = u.geometry.attributes.position,
      g = d.getX(p),
      h = d.getY(p),
      w = d.getZ(p);
    kit.rod(
      root,
      "fabric",
      13087636,
      [g, h, w],
      [g + kit.between(-0.026, 0.018), h - kit.between(0.021, 0.116), w - 0.004],
      0.002,
      4,
    );
  }
  kit.footprint(root, isStriped ? 0.029 : 0.013, 0, n + (isStriped ? 0.097 : 0.054), 0.116);
}
function buildCubicleRow(parentGroup, kit) {
  const { box: box, rod: rod, patch: patch, tube: tube, footprint: footprint, between: between } = kit,
    root = showersAddGroup(parentGroup, roomMinX, 0, -22.575, showersHalfPi);
  root.name = "Cabines sous les vasistas";
  rod(root, "iron", 10128746, [0, 0.313, 0.059], [5.396, 0.313, 0.059], 0.026, 9);
  for (let e = 0; e <= 4; e++) buildCubicle(kit, showersAddGroup(root, e * 1.35), e);
  rod(root, "iron", 8553575, [-0.041, 2.079, 1.894], [1.591, 2.079, 1.894], 0.018);
  rod(root, "iron", 10393453, [3.323, 2.079, 1.894], [5.441, 2.079, 1.894], 0.018);
  tube(
    root,
    "rust",
    15257239,
    [
      [1.58, 2.079, 1.894],
      [2.013, 2.039, 1.884],
      [2.453, 2.01, 1.923],
      [2.876, 2.036, 1.903],
      [3.33, 2.079, 1.894],
    ],
    0.0175,
    18,
    8,
  );
  for (let e = 0; e < 4; e++) {
    const c = showersAddGroup(root, 0.675 + 1.35 * e),
      f = e !== 2 ? 1 : -1,
      u = showersAddGroup(c, -0.6125 * f, 0, 0.754, f * showersHalfPi);
    buildRiserPipe(kit, u, [1, 0, 2, 0][e], 0.526, e === 2 ? -0.089 : -0.053);
    footprint(u, 0, 0.076, 0.143, 0.174);
    rod(u, "iron", 11967351, [0, 0.313, 0.067], [f * 0.701, 0.313, 0.067], 0.02);
    buildPipeBracket(kit, c, 0, 0.798, 0.638, e === 0);
    patch(c, 0.048, 0.321, 0.0027, 0.891, 0.61, 3);
    patch(c, -0.219, 1.01, 0.0019, 0.619, 0.957, e === 1 ? 2 : 0);
    if (e === 0) buildHangingTowel(kit, c, 0.132, -0.506, 2.079, 9674124, false);
    if (e === 2) buildHangingTowel(kit, c, 0.943, 0.004, 2.031, 12695204, true);
    if (e === 3) {
      tube(
        c,
        "iron",
        13088904,
        [
          [-0.32, 1.092, 0.014],
          [-0.329, 1.09, 0.113],
          [-0.257, 1.038, 0.171],
          [0.309, 0.747, 0.124],
          [0.349, 0.723, 0.049],
        ],
        0.015,
        10,
        8,
      );
      for (const l of [-0.32, 0.32]) {
        rod(c, "rust", 13545098, [l, 1.092, 0], [l, 1.092, 0.023], 0.036);
        patch(c, l, 1.03, 0.003, 0.184, 0.582, 2);
      }
    }
    for (const l of [-0.569, 0.569]) box(c, "tile", 7366481, l, 0.055, 0.857, 0.063, 0.078, 1.657);
    for (let l = 0; l < (e === 1 ? 4 : e === 3 ? 6 : 0); l++)
      kit.ring(c, "iron", 12094295, 0.5 - 0.058 * l, 2.065, 1.894, 0.032, 0.003, 9, 4).rotation.y =
        showersHalfPi + between(-0.94, 0.229);
  }
}
function placeEnamelTub(kit, parentGroup, profile, color, isNarrow = false) {
  const positions = [],
    uvs = [],
    indices = [],
    colors = [],
    c = (a, f) => (abs(a) < 1e-8 ? 0 : Math.sign(a) * abs(a) ** f);
  for (const [a, [f, u, l, p, d, g = 0]] of profile.entries()) {
    const h = isNarrow ? 0.215 : 0.58,
      w = positions.length / 3,
      y = [];
    for (let z = 0; z <= 64; z++) {
      const M = (z / 64 - 0.5) * showersTau,
        j = f * c(sin(M), h) + g,
        A = u * c(cos(M), h),
        T = isNarrow ? 0.0011 * sin(M * 11.1) : 0.0014 * cos(M * 15),
        X = l + T;
      positions.push(j, X, A);
      const Y = p * (0.975 + 0.025 * sin(z * 0.72 + 0.961 * a));
      colors.push(Y, Y * (0.949 + 0.051 * p), Y * (0.87 + 0.13 * p));
      if (z) {
        y.push(y[z - 1] + hypot(j - positions[positions.length - 6], A - positions[positions.length - 4]));
        if (a) indices.push(w + z - 64 - 2, w + z - 64 - 1, w + z, w + z - 64 - 2, w + z, w + z - 1);
      } else y.push(0);
    }
    const k = y.at(-1);
    for (const z of y) uvs.push(1 - abs((z * 2) / k - 1), d);
  }
  kit.place(parentGroup, buildGeometryFromArrays(positions, uvs, indices, colors), "enamel", color);
}
function buildTreatmentBath(parentGroup, kit) {
  const {
      rod: rod,
      box: box,
      tube: tube,
      turn: turn,
      footprint: footprint,
      ring: ring,
      patch: patch,
      place: place,
      between: between,
    } = kit,
    root = showersAddGroup(parentGroup, -12.102, 0, -30.699, -0.023);
  root.name = "Bain de traitement";
  footprint(root, 0, -0.055, 2.035, 1.012);
  placeEnamelTub(
    kit,
    root,
    [
      [0.041, 0.041, 0.161, 0.25, 0.07, 0.533],
      [0.451, 0.183, 0.158, 0.34, 0.117, 0.146],
      [0.623, 0.231, 0.179, 0.49, 0.241, 0.077],
      [0.776, 0.294, 0.31, 0.673, 0.369, 0.05],
      [0.887, 0.366, 0.551, 0.82, 0.698, 0.034],
      [0.923, 0.401, 0.635, 0.83, 0.827, 0.012],
      [0.974, 0.441, 0.642, 0.84, 0.964],
      [0.995, 0.451, 0.66, 0.92, 0.986],
      [0.997, 0.452, 0.683, 0.973, 0.983],
      [0.992, 0.451, 0.698, 1, 0.97],
      [0.976, 0.437, 0.706, 0.986, 0.94],
      [0.922, 0.398, 0.706, 1, 0.892],
      [0.908, 0.392, 0.697, 0.937, 0.863],
      [0.893, 0.383, 0.681, 0.918, 0.811],
      [0.843, 0.342, 0.506, 0.858, 0.64, 0.029],
      [0.815, 0.32, 0.428, 0.713, 0.446, 0.036],
      [0.798, 0.317, 0.406, 0.413, 0.421, 0.041],
      [0.794, 0.315, 0.394, 0.57, 0.405, 0.043],
      [0.751, 0.29, 0.341, 0.49, 0.273, 0.053],
      [0.686, 0.257, 0.281, 0.373, 0.164, 0.071],
      [0.603, 0.213, 0.231, 0.357, 0.076, 0.085],
      [0.419, 0.148, 0.221, 0.313, 0.055, 0.207],
      [0.039, 0.038, 0.208, 0.26, 0.02, 0.536],
    ],
    14998986,
  );
  for (const g of [-1, 1])
    for (const h of [-1, 1]) {
      const w = g * 0.581,
        y = h * 0.224;
      turn(
        root,
        "iron",
        8746074,
        w,
        0,
        y,
        [
          [0.046, 0.003],
          [0.051, 0.019],
          [0.038, 0.047],
          [0.022, 0.051],
          [0.026, 0.085],
          [0.051, 0.117],
          [0.062, 0.137],
          [0.052, 0.168],
          [0.058, 0.214],
          [0.077, 0.244],
          [0.078, 0.277],
        ],
        10,
      );
      for (let k = -1; k <= 1; k++)
        rod(
          root,
          "iron",
          ironColor,
          [w + k * 0.017, 0.011, y + h * 0.044],
          [w + k * 0.023, 0.028, y + h * 0.023],
          0.011,
          6,
        );
      box(root, "rust", 12097905, w, 0.242, y, 0.157, 0.041, 0.079);
    }
  rod(root, "rust", 11043924, [0.531, 0, 0], [0.531, 0.224, 0], 0.033);
  rod(root, "metal", 6509373, [0.531, 0.105, 0], [0.531, 0.143, 0], 0.047);
  const f = new CircleGeometry(1, 55);
  f.rotateX(-showersHalfPi);
  const u = f.attributes.position;
  for (let g = 1; g < u.count; g++) {
    const h = u.getX(g),
      w = u.getZ(g);
    u.setXYZ(g, 0.057 + 0.745 * Math.sign(h) * abs(h) ** 0.593, 0, 0.29 * Math.sign(w) * abs(w) ** 0.593);
  }
  place(root, f, "gloss", 5327152, 0, 0.329, 0);
  for (let g = 0; g < 38; g++) {
    const h = kit.rand() * showersTau,
      w = 0.059 + 0.715 * Math.sign(cos(h)) * abs(cos(h)) ** 0.61,
      y = 0.272 * Math.sign(sin(h)) * abs(sin(h)) ** 0.61,
      k = box(
        root,
        "dirt",
        kit.pick([10061138, 10849356, 6835493]),
        w,
        0.32925,
        y,
        between(0.012, 0.051),
        0.0014,
        between(0.006, 0.034),
        between(-PI, PI),
      );
    k.userData.uvOffset = [kit.rand(), kit.rand()];
  }
  const l = showersAddGroup(root, 1.103, 0, 0, -showersHalfPi);
  footprint(l, 0, 0.044, 0.461, 0.18);
  for (const g of [-1, 1]) {
    const h = g * 0.118;
    rod(l, "iron", 11703652, [h, 0, 0], [h, 0.908, 0], 0.021, 10);
    for (const w of [0.029, 0.315, 0.766, 0.893])
      rod(
        l,
        "metal",
        fixtureBronzeColor,
        [h, w - 0.021, 0],
        [h, w + 0.018, 0],
        w === 0.029 ? 0.052 : 0.036,
        8,
      );
    buildPipeFlange(kit, l, h, 0.864, 0.081, 0.05, g < 0 ? 10179645 : 6656903, 0.46);
  }
  rod(l, "metal", 11967337, [-0.132, 0.872, 0], [0.132, 0.872, 0], 0.024, 12);
  tube(
    l,
    "metal",
    11768420,
    [
      [0, 0.871, 0.01],
      [0, 0.881, 0.123],
      [0, 0.866, 0.251],
      [0, 0.838, 0.274],
      [0, 0.804, 0.274],
    ],
    0.022,
    11,
    10,
  );
  rod(l, "rust", 13082998, [0, 0.803, 0.274], [0, 0.828, 0.274], 0.026);
  rod(l, "matte", 3747105, [0, 0.801, 0.274], [0, 0.807, 0.274], 0.017, 10);
  rod(l, "metal", fixtureBronzeColor, [0, 0.883, 0], [0, 1.05, 0], 0.016);
  rod(l, "metal", fixtureBronzeColor, [-0.102, 1.046, 0], [0.102, 1.046, 0], 0.013);
  for (const g of [-0.082, 0.082]) {
    ring(l, "metal", fixtureBronzeColor, g, 1.067, 0, 0.027, 0.005, 12, 5).rotation.y = showersHalfPi;
    rod(l, "metal", fixtureBronzeColor, [g - 0.008, 1.067, 0], [g + 0.008, 1.067, 0], 0.024);
  }
  rod(l, "gloss", 12036742, [-0.074, 1.067, 0], [0.074, 1.067, 0], 0.019, 12);
  rod(l, "metal", fixtureBronzeColor, [-0.157, 1.067, 0], [0.13, 1.067, 0], 0.013, 10);
  const p = showersAddGroup(l, -0.157, 1.067, 0, PI);
  p.scale.setScalar(0.594);
  buildValveHandle(kit, p, 0, 0, 0.061, -showersHalfPi, true);
  tube(
    l,
    "plastic",
    8483928,
    [
      [0.125, 1.067, 0],
      [0.229, 0.98, -0.027],
      [0.271, 0.623, -0.045],
      [0.235, 0.185, -0.057],
      [0.013, 0.114, -0.093],
      [-0.142, 0.181, -0.07],
      [-0.169, 0.491, 0.038],
      [-0.079, 0.714, 0.063],
      [0, 0.834, 0.031],
    ],
    0.012,
    34,
    8,
  );
  for (const g of [-0.198, 0.395, 0.713]) {
    const h = between(0.17, 0.34);
    patch(root, g, 0.004, -0.043, h + 0.725, h, 0).rotation.x = -showersHalfPi;
  }
  placeGridSurface(kit, root, "terry", 9923168, 23, 24, (g, h, w, y) => {
    const k = PI * min(1, max(0, (y - 10) / 5)),
      z = max(0, 1 - y / 10),
      M = max(0, (y - 15) / 9),
      j = z + M,
      A = sin(23 * g - 0.8 * h) + 0.51 * sin(13 * g + 2.1 * h),
      T = -0.337 + (g - 0.5) * 0.546 + 0.029 * A * j,
      X = 0.414 + cos(k) * 0.077 + 0.039 * j * A - 0.157 * M + 0.043 * z,
      Y = 0.673 + sin(k) * 0.068 - 0.439 * z - 0.359 * M + 0.073 * j * (g - 0.5) + 0.011 * A;
    return [T, Y, X, 0.867 - 0.415 * M + 0.102 * A];
  });
  const handrailGroup = showersAddGroup(parentGroup, -11.863, 0, roomMinZ);
  handrailGroup.name = "Main courante";
  for (const g of [-0.672, 0.672]) {
    rod(handrailGroup, "iron", ironColor, [g, 0.967, 0.001], [g, 0.967, 0.116], 0.016);
    rod(handrailGroup, "rust", 12816230, [g, 0.967, 0.001], [g, 0.967, 0.021], 0.045, 10);
    patch(handrailGroup, g, 0.745, 0.003, 0.257, 0.548, 2);
  }
  rod(handrailGroup, "metal", 10192734, [-0.711, 0.967, 0.115], [0.707, 0.967, 0.115], 0.018, 10);
}
function buildMirrorFixture(kit, parentGroup, posX, index) {
  const { rod: rod, box: box, place: place, patch: patch, tube: tube, between: between } = kit,
    mirrorGroup = showersAddGroup(parentGroup, posX, 1.687, 0.034),
    halfWidth = 0.413,
    halfHeight = 0.46,
    u = 0.194,
    outline = [
      [-halfWidth, -halfHeight],
      [halfWidth, -halfHeight],
      [halfWidth, halfHeight - u],
    ];
  for (let z = 1; z <= 16; z++) {
    const M = (PI * z) / 16;
    outline.push([halfWidth * cos(M), halfHeight - u + u * sin(M)]);
  }
  const p = Array.from(
      {
        length: 5,
      },
      (z, M) => M + 1,
    ),
    d = [
      outline[0],
      ...p.map((z) => [-halfWidth + (halfWidth * 2 * z) / 6, -halfHeight]),
      outline[1],
      ...p.map((z) => [halfWidth, -halfHeight + (z * (halfHeight * 2 - u)) / 6]),
      ...outline.slice(2),
      ...p.map((z) => [-halfWidth, halfHeight - u - (z * (halfHeight * 2 - u)) / 6]),
    ],
    shape = new Shape(outline.map((z) => new Vector2(...z))),
    geometry = new ExtrudeGeometry(shape, {
      depth: 0.027,
      bevelEnabled: false,
    });
  place(mirrorGroup, geometry, "rust", 10322020);
  tube(
    mirrorGroup,
    "metal",
    8549722,
    outline.slice(2).map(([z, M]) => [z, M, 0.04]),
    0.014,
    21,
    6,
  );
  for (const z of [-1, 1]) {
    rod(
      mirrorGroup,
      "metal",
      8549722,
      [z * halfWidth, -halfHeight, 0.041],
      [z * halfWidth, halfHeight - u, 0.041],
      0.014,
    );
    for (const M of [-0.298, 0.189]) {
      box(mirrorGroup, "rust", 10191206, z * halfWidth, M, 0.0115, 0.047, 0.061, 0.091);
      rod(mirrorGroup, "metal", 12294508, [z * halfWidth, M, 0.057], [z * halfWidth, M, 0.067], 0.008, 6);
    }
  }
  box(mirrorGroup, "iron", ironColor, 0, -halfHeight, 0.039, 2 * halfWidth, 0.028, 0.022);
  const w = [0.103, -0.057, 0.267][index],
    y = [0.221, -0.101, 0.043][index],
    k = d.map(([z, M], j) => {
      const A = index === 0 ? 0.016 : index === 1 ? between(0.093, 0.474) : between(0.445, 0.943);
      return [
        [z, M],
        [w + (z - w) * A, y + (M - y) * A],
      ];
    });
  for (let z = 0; z < k.length; z++) {
    if (index === 2 && (z % 6 === 3 || z === 1 || z === 8)) continue;
    const [M, j] = k[z],
      [A, T] = k[(z + 1) % k.length],
      positions = [],
      uvs = [],
      R = index === 0 ? 0.998 : between(0.968, 0.998),
      f0 = (M[0] + A[0] + j[0] + T[0]) / 4,
      X0 = (M[1] + A[1] + j[1] + T[1]) / 4,
      M0 = index === 0 ? 0 : between(0.001, 0.013);
    for (const [Z0, [j1, A1]] of [M, A, T, j].entries()) {
      positions.push(j1 * R + f0 * (1 - R), A1 * R + X0 * (1 - R), 0.038 + (Z0 < 2 ? 0 : M0));
      uvs.push(0.5 + ((index === 0 ? 1 : -1) * j1) / (2 * halfWidth), 0.5 + A1 / (2 * halfHeight));
    }
    const Q = index === 0 ? 12633784 : kit.pick([9871513, 12631464, 13024945, 8557460, 13945779]);
    place(mirrorGroup, buildGeometryFromArrays(positions, uvs, [0, 1, 2, 2, 3, 0]), "silver", Q);
    if (index > 0 && z % 3 === 0)
      rod(mirrorGroup, "metal", 12233100, [...j, 0.038 + M0], [...T, 0.038 + M0], 0.00176, 4);
  }
  if (index === 0) patch(mirrorGroup, -0.267, -0.112, 0.04, 0.254, 0.639, 3);
  for (const z of [-1, 1]) {
    box(mirrorGroup, "iron", 12362363, z * 0.282, -0.532, 0.027, 0.026, 0.13, 0.122);
    patch(mirrorGroup, z * 0.286, -0.602, -0.032, 0.178, 0.489, 2);
  }
  kit.slab(mirrorGroup, "enamel", 14208700, 0, -0.489, 0.067, 0.902, 0.026, 0.162);
}
function buildWashbasins(parentGroup, kit) {
  const { turn: turn, rod: rod, box: box, tube: tube, patch: patch, footprint: footprint } = kit,
    root = showersAddGroup(parentGroup, -11.985, 0, roomMaxZ, PI);
  root.name = "Ablutions";
  footprint(root, 0, 0.331, 3.257, 0.664);
  const e = showersAddGroup(root, 0, 0, 0.364);
  placeEnamelTub(
    kit,
    e,
    [
      [0.041, 0.039, 0.517, 0.273, 0.041],
      [0.734, 0.084, 0.524, 0.43, 0.132],
      [1.317, 0.183, 0.533, 0.511, 0.224],
      [1.493, 0.217, 0.583, 0.683, 0.33],
      [1.546, 0.247, 0.749, 0.836, 0.682],
      [1.599, 0.284, 0.786, 0.869, 0.76],
      [1.626, 0.288, 0.796, 0.936, 0.937],
      [1.628, 0.29, 0.813, 0.947, 0.951],
      [1.619, 0.289, 0.822, 0.983, 0.945],
      [1.586, 0.274, 0.829, 0.978, 0.891],
      [1.554, 0.258, 0.823, 0.95, 0.866],
      [1.539, 0.229, 0.807, 0.914, 0.823],
      [1.496, 0.201, 0.672, 0.736, 0.488],
      [1.478, 0.194, 0.646, 0.526, 0.349],
      [1.422, 0.171, 0.593, 0.494, 0.227],
      [1.25, 0.134, 0.571, 0.47, 0.104],
      [0.717, 0.078, 0.561, 0.356, 0.074],
      [0.041, 0.039, 0.557, 0.283, 0.021],
    ],
    14472382,
    true,
  );
  rod(e, "metal", 6705716, [0, 0.547, 0], [0, 0.563, 0], 0.047, 12);
  rod(e, "matte", 3023129, [0, 0.562, 0], [0, 0.564, 0], 0.034, 12);
  for (let c = -1; c <= 1; c++) box(e, "iron", ironColor, c * 0.013, 0.565, 0, 0.005, 0.003, 0.058);
  kit.slab(root, "enamel", 13023384, 0, 0.848, 0.046, 3.237, 0.179, 0.088);
  turn(
    root,
    "iron",
    9532501,
    0,
    0.234,
    0.363,
    [
      [0.034, 0],
      [0.041, 0.019],
      [0.041, 0.071],
      [0.053, 0.091],
      [0.052, 0.104],
      [0.043, 0.121],
      [0.037, 0.277],
      [0.047, 0.286],
      [0.047, 0.309],
    ],
    10,
  );
  tube(
    root,
    "rust",
    13477248,
    [
      [0, 0.289, 0.359],
      [0, 0.212, 0.357],
      [0, 0.183, 0.319],
      [0, 0.187, 0.178],
      [0, 0.244, 0.134],
      [0, 0.306, 0.097],
      [0, 0.319, 0.013],
    ],
    0.027,
    12,
    8,
  );
  rod(root, "rust", 8741960, [0, 0.319, 0.001], [0, 0.319, 0.056], 0.043);
  for (const c of [-1.34, -0.364, 0.468, 1.343]) {
    box(root, "iron", 11637099, c, 0.431, 0.031, 0.048, 0.611, 0.054);
    box(root, "rust", 13479300, c, 0.516, 0.306, 0.063, 0.044, 0.593);
    box(root, "wood", 8414020, c, 0.562, 0.541, 0.067, 0.052, 0.171);
    rod(root, "iron", 8614996, [c, 0.157, 0.055], [c, 0.521, 0.534], 0.021, 6);
    for (const a of [0.167, 0.439, 0.657])
      rod(root, "metal", fixtureBronzeColor, [c, a, 0.047], [c, a, 0.069], 0.013, 6);
    patch(root, c - 0.057, 0.355, 0.002, 0.326, 0.633, 2);
  }
  rod(root, "iron", 10786161, [-1.794, 1.032, 0.061], [1.412, 1.032, 0.061], 0.027, 10);
  rod(root, "rust", 11897435, [-1.791, 0, 0.061], [-1.791, 1.067, 0.061], 0.024, 9);
  rod(root, "iron", 10852969, [-1.791, 0.032, 0.061], [-1.791, 0.316, 0.061], 0.033, 9);
  rod(root, "metal", fixtureBronzeColor, [1.403, 1.032, 0.061], [1.426, 1.032, 0.061], 0.033, 6);
  for (const [c, a] of [-1.024, 0, 1.024].entries()) {
    buildMirrorFixture(kit, root, a, c);
    const f = showersAddGroup(root, a, 1.032, 0.061);
    rod(f, "metal", 9929312, [-0.061, 0, 0], [0.061, 0, 0], 0.037);
    for (const u of [-0.068, 0.068])
      rod(f, "metal", fixtureBronzeColor, [u - 0.021, 0, 0], [u + 0.021, 0, 0], 0.039, 6);
    rod(f, "metal", fixtureBronzeColor, [0, 0, 0], [0, 0, 0.083], 0.029, 9);
    rod(f, "metal", fixtureBronzeColor, [0, -0.042, 0.079], [0, 0.067, 0.079], 0.026, 9);
    if (c === 2) {
      rod(f, "rust", 14455655, [0, 0.048, 0.079], [0.012, 0.094, 0.084], 0.014, 7);
      rod(f, "matte", 2104853, [0, 0, 0.103], [0, 0, 0.109], 0.017, 7);
    } else {
      const u = showersAddGroup(f, 0, 0.042, 0.079, c === 0 ? -0.418 : 0.217);
      buildPipeFlange(kit, showersAddGroup(u, 0, 0.042, 0), 0, 0, 0, 0.044, 13153682, 0.163);
      u.rotation.x = -showersHalfPi;
      tube(
        f,
        "metal",
        11769451,
        [
          [0, 0, 0.092],
          [0, 0.016, 0.147],
          [0.001, 0.009, 0.221],
          [0, -0.013, 0.253],
          [0, -0.061, 0.257],
        ],
        0.016,
        10,
        8,
      );
      rod(f, "iron", 11509108, [0, -0.077, 0.257], [0, -0.046, 0.257], 0.021, 9);
      rod(f, "matte", 3023385, [0, -0.08, 0.257], [0, -0.075, 0.257], 0.013);
    }
    patch(root, a + 0.012, 0.743, 0.002, 0.281, 0.754, 2);
  }
  markChartTarget(box(root, "tile", 10195838, 0, 2.38, 0.032, 3.384, 0.267, 0.064), [2, 3, 4]);
  markChartTarget(kit.slab(root, "sun", 15259834, 0, 2.375, 0.068, 3.32, 0.219, 0.016), [4]);
  for (const c of [2.236, 2.516]) box(root, "tile", 12297590, 0, c, 0.046, 3.449, 0.027, 0.093);
}
function plateUvRect(geometry, leftPx, topPx, widthPx, heightPx) {
  return showersTransformUvs(
    geometry,
    (leftPx + 3) / 1536,
    1 - (topPx + heightPx - 3) / 1024,
    (widthPx - 6) / 1536,
    (heightPx - 6) / 1024,
  );
}
function addEnamelPlate(kit, parentGroup, posX, posY, posZ, width, height, rect, rotationZ = 0) {
  const root = showersAddGroup(parentGroup, posX, posY, posZ);
  root.rotation.z = rotationZ;
  kit.box(root, "rust", 12558714, 0, 0, 0.009, width + 0.009, height + 0.009, 0.016);
  kit.place(root, plateUvRect(new PlaneGeometry(width, height), ...rect), "plate", 15261646, 0, 0, 0.018);
  for (const c of [-1, 1])
    for (const a of [-1, 1])
      kit.rod(
        root,
        "metal",
        7825997,
        [c * 0.463 * width, a * 0.366 * height, 0.017],
        [c * 0.463 * width, a * 0.366 * height, 0.022],
        0.0064,
        6,
      );
}
function addDialPlate(kit, parentGroup, posX, posY, posZ, radius, index) {
  const root = showersAddGroup(parentGroup, posX, posY, posZ);
  kit.rod(root, "iron", 8681311, [0, 0, -0.021], [0, 0, 0.03], radius * 1.14, 18);
  kit.ring(root, "metal", 9992009, 0, 0, 0.031, radius * 1.016, radius * 0.092, 20);
  const t = plateUvRect(new CircleGeometry(radius, 20), 966 + index * 288, 311, 276, 276);
  kit.place(root, t, "plate", 15985634, 0, 0, 0.0312);
  const e = index === 0 ? -1.203 : -2.42;
  kit.rod(
    root,
    "iron",
    5451811,
    [0, 0, 0.0335],
    [sin(e) * radius * 0.83, cos(e) * radius * 0.83, 0.0335],
    0.0024,
    4,
  );
  kit.rod(root, "metal", 8678221, [0, 0, 0.032], [0, 0, 0.041], radius * 0.094);
}
function buildInstructionPlatesAndMixer(parentGroup, kit) {
  const { box: box, rod: rod, patch: patch, footprint: footprint } = kit,
    root = showersAddGroup(parentGroup);
  root.name = "Consignes et mélangeur";
  const s = showersAddGroup(root, roomMaxX, 0, -25.239, -showersHalfPi);
  addEnamelPlate(kit, s, 0, 2.748, 0, 1.94, 0.385, [0, 0, 1536, 300], 0.016);
  for (const e of [-1, 1]) patch(s, e * 0.877, 2.551, 0.0019, 0.167, 0.479, 2);
  addEnamelPlate(kit, root, -11.954, 3.567, roomMinZ, 1.47, 0.445, [0, 304, 958, 291], -0.002);
  for (let e = 0; e < 4; e++) {
    const c = showersAddGroup(root, -12.591, 0, -23.25 - e * 1.35, showersHalfPi),
      a = e === 2 ? 2.042 : 2.08;
    rod(c, "iron", 9205079, [0.486, a, 0], [0.486, a + 0.191, 0], 0.011);
    box(c, "iron", 6641996, 0.486, a + 0.132, 0.009, 0.157, 0.171, 0.017);
    addEnamelPlate(
      kit,
      c,
      0.486,
      a + 0.132,
      0.018,
      0.152,
      0.168,
      [1152 + (e % 2) * 192, 604 + floor(e / 2) * 210, 192, 210],
      e === 2 ? 0.091 : 0,
    );
  }
  const t = showersAddGroup(root, -9.677, 0, roomMinZ);
  footprint(t, 0, 0.151, 0.746, 0.305);
  markChartTarget(box(t, "paint", 7505276, 0, 1.373, 0.092, 0.742, 0.529, 0.172), [0, 1, 2, 4]);
  box(t, "iron", 4668715, 0, 1.373, 0.183, 0.724, 0.512, 0.013);
  box(t, "paint", 11514789, 0, 1.373, 0.192, 0.685, 0.473, 0.015);
  for (const e of [-1, 1]) {
    const c = e * 0.175;
    addDialPlate(kit, t, c, 1.451, 0.201, 0.103, e < 0 ? 0 : 1);
    rod(t, "metal", fixtureBronzeColor, [c, 1.202, 0.188], [c, 1.202, 0.263], 0.032, 8);
    buildPipeFlange(kit, t, c, 1.202, 0.302, 0.061, e < 0 ? 12015678 : 5272695);
    for (const f of [1.166, 1.564])
      rod(t, "metal", 7758405, [e * 0.313, f, 0.198], [e * 0.313, f, 0.21], 0.008, 6);
    box(t, "rust", 12421976, e * 0.348, 1.356, 0.176, 0.041, 0.093, 0.056);
    const a = e * 0.252;
    rod(t, "iron", e < 0 ? 11768933 : 9476749, [a, 0.013, 0.105], [a, 1.145, 0.105], 0.029, 9);
    rod(t, "rust", 12224349, [a, 0, 0.105], [a, 0.056, 0.105], 0.065, 10);
    for (const f of [0.404, 0.97, 1.075]) {
      rod(t, "metal", 9466951, [a, f - 0.027, 0.105], [a, f + 0.027, 0.105], 0.039, 6);
      if (f === 0.404) box(t, "rust", 10388060, a, f, 0.053, 0.039, 0.037, 0.106);
    }
    patch(t, a, 0.627, 0.002, 0.412, 1.223, e === 1 ? 2 : 0);
    rod(t, "iron", 10783331, [e * 0.104, 1.556, 0.082], [e * 0.104, 4.049, 0.082], 0.019);
    for (const f of [1.667, 3.33, 4.01]) {
      rod(t, "rust", 12954744, [e * 0.104, f - 0.029, 0.082], [e * 0.104, f + 0.029, 0.082], 0.034);
      box(t, "iron", 10324835, e * 0.104, f, 0.037, 0.028, 0.03, 0.072);
    }
  }
  patch(t, -0.019, 2.18, 0.003, 0.6, 1.443, 2);
}
function buildCeilingLamp(kit, parentGroup, posZ, variant) {
  const { rod: rod, turn: turn, ring: ring, tube: tube, patch: patch } = kit,
    e = showersAddGroup(parentGroup, -11.474, 4.05, posZ),
    c = variant === 1,
    a = c ? -1.146 : -0.714;
  rod(e, "rust", 13479302, [0, -0.056, 0], [0, -0.002, 0], 0.089, 12);
  rod(e, "iron", 9468755, [0, -0.047, 0], [0, c ? -0.334 : a + 0.148, 0], 0.013);
  ring(e, "metal", 10126168, 0, -0.059, 0, 0.051, 0.009).rotation.x = showersHalfPi;
  patch(e, 0, -0.002, 0, 0.731, 0.875, variant === 2 ? 3 : 0).rotation.x = showersHalfPi;
  if (c) {
    rod(e, "iron", 9532502, [0, -0.39, 0], [0, -0.306, 0], 0.025);
    tube(
      e,
      "plastic",
      3351323,
      [
        [0, -0.327, 0],
        [0.024, -0.529, -0.007],
        [-0.046, -0.81, 0.023],
        [-0.042, a + 0.146, 0.021],
      ],
      0.006,
      9,
    );
    tube(
      e,
      "fabric",
      13347720,
      [
        [0, -0.327, 0],
        [-0.011, -0.417, 0.025],
        [0.087, -0.619, 0.082],
        [-0.016, a + 0.123, 0.023],
      ],
      0.004,
      10,
    );
  }
  const f = showersAddGroup(e, c ? -0.016 : 0, a, c ? 0.03 : 0);
  f.rotation.z = c ? 0.228 : variant === 0 ? -0.036 : 0.01;
  turn(
    f,
    "iron",
    7640716,
    0,
    0,
    0,
    [
      [0.212, -0.023],
      [0.221, 0.003],
      [0.206, 0.017],
      [0.166, 0.021],
      [0.15, 0.042],
      [0.101, 0.083],
      [0.064, 0.099],
      [0.063, 0.132],
      [0.034, 0.137],
      [0.024, 0.171],
      [0.011, 0.175],
    ],
    18,
  );
  turn(
    f,
    "enamel",
    13089183,
    0,
    0,
    0,
    [
      [0.028, 0.051],
      [0.091, 0.045],
      [0.172, -0.021],
      [0.214, -0.024],
    ],
    16,
  );
  ring(f, "rust", 12288857, 0, -0.021, 0, 0.211, 0.009, 20).rotation.x = showersHalfPi;
  rod(f, "metal", 7889982, [0, -0.043, 0], [0, 0.076, 0], 0.034, 9);
  if (c) {
    rod(f, "matte", 2301460, [0, -0.047, 0], [0, -0.04, 0], 0.026);
    tube(
      f,
      "metal",
      7879705,
      [
        [0, -0.044, 0],
        [0.007, -0.083, 0],
        [0.027, -0.116, 0],
        [0.022, -0.159, 0.006],
      ],
      0.002,
      7,
      4,
    );
  } else {
    turn(
      f,
      "gloss",
      9932402,
      0,
      0,
      0,
      [
        [0.001, -0.203],
        [0.054, -0.193],
        [0.108, -0.163],
        [0.136, -0.105],
        [0.137, -0.076],
        [0.125, -0.021],
        [0.093, 0.011],
        [0.073, 0.022],
      ],
      15,
    );
    ring(f, "iron", 9992020, 0, -0.115, 0, 0.142, 0.004, 16).rotation.x = showersHalfPi;
  }
  for (let u = 0; u < 6; u++) {
    const l = showersAddGroup(f, 0, 0, 0, (u * showersTau) / 6);
    if (c && u % 2 === 0) continue;
    const p = c ? 0.081 : 0;
    tube(
      l,
      "iron",
      9602672,
      [
        [0, 0.003, 0.121],
        [0, -0.053, 0.145],
        [0, -0.108, 0.146],
        [p, -0.175, 0.113 + p],
        [p, -0.197, 0.063 + p],
        [p, -0.214, 0.003 + p],
      ],
      0.004,
      7,
      4,
    );
  }
}
function buildCeilingLampsAndDucts(parentGroup, kit) {
  const { rod: rod, box: box, tube: tube, patch: patch, between: between } = kit,
    root = showersAddGroup(parentGroup);
  root.name = "Plafonniers et gaines";
  rod(root, "iron", 9206881, [-11.474, 4.021, roomMinZ], [-11.474, 4.021, roomMaxZ], 0.011);
  for (const [t, e] of [-19.873, -24.6, -29.363].entries()) buildCeilingLamp(kit, root, e, t);
  for (const t of [-9.461, -9.716]) {
    const e = t < -9.5 ? 0.046 : 0.061,
      c = t < -9.5 ? "rust" : "paint";
    rod(root, c, 10986121, [t, 3.664, roomMinZ], [t, 3.664, roomMaxZ], e, 10);
    for (let a = 0; a < 7; a++) {
      const f = -18.637 - 2.013 * a;
      rod(root, "iron", 9662535, [t, 3.664, f - 0.026], [t, 3.664, f + 0.026], e + 0.014, 10);
      if (a % 2 !== 0) {
        rod(root, "rust", 12556919, [t, 3.664, f + 0.142], [t, 3.664, f + 0.209], e + 0.008, 10);
        rod(root, "iron", 10385242, [t, 3.664, f + 0.173], [t, 3.664, f + 0.196], e + 0.037, 10);
      }
    }
  }
  for (let t = 0; t < 7; t++) {
    const e = -18.637 - 2.013 * t;
    box(root, "iron", 9865056, -9.587, 3.589, e, 0.584, 0.038, 0.061);
    for (const f of [-9.851, -9.306]) {
      rod(root, "iron", 11967351, [f, 3.552, e], [f, 4.049, e], 0.011);
      rod(root, "metal", 7755315, [f, 3.551, e], [f, 3.614, e], 0.019, 6);
      box(root, "rust", 14325610, f, 4.029, e, 0.083, 0.038, 0.114);
    }
    const c = showersAddGroup(root, -9.843, 4.048, e, between(0.49, 1.81)),
      a = t === 6 ? 0.67 : 1.101;
    patch(c, 0, 0, 0, a, 0.886, t % 2 ? 2 : 0).rotation.x = showersHalfPi;
  }
  for (const [t, e] of [-22.16, -27.421].entries()) {
    const c = showersAddGroup(root, -12.89, 4.047, e);
    box(c, "paint", 10066295, 0, -0.052, 0, 0.676, 0.103, 0.461);
    box(c, "matte", 2432792, 0, -0.104, 0, 0.594, 0.004, 0.389);
    for (const a of [-1, 1]) box(c, "iron", 9339747, a * 0.302, -0.117, 0, 0.017, 0.041, 0.403);
    for (let a = -5; a <= 5; a++) {
      if (t === 0 && a === 2) continue;
      const f = t === 0 && a === 3,
        u = box(c, a % 3 ? "iron" : "rust", 11378038, 0, f ? -0.162 : -0.124, 0.034 * a, 0.601, 0.009, 0.031);
      u.rotation.x = f ? 1.126 : 0.731;
      u.rotation.z = f ? 0.176 : 0;
    }
    patch(c, -0.054, 0, 0.117, 1.896, 1.613, 3).rotation.x = showersHalfPi;
  }
  tube(
    root,
    "plastic",
    3944484,
    [
      [-11.474, 4.015, -29.364],
      [-12.467, 3.695, -29.441],
      [-13.466, 3.797, -29.433],
      [-14.341, 3.994, -29.841],
      [-14.442, 3.86, -31.203],
      [-14.467, 3.482, -31.353],
      [-14.445, 2.24, -31.303],
    ],
    0.009,
    27,
  );
  for (const [t, e, c] of [
    [-14.341, 3.994, -29.841],
    [-14.442, 3.86, -31.203],
    [-14.467, 3.482, -31.353],
  ])
    rod(root, "iron", 9600098, [t, e, c], [t > -14.4 ? t : roomMinX, t > -14.4 ? 4.05 : e, c], 0.016, 6);
  for (const t of [-12.489, -10.97]) {
    const e = showersAddGroup(root, t, 0, roomMaxZ, PI);
    patch(e, 0, 3.387, 0.002, 0.652, 1.184, 0);
  }
}
function buildDryingRacks(parentGroup, kit) {
  const { box: box, rod: rod, tube: tube, turn: turn, patch: patch, footprint: footprint } = kit,
    root = showersAddGroup(parentGroup, roomMinX, 0, -19.58, showersHalfPi);
  root.name = "Sèche-linge";
  footprint(root, 0, 0.14, 1.766, 0.306);
  for (const e of [0.217, 0.891]) {
    rod(root, "rust", 13152379, [-0.694, e, 0.163], [0.694, e, 0.163], 0.038, 10);
    for (const c of [-1, 1]) {
      rod(root, "metal", fixtureBronzeColor, [c * 0.681, e, 0.163], [c * 0.721, e, 0.163], 0.047, 6);
      box(root, "rust", 9335124, c * 0.514, e, 0.078, 0.051, 0.044, 0.154);
    }
  }
  for (let e = 0; e < 16; e++) {
    const c = (e - 7.5) * 0.084,
      a = e % 6 === 0 ? "rust" : "paint";
    for (const f of [0.12, 0.205]) {
      rod(root, a, 11250067, [c, 0.212, f], [c, 0.894, f], 0.033, 8);
      for (const u of [0.188, 0.853]) rod(root, a, 12037006, [c, u, f], [c, u + 0.067, f], 0.037, 8);
    }
    for (const f of [0.213, 0.887]) rod(root, a, 14536115, [c, f, 0.122], [c, f, 0.203], 0.036, 7);
    for (const f of [0.322, 0.783]) box(root, "iron", 10256482, c, f, 0.164, 0.023, 0.023, 0.057);
    if (e === 2 || e === 13)
      turn(
        root,
        "iron",
        10455395,
        c,
        0,
        0.163,
        [
          [0.044, 0],
          [0.044, 0.023],
          [0.023, 0.041],
          [0.024, 0.217],
        ],
        8,
      );
  }
  for (const e of [-1, 1]) {
    const c = e === -1 ? 0.217 : 0.891;
    tube(
      root,
      "rust",
      12228979,
      [
        [e * 0.803, 0.002, 0.163],
        [e * 0.803, c - 0.044, 0.163],
        [e * 0.781, c, 0.163],
        [e * 0.702, c, 0.163],
      ],
      0.018,
      8,
      7,
    );
    rod(
      root,
      "metal",
      fixtureBronzeColor,
      [e * 0.747, c - 0.022, 0.163],
      [e * 0.747, c + 0.03, 0.163],
      0.022,
      6,
    );
    patch(root, e * 0.711, 0.559, 0.002, 0.505, 1.101, 2);
  }
  buildPipeFlange(kit, root, 0.744, 0.891, 0.217, 0.048, 9717556);
  placeGridSurface(kit, root, "stripe", 10198148, 22, 18, (e, c, a, f) => {
    const u = min(1, max(0, (f - 9) / 5)) * PI,
      l = max(0, 1 - f / 9),
      p = max(0, (f - 14) / 4),
      d = l + p,
      g = sin(e * 18 + c * 1.76) + 0.374 * cos(e * 39 - c * 3.1);
    return [
      0.251 + (e - 0.5) * 0.555 + 0.043 * d * g,
      0.921 + 0.059 * sin(u) - 0.569 * l - 0.231 * p + 0.052 * d * (e - 0.5) + 0.011 * g,
      0.167 + 0.119 * cos(u) + 0.013 * d * g + 0.047 * l,
      0.76 + 0.141 * g,
    ];
  });
}
function buildToiletryBottle(kit, parentGroup, posX, posY, posZ, rotationY, variant, flag = false) {
  const { rod: rod, turn: turn, place: place } = kit,
    a = showersAddGroup(parentGroup, posX, posY, posZ, rotationY),
    [f, u, l, p] = [
      [0.031, 0.167, 12627329, 4216149],
      [0.036, 0.189, 6984573, 13090455],
      [0.028, 0.132, 8546370, 6902595],
      [0.034, 0.201, 11162686, 12037769],
    ][variant];
  if (flag) {
    a.position.y += f;
    a.rotation.x = showersHalfPi;
  }
  const d = showersAddGroup(a);
  if (flag) d.rotation.y = -0.936;
  turn(
    d,
    variant === 2 ? "gloss" : "plastic",
    l,
    0,
    0,
    0,
    [
      [0.001, 0.001],
      [f * 0.86, 0.001],
      [f, 0.006],
      [f, u * 0.681],
      [f * 0.96, u * 0.733],
      [f * 0.872, u * 0.812],
      [f * 0.438, u * 0.875],
      [f * 0.419, u * 0.961],
      [0.003, u * 0.962],
    ],
    12,
  );
  const g = new CylinderGeometry(f + 0.001, f + 0.001, u * 0.553, 9, 1, true, -0.992, 1.984);
  place(d, plateUvRect(g, 288 * variant, 602, 288, 422), "plate", 15261646, 0, u * 0.373, 0);
  rod(d, "plastic", p, [0, u * 0.878, 0], [0, u, 0], f * 0.558, 10);
  if (variant === 1) {
    rod(d, "plastic", 7043166, [0, u, 0], [0, u + 0.016, 0], 0.005, 7);
    kit.box(d, "plastic", p, 0.011, u + 0.022, 0, 0.052, 0.009, 0.017);
    kit.box(d, "plastic", p, 0.034, u + 0.017, 0.001, 0.005, 0.009, 0.014);
  }
}
function buildBrush(kit, parentGroup, posX, posY, posZ, rotationY, variant, flag = false) {
  const root = showersAddGroup(parentGroup, posX, posY, posZ, rotationY),
    { tube: tube, rod: rod, place: place } = kit,
    shape = new Shape();
  shape.moveTo(-0.043, -0.102);
  shape.bezierCurveTo(-0.039, -0.062, -0.037, -0.057, -0.054, 0.031);
  shape.bezierCurveTo(-0.061, 0.086, -0.063, 0.132, 0.014, 0.132);
  shape.bezierCurveTo(0.072, 0.129, 0.054, 0.064, 0.046, 0.006);
  shape.bezierCurveTo(0.043, -0.049, 0.057, -0.093, 0.037, -0.119);
  shape.bezierCurveTo(0.018, -0.141, -0.035, -0.138, -0.043, -0.102);
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelSegments: 1,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    curveSegments: 4,
  });
  geometry.rotateX(-showersHalfPi);
  if (flag) root.scale.x = -1;
  const l = place(root, geometry, "fabric", variant, 0, 0.003, 0);
  l.userData.uvOffset = [kit.rand(), kit.rand()];
  for (const p of [-1, 1]) {
    tube(
      root,
      "plastic",
      variant,
      [
        [p * 0.036, 0.018, 0.032],
        [p * 0.036, 0.041, 0.016],
        [p * 0.018, 0.056, -0.011],
        [0.016 + 0.007 * p, 0.047, -0.044],
        [0.016, 0.031, -0.068],
        [0.016, 0.018, -0.072],
      ],
      0.007,
      7,
      5,
    );
    rod(root, "plastic", 7899e3, [p * 0.036, 0.017, 0.032], [p * 0.036, 0.024, 0.032], 0.009, 6);
  }
  for (const p of [-1, 1])
    rod(
      root,
      "fabric",
      14406067,
      [-0.031, 0.02, 0.064 + 0.008 * p],
      [0.032, 0.02, 0.064 + 0.008 * p],
      0.003,
      4,
    );
}
function buildToiletries(parentGroup, kit) {
  const { box: box, rod: rod, turn: turn, ring: ring, tube: tube, between: between } = kit,
    root = showersAddGroup(parentGroup, -11.985, 0, roomMaxZ, PI);
  root.name = "Effets de toilette";
  const c = showersAddGroup(root, 0, 1.211, 0);
  buildToiletryBottle(kit, c, -1.261, 0, 0.093, 0.198, 0);
  buildToiletryBottle(kit, c, -1.164, 0, 0.108, -0.345, 2);
  buildToiletryBottle(kit, c, 0.764, 0, 0.071, 0.319, 1);
  buildToiletryBottle(kit, c, 0.854, 0, 0.105, -0.18, 2);
  const a = showersAddGroup(c, 0.147, 0, 0.096);
  turn(
    a,
    "enamel",
    12100745,
    0,
    0,
    0,
    [
      [0.001, 0.001],
      [0.037, 0.001],
      [0.04, 0.011],
      [0.045, 0.109],
      [0.041, 0.114],
      [0.038, 0.108],
      [0.034, 0.018],
      [0.001, 0.018],
    ],
    12,
  );
  ring(a, "metal", 6312766, 0, 0.11, 0, 0.043, 0.003).rotation.x = showersHalfPi;
  tube(
    a,
    "iron",
    12035714,
    [
      [0.04, 0.089, 0],
      [0.069, 0.093, 0],
      [0.077, 0.058, 0],
      [0.066, 0.034, 0],
      [0.039, 0.032, 0],
    ],
    0.005,
    8,
  );
  for (const h of [-1, 1]) {
    const w = showersAddGroup(a, h * 0.005, 0.02, 0.004 * h, 0.72 * h);
    w.rotation.z = 0.271 * h;
    box(w, "plastic", h === 1 ? 11246961 : 6130044, 0, 0.085, 0, 0.011, 0.17, 0.009);
    box(w, "plastic", 12430221, 0, 0.174, 0.001, 0.012, 0.033, 0.011);
    for (let y = 0; y < 6; y++) box(w, "fabric", 12759957, 0, 0.16 + y * 0.005, 0.011, 0.011, 0.004, 0.014);
  }
  const f = showersAddGroup(c, -0.173, 0, 0.101, 0.136);
  box(f, "plastic", 7749938, 0, 0.006, 0, 0.111, 0.011, 0.071);
  const u = addSoapBar(kit, f, 0.067, 0.041, 12954737);
  u.position.y = 0.024;
  const l = showersAddGroup(c, 1.303, 0, 0.107, 0.223);
  box(l, "wood", 9532501, 0, 0.009, 0, 0.183, 0.017, 0.034);
  box(l, "wood", 12623466, 0.042, 0.016, 0, 0.109, 0.019, 0.051);
  for (let h = 0; h < 9; h++)
    for (let w = -1; w <= 1; w++) {
      const y = 0.001 + h * 0.01;
      rod(
        l,
        "fabric",
        5917241,
        [y, 0.025, w * 0.012],
        [y + between(-0.004, 0.003), between(0.047, 0.054), w * 0.013],
        0.0034,
        4,
      );
    }
  buildToiletryBottle(kit, root, -1.216, 0.001, 0.941, 1.726, 3, true);
  buildToiletryBottle(kit, root, -0.76, 0.001, 0.684, 0.091, 1, true);
  buildBrush(kit, root, 1.174, 0.001, 0.853, 2.38, 4680050, true);
  buildBrush(kit, root, 0.957, 0.001, 0.922, -2.698, 5399149);
  const p = showersAddGroup(root, -0.994, 0.937, 0.048);
  rod(p, "iron", 8943448, [0, 0, 0], [0, 0.01, 0], 0.042, 12);
  rod(p, "gloss", 10192482, [0, 0.009, 0], [0, 0.022, 0], 0.032, 12);
  for (let h = 0; h < 17; h++) {
    const w = between(-0.19, 1.246),
      y = between(0.276, 0.433),
      k = box(
        root,
        h % 3 ? "paper" : "metal",
        kit.pick([9469017, 8746836, 7963249]),
        w,
        0.571,
        y,
        between(0.018, 0.087),
        between(0.009, 0.031),
        between(0.031, 0.071),
        between(-PI, PI),
      );
    k.rotation.x = between(-0.36, 0.391);
    k.rotation.z = between(-0.24, 0.39);
  }
  const soapsGroup = showersAddGroup(parentGroup, roomMinX, 0, -24.6, showersHalfPi);
  soapsGroup.name = "Savons";
  buildBrush(kit, soapsGroup, 0.168, 0, 1.338, -0.536, 7420717);
  buildToiletryBottle(kit, soapsGroup, 0.378, 0, 0.436, -0.291, 1);
  buildToiletryBottle(kit, soapsGroup, 0.222, 0, 0.299, 0.212, 0);
  buildToiletryBottle(kit, soapsGroup, -2.529, 0, 0.561, 0.683, 2, true);
  const bottlesGroup = showersAddGroup(parentGroup);
  bottlesGroup.name = "Flacons";
  for (const [h, w, y, k, z] of [
    [-14.095, -27.621, 2, 0.146],
    [-11.845, -29.97, 0, 0.238, true],
    [-9.292, -23.11, 0, -1.317],
    [-9.385, -23.18, 3, 0.079, true],
    [-9.332, -27.256, 1, -1.8],
  ])
    buildToiletryBottle(kit, bottlesGroup, h, 0.001, w, k, y, z);
}
function addSoapBar(kit, parentGroup, width, depth, color) {
  const b = new SphereGeometry(1, 10, 5);
  b.scale(width * 0.56, 0.012, depth * 0.56);
  return kit.place(parentGroup, b, "gloss", color);
}
function buildPersonalEffects(parentGroup, kit) {
  const { rod: rod, box: box, tube: tube, ring: ring, patch: patch, footprint: footprint } = kit,
    root = showersAddGroup(parentGroup, roomMaxX, 0, -19.105, -showersHalfPi);
  root.name = "Effets personnels";
  footprint(root, 0, 0.248, 1.982, 0.506);
  for (const p of [-0.786, 0.742]) {
    for (const d of [0.114, 0.408]) {
      rod(root, "iron", 8756872, [p, 0.003, d], [p, 0.418, d], 0.019);
      rod(root, "rust", 13473131, [p, 0.001, d], [p, 0.03, d], 0.031);
    }
    box(root, "iron", 9017474, p, 0.393, 0.264, 0.063, 0.043, 0.363);
    rod(root, "iron", 8821125, [p, 0.087, 0.114], [p, 0.366, 0.404], 0.016);
    rod(root, "iron", 10652508, [p, 0.072, 0.113], [p, 1.87, 0.113], 0.016);
    for (const d of [0.799, 1.761]) {
      box(root, "rust", 13281161, p, d, 0.064, 0.047, 0.03, 0.127);
      rod(root, "rust", 11507046, [p, d, 0], [p, d, 0.019], 0.034);
      patch(root, p, d - 0.162, 0.003, 0.195, 0.511, 2);
    }
  }
  for (const p of [0, 1, 2, 3]) {
    const d = 0.152 + p * 0.094,
      g = box(root, "wood", p === 2 ? 10979949 : 10190429, 0, 0.436, d, 1.973, 0.038, 0.087);
    g.userData.uvOffset = [0.368 * p, 0.079 * p];
    for (const h of [-0.785, 0.742]) rod(root, "metal", 6640187, [h, 0.451, d], [h, 0.458, d], 0.007, 6);
  }
  for (const p of [0.716, 0.853, 1.733]) {
    const d = box(root, "wood", 11967351, 0, p, 0.145, 1.953, 0.119, 0.032);
    d.userData.uvOffset = [p, p * 0.81];
  }
  for (let p = 0; p < 6; p++) {
    const d = (p - 2.5) * 0.331;
    box(root, "iron", 8546117, d, 1.738, 0.174, 0.046, 0.078, 0.024);
    tube(
      root,
      "metal",
      fixtureBronzeColor,
      [
        [d, 1.72, 0.181],
        [d, 1.709, 0.222],
        [d, 1.733, 0.251],
        [d, 1.783, 0.258],
      ],
      0.008,
      6,
    );
    rod(root, "metal", fixtureBronzeColor, [d, 1.778, 0.257], [d, 1.788, 0.257], 0.013);
    if (p !== 2)
      for (const g of [-0.026, 0.027])
        rod(root, "rust", 13281656, [d, 1.738 + g, 0.182], [d, 1.738 + g, 0.19], 0.005, 6);
  }
  for (const [p, d] of [0.931, 1.116].entries())
    placeGridSurface(kit, root, "stripe", 8536635, 14, 16, (g, h) => {
      const w = 1 - h,
        y = sin(17 * g + 2 * w) + 0.47 * sin(31 * g - 1.6 * w),
        k = -0.481 + (g - 0.5) * (0.043 + 0.243 * sqrt(w)) + 0.044 * w * (p * 2 - 1),
        z = 1.744 - d * w + 0.076 * (g - 0.5) * w + 0.011 * y,
        M = 0.232 + 0.073 * p * sqrt(w) + 0.031 * y * (0.091 + sqrt(w)) + 0.036 * w;
      return [k, z, M, 0.837 + 0.122 * y];
    });
  const e = showersAddGroup(root, 0.536, 0.454, 0.278, 0.109),
    c = 28,
    a = (p, d) => {
      const g = p * showersTau,
        h = 0.296 * Math.sign(sin(g)) * abs(sin(g)) ** 0.578,
        w = 0.158 * Math.sign(cos(g)) * abs(cos(g)) ** 0.588,
        y = 0.054 * sin(11 * g + d * 5) + 0.047 * cos(d * 9 - g * 7),
        k = 0.811 + 0.188 * sin(d * PI) + min(1, d * 3) * y,
        z = 0.244 * d + 0.032 * d * cos(g * 3 + 1) + 0.01 * sin(d * 6) * sin(g * 14);
      return [h * k, z, w * k, 0.553 + 0.247 * d + 0.044 * sin(g * 22)];
    };
  placeGridSurface(kit, e, "terry", 5465702, c, 12, a);
  const f = Array.from(
    {
      length: c + 1,
    },
    (p, d) => a(d / c, 1).slice(0, 3),
  );
  tube(e, "fabric", 3156510, f, 0.009, c, 5);
  box(e, "fabric", 6115390, 0, 0.031, 0, 0.451, 0.052, 0.171);
  for (const [p, d] of [11968387, 8670267, 9214613].entries()) {
    const g = new SphereGeometry(1, 14, 8),
      h = g.attributes.position;
    for (let w = 0; w < h.count; w++) {
      const y = h.getX(w),
        k = h.getY(w),
        z = h.getZ(w);
      h.setXYZ(
        w,
        y * 0.093 + 0.01 * cos(5 * z),
        0.139 * k + 0.018 * sin(12 * y - z * 5),
        z * 0.116 + 0.009 * sin(11 * k - 5 * y),
      );
    }
    g.computeVertexNormals();
    g.attributes.normal.setXYZ(14, 0, 1, 0);
    g.attributes.normal.setXYZ(120, 0, -1, 0);
    kit.place(
      e,
      g,
      p === 1 ? "terry" : "stripe",
      d,
      (p - 1) * 0.142,
      0.179 + p * 0.012,
      p === 0 ? -0.008 : 0.019,
    );
  }
  for (const p of [-1, 1]) {
    tube(
      e,
      "fabric",
      3748134,
      [
        [-0.156, 0.037, p * 0.134],
        [-0.153, 0.214, p * 0.134],
        [-0.081, 0.376, p * 0.117],
        [0.062, 0.419, p * 0.09],
        [0.151, 0.322, p * 0.123],
        [0.157, 0.217, p * 0.126],
        [0.154, 0.039, p * 0.138],
      ],
      0.011,
      18,
      6,
    );
    for (const d of [-0.161, 0.161]) {
      box(e, "fabric", 5525047, d, 0.112, p * 0.153, 0.029, 0.215, 0.014);
      ring(e, "metal", fixtureBronzeColor, d, 0.213, p * 0.148, 0.017, 0.003, 8, 4);
    }
  }
  buildToiletryBottle(kit, root, -0.842, 0.454, 0.229, 0.432, 0);
  buildToiletryBottle(kit, root, -0.719, 0.455, 0.187, 0.812, 2, true);
  const u = showersAddGroup(root, -0.272, 0.458, 0.313, 0.087);
  placeGridSurface(kit, u, "terry", 13283216, 22, 17, (p, d) => {
    const g = sin(19 * p + 2.6 * d) + 0.374 * cos(43 * p - 1.1 * d),
      h = 0.483 * (p - 0.5) + 0.028 * g * (1 - d),
      w = max(0, 1 - d / 0.41),
      y = max(0, (d - 0.41) / 0.59);
    return [
      h,
      0.019 - 0.251 * w + 0.014 * g + 0.026 * y * sin(p * 6),
      0.194 - 0.263 * y + 0.022 * g * w,
      0.781 + 0.123 * g,
    ];
  });
  const l = showersAddGroup(root, -0.144, 0.487, 0.251, -0.45);
  box(l, "fabric", 8536886, 0, 0.002, 0, 0.089, 0.006, 0.026);
  ring(l, "metal", fixtureBronzeColor, 0.039, 0.008, 0.002, 0.024, 0.002).rotation.x = showersHalfPi;
  rod(l, "metal", 10059867, [0.069, 0.006, 0.004], [0.069, 0.012, 0.004], 0.021, 12);
  kit.place(
    l,
    plateUvRect(new PlaneGeometry(0.022, 0.025), 1152, 604, 192, 210),
    "plate",
    13419176,
    0.069,
    0.0123,
    0.004,
  ).rotation.x = -showersHalfPi;
}
function buildLaundryCart(parentGroup, kit) {
  const { rod: rod, box: box, tube: tube, footprint: footprint, ring: ring, between: between } = kit,
    root = showersAddGroup(parentGroup, -13.913, 0, -29.255, 1.164);
  root.name = "Chariot à linge";
  footprint(root, 0, 0.011, 1.093, 0.633);
  for (const e of [-1, 1]) {
    const c = e * 0.431;
    for (const a of [-1, 1]) {
      const f = a * 0.259,
        u = showersAddGroup(root, c, 0, f, between(-1.28, 1.39));
      rod(u, "plastic", 3485995, [-0.021, 0.067, 0.017], [0.021, 0.067, 0.017], 0.067, 12);
      rod(u, "iron", 9863011, [-0.023, 0.067, 0.017], [0.023, 0.067, 0.017], 0.037, 10);
      for (const l of [-1, 1]) {
        box(u, "iron", 12428161, l * 0.028, 0.111, 0.008, 0.009, 0.109, 0.041).rotation.x = -0.23;
        rod(u, "metal", 12162908, [l * 0.022, 0.067, 0.017], [l * 0.039, 0.067, 0.017], 0.011, 6);
      }
      rod(u, "iron", 8874829, [0, 0.15, 0], [0, 0.222, 0], 0.021);
      rod(root, "iron", 9407091, [c, 0.186, f], [c, 0.923, f], 0.014);
    }
    rod(root, "iron", 7893603, [c, 0.211, -0.257], [c, 0.211, 0.257], 0.017);
    tube(
      root,
      "iron",
      9211766,
      [
        [c, 0.919, -0.26],
        [c, 0.981, -0.211],
        [c, 0.984, 0.201],
        [c, 0.924, 0.259],
      ],
      0.015,
      8,
      7,
    );
    for (const a of [0.197, 0.35, 0.546, 0.775, 0.877]) {
      rod(root, "iron", 10526086, [-0.433, a, e * 0.258], [0.433, a, e * 0.258], 0.009, 6);
      rod(root, "rust", 12556918, [c, a, -0.258], [c, a, 0.258], 0.008, 6);
    }
    for (let a = 0; a < 16; a++) {
      const f = (a - 7.5) * 0.053;
      rod(root, "iron", 10457966, [f, 0.201, e * 0.252], [f, 0.883, e * 0.252], 0.005, 5);
      if (a % 2 === 0) rod(root, "iron", 9668967, [c, 0.209, f * 0.57], [c, 0.877, f * 0.57], 0.006, 5);
    }
  }
  for (const e of [-0.176, 0, 0.176]) box(root, "rust", 10912088, 0, 0.218, e, 0.839, 0.029, 0.155);
  placeGridSurface(kit, root, "stripe", 12759966, 48, 13, (e, c) => {
    const a = showersTau * e,
      f = 0.379 * Math.sign(sin(a)) * abs(sin(a)) ** 0.314,
      u = 0.203 * Math.sign(cos(a)) * abs(cos(a)) ** 0.314,
      l = sin(17 * a + 2.15 * c) + 0.436 * cos(31 * a - 1.46 * c),
      p = max(0, sin(a * 2.15 + 0.232)) ** 7 * c * c,
      d = 1 - 0.094 * p + 0.064 * l,
      g = 0.837 + 0.037 * cos(4 * a) - 0.146 * p;
    return [f * d, 0.223 + (g - 0.223) * c, u * d, 0.68 + 0.085 * l];
  });
  for (let e = 0; e < 8; e++) {
    const c = (e - 3.5) * 0.103;
    ring(root, "metal", 11048040, c, 0.857, -0.226, 0.036, 0.003, 8, 4).rotation.y = showersHalfPi;
  }
  for (const [e, c] of [6978685, 11370847, 13483689].entries())
    placeGridSurface(kit, root, e === 1 ? "terry" : "stripe", c, 25, 14, (a, f) => {
      const u = 0.677 * (a - 0.5) + 0.026 * sin(9 * f + e),
        l = 0.341 * (0.5 - f),
        p = sin(a * 17 + 2.7 * f + e) + 0.61 * sin(a * 7 - 11 * f) + 0.29 * sin(42 * a - 8 * f),
        d = 0.657 + e * 0.047 + 0.046 * p - 0.142 * u + 0.027 * cos(8 * a - 1.4 * f);
      return [u, d, l, 0.731 + 0.174 * p];
    });
  placeGridSurface(kit, root, "terry", 7832695, 28, 21, (e, c, a, f) => {
    const u = -0.047 + 0.544 * (e - 0.5) + 0.019 * sin(22 * e + 3 * c),
      l = min(1, max(0, (f - 12) / 4)) * PI,
      p = max(0, 1 - f / 12),
      d = max(0, (f - 16) / 5),
      g = sin(25 * e + c) + 0.419 * cos(13 * e + 2.95 * c),
      h = 0.257 + 0.066 * cos(l) + 0.035 * g * p - 0.168 * d,
      w = 0.873 + 0.047 * sin(l) - 0.535 * p - 0.157 * d + 0.018 * g + 0.127 * p * (e - 0.5);
    return [u, w, h, 0.715 + 0.159 * g];
  });
}
function buildDripStains(parentGroup, kit) {
  const { kit: sceneKit, patch: patch, between: between } = kit,
    root = showersAddGroup(parentGroup);
  root.name = "Sous les coulures";
  function i(s, t, e, c, a, f, u, l = 16772297) {
    const { width: width, height: height, rects: rects } = GRAFFITI_ATLASES.sprays,
      [h, w, y, k] = rects[s],
      z = showersTransformUvs(
        new PlaneGeometry(f, u),
        h / width,
        1 - (w + k) / height,
        y / width,
        k / height,
      ),
      M = markDecal(
        new Mesh(
          z,
          sceneKit.mat("grafBasin0", l, {
            map: "/art/graf-sprays.webp",
            roughness: 0.87,
            alphaTest: 0.025,
            transparent: true,
            depthWrite: false,
            opacity: 0.69,
          }),
        ),
        0,
      );
    M.position.set(t + 0.0018 * sin(a), e, c + 0.0018 * cos(a));
    M.rotation.y = a;
    root.add(M);
  }
  for (const s of [-19.72, -24.74, -29.6]) {
    for (const t of [-1, 1]) {
      const e = s + t * 1.013,
        c = between(0.339, 0.79),
        a = between(0.892, 1.882);
      i(t === -1 ? "lime" : "runs", roomMinX, 1.968 - a * 0.5, e, showersHalfPi, c, a);
      i("scar", roomMinX, 3.83, e + t * 0.055, showersHalfPi, 0.763, 0.402);
    }
    i("leak", roomMinX, 1.438, s + 0.087, showersHalfPi, 0.387, 1.04);
  }
  for (const [s, t, e] of [
    [-13.943, 0.651, 2.733],
    [-10.228, 0.467, 1.782],
    [-9.87, 0.577, 0.911],
  ])
    i("lime", s, 4.039 - e * 0.5, roomMinZ, 0, t, e);
  for (const s of [-22.866, -24.293, -25.282, -27.871])
    i("leak", roomMaxX, 1.209, s, -showersHalfPi, 0.383, 1.707);
  for (const [s, t, e] of [
    [-18.543, "scar", 0.963],
    [-23.001, "runs", 0.375],
    [-27.519, "lime", 1.148],
    [-30.719, "scar", 1.307],
  ])
    i(t, roomMaxX, 3.469, s, -showersHalfPi, e, 1.132);
  i("scar", -12.117, 3.247, roomMaxZ, PI, 2.166, 1.39);
  i("leak", -13.599, 1.551, roomMaxZ, PI, 0.536, 1.492);
  for (const [s, t, e, c, a, f, u, l] of [
    ["t1", roomMinX, 1.374, -21.731, showersHalfPi, 1.319, 0.937, 0.073],
    ["p3", roomMinX, 1.939, -22.297, showersHalfPi, 0.344, 1.774, 0.003],
    ["m3", roomMinX, 1.325, -19.962, showersHalfPi, 1.249, 1.271, 0.013],
    ["t7", roomMinX, 1.254, -24.579, showersHalfPi, 0.876, 0.671, -0.146],
    ["m6", roomMinX, 1.291, -27.222, showersHalfPi, 0.841, 1.027, 0.073],
    ["t8", roomMinX, 1.425, -28.9, showersHalfPi, 0.973, 0.711, -0.141],
    ["t10", roomMaxX, 1.626, -23.781, -showersHalfPi, 1.97, 1.16, 0.128],
    ["m6", roomMaxX, 1.488, -25.188, -showersHalfPi, 0.876, 1.254, 0.088],
    ["t4", roomMaxX, 1.698, -26.886, -showersHalfPi, 1.091, 0.783, -0.115],
    ["p2", roomMaxX, 1.474, -30.417, -showersHalfPi, 0.357, 1.933, 0.124],
    ["t2", roomMaxX, 2.188, -19.031, -showersHalfPi, 1.174, 0.677, -0.085],
    ["t11", -13.55, 1.002, -22.5125, 0, 1.589, 0.922, 0.062],
    ["m4", -13.181, 0.833, -28.0375, PI, 0.906, 1.03, -0.034],
    ["m1", -13.065, 1.072, -23.9875, PI, 0.746, 0.835, 0.017],
    ["p4", -9.85, 1.68, roomMaxZ, PI, 0.517, 2.16, -0.043],
    ["t9", -13.886, 2.36, roomMaxZ, PI, 0.917, 0.627, 0.114],
    ["p5", -14.121, 1.509, roomMinZ, 0, 0.427, 1.873, -0.027],
    ["t6", -10.937, 0.698, roomMinZ, 0, 0.96, 0.675, 0.083],
  ])
    placeGraffitiDecal(root, sceneKit, s, t, e, c, a, f, u, l);
  for (let s = 0; s < 5; s++) {
    if (s === 2) continue;
    const t = showersAddGroup(root, -12.488, 0, -22.575 - 1.35 * s, showersHalfPi);
    patch(t, 0, 0.443, 0.001, 0.109, 0.843, s % 2 ? 2 : 3);
  }
  for (const [s, t, e, c] of [
    [roomMinX, -20.873, 1.521, showersHalfPi],
    [roomMaxX, -26.673, 1.182, -showersHalfPi],
  ]) {
    const a = showersAddGroup(root, s, e, t, c);
    for (const f of [-1, 1])
      for (const u of [-1, 1])
        kit.box(a, "paper", 11967337, f * 0.124, u * 0.174, 0.0037, 0.047, 0.024, 0.0021).rotation.z =
          u * f * 0.545;
    patch(a, 0, 0, 0.002, 0.249, 0.359, 1);
  }
}
const litterMaterialParams = {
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
  clipBoundsList = [[roomMinX + 0.001, roomMinZ + 0.001, roomMaxX - 0.001, roomMaxZ - 0.001]];
function clipPolygonAgainstAxis(polygon, axis, threshold, sign) {
  const m = [];
  let b = polygon.at(-1);
  for (const i of polygon) {
    const s = (b[axis] - threshold) * sign >= 0,
      t = (i[axis] - threshold) * sign >= 0;
    if (s !== t) {
      const e = (threshold - b[axis]) / (i[axis] - b[axis]);
      m.push(b.map((c, a) => c + (i[a] - c) * e));
    }
    if (t) m.push(i);
    b = i;
  }
  return m;
}
function addLitterPatch(kit, parentGroup, kind, posX, posZ, width, depth, rotationY, layer) {
  const e = 0.0016 + layer * 49e-5 + kit.rand() * 33e-5,
    c = cos(rotationY),
    a = sin(rotationY),
    f = kind !== "grit" && kind !== "mud",
    u = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].map(([z, M]) => {
      const j = width * (f ? z + M - 1 : z - 0.5),
        A = depth * (f ? z - M : 0.5 - M);
      return [posX + c * j + a * A, posZ - a * j + c * A, z, M];
    }),
    positions = [],
    uvs = [],
    indices = [],
    colors = [],
    h = kit.between(0.48, 0.889),
    w = kit.rand() < 0.5;
  for (const [z, M, j, A] of clipBoundsList) {
    let T = clipPolygonAgainstAxis(u, 0, z, 1);
    T = clipPolygonAgainstAxis(T, 0, j, -1);
    T = clipPolygonAgainstAxis(T, 1, M, 1);
    T = clipPolygonAgainstAxis(T, 1, A, -1);
    if (T.length < 3) continue;
    const X = positions.length / 3;
    for (const [Y, R, f0, X0] of T) {
      positions.push(Y, e, R);
      uvs.push(w ? 1 - f0 : f0, w ? 1 - X0 : X0);
      const M0 = h * kit.between(0.81, 1);
      colors.push(M0, M0, M0);
    }
    for (let Y = 2; Y < T.length; Y++) indices.push(X, X + Y - 1, X + Y);
  }
  if (!indices.length) return;
  const y = buildGeometryFromArrays(positions, uvs, indices);
  y.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const k = new Mesh(
    y,
    kit.kit.mat("litter-" + kind, 16777215, {
      map: "/art/litter-" + kind + ".webp",
      ...litterMaterialParams[kind],
    }),
  );
  k.userData.noShadow = k.userData.noBake = true;
  parentGroup.add(k);
}
function buildDebrisAndMud(parentGroup, kit) {
  const { pick: pick, between: between, rand: rand } = kit,
    root = showersAddGroup(parentGroup);
  root.name = "Débris et boue";
  const positions = [],
    uvs = [],
    indices = [],
    colors = [];
  function addDebrisBlob(l, p, d, g) {
    if (
      l - d < roomMinX ||
      l + d > roomMaxX ||
      p - d < roomMinZ ||
      p + d > roomMaxZ ||
      (abs(l + 9.57) < 0.132 && p < -22.56 && p > -28.15)
    )
      return;
    const h = rand() * showersTau,
      w = new Color(
        pick(
          g
            ? [11778714, 8230276, 15127996, 12627342, 6524295]
            : [7826262, 10325614, 6973017, 12621690, 11314066],
        ),
      ),
      y = pick(g ? [3, 3, 4, 5] : [4, 5, 6]),
      k = rand(),
      z = positions.length / 3,
      M = g ? 0.011 : d * between(0.31, 0.77);
    for (let j = 0; j < y; j++) {
      const A = h + (j * showersTau) / y + between(-0.172, 0.162),
        T = cos(A) * d * between(0.68, 1),
        X = -sin(A) * d * between(0.49, 0.911),
        Y = M * between(0.72, 1.1) + (g ? 0.009 * (T / d + 0.721) : 0.001);
      positions.push(l + T, Y, p + X, l + T, Y, p + X, l + T * 0.88, 0, p + X * 0.93);
      uvs.push(k + T, k + X, T, k + M, T, k);
      for (const R of [0.989, 0.643, 0.24]) colors.push(w.r * R, w.g * R, w.b * R);
    }
    for (let j = 0; j < y; j++) {
      const A = z + j * 3,
        T = z + ((j + 1) % y) * 3;
      if (j >= 2) indices.push(z, A - 3, A);
      indices.push(A + 1, A + 2, T + 1, T + 1, A + 2, T + 2);
    }
  }
  const patchSpecs = [
    [-14.062, -18.284, 0.944, 1.112, "squalor"],
    [-12.905, -18.473, 1.269, 0.69, "grit"],
    [-10.03, -18.409, 0.778, 0.751, "sweepings"],
    [-9.377, -19.681, 0.657, 0.573, "squalor"],
    [-14.084, -20.347, 1.483, 0.69, "leaves"],
    [-13.769, -22.381, 1.168, 0.756, "sweepings"],
    [-12.41, -21.074, 0.789, 0.512, "mud"],
    [-9.399, -22.706, 0.891, 0.546, "squalor"],
    [-13.427, -23.743, 0.966, 0.433, "grit"],
    [-14.09, -24.342, 0.894, 0.43, "leaves"],
    [-12.773, -25.239, 1.011, 0.854, "sweepings"],
    [-12.381, -25.42, 0.928, 0.613, "squalor"],
    [-9.298, -25.026, 1.157, 0.487, "mud"],
    [-9.387, -27.831, 0.782, 0.638, "sweepings"],
    [-14.11, -27.19, 0.807, 0.54, "squalor"],
    [-13.567, -28.271, 1.369, 0.44, "leaves"],
    [-13.697, -30.449, 1.376, 0.951, "squalor"],
    [-11.687, -30.762, 1.442, 0.78, "sweepings"],
    [-9.571, -30.948, 1.195, 0.945, "squalor"],
    [-9.794, -30.173, 0.842, 0.69, "sweepings"],
  ];
  for (const [l, [p, d, g, h, w]] of patchSpecs.entries()) {
    const y = l % 3 === 0 ? between(-0.187, 0.243) : between(1.284, 1.83);
    addLitterPatch(kit, root, w, p, d, g, h, y, 4 + (l % 3));
    addLitterPatch(kit, root, "grit", p, d, g * 1.713, h * 2.087, y + 0.341, 1 + (l % 2));
    addLitterPatch(kit, root, "mud", p, d, g * 1.737, h * 2.133, y + 0.137, 0);
    const k = l === 10 || l === 11;
    for (let z = 0; z < (k ? 66 : 23); z++) {
      const M = (rand() + rand() - 1) * g,
        j = (rand() + rand() - 1) * h,
        A = p + M * cos(y) + j * sin(y),
        T = d - M * sin(y) + j * cos(y);
      addDebrisBlob(A, T, 0.011 + (k ? 0.119 : 0.061) * rand() ** 3, k ? rand() > 0.21 : rand() > 0.69);
    }
  }
  for (let l = 0; l < 123; l++) {
    const p = between(-14.46, -9.207),
      d = between(-31.433, -17.968);
    if (l % 5 === 0)
      addLitterPatch(
        kit,
        root,
        l % 3 ? "mud" : "grit",
        p,
        d,
        between(0.867, 1.668),
        between(0.878, 2.185),
        rand() * PI,
        1 + (l % 3),
      );
    addDebrisBlob(p, d, between(0.012, 0.036), l % 4 === 0);
  }
  const debrisMesh = kit.place(
    root,
    buildGeometryFromArrays(positions, uvs, indices, colors),
    "concrete",
    16777215,
  );
  debrisMesh.userData.noBake = true;
  for (let l = 0; l < 9; l++) {
    const p = between(-13.282, -12.152),
      d = between(-25.686, -24.937),
      g = kit.box(
        root,
        "lagoon",
        l % 3 ? 12041630 : 15789004,
        p,
        0.0096 + l * 42e-5,
        d,
        0.121,
        0.014,
        0.121,
        rand() * showersTau,
      );
    g.rotation.x = between(-0.087, 0.078);
    g.userData.uvOffset = [rand(), rand()];
  }
  const litter = createLitterPlacer(root, kit.kit, 0, 6756498);
  for (const [l, [p, d, g, h, w]] of [
    [-13.723, -18.987, 0.415, 2],
    [-9.882, -18.255, 2.702, 0, true],
    [-9.82, -18.491, -0.607, 1],
    [-13.972, -22.31, 0.539, 1],
    [-13.538, -27.721, 2.29, 0],
    [-13.142, -29.876, -0.915, 1],
    [-9.432, -30.882, 2.305, 0, true],
    [-9.41, -30.643, -2.116, 2],
  ].entries())
    litter.can(p, d, g, h, !w, l % 3 === 0 ? 0.73 : 0.085);
  for (const [l, p, d, g, h, w] of [
    [-9.361, -18.787, 1.319, 3, true, true],
    [-9.893, -19.809, 2.178, 2],
    [-14.224, -21.556, 1.086, 1, true],
    [-13.184, -23.584, 0.874, 2, false, true],
    [-12.404, -26.441, 0.642, 1],
    [-9.282, -27.908, 2.302, 1],
    [-13.506, -30.861, -0.876, 2, true],
    [-9.896, -30.565, 0.817, 2, false, true],
  ])
    litter.bottle(l, p, d, g, !h, w);
  for (const [l, p, d, g, h] of [
    [-13.837, -18.291, 0.243, 0.188, 3],
    [-13.309, -18.661, 0.181, -0.42, 5],
    [-10.05, -18.592, 0.266, -0.307, 0],
    [-9.528, -19.518, 0.103, 1.133, 2],
    [-9.401, -19.537, 0.163, 0.787, 5],
    [-11.047, -20.39, 0.113, 0.306, 1],
    [-9.671, -22.453, 0.116, -0.21, 4],
    [-12.421, -23.992, 0.125, 0.386, 2],
    [-13.202, -25.598, 0.179, 0.93, 3],
    [-13.977, -26.924, 0.131, -0.297, 4],
    [-9.833, -27.68, 0.112, 0.416, 1],
    [-12.493, -28.354, 0.246, 0.379, 0],
    [-13.356, -30.047, 0.189, 0.946, 2],
    [-9.54, -30.712, 0.219, 0.154, 1],
    [-9.869, -30.981, 0.158, -0.628, 5],
  ])
    litter.sheet(l, p, d, d * 1.286, g, h);
  for (let l = 0; l < 43; l++) {
    const p = between(0.041, 0.122);
    litter.sheet(
      between(-14.246, -9.329),
      between(-31.291, -18.105),
      p,
      p * between(0.63, 1.397),
      between(-PI, PI),
      l % 6,
      true,
    );
  }
  litter.sack(-14.066, -30.558, 0.47, 0.441, 0.263);
  kit.block(-14.066, -30.558, 0.442, 0.404, 0.263);
  litter.sack(-13.771, -30.914, 0.419, 0.303, -0.189);
  litter.sack(-9.895, -18.174, 0.347, 0.273, 0.716);
  litter.finish();
}
function buildCoveSkirting(parentGroup, kit) {
  const positions = [],
    uvs = [],
    indices = [],
    colors = [],
    s = (roomMaxZ - roomMinZ - 0.053) / 109,
    root = showersAddGroup(parentGroup, roomMinX, 0, roomMaxZ - 0.026, showersHalfPi);
  root.name = "Plinthe à gorge";
  const e = [
    [0.143, 0.0015, 0.33],
    [0.137, 0.009, 0.46],
    [0.127, 0.011, 0.62],
    [0.096, 0.014, 0.67],
    [0.069, 0.022, 0.78],
    [0.049, 0.037, 0.824],
    [0.035, 0.059, 0.92],
    [0.031, 0.076, 0.95],
    [0.031, 0.099, 1],
    [0.028, 0.116, 0.881],
    [0.021, 0.116, 0.85],
  ];
  for (let c = 0; c < 109; c++) {
    const a = c * s,
      f = c % 17 === 5,
      u = new Color(kit.pick([8487526, 9016953, 7108703, 9213826, 7833209])),
      l = kit.rand();
    for (const [p, [d, g, h]] of e.entries()) {
      const w = positions.length / 3;
      for (const y of [0, 1]) {
        const k = f && y === 0 ? max(0, (6 - p) * 0.003) : 0;
        positions.push(a + 65e-5 + y * (s - 0.0013), g, d - k);
        uvs.push(l + y * s, p * 0.022);
        const z = h * kit.between(0.87, 1);
        colors.push(z * u.r, z * u.g, z * u.b);
      }
      if (p) indices.push(w - 2, w - 1, w, w - 1, w + 1, w);
    }
  }
  kit.place(root, buildGeometryFromArrays(positions, uvs, indices, colors), "ivory", 16777215);
}
function buildShowers(parentGroup, ctx) {
  const kit = createShowerKit(ctx, 26755873);
  buildShowerBank(parentGroup, kit);
  buildRainShower(parentGroup, kit);
  buildHeronMural(parentGroup, kit);
  buildCubicleRow(parentGroup, kit);
  buildTreatmentBath(parentGroup, kit);
  buildWashbasins(parentGroup, kit);
  buildInstructionPlatesAndMixer(parentGroup, kit);
  buildCeilingLampsAndDucts(parentGroup, kit);
  buildDryingRacks(parentGroup, kit);
  buildToiletries(parentGroup, kit);
  buildPersonalEffects(parentGroup, kit);
  buildLaundryCart(parentGroup, kit);
  buildDripStains(parentGroup, kit);
  buildDebrisAndMud(parentGroup, kit);
  buildCoveSkirting(parentGroup, kit);
}
export {
  buildInfirmary,
  buildFiltrationRoom,
  buildShowers,
  buildLockerRoom,
  buildFoyer,
  foyerPrintAtlas,
  addNorthEnamelSigns,
};
