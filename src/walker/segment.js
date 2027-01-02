/* ---- パーツ分け：骨から絵の中を広げていく ---- */
// 足の軸の、高さ y での横位置
const legAxisX = (j, y) => j.h.x + (j.f.x - j.h.x) * Math.max(0, Math.min(1, (y - j.h.y) / (j.f.y - j.h.y || 1)));
const colorDist = (a, b) =>
  Math.hypot(palette[a][0] - palette[b][0], palette[a][1] - palette[b][1], palette[a][2] - palette[b][2]);
// いちばん多いものの名前
const topKey = n => {
  const e = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return e && e[0];
};
// 細い横線の下端と太さを、おなかの高さの近くで探す
function lineAt(x, cy, lh, dn = lh * 0.3) {
  x = Math.round(x);
  if (x < 0 || x >= W) return null;
  for (let y = Math.round(cy + dn); y > cy - lh * 0.45; y--)
    if (outline[y * W + x]) {
      let t = y;
      while (t > 0 && outline[t * W + x]) t--;
      return y - t <= EDGE.maxLine && t > 3 && mask[(t - 3) * W + x] ? { y, t: y - t } : null;
    }
  return null;
}
// 列 x を足の中から上へたどり、足が終わる高さを返す。線の下端か、色の変わり目 (bare)。
// おなかの線より下の色の変わり目は、くつ下のような足の中の模様かもしれないので、その上に線があれば線を優先する
function legEnd(x, cy, lh, up) {
  if (x < 0 || x >= W) return null;
  let y = Math.round(cy + lh * 0.42);
  const col = {};
  for (let q = 0; q < lh * 0.3; q++) {
    const i = ((y + q) | 0) * W + x;
    if (i < W * H && mask[i] && !outline[i]) col[colorAt[i]] = (col[colorAt[i]] || 0) + 1;
  }
  const own = topKey(col);
  if (!own) return null;
  let change = null;
  for (; y > Math.max(4, cy - lh * up); y--) {
    const i = y * W + x;
    if (!mask[i]) continue;
    // 足の中で色が変わったあとは、細い色の帯を線とまちがえないように、輪郭の色の線だけを見る
    const line = change || y > cy ? outline : ink;
    if (line[i]) {
      let t = y;
      while (t > 4 && line[t * W + x]) t--;
      const a = (t - 3) * W + x;
      if (y - t > EDGE.maxLine || !mask[a]) return change;
      return { y, color: colorDist(colorAt[a], own) > EDGE.colorDiff };
    }
    if (
      !change &&
      colorDist(colorAt[i], own) > EDGE.colorDiff &&
      mask[i - 3 * W] &&
      colorDist(colorAt[i - 3 * W], own) > EDGE.colorDiff
    ) {
      if (y <= cy) return { y, color: true, bare: true };
      change = { y, color: false, bare: true };
    }
  }
  return change;
}
// 手前の足でも、上に線があって胴体と色がちがえば、胴体の裏から出ている足とみなす
function isCapped(j) {
  if (!j.w || !j.cy) return false;
  const lh = j.f.y - j.cy,
    v = [];
  for (let o = -j.w * 0.5; o <= j.w * 0.5; o++) v.push(legEnd(Math.round(j.h.x + o), j.cy, lh, 0.5));
  const n = v.filter(Boolean);
  return n.length > v.length * 0.7 && n.filter(q => q.color).length > n.length * 0.6;
}
// 足の軸から片側 (s=-1 は左、1 は右) の幅を、高さ y の関数で返す。
// つま先ではなく、つけ根のすぐ下で測り、太さが変わる足にも合うよう、高さごとの幅を直線で近似する
function legSide(j, cy, lh, s) {
  const v = [];
  for (let f = 0.2; f < 0.64; f += 0.04) {
    const y = Math.round(cy + lh * f),
      x0 = Math.round(legAxisX(j, y));
    let q = 0,
      hit = false;
    for (; q < j.w * 1.9; q++) {
      const x = x0 + s * q;
      if (x < 0 || x >= W || !mask[y * W + x]) break;
      if (q > j.w * 0.35 && ink[y * W + x]) hit = true;
      else if (hit) break;
    }
    v.push([y, q]);
  }
  const sl = [];
  for (let a = 0; a < v.length; a++)
    for (let b = a + 3; b < v.length; b++) sl.push((v[b][1] - v[a][1]) / (v[b][0] - v[a][0] || 1));
  const m = Math.max(-0.5, Math.min(0.5, median(sl))),
    q0 = median(v.map(([y, q]) => q - m * y));
  return y => Math.max(j.w * 0.4, Math.min(j.w * 1.7, q0 + m * Math.max(cy, Math.min(cy + lh * 0.65, y)))) + 3;
}
// 手前の足に隠れたおなかの線を、左右の線をつないで胴体に描き足すための、線の位置 (c.band)
function setBellyBand(c, k, j, lh) {
  const { cy } = c,
    ax = legAxisX(j, cy);
  const find = s => {
    const v = [],
      side = s < 0 ? c.lo : c.hi,
      at = q => {
        const x = ax + s * (side + q),
          l = lineAt(x, cy, lh, Math.max(8, lh * 0.12));
        return l && mask[(l.y - l.t - 2) * W + Math.round(x)] ? l : null;
      };
    // 足のすぐ横が太ももの斜めの線なら、それがおなかの線に届く所 (skip) から先を見る
    let skip = 0;
    for (let q = 4; q < lh && skip === q - 4; q++) {
      // 出だしは足の線からゆるやかに曲がることがあるので、もっと先までの傾きでも見る
      const a = at(q);
      if (a && (skip ? [6] : [6, 12]).some(n => a.y - at(q + n)?.y >= n * EDGE.thighSlope)) skip++;
    }
    if (skip < 6) skip = 0;
    else skip += 4;
    if (s < 0) c.skipL = skip;
    else c.skipR = skip;
    for (let q = 4; q < 20; q++) {
      const l = at(skip + q);
      if (l) v.push(l);
    }
    // 太ももの線の先では、つながる所（いちばん高い所）に合わせる
    const ys = v.map(l => l.y);
    return v.length > 2 ? { y: skip ? Math.min(...ys, ...[0, 1, 2, 3].map(q => at(skip + q)?.y ?? H)) : median(ys), t: median(v.map(l => l.t)) } : null;
  };
  const l = find(-1),
    r = find(1);
  c.nl = !!l;
  c.nr = !!r;
  const a = l || r || { y: cy, t: 4 },
    b = r || l || { y: cy, t: 4 };
  for (const e of [a, b]) {
    e.y = Math.min(Math.max(e.y, Math.round(cy - lh * (c.skipL || c.skipR ? 0.25 : 0.08))), Math.round(cy + Math.max(6, lh * 0.1)));
    e.t = Math.min(e.t, 9);
  }
  if (c.skipL || c.skipR) {
    const from = c.skipR ? ax + c.hi : ax - c.lo;
    thighEnd[k] = { from, to: from + (c.skipR || -c.skipL), y: (c.skipR ? b : a).y, low: lh * EDGE.thighPin };
  }
  c.band = x => {
    // 左右の線の高さがちがうときは、足の中ほどで変える（足のすぐ横で、見えている線とずれないように）
    const f = clamp(((x - ax + c.lo) / (c.lo + c.hi) - 0.35) / 0.3, 0, 1);
    return { y: Math.round(a.y + (b.y - a.y) * f), t: Math.max(2, Math.round(a.t + (b.t - a.t) * f)) };
  };
}
// となりの列で下端が y だった細い線の、列 x での下端。なめらかに続いていなければ null
function nextLine(x, y) {
  for (const d of [0, 1, -1, 2, -2]) {
    const v = y + d;
    if (!outline[v * W + x] || outline[(v + 1) * W + x]) continue;
    let t = v;
    while (t > 0 && outline[t * W + x]) t--;
    return v - t <= EDGE.maxLine ? v : null;
  }
  return null;
}
// 奥の足は、上を横切る線（おなかや胸の線）より下だけ。線そのものは胴体のもの。境目の高さが c.cut
function setFarCut(c, k, j, lh) {
  const { cy } = c,
    ax = legAxisX(j, cy),
    a = Math.round(ax - j.w * 0.7),
    b = Math.round(ax + j.w * 0.7),
    f = [],
    bare = [];
  for (let x = a; x <= b; x++) {
    const e = legEnd(x, cy, lh, 2.2);
    f.push(e ? e.y : -1);
    if (e && e.bare) bare.push(x);
  }
  // 中央から外へたどり、急に下がる所（足のたての輪郭）は使わない
  const m = f.length >> 1;
  for (const s of [1, -1]) {
    let last = -1,
      lq = 0;
    for (let q = m; q >= 0 && q < f.length; q += s) {
      if (f[q] < 0) continue;
      if (last >= 0 && f[q] - last > (Math.abs(q - lq) > 1 ? 3 : 5)) f[q] = -1;
      else {
        last = f[q];
        lq = q;
      }
    }
  }
  const seen = f.filter(v => v >= 0),
    found = seen.length > f.length * 0.3;
  const near = i => {
    let a = i,
      b = i;
    while (a >= 0 && !(f[a] >= 0)) a--;
    while (b < f.length && !(f[b] >= 0)) b++;
    if (a < 0 && b >= f.length) return median(seen);
    if (a < 0 || b >= f.length) return f[a < 0 ? b : a];
    // 抜けた所は、両側をまっすぐつなぐ
    return a === b ? f[a] : Math.round(f[a] + ((f[b] - f[a]) * (i - a)) / (b - a));
  };
  // 端の外側は、線の傾きのまま少し延ばす
  const beyond = (i, s) => {
    const inner = near(i + s * EDGE.slopeSpan),
      rise = (near(i) - inner) / EDGE.slopeSpan;
    return o => near(i) + clamp(Math.round(rise * o), -EDGE.extend, EDGE.extend);
  };
  const first = f.findIndex(v => v >= 0),
    last = f.length - 1 - [...f].reverse().findIndex(v => v >= 0),
    left = beyond(first, 1),
    right = beyond(last, -1);
  const ends = x => {
    const i = x - a;
    return i < first ? left(first - i) : i > last ? right(i - last) : near(i);
  };
  // 足がつけ根より下で細くなる絵では、足の輪郭に当たって、上の線を見失う。見えている端の列から線の下端を1列ずつたどり、
  // 傾きのまま延ばした高さより下にあれば、そちらを使う（線の下半分を足に入れないように）
  const seenLine = new Map();
  if (found)
    for (const [i, s] of [
      [first, -1],
      [last, 1],
    ])
      for (let x = a + i + s, y = f[i]; x > 0 && x < W - 1; x += s) {
        y = nextLine(x, y);
        if (y === null) break;
        if (y > ends(x)) seenLine.set(x, y);
      }
  c.seenLine = x => seenLine.get(x);
  c.cut = x => (found ? (seenLine.get(x) ?? ends(x)) + 1 : cy);
  for (const x of bare) seams.push([x, c.cut(x) - 1]);
  // 足の断面を、そのままつけ根まで延ばすための情報（胴体の裏に隠れる太もも）
  let yr = 0;
  for (let x = a; x <= b; x++) yr = Math.max(yr, c.cut(x));
  yr = Math.min(Math.round(j.f.y - 2), yr + Math.round(lh * 0.12) + 3);
  farTop[k] = {
    yr,
    cut: c.cut,
    lo: Math.round(c.L(yr) - 3),
    hi: Math.round(c.R(yr) - 3),
    y0: Math.round(j.h.y - (c.lo + c.hi) * 0.35),
    ax: y => Math.round(legAxisX(j, y)),
  };
}
// 足 k の、胴体との境目と幅を測る。大きさを測れない足は null
function measureLeg(k) {
  const j = J[k],
    far = isFar(k) || isCapped(j);
  if (!j.w || !j.cy) return null;
  back[k] = far;
  const cy = Math.min(j.cy, j.f.y - 4),
    lh = j.f.y - cy,
    c = { far, cy, w: j.w + 1, deep: cy + Math.max(9, lh * 0.18) };
  c.L = legSide(j, cy, lh, -1);
  c.R = legSide(j, cy, lh, 1);
  c.lo = c.L(cy);
  c.hi = c.R(cy);
  legExt[k] = { lo: y => c.L(y) + 2, hi: y => c.R(y) + 2, ax: y => legAxisX(j, y) };
  if (far) setFarCut(c, k, j, lh);
  else setBellyBand(c, k, j, lh);
  return c;
}
const unit = (a, b) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};
// 画素 (x,y) がパーツ k になってよいかを調べる関数を作る
function makeAllowed(L, cuts) {
  // その画素から下へ、絵がどこまで続いているか
  const N = W * H,
    bottomOf = new Int16Array(N);
  for (let i = N - 1; i >= 0; i--)
    if (mask[i]) bottomOf[i] = i + W < N && mask[i + W] ? bottomOf[i + W] : (i / W) | 0;
  const plane = {};
  for (const k of L) plane[k] = [J[k].h, unit(J[k].h, J[k].f)];
  return (k, x, y) => {
    const p = plane[k];
    if (!p) return true;
    const c = cuts[k];
    if (!c) return (x - p[0].x) * p[1].x + (y - p[0].y) * p[1].y > 0;
    if (c.far ? y <= c.cut(x) : y <= p[0].y) return false;
    // 足の幅の外では、下まで伸びている列だけが足。それ以外はおなか
    const dx = x - legAxisX(J[k], y),
      e = x + Math.sign(dx) * 16;
    if ((dx < 0 ? -dx <= c.L(y) : dx <= c.R(y)) || (y > c.cy && bottomOf[y * W + x] > c.deep)) return true;
    // 外側の輪郭（すぐ外が背景）は、足と一緒に動かす
    return y <= c.cy + 4 && Math.abs(dx) < c.w * 1.7 && (e < 0 || e >= W || !mask[y * W + e]);
  };
}
// 骨の線や頭の円など、確実にそのパーツだとわかる所に色を置く
function seedParts(L, cuts, allowed) {
  const put = (k, x, y) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    if (mask[i] && lab[i] === NONE && allowed(k, x, y)) lab[i] = k;
  };
  const line = (k, a, b) => {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)) || 1;
    for (let i = 0; i <= n; i++)
      for (const o of [0, 1]) put(k, a.x + ((b.x - a.x) * i) / n + o, a.y + ((b.y - a.y) * i) / n);
  };
  for (const k of L) {
    line(k, J[k].h, J[k].k);
    line(k, J[k].k, J[k].f);
  }
  if (cfg.tail) line(TAIL, J.tail, J.tip);
  line(HEAD, J.neck, J.head);
  const R = Math.hypot(J.head.x - J.neck.x, J.head.y - J.neck.y) * 0.7;
  for (let y = -R; y < R; y++)
    for (let x = -R; x < R; x++) if (x * x + y * y < R * R) put(HEAD, J.head.x + x, J.head.y + y);
  // 胴体：しっぽ・首・前後のつけ根を結ぶ四角形。下端は、奥の足の上の線を越えない
  const d = dirOf(),
    hips = L.map(k => {
      const c = cuts[k],
        p = J[k].h;
      return c && c.far ? { x: p.x, y: Math.min(p.y, c.cut(Math.round(p.x)) - 4) } : p;
    }).sort((a, b) => d * (b.x - a.x)),
    h0 = hips[0],
    h1 = hips[hips.length - 1];
  const mid = { x: (J.tail.x + J.neck.x + h0.x + h1.x) / 4, y: (h0.y + h1.y) / 2 },
    inner = p => ({ x: p.x + (mid.x - p.x) * 0.22, y: p.y + (mid.y - p.y) * 0.22 }),
    bt = inner(J.tail),
    bn = inner(J.neck);
  const g = mk(W, H).getContext('2d');
  g.beginPath();
  for (const p of [bt, bn, h0, h1]) g.lineTo(p.x, p.y);
  g.fill();
  const bd = g.getImageData(0, 0, W, H).data;
  for (let i = 0; i < W * H; i++) if (bd[i * 4 + 3] > 128) put(BODY, i % W, i / W);
  line(BODY, bt, bn);
}
// 置いた色を近い順に広げる。線をまたぐのは「遠い」とみなし、描かれた輪郭に沿って分ける
function growParts(allowed) {
  const N = W * H,
    // 頭としっぽは、つけ根より後ろへ広がりにくくする
    soft = {
      [HEAD]: [J.neck, unit(J.neck, J.head), GROW.headBack],
      [TAIL]: [J.tail, unit(J.tail, J.tip), GROW.tailBack],
    };
  const grow = strict => {
    const Q = 1024,
      bk = Array.from({ length: Q }, () => []),
      dist = new Int32Array(N).fill(1e9);
    let left = 0;
    for (let i = 0; i < N; i++)
      if (lab[i] !== NONE) {
        dist[i] = 0;
        bk[0].push(i);
        left++;
      }
    for (let t = 0; left > 0; t++) {
      const b = bk[t % Q];
      for (let s = 0; s < b.length; s++) {
        left--;
        const i = b[s];
        if (dist[i] !== t) continue;
        const x = i % W,
          y = (i / W) | 0,
          k = lab[i];
        for (let a = -1; a < 2; a++)
          for (let c = -1; c < 2; c++) {
            const u = x + a,
              v = y + c;
            if ((!a && !c) || u < 0 || v < 0 || u >= W || v >= H) continue;
            const j = v * W + u;
            if (!mask[j] || (strict && !allowed(k, u, v))) continue;
            let w = a && c ? 3 : 2;
            if (ink[j]) w += GROW.lineCost;
            const p = soft[k];
            if (p && (u - p[0].x) * p[1].x + (v - p[0].y) * p[1].y < 0) w = (w * p[2]) | 0;
            if (t + w < dist[j]) {
              dist[j] = t + w;
              lab[j] = k;
              bk[(t + w) % Q].push(j);
              left++;
            }
          }
      }
      b.length = 0;
    }
  };
  grow(true);
  // どこにも入らなかった所は、条件をゆるめて広げる
  for (let i = 0; i < N; i++)
    if (mask[i] && lab[i] === NONE) {
      grow(false);
      break;
    }
}
// 手前の足：つけ根からおなかの線まで、足の幅の中はすべて足にする
function fillNearLeg(j, k, c) {
  const lh = j.f.y - c.cy,
    take = i => {
      if (lab[i] === BODY && ov[i] === NONE) lab[i] = k;
    },
    edge = {}; // 左 (-1) と右 (1) の、足の線の外側の端
  for (let y = Math.max(0, Math.ceil(j.h.y)); y <= c.cy + lh * 0.4 && y < H; y++) {
    const ax = legAxisX(j, y);
    for (let x = Math.max(0, Math.ceil(ax - c.L(y))); x <= Math.min(W - 1, ax + c.R(y)); x++) take(y * W + x);
    // おなかの線より上では、体の中にある足の輪郭の線を、太さの途中で切らない
    for (const [from, s] of [
      [Math.ceil(ax - c.L(y)) - 1, -1],
      [Math.floor(ax + c.R(y)) + 1, 1],
    ]) {
      if (!mask[y * W + clamp(from + s * EDGE.legLine * 3, 0, W - 1)]) continue;
      for (let q = 0; q < EDGE.legLine; q++) {
        const x = from + s * q,
          b = c.band(x);
        if (x < 1 || x > W - 2 || y >= b.y - b.t - 2 || !outline[y * W + x] || lab[y * W + x - s] !== k) break;
        take(y * W + x);
      }
      // 輪郭の線の外側まで足に入っていれば、胴体に戻す（足と一緒に動いて、おなかの線を隠さないように）
      let n = 0;
      while (n < EDGE.legSlack && lab[y * W + from - s * (n + 1)] === k && !outline[y * W + from - s * (n + 1)]) n++;
      let hidden = false;
      // おなかの線と重なる高さでは、足の線の外側の端が見えないので、すぐ上の端に合わせる
      const b = c.band(from);
      if (y > b.y - b.t - EDGE.bandSlack && y <= b.y + EDGE.bandSlack && edge[s] !== undefined) {
        const last = clamp((from - s - edge[s]) * s, 0, EDGE.legSlack - 1);
        hidden = last - n > EDGE.bandSlack;
        if (hidden) n = last;
      }
      if (n < EDGE.legSlack && (hidden || outline[y * W + from - s * (n + 1)]) && y <= b.y + EDGE.bandSlack) {
        edge[s] = from - s * (n + 1);
        for (; n > 0; n--) if (ov[y * W + from - s * n] === NONE) lab[y * W + from - s * n] = BODY;
      }
    }
  }
}
// 手前の足：輪郭の線がつけ根の少し上まで続いていれば、線の端まで足に入れる（端だけが胴体に残って、ちぎれないように）
function takeLineEnds(j, k, c) {
  const top = Math.ceil(j.h.y),
    ax = legAxisX(j, top),
    reach = (j.f.y - c.cy) * EDGE.lineEnd,
    starts = [];
  for (let x = Math.max(1, Math.round(ax - c.L(top))); x <= Math.min(W - 2, ax + c.R(top)); x++)
    if (outline[top * W + x] && lab[top * W + x] === k) starts.push(top * W + x);
  const line = spread(starts, i => outline[i] && i < top * W && lab[i] === BODY && ov[i] === NONE).flat(),
    end = line.reduce((a, i) => Math.min(a, i), top * W);
  if (top - ((end / W) | 0) <= reach) for (const i of line) lab[i] = k;
}
// 手前の足：おなかの線より下に残った胴体を、足に入れる
function fillBelowBelly(j, k, c) {
  const ax = legAxisX(j, c.cy),
    lh = j.f.y - c.cy;
  for (let x = Math.max(1, Math.round(ax - c.lo - Math.max(14, c.skipL))); x < Math.min(W - 1, ax + c.hi + Math.max(14, c.skipR)); x++) {
    // 太ももの斜めの線の上では、後ろにおなかの線を描き足せるように、線より少し上から足に入れる
    const b = c.band(x),
      thigh = (c.skipL && x < ax - c.lo) || (c.skipR && x > ax + c.hi),
      toEnd = x < ax ? x - (ax - c.lo - c.skipL) : ax + c.hi + c.skipR - x, // 斜めの線の端までの距離
      over = Math.round(clamp(toEnd - EDGE.thighOver, 0, EDGE.thighOver));
    for (let y = thigh ? b.y - b.t - over : b.y + 3; y < c.cy + lh * 0.7; y++) {
      const i = y * W + x;
      if (lab[i] === BODY && ov[i] === NONE) lab[i] = k;
    }
    // 太ももの線より下に見えている色は、奥の足のもの
    const l = thigh && lineAt(x, c.cy, lh, Math.max(8, lh * 0.2));
    if (l && !onlyTwoLegs())
      for (let y = l.y + 1; y < l.y + lh * 0.2; y++) {
        const i = y * W + x;
        if (lab[i] === k && ov[i] === NONE && !outline[i]) lab[i] = k + 1;
      }
  }
}
// 手前の足：太ももの斜めの線がおなかの線より上へ続いていれば、つけ根の少し上まで足に入れる
// （つけ根より上は体と同じ動きなので、そこで分ければ、足が動いても線がずれない）
function takeThighLine(j, k, c) {
  const s = c.skipR ? 1 : -1,
    skip = c.skipR || c.skipL;
  if (!skip) return;
  const ax = legAxisX(j, c.cy),
    to = Math.round(s > 0 ? ax + c.hi + skip : ax - c.lo - skip),
    b = c.band(to),
    above = b.y - b.t - 1, // おなかの線のすぐ上の高さ
    stop = Math.max(1, Math.round(j.h.y) - SHAPE.overlap),
    isLine = (x, y) => x > 0 && x < W - 1 && outline[y * W + x],
    take = (x, y) => {
      const i = y * W + x;
      if (lab[i] === BODY && ov[i] === NONE) lab[i] = k;
    };
  // 高さ y で、x の近くにある線の、外側と内側の端
  const lineNear = (x, y, reach) => {
    for (let q = 0; q <= reach; q++)
      for (const v of [x + q, x - q]) {
        if (!isLine(v, y)) continue;
        let [out, into] = [v, v];
        while (isLine(out + s, y)) out += s;
        while (isLine(into - s, y)) into -= s;
        return Math.abs(out - into) < EDGE.maxLine ? { out, into } : null;
      }
    return null;
  };
  const first = lineNear(to, above, EDGE.maxLine);
  // おなかの線と重なる高さでは、線の端が見えないので、すぐ上の端に合わせる
  if (first) for (let y = above + 1; y <= b.y; y++) for (let x = to; (first.out - x) * s >= 0; x += s) take(x, y);
  for (let y = above, l = first; l && y > stop; y--, l = lineNear(l.out, y, 3)) {
    for (let x = l.out; (x - l.into) * s >= 0; x -= s) take(x, y);
    // 線の内側も足に入れる（線が動いたあとに、反対側の色がのぞかないように）
    if (y >= j.h.y) for (let x = l.into - s; (x - ax) * s > 0 && lab[y * W + x] === BODY; x -= s) take(x, y);
  }
}
// 奥の足：おなかの線の下に残った、輪郭の根元（出っぱり）を胴体から外す
function trimFarRoot(j, k, c) {
  const lh = j.f.y - c.cy,
    ax = legAxisX(j, c.cy),
    a = Math.round(ax - c.lo - 26),
    b = Math.round(ax + c.hi + 26),
    v = [];
  for (let x = a; x <= b; x++) {
    const l = lineAt(x, c.cy, lh * 1.2);
    v.push(c.seenLine(x) ?? (l ? l.y : null));
  }
  for (let x = a + 8; x <= b - 8; x++) {
    if (x < 0 || x >= W) continue;
    let lim = -1;
    for (let q = -13; q <= 0; q++) {
      let mn = 1e9,
        n = 0;
      for (let z = 0; z <= 13; z++) {
        const e = v[x - a + q + z];
        if (e != null) {
          mn = Math.min(mn, e);
          n++;
        }
      }
      if (n > 4) lim = Math.max(lim, mn);
    }
    if (lim < 0) continue;
    lim++;
    for (let y = lim + 1; y < c.cy + lh * 0.6; y++) {
      const i = y * W + x;
      if (lab[i] === BODY && ov[i] === NONE && (ink[i] || y > lim + 3 || colorDist(colorAt[i], colorAt[(lim - 8) * W + x]) > EDGE.colorDiff)) {
        const d = x - ax;
        // 足の幅のすぐ外は、足の輪郭の線
        lab[i] = d >= -c.lo - EDGE.legLine && d <= c.hi + EDGE.legLine ? k : NONE;
      }
    }
  }
}
// 足の輪郭の線の外側に、となりの足の地の色が細く残っていれば、となりの足に戻す
function dropSlivers(legs) {
  for (const k of legs)
    eachIsland(
      i => lab[i] === k && !ink[i] && ov[i] === NONE,
      c => {
        if (c.length >= SHAPE.scrap) return;
        const next = {};
        for (const i of c) for (const j of around(i)) if (j >= 0 && !ink[j] && isLeg(lab[j]) && lab[j] !== k) next[lab[j]] = (next[lab[j]] || 0) + 1;
        const o = topKey(next);
        if (o) for (const i of c) lab[i] = +o;
      },
    );
}
// 手前と奥の足の線が1つに重なった所は、手前の足の線の太さを超えた分を、奥の足に戻す
function splitSharedLine(k) {
  const far = k + 1,
    isOwn = withinLine(lab.map(v => (v === k ? 1 : 0)), 0.5),
    extra = i => lab[i] === k && outline[i] && ov[i] === NONE && !isOwn(i),
    starts = [];
  for (let i = 0; i < W * H; i++) if (lab[i] === k && outline[i] && around(i).some(j => j >= 0 && lab[j] === far) && extra(i)) starts.push(i);
  for (const i of spread(starts, extra).flat()) lab[i] = far;
}
// 手前の足のすぐ横で、奥の足との間の背景が、おなかの線の高さまで食い込んでいる所。足が動くと、おなかの線が途切れて背景がのぞくので、
// 足の中の線 (c.band) から、食い込みの先に見えている線までをつなぐ。つなぐ範囲と線の高さを c.bridges に入れる
function bridgeWedge(j, k, c) {
  const ax = legAxisX(j, c.cy),
    lh = j.f.y - c.cy;
  c.bridges = [];
  if (onlyTwoLegs()) return;
  for (const s of [-1, 1]) {
    const side = s < 0 ? c.lo : c.hi,
      edge = Math.round(ax + s * side),
      at = q => lineAt(edge + s * q, c.cy, lh, Math.max(8, lh * 0.12));
    // 食い込みの先で、線がなめらかに続き始める所
    let q = 0;
    const smooth = q => [0, 1, 2, 3].every(n => at(q + n) && Math.abs(at(q + n).y - at(q).y) <= n + 1);
    while (q < EDGE.wedge && !smooth(q)) q++;
    if (q === EDGE.wedge) continue;
    const end = { x: edge + s * q, ...at(q) };
    // 線のすぐ下の、胴体に入っているふちまでを線の太さとみなして、先の線と段にならないようにする
    for (let n = 0; n < 4 && lab[(end.y + 1) * W + end.x] === BODY; n++) {
      end.y++;
      end.t++;
    }
    const start = Math.round(ax + s * (side - (c.lo + c.hi) * EDGE.bridgeFrom)),
      from = c.band(start),
      line = x => {
        const f = (x - start) / (end.x - start);
        return { y: Math.round(from.y + (end.y - from.y) * f), t: Math.max(2, Math.round(from.t + (end.t - from.t) * f)) };
      };
    // 足の中の線をそのまま横へ延ばすと、線の太さごと背景に出る所があるときだけ、つなぐ
    let wedge = false;
    for (let x = edge - s * EDGE.legSlack; x !== end.x; x += s) {
      const b = c.band(x);
      if (!mask[(b.y - b.t) * W + x]) wedge = true;
    }
    if (!wedge) continue;
    c.bridges.push({ s, start, end: end.x, line });
    // 足の輪郭の外側の端。足の線がまっすぐ見えている、おなかの線のすぐ下で測る
    const outer = rowSpans(k, Math.round(c.cy))
      .slice(0, Math.round(lh * 0.3))
      .map(r => (s < 0 ? r.left : r.right));
    const leg = median(outer);
    for (let x = edge - s * EDGE.legSlack; x !== end.x; x += s) {
      const b = line(x);
      for (let y = b.y - b.t - 3; y < c.cy + lh * 0.2; y++) {
        const i = y * W + x;
        if (!mask[i] || ov[i] !== NONE) continue;
        // おなかの線の切れ端は胴体に、線より下に残った胴体は奥の足に戻す
        if (lab[i] === k && (x - leg) * s > 1 && y <= b.y) lab[i] = BODY;
        else if (lab[i] === BODY && y > b.y && (x - leg) * s > 1) lab[i] = k + 1;
      }
    }
  }
}
// 手前の足の後ろに描き足す胴体を決める。under は種類 (UNDER_…)、underColor は色、keep は絵の端でも残すかどうか
function markUnder(L, cuts) {
  const N = W * H,
    near = L.filter(k => cuts[k] && !cuts[k].far);
  under = new Uint8Array(N);
  underColor = new Uint8Array(N).fill(NO_COLOR);
  keep = new Uint8Array(N);
  const mark = (i, kind, k) => {
    const c = cuts[k],
      d = (i % W) - legAxisX(J[k], (i / W) | 0);
    under[i] = kind;
    underColor[i] = c.fill;
    keep[i] = (d < 0 ? c.nl : c.nr) ? 1 : 0;
  };
  // 足のすぐ横の、胴体の地の色
  for (const k of near) {
    const c = cuts[k],
      lh = J[k].f.y - c.cy,
      ax = legAxisX(J[k], c.cy),
      n = {};
    for (let x = Math.max(0, Math.round(ax - c.lo - 24)); x < Math.min(W, ax + c.hi + 24); x++)
      if (x < ax - c.lo - 3 || x > ax + c.hi + 3)
        for (let y = Math.round(c.cy - lh * 0.45); y < c.cy - 5; y++) {
          const i = y * W + x;
          if (lab[i] === BODY && !ink[i]) n[colorAt[i]] = (n[colorAt[i]] || 0) + 1;
        }
    c.fill = +(topKey(n) ?? NO_COLOR);
  }
  // 手前の足の中
  for (let i = 0; i < N; i++) {
    const k = lab[i],
      c = cuts[k];
    if (!mask[i] || !c || c.far) continue;
    const y = (i / W) | 0,
      b = c.band(i % W),
      h = J[k].h.y;
    if (y > b.y) continue;
    // 太ももの斜めの線は、つけ根より上で体と足の両方に描き、切れ目ができないようにする。反対側の輪郭は、ふつうの足と同じに扱う
    const e = thighEnd[k],
      overlaps = e && y < h && outline[i] && ((i % W) - legAxisX(J[k], y)) * (e.to - e.from) > 0;
    mark(i, y > b.y - b.t || overlaps ? UNDER_LINE : y < h + (c.cy - h) * 0.55 ? UNDER_HIP : UNDER_FILL, k);
  }
  // 手前の足のすぐ横にある、ほかの足の中
  for (const k of near) {
    const c = cuts[k],
      lh = J[k].f.y - c.cy,
      ax = legAxisX(J[k], c.cy);
    for (let x = Math.max(1, Math.round(ax - c.lo - 9)); x < Math.min(W - 1, ax + c.hi + 9); x++) {
      const b = c.band(x);
      for (let y = Math.round(c.cy - lh * 0.6); y <= b.y; y++) {
        const i = y * W + x;
        if (!mask[i] || under[i] || !(isLeg(lab[i]) || (lab[i] === NONE && ov[i] === NONE))) continue;
        let by = b.y;
        if (x < ax - c.lo || x > ax + c.hi) {
          const o = cuts[lab[i]];
          if (o && o.far && o !== c) {
            const t = o.cut(x);
            if (by > t + 10) continue;
            by = Math.min(by, t + 1);
          }
        }
        if (y <= by) mark(i, y > by - b.t ? UNDER_LINE : UNDER_FILL, k);
      }
    }
  }
  // 奥の足との間で、つないだおなかの線と、その上の胴体
  for (const k of near)
    for (const { s, start, end, line } of cuts[k].bridges)
      for (let x = start; x !== end; x += s) {
        const { y: by, t } = line(x);
        for (let y = Math.round(J[k].h.y); y <= cuts[k].cy; y++) {
          const i = y * W + x;
          if (ov[i] !== NONE) continue;
          if (y > by) under[i] = 0;
          else if (y > by - t) mark(i, UNDER_LINE, k);
          else if (under[i] !== UNDER_HIP) mark(i, UNDER_FILL, k);
        }
      }
}
// 手でぬり分けた所を優先し、残りは胴体にする
function applyPaint() {
  for (let i = 0; i < W * H; i++) {
    const o = ov[i];
    if (!mask[i] || o === ERASE) lab[i] = NONE;
    else if (o !== NONE) lab[i] = onlyTwoLegs() && isFar(o) ? nearOf(o) : o;
    else if (lab[i] === NONE) lab[i] = BODY;
  }
}
function segment() {
  const L = drawnLegs(),
    cuts = {};
  lab = new Uint8Array(W * H).fill(NONE);
  farTop = {};
  legExt = {};
  thighEnd = {};
  seams = [];
  back = {};
  for (const k of L) {
    const c = measureLeg(k);
    if (c) cuts[k] = c;
  }
  const allowed = makeAllowed(L, cuts);
  seedParts(L, cuts, allowed);
  growParts(allowed);
  const each = (far, f) => {
    for (const k of L) if (cuts[k] && cuts[k].far === far) f(J[k], k, cuts[k]);
  };
  each(false, fillNearLeg);
  each(false, takeLineEnds);
  each(false, fillBelowBelly);
  each(false, takeThighLine);
  each(true, trimFarRoot);
  dropSlivers(L);
  each(false, (j, k) => splitSharedLine(k));
  each(false, bridgeWedge);
  markUnder(L, cuts);
  applyPaint();
}
