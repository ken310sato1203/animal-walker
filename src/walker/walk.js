/* ---- 歩行 ---- */
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
};
const rotate = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const mix = (p, q, w) => [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w];
const TURN = Math.PI * 2;
const ANKLE_BEND = 0.45; // 上げた足の足首が曲がる角度の上限（ラジアン）
const BEND_SPREAD = 1.8; // ひざと足首の曲がりに合わせて、つなぐ幅を広げる度合い
const FOLD_ROOM = 0.2; // ひざの内側で、つなぐ幅のうち、線の重なりを吸収できる割合
const LINE_KEEP = 0.9; // 足の輪郭の線が、もとの太さのこの倍より細くなったら、太さを戻す
const OUTER_LOOK = 8; // 足の外側の線の外にも体があるかを見る所の、おなかの線と足の端からの距離（画素の数）
const legLength = j => distance(j.h, j.k) + distance(j.k, j.f);
// 太い足で、ここから下の形を保つ高さ
const firmY = j => (j.cy ? j.cy + (j.f.y - j.cy) * 0.5 : j.k.y);
function footPos(t, g, stride, lift) {
  const p = ((t % 1) + 1) % 1;
  if (p < g.duty) return { x: stride * (0.5 - p / g.duty), y: 0, s: 0 };
  const s = (p - g.duty) / (1 - g.duty);
  return { x: stride * (smooth(0, 1, s) - 0.5), y: -lift * Math.sin(Math.PI * s), s: Math.sin(Math.PI * s) };
}
// 足の長さと太さから、動きの大きさを決める
//   L: 足の長さの平均　fat: 足の太さ (0〜1)　chub: 太い足の動かし方を混ぜる割合 (0〜1)　bounce: 体のはずみ
function motionSize() {
  const legs = drawnLegs().map(k => J[k]),
    L = legs.reduce((s, j) => s + distance(j.h, j.k) + distance(j.k, j.f), 0) / legs.length;
  // 足の太さは全部の足の平均で判断し、太く短い足は動きの大きさに上限を設ける（つけ根がくびれないように）
  const thickness = legs.reduce((s, j) => s + ((j.w || 0) * 2) / legLength(j), 0) / legs.length,
    fat = clamp((thickness - 0.35) / 0.22, 0, 1),
    chub = smooth(0.4, 0.9, fat);
  const room = Math.min(...legs.map(j => firmY(j) - j.h.y).filter(v => v > 4), L);
  // m に近づくほど増え方をゆるめ、m を超えないようにする
  const soft = (v, m) => (v <= m * 0.7 ? v : m * 0.7 + m * 0.3 * (1 - Math.exp(-(v - m * 0.7) / (m * 0.3))));
  const cap = (v, m) => v + (soft(v, m) - v) * chub;
  return {
    L,
    fat,
    chub,
    stride: soft(cap((L * cfg.stride) / 100, room * 1.25), L * 1.05),
    lift: cap((L * cfg.lift) / 100, room * 0.36),
    bounce: (cfg.bob / 100) * (1 - chub * 0.45),
  };
}
// 体の揺れ。move は点を動かす関数、dy は上下の動き、tilt は傾き
function swayBody(t, g, d, { L, bounce }) {
  const cx = (J[FRONT_NEAR].h.x + J[HIND_NEAR].h.x) / 2,
    cy = (J[FRONT_NEAR].h.y + J[HIND_NEAR].h.y) / 2 - L * 0.3,
    dy = -Math.cos(TURN * g.fr * (t - 0.05)) * g.bob * L * bounce,
    tilt = Math.sin(TURN * t) * g.pitch * bounce * d;
  const move = (x, y) => {
    const r = rotate(x - cx, y - cy, tilt);
    return [r[0] + cx, r[1] + cy + dy];
  };
  return { move, dy, tilt };
}
// つけ根 hip と足首 foot の位置から、ひざの位置と、太もも・すねの向きを決める。scale は足を伸び縮みさせる倍率
function bendLeg(j, hip, foot, firmness, kneeSide) {
  const l1 = distance(j.h, j.k) || 1,
    l2 = distance(j.k, j.f) || 1,
    vx = foot[0] - hip[0],
    vy = foot[1] - hip[1],
    D = Math.hypot(vx, vy) || 1,
    reach = D / ((l1 + l2) * 0.999),
    scale = reach >= 1 ? reach : 1 + (Math.max(0.55, reach) - 1) * firmness,
    a = l1 * scale,
    c = l2 * scale;
  // 絵でひざが曲がっていれば、その向きに曲げる。まっすぐなら kneeSide の向き
  const bent = ((j.f.x - j.h.x) * (j.k.y - j.h.y) - (j.f.y - j.h.y) * (j.k.x - j.h.x)) / (l1 + l2) ** 2,
    bend = Math.abs(bent) > 0.03 ? Math.sign(bent) : kneeSide;
  const thigh = Math.atan2(vy, vx) + bend * Math.acos(clamp((a * a + D * D - c * c) / (2 * a * D), -1, 1)),
    knee = [hip[0] + Math.cos(thigh) * a, hip[1] + Math.sin(thigh) * a],
    shin = Math.atan2(foot[1] - knee[1], foot[0] - knee[0]);
  return { l1, l2, scale, thigh, knee, shin };
}
// 太い足：足先は形を保ち、上だけを斜めにずらす。start は体と一緒に動かした位置
function slideThickLeg(j, foot, dy, start, x, y) {
  const y1 = firmY(j),
    u = clamp((y - j.h.y) / (y1 - j.h.y || 1), 0, 1),
    e = u * 0.55 + smooth(0, 1, u) * 0.45;
  // 斜めにずらした分だけ横に太らせ、見た目の太さを保つ
  const height = Math.max(6, y1 - j.h.y + foot[1] - j.f.y - dy),
    slope =
      ((foot[0] - j.f.x) / height) *
      (u > 0 && u < 1 ? 0.55 + 0.45 * 6 * u * (1 - u) : 0) *
      Math.min(1, u * 5) *
      Math.min(1, (1 - u) * 5),
    wider = Math.min(1.45, Math.sqrt(1 + slope * slope)) - 1;
  return [
    start[0] + (x + foot[0] - j.f.x - start[0]) * e + (x - legAxisX(j, y)) * wider,
    start[1] + (y + foot[1] - j.f.y - start[1]) * e,
  ];
}
// 足の点を動かす関数 move が、足の輪郭の線を細くつぶす所で、もとの太さに戻す。rim は legRim の結果、low はこれより下を直さない高さ
function keepLine(move, { left, right, leftFrom, rightFrom, line }, low) {
  if (!line) return move;
  const SPAN = 4, // 輪郭の向きを調べる幅（画素の数）
    STEP = 2, // 輪郭の動きを計算する高さの間隔。間の高さは、上下の結果をまぜる
    sides = [
      { e: left, s: 1, from: leftFrom, rows: [], ends: [] },
      { e: right, s: -1, from: rightFrom, rows: [], ends: [] },
    ];
  const unit = (u, v) => {
    const l = Math.hypot(u, v) || 1;
    return [u / l, v / l];
  };
  // 輪郭の、高さ y（整数）の点を動かした位置
  const end = ({ e, ends }, y) => (ends[y] ??= move(e[y], y));
  // 高さ y（整数）での輪郭の動き。返すもの: [動かした位置 x, y, もとの向き x, y, 動かしたあとの向き x, y, 太さを戻す強さ]
  const rowAt = (side, y) => {
    const { e, s } = side,
      [xa, x0, xb] = [e[y - SPAN], e[y], e[y + SPAN]];
    // 輪郭が横向きに近い所は、高さごとの端では向きが分からない
    if (xa === undefined || x0 === undefined || xb === undefined || Math.abs(xb - xa) > SPAN * 4) return null;
    const [a, b, o, inner] = [end(side, y - SPAN), end(side, y + SPAN), end(side, y), move(x0 + s * line, y)],
      [tx, ty] = unit(xb - xa, SPAN * 2),
      [ux, uy] = unit(b[0] - a[0], b[1] - a[1]),
      [px, py] = unit(o[0] - a[0], o[1] - a[1]),
      [qx, qy] = unit(b[0] - o[0], b[1] - o[1]),
      straight = px * qx + py * qy, // 動かしたあとの輪郭が、ここでどれだけまっすぐか（1なら、まっすぐ）
      across = (inner[0] - o[0]) * uy - (inner[1] - o[1]) * ux,
      ratio = across / (s * line * ty), // 線の太さが、もとの何倍になったか
      // 線が裏返ったり、するどく折れたりした所は、向きが決まらないので直さない
      thin = (1 - smooth(LINE_KEEP - 0.3, LINE_KEEP, ratio)) * smooth(-0.1, 0.15, ratio) * smooth(0.6, 0.95, straight);
    return [o[0], o[1], tx, ty, ux, uy, thin];
  };
  // 同じ高さの点が多いので、計算した結果を取っておく
  const row = (side, y) => (side.rows[y] === undefined ? (side.rows[y] = rowAt(side, y)) : side.rows[y]);
  return (x, y) => {
    const p = move(x, y);
    if (y > low) return p;
    const n = Math.floor(y / STEP) * STEP,
      r = (y - n) / STEP;
    let best = null,
      x0 = 0,
      depth = line * 2.5;
    for (const side of sides) {
      const edge = side.e[n] + (side.e[n + STEP] - side.e[n]) * r,
        d = (x - edge) * side.s;
      if (d < depth) [best, x0, depth] = [side, edge, d];
    }
    if (!best || !(y > best.from)) return p; // 線の始まりの形は変えない
    const [a, b] = [row(best, n), row(best, n + STEP)];
    if (!a || !b || (!a[6] && !b[6])) return p;
    const [ox, oy, tx, ty, ux, uy, thin] = a.map((v, i) => v + (b[i] - v) * r),
      // 輪郭からの距離を、もとの絵のまま保った位置
      out = (x - x0) * ty,
      on = (x - x0) * tx,
      kept = [ox + uy * out + ux * on, oy - ux * out + uy * on];
    return mix(p, kept, thin * (1 - smooth(line, line * 2.5, depth)) * (1 - smooth(low - line * 6, low - line * 2, y)) * smooth(best.from, best.from + line * 3, y));
  };
}
// 足 k の点を動かす関数。描いていない奥の足 (twin) は、手前の足を少しずらして使う
function moveLeg(k, t, g, d, size, body) {
  const { L, fat, chub, stride, lift } = size,
    twin = onlyTwoLegs() && isFar(k),
    j = J[twin ? nearOf(k) : k],
    ox = twin ? d * L * (k === FRONT_FAR ? -0.13 : 0.13) : 0,
    oy = twin ? -L * 0.05 : 0;
  const step = footPos(t + g.off[k], g, stride, lift),
    hip = body.move(j.h.x, j.h.y),
    foot = [j.f.x + d * step.x, j.f.y + step.y],
    kneeSide = (isFront(k) ? -1 : 1) * d, // 前足は前、後ろ足は後ろへ曲げる
    { l1, l2, scale, thigh, knee, shin } = bendLeg(j, hip, foot, Math.max(fat, g.firm), kneeSide);
  const thigh0 = Math.atan2(j.k.y - j.h.y, j.k.x - j.h.x), // 絵での向き
    shin0 = Math.atan2(j.f.y - j.k.y, j.f.x - j.k.x),
    blend = 0.35 * Math.min(l1, l2), // ひざと足首で、動きをなめらかにつなぐ幅
    ux = (j.f.x - j.h.x) / distance(j.h, j.f),
    uy = (j.f.y - j.h.y) / distance(j.h, j.f),
    shinTurn = Math.atan2(Math.sin(shin - shin0), Math.cos(shin - shin0)),
    // 足先の向き。上げている間は、すねとの角度が開きすぎないように、すねに付いていかせる
    swing = d * 0.35 * step.s,
    toe = swing + (shinTurn + clamp(swing - shinTurn, -ANKLE_BEND, ANKLE_BEND) - swing) * step.s,
    // 太ももからすねへつなぐ幅。大きく曲がるほど広げる（曲がった内側で、輪郭の線が折り重なって輪にならないように）
    kneeTurn = shinTurn - Math.atan2(Math.sin(thigh - thigh0), Math.cos(thigh - thigh0)),
    fold = Math.max(blend, Math.min(Math.min(l1, l2) * 0.9, (j.w || 0) * Math.abs(kneeTurn) * BEND_SPREAD)),
    // ひざの内側の線を、骨にそって引き戻す幅と、骨からの距離あたりの重なり
    reach = Math.min(l1, l2) * 0.9,
    overlap = Math.tan(Math.min(Math.abs(kneeTurn), 2.4) / 2),
    // すねから足先へつなぐ幅。太い足が大きく曲がるほど広げて、曲がった内側で輪郭の線がつぶれないようにする
    ankle = Math.max(blend, Math.min(l2 * 0.9, (j.w || 0) * Math.abs(toe - shinTurn) * BEND_SPREAD));
  // 絵の点 o を中心に向き from だった骨を、点 to を中心に向き angle へ動かす
  const bone = (x, y, o, from, angle, to) => {
    const v = rotate(x - o.x, y - o.y, -from),
      z = rotate(v[0] * scale, v[1], angle);
    return [to[0] + z[0], to[1] + z[1]];
  };
  const end = thighEnd[twin ? nearOf(k) : k];
  const inner = Math.sign(J[isFront(k) ? HIND_NEAR : FRONT_NEAR].h.x - j.h.x); // 足の内側（おなかのほう）の向き
  const bend = (x, y) => {
    const start = body.move(x, y);
    // 体、太もも、すね、足先の動きを、つけ根から順になめらかにつなぐ
    let p = mix(
      start,
      bone(x, y, j.h, thigh0, thigh, hip),
      smooth(0, l1 * (0.5 + 0.35 * g.firm), (x - j.h.x) * Math.cos(thigh0) + (y - j.h.y) * Math.sin(thigh0)),
    );
    const along = (x - j.k.x) * ux + (y - j.k.y) * uy,
      low = bone(x, y, j.k, shin0, shin, knee),
      // 曲がった内側では、太ももとすねの線が折り目を通り越して重なるので、その分だけ両方を引き戻す（線の先がとがらないように）
      inside = ((y - j.k.y) * ux - (x - j.k.x) * uy) * Math.sign(kneeTurn),
      pull = clamp(inside * overlap - fold * FOLD_ROOM, 0, reach * 0.6) * (1 - smooth(0, reach, Math.abs(along)));
    p = mix(
      [p[0] - Math.cos(thigh) * pull, p[1] - Math.sin(thigh) * pull],
      [low[0] + Math.cos(shin) * pull, low[1] + Math.sin(shin) * pull],
      smooth(-fold, fold, along),
    );
    const f = rotate(x - j.f.x, y - j.f.y, toe);
    p = mix(p, [foot[0] + f[0], foot[1] + f[1]], smooth(-ankle, 0, (x - j.f.x) * ux + (y - j.f.y) * uy));
    if (chub) p = mix(p, slideThickLeg(j, foot, body.dy, start, x, y), chub);
    // 太ももの斜めの線の端は、おなかの線から離れないように、胴体の動きに近づける
    if (end) {
      const near = smooth(0, 1, (x - end.from) / (end.to - end.from)) * (1 - smooth(end.y, end.y + end.low, y));
      p = mix(p, start, EDGE.thighHold * near);
    }
    return p;
  };
  const shape = parts.find(p => p.k === (twin ? nearOf(k) : k)),
    rootY = Math.round(j.cy) - OUTER_LOOK,
    outer = j.cy && shape && (inner < 0 ? shape.rim.right : shape.rim.left)[rootY],
    // 手前の足のつけ根で、足の外側の線のさらに外にも体があるか（胸の前に描いた前足など）
    inBody = !isFar(k) && outer !== undefined && !!mask[rootY * W + Math.round(outer) - inner * OUTER_LOOK];
  const lower = (x, y) => {
    const p = bend(x, y);
    // 足の内側で、おなかの線につながる高さが体より上へ動いていれば、その分だけ下げる。つけ根と足首に近いほど弱める
    // （線の端が、おなかの線の上に突き出ないように。背景と接する外側の輪郭は動かさない）
    if (j.cy)
      p[1] +=
        Math.max(0, body.move(x, j.cy)[1] - bend(x, j.cy)[1]) *
        (y < j.cy ? smooth(j.h.y, j.cy, y) : 1 - smooth(j.cy, j.f.y, y)) *
        (inBody ? 1 : smooth(-(j.w || 0) / 2, (j.w || 0) / 2, (x - legAxisX(j, y)) * inner));
    return p;
  };
  const keep = shape ? keepLine(lower, shape.rim, j.f.y) : lower;
  return (x, y) => {
    const p = keep(x, y);
    return [p[0] + ox, p[1] + oy];
  };
}
// 点 o を中心に、e のほうへ伸びたパーツ（頭としっぽ）を振る。angle は、つけ根からの割合 u での角度
function swingPart(o, e, angle, body) {
  const l = distance(o, e) || 1,
    ux = (e.x - o.x) / l,
    uy = (e.y - o.y) / l;
  return (x, y) => {
    const u = ((x - o.x) * ux + (y - o.y) * uy) / l,
      r = rotate(x - o.x, y - o.y, angle(Math.max(0, u)) * smooth(0, 0.5, u));
    return body.move(o.x + r[0], o.y + r[1]);
  };
}
// 時刻 t (0〜1) の姿勢。fn(k) は、パーツ k の点を動かす関数を返す
function pose(t) {
  const g = makeWalker.GAITS[cfg.gait],
    d = dirOf(),
    size = motionSize(),
    body = swayBody(t, g, d, size);
  // 角が長いほど先が大きく振れるので、その分だけ、頭の回転（体の傾きとうなずき）を小さくする
  const calm = J.head.calm,
    nod = () => calm * d * g.nod * size.bounce * Math.sin(TURN * g.fr * t - 0.9) - (1 - calm) * body.tilt,
    wag = u => (d * cfg.tailA * Math.PI) / 180 + 0.2 * Math.sin(TURN * t - u * 1.4) * Math.min(1.3, 0.4 + u);
  const fn = k => {
    if (k === BODY) return body.move;
    if (k === HEAD) return swingPart(J.neck, J.head, nod, body);
    if (k === TAIL) return swingPart(J.tail, J.tip, wag, body);
    return moveLeg(k, t, g, d, size, body);
  };
  return { stride: size.stride, duty: g.duty, fn };
}
const hex = (c, m) =>
  '#' +
  c
    .map(v =>
      Math.round(Math.max(0, Math.min(255, v * m)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
// 全コマのSVGを作る
function render() {
  if (!parts.length) {
    frames = [];
    return;
  }
  const n = cfg.n,
    d = dirOf(),
    amp = cfg.boil / 10,
    raw = [];
  box = [1e9, 1e9, -1e9, -1e9];
  // 奥にあるものから順に重ねる
  const nears = [HIND_NEAR, FRONT_NEAR],
    order = [FRONT_FAR, HIND_FAR, ...nears.filter(k => back[k]), TAIL, BODY, ...nears.filter(k => !back[k]), HEAD];
  let P;
  for (let i = 0; i < n; i++) {
    P = pose(i / n);
    const v = (i % 3) * 2.1,
      out = [];
    for (const k of order) {
      const twin = onlyTwoLegs() && isFar(k),
        part = parts.find(p => p.k === (twin ? nearOf(k) : k));
      if (!part) continue;
      const f = P.fn(k);
      out.push({
        paths: part.paths.map(q => ({
          fill: hex(palette[q.c], twin ? 0.78 : 1),
          l: q.l.map(l =>
            l.map(([x, y]) => {
              const p = f(x, y);
              let X = p[0] + amp * Math.sin(y * 0.11 + v * 2.7 + x * 0.03),
                Y = p[1] + amp * Math.sin(x * 0.1 + v * 3.9 + y * 0.04);
              if (d < 0) X = W - X;
              if (X < box[0]) box[0] = X;
              if (Y < box[1]) box[1] = Y;
              if (X > box[2]) box[2] = X;
              if (Y > box[3]) box[3] = Y;
              return [X, Y];
            }),
          ),
        })),
      });
    }
    raw.push(out);
  }
  box = [box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3];
  const s = cfg.size / (box[2] - box[0]),
    w = cfg.size,
    h = Math.ceil((box[3] - box[1]) * s);
  const X = v => ((v - box[0]) * s).toFixed(1),
    Y = v => ((v - box[1]) * s).toFixed(1);
  frames = raw.map(
    o =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      o
        .map(
          g =>
            `<g>` +
            g.paths
              .map(
                p =>
                  `<path fill="${p.fill}" stroke="${p.fill}" stroke-width="${(s * 0.8).toFixed(2)}" stroke-linejoin="round" d="${p.l
                    .map(l => {
                      const m = (a, b) => X((a[0] + b[0]) / 2) + ' ' + Y((a[1] + b[1]) / 2),
                        z = l.length;
                      let t = 'M' + m(l[z - 1], l[0]);
                      for (let i = 0; i < z; i++)
                        t += 'Q' + X(l[i][0]) + ' ' + Y(l[i][1]) + ' ' + m(l[i], l[(i + 1) % z]);
                      return t + 'Z';
                    })
                    .join('')}"/>`,
              )
              .join('') +
            '</g>',
        )
        .join('') +
      '</svg>',
  );
  frames.w = w;
  frames.h = h;
  stepPx = (P.stride * s) / (P.duty * n);
}
