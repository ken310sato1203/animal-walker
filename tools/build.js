#!/usr/bin/env node
// src の中のファイルをまとめて、配る1つのHTML (dobutsu-walk-maker.html) を作る。
//
//   node tools/build.js           作り直す
//   node tools/build.js --check   作り直したものと同じかだけを調べる（ちがえば終了コード1）
//
// 「/* @include ファイル */」だけの行を、src の中のそのファイルの中身に置きかえる。
// 中身は、その行と同じ深さまで字下げする。必要なもの: Node.js だけ
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dobutsu-walk-maker.html');
const NOTE = '<!-- このファイルは src から自動で作られます。直すときは src を直して node tools/build.js を実行してください -->\n';

function read(name, parents = []) {
  if (parents.includes(name)) throw new Error(`読み込みがめぐっています: ${[...parents, name].join(' → ')}`);
  const text = fs.readFileSync(path.join(ROOT, 'src', name), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
  return text.replace(/^( *)\/\* @include (\S+) \*\/$/gm, (_, indent, child) =>
    read(child, [...parents, name]).replace(/^(?=.)/gm, indent));
}
const build = () => read('page.html').replace('<!DOCTYPE html>\n', () => '<!DOCTYPE html>\n' + NOTE) + '\n';
const isFresh = () => fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') === build();

module.exports = { isFresh };
if (require.main === module) {
  if (!process.argv.includes('--check')) {
    fs.writeFileSync(OUT, build());
    console.log('dobutsu-walk-maker.html を作りました。');
  } else if (isFresh()) console.log('dobutsu-walk-maker.html は src と同じです。');
  else {
    console.error('dobutsu-walk-maker.html が src とちがいます。node tools/build.js を実行してください。');
    process.exitCode = 1;
  }
}
