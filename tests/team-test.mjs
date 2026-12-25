// ダブルス・4人でチャレンジのテスト(node tests/team-test.mjs): 問題の形、お手本どおりに書いたら〇になるか、点の計算・コールド、算数、正解が2つある問題(v=24)
import { readFileSync as R } from 'node:fs'; import vm from 'node:vm';
const G = new URL('../', import.meta.url).pathname, run = f => vm.runInThisContext(R(G + f, 'utf8'), { filename: f }); globalThis.window = globalThis;
for (const f of ['ink.js', 'data/base.js', ...[1, 2, 3, 4, 5, 6].map(g => `data/kanji${g}.js`)]) run(f);
const el = new Set(Object.keys(Ink._DB)); run('data/kanji7.js'); for (const f of ['math.js', 'questions2.js', 'team.js']) run(f);
let bad = 0, n = 0, two = 0; const ng = (...a) => { bad++; console.log('NG', ...a); };
const SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ', ids = new Set(), pts = s => { const p = []; for (let i = 0; i < s.length; i += 2) p.push([s[i], s[i + 1]]); return p; };
const pools = [['quad', 'k', ''], ['quad', 'a', '']]; for (const lv of ['k', 'a']) for (const s of ['koku', 'ri', 'sha']) pools.push(['dbl', lv, s]); for (const k of ['dbl', 'quad']) for (const lv of ['k', 'a']) pools.push([k, lv, 'koto']);
for (const [kind, lv, s] of pools) {
  const L = s === 'koto' ? SAQ2.koto(kind, lv) : SAQ2.pool(kind, lv, s), T = new Set(), A = {}; console.log(kind, lv, s, L.length);
  for (const q of L) {
    n++; if (ids.has(q.id)) ng('id', q.id); ids.add(q.id); if (T.has(q.t)) ng('同じ問題', q.t); T.add(q.t); (A[q.a] ||= []).push(q.t);
    const as = ansAll(q); if (as.length > 1) two++; if (new Set(as).size !== as.length) ng('同じ正解', q);
    for (const a of as) { const cs = [...a];
    if (cs.length !== (kind === 'quad' ? 4 : 2)) ng('文字数', q); if (cs.some(c => SAQ2.typeOf(c) !== q.k)) ng('種類', q); if (q.t.includes(a)) ng('答えが問題に', q);
    for (const c of cs) { if (SMALL.includes(c)) ng('小さい字', q); if (!Ink.has(c)) ng('字なし', c, q); else if (lv === 'k' && q.k === 'kanji' && !el.has(c)) ng('習わない字', c, q); else if (q.k === 'kanji' && !Ink.kanji(Ink.model(c), c).shape) ng('お手本が✕', c); } }
  }
  if (kind === 'quad') for (const a in A) if (A[a].length > 1) console.log('  同じ答え', a, A[a].length);
}
/* 点の計算 */
const tm = (kind, k, a, ans, un) => ({ kind, qs: [{ k, a }], un, od: [kind === 'quad' ? [2, 0, 1, 3] : [0, 1]], ans: { q0: ans } }), o = (v, ok) => ({ v, ok }), eq = (x, y, t) => { if (JSON.stringify(x) !== JSON.stringify(y)) ng(t, x, y); };
const D = [['a', 'b'], ['c', 'd']], Q4 = ['a', 'b', 'c', 'd'];
eq(teamScore(tm('dbl', 'kanji', '地球', { a: o('', 1), b: o('', 1), c: o('', 1), d: o('', 0) }, D), 0).pt, [10, 5], 'そろって10点・片方だけ5点');
eq(teamScore(tm('dbl', 'kanji', '地球', { b: o('', 1), c: o('', 0), d: o('', 0) }, D), 0).pt, [5, 0], '相方が白紙でも5点・両方✕は0点');
eq(teamScore(tm('dbl', 'frac', '12', { a: o('1', 1), b: o('3', 0), c: o('3', 0), d: o('4', 0) }, D), 0).pt, [5, 0], '分数 片方だけ');
eq(teamScore(tm('dbl', 'd2', '38', { a: o('3', 1), b: o('7', 0), c: o('3', 1), d: o('8', 1) }, D), 0).pt, [5, 10], '2けた 片方だけ');
eq(teamScore(tm('dbl', 'frac', '12', { a: o('2', 0), b: o('4', 0), d: o('1', 0), c: o('1', 0) }, D), 0).pt, [10, 0], '分数 2/4');
eq(teamScore(tm('dbl', 'kanji', '地球', {}, D), 0).pt, [0, 0], '白紙');
eq(teamScore(tm('quad', 'kanji', '一期一会', { a: o('', 1), b: o('', 0) }, Q4), 0).pt, [20, 0, 0, 0], '1人だけ'); eq(teamScore(tm('quad', 'kanji', '一期一会', { a: o('', 1), d: o('', 1) }, Q4), 0).pt, [10, 0, 0, 10], '2人');
/* 正解が2つ以上: 全員の字をならべて、1つの正解としてそろっているかで見る */
const ON = { k: 'hira', a: 'おにぎり', b: ['おむすび'] }, IS = { k: 'kanji', a: '医者', b: ['医師'] };
const wr4 = s => { const t = { kind: 'quad', qs: [ON], un: Q4, od: [[0, 1, 2, 3]], ans: { q0: {} } }; [...s].forEach((c, p) => t.ans.q0[Q4[p]] = o(c, okBits(ON, p, x => x === c))); return teamScore(t, 0); };
eq(wr4('おにぎり'), { ok: [1, 1, 1, 1], pt: [10, 10, 10, 10], w: 0 }, 'おにぎり'); eq(wr4('おむすび'), { ok: [1, 1, 1, 1], pt: [10, 10, 10, 10], w: 1 }, 'おむすび');
eq(wr4('おにすび'), { ok: [1, 0, 1, 1], pt: [10, 0, 10, 10], w: 1 }, 'おにすび'); eq(wr4('おにすり'), { ok: [1, 1, 0, 1], pt: [10, 10, 0, 10], w: 0 }, 'おにすり');
eq(wr4('おにすの'), { ok: [1, 1, 0, 0], pt: [10, 10, 0, 0], w: 0 }, '2つずつなら先のほう'); eq(wr4('ののすの'), { ok: [0, 0, 1, 0], pt: [0, 0, 20, 0], w: 1 }, '1人だけ(2つ目の正解)');
const wr2 = (q, ...ws) => { const t = { kind: 'dbl', qs: [q], un: D, od: [[0, 0]], ans: { q0: {} } }; ws.forEach((s, g) => [...s].forEach((c, p) => t.ans.q0[D[g][p]] = o(c, okBits(q, p, x => x === c)))); return teamScore(t, 0); };
eq(wr2(IS, '医師', '医者'), { ok: [1, 1, 1, 1], pt: [10, 10], w: 1 }, '医師と医者'); eq(wr2(IS, '医人', '医師').pt, [5, 10], '医人は片方だけ');
const SK = { k: 'kanji', a: '直喩', b: ['明暗'] }; eq(wr2(SK, '直暗', '明喩').pt, [5, 5], 'まざったら片方だけ'); eq(wr2(SK, '明暗', '直喩').pt, [10, 10], 'ペアごとに別の正解');
const Z = { kind: 'dbl', qs: Array(10) }; eq([teamCold(Z, [70, 30], 5), teamCold(Z, [70, 20], 5), teamCold(Z, [80, 30], 9), teamCold(Z, [60], 5), teamCold({ kind: 'quad', qs: Array(10) }, [90, 0, 0, 0], 8)], [false, true, false, false, false], 'コールド');
let m = 0; for (let s = 1; s < 3000; s++) { const q = SAQ2.mathPair(10, s * 7919); if (q.length !== 10) ng('算数の数'); for (const x of q) { m++; const e = x.t.replace(/<span class="fr"><i>(\d+)<\/i><i>(\d+)<\/i><\/span>/g, '($1/$2)').replace('＝', '').replace(/＋/g, '+').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/'), v = eval(e), a = x.k === 'frac' ? x.a[0] / x.a[1] : x.k === 'dot' ? +(x.a[0] + '.' + x.a[1]) : +x.a; if (Math.abs(v - a) > 1e-9 || x.a.length !== 2) ng('算数', x); } }
console.log('問題', n, '正解が2つ以上', two, '算数', m, 'NG', bad);
