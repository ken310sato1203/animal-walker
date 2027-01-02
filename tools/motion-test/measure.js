// ページの中で動く。1コマ分のSVGを画素にして、4つの点を測る。
// 長さはすべて「輪郭の線の太さ」を1とした値にするので、絵の大きさには左右されない（しっぽの形だけは、もとの絵からの割合）。
// 返すもの: [{ check: 見る点, what: 何が起きたか, size: 大きさ, x, y: SVGの中の位置 }]

// もとの絵で、輪郭の線なしに背景と接している色（首輪など）。そこに線がないのは、途切れではない
function colorsOnEdge({ W, H, src, mask }, fills) {
  const rgb = c => [1, 3, 5].map(n => parseInt(c.slice(n, n + 2), 16)),
    colors = [...new Set(fills)].map(c => [c, rgb(c)]),
    count = new Map();
  for (let y = 3; y < H - 3; y++)
    for (let x = 3; x < W - 3; x++) {
      const i = y * W + x;
      // ふちの画素は色がにじむので、2つ内側の色を見る
      if (!mask[i] || ![1, -1, W, -W].some(o => mask[i + o * 2] && !mask[i - o])) continue;
      const o = [1, -1, W, -W].find(o => mask[i + o * 2] && !mask[i - o]),
        at = (i + o * 2) * 4;
      let best = Infinity,
        color;
      for (const [c, v] of colors) {
        const d = v.reduce((s, n, z) => s + (n - src[at + z]) ** 2, 0);
        if (d < best) [best, color] = [d, c];
      }
      count.set(color, (count.get(color) || 0) + 1);
    }
  return new Set([...count].filter(([, n]) => n > 4).map(([c]) => c));
}

// もとの絵で、足の線がおなかの線より上に描いてある所。コマと同じ並びのまま、パーツを動かさずに置いて調べる。
// 返すもの: { line: おなかの線の太さ, legs: { 足の番号: [{ u: つけ根からの横の位置, h: おなかの線からの高さ }] } }。パーツを作り直すまで使い回す
const drawnLines = new WeakMap();
function linesInPicture(walker, groups, partOf) {
  if (!drawnLines.has(walker.parts)) {
    const path = l => 'M' + l.map(p => p.join(' ')).join('L') + 'Z',
      still = groups.map(({ k, paths }) => {
        const part = partOf(k);
        return `<g>${part.paths
          .map((q, i) => `<path fill="${paths[i].fill}" stroke="${paths[i].fill}" stroke-width="0.8" d="${q.l.map(path).join('')}"/>`)
          .join('')}</g>`;
      });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${walker.W}" height="${walker.H}">${still.join('')}</svg>`;
    drawnLines.set(walker.parts, measureFrame(walker, svg, groups.map(g => g.k)));
  }
  return drawnLines.get(walker.parts);
}

// 同じ曲がり角の、もとの絵での位置 (a) と、コマの中での位置 (b)
function cornerPairs(part, group) {
  if (!part || !group) return [];
  return part.paths.flatMap(({ l }, i) => {
    const b = [...group.paths[i].d.matchAll(/Q(\S+) (\S+)/g)].map(m => [+m[1], +m[2]]);
    return l.flat().map((a, n) => ({ a, b: b[n] }));
  });
}

// しっぽの形が、もとの絵からどれだけくずれたか。線の曲がり角がどこへ動いたかを、しっぽの太さほどの範囲ごとに調べる。
// 返すもの: いちばんくずれた所の { size: 伸び縮みした割合（0.5なら、半分に細くなったか、1.5倍に広がった）, x, y }
function tailChange(walker, groups, partOf) {
  const { BODY, TAIL } = makeWalker.PART,
    pairs = k => cornerPairs(partOf(k), groups.find(g => g.k === k));
  // もとの絵で o から r より近い曲がり角の動きに合う、伸び縮みの割合 [いちばん縮んだ向き, いちばん伸びた向き]
  const stretch = (list, o, r) => {
    const near = list.filter(({ a }) => Math.hypot(a[0] - o[0], a[1] - o[1]) < r);
    if (near.length < 8) return null;
    const mean = key => [0, 1].map(z => near.reduce((s, p) => s + p[key][z], 0) / near.length),
      ma = mean('a'),
      mb = mean('b'),
      sum = (f, g) => near.reduce((s, p) => s + f(p) * g(p), 0),
      ax = p => p.a[0] - ma[0],
      ay = p => p.a[1] - ma[1],
      bx = p => p.b[0] - mb[0],
      by = p => p.b[1] - mb[1];
    const xx = sum(ax, ax),
      xy = sum(ax, ay),
      yy = sum(ay, ay),
      det = xx * yy - xy * xy;
    // 一列に並んだ曲がり角だけでは、横向きの伸び縮みが分からない
    if (det < ((xx + yy) / 2) ** 2 * 0.2) return null;
    const row = f => [(sum(f, ax) * yy - sum(f, ay) * xy) / det, (sum(f, ay) * xx - sum(f, ax) * xy) / det],
      [[p, q], [u, v]] = [row(bx), row(by)],
      e = Math.hypot(p + v, u - q) / 2,
      f = Math.hypot(p - v, u + q) / 2;
    return [Math.abs(e - f), e + f];
  };
  const body = pairs(BODY),
    tail = pairs(TAIL);
  if (!tail.length) return null;
  const all = stretch(body, body[0].a, Infinity),
    scale = (all[0] + all[1]) / 2; // 胴体は形が変わらないので、絵とコマの大きさのちがいが分かる
  // しっぽの太さの目安：面積を、輪郭の長さの半分で割る
  let n = 0,
    rim = 0;
  const { W, lab, mask } = walker,
    isTail = i => mask[i] && lab[i] === TAIL;
  for (let i = W; i < lab.length - W; i++)
    if (isTail(i)) {
      n++;
      if (![1, -1, W, -W].every(o => isTail(i + o))) rim++;
    }
  const width = (n * 2) / rim;
  let worst = null;
  for (const { a, b } of tail) {
    const s = stretch(tail, a, width);
    if (!s) continue;
    const size = Math.max(1 - s[0] / scale, s[1] / scale - 1);
    if (!worst || size > worst.size) worst = { size: +size.toFixed(2), x: b[0], y: b[1] };
  }
  return worst;
}

