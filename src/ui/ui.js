{
  const $ = i => document.getElementById(i);
  const { GAITS } = makeWalker,
    { BODY, HEAD, TAIL } = makeWalker.PART;
  // パーツの名前と色。makeWalker.PART の番号の順
  const PARTS = [
    ['胴体', '#f5a623'],
    ['頭', '#e0457b'],
    ['しっぽ', '#8e5bd0'],
    ['前足・手前', '#1677d2'],
    ['前足・奥', '#4fb3e8'],
    ['後ろ足・手前', '#1f9d55'],
    ['後ろ足・奥', '#86c440'],
  ];
  let mode = 'j',
    sel = null,
    brush = BODY,
    gait = Object.keys(GAITS)[0],
    playing = true,
    cur = 0,
    hist = [];
  const val = i => +$(i).value;
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const say = t => ($('msg').textContent = t);

  /* ---- 画面の欄と、歩かせる本体をつなぐ ---- */
  // 本体が読む設定は、いつも画面の欄の今の値。本体が書き換えた足の数としっぽは、欄に映る
  const cfg = {
    get gait() {
      return gait;
    },
    get legs() {
      return val('legs');
    },
    set legs(v) {
      $('legs').value = String(v);
    },
  };
  for (const k of ['tol', 'gap', 'cols', 'stride', 'lift', 'bob', 'tailA', 'boil', 'n', 'size'])
    Object.defineProperty(cfg, k, { get: () => val(k) });
  for (const k of ['cut', 'tail'])
    Object.defineProperty(cfg, k, {
      get: () => $(k).checked,
      set: v => {
        $(k).checked = v;
      },
    });
  const A = makeWalker({ cfg, mk }),
    { ERASE, NONE, drawnLegs } = A;
  const warnEmpty = () => {
    if (A.empty) say('絵が見つかりませんでした。「まわりの背景を消す」を切るか、消し具合を小さくしてください。');
  };
  function setImage(im, w, h) {
    hist = [];
    sel = null;
    $('tailA').value = 0;
    outs();
    A.load(im, w, h);
    warnEmpty();
    rebuild();
  }
  function render() {
    A.render();
    if (!A.parts.length) return;
    cur %= A.frames.length;
    $('step').textContent =
      `Scratchでは、次のコスチュームに進むたびに ${A.stepPx.toFixed(1)} 歩動かすと足がすべりません。保存するスプライトには、この動きのブロックも入っています。`;
    show();
    clearTimeout(render.t);
    render.t = setTimeout(strip, 350);
  }
  let urls = [];
  function strip() {
    urls.forEach(u => URL.revokeObjectURL(u));
    urls = A.frames.map(f => URL.createObjectURL(new Blob([f], { type: 'image/svg+xml' })));
    $('frames').innerHTML = urls.map((u, i) => `<figure><img alt="" src="${u}">${fname(i)}</figure>`).join('');
  }
  const fname = i => gait + '_' + String(i + 1).padStart(2, '0');
  let roll = 0;
  function show() {
    $('show').innerHTML = A.frames[cur] || '';
    if ($('fix').open) $('mini').innerHTML = A.frames[cur] || '';
  }
  let last = 0,
    pulse = 0,
    issue = null,
    drag = null;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function tick(t) {
    if (playing && A.frames.length && t - last > 1000 / val('fps')) {
      last = t;
      cur = (cur + 1) % A.frames.length;
      show();
      const v = $('show').firstChild,
        k = v ? Math.min(v.clientWidth / A.frames.w, v.clientHeight / A.frames.h) : 1;
      roll = (roll - A.stepPx * k) % 8000;
      $('ground').style.backgroundPositionX = roll + 'px';
    }
    if (issue && !drag && mode === 'j' && $('fix').open && !still && t - pulse > 50) {
      pulse = t;
      overlay();
    }
    requestAnimationFrame(tick);
  }
  function rebuild(full = true) {
    A.build(full);
    draw();
    render();
  }

  /* @include ui/editor.js */

  /* @include ui/controls.js */

  /* @include ui/upload.js */

  /* @include ui/samples.js */

  /* @include ui/save.js */

  /* @include ui/start.js */
}
