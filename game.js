/* ===== Study Arena: 手書きでテスト、みんなで競争! =====
   見た目はノート風(ノートシリーズ。テーマの色は赤ペン)。線や丸の部品は paper.js(PP)
   手書きの読み取りと漢字の判定は ink.js(Ink)、問題は questions.js(SAQ)と math.js(SAMath)
   データの場所(Firebase Realtime Database。Muddy's Games の共通プロジェクト)
   sa-rooms/<ルームID 4けた>
     state: lobby(ロビー) / test(テスト中) / result(1回ごとの結果) / table(公式戦の合計ポイント) / final(優勝)
     players/<uid>: {name, joined}  先に入った人が管理者。8人まで
     set: {mode: 'normal'|'official', rounds: 3|5|7, g: 学年, s: 教科}  管理者が決める
     sr: 公式戦のとちゅう {rounds, hist/<回>: {g, s, pts/<uid>: ポイント, nm/<uid>: 名前}}
     test: {n: 何回目か, g, s, seed, qs: [問題], at: 始まった時刻(サーバーの時刻)}
     prog/<uid>: 答えた問題の数(テスト中、ほかの人に見せる)
     ans/<uid>: {sc: 点数, t: 提出までの時間(ms), mk: [1問ずつの点], v: [答えの字], ink: [書いた線]}
   判定は、それぞれのスマホが自分の答えで行う(自分で丸つけはしない。全部 自動) */

/* ===== 小さな道具 ===== */
const $ = id => document.getElementById(id), app = $('app');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } },
};
const logo = (big) => `<span class="${big ? 'logo' : 'slogo'}"><span class="hm">${PP.hanamaru(big ? 48 : 24, PP.RED, big ? 2.2 : 1.7)}</span>Study Arena</span>`;
const FOOT = `<p class="foot"><a href="${sitePath('/')}">${T("Muddy's Games トップ")}</a> ・ <a href="${sitePath('/privacy.html')}">${T('プライバシーポリシー')}</a></p>`;
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const DUR = 5 * 60 * 1000;          /* テストの時間: 全員 5分 */
const GONE_WAIT = 60000;            /* 接続が切れた人を待つ時間(全ゲーム共通) */

/* 教科の名前 */
const SUBJ = { koku: '国語', san: '算数', ri: '理科', sha: '社会', ei: '英語', all: '全教科' };
const subjName = s => T(SUBJ[s] || s);
const gName = g => T('小{g}', { g });
const testTitle = (g, s) => `${gName(g)}・${subjName(s)}`;
/* その学年で選べる教科(全教科は小3から) */
const subjectsOf = g => SAQ.subjects(g).concat(g >= 3 ? ['all'] : []);
/* 1回のテストの問題の数 */
const NQ = { koku: 10, san: 12, ri: 10, sha: 10, ei: 10 };

/* ===== テストを作る(同じ種なら同じテスト) ===== */
function buildTest(g, s, seed) {
  const R = SAMath.rng(seed);
  const pick = (list, n) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
  const one = (sub, n, kanjiOnly) => {
    let qs;
    if (sub === 'san') qs = SAMath.make(g, n, seed + 7);
    else if (sub === 'koku') qs = kanjiOnly ? pick(SAQ.pool(g, 'kanji'), n) : pick(SAQ.pool(g, 'kanji'), Math.ceil(n * .6)).concat(pick(SAQ.pool(g, 'koku'), n - Math.ceil(n * .6)));
    else qs = pick(SAQ.pool(g, sub), n);
    return qs.map(q => Object.assign({}, q, { s: sub }));
  };
  if (s !== 'all') return one(s, NQ[s]);
  /* 全教科: 小3・小4は 国算理社 4問ずつ、小5・小6は 国算理社英 3問ずつ。国語は漢字だけ */
  const subs = g >= 5 ? ['koku', 'san', 'ri', 'sha', 'ei'] : ['koku', 'san', 'ri', 'sha'], per = g >= 5 ? 3 : 4;
  return subs.flatMap(sub => one(sub, per, sub === 'koku'));
}

/* ===== 答えの判定 ===== */
const toHira = s => String(s).replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
/* 答え v(文字。分数・あまりは [上, 下])が q の正解か。漢字の書き取りは別(Ink.kanji) */
function correct(q, v) {
  if (q.k === 'bunsu') return Array.isArray(v) && /^\d+$/.test(v[0]) && /^\d+$/.test(v[1]) && SAMath.sameFrac(v, q.a[0]);
  if (q.k === 'amari') return Array.isArray(v) && v[0] === q.a[0][0] && v[1] === q.a[0][1];
  v = String(v || '').trim(); if (!v) return false;
  if (q.k === 'kazu') return /^\d+(\.\d+)?$/.test(v) && q.a.some(a => Number(a) === Number(v));
  if (q.k === 'eigo') return q.a.some(a => a.toLowerCase() === v.toLowerCase());
  /* 理科・社会は、ひらがなでもカタカナでも同じ(「コイル」も「こいる」も〇) */
  if (q.s === 'ri' || q.s === 'sha') return q.a.some(a => toHira(a) === toHira(v));
  return q.a.includes(v);
}
/* 正解の見せ方: 「根(ね)」「7/12」「19 あまり 1」 */
function answerText(q) {
  if (q.k === 'bunsu') return `<span class="fr"><i>${esc(q.a[0][0])}</i><i>${esc(q.a[0][1])}</i></span>`;
  if (q.k === 'amari') return T('{q} あまり {r}', { q: esc(q.a[0][0]), r: esc(q.a[0][1]) });
  if (q.d) return esc(q.d);
  return esc(q.a[0]);
}

/* ===== 読み取りの候補 ===== */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => String.fromCodePoint(a + k));
const SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ', BIG = 'あいうえおつやゆよわアイウエオツヤユヨワ';
const HIRA = range(0x3041, 0x3093).filter(c => !SMALL.includes(c) && !'ゐゑ'.includes(c));
const KATA = range(0x30a1, 0x30f4).filter(c => !SMALL.includes(c) && !'ヰヱ'.includes(c)).concat(['ー']);
const DIGIT = range(0x30, 0x39), LATIN = range(0x61, 0x7a).concat(range(0x41, 0x5a).filter(c => c !== 'I'));
const ALL_KANJI = () => Object.keys(Ink._DB).filter(c => SAQ.isKanji(c));
const candCache = {};
/* その問題で、書いた字を何の中から選ぶか */
function candsOf(q) {
  if (candCache[q.id]) return candCache[q.id];
  let c;
  if (q.k === 'kazu') c = DIGIT;
  else if (q.k === 'bunsu' || q.k === 'amari') c = DIGIT;
  else if (q.k === 'eigo') c = LATIN;
  else if (q.k === 'kigou') c = ['ア', 'イ', 'ウ', 'エ'].slice(0, Math.max(2, (q.ch || []).length));
  else {
    const all = q.a.join(''), hira = /[\u3041-\u3096]/.test(all), kata = /[\u30a1-\u30fc]/.test(all), soc = q.s === 'ri' || q.s === 'sha';
    c = [];
    if (hira || soc) c = c.concat(HIRA);
    if (kata) c = c.concat(KATA);
    /* 漢字の答えがあれば、その字と、似た字(てきとうに書いても答えにならないように)を入れる */
    const ks = [...new Set([...all].filter(ch => SAQ.isKanji(ch) && Ink.has(ch)))];
    if (ks.length) { const pool = ALL_KANJI(); c = c.concat(ks); ks.forEach(k => c = c.concat(Ink.similar(k, pool, 6))); }
    c = [...new Set(c)];
  }
  return (candCache[q.id] = c);
}
/* 書いた1字を読む。英語は小文字で出す */
function readChar(q, strokes) {
  const r = Ink.read(strokes, candsOf(q), { dot: q.k === 'kazu' });
  if (q.k === 'eigo' && r.ch && r.ch !== '?') r.ch = r.ch.toLowerCase();
  return r.ch;
}

