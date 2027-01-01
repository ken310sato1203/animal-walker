/* ---- 歩き方の一覧 ----
   歩き方を足すときは、ここに1件加える。ボタンは、この順に並び、最初のものが選ばれた状態で始まる。
   名前（walk など）は、保存するコスチュームの名前にも使うので、半角の英字にする

     label: ボタンに出す名前
     start: 選んだときに入れる、画面の欄の値（stride: 歩幅　lift: 足の上がり　fps: 1秒のコマ数）
     firm: ひざを曲げる代わりに、足を縮める度合い
     duty: 足が地面についている割合
     off: 足ごとの動き始めのずれ（1で、全部の足がひとめぐりする分）
     bob: 体の上下　fr: ひとめぐりのあいだに体が上下する回数
     pitch: 体の傾き　nod: 頭の振り */
function listGaits({ FRONT_NEAR, FRONT_FAR, HIND_NEAR, HIND_FAR }) {
  return {
    walk: {
      label: '歩く',
      start: { stride: 65, lift: 20, fps: 10 },
      firm: 0.4,
      duty: 0.65,
      off: { [HIND_NEAR]: 0, [FRONT_NEAR]: 0.75, [HIND_FAR]: 0.5, [FRONT_FAR]: 0.25 },
      bob: 0.025,
      fr: 2,
      pitch: 0.012,
      nod: 0.05,
    },
    trot: {
      label: '小走り',
      start: { stride: 80, lift: 26, fps: 12 },
      firm: 0.35,
      duty: 0.5,
      off: { [HIND_NEAR]: 0, [FRONT_FAR]: 0, [HIND_FAR]: 0.5, [FRONT_NEAR]: 0.5 },
      bob: 0.06,
      fr: 2,
      pitch: 0,
      nod: 0.03,
    },
    run: {
      label: '走る',
      start: { stride: 92, lift: 28, fps: 14 },
      firm: 0.7,
      duty: 0.36,
      off: { [HIND_NEAR]: 0, [HIND_FAR]: 0.1, [FRONT_NEAR]: 0.5, [FRONT_FAR]: 0.6 },
      bob: 0.08,
      fr: 1,
      pitch: 0.06,
      nod: 0.06,
    },
  };
}
