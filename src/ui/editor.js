/* ---- 編集画面 ---- */
const cv = $('cv'),
  cx = cv.getContext('2d');
let base;
const joints = () => {
  const o = [
    ['neck', '首のつけ根', HEAD],
    ['head', '頭の中心', HEAD],
  ];
  if ($('tail').checked) o.push(['tail', 'しっぽのつけ根', TAIL], ['tip', 'しっぽの先', TAIL]);
  for (const k of drawnLegs())
    o.push(
      [k + '.h', PARTS[k][0] + 'のつけ根', k],
      [k + '.k', PARTS[k][0] + 'のひざ', k],
      [k + '.f', PARTS[k][0] + 'の足首', k],
    );
  return o;
};
const at = id => {
  const [a, b] = (id + '').split('.');
  return b ? A.J[a][b] : A.J[a];
};
function draw() {
  const S = 2;
  if (cv.width !== A.W * S || cv.height !== A.H * S) {
    cv.width = A.W * S;
    cv.height = A.H * S;
  }
  const c = mk(A.W, A.H),
    g = c.getContext('2d'),
    im = g.createImageData(A.W, A.H),
    D = im.data,
    rgb = PARTS.map(p => [1, 3, 5].map(i => parseInt(p[1].slice(i, i + 2), 16)));
  for (let i = 0; i < A.W * A.H; i++) {
    const o = i * 4,
      k = A.lab[i];
    if (k === NONE) {
      const z = (((i % A.W) >> 3) + (((i / A.W) | 0) >> 3)) & 1;
      D[o] = D[o + 1] = D[o + 2] = z ? 255 : 240;
    } else {
      const a = mode === 'p' ? 0.55 : 0.22;
      for (let q = 0; q < 3; q++) D[o + q] = A.src[o + q] * (1 - a) + rgb[k][q] * a;
    }
    D[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  base = c;
  overlay();
}
function overlay() {
  cx.setTransform(2, 0, 0, 2, 0, 0);
  cx.drawImage(base, 0, 0);
  if (mode === 'p') return;
  const ln = (pts, col) => {
    for (const [w, s] of [
      [7, '#fff'],
      [4, col],
    ]) {
      cx.lineWidth = w;
      cx.strokeStyle = s;
      cx.lineCap = cx.lineJoin = 'round';
      cx.beginPath();
      for (const p of pts) cx.lineTo(p.x, p.y);
      cx.stroke();
    }
  };
  ln([A.J.neck, A.J.head], PARTS[HEAD][1]);
  if ($('tail').checked) ln([A.J.tail, A.J.tip], PARTS[TAIL][1]);
  for (const k of drawnLegs()) ln([A.J[k].h, A.J[k].k, A.J[k].f], PARTS[k][1]);
  const u = 1 / (Math.min(cv.clientWidth / A.W, cv.clientHeight / A.H) || 1),
    tg = targets(),
    wave = still ? 0.5 : (Math.sin(performance.now() / 180) + 1) / 2,
    js = joints(),
    used = [];
  for (const [id, , k] of js) {
    const p = at(id),
      on = !tg || tg.includes(id);
    cx.globalAlpha = on ? 1 : 0.35;
    if (tg && on) {
      cx.beginPath();
      cx.arc(p.x, p.y, (13 + wave * 7) * u, 0, 7);
      cx.fillStyle = 'rgba(255,201,40,.55)';
      cx.fill();
      cx.lineWidth = 3 * u;
      cx.strokeStyle = '#c9321c';
      cx.stroke();
      const v = ISSUES[issue].dir;
      if (v) {
        const y = p.y + v * (24 + wave * 5) * u;
        cx.beginPath();
        cx.moveTo(p.x, y + v * 12 * u);
        cx.lineTo(p.x - 9 * u, y);
        cx.lineTo(p.x + 9 * u, y);
        cx.closePath();
        cx.fillStyle = '#c9321c';
        cx.fill();
        cx.lineWidth = 2 * u;
        cx.strokeStyle = '#fff';
        cx.stroke();
      }
    }
    cx.beginPath();
    cx.arc(p.x, p.y, (id === sel ? 10 : 8) * u, 0, 7);
    cx.fillStyle = id === sel ? '#c9321c' : '#fff';
    cx.fill();
    cx.lineWidth = 3 * u;
    cx.strokeStyle = PARTS[k][1];
    cx.stroke();
    used.push([p.x - 9 * u, p.y - 9 * u, 18 * u, 18 * u]);
  }
  cx.globalAlpha = 1;
  cx.font = `700 ${13 * u}px "Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif`;
  cx.textBaseline = 'middle';
  // 名前は、重ならないものだけ表示する
  for (const [id] of [...js].sort((a, b) => (b[0] === sel) - (a[0] === sel))) {
    if (tg && !tg.includes(id) && id !== sel) continue;
    const p = at(id),
      t = SHORT[id.split('.').pop()],
      w = cx.measureText(t).width + 8 * u,
      h = 19 * u;
    for (const x of [p.x + 13 * u, p.x - 13 * u - w]) {
      const b = [x, p.y - h / 2, w, h];
      if (
        x < 0 ||
        x + w > A.W ||
        used.some(o => b[0] < o[0] + o[2] && o[0] < b[0] + b[2] && b[1] < o[1] + o[3] && o[1] < b[1] + b[3])
      )
        continue;
      used.push(b);
      cx.fillStyle = 'rgba(255,255,255,.92)';
      cx.fillRect(...b);
      cx.fillStyle = '#2b2019';
      cx.fillText(t, x + 4 * u, p.y);
      break;
    }
  }
}
const SHORT = {
  h: 'つけ根',
  k: 'ひざ',
  f: '足首',
  neck: '首のつけ根',
  head: '頭',
  tail: 'しっぽのつけ根',
  tip: 'しっぽの先',
};
const ISSUES = {
  belly: { t: '足と一緒におなかも動く', h: '動いてしまう足の「つけ根」の丸を、少し下げます。', j: 'h', dir: 1 },
  half: {
    t: '足の途中から下しか動かない',
    h: '動きの足りない足の「つけ根」の丸を、体とのつなぎ目まで上げます。',
    j: 'h',
    dir: -1,
  },
  where: { t: '足が変な所で曲がる', h: '「ひざ」の丸を、曲げたい高さに動かします。', j: 'k' },
  back: {
    t: 'ひざが逆に曲がる',
    h: '「ひざ」の丸を、ひざを出っぱらせたい側へ、線が「く」の字になるまでずらします。',
    j: 'k',
  },
  paw: { t: '足先がゆがむ', h: '「足首」の丸を、絵の足首の位置に合わせます。', j: 'f' },
  head: {
    t: '頭の動きがおかしい',
    h: '「首のつけ根」を頭と体の境目に、「頭」を顔のまん中に合わせます。',
    j: ['neck', 'head'],
  },
  tail: {
    t: 'しっぽの動きがおかしい',
    h: '「しっぽのつけ根」をお尻との境目に、「しっぽの先」を先端に合わせます。お尻まで動くときは、つけ根を先のほうへ少しずらします。',
    j: ['tail', 'tip'],
  },
  legs: { t: '足の数がちがう', h: '下の「描いてある足」で、絵に見えている足の数を選びます。' },
  part: { t: '別の部分がくっついて動く', h: '正しいパーツの色を選び、くっついて動く部分をなぞってぬり直します。' },
  bg: {
    t: '背景が残る・体が消える',
    h: '下の「背景や色がうまく取れないとき」で調整します。体の中が消えるときは「線のすき間をふさぐ」を大きく、背景が残るときは「背景の消し具合」を大きくします。',
  },
};
const targets = () => {
  const j = issue && ISSUES[issue].j;
  return !j ? null : Array.isArray(j) ? j : drawnLegs().map(k => k + '.' + j);
};
const chips = () => {
  $('iss').innerHTML = Object.entries(ISSUES)
    .map(([k, v]) => `<button data-i="${k}" aria-pressed="${k === issue}">${v.t}</button>`)
    .join('');
};
const snap = () => {
  hist.push(JSON.stringify({ J: A.J, l: $('legs').value, t: $('tail').checked, ov: rle(A.ov) }));
  if (hist.length > 30) hist.shift();
  $('undo').disabled = false;
};
const rle = a => {
  const o = [];
  for (let i = 0; i < a.length;) {
    let j = i;
    while (j < a.length && a[j] === a[i]) j++;
    o.push(a[i], j - i);
    i = j;
  }
  return o;
};
const unrle = (r, n) => {
  const a = new Uint8Array(n).fill(NONE);
  let p = 0;
  for (let i = 0; i < r.length; i += 2) {
    a.fill(r[i], p, p + r[i + 1]);
    p += r[i + 1];
  }
  return a;
};
const help = () => {
  const s = sel && joints().find(j => j[0] === sel);
  $('help').textContent = issue
    ? ISSUES[issue].h
    : mode === 'p'
      ? 'パーツの色を選び、ちがう色になっている部分をなぞって直します。'
      : s
        ? '選択中：' + s[1] + '（矢印キーでも動かせます）'
        : '上から気になることを選んでください。丸を直接ドラッグしても直せます。';
};
$('iss').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = b.dataset.i;
  issue = issue === k ? null : k;
  sel = null;
  if (issue === 'tail' && !$('tail').checked) {
    $('tail').checked = true;
    rebuild(false);
  }
  if (issue === 'bg') $('bgd').open = true;
  if (issue === 'part') swatches();
  chips();
  $('iss').querySelector(`[data-i="${k}"]`).focus();
  setMode(issue === 'part' ? 'p' : 'j');
  if (issue === 'legs') $('legs').focus();
};
$('fix').ontoggle = () => {
  if ($('fix').open) {
    show();
    overlay();
  }
};
$('tofix').onclick = () => {
  $('fix').open = true;
  $('fixb').scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
};
new ResizeObserver(() => {
  if (cv.clientWidth && base) overlay();
}).observe(cv);
let wait = 0,
  cost = 60;
const redo = () => {
  const a = performance.now();
  rebuild(false);
  cost = performance.now() - a;
};
// ドラッグ中も、端末の速さに合わせた間隔で結果を更新する
const live = () => {
  if (!wait)
    wait = setTimeout(
      () => {
        wait = 0;
        if (drag) redo();
      },
      Math.min(600, Math.max(40, cost)),
    );
};
const pos = e => {
  const r = cv.getBoundingClientRect(),
    k = Math.min(r.width / A.W, r.height / A.H);
  return {
    x: (e.clientX - r.left - (r.width - A.W * k) / 2) / k,
    y: (e.clientY - r.top - (r.height - A.H * k) / 2) / k,
    k,
  };
};
let lp;
function dab(p) {
  const r = val('bs') / 2,
    n = Math.max(1, Math.ceil(Math.hypot(p.x - lp.x, p.y - lp.y) / (r / 2))),
    g = base.getContext('2d');
  for (let i = 1; i <= n; i++) {
    const X = lp.x + ((p.x - lp.x) * i) / n,
      Y = lp.y + ((p.y - lp.y) * i) / n;
    for (let y = Math.max(0, Math.ceil(Y - r)); y <= Math.min(A.H - 1, Y + r); y++)
      for (let x = Math.max(0, Math.ceil(X - r)); x <= Math.min(A.W - 1, X + r); x++)
        if ((x - X) ** 2 + (y - Y) ** 2 <= r * r) {
          const j = y * A.W + x;
          if (A.mask[j]) {
            A.ov[j] = brush;
            g.fillStyle = brush === ERASE ? '#eee' : PARTS[brush][1];
            g.fillRect(x, y, 1, 1);
          }
        }
  }
  lp = p;
  overlay();
}
cv.onpointerdown = e => {
  const p = pos(e);
  cv.setPointerCapture(e.pointerId);
  if (mode === 'p') {
    snap();
    drag = 'b';
    lp = p;
    dab(p);
    return;
  }
  const tg = targets();
  let b = null,
    v = 30 / p.k;
  for (const [id] of joints()) {
    if (tg && !tg.includes(id)) continue;
    const q = at(id),
      D = Math.hypot(q.x - p.x, q.y - p.y);
    if (D < v) {
      v = D;
      b = id;
    }
  }
  sel = b;
  if (b) {
    snap();
    drag = b;
  }
  help();
  overlay();
};
cv.onpointermove = e => {
  if (!drag) return;
  const p = pos(e);
  if (drag === 'b') {
    dab(p);
    return live();
  }
  const q = at(drag);
  q.x = Math.max(1, Math.min(A.W - 1, p.x));
  q.y = Math.max(1, Math.min(A.H - 1, p.y));
  overlay();
  live();
};
cv.onpointerup = cv.onpointercancel = () => {
  if (drag) {
    drag = null;
    clearTimeout(wait);
    wait = 0;
    redo();
  }
};
cv.onkeydown = e => {
  const m = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
  if (m && sel && mode === 'j') {
    e.preventDefault();
    if (!e.repeat) snap();
    const p = at(sel);
    p.x = Math.max(1, Math.min(A.W - 1, p.x + m[0]));
    p.y = Math.max(1, Math.min(A.H - 1, p.y + m[1]));
    overlay();
    clearTimeout(cv.t);
    cv.t = setTimeout(() => rebuild(false), 200);
  }
};
const setMode = m => {
  mode = m;
  $('mJ').setAttribute('aria-pressed', m === 'j');
  $('mP').setAttribute('aria-pressed', m === 'p');
  $('brush').hidden = m !== 'p';
  cv.classList.toggle('paint', m === 'p');
  help();
  draw();
};
$('mJ').onclick = () => {
  issue = null;
  chips();
  setMode('j');
};
$('mP').onclick = () => {
  issue = null;
  chips();
  swatches();
  setMode('p');
};
function swatches() {
  const l = [BODY, HEAD, TAIL, ...drawnLegs()];
  if (brush !== ERASE && !l.includes(brush)) brush = BODY;
  $('sws').innerHTML = [...l.map(k => [k, ...PARTS[k]]), [ERASE, '消す', '#fff']]
    .map(
      ([k, n, c]) =>
        `<button class="sw" data-k="${k}" aria-pressed="${k === brush}"><i style="background:${c}"></i>${n}</button>`,
    )
    .join('');
}
$('sws').onclick = e => {
  const b = e.target.closest('button');
  if (b) {
    brush = +b.dataset.k;
    swatches();
  }
};
$('undo').onclick = () => {
  const s = hist.pop();
  if (!s) return;
  const o = JSON.parse(s);
  A.J = o.J;
  $('legs').value = o.l;
  $('tail').checked = o.t;
  A.ov = unrle(o.ov, A.ov.length);
  $('undo').disabled = !hist.length;
  swatches();
  rebuild(false);
};
$('auto').onclick = () => {
  snap();
  A.ov.fill(NONE);
  A.autoJoints();
  warnEmpty();
  sel = null;
  help();
  swatches();
  rebuild(false);
};
$('legs').onchange = () => {
  sel = null;
  help();
  swatches();
  rebuild(false);
};
$('tail').onchange = () => {
  sel = null;
  help();
  rebuild(false);
};
const remask = () => {
  A.remask();
  rebuild();
};
$('cut').onchange = $('tol').onchange = $('gap').onchange = remask;
$('cols').onchange = () => rebuild();
