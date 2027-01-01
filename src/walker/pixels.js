/* ---- 画素を調べる、共通の道具 ---- */
const median = a => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// 人の目で見た明るさ
const brightness = (r, g, b) => r * 0.3 + g * 0.59 + b * 0.11;
// 画素 i の左、右、上、下。絵の外になるものは -1
const around = i => {
  const x = i % W;
  return [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W < W * H ? i + W : -1];
};
// 画素 i の上下左右のどれかが、a の中にあるか
const touches = (a, i) => {
  const x = i % W;
  return (x && a[i - 1]) || (x < W - 1 && a[i + 1]) || a[i - W] || a[i + W];
};
// starts から、ok の画素だけを上下左右にたどる。1歩ごとにたどり着いた画素を、歩数の順に並べて返す。
// たどった画素は seen に残る。合計が limit に届いたら、そこでやめる
function spread(starts, ok, { seen = new Uint8Array(W * H), limit = Infinity } = {}) {
  const steps = [starts];
  for (const i of starts) seen[i] = 1;
  let n = starts.length;
  for (let k = 0; steps[k].length && n < limit; k++) {
    const next = [];
    for (const i of steps[k])
      for (const j of around(i))
        if (j >= 0 && !seen[j] && ok(j)) {
          seen[j] = 1;
          next.push(j);
        }
    n += next.length;
    steps.push(next);
  }
  return steps;
}
// つながった画素のかたまりごとに f(画素の一覧) を呼ぶ。same(j, i) は、画素 j が画素 i と同じかたまりに入れるか
function eachIsland(same, f) {
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (!seen[i] && same(i, i)) f(spread([i], j => same(j, i), { seen }).flat());
}
// ok の画素でいちばん多く使われている色
function mostUsedColor(ok) {
  const n = new Int32Array(palette.length);
  for (let i = 0; i < W * H; i++) if (ok(i)) n[colorAt[i]]++;
  return n.indexOf(Math.max(...n));
}
// 高さ top から下で、パーツ k がある行ごとの { y, left: 左端, right: 右端 }
function rowSpans(k, top) {
  const rows = [];
  for (let y = top; y < H; y++) {
    let left = -1,
      right = -1;
    for (let x = 0; x < W; x++)
      if (lab[y * W + x] === k) {
        if (left < 0) left = x;
        right = x;
      }
    if (left >= 0) rows.push({ y, left, right });
  }
  return rows;
}
// a の中を、外側から r だけ細らせる
function erode(a, r) {
  if (!r) return a;
  const N = W * H,
    t = new Uint8Array(N),
    o = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 1;
      for (let k = -r; k <= r && v; k++) {
        const u = x + k;
        if (u >= 0 && u < W && !a[y * W + u]) v = 0;
      }
      t[y * W + x] = v;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 1;
      for (let k = -r; k <= r && v; k++) {
        const u = y + k;
        if (u >= 0 && u < H && !t[u * W + x]) v = 0;
      }
      o[y * W + x] = v;
    }
  return o;
}