/* ===== 自分と、ルーム ===== */
const me = { id: Math.random().toString(36).slice(2, 10), name: LS.get('sa-name') || '' };
let db = null, ref = null, room = null, code = '', odSet = false, readd = false, myJoined = 0, off = 0;
let tst = null;        /* いま解いているテスト(自分のスマホだけ) */
let rv = null;         /* 答え合わせで見ている問題 {i} */
let solo = null;       /* ひとりで練習 {g, s} */
let page = '';         /* いまの画面 */
let gone = {}, gwt = 0;
const nowS = () => Date.now() + off;
const plist = () => Object.entries((room && room.players) || {}).sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0));
const isHost = () => { const p = plist(); return p.length > 0 && p[0][0] === me.id; };
const colorOf = u => { const i = plist().findIndex(([id]) => id === u); return PP.COLORS[(i >= 0 ? i : PP.hash(u || '?')) % PP.COLORS.length]; };
const pname = u => (room && room.players && room.players[u] && room.players[u].name) || (room && room.ans && room.ans[u] && room.ans[u].nm) || '？';
function guard(lv, fn) { if (window.BackGuard) BackGuard.set(lv, fn); }

/* ===== 最初の画面 ===== */
function home(err) {
  guard('home'); page = 'home';
  stopTest(); room = null; rv = null;
  const g = +(LS.get('sa-g') || 3), s0 = LS.get('sa-s') || 'san', subs = subjectsOf(g), s = subs.includes(s0) ? s0 : 'san', on = !!db;
  const pick = (attr, v, label, sel, offc) => `<button class="pk ${offc ? 'off' : ''}" ${attr}="${v}" ${offc ? 'disabled' : ''}>${label}${sel ? PP.ring(PP.RED, attr + v, 2.2) : ''}</button>`;
  app.innerHTML = `<div class="home">
<div class="langtabs">${LANGS.map((l, i) => `<button class="t${i + 1} ${l === LANG ? 'on' : ''}" data-lang="${l}">${LANG_NAMES[l]}</button>`).join('')}</div>
${PP.doodle()}
<div class="bigl">${logo(true)}</div>
<p class="tagl">${T('手書きでテスト、みんなで競争！')}</p>
<div class="f"><label for="nm">${T('なまえ')}</label><span class="uline"><input id="nm" maxlength="8" autocomplete="off" value="${esc(me.name)}">${PP.uline('u1')}</span></div>
<button id="mk" class="btn main wide mb" ${on ? '' : 'disabled'}><span>${T('ルームを作成')}</span></button>
<div class="f"><label for="cd">${T('ルームID')}</label><span class="uline"><input id="cd" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${T('4けた')}" value="${esc(LS.get('sa-room') || '')}">${PP.uline('u2')}</span><button id="jn" class="btn sm" ${on ? '' : 'disabled'}><span>${T('入室する')}</span></button></div>
<div class="err" id="er">${esc(err || '')}</div>
<h3 class="dash">${T('ひとりで練習')}</h3>
<div class="row"><i>${T('学年')}</i><div class="pick">${[1, 2, 3, 4, 5, 6].map(v => pick('data-g', v, T('{g}年', { g: v }), v === g)).join('')}</div></div>
<div class="row"><i>${T('教科')}</i><div class="pick">${['koku', 'san', 'ri', 'sha', 'ei', 'all'].map(v => pick('data-s', v, subjName(v), v === s, !subs.includes(v))).join('')}</div></div>
<button id="so" class="btn wide"><span>${T('はじめる')}</span></button>
<div class="memo about"><h4>${T('Study Arena とは')}</h4><p>${T('小学1〜6年の国語・算数・理科・社会・英語のテストを、スマホに手書きで解いて点数を競います。漢字は書き順も点数に入ります。1つのルームに8人まで、ひとりでの練習もできます。')}</p></div>
${FOOT}</div>`;
  langSwitchInit(saveName);
  const keep = () => { saveName(); const cd = $('cd').value; return () => { $('cd').value = cd; }; };
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const r = keep(); LS.set('sa-g', b.dataset.g); home(err); r(); });
  app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const r = keep(); LS.set('sa-s', b.dataset.s); home(err); r(); });
  $('mk').onclick = () => enter(true);
  $('jn').onclick = () => enter(false);
  $('so').onclick = () => { saveName(); startSolo(g, s); };
}
function saveName() { const el = $('nm'); const v = el && el.value.trim(); if (v) { me.name = v; LS.set('sa-name', v); } }

/* ===== ひとりで練習 ===== */
function startSolo(g, s) {
  solo = { g, s }; room = null;
  beginTest({ g, s, seed: Math.floor(Math.random() * 1e9), qs: buildTest(g, s, Math.floor(Math.random() * 1e9)), at: Date.now(), n: 0, solo: true });
}

/* ===== テスト ===== */
/* tst: {key, g, s, qs, at, solo, i(見ている問題), a:[{v, ink, kst, pt, done}], fi(分数・あまりの、書いているらん), sent, pad, timer} */
function stopTest() { if (tst) { clearInterval(tst.timer); tst.pad && tst.pad.stop(); } }
async function beginTest(t) {
  stopTest();
  const key = t.solo ? 'solo' + t.seed : code + ':' + t.n + ':' + t.seed;
  /* 読み直したとき: 答えたところまでを覚えておく */
  let saved = null; try { saved = JSON.parse(LS.get('sa-t') || 'null'); } catch (e) { }
  tst = { key, g: t.g, s: t.s, qs: t.qs, at: t.at, solo: !!t.solo, n: t.n, i: 0, fi: 0, sent: false, a: t.qs.map(() => ({ v: '', chars: [], kst: [], done: false })) };
  if (saved && saved.key === key && Array.isArray(saved.a)) { tst.a = saved.a; tst.i = saved.i || 0; }
  app.innerHTML = `<div class="loading">${logo(false)}<p>${T('テストを準備しています…')}</p></div>`;
  const gs = [...new Set([1, 2, 3, 4, 5, 6])];
  try { await Ink.loadGrades(gs); } catch (e) { console.warn(e); }
  if (!tst || tst.key !== key) return;
  tst.timer = setInterval(tick, 250);
  drawTest();
}
const saveTest = () => { if (tst) LS.set('sa-t', JSON.stringify({ key: tst.key, a: tst.a, i: tst.i })); };
const left = () => tst.at + DUR - (tst.solo ? Date.now() : nowS());
function tick() {
  if (!tst) return;
  const el = $('tm'), l = left();
  if (el) el.textContent = mmss(l);
  if (l <= 0 && !tst.sent) submit(true);
}
const answered = () => tst.a.filter(x => x.done).length;

