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
function buildParts() {
  const N = W * H;
  parts = [];
  // 太ももの後ろの胴体：足が動いてもすき間が出ないよう、中の線を消して塗っておく。外側の輪郭は足のほうに任せる
  const qb = colorAt.slice();
  {
    const m = mostUsedColor(i => under[i] && under[i] < UNDER_HIP && !ink[i]),
      dark = mostUsedColor(i => ink[i] && lab[i] === BODY);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (under[i]) {
          if (!keep[i] && (x < 14 || x > W - 15 || !mask[i - 13] || !mask[i + 13])) {
            if (under[i] !== UNDER_HIP) under[i] = 0;
          } else if (under[i] === UNDER_LINE) qb[i] = dark;
          else if (under[i] < UNDER_HIP && underColor[i] < NO_COLOR) qb[i] = underColor[i];
          else if (ink[i]) qb[i] = m;
        }
      }
    for (const [x, y] of seams)
      for (let q = 0; q < 4; q++) {
        const i = (y - q) * W + x;
        if (lab[i] === BODY) qb[i] = dark;
      }
  }
  for (const k of [BODY, HEAD, TAIL, ...drawnLegs()]) {
    const m = new Uint8Array(N);
    let any = 0;
    for (let i = 0; i < N; i++)
      if (lab[i] === k || (k === BODY && under[i] && ov[i] !== ERASE)) {
        m[i] = 1;
        any = 1;
      }
    if (!any) continue;
    if (k === BODY)
      for (let t = 0; t < 6; t++) {
        const a = m.slice();
        for (let i = W; i < N - W; i++) if (!a[i] && ink[i] && lab[i] === HEAD && touches(a, i)) m[i] = 1;
      }
    let q = k === BODY ? qb : colorAt;
    const ext = farTop[k];
    if (ext) {
      q = colorAt.slice();
      const xr = ext.ax(ext.yr),
        row = [];
      for (let o = -ext.lo; o <= ext.hi; o++) {
        const i = ext.yr * W + xr + o;
        row.push(xr + o >= 0 && xr + o < W && (lab[i] === k || (ink[i] && mask[i])) ? colorAt[i] : -1);
      }
      // 断面の抜けは、となりの色で埋める
      const A = row.findIndex(v => v >= 0),
        B = row.length - 1 - [...row].reverse().findIndex(v => v >= 0);
      if (A >= 0) for (let i = A + 1; i < B; i++) if (row[i] < 0) row[i] = row[i - 1];
      for (let y = Math.max(1, ext.y0); y < ext.yr; y++)
        for (let o = 0; o < row.length; o++) {
          const x = ext.ax(y) + o - ext.lo,
            i = y * W + x;
          if (x > 0 && x < W - 1 && !m[i] && row[o] >= 0) {
            m[i] = 1;
            q[i] = row[o];
          }
        }
    }
    if (ext) {
      // 手前の足に隠れた部分を、見えている形の外周に沿って補い、輪郭を付ける
      const near = l => isLeg(l) && l !== k,
        rows = rowSpans(k, ext.yr),
        L = rows.map(v => [v.left, v.y]),
        R = rows.map(v => [v.right, v.y]),
        own = mostUsedColor(i => i >= ext.yr * W && lab[i] === k && !ink[i]),
        dk = mostUsedColor(i => ink[i]);
      if (L.length > 4) {
        const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
          pts = [...L, ...R].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
          half = p => {
            const h = [];
            for (const v of p) {
              while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop();
              h.push(v);
            }
            h.pop();
            return h;
          },
          hull = [...half(pts), ...half([...pts].reverse())];
        const c = mk(W, H),
          g = c.getContext('2d');
        g.beginPath();
        for (const v of hull) g.lineTo(v[0] + 0.5, v[1] + 0.5);
        g.fill();
        const d = g.getImageData(0, 0, W, H).data;
        for (let y = ext.yr; y < H; y++)
          for (let x = 0; x < W; x++) {
            const i = y * W + x;
            if (d[i * 4 + 3] > 128 && lab[i] !== k && near(lab[i])) {
              m[i] = 1;
              q[i] = own;
            }
          }
        const w = m.slice();
        for (let y = ext.yr; y < H - 5; y++)
          for (let x = 5; x < W - 5; x++) {
            const i = y * W + x;
            if (!w[i]) continue;
            let edge = false;
            for (let z = 1; z < SHAPE.outline && !edge; z++)
              for (const o of [-z, z, -z * W, z * W])
                if (!w[i + o] && (near(lab[i + o]) || near(lab[i + 2 * o]))) edge = true;
            if (edge) q[i] = dk;
          }
        // 奥の足の太さは、手前の足より少し細い程度にそろえる。足りない分は、手前の足に隠れている側へ広げる
        if (isFar(k)) {
          const widths = rows => rows.map(v => v.right - v.left + 1),
            wn = widths(rowSpans(nearOf(k), ext.yr)),
            wf = widths(rows),
            need = Math.round(median(wn) * SHAPE.farWidth - median(wf)),
            hid = s =>
              (s < 0 ? L : R).filter(([x, y]) => {
                for (let z = 1; z < 9; z++) if (near(lab[y * W + x + s * z])) return true;
              }).length / L.length,
            hl = hid(-1),
            hr = hid(1),
            sd = hl >= hr ? -1 : 1;
          if (need > 2 && Math.max(hl, hr) > 0.4) {
            const inn = sd < 0 ? L : R,
              out = sd < 0 ? R : L,
              E0 = median(inn.map(v => v[0])),
              oM = sd < 0 ? Math.max(...out.map(v => v[0])) : Math.min(...out.map(v => v[0])),
              add = new Uint8Array(N);
            const last = L[L.length - 1][1],
              row = new Map(out.map(v => [v[1], v[0]])),
              half = (E0 + oM) / 2;
            for (let y = Math.max(1, ext.y0); y <= last; y++) {
              const low = y >= ext.yr,
                dx = low ? 0 : ext.ax(y) - ext.ax(ext.yr),
                o = low ? row.get(y) : null,
                c = o != null && y > last - (last - ext.yr) * 0.45 ? Math.abs(oM - o) : 0,
                t = Math.round(E0 + sd * need - sd * c + dx),
                z = Math.round(half + dx);
              for (let x = t; sd < 0 ? x <= z : x >= z; x -= sd) {
                const i = y * W + x;
                if (x < 1 || x > W - 2) continue;
                if (!m[i]) {
                  m[i] = 1;
                  add[i] = 1;
                  q[i] = own;
                } else if (q[i] === dk && y < last - 5) {
                  q[i] = own;
                  add[i] = 1;
                }
              }
            }
            const f = m.slice();
            for (let i = W * 5; i < N - W * 5; i++)
              if (add[i])
                for (let z = 1; z < SHAPE.outline; z++)
                  if (!f[i + sd * z] || !f[i + z * W]) {
                    q[i] = dk;
                    break;
                  }
          }
        }
      }
    }
    const inLeg = i => {
      const e = legExt[k];
      if (!e) return true;
      const y = (i / W) | 0,
        d = (i % W) - e.ax(y);
      return d >= -e.lo(y) && d <= e.hi(y);
    };
    const front = k === FRONT_NEAR || k === HIND_NEAR || !!ext;
    // つなぎ目を少し重ねる
    if (k !== BODY)
      for (let t = 0; t < SHAPE.overlap; t++) {
        const a = m.slice();
        for (let i = W; i < N - W; i++)
          if (
            !a[i] &&
            ((lab[i] === BODY && !(front && J[k].cy)) ||
              (t < SHAPE.lineOverlap && !ext && ink[i] && k > TAIL && isLeg(lab[i]) && inLeg(i))) &&
            touches(a, i)
          )
            m[i] = 1;
      }
    // 離れた小さな切れ端は描かない
    if (k !== HEAD)
      eachIsland(
        i => m[i],
        c => {
          if (c.length < SHAPE.scrap) for (const p of c) m[p] = 0;
        },
      );
    const paths = [];
    for (let c = 0; c < palette.length; c++) {
      const z = new Uint8Array(N);
      let n = 0;
      for (let i = 0; i < N; i++)
        if (m[i] && q[i] === c) {
          z[i] = 1;
          n++;
        }
      if (n > SHAPE.minFill) {
        const l = trace(z);
        if (l.length) paths.push({ c, l });
      }
    }
    parts.push({ k, paths });
  }
}
