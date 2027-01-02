/* ---- 輪郭をなぞってベクター化 ---- */
const DX = [1, 0, -1, 0],
  DY = [0, 1, 0, -1];
function trace(inside) {
  const VW = W + 1,
    e = new Uint8Array(VW * (H + 1)),
    loops = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!inside[i]) continue;
      if (!y || !inside[i - W]) e[y * VW + x] |= 1;
      if (x === W - 1 || !inside[i + 1]) e[y * VW + x + 1] |= 2;
      if (y === H - 1 || !inside[i + W]) e[(y + 1) * VW + x + 1] |= 4;
      if (!x || !inside[i - 1]) e[(y + 1) * VW + x] |= 8;
    }
  for (let s = 0; s < e.length; s++)
    while (e[s]) {
      let v = s,
        d = 0;
      while (!((e[s] >> d) & 1)) d++;
      let p = [];
      for (;;) {
        e[v] &= ~(1 << d);
        const x = v % VW,
          y = (v / VW) | 0;
        p.push([x + DX[d] / 2, y + DY[d] / 2]);
        v += DX[d] + DY[d] * VW;
        let f = -1;
        for (const t of [1, 0, 3]) {
          const n = (d + t) % 4;
          if ((e[v] >> n) & 1) {
            f = n;
            break;
          }
        }
        if (f < 0) break;
        d = f;
      }
      if (p.length < 8) continue;
      for (let k = 0; k < 3; k++)
        p = p.map((a, i) => {
          const b = p[(i + p.length - 1) % p.length],
            c = p[(i + 1) % p.length];
          return [(a[0] * 2 + b[0] + c[0]) / 4, (a[1] * 2 + b[1] + c[1]) / 4];
        });
      const n = Math.max(4, Math.round(p.length / 3.4)),
        o = [];
      for (let i = 0; i < n; i++) o.push(p[Math.floor((i * p.length) / n)]);
      loops.push(o);
    }
  return loops;
}

/* ---- パーツの形を作る ----
   作りかけの形は { k: パーツの番号, m: 形の中の画素は1, q: 画素ごとの色 } で表し、少しずつ足したり削ったりする */
