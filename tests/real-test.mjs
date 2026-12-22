// 本物の手書きで、読み取りを確かめる(node tests/real-test.mjs)
// tests/real-kana.json: KanjiCanvas(https://github.com/asdfjkl/kanjicanvas、MIT ライセンス、Copyright (c) 2019 Dominik Klein)の
// ひらがな・カタカナの手書きの見本を、0〜109 のマスに入れなおしたもの。テストにだけ使う(ゲームでは使わない)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const run = f => vm.runInThisContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), { filename: f });
run('ink.js'); if (process.env.MKS) globalThis.Ink._mks(+process.env.MKS); if (process.env.CW) Object.assign(globalThis.Ink._CW, JSON.parse(process.env.CW)); if (process.env.RP) Object.assign(globalThis.Ink._RP, JSON.parse(process.env.RP));
for (const f of ['base', 'kanji1']) run('data/' + f + '.js');
if (process.env.HAND) globalThis.Ink.setHand(JSON.parse(readFileSync(process.env.HAND, 'utf8')));   // 遊んだ人の手書きのお手本も入れてためす: HAND=お手本の.json
if (!process.env.OLD) run('data/ai.js');   // 小さなAIなし(前の読み方)でためす: OLD=1
const Ink = globalThis.Ink;
const R = JSON.parse(readFileSync(new URL('real-kana.json', import.meta.url), 'utf8'));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a, b) => a + (b - a) * rnd();
function dense(p, step = 1.5) { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)); for (let k = 1; k <= n; k++) o.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]); } return o; }
function vary(S, lv) {
  const sx = U(1 - .15 * lv, 1 + .1 * lv), sy = U(1 - .15 * lv, 1 + .1 * lv), r = U(-.08, .08) * lv, sh = U(-.1, .1) * lv;
  return S.map(p => { const ox = U(-2.5, 2.5) * lv, oy = U(-2.5, 2.5) * lv, ph = U(0, 6), am = U(0, 1.2) * lv; return dense(p).map(([x, y], i) => { x += ox + Math.sin(i * .25 + ph) * am; y += oy + Math.cos(i * .21 + ph) * am; x -= 54; y -= 54; const X = (x + sh * y) * sx, Y = y * sy; return [54 + X * Math.cos(r) - Y * Math.sin(r), 54 + X * Math.sin(r) + Y * Math.cos(r)]; }); });
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => String.fromCodePoint(a + k));
const SMALL = 'ぁぃぅぇぉっゃゅょゎゐゑァィゥェォッャュョヮヰヱ', HIRA = range(0x3041, 0x3093).filter(c => !SMALL.includes(c)), KATA = range(0x30a1, 0x30f4).filter(c => !SMALL.includes(c));
const setups = [['1字ずつ', false, 0]];
for (const [nm, set] of [['ひらがな', HIRA], ['カタカナ', KATA]]) {
  const chars = Object.keys(R).filter(c => set.includes(c)), N = +(process.argv[2] || 4);
  const data = []; for (const c of chars) for (let k = 0; k < N; k++) data.push([c, k === 0 ? R[c].map(p => dense(p)) : vary(R[c], k < N / 2 ? .7 : 1.3)]);
  for (const [label, z, b] of setups) {
    let ok = 0; const bad = {};
    for (const [c, S] of data) { const r = Ink.read(S, set); if (r.ch === c) ok++; else bad[c + '→' + r.ch] = 1; }
    console.log(nm, label, (100 * ok / data.length).toFixed(1) + '%', Object.keys(bad).slice(0, 14).join(' '));
  }
}
/* スラスラ書き: 本物の字を横にならべる */
for (const P of JSON.parse(process.env.SEGP || '[{}]')) {
  Object.assign(Ink._SEG, P);
  const words = ['いぬ', 'ねこ', 'けいさん', 'はなび', 'にわとり', 'がつこう', 'ほし', 'ぱんだ', 'こいる', 'かいがら', 'たいよう', 'ひまわり', 'ぶどう', 'でんち', 'みなみ', 'ざりがに', 'ぼうし', 'だんご', 'きつね', 'すずめ'];
  let ok = 0, all = 0; const bad = [];
  for (const w of words) for (let k = 0; k < 6; k++) {
    const sc = U(.6, .85), out = []; let x = U(4, 12);
    for (const c of w) {
      const S = vary(R[c], 1), xs = S.flat().map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), dy = U(-4, 4) + (1 - sc) * 54;
      for (const p of S) out.push(p.map(([px, py]) => [x + (px - x0) * sc, dy + py * sc]));
      x += (x1 - x0) * sc + U(2, 12);
    }
    const r = Ink.segment(out, s => Ink.read(s, HIRA), { marks: true, cache: {} }).map(g => g.ch).join('');
    all++; if (r === w) ok++; else bad.push(w + '→' + r);
  }
  console.log('スラスラ(本物の字)', JSON.stringify(P), (100 * ok / all).toFixed(1) + '%', bad.slice(0, 16).join(' '));
}