/* 問題の文(漢字の書き取りは、文の [ ] を下線に) */
function qHTML(q, i) {
  const pts = T('({n}点)', { n: 10 });
  const tag = tst.s === 'all' ? `<span class="sb">${subjName(q.s)}</span>` : '';
  let body = q.k === 'kanji' ? `<p>${esc(q.t)}</p><p class="sen">${esc(q.sen).replace(/\[([^\]]+)\]/g, '<u>$1</u>')}</p>` : `<p class="${q.s === 'san' ? 'math' : ''}">${q.t}</p>`;
  if (q.ch) body += `<div class="chs">${q.ch.map(c => `<div>${esc(c)}</div>`).join('')}</div>`;
  return `<div class="q ${q.k === 'kanji' ? 'qk' : ''}"><div class="no"><b>${i + 1}</b>${T('問目')}<small>${pts}</small>${tag}</div>${body}</div>`;
}
/* 問題番号のマス */
function numsHTML(cur, cls) {
  const n = tst.qs.length;
  return `<div class="nums ${n > 10 ? 'two' : ''}">${tst.qs.map((q, i) => {
    const c = cls(i);
    return `<button data-q="${i}">${PP.rectSvg(c.line, c.w, c.fill, '', 'n' + i)}<i style="color:${c.line}">${i + 1}</i></button>`;
  }).join('')}</div>`;
}
/* ほかの人の進み具合(何問答えたかだけ) */
function pplHTML() {
  if (tst.solo || !room) return '';
  const prog = room.prog || {}, ans = room.ans || {}, n = tst.qs.length;
  return `<div class="ppl">${plist().map(([u, p]) => `<div class="pp ${u === me.id ? 'me' : ''}">${PP.seal(colorOf(u), p.name)}<b>${ans[u] ? '✓' : (u === me.id ? answered() : (prog[u] || 0)) + '/' + n}</b><span>${u === me.id ? T('自分') : esc(p.name)}</span></div>`).join('')}</div>`;
}
function updatePpl() { const el = app.querySelector('.ppl'); if (el && tst) el.outerHTML = pplHTML(); }

/* 1字ずつ書く答えの、答えのらん */
function fieldHTML(q, a) {
  const cur = '<i class="cur"></i>';
  const box = (txt, on, k) => `<div class="box ${on ? 'on' : ''}" data-f="${k}">${PP.rectSvg(on ? PP.RED : PP.INK, on ? 2.2 : 1.6, '#fff', '', 'af' + k)}<span>${esc(txt)}</span>${on ? cur : ''}</div>`;
  if (q.k === 'bunsu') { const v = a.v || ['', '']; return `<div class="ans two"><label>${T('答え')}</label><div class="frac">${box(v[0], tst.fi === 0, 0)}<hr>${box(v[1], tst.fi === 1, 1)}</div><button class="bs" id="bs">⌫</button></div>`; }
  if (q.k === 'amari') { const v = a.v || ['', '']; return `<div class="ans two"><label>${T('答え')}</label><div class="amr">${box(v[0], tst.fi === 0, 0)}<span>${T('あまり')}</span>${box(v[1], tst.fi === 1, 1)}</div><button class="bs" id="bs">⌫</button></div>`; }
  return `<div class="ans"><label>${T('答え')}</label>${box(a.v || '', true, 0)}<button class="bs" id="bs">⌫</button></div>`;
}
function hintOf(q) {
  if (q.k === 'kanji') return T('形が合えば8点、書き順も合えば+2点。');
  const h = [T('1字書いて手を止めると、次の字に進みます。')];
  if (q.s === 'ri' || q.s === 'sha') { if (q.a.some(a => /[\u4e00-\u9fff]/.test(a))) h.push(T('ひらがなでも漢字でも正解です。')); else if (q.k === 'kana') h.push(T('ひらがなで書きましょう。')); }
  if (q.k === 'kigou') h.push(T('記号(ア・イ・ウ・エ)を書きましょう。'));
  if (q.k === 'eigo') h.push(T('大文字でも小文字でも正解です。'));
  if (q.k === 'kana') h.push(T('小さい字(っ・ゃ など)は、書いてから「小」を押します。'));
  return h.join('<br>');
}
function drawTest() {
  if (!tst) return;
  page = 'test'; guard('game', quitTest);
  const q = tst.qs[tst.i], a = tst.a[tst.i], kanji = q.k === 'kanji', all = answered() === tst.qs.length;
  const sub = tst.solo ? T('ひとりで練習') : roundLabel();
  const nums = numsHTML(tst.i, i => i === tst.i ? { line: PP.RED, w: 2.2, fill: tst.a[i].done ? '#ffe0dc' : '#fff' } : tst.a[i].done ? { line: PP.INK, w: 1.3, fill: '#ffe0dc' } : { line: '#9aa6bd', w: 1.3, fill: '#fff' });
  const smallBtn = q.k === 'kana' ? `<button class="btn" id="sm"><span>${T('小')}</span></button>` : '';
  const area = kanji
    ? `<div class="kpad"><div class="pad big" id="pad"></div></div><div class="krow"><button class="btn" id="un"><span>${T('1画もどす')}</span></button><button class="btn" id="cl"><span>${T('全部消す')}</span></button></div><button class="btn main go" id="ok"><span>${T('答える')}</span></button>`
    : `${fieldHTML(q, a)}<div class="padw"><div class="pad" id="pad"></div><div class="side"><button class="btn" id="nx"><span>${T('次の字')}</span></button>${smallBtn}<button class="btn main" id="ok"><span>${T('答える')}</span></button></div></div>`;
  app.innerHTML = `<div class="test">
<div class="hd"><div class="ttl">${testTitle(tst.g, tst.s)}<small>${sub}</small></div><div class="timer">${T('のこり')}<b id="tm">${mmss(left())}</b></div></div>
${pplHTML()}${nums}
${qHTML(q, tst.i)}${area}
<div class="hint">${hintOf(q)}</div>
<div class="tbot"><button class="btn xs" id="qt"><span>${tst.solo ? T('やめる') : T('ルームを出る')}</span></button>${all ? `<button class="btn main sub" id="sb"><span>${T('提出')}</span></button>` : `<button class="btn xs" id="sb"><span>${T('提出')}</span></button>`}</div>
<div class="toast" id="toast"></div></div>`;
  app.querySelectorAll('.nums button').forEach(b => b.onclick = () => { commitPad(); tst.i = +b.dataset.q; tst.fi = 0; saveTest(); drawTest(); });
  $('qt').onclick = quitTest;
  $('sb').onclick = () => { commitPad(); if (answered() < tst.qs.length && !confirm(T('まだ答えていない問題があります。提出しますか？'))) return; submit(false); };
  const padEl = $('pad'), S = kanji ? 236 : 212;
  padEl.innerHTML = `${padFrame(S)}<svg class="pf" viewBox="0 0 ${S} ${S}"><g stroke-dasharray="5 5">${PP.line(S / 2, 8, S / 2, S - 8, '#b7c0d0', 1.3, .3)}${PP.line(8, S / 2, S - 8, S / 2, '#b7c0d0', 1.3, .3)}</g></svg>`;
  if (!kanji) setTimeout(() => { try { candsOf(q); } catch (e) { } }, 30);
  if (kanji) {
    tst.pad = Ink.pad(padEl, { size: 236, width: 6.5, onChange: s => { a.kst = s; } });
    if (a.kst && a.kst.length) tst.pad.set(a.kst);
    $('un').onclick = () => tst.pad.undo();
    $('cl').onclick = () => tst.pad.clear();
    $('ok').onclick = () => { a.kst = tst.pad.strokes(); if (!a.kst.length) return toast(T('マスに漢字を書いてね')); a.done = true; afterAnswer(); };
  } else {
    tst.pad = Ink.pad(padEl, { size: 212, wait: s => 700 + 60 * Math.min(10, s.length), onIdle: s => addChar(s) });
    $('nx').onclick = () => commitPad();
    $('bs').onclick = () => { delChar(); };
    if ($('sm')) $('sm').onclick = () => { commitPad(); smallChar(); };
    $('ok').onclick = () => { commitPad(); if (!hasValue(q, tst.a[tst.i])) return toast(T('答えを書いてね')); tst.a[tst.i].done = true; afterAnswer(); };
    app.querySelectorAll('.ans .box').forEach(b => b.onclick = () => { commitPad(); tst.fi = +b.dataset.f; drawField(); });
  }
}
/* 書くわくの手描きの四角(正方形) */
function padFrame(S) { PP.sd('pf' + S); return `<svg class="pf" viewBox="0 0 ${S} ${S}"><path d="M1,1H${S - 1}V${S - 1}H1Z" fill="#fff"/>${PP.line(-2, 1, S + 2, 1, PP.INK, 2, 1.4) + PP.line(S - 1, -2, S - 1, S + 2, PP.INK, 2, 1.4) + PP.line(S + 2, S - 1, -2, S - 1, PP.INK, 2, 1.4) + PP.line(1, S + 2, 1, -2, PP.INK, 2, 1.4)}</svg>`; }
const hasValue = (q, a) => (q.k === 'bunsu' || q.k === 'amari') ? !!(a.v && a.v[0] && a.v[1]) : !!a.v;
/* 答えのらんだけ描きなおす(書くわくは消さない) */
function drawField() {
  const q = tst.qs[tst.i], el = app.querySelector('.ans'); if (!el) return;
  el.outerHTML = fieldHTML(q, tst.a[tst.i]);
  $('bs').onclick = () => delChar();
  app.querySelectorAll('.ans .box').forEach(b => b.onclick = () => { commitPad(); tst.fi = +b.dataset.f; drawField(); });
}
function toast(t) { const el = $('toast'); if (!el) return; el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), 1600); }
/* わくに書いてある字を、読み取って足す */
function commitPad() { if (!tst || !tst.pad || tst.qs[tst.i].k === 'kanji') return; const s = tst.pad.strokes(); if (s.length) addChar(s); }
function addChar(strokes) {
  const q = tst.qs[tst.i], a = tst.a[tst.i]; tst.pad.clear();
  const ch = readChar(q, strokes);
  if (!ch || ch === '?') { toast(T('読みとれませんでした。もう一度書いてね')); return; }
  const two = q.k === 'bunsu' || q.k === 'amari';
  if (two) {
    a.v = a.v || ['', '']; a.chars = a.chars && a.chars.length === 2 ? a.chars : [[], []];
    if (a.v[tst.fi].length >= 4) return;
    a.v[tst.fi] += ch; a.chars[tst.fi].push(Ink.enc(strokes));
  } else {
    if ((a.v || '').length >= 14) return;
    a.v = (a.v || '') + ch; a.chars = (a.chars || []).concat([Ink.enc(strokes)]);
  }
  a.done = false; saveTest(); drawField();
}
function delChar() {
  const q = tst.qs[tst.i], a = tst.a[tst.i]; tst.pad.clear();
  if (q.k === 'bunsu' || q.k === 'amari') { if (!a.v) return; const k = a.v[tst.fi] ? tst.fi : (a.v[0] ? 0 : 1); a.v[k] = a.v[k].slice(0, -1); a.chars[k].pop(); }
  else { a.v = [...(a.v || '')].slice(0, -1).join(''); (a.chars || []).pop(); }
  a.done = false; saveTest(); drawField();
}
/* 最後の字を小さい字にする(もう一度押すと もとにもどる) */
function smallChar() {
  const a = tst.a[tst.i], cs = [...(a.v || '')]; if (!cs.length) return;
  const c = cs[cs.length - 1], i = BIG.indexOf(c), j = SMALL.indexOf(c);
  if (i >= 0) cs[cs.length - 1] = SMALL[i]; else if (j >= 0) cs[cs.length - 1] = BIG[j]; else return;
  a.v = cs.join(''); a.done = false; saveTest(); drawField();
}
/* 答えたら、次のまだ答えていない問題へ */
function afterAnswer() {
  saveTest();
  if (!tst.solo && ref) ref.child('prog/' + me.id).set(answered()).catch(() => { });
  const n = tst.qs.length, nx = [...Array(n).keys()].map(d => (tst.i + 1 + d) % n).find(i => !tst.a[i].done);
  if (nx != null) { tst.i = nx; tst.fi = 0; }
  drawTest();
}