// 太ももの後ろの胴体：足が動いてもすき間が出ないよう、中の線を消して塗っておく。外側の輪郭は足のほうに任せる。
// 塗ったあとの色を返し、輪郭に近くて塗らない所は under から外す
function paintBehindThighs() {
  const q = colorAt.slice(),
    fill = mostUsedColor(i => under[i] && under[i] < UNDER_HIP && !ink[i]),
    dark = mostUsedColor(i => ink[i] && lab[i] === BODY);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!under[i]) continue;
      if (!keep[i] && (x < 14 || x > W - 15 || !mask[i - 13] || !mask[i + 13])) {
        if (under[i] !== UNDER_HIP) under[i] = 0;
      } else if (under[i] === UNDER_LINE) q[i] = dark;
      else if (under[i] < UNDER_HIP && underColor[i] < NO_COLOR) q[i] = underColor[i];
      else if (ink[i]) q[i] = fill;
    }
  hideBodyRim();
  // 足の輪郭の線の後ろは、線の外側に見えている色を続けて塗る（足が動いて線がずれても、ちがう色がのぞかないように）
  const seen = i => lab[i] === BODY && !under[i] && !ink[i],
    hidden = i => under[i] && under[i] !== UNDER_LINE;
  for (let y = 0; y < H; y++)
    for (let x = SHAPE.behindLine; x < W - SHAPE.behindLine; x++)
      for (const s of [-1, 1]) {
        const i = y * W + x,
          from = i + s * SHAPE.fringe;
        if (!hidden(i) || !outline[i] || !seen(i + s) || !seen(from)) continue;
        for (let n = 1 - SHAPE.fringe; n < SHAPE.behindLine; n++) {
          const at = i - s * n;
          // 足の上の端の近くは、足が動くとのぞくので塗らない
          if (n < 0 ? seen(at) : hidden(at) && hidden(at - SHAPE.fringe * W)) q[at] = colorAt[from];
        }
      }
  // 太ももの線は、上が胴体、下が足に分かれる。分かれ目で線が細くならないように、胴体の線を足の裏へ少しのばす
  let ends = [];
  for (let i = W; i < W * (H - 1); i++) if (lab[i] === BODY && !under[i] && ink[i] && q[i] === dark) ends.push(i);
  for (let t = 0; t < SHAPE.lineOverlap; t++) {
    ends = [...new Set(ends.flatMap(i => [i + W - 1, i + W, i + W + 1]))].filter(i => hidden(i) && ink[i] && colorAt[i] === dark);
    for (const i of ends) q[i] = dark;
  }
  // 奥の足に接する線のふちに残った、足の色のにじみを、線の色にそろえる
  for (let i = W * 4; i < W * (H - 3); i++)
    if (lab[i] === BODY && !under[i] && [1, 2, 3].some(n => isFar(lab[i + n * W])) && [1, 2, 3, 4].some(n => colorAt[i - n * W] === dark))
      q[i] = dark;
  for (const [x, y] of seams)
    for (let n = 0; n < 4; n++) {
      const i = (y - n) * W + x;
      if (lab[i] === BODY) q[i] = dark;
    }
  return q;
}
// 手前の足の外側の輪郭の後ろに描き足した胴体を、下ほど内側へ引っこめる（足が動いたときに、胴体の線の端が足の外へ飛び出さないように）
function hideBodyRim() {
  for (const k of drawnLegs()) {
    if (farTop[k] || !J[k].cy) continue;
    for (const s of [-1, 1]) {
      let top = -1;
      for (let y = 1; y < J[k].cy; y++) {
        let x = Math.round(legAxisX(J[k], y));
        while (x > 0 && x < W - 1 && mask[y * W + x + s]) x += s;
        if (lab[y * W + x] !== k || !under[y * W + x]) continue;
        // 足の輪郭の線が、背景に接している所から始める
        if (top < 0 && !ink[y * W + x]) continue;
        if (top < 0) top = y;
        const n = Math.min(SHAPE.rimMax, Math.round((y - top) * SHAPE.rimSlope));
        for (let o = 0; o < n; o++) if (lab[y * W + x - s * o] === k) under[y * W + x - s * o] = 0;
      }
    }
  }
}
// 奥の足の上で、胴体の下の端がせまい幅だけ下へ突き出ていれば、両側の高さにそろえて削る（後ろには奥の足がある）
function trimBodySpurs(m) {
  const n = SHAPE.spur;
  for (const [k, ext] of Object.entries(farTop)) {
    // 足の輪郭の線は、おなかの線に付く所で足の幅の外まで広がることがあるので、そこまで見る
    let lo = ext.ax(ext.yr) - ext.lo,
      hi = ext.ax(ext.yr) + ext.hi;
    for (let x = Math.max(0, lo - EDGE.maxLine); x <= Math.min(W - 1, hi + EDGE.maxLine); x++)
      for (let y = ext.y0; y <= ext.yr; y++)
        if (lab[y * W + x] === +k) {
          lo = Math.min(lo, x - n * 2);
          hi = Math.max(hi, x + n * 2);
        }
    const from = Math.max(1, lo),
      to = Math.min(W - 2, hi),
      bottom = [];
    let low = 0; // 足のつけ根のさかいの、いちばん低い所
    for (let x = from; x <= to; x++) low = Math.max(low, ext.cut(x));
    for (let x = from; x <= to; x++) {
      let y = Math.min(H - 1, low + EDGE.maxLine);
      while (y > 0 && !m[y * W + x]) y--;
      bottom.push(y);
    }
    for (let x = from + n; x <= to - n; x++) {
      // x を含む、幅 n のどの範囲でも下まで届いていない分が、突き出た所
      let keepTo = 0;
      for (let a = x - from - n + 1; a <= x - from; a++) keepTo = Math.max(keepTo, Math.min(...bottom.slice(a, a + n)));
      if (bottom[x - from] - keepTo > EDGE.maxLine) continue;
      for (let y = bottom[x - from]; y > keepTo && ov[y * W + x] === NONE; y--) m[y * W + x] = 0;
    }
  }
}
// 胴体の線に奥の足の線が合わさって太くなった所を、ほかの所と同じ太さに削る（後ろには奥の足がある。足が動いたときに、こぶに見えないように）
function thinBodyLine(m) {
  const R = EDGE.maxLine,
    fill = new Uint8Array(W * H);
  eachIsland(
    i => m[i] && !ink[i],
    c => {
      if (c.length >= SHAPE.scrap * 5) for (const i of c) fill[i] = 1;
    },
  );
  const depth = i => {
    let d = Infinity;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (fill[i + a * W + b]) d = Math.min(d, Math.hypot(a, b));
    return d;
  };
  const edge = [];
  for (let i = W * R; i < W * (H - R); i++)
    if (m[i] && ink[i] && lab[i] === BODY && !under[i] && around(i).some(j => j >= 0 && !mask[j])) edge.push(depth(i));
  const line = median(edge.filter(d => d <= R));
  if (!(line > 0)) return;
  for (const [k, ext] of Object.entries(farTop)) {
    const gone = [];
    for (let y = Math.max(R, ext.y0); y <= Math.min(H - R - 1, ext.yr); y++)
      for (let x = R; x < W - R; x++) {
        const i = y * W + x;
        if (!m[i] || !(lab[i] === BODY || lab[i] === +k) || ov[i] !== NONE || fill[i]) continue;
        // 足の輪郭の線が、すぐ下へ続いている所だけ
        let near = false;
        for (let v = 1; v <= R && !near; v++) for (let o = -3; o <= 3; o++) if (lab[i + v * W + o] === +k) near = true;
        if (near && depth(i) > line + 1) gone.push(i);
      }
    for (const i of gone) m[i] = 0;
  }
}
// 手前の足の線のふちが、奥の足 k の側に細く残っていれば消す（奥の足の線に付いて、突起に見えないように）。
// つけ根を描き足す高さでは形から外して描き直し、それより下では地の色で塗る
function hideLineRim({ k, m, q }, ext) {
  const isLine = i => lab[i] === k && outline[i],
    block = [0, 1, 2].flatMap(a => [0, 1, 2].map(b => a * W + b)),
    thick = new Uint8Array(W * H), // ふつうの太さの線の中
    R = SHAPE.fringe;
  for (let i = 0; i < W * (H - 2) - 2; i++) if (block.every(o => isLine(i + o))) for (const o of block) thick[i + o] = 1;
  // いちばん近い、奥の足の地の色
  const ground = i => {
    let best = Infinity,
      color = q[i];
    for (let a = -R; a <= R; a++)
      for (let b = -R; b <= R; b++) {
        const j = i + a * W + b;
        if (lab[j] === k && !ink[j] && Math.hypot(a, b) < best) [best, color] = [Math.hypot(a, b), colorAt[j]];
      }
    return color;
  };
  eachIsland(
    i => isLine(i) && !thick[i],
    c => {
      if (c.some(i => around(i).some(j => j >= 0 && lab[j] === nearOf(k)))) for (const i of c)
        if (ov[i] !== NONE) continue;
        else if (i < ext.yr * W) m[i] = 0;
        else q[i] = ground(i);
    },
  );
}
// パーツ k に分けた画素。1つもなければ null
function pixelsOf(k) {
  const m = new Uint8Array(W * H);
  let any = false;
  for (let i = 0; i < W * H; i++)
    if (lab[i] === k || (k === BODY && under[i] && ov[i] !== ERASE)) {
      m[i] = 1;
      any = true;
    }
  return any ? m : null;
}
// ok の画素へ、形を外側に1つ分だけ広げる
function widen(m, ok) {
  const before = m.slice();
  for (let i = W; i < W * H - W; i++) if (!before[i] && ok(i) && touches(before, i)) m[i] = 1;
}
// 足 k の外側の輪郭に合わせて、断面を片側 (s=-1 は左、1 は右) へずらす幅 (shift) を高さ y の関数で、輪郭の線の太さ (line) を数で返す。
// edge は、断面の端の位置を高さから求める関数。上ほど外へ広がる足でも、見えている線の端と、隠れた部分がつながるようにする
function outlineShift(k, ext, s, edge) {
  const at = new Map(),
    lines = [];
  let top = ext.yr;
  for (const { left, right, y } of rowSpans(k, 0)) {
    const x = s < 0 ? left : right;
    if (y > ext.yr || x < 3 || x > W - 4 || mask[y * W + x + s * 2] || !ink[y * W + x]) continue;
    at.set(y, x);
    top = Math.min(top, y);
    let n = 0;
    while (outline[y * W + x - s * n]) n++;
    if (n <= EDGE.maxLine) lines.push(n);
  }
  if (!at.size) return { shift: () => 0, line: 0 };
  // つけ根の角の丸みに引っぱられないように、見えている上の端の近くをならして使う。
  // 上ほど外へ広がる足では、ならした分だけ内側にずれるので、傾きに合わせて戻す
  const span = EDGE.slopeSpan,
    near = y => median(Array.from({ length: span + 1 }, (_, q) => at.get(y + q)).filter(x => x !== undefined)),
    x0 = near(top),
    wider = clamp(((x0 - (near(top + span) || x0)) * s) / span, 0, 1),
    above = Math.round(x0 + (s * wider * span) / 2) - edge(top);
  // 見えている線の傾きのまま、体の中を少し上まで延ばす（足を曲げたときに、つけ根で線が角ばらないように）。
  // rise は、上の端から n 画素上での、外側へずらす幅
  const rise = [0];
  for (let n = 1; n <= SHAPE.lean; n++) {
    const o = Math.min(Math.round(wider * n), rise[n - 1] + 1);
    // 1画素のはみ出しは、体の線に重なって見えない
    rise.push(mask[(top - n) * W + edge(top - n) + above + s * (o - 1)] ? o : rise[n - 1]);
  }
  return { shift: y => (y < top ? above + s * rise[Math.min(top - y, SHAPE.lean)] : (at.get(y) ?? edge(y)) - edge(y)), line: median(lines) || 0 };
}
// 手前の足に隠れて、足の途中の色の境目より下しか見えていない列は、境目より上の色が分からない。
// 近くの、もっと上まで見えている列の色にそろえる。row は列ごとの色、top は列ごとの見えている上の端、left は左端の列の位置
function useColorAbove(row, top, k, left) {
  const before = [...row],
    // 色 c が、列の上の端からどこまで続いているか
    bottomOf = c => {
      let low = 0;
      for (const [o, y0] of top) {
        let y = y0;
        while (before[o] === c && y < H && lab[y * W + left + o] === k && colorAt[y * W + left + o] === c) y++;
        low = Math.max(low, y);
      }
      return low;
    };
  for (const [o, y] of top) {
    const higher = [...top.keys()].filter(a => top.get(a) < y - SHAPE.edgeWobble && before[a] !== before[o]);
    if (!higher.length) continue;
    const c = before[higher.reduce((a, b) => (Math.abs(b - o) < Math.abs(a - o) ? b : a))];
    // 上の色と同じ高さに並んで見えているときは、もとの絵の模様なので、そのまま使う
    if (y >= bottomOf(c) - SHAPE.edgeWobble) row[o] = c;
  }
}
// 胴体の裏に隠れた太もも：足の断面を、そのままつけ根まで延ばす
function extendThigh({ k, m, q }, ext) {
  const xr = ext.ax(ext.yr),
    row = [];
  for (let o = -ext.lo; o <= ext.hi; o++) {
    const i = ext.yr * W + xr + o;
    row.push(xr + o >= 0 && xr + o < W && (lab[i] === k || (ink[i] && mask[i])) ? colorAt[i] : -1);
  }
  // 足の途中で色が変わる絵では、断面ではなく、境目のすぐ下の色を使う
  const dark = mostUsedColor(i => ink[i]),
    top = new Map(); // 地の色が見えている列の、いちばん上の高さ
  for (let o = 0; o < row.length; o++) {
    const x = xr + o - ext.lo;
    if (row[o] < 0 || row[o] === dark) continue;
    top.set(o, ext.yr);
    for (let y = Math.max(1, ext.cut(x) + 1); y < ext.yr; y++) {
      const i = y * W + x;
      if (lab[i] !== k || outline[i]) continue;
      row[o] = colorAt[i];
      top.set(o, y);
      break;
    }
  }
  useColorAbove(row, top, k, xr - ext.lo);
  // 断面の抜けは、となりの色で埋める
  const first = row.findIndex(v => v >= 0),
    last = row.length - 1 - [...row].reverse().findIndex(v => v >= 0);
  if (first >= 0) for (let i = first + 1; i < last; i++) if (row[i] < 0) row[i] = row[i - 1];
  if (first < 0) return;
  // 断面の途中にある、端の輪郭より細い線は、となりの足の線のふちなので、地の色にする（縦の線になって残らないように）
  let edge = first;
  while (edge < last && row[edge] === dark) edge++;
  for (let o = edge, n; o < last; o += n) {
    n = 1;
    if (row[o] !== dark) continue;
    while (o + n <= last && row[o + n] === dark) n++;
    if (o + n <= last && n < edge - first) row.fill(row[o - 1], o, o + n);
  }
  const at = (y, o) => ext.ax(y) + o - ext.lo,
    left = outlineShift(k, ext, -1, y => at(y, first)),
    right = outlineShift(k, ext, 1, y => at(y, last)),
    middle = (first + last) >> 1;
  for (let y = Math.max(1, ext.y0); y < ext.yr; y++) {
    const l = left.shift(y),
      r = right.shift(y),
      x0 = at(y, first) + l,
      x1 = at(y, last) + r;
    for (let x = x0; x <= x1; x++) {
      const o = x - at(y, 0),
        i = y * W + x,
        // 左右の線は太さを変えずにずらし、間は地の色で埋める
        from = o < middle ? Math.min(o - l, middle) : Math.max(o - r, middle);
      if (x > 0 && x < W - 1 && !m[i] && row[from] >= 0) {
        m[i] = 1;
        q[i] = x < x0 + left.line || x > x1 - right.line ? dark : row[from];
      }
    }
  }
}
// 点をすべて囲む、いちばん小さな多角形
function hullOf(points) {
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
    sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = p => {
    const h = [];
    for (const v of p) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop();
      h.push(v);
    }
    h.pop();
    return h;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
// 手前の足に隠れた部分を、見えている形の外周に沿って補い、輪郭を付ける
function completeHiddenLeg(shape, ext) {
  const { k } = shape,
    rows = rowSpans(k, ext.yr);
  if (rows.length <= 4) return;
  const leg = {
    rows,
    left: rows.map(v => [v.left, v.y]),
    right: rows.map(v => [v.right, v.y]),
    fill: mostUsedColor(i => i >= ext.yr * W && lab[i] === k && !ink[i]), // 足の地の色
    dark: mostUsedColor(i => ink[i]), // 輪郭の色
    isOther: l => isLeg(l) && l !== k, // ほかの足か
  };
  fillHiddenPart(shape, ext, leg);
  outlineHiddenPart(shape, ext, leg);
  if (isFar(k)) thickenFarLeg(shape, ext, leg);
}
// 見えている形の外周の内側で、ほかの足に隠れた所を塗る
function fillHiddenPart({ m, q }, ext, { left, right, fill, isOther }) {
  const g = mk(W, H).getContext('2d');
  g.beginPath();
  // つけ根との境目でも、手前の足に隠れた側がくびれないように、つけ根の下の端まで入れる
  const root = [];
  for (let x = 1, y = ext.yr - 1; x < W - 1; x++) if (m[y * W + x]) root.push([x, y]);
  for (const v of hullOf([...left, ...right, ...root.slice(0, 1), ...root.slice(-1)])) g.lineTo(v[0] + 0.5, v[1] + 0.5);
  g.fill();
  const inside = g.getImageData(0, 0, W, H).data;
  for (let i = ext.yr * W; i < W * H; i++)
    if (inside[i * 4 + 3] > 128 && isOther(lab[i])) {
      m[i] = 1;
      q[i] = fill;
    }
}
// 形の端のうち、ほかの足に接する所に輪郭を付ける
function outlineHiddenPart({ m, q }, ext, { dark, isOther }) {
  const isEdge = i => {
    for (let z = 1; z < SHAPE.outline; z++)
      for (const o of [-z, z, -z * W, z * W])
        if (!m[i + o] && (isOther(lab[i + o]) || isOther(lab[i + 2 * o]))) return true;
    return false;
  };
  for (let y = ext.yr; y < H - 5; y++)
    for (let x = 5; x < W - 5; x++) {
      const i = y * W + x;
      if (m[i] && isEdge(i)) q[i] = dark;
    }
}
// 奥の足の太さは、手前の足より少し細い程度にそろえる。足りない分は、手前の足に隠れている側へ広げる
function thickenFarLeg({ k, m, q }, ext, { rows, left, right, fill, dark, isOther }) {
  const width = rows => median(rows.map(v => v.right - v.left + 1)),
    need = Math.round(width(rowSpans(nearOf(k), ext.yr)) * SHAPE.farWidth - width(rows));
  // 左 (s=-1) か右 (s=1) の端が、ほかの足に隠れている割合
  const hidden = s =>
    (s < 0 ? left : right).filter(([x, y]) => {
      for (let z = 1; z < 9; z++) if (isOther(lab[y * W + x + s * z])) return true;
      return false;
    }).length / rows.length;
  const hl = hidden(-1),
    hr = hidden(1),
    side = hl >= hr ? -1 : 1; // 広げる向き
  if (!(need > 2 && Math.max(hl, hr) > 0.4)) return;
  // near は広げる側の端、far は反対側の端
  const near = median((side < 0 ? left : right).map(v => v[0])),
    farEdge = side < 0 ? right : left,
    farXs = farEdge.map(v => v[0]),
    far = side < 0 ? Math.max(...farXs) : Math.min(...farXs),
    farAt = new Map(farEdge.map(([x, y]) => [y, x])),
    bottom = rows[rows.length - 1].y,
    added = new Uint8Array(W * H);
  for (let y = Math.max(1, ext.y0); y <= bottom; y++) {
    const visible = y >= ext.yr,
      dx = visible ? 0 : ext.ax(y) - ext.ax(ext.yr),
      o = visible ? farAt.get(y) : null,
      // 足先が細くなる分だけ、広げる幅を減らす
      taper = o != null && y > bottom - (bottom - ext.yr) * 0.45 ? Math.abs(far - o) : 0,
      from = Math.round(near + side * need - side * taper + dx),
      to = Math.round((near + far) / 2 + dx);
    // つけ根より上は、足先と色がちがうことがあるので、すぐ内側の色で塗る
    let inner = from;
    while (inner !== to && !(m[y * W + inner] && q[y * W + inner] !== dark)) inner -= side;
    const color = visible || inner === to ? fill : q[y * W + inner];
    for (let x = from; side < 0 ? x <= to : x >= to; x -= side) {
      const i = y * W + x;
      if (x < 1 || x > W - 2) continue;
      if (!m[i] || (q[i] === dark && y < bottom - 5)) {
        m[i] = 1;
        q[i] = color;
        added[i] = 1;
      }
    }
  }
  // 広げた所の端に、輪郭を付ける
  for (let i = W * 5; i < W * H - W * 5; i++)
    if (added[i])
      for (let z = 1; z < SHAPE.outline; z++)
        if (!m[i + side * z] || !m[i + z * W]) {
          q[i] = dark;
          break;
        }
}
// 足の地の色から、輪郭の線のふつうの太さまでの範囲を調べる関数を作る。線の太さは、背景に接する所で測る。slack は、太さに足すゆとり
function withinLine(m, slack = 0) {
  const R = EDGE.maxLine,
    fill = m.map((v, i) => (v && !ink[i] ? 1 : 0)),
    distanceTo = i => {
      let d = Infinity;
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (fill[i + a * W + b]) d = Math.min(d, Math.hypot(a, b));
      return d;
    },
    edge = [];
  for (let i = 0; i < W * H; i++) if (m[i] && ink[i] && around(i).some(j => j >= 0 && !mask[j])) edge.push(distanceTo(i));
  const line = median(edge.filter(d => d <= R));
  return i => !(line > 0) || distanceTo(i) <= line + slack;
}
// つなぎ目を、となりのパーツに少し重ねる
function overlapJoint({ k, m }, ext) {
  const e = legExt[k],
    onBody = !((k === FRONT_NEAR || k === HIND_NEAR || ext) && J[k].cy), // 胴体に重ねてよいか
    onLine = !ext && isLeg(k), // となりの足の線に重ねてよいか
    isLine = onLine && withinLine(m), // 重ねた線が、ふつうの太さより太くならないようにする
    onOutline = ext && isFar(k); // 胴体の輪郭の線に重ねてよいか（裏に隠れるので、足が動いても線がつながって見える）
  const inLeg = i => {
    if (!e) return true;
    const y = (i / W) | 0,
      d = (i % W) - e.ax(y);
    return d >= -e.lo(y) && d <= e.hi(y);
  };
  // 胴体の輪郭に重ねるときは、隠れた部分の端より外へは広げない（足が前へ出たときに、出っぱって見えないように）
  const before = onOutline ? m.slice() : null,
    isBehind = i => {
      const y = ((i / W) | 0) * W,
        x = i % W;
      let [l, r] = [0, W - 1];
      while (l < W && !before[y + l]) l++;
      while (r > l && !before[y + r]) r--;
      return x >= l - 1 && x <= r + 1;
    };
  for (let t = 0; t < SHAPE.overlap; t++)
    widen(
      m,
      i => (onBody && lab[i] === BODY) ||
        (onOutline && t < SHAPE.lineOverlap && outline[i] && lab[i] === BODY && isBehind(i)) || (onLine && t < SHAPE.lineOverlap && ink[i] && isLeg(lab[i]) && inLeg(i) && isLine(i)),
    );
}
// 離れた小さな切れ端を消す
function dropScraps(m) {
  eachIsland(
    i => m[i],
    c => {
      if (c.length < SHAPE.scrap) for (const p of c) m[p] = 0;
    },
  );
}
// 色ごとに輪郭をなぞる
function pathsOf({ m, q }) {
  const paths = [];
  // 形のふちの画素。色を下にのばすとき、外へはみ出さないように除く
  const rim = m.map((v, i) => (v && around(i).some(j => j < 0 || !m[j]) ? 1 : 0));
  // 3つ以上の色が集まる所。角が丸まって、色の間にすき間ができやすい
  const meets = m.map((v, i) => {
    if (!v || rim[i]) return 0;
    let other = -1;
    for (let a = -2; a < 3; a++)
      for (let b = -2; b < 3; b++) {
        const j = i + a * W + b;
        if (!m[j] || q[j] === q[i] || q[j] === other) continue;
        if (other >= 0) return 1;
        other = q[j];
      }
    return 0;
  });
  for (let c = 0; c < palette.length; c++) {
    const z = new Uint8Array(W * H);
    let n = 0;
    for (let i = 0; i < W * H; i++)
      if (m[i] && q[i] === c) {
        z[i] = 1;
        n++;
      }
    if (n > SHAPE.minFill) {
      // 色の集まる所では、あとから描く色の下へ少しのばして、すき間ができないようにする
      for (let t = 0; t < SHAPE.under; t++) widen(z, i => meets[i] && q[i] > c);
      const l = trace(z);
      if (l.length) paths.push({ c, l });
    }
  }
  return paths;
}
// 足の左右の輪郭。返すもの: { left, right: 高さごとの端の位置（ない高さは undefined）, leftFrom, rightFrom: 輪郭の線が始まる高さ, line: 線の太さ }
function legRim({ m, q }) {
  const dark = mostUsedColor(i => ink[i]),
    left = [],
    right = [],
    lines = [];
  let leftFrom, rightFrom;
  for (let y = 0; y < H; y++) {
    let a = 0,
      b = W - 1;
    while (a < W && !m[y * W + a]) a++;
    if (a === W) continue;
    while (!m[y * W + b]) b--;
    [left[y], right[y]] = [a, b + 1];
    for (const [x, s] of [[a, 1], [b, -1]]) {
      let n = 0;
      while (m[y * W + x + s * n] && q[y * W + x + s * n] === dark) n++;
      if (!n || n > EDGE.maxLine) continue;
      lines.push(n);
      if (s > 0) leftFrom ??= y;
      else rightFrom ??= y;
    }
  }
  // 画素の段をならす
  const even = e =>
    e.map((x, y) => {
      const near = [-2, -1, 0, 1, 2].map(o => e[y + o]).filter(v => Math.abs(v - x) <= 4);
      return near.reduce((n, v) => n + v, 0) / near.length;
    });
  return { left: even(left), right: even(right), leftFrom, rightFrom, line: median(lines) || 0 };
}
function buildParts() {
  parts = [];
  const bodyColors = paintBehindThighs();
  for (const k of [BODY, HEAD, TAIL, ...drawnLegs()]) {
    const m = pixelsOf(k);
    if (!m) continue;
    const ext = farTop[k], // 胴体の裏から出ている足だけにある
      shape = { k, m, q: k === BODY ? bodyColors : ext ? colorAt.slice() : colorAt };
    if (k === BODY) {
      trimBodySpurs(m);
      thinBodyLine(m);
    }
    // 胴体は、頭との境目の線も描く
    if (k === BODY) for (let t = 0; t < 6; t++) widen(m, i => ink[i] && lab[i] === HEAD);
    if (ext) {
      if (isFar(k)) hideLineRim(shape, ext);
      extendThigh(shape, ext);
      completeHiddenLeg(shape, ext);
    }
    if (k !== BODY) overlapJoint(shape, ext);
    if (k !== HEAD) dropScraps(m);
    parts.push({ k, paths: pathsOf(shape), rim: isLeg(k) ? legRim(shape) : null });
  }
}
