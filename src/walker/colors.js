/* ---- 減色 ---- */
// クレヨンなどの線がかすれた所は、線の色とまわりの色が混ざって、別の薄い色になる。線の色 line にそろえて、線が切れて見えないようにする
function joinFaded(line) {
  const from = palette[line],
    gap = (a, b) => a.map((v, z) => v - b[z]),
    dot = (a, b) => a.reduce((n, v, z) => n + v * b[z], 0);
  // 線の色に、ほかの色を混ぜた色か
  const mixed = palette.map((c, i) => {
    const v = gap(c, from);
    return palette.some((other, j) => {
      if (i === line || j === i || j === line) return false;
      const u = gap(other, from),
        t = dot(u, v) / dot(u, u);
      return t > 0 && t < COLOR.fadeMix && Math.hypot(...v.map((x, z) => x - t * u[z])) < COLOR.fadeOff;
    });
  });
  const light = i => brightness(src[i * 4], src[i * 4 + 1], src[i * 4 + 2]),
    onLine = i => ink[i] && colorAt[i] === line,
    faded = [];
  eachIsland(
    j => ink[j] && mixed[colorAt[j]],
    c => {
      const l = c.map(light).sort((a, b) => a - b);
      if (median(l) - l[0] < COLOR.fadeVary) return;
      // 線の途中にある小さな切れ目か、線の色に近い暗さが残っている線
      const between = c.length <= COLOR.fadeGap && c.some(i => around(i).some(j => j >= 0 && onLine(j)));
      if (between || l[0] - brightness(...from) < COLOR.lineDiff) faded.push(...c);
    },
  );
  for (const i of faded) colorAt[i] = line;
}
function quantize() {
  const N = W * H,
    K = cfg.cols,
    bins = new Map();
  for (let i = W; i < N - W; i++)
    if (mask[i]) {
      const o = i * 4;
      let f = 0;
      for (const j of [o + 4, o - 4, o + W * 4, o - W * 4])
        f = Math.max(
          f,
          Math.abs(src[o] - src[j]) + Math.abs(src[o + 1] - src[j + 1]) + Math.abs(src[o + 2] - src[j + 2]),
        );
      const w = f < COLOR.flatDiff ? 1 : COLOR.edgeWeight,
        key = ((src[o] >> 3) << 10) | ((src[o + 1] >> 3) << 5) | (src[o + 2] >> 3);
      let b = bins.get(key);
      if (!b) bins.set(key, (b = [0, 0, 0, 0]));
      b[0] += src[o] * w;
      b[1] += src[o + 1] * w;
      b[2] += src[o + 2] * w;
      b[3] += w;
    }
  const pts = [...bins.values()].map(b => [b[0] / b[3], b[1] / b[3], b[2] / b[3], b[3]]).sort((a, b) => b[3] - a[3]);
  const D = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  if (!pts.length) {
    palette = [[0, 0, 0]];
    colorAt = new Uint8Array(N);
    return;
  }
  palette = [pts[0].slice(0, 3)];
  const dist = pts.map(p => D(p, palette[0]));
  while (palette.length < K) {
    let bi = -1,
      bv = 0;
    pts.forEach((p, i) => {
      const v = dist[i] * Math.sqrt(p[3]);
      if (dist[i] > COLOR.minDist && v > bv) {
        bv = v;
        bi = i;
      }
    });
    if (bi < 0) break;
    const c = pts[bi].slice(0, 3);
    palette.push(c);
    pts.forEach((p, i) => (dist[i] = Math.min(dist[i], D(p, c))));
  }
  const near = p => {
    let b = 0,
      v = 1e9;
    for (let i = 0; i < palette.length; i++) {
      const e = D(p, palette[i]);
      if (e < v) {
        v = e;
        b = i;
      }
    }
    return b;
  };
  for (let t = 0; t < COLOR.rounds; t++) {
    const s = palette.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      const a = s[near(p)];
      a[0] += p[0] * p[3];
      a[1] += p[1] * p[3];
      a[2] += p[2] * p[3];
      a[3] += p[3];
    }
    palette = palette.map((c, i) => (s[i][3] ? s[i].slice(0, 3).map(v => v / s[i][3]) : c));
  }
  // 暗い線をあとに描く
  palette.sort((a, b) => brightness(...b) - brightness(...a));
  colorAt = new Uint8Array(N);
  const cache = new Map();
  for (let i = 0; i < N; i++)
    if (mask[i]) {
      let o = i * 4;
      if (ink[i]) {
        let v = 1e9,
          b = o;
        for (let a = -1; a < 2; a++)
          for (let c = -1; c < 2; c++) {
            const j = i + a * W + c;
            if (!ink[j]) continue;
            const p = j * 4,
              q = src[p] + src[p + 1] * 2 + src[p + 2];
            if (q < v) {
              v = q;
              b = p;
            }
          }
        o = b;
      }
      const k = (src[o] << 16) | (src[o + 1] << 8) | src[o + 2];
      let v = cache.get(k);
      if (v === undefined) cache.set(k, (v = near([src[o], src[o + 1], src[o + 2]])));
      colorAt[i] = v;
    }
  // 輪郭線の色をそろえる（似た濃い色に分かれると、線が点線のように途切れるため）
  {
    const c = new Int32Array(palette.length);
    for (let i = 0; i < N; i++) if (ink[i]) c[colorAt[i]]++;
    let m = 0;
    palette.forEach((p, i) => {
      if (c[i] * (i >= palette.length / 2 ? 1 : 0.5) > c[m] * (m >= palette.length / 2 ? 1 : 0.5)) m = i;
    });
    const near = palette.map(
      p =>
        Math.hypot(...p.map((v, z) => v - palette[m][z])) < COLOR.lineDiff ||
        brightness(...p) < brightness(...palette[m]),
    );
    for (let i = 0; i < N; i++) if (ink[i] && near[colorAt[i]]) colorAt[i] = m;
    joinFaded(m);
  }
  // 小さな色の島をまわりの色に混ぜる
  eachIsland(
    (j, i) => mask[j] && colorAt[j] === colorAt[i],
    c => {
      if (c.length >= COLOR.island) return;
      const v = colorAt[c[0]],
        cnt = {};
      for (const p of c)
        for (const j of around(p))
          if (j >= 0 && mask[j] && colorAt[j] !== v) cnt[colorAt[j]] = (cnt[colorAt[j]] || 0) + 1;
      const far = q => Math.hypot(...palette[v].map((t, z) => t - palette[q][z])),
        b = Object.entries(cnt).sort((a, b) => far(a[0]) - far(b[0]) || b[1] - a[1])[0];
      if (b) for (const p of c) colorAt[p] = +b[0];
    },
  );
}
