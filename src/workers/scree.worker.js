function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 1831565813) | 0;
    let r = Math.imul(state ^ (state >>> 15), 1 | state);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const largePieceMinSize = 235,
  cellSize = 3.5,
  { abs, min, max, cos, sin, round, floor } = Math,
  paletteBagA = [0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 6, 7],
  paletteBagB = [0, 1, 2, 3, 3, 3, 4, 5, 6, 6, 7, 7],
  paletteBagC = [0, 0, 1, 1, 1, 2, 3, 5, 5, 6, 7],
  paletteBagD = [0, 2, 2, 2, 3, 4, 5, 5, 6, 6, 6, 7, 7],
  roomSpecs = [
    [
      "hall",
      0,
      [-14.45, -17.46, -11.86, 17.46],
      232,
      paletteBagA,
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
      paletteBagA,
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
      paletteBagA,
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
      paletteBagA,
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
      paletteBagB,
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
      paletteBagC,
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
      paletteBagC,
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
      paletteBagB,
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
      paletteBagC,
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
      paletteBagC,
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
      paletteBagC,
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
      paletteBagD,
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
      paletteBagD,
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
      paletteBagD,
      [
        [11.36, -7.96, 2],
        [12.35, -0.62, 6],
        [11.03, 6.87, 4],
      ],
    ],
  ];
function scatterRoom(room, roomIndex, emitPiece) {
  const [, supportKind, [minX, minZ, maxX, maxZ], pieceBudgetK, paletteBag, clusters] = room,
    rng = mulberry32(1454967321 + roomIndex * 17177),
    pick = (d) => d[floor(rng() * d.length)],
    spanX = maxX - minX,
    spanZ = maxZ - minZ;
  let remaining = pieceBudgetK * 1e3;
  for (; remaining > 0;) {
    const d = rng(),
      baseColor = pick(paletteBag);
    let centerX = minX + rng() * spanX,
      centerZ = minZ + rng() * spanZ,
      color = baseColor,
      angle = 6.283 * rng();
    if (d < 0.37) {
      const [x, h, b] = pick(clusters);
      color = rng() < 0.67 ? b : baseColor;
      const X = 1.77 * rng() ** 1.7;
      centerX = x + cos(angle) * X;
      centerZ = h + sin(angle) * X;
      angle += (rng() - 0.5) * 1.41;
    } else if (d < 0.7) {
      const x = rng() * (spanX + spanZ),
        h = rng() > 0.5,
        b = 0.05 + 1.23 * rng() ** 2;
      if (x < spanX) {
        centerZ = h ? maxZ - b : minZ + b;
        angle = 0;
      } else {
        centerX = h ? maxX - b : minX + b;
        angle = 1.571;
      }
      angle += rng() * 0.65 - 0.325;
    }
    const spread = 0.08 + 0.72 * rng(),
      aspect = 0.14 + rng() * 0.69,
      cosAngle = cos(angle),
      sinAngle = sin(angle),
      pieceCount = 120 + floor(rng() * 552),
      sizeScale = d < 0.37 ? 1.09 : d < 0.83 ? 0.96 : 0.71;
    for (let x = 0; x < pieceCount && remaining > 0; x++) {
      const b = (rng() < 0.15 ? 2.36 : 1) * spread,
        X = (rng() + rng() - 1) * b,
        P = (rng() + rng() - 1) * b * aspect,
        px = centerX + X * cosAngle - P * sinAngle,
        pz = centerZ + X * sinAngle + P * cosAngle;
      if (
        px < minX ||
        px > maxX ||
        pz < minZ ||
        pz > maxZ ||
        (supportKind === 1 &&
          ((pz > 10.33 && abs(px + 6.5) < 2.72) || (pz < -6.03 && abs(px + 6.5) < 3.64 && rng() < 0.964))) ||
        (supportKind === 2 && px > 3.4 && pz > 8.38 && pz < 15.9) ||
        (supportKind === 0 && px > 3.43 && px < 5.5 && pz > 8.34 && pz < 15.9)
      )
        continue;
      const sizeRoll = rng(),
        sizeRand = rng(),
        rawSize =
          (sizeRoll < 0.002
            ? 840 + 710 * sizeRand * sizeRand
            : sizeRoll < 0.021
              ? 370 + 470 * sizeRand * sizeRand
              : sizeRoll < 0.086
                ? 175 + 195 * sizeRand * sizeRand
                : 30 + 145 * sizeRand * sizeRand * sizeRand) * sizeScale,
        size = max(24, round(rawSize)),
        radius = 64e-6 * size;
      if (min(px - minX, maxX - px, pz - minZ, maxZ - pz) < radius) continue;
      const pieceColor = rng() < 0.77 ? color : pick(paletteBag);
      emitPiece(px, pz, size, pieceColor, rng() * 65536);
      remaining--;
    }
  }
}
function buildScreeData() {
  const cells = [],
    totals = {},
    chunks = [];
  let count = 0;
  for (const [n, e] of roomSpecs.entries()) {
    const [zone, supportKind, [t, k, U, B], countK] = e,
      gridW = Math.ceil((U - t) / cellSize),
      gridH = Math.ceil((B - k) / cellSize),
      firstCell = cells.length;
    for (let z = 0; z < gridW * gridH; z++)
      cells.push({
        sector: zone,
        support: supportKind,
        hist: new Uint32Array(2048),
      });
    const pieceCount = countK * 1e3,
      raw = new Uint16Array(pieceCount * 4),
      address = new Uint16Array(pieceCount);
    let written = 0;
    scatterRoom(e, n, (z, F, S, H, I) => {
      const x = firstCell + floor((F - k) / cellSize) * gridW + floor((z - t) / cellSize);
      address[written] = x;
      cells[x].hist[S]++;
      const h = written++ * 4;
      raw[h] = round((z + 38) * 1e3);
      raw[h + 1] = round((F + 36) * 1e3);
      raw[h + 2] = S + (H << 11) + (supportKind << 14);
      raw[h + 3] = I;
    });
    chunks.push({
      address: address,
      raw: raw,
    });
    totals[zone] = (totals[zone] || 0) + pieceCount;
    count += pieceCount;
  }
  let cursor = 0;
  for (const n of cells) {
    const e = n.hist;
    n.start = cursor;
    for (let zone = 2047; zone >= 0; zone--) {
      if (zone === largePieceMinSize - 1) n.partition = cursor;
      const supportKind = e[zone];
      e[zone] = cursor;
      cursor += supportKind;
    }
    n.end = cursor;
  }
  const sortedData = new Uint16Array(count * 4);
  for (const { address: n, raw: e } of chunks)
    for (let zone = 0; zone < n.length; zone++) {
      const supportKind = zone * 4,
        t = cells[n[zone]].hist[e[supportKind + 2] & 2047]++ * 4;
      sortedData[t] = e[supportKind];
      sortedData[t + 1] = e[supportKind + 1];
      sortedData[t + 2] = e[supportKind + 2];
      sortedData[t + 3] = e[supportKind + 3];
    }
  for (const n of cells) delete n.hist;
  return {
    data: sortedData,
    cells: cells.filter((n) => n.start !== n.end),
    totals: totals,
    count: count,
  };
}
self.onmessage = () => {
  const o = buildScreeData();
  self.postMessage(o, [o.data.buffer]);
};
