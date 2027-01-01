/* どうぶつを歩かせる本体。絵と設定 (cfg) から、全コマのSVGを作る。
   画面の部品には触らないので、画面がなくても動かせる。mk は (幅,高さ) を受け取ってキャンバスを返す関数。

     const w=makeWalker({cfg:makeWalker.defaults(),mk});
     w.load(絵,幅,高さ);w.build();w.render();   // w.frames に全コマのSVGが入る

   cfg の legs（描いてある足の数）と tail（しっぽを動かすか）は、load と autoJoints が判定した結果に書き換わる。 */
function makeWalker({ cfg, mk }) {
  /* @include walker/rules.js */

  /* ---- 絵と判定の結果 ---- W×H の配列は、画素ごとの値 */
  let W = 0,
    H = 0,
    picture, // 取り込んだ絵のキャンバス
    src, // 取り込んだ絵の色 (RGBA)
    mask, // 動物がいる所は1、背景は0
    lab, // どのパーツか
    ov, // 手でぬり分けたパーツ。ぬっていない所は NONE
    colorAt, // palette の何番目の色か
    palette = [],
    // 関節の位置。neck、head、tail（しっぽのつけ根）、tip（しっぽの先）と、足の番号ごとの
    // { h: つけ根, k: ひざ, f: 足首, w: 太さの半分, cy: おなかの線の高さ }
    J = {},
    parts = [],
    frames = [],
    box,
    stepPx = 0,
    empty = false;

  /* @include walker/pixels.js */

  /* @include walker/picture.js */

  /* @include walker/joints.js */

  /* @include walker/segment.js */

  /* @include walker/colors.js */

  /* @include walker/shapes.js */

  /* @include walker/walk.js */

  // 設定や直した内容に合わせて、色分けとパーツを作り直す
  function build(colors = true) {
    if (colors) quantize();
    segment();
    buildParts();
  }

  return {
    ERASE,
    NONE,
    load,
    restore,
    remask,
    autoJoints,
    build,
    render,
    drawnLegs,
    get W() {
      return W;
    },
    get H() {
      return H;
    },
    get picture() {
      return picture;
    },
    get src() {
      return src;
    },
    get mask() {
      return mask;
    },
    get lab() {
      return lab;
    },
    get J() {
      return J;
    },
    set J(v) {
      J = v;
    },
    get ov() {
      return ov;
    },
    set ov(v) {
      ov = v;
    },
    get parts() {
      return parts;
    },
    get frames() {
      return frames;
    },
    get stepPx() {
      return stepPx;
    },
    get empty() {
      return empty;
    }, // 絵が見つからなかったか
  };
}
makeWalker.PART = { BODY: 0, HEAD: 1, TAIL: 2, FRONT_NEAR: 3, FRONT_FAR: 4, HIND_NEAR: 5, HIND_FAR: 6 };
/* @include walker/gaits.js */
makeWalker.GAITS = listGaits(makeWalker.PART);
makeWalker.defaults = () => {
  const [gait, { start }] = Object.entries(makeWalker.GAITS)[0];
  return {
    cut: true,
    tol: 38,
    gap: 2,
    cols: 10,
    legs: 4,
    tail: true,
    gait,
    stride: start.stride,
    lift: start.lift,
    bob: 100,
    tailA: 0,
    boil: 8,
    n: 8,
    size: 200,
  };
};
