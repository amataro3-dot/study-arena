// 手書きの読み取り・漢字の判定のテスト(node tests/ink-test.mjs)
// お手本の線を、ゆがめたり・ふるわせたり・向きを変えたりして「子どもの手書きっぽく」したものでためす。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const run = f => vm.runInThisContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), { filename: f });
run('ink.js'); if (process.env.MKS) globalThis.Ink._mks(+process.env.MKS); if (process.env.CW) Object.assign(globalThis.Ink._CW, JSON.parse(process.env.CW)); if (process.env.RP) Object.assign(globalThis.Ink._RP, JSON.parse(process.env.RP));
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

/* --- 1字の読み取り --- */
function readTest(name, chars, cands, n = 6, lv = 1, merge = .15, ci = false) {
  let ok = 0, q = 0, all = 0; const bad = {};
  for (const c of chars) for (let k = 0; k < n; k++) {
    const r = Ink.read(hand(c, lv, { merge }), cands); all++;
    if (same(r.ch, c, ci)) ok++; else if (r.ch === '?') q++; else bad[c + '→' + r.ch] = (bad[c + '→' + r.ch] || 0) + 1;
  }
  const top = Object.entries(bad).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + v).join(' ');
  console.log(`${name}: 正しく ${pct(ok, all)} / ? ${pct(q, all)} / まちがい ${pct(all - ok - q, all)}  ${top}`);
  return ok / all;
}
const N = +(process.argv[2] || 5);
readTest('数字', DIGIT, DIGIT, N * 3);
readTest('ひらがな', HIRA, HIRA, N);
readTest('カタカナ', KATA, KATA, N);
readTest('英字(大小は同じ)', LAT, LAT, N, 1, .15, true);
readTest('ひらがな(つよくゆがめる)', HIRA, HIRA, N, 1.5);

/* 理科・社会: ひらがな+答えの漢字+似た字。答えの漢字は正しく読めるか / ほかの漢字を書いたら答えにならないか */
const G = JSON.parse(readFileSync(new URL('../tests/grades.json', import.meta.url), 'utf8')); delete G[7];   // 中学の漢字(kanji7.js)は team-test.mjs で見る
const KALL = Object.values(G).join('');
{
  let ok = 0, all = 0, fa = 0, fall = 0, scr = 0, sall = 0;
  const targets = [...'磁石根葉電池酸素地図県庁川山平野気温雲雨'];
  for (const t of targets) {
    const sim = Ink.similar(t, [...KALL], 10), cands = HIRA.concat([t], sim);
    for (let k = 0; k < N * 2; k++) { all++; if (Ink.read(hand(t), cands).ch === t) ok++; }
    /* ほかの漢字(似た字以外の、同じくらいの画数)を書いたとき、答えの字に読まれてしまう割合 */
    const others = [...KALL].filter(c => c !== t && !sim.includes(c) && Math.abs(Ink.strokeCount(c) - Ink.strokeCount(t)) <= 2);
    for (let k = 0; k < N * 4; k++) { const o = others[Math.floor(rnd() * others.length)]; fall++; if (Ink.read(hand(o), cands).ch === t) fa++; }
    /* でたらめな線 */
    for (let k = 0; k < N * 2; k++) { const S = Array.from({ length: Ink.strokeCount(t) }, () => dense([[U(10, 100), U(10, 100)], [U(10, 100), U(10, 100)], [U(10, 100), U(10, 100)]])); sall++; if (Ink.read(S, cands).ch === t) scr++; }
  }
  console.log(`理社の漢字: 答えの字が読める ${pct(ok, all)} / ほかの漢字が答えになる ${pct(fa, fall)} / でたらめが答えになる ${pct(scr, sall)}`);
}

/* --- 漢字の書き取り --- */
{
  const ks = [...KALL]; let acc = 0, ord = 0, all = 0, rev = 0, rall = 0, imp = 0, iall = 0, sw = 0, sall = 0; const miss = {};
  for (const c of ks) {
    for (let k = 0; k < Math.max(1, N / 2); k++) {
      const r = Ink.kanji(hand(c, 1, { merge: 0 }), c); all++;
      if (r.shape) acc++; else miss[c] = (miss[c] || 0) + 1;
      if (r.order) ord++;
    }
    /* 書き順をかえる(となりの2画を入れかえ) */
    if (DB[c].length >= 2) { const h = hand(c, .6, { merge: 0 }), i = Math.floor(rnd() * (h.length - 1)); [h[i], h[i + 1]] = [h[i + 1], h[i]]; const r = Ink.kanji(h, c); if (r.shape) { sall++; if (!r.order) sw++; } }
    /* 同じ画数のほかの字(にせもの)を書いたら、形が合うと言ってしまうか */
    const pool = ks.filter(o => o !== c && DB[o].length === DB[c].length);
    for (let k = 0; k < 3 && pool.length; k++) { const o = pool[Math.floor(rnd() * pool.length)]; iall++; if (Ink.kanji(hand(o, 1, { merge: 0 }), c).shape) imp++; }
  }
  console.log(`漢字: 形が合う ${pct(acc, all)} / 書き順も合う ${pct(ord, all)} / 書き順を入れかえたら気づく ${pct(sw, sall)} / ほかの字で形が合ってしまう ${pct(imp, iall)}`);
  console.log('  形が合わなかった字:', Object.keys(miss).slice(0, 40).join(''));
  /* 線の数が1本ちがう(v=12): 2本をつなげて書いた / 1本を2回に分けて書いた / 画数が1ちがう似た字 */
  {
    let m = 0, ma = 0, b = 0, ba = 0, f = 0, fa = 0, mo = 0;
    for (const c of ks) {
      const n = DB[c].length; if (n < 2) continue;
      const h = hand(c, 1, { merge: 0 }), i = Math.floor(rnd() * (n - 1));
      const M = h.slice(0, i).concat([h[i].concat(dense([h[i].at(-1), h[i + 1][0]]), h[i + 1])], h.slice(i + 2));
      ma++; const r = Ink.kanji(M, c); if (r.shape) m++; if (r.order) mo++;
      const h2 = hand(c, 1, { merge: 0 }), j = Math.floor(rnd() * n), p = h2[j], k = Math.floor(p.length / 2);
      if (p.length >= 6) { ba++; if (Ink.kanji(h2.slice(0, j).concat([p.slice(0, k), p.slice(k)], h2.slice(j + 1)), c).shape) b++; }
      for (const o of Ink.similar(c, ks.filter(o => o !== c && Math.abs(DB[o].length - n) === 1), 3)) { fa++; if (Ink.kanji(hand(o, 1, { merge: 0 }), c).shape) f++; }
    }
    console.log(`漢字(線の数が1本ちがう): 2本つなげても形が合う ${pct(m, ma)} / 1本を分けても形が合う ${pct(b, ba)} / 書き順の点がついてしまう ${pct(mo, ma)} / 画数が1ちがう似た字で形が合ってしまう ${pct(f, fa)}`);
  }
  /* 似た字のペア */
  const pairs = [['土', '士'], ['未', '末'], ['日', '目'], ['人', '入'], ['千', '干'], ['田', '由'], ['王', '玉'], ['右', '石'], ['己', '巳'], ['刀', '力']].filter(([a, b]) => DB[a] && DB[b]);
  for (const [a, b] of pairs) { let x = 0; const n = 20; for (let k = 0; k < n; k++) if (Ink.kanji(hand(b, 1, { merge: 0 }), a).shape) x++; console.log(`  「${b}」を書いて「${a}」と言ってしまう: ${x}/${n}`); }
}
