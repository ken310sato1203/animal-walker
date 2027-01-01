/* ---- 書き出し：MD5・ZIP・sprite3 ---- */
const enc = new TextEncoder();
function md5(b) {
  const K = [...Array(64)].map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0),
    R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21],
    n = b.length,
    m = new Uint8Array((((n + 8) >> 6) + 1) * 64);
  m.set(b);
  m[n] = 128;
  const v = new DataView(m.buffer);
  v.setUint32(m.length - 8, n * 8, true);
  let h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let o = 0; o < m.length; o += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      let f = r === 0 ? (b & c) | (~b & d) : r === 1 ? (d & b) | (~d & c) : r === 2 ? b ^ c ^ d : c ^ (b | ~d),
        g = r === 0 ? i : r === 1 ? (5 * i + 1) % 16 : r === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      f = (f + a + K[i] + v.getInt32(o + g * 4, true)) | 0;
      a = d;
      d = c;
      c = b;
      const s = R[r * 4 + (i % 4)];
      b = (b + ((f << s) | (f >>> (32 - s)))) | 0;
    }
    h = [(h[0] + a) | 0, (h[1] + b) | 0, (h[2] + c) | 0, (h[3] + d) | 0];
  }
  const o = new DataView(new ArrayBuffer(16));
  h.forEach((x, i) => o.setInt32(i * 4, x, true));
  return [...new Uint8Array(o.buffer)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const CT = [...Array(256)].map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function zip(files) {
  const out = [],
    cen = [];
  let off = 0;
  for (const [name, data] of files) {
    let c = ~0;
    for (const x of data) c = CT[(c ^ x) & 255] ^ (c >>> 8);
    c = ~c >>> 0;
    const nm = enc.encode(name);
    const head = z => {
      const v = new DataView(new ArrayBuffer(z ? 46 : 30));
      let p = 0;
      const w = (x, s) => {
        s === 4 ? v.setUint32(p, x, true) : v.setUint16(p, x, true);
        p += s;
      };
      w(z ? 0x02014b50 : 0x04034b50, 4);
      if (z) w(20, 2);
      w(20, 2);
      w(0x800, 2);
      w(0, 2);
      w(0, 2);
      w(0x5c21, 2);
      w(c, 4);
      w(data.length, 4);
      w(data.length, 4);
      w(nm.length, 2);
      w(0, 2);
      if (z) {
        w(0, 2);
        w(0, 2);
        w(0, 2);
        w(0, 4);
        w(off, 4);
      }
      return new Uint8Array(v.buffer);
    };
    cen.push(head(1), nm);
    out.push(head(0), nm, data);
    off += 30 + nm.length + data.length;
  }
  const cs = cen.reduce((s, a) => s + a.length, 0),
    e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cs, true);
  e.setUint32(16, off, true);
  return new Blob([...out, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
function sprite() {
  const files = A.frames.map(f => enc.encode(f)),
    ids = files.map(md5),
    B = (opcode, next, parent, inputs = {}, x = {}) => ({
      opcode,
      next,
      parent,
      inputs,
      fields: {},
      shadow: false,
      topLevel: false,
      ...x,
    });
  const blocks = {
    a: B('event_whenflagclicked', 'b', null, {}, { topLevel: true, x: 40, y: 40 }),
    b: B('control_forever', null, 'a', { SUBSTACK: [2, 'c'] }),
    c: B('motion_movesteps', 'd', 'b', { STEPS: [1, [4, A.stepPx.toFixed(1)]] }),
    d: B('looks_nextcostume', 'e', 'c'),
    e: B('control_wait', 'f', 'd', { DURATION: [1, [5, (1 / val('fps')).toFixed(2)]] }),
    f: B('motion_ifonedgebounce', null, 'e'),
  };
  const js = {
    isStage: false,
    name: $('name').value.trim() || 'どうぶつ',
    variables: {},
    lists: {},
    broadcasts: {},
    blocks,
    comments: {},
    currentCostume: 0,
    costumes: ids.map((id, i) => ({
      name: fname(i),
      bitmapResolution: 1,
      dataFormat: 'svg',
      assetId: id,
      md5ext: id + '.svg',
      rotationCenterX: A.frames.w / 2,
      rotationCenterY: A.frames.h / 2,
    })),
    sounds: [],
    volume: 100,
    visible: true,
    x: 0,
    y: 0,
    size: 100,
    direction: 90,
    draggable: false,
    rotationStyle: 'left-right',
  };
  const uniq = new Map(ids.map((id, i) => [id + '.svg', files[i]]));
  // 「ファイル」メニューからプロジェクトとして開いても読めるよう、作品データも同梱する
  const bd = enc.encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="#ffffff"/></svg>',
    ),
    bid = md5(bd);
  const stage = {
    isStage: true,
    name: 'Stage',
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    currentCostume: 0,
    costumes: [
      {
        name: '背景1',
        dataFormat: 'svg',
        assetId: bid,
        md5ext: bid + '.svg',
        rotationCenterX: 240,
        rotationCenterY: 180,
      },
    ],
    sounds: [],
    volume: 100,
    layerOrder: 0,
    tempo: 60,
    videoTransparency: 50,
    videoState: 'on',
    textToSpeechLanguage: null,
  };
  const proj = {
    targets: [stage, { ...js, layerOrder: 1 }],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0', vm: '0.2.0', agent: '' },
  };
  return zip([
    ['sprite.json', enc.encode(JSON.stringify(js))],
    ['project.json', enc.encode(JSON.stringify(proj))],
    ...uniq,
    [bid + '.svg', bd],
  ]);
}
const tell = t => ($('saveMsg').textContent = t),
  safe = () => ($('name').value.trim() || 'animal').replace(/[^\p{L}\p{N}_-]+/gu, '_');
let dl = null;
const hosted = !!window.claude?.use;
if (hosted) {
  $('spr').disabled = $('svgs').disabled = true;
  tell('保存の準備をしています…');
  window.claude
    .use('downloads')
    .then(d => {
      dl = d;
      if (d) {
        $('spr').disabled = $('svgs').disabled = false;
        tell('');
      } else tell('この画面では保存できません。Claudeにサインインして開いてください。');
    })
    .catch(() => tell('この画面では保存できません。'));
}
async function save(name, blob, done) {
  if (!A.frames.length) return tell('先に絵を読み込んでください。');
  if (!hosted) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 9e3);
    return tell(done);
  }
  try {
    await dl.save({ filename: name, data: blob });
    tell(done);
  } catch (e) {
    tell(
      e?.code === 'declined'
        ? '保存を取りやめました。'
        : e?.code === 'rate_limited'
          ? '少し待ってから、もう一度押してください。'
          : '保存できませんでした。別のブラウザやパソコンで開いて試してください。',
    );
  }
}
$('spr').onclick = () =>
  A.frames.length &&
  save(
    safe() + (hosted ? '.sprite3.zip' : '.sprite3'),
    sprite(),
    hosted
      ? 'このままではScratchで開けません。ファイル名の最後の「.zip」を消し、「〜.sprite3」にしてから、右下のネコのボタンの「スプライトをアップロード」で開きます。ZIPは展開しないでください。Windowsで「.zip」が見えないときは、エクスプローラーの「表示」で「ファイル名拡張子」をオンにします。'
      : 'Scratchの右下にあるネコのボタンの「スプライトをアップロード」で開きます。',
  );
$('svgs').onclick = () =>
  save(
    safe() + '_svg.zip',
    zip(A.frames.map((f, i) => [fname(i) + '.svg', enc.encode(f)])),
    'ZIPを展開し、Scratchの「コスチュームをアップロード」で全部のSVGを選びます。',
  );
