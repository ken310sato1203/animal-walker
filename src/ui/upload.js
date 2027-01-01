/* ---- アップロード ---- */
function load(f) {
  if (!f) return;
  const u = URL.createObjectURL(f),
    im = new Image();
  say('絵を読み込んでいます…');
  im.onload = () => {
    setImage(im, im.naturalWidth || 400, im.naturalHeight || 300);
    $('name').value = f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'どうぶつ';
    URL.revokeObjectURL(u);
    swatches();
    help();
    if (A.parts.length) say('歩くようになりました。動きがおかしいときは「動きを直す」を押してください。');
  };
  im.onerror = () => {
    URL.revokeObjectURL(u);
    say('この画像は開けませんでした。PNG、JPEG、WebP、GIF、SVGのどれかで試してください。');
  };
  im.src = u;
}
$('file').onchange = e => {
  load(e.target.files[0]);
  e.target.value = '';
};
const top = $('top');
addEventListener('dragover', e => {
  e.preventDefault();
  top.classList.add('drop');
});
addEventListener('dragleave', e => {
  if (!e.relatedTarget) top.classList.remove('drop');
});
addEventListener('drop', e => {
  e.preventDefault();
  top.classList.remove('drop');
  load(e.dataTransfer.files[0]);
});
