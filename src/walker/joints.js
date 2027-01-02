/* ---- 関節の自動推定 ---- */
function runs(y) {
  const r = [];
  let s = -1;
  for (let x = 0; x <= W; x++) {
    const m = x < W && mask[y * W + x];
    if (m && s < 0) s = x;
    if (!m && s >= 0) {
      if (x - s > 3) r.push([s, x]);
      s = -1;
    }
  }
  return r;
}
// 絵の範囲・向き・列ごとの上端と下端を測る
function measureBody() {
  let x0 = W,
    x1 = 0,
    y0 = H,
    y1 = 0;
  for (let i = 0; i < W * H; i++)
    if (mask[i]) {
      const x = i % W,
        y = (i / W) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const empty = x1 <= x0;
  if (empty) {
    x0 = 0;
    x1 = W - 1;
    y0 = 0;
    y1 = H - 1;
  }
  const bw = x1 - x0,
    bh = y1 - y0,
    mx = (x0 + x1) / 2;
  const topY = [],
    botY = [];
  for (let x = 0; x < W; x++) {
    topY[x] = H;
    botY[x] = -1;
    for (let y = 0; y < H; y++)
      if (mask[y * W + x]) {
        if (topY[x] === H) topY[x] = y;
        botY[x] = y;
      }
  }
  // 上のほうが右に寄っていれば右向き (d=1)、左に寄っていれば左向き (d=-1)
  let sx = 0,
    sn = 0;
  for (let y = y0; y < y0 + bh * 0.3; y++)
    for (let x = x0; x < x1; x++)
      if (mask[y * W + x]) {
        sx += x;
        sn++;
      }
  const d = sn && sx / sn < mx ? -1 : 1;
  // 絵の範囲に対する割合から位置を出す（u はお尻側が0、頭側が1）
  const P = (u, v) => ({ x: d > 0 ? x0 + bw * u : x1 - bw * u, y: y0 + bh * v });
  // 背中などの高さ：ならんだ列の上端の中央値
  const topNear = xs => median(xs.map(x => topY[clamp(x, x0, x1)]));
  return { empty, x0, x1, y0, y1, bw, bh, topY, botY, d, P, topNear };
}
// おなかの下のいちばん広いすき間（後ろ足と前足のあいだ）を探す
function findLegGap({ x0, x1, y0, bw, bh }) {
  let best = null;
  for (let f = LEGS.scanBottom; f >= LEGS.scanTop; f -= LEGS.scanStep) {
    const r = runs(Math.round(y0 + bh * f)).filter(a => a[1] - a[0] > bw * LEGS.minWidth);
    for (let i = 1; i < r.length; i++) {
      const g = r[i][0] - r[i - 1][1],
        m = (r[i][0] + r[i - 1][1]) / 2;
      if (m > x0 + bw * LEGS.gapLeft && m < x1 - bw * LEGS.gapRight && (!best || g > best.g * LEGS.gapWider))
        best = { g, m: Math.round(m), a: r[i - 1][1], b: r[i][0] };
    }
  }
  return best;
}
// おなかの線の高さと、その中ほどの列。すき間の中に奥の足が見えていても、おなかの線だけを拾う
function findBelly({ y1, botY }, gap) {
  const xs = [];
  for (let x = gap.a + 2; x < gap.b - 2; x++) if (botY[x] > 0) xs.push(x);
  const v = xs.map(x => botY[x]).sort((p, q) => p - q),
    mn = v[Math.floor(v.length * LEGS.bellyPick)] ?? botY[gap.m];
  const ok = xs.filter(x => botY[x] >= mn - 2 && botY[x] < mn + (y1 - mn) * LEGS.bellyBand);
  if (!ok.length) return { m: gap.m, belly: botY[gap.m] };
  return {
    m: ok.reduce((p, q) => (Math.abs(q - gap.m) < Math.abs(p - gap.m) ? q : p)),
    belly: median(ok.map(x => botY[x])),
  };
}
// 前後どちらかの足のかたまりを、手前と奥の2本に分ける。分け目がなければ1本のまま返す
function splitLegs({ y1, bh, botY }, xs, belly, deep) {
  const lh = y1 - belly,
    a = xs[0],
    b = xs[xs.length - 1],
    w = b - a;
  let cut = 0,
    sc = 0;
  for (let x = Math.round(a + w * LEGS.splitFrom); x <= a + w * LEGS.splitTo; x++) {
    if (!deep(x)) {
      // すき間が見える
      cut = x;
      sc = 9;
      break;
    }
    let h = 0,
      n = 0;
    const e = Math.min(botY[x], y1) - lh * 0.12;
    for (let y = Math.round(belly + lh * 0.1); y < e; y++) {
      n++;
      // 両側に絵がある線だけ数える
      if (!mask[y * W + x - 13] || !mask[y * W + x + 13]) continue;
      for (let k = -3; k < 4; k++)
        if (ink[y * W + x + k]) {
          h++;
          break;
        }
    }
    const near = 1 - Math.abs((x - a) / w - 0.52) * 0.3,
      v = n ? (h / n) * near : 0;
    if (v > sc) {
      // 足の境目の線
      sc = v;
      cut = x;
    }
  }
  if (sc < LEGS.splitScore) {
    // 足の下端の段差
    const h1 = median(xs.filter(x => x < a + w / 2).map(x => botY[x])),
      h2 = median(xs.filter(x => x >= a + w / 2).map(x => botY[x]));
    if (Math.abs(h1 - h2) > bh * LEGS.stepDiff) {
      const m = (h1 + h2) / 2;
      cut = xs.find(x => x > a + w * 0.2 && botY[x] > m !== h1 > m) || Math.round(a + w / 2);
      sc = 1;
    }
  }
  // x: 足の中央、b: 足裏の高さ、w: 太さの半分
  // 足裏は、いちばん低い点ではなく代表値にする（となりの足のつま先に引っぱられないように）
  const leg = q => ({
    x: (q[0] + q[q.length - 1]) / 2,
    b: q.map(x => botY[x]).sort((a, b) => a - b)[Math.floor((q.length - 1) * LEGS.sole)],
    w: (q[q.length - 1] - q[0]) / 2,
  });
  const l = xs.filter(x => x < cut),
    r = xs.filter(x => x > cut);
  return sc >= LEGS.splitScore && l.length > 3 && r.length > 3 ? [leg(l), leg(r)] : [leg(xs)];
}
// 足を探す。legs は [後ろ手前, 後ろ奥, 前手前, 前奥]、count は絵に描いてある足の数
function findLegs(body) {
  const { x0, x1, y0, y1, bh, botY, d, P } = body;
  const guess = () => ({
    legs: [0.2, 0.34, 0.6, 0.72].map(u => ({ h: P(u, 0.66), f: P(u, 0.94) })),
    belly: y0 + bh * 0.66,
    count: 4,
  });
  const gap = findLegGap(body);
  if (!gap) return guess();
  const { m, belly } = findBelly(body, gap),
    lh = y1 - belly;
  if (!(lh > bh * LEGS.minHeight)) return guess();
  const deep = x => botY[x] > belly + lh * LEGS.depth;
  // すき間の中ほどから左右へたどり、足のある列を集める
  const group = s => {
    const xs = [];
    let x = m;
    while (x > x0 && x < x1 && !deep(x)) x += s;
    for (let miss = 0; x >= x0 && x <= x1 && miss < lh * LEGS.missRun + 4; x += s) {
      if (deep(x)) {
        miss = 0;
        xs.push(x);
      } else miss++;
    }
    return xs.sort((a, b) => a - b);
  };
  const A = group(-1),
    B = group(1);
  if (!(A.length > 3 && B.length > 3)) return guess();
  let a = splitLegs(body, A, belly, deep),
    b = splitLegs(body, B, belly, deep);
  if (a.length !== b.length) {
    // 片方だけ2本に見えたら、もう片方も2本とみなす
    const half = (g, xs) => {
      if (g.length > 1) return g;
      const w = xs[xs.length - 1] - xs[0];
      return [0.35, 0.65].map(u => ({ x: xs[0] + w * u, b: g[0].b, w: g[0].w * 0.6 }));
    };
    a = half(a, A);
    b = half(b, B);
  }
  // 下まで伸びているほうを、手前の足とみなす
  const order = g => {
    if (d < 0) g.reverse();
    return g.length > 1 && g[1].b > g[0].b + bh * LEGS.nearDiff ? [g[1], g[0]] : g;
  };
  const hind = order(d > 0 ? a : b),
    fore = order(d > 0 ? b : a);
  const legs = [hind[0], hind[1] || hind[0], fore[0], fore[1] || fore[0]].map(l => ({
    h: { x: l.x, y: belly },
    f: { x: l.x, y: l.b - (l.b - belly) * LEGS.ankle },
    w: l.w,
    gy: l.b,
  }));
  return { legs, belly, count: a.length > 1 ? 4 : 2 };
}
// つけ根をおなかの線より少し上（胴体の中）に置く。cy はおなかの線の高さで、つけ根を動かしても変わらない
function raiseHips(body, legs, belly) {
  const x = Math.round(legs[0].h.x),
    bk = body.topNear([x, x + 4, x - 4]);
  for (const l of legs)
    if (l.w) {
      const up = Math.min((l.f.y - belly) * HIP.upLeg, Math.max(0, belly - bk) * HIP.upBody);
      l.h.y = belly - up;
      l.cy = belly;
    }
  // 奥の足のつけ根は、手前の足を基準にし、足が地面につく高さの差だけ上下にずらす（背中には近づけすぎない）
  for (const [n, f] of [
    [legs[0], legs[1]],
    [legs[2], legs[3]],
  ])
    if (n.w && f.w)
      f.h.y = Math.max(belly - Math.max(0, belly - bk) * HIP.upBodyFar, Math.min(belly - 2, n.h.y + f.gy - n.gy));
}
// 絵から、太さが 2r より細い部分を除いた形の、列ごとの上の端と、左右の端
function thickPart(r) {
  const core = erode(mask, r),
    topY = new Int32Array(W).fill(H);
  let x0 = W,
    x1 = -1;
  for (let i = 0; i < W * H; i++)
    if (core[i]) {
      const x = i % W,
        y = ((i / W) | 0) - r;
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      for (let u = Math.max(0, x - r); u <= Math.min(W - 1, x + r); u++) if (y < topY[u]) topY[u] = y;
    }
  return { topY, x0, x1 };
}
// 頭：背中より高く出ている範囲（角は除く）。見つからなければ、前3分の1の上半分の重心
function findHead({ x0, x1, y0, bw, bh, topY, d, P }, belly, bx, back) {
  // 上の端 ys から、頭の範囲 { hs: 始まり, front: 前の端, w: 幅, top: 上の端 } を調べる。見つからなければ null
  const range = (ys, front) => {
    let hs = bx;
    while (hs >= x0 && hs <= x1 && ys[hs] >= back - bh * HEAD_AT.rise) hs += d;
    const w = (front - hs) * d;
    if (w <= bw * HEAD_AT.minWidth || w >= bw * HEAD_AT.maxWidth) return null;
    return { hs, front, w, top: top(ys, hs, front) };
  };
  const top = (ys, from, to) => {
    let t = H;
    for (let x = Math.min(from, to); x <= Math.max(from, to); x++) t = Math.min(t, ys[x] ?? H);
    return t;
  };
  // 細い部分を除いた形で、頭の上の端が大きく下がるなら、その上は角とみなして、頭の大きさに数えない
  const thick = thickPart(Math.round(bh * HEAD_AT.thin)),
    bare = range(thick.topY, d > 0 ? thick.x1 : thick.x0),
    tip = bare && top(topY, bare.hs, bare.front),
    horned = !!bare && bare.top - tip > (back - tip) * HEAD_AT.horn,
    r = horned ? bare : range(topY, d > 0 ? x1 : x0);
  if (r)
    return {
      x: (r.hs + r.front) / 2,
      y: r.top + Math.min(r.w * 0.4, (belly - r.top) * 0.5),
      w: r.w,
      top: r.top,
      tip, // 角の先の高さ
      horned,
    };
  let sx = 0,
    sy = 0,
    n = 0;
  for (let y = y0; y < y0 + bh * 0.5; y++)
    for (let x = x0; x < x1; x++)
      if (mask[y * W + x] && (d > 0 ? x > x0 + bw * HEAD_AT.front : x < x1 - bw * HEAD_AT.front)) {
        sx += x;
        sy += y;
        n++;
      }
  return { x: n ? sx / n : P(0.82, 0).x, y: n ? sy / n : P(0, 0.25).y, w: bw * 0.3 };
}
// 首：頭から胴体の中ほど (mid) へ向かう途中で、輪郭線を横切る所
function findNeck(head, mid) {
  const { x: hx, y: hy } = head,
    D = Math.hypot(mid.x - hx, mid.y - hy) || 1,
    want = Math.min(head.w * (head.horned ? NECK_AT.fromHorned : NECK_AT.fromHead), D * NECK_AT.maxWay);
  let nr = want,
    nb = D * 0.6;
  // 目や口のような小さな線は、首の線とみなさない
  const dark = inkDark || inkStrong,
    line = new Uint8Array(W * H);
  eachIsland(
    i => dark[i],
    c => {
      const xs = c.map(i => i % W),
        x0 = xs.reduce((a, b) => Math.min(a, b)),
        x1 = xs.reduce((a, b) => Math.max(a, b)),
        high = ((c.reduce((a, b) => Math.max(a, b)) / W) | 0) - ((c.reduce((a, b) => Math.min(a, b)) / W) | 0);
      if (Math.max(x1 - x0, high) > head.w * NECK_AT.minLine) for (const i of c) line[i] = 1;
    },
  );
  for (let q = want * NECK_AT.searchFrom; q < D * NECK_AT.searchTo; q++) {
    const X = Math.round(hx + ((mid.x - hx) * q) / D),
      Y = Math.round(hy + ((mid.y - hy) * q) / D);
    if (X < 0 || Y < 0 || X >= W || Y >= H) break;
    if (line[Y * W + X] && Math.abs(q - want) < nb) {
      nb = Math.abs(q - want);
      nr = q;
    }
  }
  return { x: hx + ((mid.x - hx) * nr) / D, y: hy + ((mid.y - hy) * nr) / D };
}
// しっぽ：後ろの端から、細い部分をたどる。swing は振ってよいかどうか
function findTail({ x0, x1, y0, bw, bh, d, P }, hip) {
  const total = mask.reduce((a, b) => a + b, 0);
  let end = null;
  for (let k = 0; k < bw && !end; k++) {
    const x = d > 0 ? x0 + k : x1 - k,
      ys = [];
    for (let y = y0; y < y0 + bh * 0.8; y++) if (mask[y * W + x]) ys.push(y);
    if (ys.length) end = { x, y: median(ys) };
  }
  end = end || P(0, 0.4);
  const from = (i, p) => Math.hypot((i % W) - p.x, ((i / W) | 0) - p.y);
  // s から ok の画素だけをたどり、歩数ごとの画素 (lv) と合計 (n) を返す
  const flood = (s, ok) => {
    const lv = spread([s], ok, { limit: total * 0.5 });
    return { lv, n: lv.reduce((n, l) => n + l.length, 0) };
  };
  // 端のまわりで、ok にあてはまるいちばん近い画素。なければ -1
  const nearest = (r, y2, ok) => {
    let s = -1,
      v = 1e9;
    for (let y = Math.max(0, (end.y - r) | 0); y < y2; y++)
      for (let x = Math.max(0, end.x - r); x < Math.min(W, end.x + r + 1); x++) {
        const i = y * W + x,
          q = from(i, end);
        if (ok(i) && q < v) {
          v = q;
          s = i;
        }
      }
    return s;
  };
  const farthest = (f, p, init) => {
    let far = init,
      m = 0;
    for (const l of f.lv)
      for (const i of l) {
        const q = from(i, p);
        if (q > m) {
          m = q;
          far = i;
        }
      }
    return { far, m };
  };
  const at = i => ({ x: i % W, y: (i / W) | 0 });
  let base = null,
    tip = end,
    stub = false;
  // 線で囲まれた中だけをたどる。線に切れ目があれば、線を太らせて (g) ふさぐ
  const s0 = nearest(16, Math.min(H, end.y + 17), i => mask[i] && !outline[i]);
  for (const g of [0, 2, 4, 6, 8, 10, 12]) {
    let start = s0,
      ok = j => mask[j] && !outline[j];
    if (g) {
      const wall = erode(
        outline.map(v => (v ? 0 : 1)),
        g,
      );
      ok = j => mask[j] && wall[j];
      start = nearest(40, Math.min(H, end.y + 40), ok);
    }
    if (start < 0) break;
    const f = flood(start, ok);
    if (!(f.n > 12 && f.n < total * TAIL_AT.maxArea)) continue;
    const { far, m } = farthest(f, end, s0);
    base = at(far);
    stub = f.n / (m * m) > TAIL_AT.stubArea; // 丸くて短いしっぽは振らない
    const t = farthest(f, base, -1);
    if (t.far >= 0) tip = at(t.far); // 端は「付け根から最も遠い点」に取り直す
    // 後ろの端がしっぽの途中にあると、つけ根と先が入れかわることがある。足のつけ根から絵の中をたどって、先に着くほうがつけ根
    if (!stub) {
      const first = spread([(hip.y | 0) * W + (hip.x | 0)], j => mask[j])
        .flat()
        .find(i => i === far || i === t.far);
      if (first === t.far) [base, tip] = [tip, base];
    }
    break;
  }
  if (!base) {
    // 線で囲まれていなければ、急に太くなる手前をつけ根とする
    const f = flood(end.y * W + end.x, j => mask[j]),
      w = f.lv.map(l => l.length),
      cen = a => ({
        x: a.reduce((s, i) => s + (i % W), 0) / a.length,
        y: a.reduce((s, i) => s + ((i / W) | 0), 0) / a.length,
      });
    for (let k = 8; k < w.length - 1 && k < bw * 0.6; k++) {
      const m = median(w.slice(2, k));
      if (w[k] > m * TAIL_AT.widen + 3) {
        base = cen(f.lv[Math.max(1, k - 3)]);
        break;
      }
    }
  }
  const l = base ? Math.hypot(base.x - tip.x, base.y - tip.y) : 0,
    swing = !stub && l > bw * TAIL_AT.minLength && l < bw * TAIL_AT.maxLength;
  return { tail: swing || stub ? base : { x: tip.x + d * bw * TAIL_AT.defaultLength, y: tip.y }, tip, swing };
}
function autoJoints() {
  findInk();
  const body = measureBody(),
    { bh, d } = body;
  empty = body.empty;
  const { legs, belly, count } = findLegs(body);
  cfg.legs = count;
  raiseHips(body, legs, belly);
  const leg = (l, fore) => ({
    w: l.w,
    cy: l.cy || 0,
    h: { ...l.h },
    k: { x: (l.h.x + l.f.x) / 2 + d * (fore ? 1 : -1) * bh * 0.012, y: (l.h.y + l.f.y) / 2 },
    f: { ...l.f },
  });
  J = {
    [HIND_NEAR]: leg(legs[0], 0),
    [HIND_FAR]: leg(legs[1], 0),
    [FRONT_NEAR]: leg(legs[2], 1),
    [FRONT_FAR]: leg(legs[3], 1),
  };
  const hindX = (J[HIND_NEAR].h.x + J[HIND_FAR].h.x) / 2,
    foreX = (J[FRONT_NEAR].h.x + J[FRONT_FAR].h.x) / 2;
  const bx = Math.round((J[HIND_NEAR].h.x * 2 + hindX) / 3),
    back = body.topNear([-6, -3, 0, 3, 6].map(k => bx + k));
  const head = findHead(body, belly, bx, back);
  J.head = { x: head.x, y: head.y };
  J.neck = findNeck(head, { x: hindX * 0.45 + foreX * 0.55, y: belly - (belly - Math.max(back, body.y0)) * 0.4 });
  // 頭を回す大きさの割合。角の先が振れる幅を、角がないときの頭の上の端とそろえる
  J.head.calm = head.horned ? (J.neck.y - head.top) / (J.neck.y - head.tip) : 1;
  const t = findTail(body, J[HIND_NEAR].h);
  J.tail = t.tail;
  J.tip = t.tip;
  cfg.tail = t.swing;
}
const dirOf = () => (J.head.x + J.neck.x >= J[HIND_NEAR].h.x + J.tail.x ? 1 : -1);
const onlyTwoLegs = () => cfg.legs === 2;
const drawnLegs = () => (onlyTwoLegs() ? [FRONT_NEAR, HIND_NEAR] : LEG);