/* 採点(自分のスマホで。漢字は形と書き順) */
function grade() {
  const mk = [], v = [], ink = [], ko = [];
  tst.qs.forEach((q, i) => {
    const a = tst.a[i];
    if (q.k === 'kanji') {
      const r = a.kst && a.kst.length ? Ink.kanji(a.kst, q.a[0]) : { rate: 0, order: false };
      mk.push(Math.round(10 * r.rate)); ko.push(r.shape && !r.order ? 1 : 0); v.push(''); ink.push(Ink.enc(a.kst || []));
    } else {
      const val = a.done || hasValue(q, a) ? a.v : '';
      mk.push(correct(q, val) ? 10 : 0); ko.push(0);
      v.push(Array.isArray(val) ? val.join('|') : (val || ''));
      ink.push(Array.isArray(a.chars && a.chars[0]) ? a.chars.map(c => c.join(';')).join('|') : (a.chars || []).join(';'));
    }
  });
  return { sc: mk.reduce((s, x) => s + x, 0), mk, v, ink, ko };
}
/* 提出(5分たったら自動で) */
function submit(auto) {
  if (!tst || tst.sent) return;
  commitPad(); tst.sent = true; clearInterval(tst.timer); tst.pad && tst.pad.stop();
  const used = Math.min(DUR, (tst.solo ? Date.now() : nowS()) - tst.at), r = grade();
  const mine = Object.assign(r, { t: auto ? DUR : Math.max(0, used), nm: me.name || T('自分') });
  tst.mine = mine; LS.del('sa-t');
  if (tst.solo) { rv = null; return drawResult(); }
  ref.child('ans/' + me.id).set(mine).catch(e => { console.warn(e); });
  ref.child('prog/' + me.id).set(tst.qs.length).catch(() => { });
  drawWait();
}
/* 提出したあと、みんなを待つ */
function drawWait() {
  page = 'wait'; guard('room', leave);
  const ans = (room && room.ans) || {}, ps = plist();
  app.innerHTML = `<div class="waitp"><div class="hd"><div class="ttl">${testTitle(tst.g, tst.s)}<small>${roundLabel()}</small></div>${logo(false)}</div>
<div class="memo lst"><div class="mh">${T('提出')}</div>${ps.map(([u, p]) => `<div class="r">${PP.seal(colorOf(u), p.name)}<span class="nm" style="color:${colorOf(u)}">${esc(p.name)}</span>${ans[u] ? `<span class="ok">${PP.check}${T('提出')}</span>` : `<span class="wt">${T('解いています…')}</span>`}</div>`).join('')}</div>
<div class="wtx">${PP.pencil}${T('みんなの提出を待っています')}<br><small>${T('のこり')} <b id="tm2">${mmss(tst.at + DUR - nowS())}</b></small></div></div>`;
  clearInterval(drawWait.h); drawWait.h = setInterval(() => { const el = $('tm2'); if (!el || page !== 'wait') return clearInterval(drawWait.h); el.textContent = mmss(tst.at + DUR - nowS()); hostCheck(); }, 500);
}
function quitTest() {
  if (tst && tst.solo) { if (confirm(T('練習をやめますか？'))) { stopTest(); tst = null; LS.del('sa-t'); home(); } return; }
  if (confirm(T('ルームを出ますか？'))) leave();
}

