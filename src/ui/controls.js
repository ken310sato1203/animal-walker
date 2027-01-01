/* ---- 設定の欄とボタン ---- */
const UNIT = { stride: '%', lift: '%', bob: '%', tailA: '°', n: 'コマ', size: 'px', bs: 'px' };
const outs = () =>
  document.querySelectorAll('.f').forEach(f => {
    const i = f.querySelector('input');
    f.querySelector('output').textContent =
      i.id === 'boil' ? (i.value / 10).toFixed(1) : i.value + (UNIT[i.id] || '');
  });
document.addEventListener('input', e => {
  if (e.target.type === 'range') outs();
  if (['stride', 'lift', 'bob', 'tailA', 'boil', 'n', 'size'].includes(e.target.id)) render();
});
const setGait = (g, keep) => {
  gait = g;
  document.querySelectorAll('#gaits button').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === g));
  if (!keep) {
    $('stride').value = { walk: 65, trot: 80, run: 92 }[g];
    $('lift').value = { walk: 20, trot: 26, run: 28 }[g];
    $('fps').value = { walk: 10, trot: 12, run: 14 }[g];
  }
  outs();
};
$('gaits').onclick = e => {
  const b = e.target.closest('button');
  if (b) {
    setGait(b.dataset.g);
    render();
  }
};
const setPlay = v => {
  playing = v;
  $('play').textContent = $('play2').textContent = v ? '止める' : '動かす';
};
$('play').onclick = $('play2').onclick = () => setPlay(!playing);
$('nextf').onclick = () => {
  setPlay(false);
  if (A.frames.length) {
    cur = (cur + 1) % A.frames.length;
    show();
  }
};
