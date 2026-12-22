// スラスラ書き(続けて書いた字を分けて読む)のテスト(node tests/seg-test.mjs)
// お手本の線を、ゆがめたり・ふるわせたり・向きを変えたりして「子どもの手書きっぽく」したものでためす。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const run = f => vm.runInThisContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), { filename: f });
run('ink.js'); if (process.env.CW) Object.assign(globalThis.Ink._CW, JSON.parse(process.env.CW)); if (process.env.RP) Object.assign(globalThis.Ink._RP, JSON.parse(process.env.RP));
for (const f of ['base', 'kanji1', 'kanji2', 'kanji3', 'kanji4', 'kanji5', 'kanji6']) run('data/' + f + '.js');
if (process.env.HAND) globalThis.Ink.setHand(JSON.parse(readFileSync(process.env.HAND, 'utf8')));   // 遊んだ人の手書きのお手本も入れてためす: HAND=お手本の.json
if (!process.env.OLD) run('data/ai.js');   // 小さなAIなし(前の読み方)でためす: OLD=1
const Ink = globalThis.Ink, DB = Ink._DB;

let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a, b) => a + (b - a) * rnd();
const toPts = s => { const p = []; for (let i = 0; i < s.length; i += 2) p.push([s[i], s[i + 1]]); return p; };
/* 線を細かくする(指で書いた点のように) */
function dense(p, step = 1.5) {
  const o = [p[0]];
  for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)); for (let k = 1; k <= n; k++) o.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]); }
  return o;
}
/* 手書きっぽくする。lv: ゆがみの強さ(1 がふつう) */
function hand(ch, lv = 1, o = {}) {
  let S = DB[ch].map(toPts).map(p => dense(p));
  const sx = U(1 - .2 * lv, 1 + .12 * lv), sy = U(1 - .2 * lv, 1 + .12 * lv), r = U(-.1, .1) * lv, sh = U(-.12, .12) * lv, tx = U(-8, 8), ty = U(-8, 8);
  S = S.map(p => {
    const c = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]), ps = U(1 - .13 * lv, 1 + .13 * lv), ox = U(-3, 3) * lv, oy = U(-3, 3) * lv, ph = U(0, 6), am = U(0, 1.6) * lv;
    return p.map(([x, y], i) => {
      x = c[0] + (x - c[0]) * ps + ox; y = c[1] + (y - c[1]) * ps + oy;
      x += Math.sin(i * .25 + ph) * am + U(-.4, .4); y += Math.cos(i * .21 + ph) * am + U(-.4, .4);
      x -= 54; y -= 54; const X = (x + sh * y) * sx, Y = y * sy;
      return [54 + X * Math.cos(r) - Y * Math.sin(r) + tx, 54 + X * Math.sin(r) + Y * Math.cos(r) + ty];
    });
  });
  if (o.reverse !== false) S = S.map(p => rnd() < .3 ? p.slice().reverse() : p);
  if (o.merge) { const M = []; S.forEach(p => { if (M.length && rnd() < o.merge) M[M.length - 1] = M[M.length - 1].concat(dense([M[M.length - 1].at(-1), p[0]]), p); else M.push(p); }); S = M; }
  return S;
}
const pct = (a, b) => (100 * a / b).toFixed(1) + '%';
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => String.fromCodePoint(a + k));
const SMALL = 'ぁぃぅぇぉっゃゅょゎゐゑァィゥェォッャュョヮヰヱ', HIRA = range(0x3041, 0x3093).filter(c => !SMALL.includes(c)), KATA = range(0x30a1, 0x30f4).filter(c => !SMALL.includes(c)).concat(['ー']), DIGIT = range(0x30, 0x39), LAT = range(0x41, 0x5a).filter(c => c !== 'I').concat(range(0x61, 0x7a));
const same = (a, b, ci) => a === b || (ci && a.toLowerCase() === b.toLowerCase()) || /^[へべぺ]$/.test(a) && 'ヘベペ'['へべぺ'.indexOf(a)] === b || /^[ヘベペ]$/.test(a) && 'へべぺ'['ヘベペ'.indexOf(a)] === b;


/* 字を横にならべて書く(字の大きさ・字と字のあいだ・上下のずれを少しずつ変える) */
function word(str, lv = 1, o = {}) {
  const sc = U(.62, .9), out = []; let x = U(4, 14);
  for (const c of str) {
    if (c === '.') { const yy = U(88, 98) * sc + (1 - sc) * 10; out.push(dense([[x + 2, yy], [x + 4, yy + 1.5]])); x += U(8, 16); continue; }
    const S = hand(c, lv, { merge: o.merge ?? .1 }), all = S.flat(), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0]));
    const dy = U(-4, 4) + (1 - sc) * 54, s = sc * U(.93, 1.07);
    for (const p of S) out.push(p.map(([px, py]) => [x + (px - x0) * s, dy + py * s]));
    x += (x1 - x0) * s + U(o.gap0 ?? 3, o.gap1 ?? 14);
  }
  return out;
}
const T0 = Date.now();
function segTest(name, words, cands, n, opt = {}) {
  let ok = 0, all = 0, cnt = 0; const bad = {};
  for (const w of words) for (let k = 0; k < n; k++) {
    const S = word(w, 1, opt), cache = {};
    const r = Ink.segment(S, s => Ink.read(s, cands), { dot: opt.dot, marks: opt.marks, cache }).map(g => g.ch).join('');
    all++; const got = opt.ci ? r.toLowerCase() : r; if (got === (opt.ci ? w.toLowerCase() : w)) ok++; else { bad[w + '→' + r] = 1; }
    if (r.length === [...w].length) cnt++;
  }
  segTest.sum = (segTest.sum || 0) + ok / all;
  console.log(`${name}: 全部正しい ${pct(ok, all)} / 字の数が合う ${pct(cnt, all)}  ${Object.keys(bad).slice(0, 10).join(' ')}`);
}
const N = +(process.argv[2] || 4);
if (process.argv[3]) Object.assign(Ink._SEG, JSON.parse(process.argv[3]));
const nums = Array.from({ length: 30 }, () => String(Math.floor(U(1, 1e5))));
segTest('数字', nums, DIGIT, N);
segTest('数字(つめて書く)', nums, DIGIT, N, { gap0: 0, gap1: 5 });
segTest('小数', ['3.5', '12.75', '0.4', '2.08'], DIGIT, N, { dot: true });
const hw = ['いぬ', 'ねこ', 'けいさん', 'はなび', 'にわとり', 'がっこう'.replace('っ', 'つ'), 'ほし', 'ぱんだ', 'きゅうり'.replace('ゅ', 'ゆ'), 'こいる', 'かいがら', 'たいよう', 'ひまわり', 'でんち', 'ぶどう'];
segTest('ひらがな', hw, HIRA, N, { marks: true });
segTest('ひらがな(濁点)', ['がっこう'.replace('っ','つ'), 'ぶどう', 'でんぱ', 'ざりがに', 'じてんしゃ'.replace('ゃ','や'), 'ぼうし', 'ぺんぎん', 'だんご'], HIRA, N, { marks: true });
segTest('カタカナ', ['コイル', 'バナナ', 'メダカ', 'アメリカ', 'ペンギン'], KATA, N, { marks: true });
segTest('英語', ['apple', 'dog', 'cat', 'book', 'red', 'Monday', 'blue', 'tiger'], LAT, N, { ci: true });
console.log('合計', segTest.sum.toFixed(2), '時間', ((Date.now() - T0) / 1000).toFixed(1) + '秒');