/* ===== 結果(1回ごと) ===== */
/* 順位: 点数の高い順。同じ点数は同じ順位(早さでは決めない) */
function ranking(ans) {
  const rows = Object.entries(ans || {}).map(([u, a]) => ({ u, sc: a.sc || 0, t: a.t || 0, nm: a.nm })).sort((x, y) => y.sc - x.sc || x.t - y.t);
  const n = rows.length;
  rows.forEach((r, i) => { r.rk = i && r.sc === rows[i - 1].sc ? rows[i - 1].rk : i + 1; });
  /* ポイント(Party-Arcade と同じ): 1位10・最下位1。0点は0ポイント */
  rows.forEach(r => { r.pt = r.sc <= 0 ? 0 : n <= 1 ? 10 : 1 + Math.round(9 * (n - r.rk) / (n - 1)); });
  return rows;
}
function roundLabel() {
  if (!room || !room.test) return '';
  const sr = room.sr;
  return sr ? T('{n}回戦の{i}回目', { n: sr.rounds, i: room.test.n }) : T('ふつう');
}
function marksHTML(mk) { return `<div class="marks">${mk.map((x, i) => `<span>${i + 1}${x > 0 ? PP.maruS('m' + i) : PP.batsuS('b' + i)}${x > 0 && x < 10 ? `<small>${x}</small>` : ''}</span>`).join('')}</div>`; }
function drawResult() {
  page = 'result'; stopTest();
  const solo1 = tst && tst.solo, mine = solo1 ? tst.mine : (room && room.ans && room.ans[me.id]), qs = solo1 ? tst.qs : room.test.qs, max = qs.length * 10;
  const g = solo1 ? tst.g : room.test.g, s = solo1 ? tst.s : room.test.s;
  const full = mine && mine.sc === max;
  let head = `<div class="hd"><div class="ttl">${testTitle(g, s)}<small>${solo1 ? T('ひとりで練習') : roundLabel()}</small></div>${logo(false)}</div>`;
  let body = '';
  if (mine) body += `<div class="score ${full ? 'full' : ''}">${full ? `<span class="hm2">${PP.hanamaru(46, PP.RED, 2.2)}</span>` : ''}<b>${mine.sc}</b><i>/${max}</i>${PP.dline('dl')}</div>
<div class="time">${T('{t}で提出', { t: `<b>${mmss(mine.t)}</b>` })}</div>${marksHTML(mine.mk)}`;
  else body += `<div class="score none">${T('この回は見学です')}</div>`;
  if (solo1) {
    guard('game', () => home());
    body += `<div class="btns"><button class="btn" id="rv"><span>${T('答え合わせ')}</span></button><button class="btn main" id="ag"><span>${T('もう一度')}</span></button></div><div class="btns"><button class="btn" id="bk"><span>${T('学年と教科を選ぶ')}</span></button></div>`;
    app.innerHTML = `<div class="result solo">${head}${body}</div>`;
    $('rv').onclick = () => { rv = { i: 0 }; drawReview(); };
    $('ag').onclick = () => startSolo(tst.g, tst.s);
    $('bk').onclick = () => { tst = null; home(); };
    return;
  }
  guard('room', leave);
  const rows = ranking(room.ans), sr = room.sr;
  body += `<div class="memo rank"><div class="mh"><span>${T('順位')}</span><span>${sr ? T('時間 ・ 点数 ・ ポイント') : T('時間 ・ 点数')}</span></div>${rows.map(r => `<div class="r"><span class="rk">${r.rk === 1 ? PP.ring(PP.RED, 'rk' + r.u, 2) : ''}${r.rk}</span>${PP.seal(colorOf(r.u), r.nm || pname(r.u))}<span class="nm"><span class="${r.u === me.id ? 'me' : ''}" style="color:${colorOf(r.u)}">${esc(r.nm || pname(r.u))}${r.u === me.id ? T('(自分)') : ''}</span></span><span class="tm">${mmss(r.t)}</span><span class="sc">${r.sc}</span>${sr ? `<span class="pt">+${r.pt}</span>` : ''}</div>`).join('')}</div>`;
  const host = isHost();
  body += `<div class="btns"><button class="btn" id="rv" ${mine || rows.length ? '' : 'disabled'}><span>${T('答え合わせ')}</span></button>${host ? `<button class="btn main" id="nx"><span>${T('次へ')}</span></button>` : ''}</div>
<div class="wait">${host ? (sr ? T('「次へ」で合計ポイントの表に進みます。') : T('「次へ」でロビーにもどります。')) : T('管理者が「次へ」を押すのを待っています')}</div>
<div class="bot"><button class="btn xs" id="lv"><span>${T('ルームを出る')}</span></button></div>`;
  app.innerHTML = `<div class="result">${head}${body}</div>`;
  $('rv').onclick = () => { rv = { i: 0 }; drawReview(); };
  $('lv').onclick = leave;
  if (host) $('nx').onclick = () => nextFromResult(rows);
}
/* 管理者が「次へ」: ふつうはロビーへ。公式戦は、この回のポイントを記録して合計の表へ(最後の回なら優勝の画面へ) */
function nextFromResult(rows) {
  const sr = room.sr;
  if (!sr) return ref.update({ state: 'lobby', test: null, ans: null, prog: null });
  const n = room.test.n, pts = {}, nm = {};
  rows.forEach(r => { pts[r.u] = r.pt; nm[r.u] = r.nm || pname(r.u); });
  const up = { ['sr/hist/' + n]: { g: room.test.g, s: room.test.s, pts, nm }, state: n >= sr.rounds ? 'final' : 'table' };
  ref.update(up);
}

