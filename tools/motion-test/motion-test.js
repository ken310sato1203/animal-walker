#!/usr/bin/env node
// 見本の動物をすべての歩き方で歩かせ、全コマを調べて、動きのくずれを見つける。
// 自動では実行しない。動きを変えたときに、するかどうかを決めてから使う。
//
//   node tools/motion-test/motion-test.js                  いまのファイルを調べる
//   node tools/motion-test/motion-test.js --out <フォルダ>  くずれた所の画像を置く場所を変える
//   node tools/motion-test/motion-test.js --page <ファイル> 別のHTMLを調べる
//   node tools/motion-test/motion-test.js --all            基準より小さいくずれも、すべて書き出す
//
// 終了コード: 0は合格、1は不合格、2は実行できなかったとき
// 必要なもの: Node.js と Playwright (Chromium)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { isFresh } = require('../build');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = path.join(ROOT, 'dobutsu-walk-maker.html');
const MEASURE = fs.readFileSync(path.join(__dirname, 'measure.js'), 'utf8');
const HOME = 'http://motion.test/';
// WSLには日本語の文字がないことが多いので、あればWindowsのものを画像に使う
const FONT = '/mnt/c/Windows/Fonts/BIZ-UDGothicR.ttc';
const CHECKS = ['足の離れ', '線の切れ端', 'おなかの線のずれ', 'しっぽの形'];

// 合格とする大きさの上限。1は、輪郭の線の太さと同じ大きさ。これを超えたら不合格
// 犬とねこの画像を見て、気になるものと気にならないものの間に決めた
const LIMITS = {
  足が体から離れた: 0,
  つけ根の重なりが足りない: 0,
  足と体の間のすき間: 0,
  奥の足のつけ根の段: 0.7, // 段ができてすき間に見える絵で、0.89以上は気になり、つながったあとの0.67は気にならない
  離れた切れ端: 0,
  輪郭の線が途切れた: 0.5, // 線の太さのうち、欠けた割合。0.58は気になり、0.46は気にならない
  足の枠線からはみ出た: 0.5, // となりの足の線がくっついた絵で、0.53以上は気になるはみ出しがあり、0.37は目立たない
  足の枠線と体の線がずれた: 0.5, // 太ももの線がずれた絵で、0.56以上は段に見え、0.46は段には見えない
  奥の足の線の突起: 0.5, // 後ろ足のつけ根に突起が出た絵で、0.53以上は突起に見え、0.48はつけ根の線が少し太いだけ
  線の途中が切れた: 0.5, // 輪郭の線が途切れた所と同じ基準。かすれて切れて見えた線は1
  胴体の線の突起: 0.3, // 同じ絵で、0.33以上は突起に見え、0.22はおなかの線のゆるいふくらみ
  胴体の線のこぶ: 0.5, // 胸の線が奥の足のつけ根で太い絵で、0.53以上はこぶに見え、直したあとの0.47は線が少し太いだけ
  胴体の線の端が飛び出した: 0.5, // おしりの線の端が足の外へ出た絵で、0.54以上は飛び出しに見え、0.46は足の曲がり角に見える
  // 次の2つは、犬とねこに目立つものがなかったので、見た目では確かめていない
  おなかの線が途切れた: 0.3,
  おなかの線の段: 0.5,
  足の線がおなかの線の上に出た: 0.65, // 0.75は気になり、0.54は気にならない
  しっぽの形がくずれた: 0.5, // もとの絵から伸び縮みした割合。1.35の絵は見て分かるくずれで、犬とねこは0.31まで
};

function parseArgs(argv) {
  const o = { page: PAGE, out: path.join(os.tmpdir(), 'motion-test'), all: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--all') o.all = true;
    else if (argv[i] === '--page' || argv[i] === '--out') {
      const key = argv[i].slice(2);
      if (!argv[++i]) throw new Error(`--${key} のあとに、場所を書いてください`);
      o[key] = path.resolve(argv[i]);
    } else throw new Error('分からない指定です: ' + argv[i]);
  }
  return o;
}

// ページを開き、歩かせる本体を window.walker で使えるようにする
async function openPage(browser, html) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const body = html.replace('</script>', () =>
    ';{const make=makeWalker;makeWalker=Object.assign(o=>window.walker=make(o),make);}</script>');
  await page.route('**', r => (r.request().url() === HOME ? r.fulfill({ contentType: 'text/html', body }) : r.abort()));
  await page.goto(HOME, { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: MEASURE });
  if (errors.length) throw new Error(errors.join(' / '));
  return page;
}

// これから取り込む絵を、左右反転してから渡すようにする。向きによって判定が変わっていないかを調べるため
function flipPictures() {
  const load = walker.load;
  walker.load = (image, w, h, ...rest) => {
    const c = document.createElement('canvas');
    c.width = image.width || w;
    c.height = image.height || h;
    const g = c.getContext('2d');
    g.translate(c.width, 0);
    g.scale(-1, 1);
    g.drawImage(image, 0, 0, c.width, c.height);
    return load(c, w, h, ...rest);
  };
}

// 1つの見本を1つの歩き方で歩かせ、{ 名前, コマごとのSVG, 見つかったくずれ } を返す
async function examine(browser, html, { animal, index, flip, gait, gaitId }) {
  const page = await openPage(browser, html);
  try {
    if (flip) await page.evaluate(flipPictures);
    const r = await page.evaluate(([index, gaitId]) => {
      document.querySelectorAll('.sm')[index].click();
      document.querySelector(`#gaits [data-g="${gaitId}"]`).click();
      const size = document.getElementById('size');
      size.value = size.max; // 細かい所まで見えるように、いちばん大きくする
      walker.render();
      return {
        frames: [...walker.frames],
        found: walker.frames.flatMap((svg, i) => measureFrame(walker, svg).map(f => ({ ...f, frame: i + 1 }))),
      };
    }, [index, gaitId]);
    if (!r.frames.length) throw new Error('コマがありません');
    return { animal, gait, ...r };
  } catch (e) {
    throw new Error(`${animal}・${gait}: ${e.message}`);
  } finally {
    await page.close();
  }
}

