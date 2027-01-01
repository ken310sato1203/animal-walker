/* ---- 歩行 ---- */
// 歩き方。off は、足ごとの動き始めのずれ（1で、全部の足がひとめぐりする分）
//   firm: ひざを曲げる代わりに、足を縮める度合い　duty: 足が地面についている割合　bob: 体の上下　fr: ひとめぐりのあいだに体が上下する回数
//   pitch: 体の傾き　nod: 頭の振り
const GAITS = {
  walk: {
    firm: 0.4,
    duty: 0.65,
    off: { [HIND_NEAR]: 0, [FRONT_NEAR]: 0.75, [HIND_FAR]: 0.5, [FRONT_FAR]: 0.25 },
    bob: 0.025,
    fr: 2,
    pitch: 0.012,
    nod: 0.05,
  },
  trot: {
    firm: 0.35,
    duty: 0.5,
    off: { [HIND_NEAR]: 0, [FRONT_FAR]: 0, [HIND_FAR]: 0.5, [FRONT_NEAR]: 0.5 },
    bob: 0.06,
    fr: 2,
    pitch: 0,
    nod: 0.03,
  },
  run: {
    firm: 0.7,
    duty: 0.36,
    off: { [HIND_NEAR]: 0, [HIND_FAR]: 0.1, [FRONT_NEAR]: 0.5, [FRONT_FAR]: 0.6 },
    bob: 0.08,
    fr: 1,
    pitch: 0.06,
    nod: 0.06,
  },
};
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
};
const rotate = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
function footPos(t, g, stride, lift) {
  const p = ((t % 1) + 1) % 1;
  if (p < g.duty) return { x: stride * (0.5 - p / g.duty), y: 0, s: 0 };
  const s = (p - g.duty) / (1 - g.duty);
  return { x: stride * (smooth(0, 1, s) - 0.5), y: -lift * Math.sin(Math.PI * s), s: Math.sin(Math.PI * s) };
}
function pose(t) {
  const g = GAITS[cfg.gait],
    d = dirOf(),
    T = Math.PI * 2,
    legs = drawnLegs();
  const L = legs.reduce((s, k) => s + distance(J[k].h, J[k].k) + distance(J[k].k, J[k].f), 0) / legs.length;
  // 足の太さは全部の足の平均で判断し、太く短い足は動きの大きさに上限を設ける（つけ根がくびれないように）
  const fat = Math.max(
      0,
      Math.min(
        1,
        (legs.reduce((s, k) => s + ((J[k].w || 0) * 2) / (distance(J[k].h, J[k].k) + distance(J[k].k, J[k].f)), 0) /
          legs.length -
          0.35) /
          0.22,
      ),
    ),
    chub = smooth(0.4, 0.9, fat);
  const room = Math.min(
      ...legs
        .map(k => {
          const j = J[k];
          return (j.cy ? j.cy + (j.f.y - j.cy) * 0.5 : j.k.y) - j.h.y;
        })
        .filter(v => v > 4),
      L,
    ),
    soft = (v, m) => (v <= m * 0.7 ? v : m * 0.7 + m * 0.3 * (1 - Math.exp(-(v - m * 0.7) / (m * 0.3))));
  const cap = (v, m) => v + (soft(v, m) - v) * chub,
    stride = soft(cap((L * cfg.stride) / 100, room * 1.25), L * 1.05),
    lift = cap((L * cfg.lift) / 100, room * 0.36),
    b = (cfg.bob / 100) * (1 - chub * 0.45);
  const cx = (J[FRONT_NEAR].h.x + J[HIND_NEAR].h.x) / 2,
    cy = (J[FRONT_NEAR].h.y + J[HIND_NEAR].h.y) / 2 - L * 0.3,
    py = -Math.cos(T * g.fr * (t - 0.05)) * g.bob * L * b,
    pa = Math.sin(T * t) * g.pitch * b * d;
  const B = (x, y) => {
    const r = rotate(x - cx, y - cy, pa);
    return [r[0] + cx, r[1] + cy + py];
  };
  const leg = k => {
    const twin = onlyTwoLegs() && isFar(k),
      j = J[twin ? nearOf(k) : k],
      ox = twin ? d * L * (k === FRONT_FAR ? -0.13 : 0.13) : 0,
      oy = twin ? -L * 0.05 : 0,
      fp = footPos(t + g.off[k], g, stride, lift);
    const Hn = B(j.h.x, j.h.y),
      F = [j.f.x + d * fp.x, j.f.y + fp.y],
      l1 = distance(j.h, j.k) || 1,
      l2 = distance(j.k, j.f) || 1;
    const vx = F[0] - Hn[0],
      vy = F[1] - Hn[1],
      D = Math.hypot(vx, vy) || 1,
      s0 = D / ((l1 + l2) * 0.999),
      s = s0 >= 1 ? s0 : 1 + (Math.max(0.55, s0) - 1) * Math.max(fat, GAITS[cfg.gait].firm),
      a = l1 * s,
      c = l2 * s;
    const cr = ((j.f.x - j.h.x) * (j.k.y - j.h.y) - (j.f.y - j.h.y) * (j.k.x - j.h.x)) / (l1 + l2) ** 2;
    const bend = Math.abs(cr) > 0.03 ? Math.sign(cr) : (isFront(k) ? -1 : 1) * d; // 前足は前、後ろ足は後ろへ曲げる
    const A = Math.atan2(vy, vx) + bend * Math.acos(Math.max(-1, Math.min(1, (a * a + D * D - c * c) / (2 * a * D))));
    const Kn = [Hn[0] + Math.cos(A) * a, Hn[1] + Math.sin(A) * a],
      A2 = Math.atan2(F[1] - Kn[1], F[0] - Kn[0]);
    const r1 = Math.atan2(j.k.y - j.h.y, j.k.x - j.h.x),
      r2 = Math.atan2(j.f.y - j.k.y, j.f.x - j.k.x),
      q = 0.35 * Math.min(l1, l2);
    const ux = (j.f.x - j.h.x) / distance(j.h, j.f),
      uy = (j.f.y - j.h.y) / distance(j.h, j.f),
      toe = d * 0.35 * fp.s;
    const bone = (px, py, o, r, A, O) => {
      const v = rotate(px - o.x, py - o.y, -r);
      v[0] *= s;
      const z = rotate(v[0], v[1], A);
      return [O[0] + z[0], O[1] + z[1]];
    };
    const mix = (p, q, w) => [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w];
    const slide = chub,
      y1 = j.cy ? j.cy + (j.f.y - j.cy) * 0.5 : j.k.y; // 太い足：足先は形を保ち、上だけを斜めにずらす
    return (x, y) => {
      let p = B(x, y);
      const b0 = p;
      p = mix(
        p,
        bone(x, y, j.h, r1, A, Hn),
        smooth(0, l1 * (0.5 + 0.35 * GAITS[cfg.gait].firm), (x - j.h.x) * Math.cos(r1) + (y - j.h.y) * Math.sin(r1)),
      );
      p = mix(p, bone(x, y, j.k, r2, A2, Kn), smooth(-q, q, (x - j.k.x) * ux + (y - j.k.y) * uy));
      const f = rotate(x - j.f.x, y - j.f.y, toe);
      p = mix(p, [F[0] + f[0], F[1] + f[1]], smooth(-q, 0, (x - j.f.x) * ux + (y - j.f.y) * uy));
      if (slide) {
        const u = Math.max(0, Math.min(1, (y - j.h.y) / (y1 - j.h.y || 1))),
          e = u * 0.55 + smooth(0, 1, u) * 0.45;
        // 斜めにずらした分だけ横に太らせ、見た目の太さを保つ
        const H1 = Math.max(6, y1 - j.h.y + F[1] - j.f.y - py),
          sl =
            ((F[0] - j.f.x) / H1) *
            (u > 0 && u < 1 ? 0.55 + 0.45 * 6 * u * (1 - u) : 0) *
            Math.min(1, u * 5) *
            Math.min(1, (1 - u) * 5),
          wd = Math.min(1.45, Math.sqrt(1 + sl * sl)) - 1,
          ax = legAxisX(j, y);
        p = mix(
          p,
          [b0[0] + (x + F[0] - j.f.x - b0[0]) * e + (x - ax) * wd, b0[1] + (y + F[1] - j.f.y - b0[1]) * e],
          slide,
        );
      }
      return [p[0] + ox, p[1] + oy];
    };
  };
  const swing = (o, e, ang, R) => {
    const l = distance(o, e) || 1,
      ux = (e.x - o.x) / l,
      uy = (e.y - o.y) / l;
    return (x, y) => {
      const u = ((x - o.x) * ux + (y - o.y) * uy) / l,
        r = rotate(x - o.x, y - o.y, ang(Math.max(0, u)) * smooth(0, R, u));
      return B(o.x + r[0], o.y + r[1]);
    };
  };
  return {
    stride,
    duty: g.duty,
    fn: k =>
      k === BODY
        ? B
        : k === HEAD
          ? swing(J.neck, J.head, () => d * g.nod * b * Math.sin(T * g.fr * t - 0.9), 0.5)
          : k === TAIL
            ? swing(
                J.tail,
                J.tip,
                u => (d * cfg.tailA * Math.PI) / 180 + 0.2 * Math.sin(T * t - u * 1.4) * Math.min(1.3, 0.4 + u),
                0.5,
              )
            : leg(k),
  };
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