/* ===== みんなの答え(答え合わせ)。それぞれが好きにめくる ===== */
function inkSVG(enc, cls) {
  /* 1字ずつの線を、横にならべる */
  const chars = String(enc || '').split(';').filter(Boolean);
  if (!chars.length) return `<span class="blank">${T('(白紙)')}</span>`;
  const W = 109, g = chars.map((c, i) => `<path transform="translate(${i * W},0)" d="${Ink.svgPath(Ink.dec(c))}"/>`).join('');
  return `<svg class="${cls || 'hwc'}" viewBox="-6 -6 ${chars.length * W + 12} ${W + 12}" preserveAspectRatio="xMidYMid meet"><g fill="none" stroke="#2b2f3a" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round">${g}</g></svg>`;
}
function handHTML(q, a, i) {
  const ink = a.ink && a.ink[i], v = a.v && a.v[i];
  if (q.k === 'kanji') return `<svg class="kj" viewBox="0 0 109 109"><g stroke-dasharray="4 5">${PP.line(54.5, 3, 54.5, 106, '#d4dae4', 1, .2)}${PP.line(3, 54.5, 106, 54.5, '#d4dae4', 1, .2)}</g><path d="${Ink.svgPath(Ink.dec(ink))}" fill="none" stroke="#2b2f3a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (q.k === 'bunsu') { const [x, y] = String(ink || '').split('|'); return `<span class="hfr">${inkSVG(x, 'hws')}<hr>${inkSVG(y, 'hws')}</span>`; }
  if (q.k === 'amari') { const [x, y] = String(ink || '').split('|'); return `<span class="ham">${inkSVG(x, 'hws')}<small>${T('あまり')}</small>${inkSVG(y, 'hws')}</span>`; }
  return inkSVG(ink) + (v ? `<span class="rd">${esc(v)}</span>` : '');
}
/* お手本の漢字(押すと書き順のアニメ) */
function modelSVG(ch, anim) {
  const S = Ink.model(ch), n = S.length;
  return `<svg class="mdl ${anim ? 'anim' : ''}" viewBox="0 0 109 109">${S.map((p, k) => `<path pathLength="1" style="animation-delay:${(k * .55).toFixed(2)}s" d="M${p.map(([x, y]) => x + ',' + y).join('L')}"/>`).join('')}</svg><span class="sn">${T('{n}画', { n })}</span>`;
}
function drawReview(anim) {
  page = 'review';
  const solo1 = tst && tst.solo && !room, qs = solo1 ? tst.qs : room.test.qs, i = rv.i, q = qs[i];
  const ansAll = solo1 ? { [me.id]: tst.mine } : (room.ans || {}), mine = ansAll[me.id];
  const users = Object.keys(ansAll).sort((a, b) => (a === me.id ? -1 : b === me.id ? 1 : 0) || pname(a).localeCompare(pname(b)));
  const okN = users.filter(u => (ansAll[u].mk || [])[i] > 0).length, ordN = users.filter(u => (ansAll[u].mk || [])[i] === 10).length;
  const g = solo1 ? tst.g : room.test.g, s = solo1 ? tst.s : room.test.s;
  const nums = `<div class="nums ${qs.length > 10 ? 'two' : ''}">${qs.map((x, k) => {
    const ok = mine && (mine.mk || [])[k] > 0, cur = k === i, c = cur ? PP.RED : ok ? PP.INK : '#9aa6bd';
    return `<button data-q="${k}">${PP.rectSvg(c, cur ? 2.2 : 1.3, ok ? '#ffe0dc' : '#e9ecf1', '', 'r' + k)}<i style="color:${cur ? PP.RED : ok ? PP.INK : '#8a93a6'}">${k + 1}</i></button>`;
  }).join('')}</div>`;
  const qt = q.k === 'kanji' ? `<span class="sen">${esc(q.sen).replace(/\[([^\]]+)\]/g, '<u>$1</u>')}</span>` : q.t + (q.ch ? `<div class="chs sm">${q.ch.map(c => `<div>${esc(c)}</div>`).join('')}</div>` : '');
  const cor = q.k === 'kanji'
    ? `<div class="cor">${T('正解')}<b>${esc(q.a[0])}</b><span class="mdw"><button class="bx" id="pl">${modelSVG(q.a[0], anim)}</button><button class="pl" id="pl2">${T('▶ 書き順')}</button></span></div>
<div class="cor c2"><span class="ok">${T('正解 {a}/{b}人', { a: `<i>${okN}</i>`, b: users.length })}${users.length > 1 ? T('(書き順も合っていたのは{n}人)', { n: ordN }) : ''}</span></div>`
    : `<div class="cor">${T('正解')}<b>${answerText(q)}</b><span class="ok">${T('正解 {a}/{b}人', { a: `<i>${okN}</i>`, b: users.length })}</span></div>`;
  const cards = users.map((u, k) => {
    const a = ansAll[u], pt = (a.mk || [])[i] || 0, rot = [-1, .8, .5, -.7, 1, -.4, .6, -.9][k % 8];
    const nm = u === me.id ? T('自分') : esc(a.nm || pname(u));
    return `<div class="cd" style="transform:rotate(${rot}deg)"><div class="who">${PP.seal(colorOf(u), a.nm || pname(u))}<span class="${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${nm}</span><span class="pt">${pt}</span></div>
<div class="hw">${handHTML(q, a, i)}${pt > 0 ? PP.maru('o' + u + i) : PP.batsu('x' + u + i)}${q.k === 'kanji' && (a.ko || [])[i] ? `<span class="ng">${T('書き順 −2')}</span>` : ''}</div></div>`;
  }).join('');
  app.innerHTML = `<div class="review"><div class="hd"><div class="ttl">${T('みんなの答え')}<small>${testTitle(g, s)}</small></div><button class="bk" id="bk">${T('結果にもどる')}</button></div>