// 見本と、絵の向きと、歩き方の組み合わせ。見本と歩き方はページのボタンから読むので、足せば自動で対象になる
async function listJobs(browser, html) {
  const page = await openPage(browser, html);
  const { animals, gaits } = await page.evaluate(() => ({
    animals: [...document.querySelectorAll('.sm')].map(b => b.textContent),
    gaits: [...document.querySelectorAll('#gaits [data-g]')].map(b => ({ gait: b.textContent, gaitId: b.dataset.g })),
  }));
  await page.close();
  if (!animals.length || !gaits.length) throw new Error('見本か歩き方が見つかりません');
  return animals.flatMap((name, index) =>
    [false, true].flatMap(flip => gaits.map(gait => ({ animal: name + (flip ? '（左右反転）' : ''), index, flip, ...gait }))));
}

async function examineAll(browser, html) {
  const jobs = await listJobs(browser, html),
    results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    for (let i; (i = next++) < jobs.length; ) results[i] = await examine(browser, html, jobs[i]);
  };
  await Promise.all(Array.from({ length: Math.min(jobs.length, Math.max(2, os.cpus().length >> 1)) }, worker));
  return results;
}

const isBad = f => {
  if (!(f.what in LIMITS)) throw new Error('基準がありません: ' + f.what);
  return f.size > LIMITS[f.what];
};

// 同じ種類のくずれを1件にまとめ、いちばん大きいコマを代表にする
function summarize(results, all) {
  return results.flatMap(({ animal, gait, frames, found }) => {
    const kinds = new Map();
    for (const f of found.filter(f => all || isBad(f))) kinds.set(f.what, [...(kinds.get(f.what) || []), f]);
    return [...kinds.values()].map(list => {
      const worst = list.reduce((a, b) => (b.size > a.size ? b : a));
      return {
        ...worst,
        animal,
        gait,
        svg: frames[worst.frame - 1],
        inFrames: [...new Set(list.map(f => f.frame))],
        bad: isBad(worst),
      };
    });
  });
}

// くずれた所を、全体と拡大の2枚で見せる画像
async function drawPicture(browser, items, file) {
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 }, deviceScaleFactor: 2 });
  const card = (f, i) => {
    const [, w, h] = f.svg.match(/width="(\d+)" height="(\d+)"/).map(Number),
      inner = f.svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');
    const view = (x, y, vw, vh, r) =>
      `<svg viewBox="${x} ${y} ${vw} ${vh}">${inner}<circle cx="${f.x}" cy="${f.y}" r="${r}" fill="none" stroke="#e0002d" stroke-width="${vw / 110}"/></svg>`;
    return `<div class="card"><p><b>${i + 1}</b> ${f.animal}・${f.gait}・${f.frame}コマ目<br>${f.what}（${f.size}）</p><div>${view(0, 0, w, h, 22)}${view(f.x - 32, f.y - 32, 64, 64, 15)}</div></div>`;
  };
  if (fs.existsSync(FONT)) await page.route(HOME + 'font', r => r.fulfill({ path: FONT, headers: { 'access-control-allow-origin': '*' } }));
  await page.setContent(`<style>
    @font-face{font-family:label;src:url(${HOME}font)}
    body{margin:0;padding:16px;background:#fff;font:16px/1.5 label,"Noto Sans CJK JP","Yu Gothic",Meiryo,sans-serif;display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
    .card{border:1px solid #bbb;border-radius:8px;padding:10px}p{margin:0 0 8px}b{font-size:22px;color:#e0002d}
    .card div{display:grid;grid-template-columns:1fr 1fr;gap:8px}svg{width:100%;height:260px;background:#cfeaf5}
  </style>${items.map(card).join('')}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, fullPage: true });
  await page.close();
}

function report(results, items) {
  for (const { animal, gait, frames } of results) {
    console.log(`\n${animal}・${gait}（${frames.length}コマ）`);
    for (const check of CHECKS) {
      const mine = items.filter(f => f.animal === animal && f.gait === gait && f.check === check);
      console.log(`  ${mine.some(f => f.bad) ? '✗' : '✓'} ${check}`);
      for (const f of mine)
        console.log(`      ${items.indexOf(f) + 1}: ${f.what}。${f.inFrames.join('、')}コマ目（最大 ${f.size}、${f.frame}コマ目。基準 ${LIMITS[f.what]}）`);
    }
  }
}

async function main() {
  const { page, out, all } = parseArgs(process.argv.slice(2));
  if (page === PAGE && !isFresh())
    throw new Error('dobutsu-walk-maker.html が src とちがいます。先に node tools/build.js を実行してください');
  const html = fs.readFileSync(page, 'utf8');
  const browser = await chromium.launch();
  try {
    const results = await examineAll(browser, html),
      items = summarize(results, all),
      bad = items.filter(f => f.bad).length;
    report(results, items);
    const file = path.join(out, 'motion-test.png');
    fs.rmSync(file, { force: true });
    if (items.length) {
      fs.mkdirSync(out, { recursive: true });
      await drawPicture(browser, items, file);
      console.log('\n画像: ' + file);
    }
    console.log(bad ? `\n不合格が${bad}件あります。` : '\nすべて合格です。');
    process.exitCode = bad ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().catch(e => {
  console.error(e.message);
  process.exitCode = 2;
});
