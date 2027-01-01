/* ---- 画像の読み込みと背景消し ---- */
// 絵を取り込み、背景を消して、関節を判定する
function load(im, w, h, ox = 0, oy = 0, again = true) {
  const s = Math.min(3, 470 / Math.max(w, h)),
    iw = Math.max(8, Math.round(w * s)),
    ih = Math.max(8, Math.round(h * s));
  W = iw + PICK.margin * 2;
  H = ih + PICK.margin * 2;
  const c = mk(W, H),
    g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.beginPath();
  g.rect(PICK.margin, PICK.margin, iw, ih);
  g.clip();
  g.drawImage(
    im,
    PICK.margin - ox * s,
    PICK.margin - oy * s,
    (im.naturalWidth || im.width || w) * s,
    (im.naturalHeight || im.height || h) * s,
  );
  usePicture(c, g);
  ov = new Uint8Array(W * H).fill(NONE);
  makeMask();
  if (again) {
    // 余白が多い絵は、動物のまわりだけを大きく取り込み直す
    let a = W,
      b = 0,
      c1 = H,
      e = 0;
    for (let i = 0; i < W * H; i++)
      if (mask[i]) {
        const x = i % W,
          y = (i / W) | 0;
        a = Math.min(a, x);
        b = Math.max(b, x);
        c1 = Math.min(c1, y);
        e = Math.max(e, y);
      }
    const m = PICK.cropPad;
    if (b > a && b - a + m * 2 < iw * PICK.cropBelow && e - c1 + m * 2 < ih * PICK.cropBelow) {
      const X = Math.max(0, a - PICK.margin - m) / s,
        Y = Math.max(0, c1 - PICK.margin - m) / s;
      return load(im, Math.min(w - X, (b - a + m * 2) / s), Math.min(h - Y, (e - c1 + m * 2) / s), X, Y, false);
    }
  }
  autoJoints();
}
function usePicture(c, g) {
  picture = c;
  src = g.getImageData(0, 0, W, H).data;
}
// 前に取り込んだ絵と、直した内容を、そのまま戻す
function restore(im, joints, paint) {
  W = im.width;
  H = im.height;
  const c = mk(W, H),
    g = c.getContext('2d');
  g.drawImage(im, 0, 0);
  usePicture(c, g);
  J = joints;
  ov = paint;
  remask();
}
function remask() {
  makeMask();
  findInk();
}
function makeMask() {
  const N = W * H;
  mask = new Uint8Array(N);
  let clear = 0;
  for (let y = PICK.margin; y < H - PICK.margin; y++)
    for (let x = PICK.margin; x < W - PICK.margin; x++) if (src[(y * W + x) * 4 + 3] < PICK.solidAlpha) clear++;
  for (let i = 0; i < N; i++) mask[i] = src[i * 4 + 3] >= PICK.solidAlpha ? 1 : 0;
  if (cfg.cut && clear < N * PICK.clearRatio) {
    // 縁の色の中央値を背景色とみなし、外側からつながる部分だけ消す
    const e = [[], [], []];
    for (let x = 6; x < W - 6; x++)
      for (const y of [6, H - 7]) for (let k = 0; k < 3; k++) e[k].push(src[(y * W + x) * 4 + k]);
    for (let y = 6; y < H - 6; y++)
      for (const x of [6, W - 7]) for (let k = 0; k < 3; k++) e[k].push(src[(y * W + x) * 4 + k]);
    const bg = e.map(a => a.sort((p, q) => p - q)[a.length >> 1]),
      t = cfg.tol,
      like = new Uint8Array(N),
      g = cfg.gap;
    for (let i = 0; i < N; i++) {
      const o = i * 4;
      like[i] = !mask[i] || Math.hypot(src[o] - bg[0], src[o + 1] - bg[1], src[o + 2] - bg[2]) < t ? 1 : 0;
    }
    const open = erode(like, g),
      out = new Uint8Array(N),
      edge = [];
    for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
    spread(edge, j => open[j], { seen: out });
    for (let k = 0; k < g + 1; k++) {
      const a = out.slice();
      for (let i = 0; i < N; i++) if (!a[i] && like[i] && touches(a, i)) out[i] = 1;
    }
    for (let i = 0; i < N; i++) if (out[i]) mask[i] = 0;
  }
  // 小さなゴミを消す
  eachIsland(
    i => mask[i],
    c => {
      if (c.length < PICK.speck) for (const p of c) mask[p] = 0;
    },
  );
}
/* ---- 描かれた線を見つける（まわりより暗く、細い部分） ---- */
let ink,
  inkStrong,
  inkDark,
  outline, // ink のうち、輪郭の色のすぐ近くだけ。細い色の帯は、まわりより暗いだけで ink に入ることがある
  under,
  underColor,
  keep,
  seams = [],
  back = {},
  farTop = {},
  legExt = {},
  thighEnd = {}; // 太ももの斜めの線が、おなかの線に届く所
function findInk() {
  const N = W * H,
    R = INK.radius;
  let a = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    a[i] = mask[i] ? brightness(src[o], src[o + 1], src[o + 2]) : 255;
  }
  const l = a,
    pass = (a, f) => {
      for (const [st, n, m] of [
        [1, W, H],
        [W, H, W],
      ]) {
        const o = new Float32Array(N);
        for (let v = 0; v < m; v++)
          for (let u = 0; u < n; u++) {
            const at = k => (st === 1 ? v * W + k : k * W + v);
            let b = a[at(u)];
            for (let k = Math.max(0, u - R); k <= Math.min(n - 1, u + R); k++) b = f(b, a[at(k)]);
            o[at(u)] = b;
          }
        a = o;
      }
      return a;
    };
  const c = pass(pass(a, Math.max), Math.min);
  ink = new Uint8Array(N);
  inkStrong = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const d = c[i] - l[i];
    ink[i] = mask[i] && d > INK.diff ? 1 : 0;
    inkStrong[i] = mask[i] && d > INK.strongDiff ? 1 : 0;
  }
  inkDark = null;
  // 黒い模様にくっついた輪郭も拾う：いちばん暗い色で、細い部分
  const dk = [];
  for (let i = 0; i < N; i += 3) if (ink[i]) dk.push(l[i]);
  if (dk.length > 20) {
    dk.sort((a, b) => a - b);
    const th = dk[Math.floor(dk.length * INK.darkPart)] + INK.darkRange,
      D = new Uint8Array(N);
    for (let i = 0; i < N; i++) D[i] = mask[i] && l[i] < th ? 1 : 0;
    const er = erode(D, INK.thick),
      inv = er.map(v => (v ? 0 : 1)),
      op = erode(inv, INK.thickAround);
    inkDark = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (D[i] && op[i]) ink[i] = inkStrong[i] = inkDark[i] = 1;
  }
  outline = ink;
  if (inkDark) {
    const away = erode(
      inkDark.map(v => (v ? 0 : 1)),
      INK.blur,
    );
    outline = ink.map((v, i) => (v && !away[i] ? 1 : 0));
  }
}