${nums}<div class="q2"><b>${i + 1}</b>${tst && tst.s === 'all' || s === 'all' ? `<span class="sb">${subjName(q.s)}</span>` : ''}${qt}</div>${cor}
<div class="cards ${q.k === 'kanji' ? 'k' : ''} ${users.length === 1 ? 'one' : ''}">${cards}</div>
<div class="nav"><button class="btn" id="pv" ${i ? '' : 'disabled'}><span>${T('← 前の問題')}</span></button><button class="btn" id="nv" ${i < qs.length - 1 ? '' : 'disabled'}><span>${T('次の問題 →')}</span></button></div></div>`;
  guard(solo1 ? 'game' : 'room', () => drawResult());
  app.querySelectorAll('.nums button').forEach(b => b.onclick = () => { rv.i = +b.dataset.q; drawReview(); });
  $('bk').onclick = () => { rv = null; drawResult(); };
  $('pv').onclick = () => { rv.i--; drawReview(); };
  $('nv').onclick = () => { rv.i++; drawReview(); };
  if ($('pl')) $('pl').onclick = $('pl2').onclick = () => drawReview(true);
  window.scrollTo(0, 0);
}

/* ===== 公式戦の合計ポイント・優勝 ===== */
function totals() {
  const sr = room.sr || {}, hist = sr.hist || {}, us = {};
  Object.keys(hist).filter(n => hist[n]).forEach(n => { const h = hist[n]; Object.entries(h.pts || {}).forEach(([u, p]) => { us[u] = us[u] || { u, nm: (h.nm || {})[u], per: {}, t: 0 }; us[u].per[n] = p; us[u].t += p; }); });
  plist().forEach(([u, p]) => { us[u] = us[u] || { u, nm: p.name, per: {}, t: 0 }; });
  const rows = Object.values(us).sort((a, b) => b.t - a.t);
  rows.forEach((r, i) => { r.rk = i && r.t === rows[i - 1].t ? rows[i - 1].rk : i + 1; r.nm = pname(r.u) !== '？' ? pname(r.u) : r.nm || '？'; });
  return rows;
}
function drawTable(final) {
  page = final ? 'final' : 'table'; stopTest(); guard('room', leave);
  const sr = room.sr || { rounds: 3, hist: {} }, hist = sr.hist || {}, done = Object.keys(hist).filter(n => hist[n]).length, rows = totals(), host = isHost();
  const tbl = `<div class="memo tbl"><div class="r h"><span class="rk"></span><span class="nm">${T('合計ポイント')}</span>${Array.from({ length: sr.rounds }, (_, i) => `<span class="c">${i + 1}</span>`).join('')}<span class="tt">${T('合計')}</span></div>${rows.map(r => `<div class="r"><span class="rk">${r.rk === 1 ? PP.ring(PP.RED, 'tr' + r.u, 2) : ''}${r.rk}</span>${PP.seal(colorOf(r.u), r.nm)}<span class="nm"><span class="${r.u === me.id ? 'me' : ''}" style="color:${colorOf(r.u)}">${esc(r.nm)}</span></span>${Array.from({ length: sr.rounds }, (_, i) => i < done ? `<span class="c">${r.per[i + 1] ?? 0}</span>` : `<span class="c no">-</span>`).join('')}<span class="tt">${r.t}</span></div>`).join('')}</div>`;
  const list = Object.keys(hist).filter(n => hist[n]).sort((a, b) => a - b).map(n => T('{n}回目 {t}', { n, t: testTitle(hist[n].g, hist[n].s) })).join(' / ');
  let top = '', bt = '', note = '';
  if (final) {
    const win = rows.filter(r => r.rk === 1);
    top = `<div class="win">${PP.hanamaru(48, PP.RED, 2.4)}<div class="stps">${win.map(w => PP.seal(colorOf(w.u), w.nm)).join('')}</div><div class="wn">${win.map(w => `<span style="color:${colorOf(w.u)}">${esc(w.nm)}</span>`).join('・')}</div><div class="wp"><b>${win[0] ? win[0].t : 0}</b>${T('ポイント')}</div><div class="tag win2">${win.length > 1 ? T('同率優勝！') : T('優勝！')}</div></div>${PP.confetti()}`;
    note = T('合計が同じなら、同率優勝です。');
    bt = host ? `<button class="btn main wide" id="go"><span>${T('ロビーにもどる')}</span></button>` : `<div class="wait">${T('管理者が「ロビーにもどる」を押すのを待っています')}</div>`;
  } else {
    note = list + '<br>' + T('次は {n}回目。管理者が学年と教科を選びます。', { n: done + 1 });
    bt = host ? `<button class="btn main wide" id="go"><span>${T('{n}回目の設定へ', { n: done + 1 })}</span></button>` : `<div class="wait">${T('管理者が次の回の設定をしています')}</div>`;
  }
  app.innerHTML = `<div class="standings ${final ? 'fin' : ''}"><div class="hd"><div class="ttl">${T('公式戦 {n}回戦', { n: sr.rounds })}<small>${final ? T('おわり') : T('{n}回目まで おわり', { n: done })}</small></div>${logo(false)}</div>
${top}${tbl}<div class="note">${note}</div><div class="btns">${bt}</div><div class="bot"><button class="btn xs" id="lv"><span>${T('ルームを出る')}</span></button></div></div>`;
  $('lv').onclick = leave;
  if (host) $('go').onclick = () => ref.update(final ? { state: 'lobby', sr: null, test: null, ans: null, prog: null } : { state: 'lobby', test: null, ans: null, prog: null });
}

/* ===== ロビー ===== */
function drawLobby() {
  page = 'lobby'; stopTest(); tst = null; rv = null; guard('room', leave);
  const host = isHost(), ps = plist(), hid = (ps[0] || [])[0], st = room.set || {}, sr = room.sr;
  const mode = sr ? 'official' : st.mode || 'normal', rounds = sr ? sr.rounds : st.rounds || 3, g = st.g || 3, subs = subjectsOf(g), s = subs.includes(st.s) ? st.s : 'san';
  const next = sr ? Object.keys(sr.hist || {}).filter(n => sr.hist[n]).length + 1 : 1;
  const pick = (k, v, label, sel, dis) => `<button class="pk ${dis ? 'off' : ''}" data-k="${k}" data-v="${v}" ${!host || dis ? 'disabled' : ''}>${label}${sel ? PP.ring(PP.RED, k + v, 2.2) : ''}</button>`;
  app.innerHTML = `<div class="lobby"><div class="hd">${logo(false)}<div class="tag rid">${T('ルームID')}<b>${esc(code)}</b></div></div>
<div class="memo mem"><div class="mh">${T('メンバー {n}/8', { n: ps.length })}</div><div class="ms">${ps.map(([u, p]) => `<div class="p">${PP.seal(colorOf(u), p.name)}<span class="${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${esc(p.name)}${u === me.id ? T('(自分)') : ''}</span>${u === hid ? PP.crown : ''}</div>`).join('')}</div></div>
<div class="set"><span class="ttl">${host ? T('設定(管理者)') : T('設定')}</span>
<div class="row"><i>${T('形式')}</i><div class="pick">${pick('mode', 'normal', T('ふつう'), mode === 'normal', !!sr)}${pick('mode', 'official', T('公式戦'), mode === 'official', !!sr)}</div></div>
${mode === 'official' ? `<div class="row"><i>${T('回数')}</i><div class="pick">${[3, 5, 7].map(v => pick('rounds', v, T('{n}回戦', { n: v }), v === rounds, !!sr)).join('')}</div></div>` : ''}
<div class="row"><i>${T('学年')}</i><div class="pick">${[1, 2, 3, 4, 5, 6].map(v => pick('g', v, T('{g}年', { g: v }), v === g)).join('')}</div></div>
<div class="row"><i>${T('教科')}</i><div class="pick">${['koku', 'san', 'ri', 'sha', 'ei', 'all'].map(v => pick('s', v, subjName(v), v === s, !subs.includes(v))).join('')}</div></div>
<div class="note">${mode === 'official' ? T('公式戦は、1回ごとに学年と教科を選びます。') + '<br>' : ''}${s === 'all' ? (g >= 5 ? T('小5・小6の全教科は5教科×3問・15問。') : T('小3・小4の全教科は4教科×4問・16問。')) : ''}${T('時間は5分。')}</div></div>
${host ? `<button id="st" class="btn main wide"><span>${mode === 'official' ? T('スタート({n}回目)', { n: next }) : T('スタート')}</span></button>` : `<div class="wait">${T('管理者がスタートするのを待っています')}</div>`}
<div class="bot"><button id="lv" class="btn xs"><span>${T('ルームを出る')}</span></button></div></div>`;
  $('lv').onclick = leave;
  if (!host) return;
  app.querySelectorAll('.pk').forEach(b => b.onclick = () => {
    const k = b.dataset.k, v = b.dataset.v, up = {};
    up[k] = k === 'mode' ? v : +v;
    if (k === 'g' && !subjectsOf(+v).includes(s)) up.s = 'san';
    if (k === 's') up.s = v;
    ref.child('set').update(up);
  });
  $('st').onclick = () => {
    const seed = Math.floor(Math.random() * 1e9), qs = buildTest(g, s, seed);
    const pl = {}; ps.forEach(([u]) => pl[u] = 1);
    const up = { state: 'test', ans: null, prog: null, test: { n: mode === 'official' ? next : ((room.test && room.test.n) || 0) + 1, g, s, seed, qs, pl, at: firebase.database.ServerValue.TIMESTAMP } };
    if (mode === 'official' && !sr) up.sr = { rounds, hist: {} };
    ref.update(up);
  };
}
/* テスト中に入ってきた人: 次の回から */
function drawWatch() {
  page = 'watch'; guard('room', leave);
  app.innerHTML = `<div class="waitp"><div class="hd"><div class="ttl">${testTitle(room.test.g, room.test.s)}<small>${roundLabel()}</small></div>${logo(false)}</div>
