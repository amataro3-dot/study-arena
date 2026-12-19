// 新しい問題の検査: node check.js <種類> <学年> <ファイル>
// 種類: kanji(1字の書き取り) / juku(熟語) / yomi(読みがな)
const fs = require('fs'), K = require('kanji-data');
const { grades, Q } = require('./load.js');
const [, , kind, gs, file] = process.argv, g = +gs;
const upTo = new Set([...Array(g).keys()].flatMap(i => [...grades[i + 1]]));
const isK = c => /[\u4e00-\u9fff々]/.test(c);
const kata2hira = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const dak = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
const han = { は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ' };
function readings(c) {
  const x = K.get(c); if (!x) return [];
  const base = [...(x.kun_readings || []).map(r => r.replace(/-/g, '').split('.')[0]), ...(x.on_readings || []).map(kata2hira)];
  const out = new Set();
  for (const r of base) {
    const vs = [r];
    if (dak[r[0]]) vs.push(dak[r[0]] + r.slice(1)); if (han[r[0]]) vs.push(han[r[0]] + r.slice(1));
    for (const v of vs) { out.add(v); if (/[つちくき]$/.test(v)) out.add(v.slice(0, -1) + 'っ'); }
  }
  return [...out];
}
const lines = fs.readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
const old = (Q[kind] && Q[kind][g] || '').split('\n').map(l => l.trim()).filter(Boolean);
const seen = new Set(old.map(l => l.split('|')[1]));
let bad = 0;
const err = (l, m) => { bad++; console.log('NG', m, '::', l); };
for (const l of lines) {
  const [sen, ans] = l.split('|');
  if (!ans) { err(l, '答えなし'); continue; }
  const m = sen.match(/\[([^\]]+)\]/g);
  if (!m || m.length !== 1) { err(l, '[ ]が1つでない'); continue; }
  const inner = m[0].slice(1, -1), outside = sen.replace(m[0], '');
  for (const c of outside) if (isK(c) && !upTo.has(c)) err(l, `文の中の「${c}」は小${g}までに習わない`);
  if (seen.has(ans)) err(l, '同じ答えがもうある'); seen.add(ans);
  if (kind === 'kanji') {
    if ([...ans].length !== 1 || !grades[g].includes(ans)) err(l, `答え「${ans}」が小${g}の漢字でない`);
    if (!/^[ぁ-ゖー]+$/.test(inner)) err(l, '[ ]の中がひらがなでない');
    else if (!readings(ans).includes(inner)) err(l, `読み「${inner}」が辞書にない(${readings(ans).slice(0, 8).join(',')})`);
  } else if (kind === 'juku') {
    if ([...ans].length !== 2) err(l, '熟語が2字でない');
    for (const c of ans) if (!upTo.has(c)) err(l, `熟語の「${c}」は小${g}までに習わない`);
    if (!/^[ぁ-ゖー]+$/.test(inner)) err(l, '[ ]の中がひらがなでない');
    const w = (K.getWords(ans[0]) || []).flatMap(x => x.variants || []).filter(v => v.written === ans).map(v => v.pronounced);
    if (!w.length) err(l, `辞書に「${ans}」がない`); else if (!w.includes(inner)) err(l, `読み「${inner}」が辞書とちがう(${w.join(',')})`);
  } else if (kind === 'yomi') {
    if (![...inner].every(isK)) err(l, '[ ]の中が漢字だけでない');
    if (![...inner].some(c => grades[g].includes(c))) err(l, `[ ]の中に小${g}の漢字がない`);
    for (const c of inner) if (!upTo.has(c)) err(l, `「${c}」は小${g}までに習わない`);
    if (!/^[ぁ-ゖー]+$/.test(ans)) err(l, '答えがひらがなでない');
    if (inner.length === 1) { if (!readings(inner).includes(ans)) err(l, `読み「${ans}」が辞書にない(${readings(inner).slice(0, 8).join(',')})`); }
    else { const w = (K.getWords(inner[0]) || []).flatMap(x => x.variants || []).filter(v => v.written === inner).map(v => v.pronounced); if (!w.length) err(l, `辞書に「${inner}」がない`); else if (!w.includes(ans)) err(l, `読み「${ans}」が辞書とちがう(${w.join(',')})`); }
  }
}
if (kind === 'kanji') { const miss = [...grades[g]].filter(c => !seen.has(c)); if (miss.length) console.log('まだない字:', miss.join('')); }
console.log(`小${g} ${kind}: ${lines.length}行、NG ${bad}`);