// still は、動かさずに置いた絵を調べるときの、パーツの並び。このときだけ、linesInPicture の結果を返す
window.measureFrame = (walker, svg, still) => {
  const { BODY, HEAD, TAIL, FRONT_NEAR, FRONT_FAR, HIND_NEAR, HIND_FAR } = makeWalker.PART;
  const LEGS = [FRONT_NEAR, FRONT_FAR, HIND_NEAR, HIND_FAR];
  const ZOOM = 2; // SVGの1を、この数の画素にして調べる
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const W = Math.ceil(doc.getAttribute('width') * ZOOM) + 4,
    H = Math.ceil(doc.getAttribute('height') * ZOOM) + 4,
    N = W * H;

  /* ---- どのパーツの絵かを調べる ---- */
  // 線の曲がり角の数は、パーツごとに決まっていて、動かしても変わらない
  const corners = d => (d.match(/Q/g) || []).length;
  const signOf = new Map(walker.parts.map(p => [p.paths.map(q => q.l.reduce((s, l) => s + l.length, 0)).join(), p.k]));
  const twoLegs = walker.drawnLegs().length === 2,
    seen = new Set();
  const groups = [...doc.querySelectorAll('g')].map((g, n) => {
    const paths = [...g.querySelectorAll('path')].map(p => ({
      d: p.getAttribute('d'),
      fill: p.getAttribute('fill'),
      width: +p.getAttribute('stroke-width'),
    }));
    if (still) return { k: still[n], paths };
    let k = signOf.get(paths.map(p => corners(p.d)).join());
    if (k === undefined) throw new Error('どのパーツか分からない絵があります');
    // 足が2本の絵では、奥の足は手前の足と同じ形で、先に描かれる
    if (twoLegs && LEGS.includes(k) && !seen.has(k)) {
      seen.add(k);
      k++;
    }
    return { k, paths };
  });

  /* ---- 画素にする ---- */
  const light = c => parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16);
  const inkOf = paths => paths.reduce((a, b) => (light(b.fill) < light(a.fill) ? b : a)).fill; // いちばん暗い色が輪郭
  const canvas = new OffscreenCanvas(W, H),
    g = canvas.getContext('2d', { willReadFrequently: true });
  g.lineJoin = 'round';
  const bordering = colorsOnEdge(walker, groups.flatMap(({ paths }) => paths.map(p => p.fill)));
  const top = new Int8Array(N).fill(-1), // いちばん手前に見えているパーツ
    ink = new Uint8Array(N), // 見えているのが輪郭の線か
    bare = new Uint8Array(N), // 見えているのが、輪郭の線で囲んでおくべき色か
    alone = {}; // パーツごとの、重なりを考えない形。1は地、2は輪郭の線
  for (const { k, paths } of groups) {
    const own = (alone[k] = new Uint8Array(N)),
      dark = inkOf(paths);
    for (const p of paths) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(ZOOM, 0, 0, ZOOM, 2, 2);
      g.lineWidth = p.width;
      const path = new Path2D(p.d);
      g.fill(path);
      g.stroke(path);
      const a = g.getImageData(0, 0, W, H).data;
      for (let i = 0; i < N; i++)
        if (a[i * 4 + 3] > 127) {
          top[i] = k;
          ink[i] = p.fill === dark ? 1 : 0;
          bare[i] = ink[i] || k === HEAD || k === TAIL || bordering.has(p.fill) ? 0 : 1;
          own[i] = 1 + ink[i];
        }
    }
  }
  const body = alone[BODY];
  if (!body) throw new Error('胴体がありません');

  /* ---- 道具 ---- */
  // つながった画素のかたまり。ok は、調べる画素か。ななめもつながりとみなす
  const islands = ok => {
    const done = new Uint8Array(N),
      out = [];
    for (let s = 0; s < N; s++) {
      if (done[s] || !ok(s)) continue;
      done[s] = 1;
      const list = [s];
      for (let n = 0; n < list.length; n++) {
        const i = list[n],
          x = i % W;
        for (let dy = -W; dy <= W; dy += W)
          for (let dx = -1; dx <= 1; dx++) {
            const j = i + dy + dx;
            if (x + dx < 0 || x + dx >= W || j < 0 || j >= N || done[j] || !ok(j)) continue;
            done[j] = 1;
            list.push(j);
          }
      }
      out.push(list);
    }
    return out;
  };
  // ok の画素までの、おおよその距離。上からと下からの2回、となりの画素の値に足していく
  const distancesTo = ok => {
    const d = new Float32Array(N).fill(1e6);
    for (let i = 0; i < N; i++) if (ok(i)) d[i] = 0;
    const D = Math.SQRT2;
    for (let i = W + 1; i < N; i++) if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - W] + 1, d[i - W - 1] + D, d[i - W + 1] + D);
    for (let i = N - W - 2; i >= 0; i--) if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + W] + 1, d[i + W + 1] + D, d[i + W - 1] + D);
    return d;
  };
  const middle = a => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : 0);
  const spot = list => ({
    x: (list.reduce((s, i) => s + (i % W), 0) / list.length - 2) / ZOOM,
    y: (list.reduce((s, i) => s + ((i / W) | 0), 0) / list.length - 2) / ZOOM,
  });
  const extent = list => {
    let [x0, x1, y0, y1] = [W, 0, H, 0];
    for (const i of list) {
      const x = i % W,
        y = (i / W) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return Math.max(x1 - x0, y1 - y0) + 1;
  };

  /* ---- おなかの線と、線の太さ ---- */
  // 胴体と重なっている所の中央を、足のつけ根とみなす。見つからなければ null
  const rootX = k => {
    const xs = [];
    if (alone[k]) for (let i = 0; i < N; i++) if (alone[k][i] && body[i]) xs.push(i % W);
    return xs.length ? middle(xs) : null;
  };
  const ends = [rootX(HIND_NEAR), rootX(FRONT_NEAR)];
  const hasBelly = ends[0] !== null && ends[1] !== null,
    from = Math.min(...ends),
    to = Math.max(...ends);
  const bottom = new Map(); // 列ごとの、胴体の下の端
  if (hasBelly)
    for (let x = from; x <= to; x++)
      for (let y = H - 1; y >= 0; y--)
        if (body[y * W + x]) {
          bottom.set(x, y);
          break;
        }
  const thick = [];
  for (const [x, y] of bottom) {
    let n = 0;
    while (body[(y - n) * W + x] === 2) n++;
    if (n) thick.push(n);
  }
  const line = middle(thick) || 6 * ZOOM; // 輪郭の線の太さ
  // 色と色の境目にできる、目に見えないほど小さな穴はふさぐ
  for (const hole of islands(i => top[i] < 0))
    if (hole.length < (line / 3) ** 2) for (const i of hole) top[i] = top[i - 1] >= 0 ? top[i - 1] : BODY;
  const found = [];
  const add = (check, what, size, at) => found.push({ check, what, size: +(size / line).toFixed(2), ...at });

  // もとの絵でも、輪郭の線の色が描いてある画素か（動かさずに置いた絵だけで使う）
  const shades = [...new Set(groups.flatMap(({ paths }) => paths.map(p => p.fill)))].map(c => [c, [1, 3, 5].map(n => parseInt(c.slice(n, n + 2), 16))]),
    darks = new Set(groups.map(({ paths }) => inkOf(paths)));
  const isDrawn = i => {
    const at = (Math.round(((i / W) | 0) / ZOOM - 1) * walker.W + Math.round((i % W) / ZOOM - 1)) * 4,
      far = ([, v]) => v.reduce((s, n, z) => s + (n - walker.src[at + z]) ** 2, 0);
    return darks.has(shades.reduce((a, b) => (far(b) < far(a) ? b : a))[0]);
  };

  /* ---- しっぽの形 ---- */
  const tail = still ? null : tailChange(walker, groups, k => walker.parts.find(p => p.k === k));
  if (tail) found.push({ check: 'しっぽの形', what: 'しっぽの形がくずれた', ...tail });

  /* ---- 足の離れ ---- */
  const pieces = islands(i => top[i] >= 0).sort((a, b) => b.length - a.length);
  for (const p of pieces.slice(1)) {
    const size = extent(p),
      legs = p.filter(i => LEGS.includes(top[i])).length;
    // 線の太さの3倍より大きな足のかたまりは、足そのものが離れたとみなす
    if (legs * 2 > p.length && size > line * 3) add('足の離れ', '足が体から離れた', size, spot(p));
    else add('線の切れ端', '離れた切れ端', size, spot(p));
  }
  // 足と胴体の重なりの幅が、足の太さの半分より細ければ、ちぎれかけている
  for (const k of LEGS) {
    if (!alone[k]) continue;
    const rows = new Map(),
      shared = new Set();
    for (let i = 0; i < N; i++)
      if (alone[k][i]) {
        const y = (i / W) | 0;
        rows.set(y, (rows.get(y) || 0) + 1);
        if (body[i]) shared.add(i % W);
      }
    const missing = middle([...rows.values()]) / 2 - shared.size;
    if (missing > 0) {
      const y = Math.min(...rows.keys()),
        list = [];
      for (let x = 0; x < W; x++) if (alone[k][y * W + x]) list.push(y * W + x);
      add('足の離れ', 'つけ根の重なりが足りない', missing, spot(list));
    }
  }
  // 胴体の中（背中の線とおなかの線の間）で、背景や奥の足がのぞいている所
  const roof = new Map(); // 列ごとの、胴体の上の端
  for (let i = 0; i < N; i++) if (body[i] && !roof.has(i % W)) roof.set(i % W, (i / W) | 0);
  for (const hole of islands(i => {
    const x = i % W,
      y = (i / W) | 0;
    return bottom.has(x) && y > roof.get(x) && y < bottom.get(x) - line && (top[i] < 0 || top[i] === FRONT_FAR || top[i] === HIND_FAR);
  })) {
    const touch = new Set(hole.flatMap(i => [top[i - 1], top[i + 1], top[i - W], top[i + W]]));
    // 背中の上の空までつながっている所は、しっぽや頭の横の背景で、すき間ではない
    const sky = hole.some(i => [i - 1, i + 1].some(j => top[j] < 0 && roof.has(j % W) && ((j / W) | 0) <= roof.get(j % W)));
    // 胴体の中だけにある、線の太さの3分の1より細いものは、色と色の境目
    const inHole = new Set(hole),
      wide = Math.max(2, Math.round(line / 3)),
      seam = [...touch].every(k => k === BODY || top[hole[0]] === k) && !hole.some(i => {
        for (let dy = 0; dy < wide; dy++) for (let dx = 0; dx < wide; dx++) if (!inHole.has(i + dy * W + dx)) return false;
        return true;
      });
    if (hole.length >= (line / 3) ** 2 && touch.has(BODY) && !sky && !seam) add('足の離れ', '足と体の間のすき間', extent(hole), spot(hole));
  }

  // 奥の足のつけ根で、外側の線が体に届く前に内側へずれて、段の上に背景がのぞいている所。
  // 大きさは、線の端が急に内側へずれた幅（線の太さの何倍か）。足の曲がりによるなだらかなずれは数えない。
  // 段は、描き足したつけ根と、もとの絵に見えている足との境目にできる。段の上の端も、もとの絵で見えている足の中なら、
  // 足の甲のくびれなど、絵に描いてある形なので数えない
  for (const k of [FRONT_FAR, HIND_FAR]) {
    if (!alone[k]) continue;
    const corners = still ? [] : cornerPairs(walker.parts.find(p => p.k === k), groups.find(g => g.k === k));
    // コマの画素 (x,y) のすぐ上の曲がり角が、もとの絵で見えている足の中にあるか
    const isVisible = (x, y) => {
      const [u, v] = [(x - 2) / ZOOM, (y - 2) / ZOOM];
      let best = Infinity,
        at;
      for (const { a, b } of corners) {
        const d = Math.hypot(b[0] - u, b[1] - v);
        if (b[1] <= v && d < best) [best, at] = [d, a];
      }
      if (!at) return false;
      const row = Math.floor(at[1]) * walker.W;
      for (let n = -2; n <= 2; n++) if (walker.lab[row + Math.round(at[0]) + n] === k) return true;
      return false;
    };
    const rise = Math.max(1, Math.round((line * 2) / 3)); // この高さの間のずれを見る
    for (const side of [-1, 1]) {
      const edge = new Map(); // 高さごとの、足の外側の端
      let first = -1; // 端が背景と接して見えている、いちばん上の高さ
      for (let y = 0; y < H; y++) {
        let x = side < 0 ? 0 : W - 1;
        while (x >= 0 && x < W && !alone[k][y * W + x]) x -= side;
        if (x < 1 || x > W - 2) continue;
        edge.set(y, x);
        if (first < 0 && top[y * W + x] === k && top[y * W + x + side] < 0) first = y;
      }
      if (first < 0) continue;
      let worst = 0,
        at = -1;
      for (let y = first; y < first + line * 3; y++) {
        const [above, here, below] = [y - rise, y, y + rise].map(v => edge.get(v));
        if (above === undefined || below === undefined) continue;
        const shift = side * (here - above) - Math.max(0, side * (below - here));
        if (shift <= worst || top[y * W + here] !== k || isVisible(above, y - rise)) continue;
        // 段のすぐ上が背景で、その上に体がある所だけ（ひざや足先の曲がりは数えない）
        let up = y;
        while (up > 0 && top[up * W + here] === k) up--;
        const gap = up;
        while (up > 0 && top[up * W + here] < 0) up--;
        if (gap > up && y - up < line * 2 && top[up * W + here] === BODY) [worst, at] = [shift, gap * W + here];
      }
      if (at >= 0) add('足の離れ', '奥の足のつけ根の段', worst, spot([at]));
    }
  }

  /* ---- 線の切れ端 ---- */
  // 背景と接する所で、輪郭の線が細くなった所。大きさは、線の太さのうち欠けた割合（1なら、線がまったくない）。
  // 頭としっぽは、足の動きで変わらないので見ない
  const half = Math.round(line / 2),
    left = new Map(); // 残っている線の太さ
  for (let i = 0; i < N; i++) {
    if (top[i] < 0 || !(top[i - 1] < 0 || top[i + 1] < 0 || top[i - W] < 0 || top[i + W] < 0)) continue;
    let d = Infinity;
    for (let dy = -half; dy <= half; dy++)
      for (let dx = -half; dx <= half; dx++) if (bare[i + dy * W + dx]) d = Math.min(d, Math.hypot(dx, dy));
    if (d <= half) left.set(i, d);
  }
  for (const b of islands(i => left.has(i)))
    add('線の切れ端', '輪郭の線が途切れた', line - Math.min(...b.map(i => left.get(i))), spot(b));

  // 手前の足の外側で、胴体の線の端が足の輪郭の外へ飛び出し、そこで急に切れている所。
  // 大きさは、切れる所で、輪郭の端が急に内側へずれた幅。足の曲がりによるなだらかなずれは数えない
  for (const k of [FRONT_NEAR, HIND_NEAR]) {
    if (!alone[k]) continue;
    for (const side of [-1, 1]) {
      // 高さごとの、輪郭の端 (x) と、胴体の線が足の外へ出ている幅 (n)。足の外側に胴体の線だけがあり、その先が背景の所だけ
      const rim = new Map();
      for (let y = 0; y < H; y++) {
        let x = side < 0 ? 0 : W - 1,
          n = 0;
        while (x >= 0 && x < W && !alone[k][y * W + x]) x -= side;
        if (x < 0 || x >= W) continue;
        // 線の端が足から少し浮いていても、その外側までを幅とする
        for (let m = 1; m <= line * 2; m++) {
          const i = y * W + x + side * m;
          if (top[i] >= 0 && !(top[i] === BODY && ink[i])) break;
          if (top[i] === BODY) n = m;
        }
        if (top[y * W + x + side * (n + 1)] < 0) rim.set(y, { x: x + side * n, n });
      }
      const rise = Math.max(1, Math.round(line / 2)), // この高さの間のずれを見る
        // 高さ y か、そのすぐ上で見えている輪郭。切れる所では、足と線の間に地の色がのぞいて、調べられない高さがある
        at = y => Array.from({ length: rise }, (_, v) => rim.get(y - v)).find(Boolean);
      for (const [y, { x, n }] of rim) {
        if (n || !at(y - 1)?.n) continue;
        // 胴体の線が、足に沿って上へ続いている所だけ（おなかの線のように、横から足に届く線は数えない）
        if (Array.from({ length: rise * 3 }, (_, v) => at(y - 1 - v)).some(v => !v?.n)) continue;
        const [near, far] = [at(y - rise).x, at(y - rise * 2).x],
          shift = side * (near - x) - Math.max(0, side * (far - near));
        if (shift > 0) add('線の切れ端', '胴体の線の端が飛び出した', shift, spot([y * W + x]));
      }
    }
  }

  // 手前の足の枠線に、となりの足の線などがくっついて、外へはみ出した所。足の地の色から、線の太さより遠い線を調べる。
  // ほかのパーツの線に重なる所は線がつながって見えるので、そこから離れた分だけを大きさとする。
  // 胴体の中にある足の線は「おなかの線のずれ」で見るので、胴体の下の端より下だけを見る
  const floor = new Int32Array(W).fill(-1);
  for (let i = 0; i < N; i++) if (body[i]) floor[i % W] = (i / W) | 0;
  for (const k of [FRONT_NEAR, HIND_NEAR]) {
    if (!alone[k]) continue;
    const others = Object.keys(alone).filter(o => +o !== k),
      fromFill = distancesTo(i => alone[k][i] === 1),
      fromLine = distancesTo(i => others.some(o => alone[o][i] === 2)),
      over = i => Math.min(fromFill[i] - line, fromLine[i]);
    for (const s of islands(i => top[i] === k && ink[i] && ((i / W) | 0) > floor[i % W] && over(i) > 0))
      add('線の切れ端', '足の枠線からはみ出た', Math.max(...s.map(over)), spot(s));
  }

  // 奥の足の中へ突き出た、短い線や細い線。足の形のふちから、線の太さより内側にある線を調べる。大きさは、線の太さを超えた分。
  // 手前の足の線のふちが、奥の足に付いて動くとできる。指の線など、もとの絵で手前の足から離れた所に描いてある線は数えない
  for (const k of [FRONT_FAR, HIND_FAR]) {
    if (!alone[k] || still) continue;
    const corners = cornerPairs(walker.parts.find(p => p.k === k), groups.find(g => g.k === k)),
      fromEdge = distancesTo(i => !alone[k][i]),
      over = i => fromEdge[i] - line;
    if (!corners.length) continue; // 足が2本の絵の奥の足は、手前の足の写しなので、ふちは付かない
    // 突き出た線の曲がり角が、もとの絵で手前の足のすぐそばにあるか
    const isRim = list => {
      const { x, y } = spot(list);
      let best = Infinity,
        at;
      for (const { a, b } of corners) {
        const d = Math.hypot(b[0] - x, b[1] - y);
        if (d < best) [best, at] = [d, a.map(Math.round)];
      }
      const R = 6;
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) if (walker.lab[(at[1] + v) * walker.W + at[0] + u] === k - 1) return true;
      return false;
    };
    for (const s of islands(i => top[i] === k && ink[i] && over(i) > 0)) if (isRim(s)) add('線の切れ端', '奥の足の線の突起', Math.max(...s.map(over)), spot(s));
  }
  // 奥の足の上で、胴体の下の端が、線の太さの2倍よりせまい幅だけ下へ突き出た所。大きさは、両側より下へ出た高さ
  if (hasBelly) {
    const n = Math.round(line * 2),
      low = x => (x < 0 || x >= W ? -1 : floor[x]);
    for (const s of islands(i => {
      const x = i % W,
        y = (i / W) | 0;
      if (top[i] !== BODY || !ink[i] || ![FRONT_FAR, HIND_FAR].includes(top[low(x) * W + W + x])) return false;
      let sides = -1;
      for (let a = x - n + 1; a <= x; a++) {
        let least = H;
        for (let u = a; u < a + n; u++) least = Math.min(least, low(u));
        sides = Math.max(sides, least);
      }
      return y > sides;
    }))
      add('線の切れ端', '胴体の線の突起', Math.max(...s.map(i => (i / W) | 0)) - Math.min(...s.map(i => (i / W) | 0)) + 1, spot(s));
  }

  // 1本の線の途中が、細くなったり切れたりした所。両側に、同じ向きに続く線の端が向かい合っていて、
  // もとの絵では、その間にも線が描いてある所を探す。
  // 大きさは、線の太さのうち欠けた割合（1なら、完全に切れている）。もとの絵で細く描いてある所は、その太さから欠けた分だけを数える。
  // 背景と接する輪郭は「輪郭の線が途切れた」で見るので、体の中にある線だけを見る
  const depth = distancesTo(i => top[i] < 0 || !ink[i]), // 線の中の、ふちからの深さ
    fromBack = distancesTo(i => top[i] < 0),
    isCore = i => depth[i] > line / 4,
    fromCore = distancesTo(isCore),
    ways = Array.from({ length: 12 }, (_, n) => [Math.cos((n * Math.PI) / 12), Math.sin((n * Math.PI) / 12)]),
    along = (i, [u, v], n) => i + Math.round(v * n) * W + Math.round(u * n);
  // i から way の向きへ進んで、線に届くまでの距離。線がその先へ続き、幅が1本分のときだけ返す
  const lineEnd = (i, way, sign) => {
    const across = [-way[1], way[0]];
    for (let n = 1; n <= line * 1.3; n++) {
      if (!isCore(along(i, way, sign * n))) continue;
      const on = along(i, way, sign * (n + line / 2));
      if (!isCore(on)) return 0;
      let wide = 1;
      for (const t of [-1, 1]) for (let m = 1; m <= line && isCore(along(on, across, t * m)); m++) wide++;
      return wide <= line ? n : 0;
    }
    return 0;
  };
  // コマの画素 i に当たる所に、もとの絵でも way の向きの線が描いてあるか（両わきより暗いか）。位置は、いちばん近い曲がり角から求める
  const marks = still ? [] : groups.flatMap(g => cornerPairs(walker.parts.find(p => p.k === g.k) || walker.parts.find(p => p.k === g.k - 1), g).map(p => ({ ...p, k: g.k }))),
    shade = (x, y) => {
      // 細い線の太さも測れるように、まわりの4つの画素から、間の明るさを求める
      const [u, v] = [Math.floor(x), Math.floor(y)],
        at = (a, b) => {
          const i = (v + b) * walker.W + u + a;
          // 背景は、透明な絵でも、線より明るいとみなす
          return walker.mask[i] ? [0.3, 0.59, 0.11].reduce((n, t, z) => n + walker.src[i * 4 + z] * t, 0) : 255;
        },
        mix = b => at(0, b) * (u + 1 - x) + at(1, b) * (x - u);
      return mix(0) * (v + 1 - y) + mix(1) * (y - v);
    };
  // 描いてあれば、もとの絵での太さを返す。描いてなければ 0。
  // 背景と接する輪郭は、体の中の線ではないので、outer を指定したときだけ測る
  const wasLine = (i, way, outer = false) => {
    const [x, y] = [((i % W) - 2) / ZOOM, (((i / W) | 0) - 2) / ZOOM];
    let best = Infinity,
      mark;
    for (const m of marks) {
      const d = m.k === top[i] ? Math.hypot(m.b[0] - x, m.b[1] - y) : Infinity;
      if (d < best) [best, mark] = [d, m];
    }
    if (!mark) return 0;
    const u = mark.a[0] + ((x - mark.b[0]) / scale) * facing,
      v = mark.a[1] + (y - mark.b[1]) / scale,
      side = (line * 1.2) / ZOOM / scale,
      place = t => [u - way[1] * t * side * facing, v + way[0] * t * side],
      across = t => shade(...place(t)),
      inBody = t => walker.mask[Math.round(place(t)[1]) * walker.W + Math.round(place(t)[0])],
      here = across(0),
      beside = Math.min(across(-1), across(1));
    if (beside - here <= 40 || (!outer && !(inBody(-1) && inBody(1)))) return 0;
    // 両わきと、線のいちばん暗い所との、中間より暗い所の幅。かすれて薄い線も、幅があれば太いとみなす
    const steps = Array.from({ length: 41 }, (_, n) => across(n / 20 - 1)),
      limit = (beside + Math.min(...steps.slice(10, 31))) / 2;
    let most = 0,
      run = 0;
    for (const v of steps) most = Math.max(most, (run = v < limit ? run + 1 : 0));
    return (most / 20) * side;
  };
  // 絵とコマの大きさのちがいと、左右の向き（左向きの絵は、右向きにして歩かせるので -1）。胴体は形が変わらないので、両端の曲がり角から分かる
  const onBody = marks.filter(m => m.k === BODY).sort((p, q) => p.a[0] - q.a[0]),
    ratio = still ? 1 : (onBody.at(-1).b[0] - onBody[0].b[0]) / (onBody.at(-1).a[0] - onBody[0].a[0]),
    scale = Math.abs(ratio),
    facing = Math.sign(ratio);
  // 2つの端が、i の近くで、細くならずにつながっているか（曲がり角や、線が集まる所）
  const isJoined = (i, a, b) => {
    const r = line * 2.5,
      near = j => Math.hypot((j % W) - (i % W), ((j / W) | 0) - ((i / W) | 0)) < r,
      seen = new Set([a]);
    for (const j of seen) {
      if (j === b) return true;
      for (const o of [1, -1, W, -W]) if (isCore(j + o) && near(j + o)) seen.add(j + o);
    }
    return false;
  };
  // 奥の足のつけ根で、胴体の線がこぶのように太くなった所。大きさは、線の太さを超えた分。
  // 足の線が胴体の線に合わさっていると、足が動いたあとに残って見える。胴体は形が変わらないので、もとの絵で奥の足のそばにある所だけを見る
  if (!still) {
    const isFar = k => k === FRONT_FAR || k === HIND_FAR,
      R = Math.ceil(line / ZOOM / scale),
      { a, b } = onBody[0],
      atFarLeg = i => {
        const u = Math.round(a[0] + (((i % W) - 2) / ZOOM - b[0]) / ratio),
          v = Math.round(a[1] + (((i / W) | 0) / ZOOM - 1 - b[1]) / scale);
        for (let y = v - R; y <= v + R; y++) for (let x = u - R; x <= u + R; x++) if (isFar(walker.lab[y * walker.W + x])) return true;
        return false;
      },
      fromFill = distancesTo(i => body[i] === 1),
      // ほかのパーツの線に重なる所は、線がつながって見えるので、そこから離れた分だけを数える
      fromLine = distancesTo(i => top[i] !== BODY && top[i] >= 0 && ink[i]),
      over = i => Math.min(fromFill[i] - line, fromLine[i]);
    for (const s of islands(i => top[i] === BODY && ink[i] && over(i) > 0))
      if (s.some(atFarLeg)) add('線の切れ端', '胴体の線のこぶ', Math.max(...s.map(over)), spot(s));
  }
  // もとの絵での、ふつうの線の太さ。おなかの線で測る
  const usual = still ? 0 : middle([...bottom].map(([x, y]) => wasLine(Math.round(y - line / 2) * W + x, [1, 0], true)).filter(Boolean));
  const cuts = new Map();
  if (!still)
    for (let y = Math.ceil(line * 2); y < H - line * 2; y++)
      for (let x = Math.ceil(line * 2); x < W - line * 2; x++) {
        const i = y * W + x;
        if (fromBack[i] <= line || isCore(i) || fromCore[i] > line * 1.3) continue;
        for (const way of ways) {
          const a = lineEnd(i, way, -1),
            b = a && lineEnd(i, way, 1);
          if (!b || isJoined(i, along(i, way, -a), along(i, way, b))) continue;
          // 2つの端の間の、どこにも線が描いてあったか
          const drawn = Math.min(...Array.from({ length: a + b - 1 }, (_, n) => wasLine(along(i, way, n + 1 - a), way)));
          if (!drawn) continue;
          let most = 0;
          for (let m = -line / 2; m <= line / 2; m++) most = Math.max(most, depth[along(i, [-way[1], way[0]], m)]);
          cuts.set(i, Math.max(cuts.get(i) || 0, line * Math.min(1, usual ? drawn / usual : 1) - most * 2));
        }
      }
  for (const s of islands(i => cuts.has(i))) add('線の切れ端', '線の途中が切れた', Math.max(...s.map(i => cuts.get(i))), spot(s));

  // 胴体に残った線が、手前の足の地の色に切られている所。足の枠線とずれると、ここができる。
  // 大きさは、胴体の線と足の地の色が、足の線をはさまずに接している長さ
  // 背景や奥の足と接する輪郭が細くなった所は「輪郭の線が途切れた」で見るので、そこから線の太さより離れた所だけを見る
  const outside = distancesTo(i => top[i] < 0 || top[i] === FRONT_FAR || top[i] === HIND_FAR);
  for (const k of [FRONT_NEAR, HIND_NEAR])
    for (const s of islands(i => top[i] === BODY && ink[i] && outside[i] > line && [i - 1, i + 1, i - W, i + W].some(j => top[j] === k && alone[k][j] === 1)))
      add('線の切れ端', '足の枠線と体の線がずれた', extent(s), spot(s));

  /* ---- おなかの線のずれ ---- */
  if (still && !hasBelly) return { line, legs: {} };
  if (hasBelly) {
    const shown = [...bottom].filter(([x, y]) => top[y * W + x] === BODY);
    // 線がない列
    for (const gap of islands(i => {
      const x = i % W,
        y = (i / W) | 0;
      return bottom.get(x) === y && top[i] === BODY && !ink[i] && !ink[i - 2 * W];
    }))
      add('おなかの線のずれ', 'おなかの線が途切れた', extent(gap), spot(gap));
    // 線の太さの半分だけ横へ進む間の、高さの変わり方。いちばん大きい所だけを見る
    const reach = Math.max(1, Math.round(line / 2));
    let step = 0,
      at = 0;
    for (const [x, y] of shown) {
      const next = bottom.get(x + reach);
      if (next === undefined || top[next * W + x + reach] !== BODY) continue;
      if (Math.abs(next - y) > step) {
        step = Math.abs(next - y);
        at = y * W + x;
      }
    }
    if (step) add('おなかの線のずれ', 'おなかの線の段', step, spot([at]));
    // 足の内側の線が、おなかの線より上に突き出た所。外側の輪郭に近い線は除く
    const nearEdge = new Uint8Array(N),
      margin = Math.round(line * 1.5);
    for (let i = 0; i < N; i++)
      if (top[i] < 0 && (top[i - 1] >= 0 || top[i + 1] >= 0 || top[i - W] >= 0 || top[i + W] >= 0)) {
        const x = i % W,
          y = (i / W) | 0;
        for (let v = Math.max(0, y - margin); v <= Math.min(H - 1, y + margin); v++)
          nearEdge.fill(1, v * W + Math.max(0, x - margin), v * W + Math.min(W, x + margin + 1));
      }
    // もとの絵での、足の線。コマごとに線の太さを測ると、足に隠れる所しだいで値が変わり、もとの絵と比べられない。
    // そこで、どのコマでも、もとの絵で測った太さをものさしにする
    const drawn = still ? null : linesInPicture(walker, groups, k => walker.parts.find(p => p.k === k) || walker.parts.find(p => p.k === k - 1)),
      unit = still ? line : drawn.line * scale;
    const SWAY = 3; // 足と一緒に、線の端が横へ動いてよい幅（線の太さを1とする）
    const roots = { [HIND_NEAR]: ends[0], [FRONT_NEAR]: ends[1] },
      // 足 k のつけ根からおなかのほうへ進んだ距離と、おなかの線からの高さ。どちらも線の太さを1とする
      place = i => ({
        u: ((i % W) - roots[top[i]]) * Math.sign(to + from - 2 * roots[top[i]]) / unit,
        h: (bottom.get(i % W) - unit - ((i / W) | 0)) / unit,
      }),
      sticking = i =>
        bottom.has(i % W) &&
        ((i / W) | 0) < bottom.get(i % W) - line &&
        ink[i] &&
        (top[i] === FRONT_NEAR || top[i] === HIND_NEAR) &&
        !nearEdge[i];
    if (still) {
      const out = {};
      for (let i = 0; i < N; i++) if (sticking(i) && isDrawn(i)) (out[top[i]] ??= []).push(place(i));
      return { line, legs: out };
    }
    // もとの絵で、近くの同じ高さまで線が描いてあれば、そこまでは突き出しではない
    const tops = {};
    const over = i => {
      const { u, h } = place(i),
        column = (tops[top[i]] ??= new Map());
      if (!column.has(i % W)) column.set(i % W, Math.max(0, ...(drawn.legs[top[i]] || []).filter(p => Math.abs(p.u - u) <= SWAY).map(p => p.h)));
      return (h - column.get(i % W)) * line;
    };
    for (const s of islands(i => sticking(i) && over(i) > 0)) add('おなかの線のずれ', '足の線がおなかの線の上に出た', Math.max(...s.map(over)), spot(s));
  }
  return found;
};
