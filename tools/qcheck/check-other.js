// 国語のほか・理科・社会・英語の新しい問題の検査: node check2.js <教科> <学年> <ファイル>
const fs = require('fs');
const { grades, Q, SAQ } = require('./load.js');
const [, , s, gs, file] = process.argv, g = +gs;
const all = new Set(Object.values(grades).join(''));
const lines = fs.readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
const old = (Q[s] && Q[s][g] || '').split('\n').map(l => l.trim()).filter(Boolean);
const seen = new Set(old.map(l => l.split('|')[0]));
let bad = 0; const err = (l, m) => { bad++; console.log('NG', m, '::', l); };
for (const l of lines) {
  const parts = l.split('|'); if (parts.length !== 2 || !parts[1]) { err(l, '「|」が1つでない'); continue; }
  let [t, spec] = parts;
  if (seen.has(t)) err(l, '同じ問題がある'); seen.add(t);
  if (s === 'ei') { if (!/^[a-z]+$/i.test(spec)) err(l, '英語の答えが英字だけでない'); if (spec.length > 14) err(l, '長すぎる'); continue; }
  let ch = null; t = t.replace(/\{([^}]*)\}/, (x, c) => { ch = c.split('／').map(v => v.trim()); return ''; });
  const r = SAQ.parseAnswers(spec), f = r.forms;
  if (!f.length) err(l, '答えなし');
  if (f.some(x => [...x].length > 14)) err(l, '答えが14字より長い');
  if (ch) {
    if (!f.every(x => /^[アイウエ]$/.test(x))) err(l, '選ぶ問題なのに答えが記号でない');
    else if (!ch.some(c => c.startsWith(f[0] + ' '))) err(l, '答えの記号が選択肢にない');
    if (!ch.every((c, i) => c.startsWith('アイウエ'[i] + ' '))) err(l, '選択肢の書き方(ア 〜／イ 〜)');
  } else if (f.some(x => /^[アイウエ]$/.test(x))) err(l, '記号の答えなのに選択肢がない');
  const nok = f.filter(x => [...x].some(c => /[\u4e00-\u9fff]/.test(c) && !all.has(c)));
  if (nok.length && nok.length === f.length) err(l, '書けない漢字だけの答え(ひらがなの答えも入れる)');
  if (/[\u4e00-\u9fff]/.test(spec) && !/\(/.test(spec) && !f.some(x => /^[ぁ-ゖァ-ヺー]+$/.test(x))) err(l, '漢字の答えに読みがない');
}
console.log(`小${g} ${s}: ${lines.length}行、NG ${bad}、合計 ${seen.size}`);
