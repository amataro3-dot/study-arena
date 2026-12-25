// 書き順データを作る道具(KanjiVG → data/*.js)。
// 使い方: node tools/build-strokes.mjs <KanjiVG の kanji フォルダ> <学年別漢字の json>
//   (理科・社会の答えに漢字を足したとき: node tools/build-strokes.mjs <kanjiフォルダ> x → data/kanjix.js だけを作り直す)
//   学年別漢字の json は {"1":"一右雨…","2":"…",…,"6":"…"}(学年別漢字配当表。2020年度から)
// 作るもの:
//   data/base.js    … ひらがな・カタカナ・ー・数字・英字(読み取りの候補)
//   data/kanji1.js〜kanji6.js … 学年ごとの漢字(書き取りの判定・お手本・書き順のアニメ)
//   data/kanji7.js … 中学で習う漢字(grades.json に "7" があるとき。ダブルス・4人でチャレンジの大人向けで使う)
// 1字は「線の配列」。線は [x0,y0,x1,y1,…](0〜109 のマス。KanjiVG と同じ大きさ)。書き順の順に並ぶ。
// KanjiVG(https://kanjivg.tagaini.net/)は Ulrich Apel さんの作品で、CC BY-SA 3.0。
// このデータも同じライセンス(data/LICENSE-KANJIVG.txt)。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [dir, gradesFile] = process.argv.slice(2);
if (!dir || !gradesFile) { console.error('使い方: node tools/build-strokes.mjs <kanjiフォルダ> <grades.json>'); process.exit(1); }
const grades = gradesFile === 'x' ? null : JSON.parse(readFileSync(gradesFile, 'utf8'));

/* SVG の path の d を、点の列(1本の線)にする。曲線は細かく区切る */
function pathPoints(d) {
  const tok = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  const pts = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx2 = null, cy2 = null;
  const num = () => parseFloat(tok[i++]);
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    const n = Math.max(4, Math.ceil(Math.hypot(x3 - x, y3 - y) / 3));
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]);
    }
    cx2 = x2; cy2 = y2; x = x3; y = y3;
  };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'M') { x = num() + ox; y = num() + oy; sx = x; sy = y; pts.push([x, y]); cmd = rel ? 'l' : 'L'; cx2 = null; }
    else if (C === 'L') { x = num() + ox; y = num() + oy; pts.push([x, y]); cx2 = null; }
    else if (C === 'H') { x = num() + ox; pts.push([x, y]); cx2 = null; }
    else if (C === 'V') { y = num() + oy; pts.push([x, y]); cx2 = null; }
    else if (C === 'C') { const a = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy]; cubic(...a); }
    else if (C === 'S') { const x1 = cx2 == null ? x : 2 * x - cx2, y1 = cy2 == null ? y : 2 * y - cy2; const a = [num() + ox, num() + oy, num() + ox, num() + oy]; cubic(x1, y1, ...a); }
    else if (C === 'Z') { x = sx; y = sy; pts.push([x, y]); }
    else throw new Error('知らない命令 ' + cmd);
  }
  return pts;
}
/* 線を少なくする(形が 0.7 マス以上ずれない範囲で点を間引く) */
function rdp(p, eps) {
  if (p.length < 3) return p;
  const [ax, ay] = p[0], [bx, by] = p[p.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
  let m = 0, mi = 0;
  /* はじめと終わりが同じ点(丸い線)なら、はじめの点からの近さで見る */
  const closed = Math.hypot(bx - ax, by - ay) < 1e-6;
  for (let k = 1; k < p.length - 1; k++) { const dd = closed ? Math.hypot(p[k][0] - ax, p[k][1] - ay) : Math.abs((bx - ax) * (ay - p[k][1]) - (ax - p[k][0]) * (by - ay)) / L; if (dd > m) { m = dd; mi = k; } }
  if (m <= eps) return [p[0], p[p.length - 1]];
  return rdp(p.slice(0, mi + 1), eps).slice(0, -1).concat(rdp(p.slice(mi), eps));
}
function strokesOf(ch) {
  const f = join(dir, ch.codePointAt(0).toString(16).padStart(5, '0') + '.svg');
  const svg = readFileSync(f, 'utf8');
  /* 書き順は id の -s1, -s2 … の順 */
  const list = [...svg.matchAll(/<path[^>]*id="kvg:[0-9a-f]+-s(\d+)"[^>]*\sd="([^"]+)"/g)].map(m => [+m[1], m[2]]);
  list.sort((a, b) => a[0] - b[0]);
  if (!list.length) throw new Error('線がない ' + ch);
  return list.map(([, d]) => rdp(pathPoints(d), .7).flatMap(([x, y]) => [Math.round(x), Math.round(y)]));
}
function writeData(name, chars, comment, opt = '') {
  const o = {};
  for (const c of chars) o[c] = strokesOf(c);
  const body = `/* ${comment}\n   KanjiVG(Ulrich Apel、CC BY-SA 3.0)から tools/build-strokes.mjs で作ったもの。手で直さない。 */\nSA_STROKES(${JSON.stringify(o)}${opt});\n`;
  writeFileSync(join('data', name), body);
  console.log(name, chars.length + '字', Math.round(body.length / 1024) + 'KB');
}

/* 理科・社会の答えにある、小学校で習わない漢字だけ(v=36) */
if (!grades) {
  globalThis.window = globalThis; (0, eval)(readFileSync('questions.js', 'utf8'));
  const has = new Set(); globalThis.SA_STROKES = o => Object.keys(o).forEach(c => has.add(c));
  for (let g = 1; g <= 6; g++) (0, eval)(readFileSync(`data/kanji${g}.js`, 'utf8'));
  const need = new Set(); for (let g = 3; g <= 6; g++) for (const s of ['ri', 'sha']) for (const q of SAQ.pool(g, s)) if (q.k === 'kana') for (const c of q.a.join('')) if (SAQ.isKanji(c) && !has.has(c)) need.add(c);
  writeData('kanjix.js', [...need].sort(), '理科・社会の答えに使う、小学校で習わない漢字の書き順', ', 1');
  process.exit(0);
}
mkdirSync('data', { recursive: true });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => String.fromCodePoint(a + k));
/* ひらがな(ぁ〜ゖ のうち、ゔゕゖ はのぞく)・カタカナ(ァ〜ヶ のうち ヴ も入れる。ヵヶ はのぞく)・ー・数字・英字 */
const hira = range(0x3041, 0x3093), kata = range(0x30a1, 0x30f4);
const base = [...hira, ...kata, 'ー', ...range(0x30, 0x39), ...range(0x41, 0x5a), ...range(0x61, 0x7a)];
writeData('base.js', base, 'ひらがな・カタカナ・ー・数字・英字の書き順(読み取りの候補)');
for (let g = 1; g <= 6; g++) writeData(`kanji${g}.js`, [...grades[g]], `小${g}で習う漢字(学年別漢字配当表)の書き順`);
/* 中学で習う漢字(常用漢字の残り)と、「4人でチャレンジ」などの答えに使う字(v=23。大人向けのときだけ読む) */
if (grades[7]) writeData('kanji7.js', [...grades[7]], '中学で習う漢字と、大人向けの問題の答えに使う字の書き順');
