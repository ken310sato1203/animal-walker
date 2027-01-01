#!/usr/bin/env node
// 整理の前後で、書き出すSVGが1文字も変わっていないかを比べる。
// 動きが自然かどうかを見るものではない。
//
//   node tools/compare-svg/compare-svg.js                  main と、いまのファイルを比べる
//   node tools/compare-svg/compare-svg.js --base <ref>     比べる相手(ブランチやコミット)を変える
//   node tools/compare-svg/compare-svg.js 絵.png 絵2.jpg    手元の絵でも比べる
//
// 必要なもの: Node.js と Playwright (Chromium)
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const { isFresh } = require('../build');

const ROOT = path.resolve(__dirname, '../..');
const PAGE = 'dobutsu-walk-maker.html';
const FOUR_LEGS = path.join(__dirname, 'four-legs.svg');

// 画面の操作。描いてある足の数や消し具合など、歩き方以外の分かれ道も通す
const change = (page, id, value) => page.evaluate(([id, value]) => {
  const el = document.getElementById(id);
  if (typeof value === 'boolean') el.checked = value; else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, [id, value]);
const click = (page, selector) => page.evaluate(s => document.querySelector(s).click(), selector);
// 編集画面の上をなぞる。位置は、画面の幅と高さに対する割合 (0〜1) で書く
const openEditor = (page, mode) => page.evaluate(mode => {
  document.getElementById('fix').open = true;
  document.querySelector(mode).click();
  const cv = document.getElementById('cv');
  cv.setPointerCapture = () => {};
  window.pen = (type, x, y) => {
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + r.width * x, clientY: r.top + r.height * y }));
  };
}, mode);
const paint = async (page, color, from, to) => {
  await openEditor(page, '#mP');
  await click(page, `#sws [data-k="${color}"]`);
  await page.evaluate(([from, to]) => { pen('pointerdown', ...from); pen('pointermove', ...to); pen('pointerup', ...to); }, [from, to]);
};
// 下の左から順に押していき、最初に見つかった関節を少し動かす
const moveJoint = async page => {
  await openEditor(page, '#mJ');
  await page.evaluate(() => {
    for (let y = .95; y > 0; y -= .05) for (let x = .05; x < 1; x += .05) {
      pen('pointerdown', x, y);
      if (document.getElementById('help').textContent.startsWith('選択中')) {
        pen('pointermove', x + .03, y - .03);
        return pen('pointerup', x + .03, y - .03);
      }
    }
    throw new Error('関節が見つかりません');
  });
};
const EDITS = [
  ['足の数を切り替える', async page => change(page, 'legs', await page.inputValue('#legs') === '2' ? '4' : '2')],
  ['しっぽの動きを切り替える', async page => change(page, 'tail', !await page.isChecked('#tail'))],
  ['自動でやり直す', page => click(page, '#auto')],
  ['元に戻す', page => click(page, '#undo')],
  ['足をぬり直す', page => paint(page, 3, [.45, .5], [.55, .7])],
  ['一部を消す', page => paint(page, 9, [.3, .5], [.5, .55])],
  ['関節を動かす', moveJoint],
  ['色の数を5にする', page => change(page, 'cols', 5)],
  ['背景を消さない', page => change(page, 'cut', false)],
];

function parseArgs(argv) {
  let base = 'origin/main';
  const images = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') {
      base = argv[++i];
      if (!base) throw new Error('--base のあとに、比べる相手を書いてください');
    } else images.push(path.resolve(argv[i]));
  }
  for (const f of images) if (!fs.existsSync(f)) throw new Error('絵が見つかりません: ' + f);
  return { base, images };
}

// 操作のあと、書き出し欄が新しい絵に入れ替わるのを待って、全コマのSVGを読む
async function framesAfter(page, action) {
  const before = await page.evaluate(() => document.querySelector('#frames img')?.src || '');
  await action();
  await page.waitForFunction(b => {
    const img = document.querySelector('#frames img');
    return img && img.src && img.src !== b;
  }, before, { timeout: 15000 });
  return page.evaluate(() => Promise.all(
    [...document.querySelectorAll('#frames img')].map(img => fetch(img.src).then(r => r.text()))));
}

