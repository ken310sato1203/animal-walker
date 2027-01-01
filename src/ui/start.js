/* ---- 起動 ---- */
const KEEP = ['stride', 'lift', 'bob', 'tailA', 'boil', 'n', 'fps', 'size', 'name', 'tol', 'gap', 'cols'];
function start(s) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) setPlay(false);
  chips();
  setGait(gait);
  sample(0);
  if (s && s.img) {
    const im = new Image();
    im.onload = () => {
      try {
        KEEP.forEach(k => {
          if (s.v[k] != null) $(k).value = s.v[k];
        });
        $('cut').checked = s.cut;
        setGait(s.gait, 1);
        $('fix').open = !!s.fix;
        $('legs').value = s.legs;
        $('tail').checked = s.tail;
        hist = [];
        A.restore(im, s.J, unrle(s.ov, im.width * im.height));
        swatches();
        outs();
        rebuild();
      } catch {
        sample(0);
      }
    };
    im.src = s.img;
  }
  requestAnimationFrame(tick);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({
  img: A.picture.toDataURL(),
  J: A.J,
  ov: rle(A.ov),
  legs: $('legs').value,
  tail: $('tail').checked,
  cut: $('cut').checked,
  gait,
  fix: $('fix').open,
  v: Object.fromEntries(KEEP.map(k => [k, $(k).value])),
}));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