<div class="wtx">${PP.pencil}${T('いまテスト中です。次の回から参加できます。')}</div><div class="bot"><button class="btn xs" id="lv"><span>${T('ルームを出る')}</span></button></div></div>`;
  $('lv').onclick = leave;
}

/* ===== オンライン: ルームを作る・入る・出る ===== */
async function enter(create) {
  saveName();
  if (!me.name) { $('er').textContent = T('なまえを入れてね'); return; }
  $('mk').disabled = $('jn').disabled = true;
  try {
    let c = $('cd').value.trim();
    if (create) { for (let i = 0; i < 20; i++) { c = String(1000 + Math.floor(Math.random() * 9000)); if (!(await db.ref('sa-rooms/' + c).get()).exists()) break; } }
    else {
      if (!/^\d{4}$/.test(c)) throw T('ルームIDは4けたの数字だよ');
      const r = (await db.ref('sa-rooms/' + c).get()).val();
      if (!r) throw T('ルームがありません');
      const ps = r.players || {};
      if (!ps[me.id] && Object.keys(ps).length >= 8) throw T('満員です(8人まで)');
    }
    code = c; ref = db.ref('sa-rooms/' + c);
    if (create) await ref.set({ state: 'lobby', set: { mode: 'normal', rounds: 3, g: +(LS.get('sa-g') || 3), s: 'san' } });
    const pr = ref.child('players/' + me.id);
    if ((await pr.get()).exists()) await pr.update({ name: me.name });
    else await pr.set({ name: me.name, joined: firebase.database.ServerValue.TIMESTAMP });
    myJoined = (await pr.child('joined').get()).val() || Date.now();
    LS.set('sa-room', c); LS.set('sa-in', '1'); odSet = false; readd = false; gone = {}; tst = null; rv = null; solo = null;
    ref.on('value', s => { room = s.val(); onRoom(); });
  } catch (e) {
    if (typeof e !== 'string') console.warn(e);
    const er = $('er'); if (!er) return;
    er.textContent = typeof e === 'string' ? e : T('つながりませんでした。もう一度ためしてね');
    $('mk').disabled = $('jn').disabled = false;
  }
}
function cleanup() { try { ref && ref.off(); } catch (e) { } ref = null; room = null; odSet = false; stopTest(); tst = null; rv = null; LS.del('sa-in'); LS.del('sa-t'); }
/* 読み直したとき: 前に入っていたルームへ自動で入り直す(自分で出たときは sa-in が消えているので戻らない) */
function autoEnter() { if (!db || LS.get('sa-in') !== '1' || !LS.get('sa-room') || !me.name || !$('cd')) return; LS.del('sa-in'); enter(false); }
async function leave() {
  const r = ref, alone = plist().filter(([id]) => id !== me.id).length === 0;
  cleanup(); home();
  try { await r.child('players/' + me.id).onDisconnect().cancel(); if (alone) { await r.remove(); return; } await r.child('players/' + me.id).remove(); } catch (e) { console.warn(e); }
}

/* ルームのデータが変わったら */
function onRoom() {
  if (!ref) return;
  if (!room) { cleanup(); return home(T('ルームが閉じました')); }
  /* 回線が切れて消えていたら、自分を入れ直す */
  if (!(room.players && room.players[me.id])) {
    if (!readd) { readd = true; ref.child('players/' + me.id).set({ name: me.name, joined: myJoined }).then(() => { readd = false; odSet = false; }).catch(() => { readd = false; }); }
    return;
  }
  if (!odSet) { ref.child('players/' + me.id).onDisconnect().remove(); odSet = true; }
  watchGone();
  const st = room.state;
  if (st === 'test' && room.test) {
    const t = room.test, key = code + ':' + t.n + ':' + t.seed, at = typeof t.at === 'number' ? t.at : null;
    if (!at) return;
    if (room.ans && room.ans[me.id]) { if (!tst || tst.key !== key) tst = { key, g: t.g, s: t.s, qs: t.qs, at, n: t.n, sent: true, a: [] }; drawWait(); return hostCheck(); }
    if (!tst || tst.key !== key) {
      /* 始まってから入ってきた人(始まりの時刻より後に入った)は見学 */
      if (!(t.pl && t.pl[me.id])) { drawWatch(); return hostCheck(); }
      beginTest({ g: t.g, s: t.s, seed: t.seed, qs: t.qs, at, n: t.n });
    } else if (tst.sent) drawWait();
    else updatePpl();
    return hostCheck();
  }
  if (st === 'result') { if (page === 'review' && rv) return drawReview(); return drawResult(); }
  if (st === 'table') return drawTable(false);
  if (st === 'final') return drawTable(true);
  drawLobby();
}
/* 管理者: 全員が提出したか、5分(+少し)たったら、結果へ */
/* テストを受けている人(始まったときにいた人)が全員提出したか、5分(+少し)たったら、管理者が結果へ進める。
   接続が切れた人は60秒待つ(戻ってこなければ、その人は待たない) */
function hostCheck() {
  if (!ref || !room || room.state !== 'test' || !isHost() || !room.test || typeof room.test.at !== 'number') return;
  const ans = room.ans || {}, pl = room.players || {}, now = Date.now();
  const ps = Object.keys(room.test.pl || {}).length ? Object.keys(room.test.pl) : Object.keys(pl);
  const allIn = ps.length && ps.every(u => ans[u] || (!pl[u] && gone[u] && now - gone[u] >= GONE_WAIT));
  if (allIn || nowS() > room.test.at + DUR + 8000) ref.update({ state: 'result' });
}
/* 抜けた人を見つけた時刻(戻ってきたら消す) */
function watchGone() {
  const pl = room.players || {}, now = Date.now();
  Object.keys((room.test && room.test.pl) || {}).forEach(u => { if (pl[u]) delete gone[u]; else gone[u] = gone[u] || now; });
}
/* テスト中の時計で、管理者は結果に進めるか見る */
setInterval(() => { if (room && room.state === 'test') hostCheck(); }, 1000);

/* ===== はじめに: Firebase につなぐ(だめでも、ひとりで練習はできる) ===== */
function boot() {
  if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)'));
  try {
    firebase.initializeApp(firebaseConfig);
    /* App Check: このサイトから来たアクセスだと証明する(サイトキーは公開してよいもの。失敗してもゲームは続ける) */
    try { firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(APP_CHECK_KEY), true); } catch (e) { console.warn('App Check', e); }
    db = firebase.database();
    db.ref('.info/serverTimeOffset').on('value', s => { off = s.val() || 0; });
  } catch (e) { console.warn(e); db = null; return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)')); }
  app.innerHTML = `<div class="loading">${logo(true)}<p>${T('接続中…')}</p></div>`;
  /* 見えない匿名ログイン。uid をそのままプレイヤーのIDにする */
  let started = false;
  const go = () => { if (started) return; started = true; home(); autoEnter(); };
  try { firebase.auth().signInAnonymously().then(c => { if (c && c.user && c.user.uid) me.id = c.user.uid; }).catch(e => console.warn('ログインできませんでした', e)).then(go); } catch (e) { go(); }
  setTimeout(go, 8000);
}
boot();