// 比べる絵の一覧: [名前, ページで開く操作]
async function listPictures(browser, file, images) {
  const page = await browser.newPage();
  await page.route(/^https?:/, r => r.abort());
  await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
  const samples = await page.$$eval('.sm', bs => bs.map(b => [b.textContent, b.dataset.s]));
  await page.close();
  const right = fs.readFileSync(FOUR_LEGS, 'utf8');
  const left = right.replace('<g ', '<g transform="matrix(-1 0 0 1 470 0)" ').replace('cx="376"', 'cx="94"');
  const svg = (name, text) => ({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(text) });
  return [
    ...samples.map(([name, id]) => ['見本の' + name, page => click(page, `.sm[data-s="${id}"]`)]),
    ['4本足・右向き', page => page.setInputFiles('#file', svg('right.svg', right))],
    ['4本足・左向き', page => page.setInputFiles('#file', svg('left.svg', left))],
    ...images.map(f => [path.basename(f), page => page.setInputFiles('#file', f)]),
  ];
}

// 1つの絵について、{ 場面の名前: [コマごとのSVG] } を返す
async function capture(browser, file, [name, open]) {
  // 再生を止め、待ち時間を縮めて速くする。書き出す絵には関係しない
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, t) => wait(f, Math.min(t || 0, 10)); });
  const errors = [], result = {};
  let scene = '開く';
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, r => r.abort()); // フォントは結果に関係しないので読まない
  try {
    await page.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#frames img', { state: 'attached' });
    await framesAfter(page, () => open(page));
    const gaits = await page.$$eval('#gaits [data-g]', bs => bs.map(b => [b.dataset.g, b.textContent]));
    if (!gaits.length) throw new Error('歩き方が見つかりません');
    for (const [gait, label] of gaits)
      result[`${name}・${label}`] = await framesAfter(page, () => click(page, `#gaits [data-g="${gait}"]`));
    for (const [label, edit] of EDITS) {
      scene = label;
      result[`${name}・${label}`] = await framesAfter(page, () => edit(page));
    }
  } catch (e) { errors.push(`${scene}: ${e.message}`); }
  await page.close();
  if (errors.length) throw new Error(`${name}: ${errors.join(' / ')}`);
  return result;
}

// 絵ごとに別のページで、CPUの数まで同時に調べる
async function captureAll(browser, files, images) {
  const results = files.map(() => ({})), jobs = [];
  for (const [i, file] of files.entries())
    for (const picture of await listPictures(browser, file, images)) jobs.push([i, file, picture]);
  const worker = async () => {
    for (let job; (job = jobs.shift());) Object.assign(results[job[0]], await capture(browser, job[1], job[2]));
  };
  await Promise.all(Array.from({ length: Math.max(2, os.cpus().length) }, worker));
  return results;
}

function report(before, after) {
  let bad = 0;
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[name], b = after[name];
    let note = '';
    if (!a || !b) note = a ? '整理のあとにない' : '整理の前にない';
    else if (a.length !== b.length) note = `コマ数がちがう (${a.length} → ${b.length})`;
    else {
      const diff = a.flatMap((svg, i) => svg === b[i] ? [] : [i + 1]);
      if (diff.length) note = diff.join('、') + 'コマ目がちがう';
    }
    if (note) bad++;
    console.log(`${note ? '✗' : '✓'} ${name}${note ? ': ' + note : ''}`);
  }
  return bad;
}

async function main() {
  const { base, images } = parseArgs(process.argv.slice(2));
  if (!isFresh()) throw new Error(`${PAGE} が src とちがいます。先に node tools/build.js を実行してください`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-svg-'));
  const old = path.join(dir, 'before.html');
  let browser;
  try {
    fs.writeFileSync(old, execFileSync('git', ['show', `${base}:${PAGE}`], { cwd: ROOT, maxBuffer: 1 << 26 }));
    browser = await chromium.launch();
    const [before, after] = await captureAll(browser, [old, path.join(ROOT, PAGE)], images);
    const bad = report(before, after);
    console.log(bad ? `\n${bad}件がちがいます。` : `\n${Object.keys(after).length}件すべて同じです。`);
    process.exitCode = bad ? 1 : 0;
  } finally {
    await browser?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e.message); process.exitCode = 2; });
