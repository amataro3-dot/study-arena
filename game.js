/* ===== Study Arena: 手書きでテスト、みんなで競争! =====
   見た目はノート風(ノートシリーズ。テーマの色は赤ペン)。線や丸の部品は paper.js(PP)
   手書きの読み取りと漢字の判定は ink.js(Ink)、問題は questions.js(SAQ)と math.js(SAMath)
   データの場所(Firebase Realtime Database。Muddy's Games の共通プロジェクト)
   sa-rooms/<ルームID 4けた>
     state: lobby(ロビー) / team(ダブルス・4人でチャレンジ。team.js) / test(テスト中) / result(1回ごとの結果) / table(公式戦の合計ポイント) / final(優勝)
     players/<uid>: {name, joined}  先に入った人が管理者。8人まで
     set: {mode: 'normal'|'official', rounds: 3|5|7, g: 学年, s: 教科}  管理者が決める
     sr: 公式戦のとちゅう {rounds, hist/<回>: {g, s, pts/<uid>: ポイント, nm/<uid>: 名前}}
     test: {n: 何回目か, g, s, seed, qs: [問題], at: 始まった時刻(サーバーの時刻)}
     prog/<uid>: 答えた問題の数(テスト中、ほかの人に見せる)
     ans/<uid>: {sc: 点数, t: 提出までの時間(ms), mk: [1問ずつの点], v: [答えの字], ink: [書いた線。算数は計算メモの線(Ink.encM)]}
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

/* ===== 最近出た問題(v=21。2026-12-23) =====
   この端末で出た問題の番号を、種類ごと(「3-ri」など)に、新しいものが後ろになるように覚えておく(ひとりで練習も、ルームも)。
   テストを作るとき、その種類の問題の数の SEEN_R(6割)までの最近の問題は出さない。それより前に出た問題は、また出る。
   ルームでは、テストを始める管理者の端末が覚えているものを使う */
const SEEN_R = .6, seenKey = id => id.replace(/-\d+$/, '');
function seenAll() { try { const o = JSON.parse(LS.get('sa-seen') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
function markSeen(qs) {
  const o = seenAll();
  qs.forEach(q => { if (!q.id || q.s === 'san') return; const k = seenKey(q.id), l = (Array.isArray(o[k]) ? o[k] : []).filter(x => x !== q.id); l.push(q.id); o[k] = l.slice(-150); });
  LS.set('sa-seen', JSON.stringify(o));
}

/* ===== テストを作る(同じ種・同じ seen なら同じテスト) ===== */
function buildTest(g, s, seed, seen = {}) {
  const R = SAMath.rng(seed);
  /* くじ引きで n 問。最近出た問題は後回し(足りないときだけ、前に出た順に使う) */
  const pick = (list, n) => {
    const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const old = a.length ? seen[seenKey(a[0].id)] : null, m = Math.floor(a.length * SEEN_R);
    if (!Array.isArray(old) || !old.length || !m) return a.slice(0, n);
    const at = new Map(old.slice(-m).map((id, i) => [id, i + 1])), ord = q => at.get(q.id) || 0;
    return a.sort((x, y) => ord(x) - ord(y)).slice(0, n);
  };
  const one = (sub, n, kanjiOnly) => {
    let qs;
    if (sub === 'san') qs = SAMath.make(g, n, seed + 7);
    else if (sub === 'koku') qs = kokuMix(g, n, kanjiOnly, pick);
    else qs = pick(SAQ.pool(g, sub), n);
    return qs.map(q => Object.assign({}, q, { s: sub }));
  };
  if (s !== 'all') return one(s, NQ[s]);
  /* 全教科: 小3・小4は 国算理社 4問ずつ、小5・小6は 国算理社英 3問ずつ。国語は漢字だけ */
  const subs = g >= 5 ? ['koku', 'san', 'ri', 'sha', 'ei'] : ['koku', 'san', 'ri', 'sha'], per = g >= 5 ? 3 : 4;
  return subs.flatMap(sub => one(sub, per, sub === 'koku'));
}

/* 国語のテストの中わけ。10問なら 漢字の書き取り3・熟語2・読みがな2・ほか3。
   全教科(漢字だけ)は 3問なら 1・1・1、4問なら 2・1・1。足りない種類は、漢字の書き取りでうめる */
function kokuMix(g, n, kanjiOnly, pick) {
  const want = kanjiOnly ? { kanji: n - 2, juku: 1, yomi: 1 } : { kanji: 3, juku: 2, yomi: 2, koku: n - 7 };
  const out = [], used = new Set();
  Object.entries(want).forEach(([k, m]) => pick(SAQ.pool(g, k), m).forEach(q => { out.push(q); used.add(q.id); }));
  if (out.length < n) out.push(...pick(SAQ.pool(g, 'kanji').filter(q => !used.has(q.id)), n - out.length));
  return out;
}
/* 書き取り(1字・熟語)。大きいマスに漢字を書く問題 */
const isKj = q => q.k === 'kanji' || q.k === 'juku';
/* ボタンで答える問題(v=16): 数字(kazu・bunsu・amari)は 0〜9 のボタン、選ぶ問題(kigou)は ア〜エ のボタン。手書きの読み取りは使わない */
const isNum = q => q.k === 'kazu' || q.k === 'bunsu' || q.k === 'amari', isTap = q => isNum(q) || q.k === 'kigou';
const hasMemo = q => isNum(q) && q.s === 'san';   /* 計算メモのわくを出すのは算数だけ */
const senHTML = sen => esc(sen).replace(/\[([^\]]+)\]/g, '<u>$1</u>');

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
  if (q.k === 'bunsu') {
    /* 約分しなくても〇だけど、約分できるときは、約分した形も見せる(v=35) */
    const fr = ([n, d]) => +d === 1 ? esc(n) : `<span class="fr"><i>${esc(n)}</i><i>${esc(d)}</i></span>`, r = SAMath.reduce(q.a[0]);
    return fr(q.a[0]) + (r ? `<span class="yb">${T('約分すると')} ${fr(r)}</span>` : '');
  }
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
const ALL_KANJI = () => Object.keys(Ink._DB).filter(c => SAQ.isKanji(c) && !Ink.isX(c));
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
/* 正解がカタカナだけの問題(理科・社会は、ひらがなで書いても〇なので、ひらがなも候補に入っている) */
const kataOnly = q => q.k === 'kana' && q.a.every(a => !/[\u3041-\u3096\u4e00-\u9fff]/.test(a));
/* 書いた1字を読む。英語は小文字で出す */
function readR(q, strokes, dot) {
  const r = Ink.read(strokes, candsOf(q), { dot, two: kataOnly(q) });
  if (q.k === 'eigo' && r.ch && r.ch !== '?') r.ch = r.ch.toLowerCase();
  return r;
}
const readChar = (q, strokes) => readR(q, strokes, q.k === 'kazu').ch;
/* 答えが i で始まる英語(ice など)で、1文字目が縦線1本なら、大文字の I とみる(「l」と形では見分けられない。v=39) */
function capI(q, ch, strokes) {
  if (q.k !== 'eigo' || ch !== 'l' || strokes.length !== 1 || !q.a.some(a => /^i/i.test(a))) return ch;
  const xs = strokes[0].map(p => p[0]), ys = strokes[0].map(p => p[1]);
  return Math.max(...xs) - Math.min(...xs) < .4 * (Math.max(...ys) - Math.min(...ys)) ? 'i' : ch;
}

/* ===== スラスラ書き(横長のわくに続けて書く。2026-12-18) =====
   書くたびに、わくの線を全部 1字ずつに分けて読みなおす(Ink.segment)。答えのらんには読んだ字がすぐ出る。
   a.raw: スラスラ書きの線など。1つのらんなら {s, b, bc, sm}、分数・あまりなら [{…}, {…}](らんごと)
     s: わくの線 / b, bc: スラスラ書きの前から答えのらんにあった字と、その線 / sm: 小さい字にした字(線の名前 → 1)
   1字ずつ書いたり消したりしたら raw はすてる(次にスラスラにしたとき、そのときの答えが b になる) */
const isSmooth = () => LS.get('sa-mode') !== 'one';
const isTwo = q => q.k === 'bunsu' || q.k === 'amari';
const getV = (q, a, k) => isTwo(q) ? ((Array.isArray(a.v) ? a.v : ['', ''])[k] || '') : (a.v || '');
const getC = (q, a, k) => isTwo(q) ? ((a.chars && a.chars.length === 2 && Array.isArray(a.chars[0]) ? a.chars : [[], []])[k]) : (a.chars || []);
function setVC(q, a, k, v, c) {
  if (isTwo(q)) {
    a.v = Array.isArray(a.v) ? a.v.slice() : ['', '']; a.chars = a.chars && a.chars.length === 2 && Array.isArray(a.chars[0]) ? a.chars.slice() : [[], []];
    a.v[k] = v; a.chars[k] = c;
  } else { a.v = v; a.chars = c; }
}
function rawOf(q, a, k, make) {
  let r = isTwo(q) ? (Array.isArray(a.raw) ? a.raw[k] : null) : (a.raw && !Array.isArray(a.raw) ? a.raw : null);
  if (!r && make) {
    r = { s: [], b: getV(q, a, k), bc: getC(q, a, k).slice(), sm: {} };
    if (isTwo(q)) { a.raw = Array.isArray(a.raw) ? a.raw : [null, null]; a.raw[k] = r; } else a.raw = r;
  }
  return r;
}
function dropRaw(q, a, k) { if (isTwo(q)) { if (Array.isArray(a.raw)) a.raw[k] = null; } else a.raw = null; }
const skey = p => p.length + ':' + p[0] + ':' + p[p.length - 1];
const gkey = (r, g) => g.idx.map(i => skey(r.s[i])).join('|');
const segCache = {};
const flipSmall = c => { const i = BIG.indexOf(c), j = SMALL.indexOf(c); return i >= 0 ? SMALL[i] : j >= 0 ? BIG[j] : c; };
/* 1字と決まった線の組(「小」を押した字。r.fx は線の名前の組)→ 線の番号の組 */
function fixedOf(r) {
  if (!r.fx || !r.fx.length) return [];
  const at = {}; r.s.forEach((p, i) => { at[skey(p)] = i; });
  return r.fx.map(g => g.map(k => at[k])).filter(g => g.every(i => i !== undefined));
}
/* わくの線を分けて読む → [{ch, idx, x0, x1}] */
function segOf(q, r) {
  if (!r || !r.s.length) return [];
  const seg = side => Ink.segment(r.s, s => readR(q, s, false), { side, dot: q.k === 'kazu', marks: !isTwo(q) && q.k !== 'kazu' && q.k !== 'eigo', fixed: fixedOf(r), cache: segCache[q.id] || (segCache[q.id] = {}), key: skey });
  /* 正解がカタカナだけの問題は、行ぜんぶをカタカナだけ・ひらがなだけの2通りで読んで、近いほうにする(「キャスター」が「キヤスれ」にならないように。v=25) */
  let gs;
  if (kataOnly(q)) { const k = seg('kata'), h = seg('hira'); gs = h.cost < k.cost ? h : k; } else gs = seg();
  gs.forEach(g => { if (r.sm[gkey(r, g)]) g.ch = flipSmall(g.ch); });
  if (gs.length && !r.b) gs[0].ch = capI(q, gs[0].ch, gs[0].idx.map(i => r.s[i]));
  return gs;
}
/* 読んだ字を答えのらんに入れる */
function segApply(q, a, k) {
  const r = rawOf(q, a, k, true), gs = segOf(q, r);
  setVC(q, a, k, r.b + gs.map(g => g.ch).join(''), r.bc.concat(gs.map(g => Ink.enc(Ink.toCell(g.idx.map(i => r.s[i]))))));
  return gs;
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
/* サーバーの時刻(テストプレイ用のページは Firebase がないので、この端末の時刻) */
const TS = () => typeof firebase === 'undefined' ? Date.now() : firebase.database.ServerValue.TIMESTAMP;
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
<div class="memo about"><h4>${T('Study Arena とは')}</h4><p>${T('小学1〜6年の国語・算数・理科・社会・英語のテストを、スマホに手書きで解いて点数を競います。漢字は書き順も点数に入ります。1つのルームに8人まで、ひとりでの練習もできます。')}${T('2人1組のダブルスと、4人でチャレンジもあります。')}</p></div>
${FOOT}</div>`;
  langSwitchInit(saveName);
  const keep = () => { saveName(); const cd = $('cd').value; return () => { $('cd').value = cd; }; };
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const r = keep(); LS.set('sa-g', b.dataset.g); home(err); r(); });
  app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const r = keep(); LS.set('sa-s', b.dataset.s); home(err); r(); });
  $('mk').onclick = () => enter(true);
  $('jn').onclick = () => enter(false);
  $('so').onclick = () => { saveName(); startSolo(g, s); };
  if (window.SATrial) SATrial.home();   /* テストプレイ用のページだけ(tools/trial.js) */
}
function saveName() { const el = $('nm'); const v = el && el.value.trim(); if (v) { me.name = v; LS.set('sa-name', v); } }

/* ===== ひとりで練習 ===== */
function startSolo(g, s) {
  solo = { g, s }; room = null;
  beginTest({ g, s, seed: Math.floor(Math.random() * 1e9), qs: buildTest(g, s, Math.floor(Math.random() * 1e9), seenAll()), at: Date.now(), n: 0, solo: true });
}

/* ===== テスト ===== */
/* tst: {key, g, s, qs, at, solo, i(見ている問題), a:[{v, ink, kst, pt, done}], fi(分数・あまりの、書いているらん), sent, pad, timer} */
function stopTest() { stopTeam(); if (tst) { clearInterval(tst.timer); tst.pad && tst.pad.stop(); } }
async function beginTest(t) {
  stopTest();
  const key = t.solo ? 'solo' + t.seed : code + ':' + t.n + ':' + t.seed;
  /* 読み直したとき: 答えたところまでを覚えておく */
  let saved = null; try { saved = JSON.parse(LS.get('sa-t') || 'null'); } catch (e) { }
  tst = { key, g: t.g, s: t.s, qs: t.qs, at: t.at, solo: !!t.solo, n: t.n, i: 0, fi: 0, sent: false, a: t.qs.map(() => ({ v: '', chars: [], kst: [], done: false })) };
  if (saved && saved.key === key && Array.isArray(saved.a)) { tst.a = saved.a; tst.i = saved.i || 0; }
  app.innerHTML = `<div class="loading">${logo(false)}<p>${T('テストを準備しています…')}</p></div>`;
  const gs = [...new Set([1, 2, 3, 4, 5, 6])];
  /* kanjix: 理科・社会の答えに使う、中学で習う漢字(v=36)。読めなくても、ひらがなでは答えられる */
  try { await Promise.all([Ink.loadGrades(gs), Ink.load('kanjix').catch(e => console.warn(e))]); } catch (e) { console.warn(e); }
  await Promise.race([loadAI(), new Promise(ok => setTimeout(ok, 4000))]);   /* AIが4秒で読めなければ、前の読み方(お手本とくらべる)で始める */
  if (!tst || tst.key !== key) return;
  markSeen(tst.qs);
  tst.timer = setInterval(tick, 250);
  drawTest();
}
const saveTest = () => { if (tst) LS.set('sa-t', JSON.stringify({ key: tst.key, a: tst.a, i: tst.i })); };
const left = () => tst.at + DUR - (tst.solo ? Date.now() : nowS());
function tick() {
  if (!tst) return;
  const el = $('tm'), l = left();
  if (el) el.textContent = mmss(l);
  if ($('btm')) $('btm').textContent = mmss(l);
  if (l <= 0 && !tst.sent) submit(true);
}
const answered = () => tst.a.filter(x => x.done).length;

/* 問題の文(漢字の書き取りは、文の [ ] を下線に) */
function qHTML(q, i) {
  const pts = T('({n}点)', { n: 10 });
  const tag = tst.s === 'all' ? `<span class="sb">${subjName(q.s)}</span>` : '';
  let body = q.sen ? `<p>${esc(q.t)}</p><p class="sen">${senHTML(q.sen)}</p>` : `<p class="${q.s === 'san' ? 'math' : ''}">${q.t}</p>`;
  if (q.ch && q.k !== 'kigou') body += `<div class="chs">${q.ch.map(c => `<div>${esc(c)}</div>`).join('')}</div>`;
  return `<div class="q ${q.sen ? 'qk' : ''}"><div class="no"><b>${i + 1}</b>${T('問目')}<small>${pts}</small>${tag}</div>${body}</div>`;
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

/* 答えのらん(手書き・数字のボタンの両方)。数字のボタンのときは、右に「答える」を置く */
function fieldHTML(q, a) {
  const end = isTap(q) ? `<button class="btn main ok1" id="ok"><span>${T('答える')}</span></button>` : '<button class="bs" id="bs">⌫</button>';
  const cur = '<i class="cur"></i>';
  /* 1字ずつ押せる(スラスラ書きで、その字を書き直す)。読めなかった字は赤い「?」 */
  const chs = txt => [...txt].map((c, i) => `<b data-c="${i}" class="${c === '?' ? 'bad' : ''}">${esc(c)}</b>`).join('');
  const box = (txt, on, k) => `<div class="box ${on ? 'on' : ''}" data-f="${k}">${PP.rectSvg(on ? PP.RED : PP.INK, on ? 2.2 : 1.6, '#fff', '', 'af' + k)}<span>${chs(txt)}</span>${on ? cur : ''}</div>`;
  if (q.k === 'bunsu') { const v = a.v || ['', '']; return `<div class="ans two"><label>${T('答え')}</label><div class="frac">${box(v[0], tst.fi === 0, 0)}<hr>${box(v[1], tst.fi === 1, 1)}</div>${end}</div>`; }
  if (q.k === 'amari') { const v = a.v || ['', '']; return `<div class="ans two"><label>${T('答え')}</label><div class="amr">${box(v[0], tst.fi === 0, 0)}<span>${T('あまり')}</span>${box(v[1], tst.fi === 1, 1)}</div>${end}</div>`; }
  return `<div class="ans"><label>${T('答え')}</label>${box(a.v || '', true, 0)}${end}</div>`;
}
/* 0〜9 のボタン。小数点は小3から、数字1つの答えのときだけ */
function keysHTML(q) {
  const dot = q.k === 'kazu' && tst.g >= 3, b = (k, t, c = '') => `<button class="btn ${c}" data-k="${k}"><span>${t || k}</span></button>`;
  return `<div class="keys ${dot ? '' : 'nd'}">${[1, 2, 3, 4, 5].map(n => b(n)).join('')}${dot ? b('.', '<i class="dt"></i>', 'fn') : b('bs', '⌫', 'fn')}${[6, 7, 8, 9, 0].map(n => b(n)).join('')}${dot ? b('bs', '⌫', 'fn') : ''}</div>`;
}
/* 選ぶ問題のボタン(選んだものを赤い丸でかこむ) */
function choiceHTML(q, a) {
  return `<div class="choi">${(q.ch && q.ch.length ? q.ch : ['ア', 'イ', 'ウ', 'エ']).map(c => {
    const k = c.trim()[0], t = c.trim().slice(1).trim(), on = a.v === k;
    return `<button class="btn ${on ? 'on' : ''}" data-c="${k}"><b>${k}${on ? PP.ring(PP.RED, 'ch' + k, 2.4) : ''}</b><span>${esc(t)}</span></button>`;
  }).join('')}</div>`;
}
function hintOf(q) {
  if (q.k === 'kigou') return T('答えのボタンを押して、「答える」を押します。');
  if (isTwo(q)) return T('らんを押すと、そのらんに数字を入れられます。') + (hasMemo(q) ? '<br>' + T('計算メモは点数に入りません。「みんなの答え」で見られます。') : '');
  if (isNum(q)) return hasMemo(q) ? T('計算メモは点数に入りません。「みんなの答え」で見られます。') : '';
  if (q.k === 'kanji') return T('形が合えば8点、書き順も合えば+2点。');
  if (q.k === 'juku') return T('1字ずつマスに書きます。1字5点(形が合えば4点、書き順も合えば+1点)。');
  const h = [isSmooth() ? T('横に続けて書けます。字を押すと、その字を書き直せます。') : T('1字書いて手を止めると、次の字に進みます。')];
  if (q.yomi) h.push(T('ひらがなで書きましょう。'));
  if (q.s === 'ri' || q.s === 'sha') { if (q.a.some(a => /[\u4e00-\u9fff]/.test(a))) h.push(T('ひらがなでも漢字でも正解です。')); else if (q.k === 'kana') h.push(T('ひらがなで書きましょう。')); }
  if (q.k === 'eigo') h.push(T('大文字でも小文字でも正解です。'));
  if (q.k === 'kana') h.push(T('小さい字(っ・ゃ など)は、書いてから「小」を押します。'));
  return h.join('<br>');
}
function drawTest() {
  if (!tst) return;
  page = 'test'; guard('game', quitTest);
  tst.flush = tst.back = tst.tapChar = null;
  const q = tst.qs[tst.i], a = tst.a[tst.i], kanji = q.k === 'kanji', juku = q.k === 'juku', all = answered() === tst.qs.length;
  const sub = tst.solo ? T('ひとりで練習') : roundLabel();
  const nums = numsHTML(tst.i, i => i === tst.i ? { line: PP.RED, w: 2.2, fill: tst.a[i].done ? '#ffe0dc' : '#fff' } : tst.a[i].done ? { line: PP.INK, w: 1.3, fill: '#ffe0dc' } : { line: '#9aa6bd', w: 1.3, fill: '#fff' });
  const smallBtn = q.k === 'kana' ? `<button class="btn" id="sm"><span>${T('小')}</span></button>` : '';
  const area = q.k === 'kigou'
    ? `${choiceHTML(q, a)}<button class="btn main go" id="ok"><span>${T('答える')}</span></button>`
    : isNum(q)
    ? `${fieldHTML(q, a)}${keysHTML(q)}${hasMemo(q) ? `<div class="mt"><span>${T('計算メモ')}</span><button class="btn xs" id="wd"><span>${T('広げる')}</span></button><button class="btn xs" id="un"><span>${T('1本もどす')}</span></button><button class="btn xs" id="cl"><span>${T('全部消す')}</span></button></div><div class="pad wide memop ${isTwo(q) || !tst.solo ? 'lo' : ''}" id="pad"></div>` : ''}`
    : juku
    ? `<div class="kpad jk"><div class="pad mid" id="pad0"></div><div class="pad mid" id="pad1"></div></div><div class="krow"><button class="btn" id="un"><span>${T('1画もどす')}</span></button><button class="btn" id="cl"><span>${T('全部消す')}</span></button></div><button class="btn main go" id="ok"><span>${T('答える')}</span></button>`
    : kanji
    ? `<div class="kpad"><div class="pad big" id="pad"></div></div><div class="krow"><button class="btn" id="un"><span>${T('1画もどす')}</span></button><button class="btn" id="cl"><span>${T('全部消す')}</span></button></div><button class="btn main go" id="ok"><span>${T('答える')}</span></button>`
    : isSmooth()
      ? `${fieldHTML(q, a)}${modeHTML()}<div class="pad wide" id="pad"></div><div class="krow">${smallBtn}<button class="btn" id="cl"><span>${T('全部消す')}</span></button><button class="btn main" id="ok"><span>${T('答える')}</span></button></div>`
      : `${fieldHTML(q, a)}${modeHTML()}<div class="padw"><div class="pad" id="pad"></div><div class="side"><button class="btn" id="nx"><span>${T('次の字')}</span></button>${smallBtn}<button class="btn main" id="ok"><span>${T('答える')}</span></button></div></div>`;
  app.innerHTML = `<div class="test ${hasMemo(q) ? 'memoq' : ''}">
<div class="hd"><div class="ttl">${testTitle(tst.g, tst.s)}<small>${sub}</small></div><div class="timer">${T('のこり')}<b id="tm">${mmss(left())}</b></div></div>
${pplHTML()}${nums}
${qHTML(q, tst.i)}${area}
${hasMemo(q) ? '' : `<div class="hint">${hintOf(q)}</div>`}
<div class="tbot"><button class="btn xs" id="qt"><span>${tst.solo ? T('やめる') : T('ルームを出る')}</span></button>${hasMemo(q) ? `<div class="hint">${hintOf(q)}</div>` : ''}${all ? `<button class="btn main sub" id="sb"><span>${T('提出')}</span></button>` : `<button class="btn xs" id="sb"><span>${T('提出')}</span></button>`}</div>
<div class="toast" id="toast"></div></div>`;
  app.querySelectorAll('.nums button').forEach(b => b.onclick = () => { commitPad(); tst.i = +b.dataset.q; tst.fi = 0; saveTest(); drawTest(); });
  $('qt').onclick = quitTest;
  $('sb').onclick = () => { commitPad(); if (answered() < tst.qs.length && !confirm(T('まだ答えていない問題があります。提出しますか？'))) return; submit(false); };
  tst.pad = null;
  if (isTap(q)) return drawTap(q, a);
  if (juku) return drawJuku(q, a);
  const padEl = $('pad'), S = kanji ? 236 : 212;
  app.querySelectorAll('.mode [data-m]').forEach(b => b.onclick = () => { commitPad(); LS.set('sa-mode', b.dataset.m); saveTest(); drawTest(); });
  /* 候補の字のお手本を、先に少しずつ用意しておく(最初の1字が おそくならないように) */
  if (!kanji) setTimeout(() => { try { const cs = candsOf(q).slice(); (function w() { const t = performance.now(); while (cs.length && performance.now() - t < 8) Ink.warm(cs.shift()); if (cs.length) setTimeout(w, 0); })(); } catch (e) { } }, 30);
  if (!kanji && isSmooth()) return drawSmooth(q, a, padEl);
  padEl.innerHTML = `${padFrame(S)}<svg class="pf" viewBox="0 0 ${S} ${S}"><g stroke-dasharray="5 5">${PP.line(S / 2, 8, S / 2, S - 8, '#b7c0d0', 1.3, .3)}${PP.line(8, S / 2, S - 8, S / 2, '#b7c0d0', 1.3, .3)}</g></svg>`;
  if (kanji) {
    tst.pad = Ink.pad(padEl, { size: 236, width: 6.5, onChange: s => { a.kst = s; } });
    if (a.kst && a.kst.length) tst.pad.set(a.kst);
    $('un').onclick = () => tst.pad.undo();
    $('cl').onclick = () => { logDel(a, q.a[0], tst.pad.strokes()); tst.pad.clear(); };
    $('ok').onclick = () => { a.kst = tst.pad.strokes(); if (!a.kst.length) return toast(T('マスに漢字を書いてね')); a.done = true; afterAnswer(); };
  } else {
    /* 次のマスへ進むまでの時間。答えに漢字がある問題で4画以上書いたら、漢字のとちゅうかもしれないので 0.4秒長く待つ(v=22。「虫」の最後の点など) */
    const kan = q.a.some(x => /[\u4e00-\u9fff]/.test(x));
    /* 書いた線が答えの漢字の書きはじめと同じ形なら、書き終わるまで進まない(v=40。「現」の「王」、「鉄」の「金」など)。「次の字」では進む */
    const kj = [...new Set([...q.a.join('')].filter(c => /[\u4e00-\u9fff]/.test(c) && Ink.has(c)))];
    tst.pad = Ink.pad(padEl, { size: 212, wait: s => 700 + 60 * Math.min(10, s.length) + (kan && s.length >= 4 ? 400 : 0), hold: s => kj.some(c => Ink.begun(s, c)), onIdle: s => addChar(s) });
    $('nx').onclick = () => commitPad();
    $('bs').onclick = () => { delChar(); };
    if ($('sm')) $('sm').onclick = () => { commitPad(); smallChar(); };
    $('ok').onclick = () => { commitPad(); if (!hasValue(q, tst.a[tst.i])) return toast(T('答えを書いてね')); tst.a[tst.i].done = true; afterAnswer(); };
    bindField();
  }
}
/* ボタンで答える問題 */
function drawTap(q, a) {
  const done = () => { a.done = true; afterAnswer(); };
  if (q.k === 'kigou') {
    app.querySelectorAll('.choi button').forEach(b => b.onclick = () => { a.v = b.dataset.c; a.done = false; saveTest(); app.querySelector('.choi').outerHTML = choiceHTML(q, a); drawTap(q, a); });
    $('ok').onclick = () => hasValue(q, a) ? done() : toast(T('答えを選んでね'));
    return;
  }
  const two = isTwo(q), bind = () => {
    app.querySelectorAll('.ans .box').forEach(b => b.onclick = () => { tst.fi = +b.dataset.f; field(); });
    $('ok').onclick = () => {
      if (!hasValue(q, a)) { if (two && getV(q, a, 0)) { tst.fi = 1; field(); } else if (two) { tst.fi = 0; field(); } return toast(T('答えを入れてね')); }
      if (!two) a.v = a.v.replace(/\.$/, '');
      done();
    };
  };
  const field = () => { app.querySelector('.ans').outerHTML = fieldHTML(q, a); bind(); };
  bind();
  app.querySelectorAll('.keys button').forEach(b => b.onclick = () => {
    const k = b.dataset.k; let v = getV(q, a, tst.fi);
    if (k === 'bs') v = v.slice(0, -1);
    else if (k === '.') { if (v.includes('.') || v.length > 7) return; v = (v || '0') + '.'; }
    else { if (v.length >= (two ? 4 : 9)) return; v = (v === '0' ? '' : v) + k; }
    if (two) { a.v = Array.isArray(a.v) ? a.v.slice() : ['', '']; a.v[tst.fi] = v; } else a.v = v;
    a.done = false; saveTest(); field();
  });
  const el = $('pad'); if (!el) return;
  const m = memoBox(el, { get: () => a.memo || [], set: x => { a.memo = x; saveTest(); } });
  tst.pad = m.pad;
  $('un').onclick = m.undo; $('cl').onclick = m.clear;
  $('wd').onclick = () => memoOpen(`<p>${q.t}</p>`, m);
}
/* ===== 計算メモ(書くだけ。読み取らない)。ダブルス・4人でチャレンジ(team.js)でも使う =====
   線は、わくの大きさに関係なく同じ大きさで覚える(109 が 210px)。
   広げた画面で下のほうまで書いたら、小さいわくでは全部見えるように縮めて出す(v=40) */
const MEMO_H = 210;
const memoMap = (S, k, dx) => S.map(p => p.map(([x, y]) => [Math.round((x * k + dx) * 100) / 100, Math.round(y * k * 100) / 100]));
/* わくを、画面の下のあいている分だけのばす(スクロールが出ない高さまで。もとより小さくはしない) */
function memoGrow(el) {
  const tb = app.querySelector('.tbot'); if (!tb) return;
  const pb = parseFloat(getComputedStyle(app).paddingBottom) || 0, pd = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  const free = Math.floor(innerHeight - (tb.getBoundingClientRect().bottom + scrollY) - pb - pd - 4);
  if (free > 0) el.style.height = Math.max(el.clientHeight, Math.min(380, el.clientHeight + free)) + 'px';
}
function memoPad(el, onChange) {
  const W = Math.max(240, Math.round(el.clientWidth || 324)), H = Math.round(el.clientHeight || 190);
  PP.sd('wpf');
  el.innerHTML = `<svg class="pf" viewBox="0 0 ${W} ${H}"><path d="M1,1H${W - 1}V${H - 1}H1Z" fill="#fffef8"/><g stroke-dasharray="6 5">${PP.line(-2, 1, W + 2, 1, '#9aa6bd', 1.6, 1) + PP.line(W - 1, -2, W - 1, H + 2, '#9aa6bd', 1.6, 1) + PP.line(W + 2, H - 1, -2, H - 1, '#9aa6bd', 1.6, 1) + PP.line(1, H + 2, 1, -2, '#9aa6bd', 1.6, 1)}</g></svg>`;
  return Object.assign(Ink.wpad(el, { w: W, h: H, width: 2.3 * MEMO_H / H, still: true, onChange }), { f: MEMO_H / H });
}
/* 覚えた線 → わくの中の場所。はみ出すときだけ、全部見えるように縮めて、横はまん中に */
function memoFit(S, pad) {
  const f = S.flat(), k = pad.f; if (!f.length) return { k, dx: 0 };
  const xs = f.map(p => p[0] * k), l = Math.min(...xs), r = Math.max(...xs), bot = Math.max(...f.map(p => p[1] * k)), VW = pad.VW;
  if (l >= -1 && r <= VW + 1 && bot <= 110) return { k, dx: 0 };
  const x0 = Math.min(0, l), x1 = Math.max(VW, r), z = Math.min(1, bot > 109 ? 104 / bot : 1, VW / (x1 - x0));
  return { k: k * z, dx: (VW - (x1 - x0) * z) / 2 - x0 * z };
}
/* いつもの画面の小さいわく。o: {get() 線, set(線)} */
function memoBox(el, o) {
  memoGrow(el);
  let at = { k: 1, dx: 0 };
  const pad = memoPad(el, s => o.set(memoMap(s, 1 / at.k, -at.dx / at.k)));
  const show = () => { const S = o.get(); at = memoFit(S, pad); pad.set(memoMap(S, at.k, at.dx)); };
  show();
  return { pad, show, o, undo: () => { const n = pad.strokes().length; if (n) pad.remove([n - 1]); }, clear: () => { pad.clear(); show(); } };
}
/* 計算メモを画面いっぱいに広げる。閉じると、小さいわくにも同じ線が出る */
function memoOpen(qt, m) {
  memoClose();
  const d = document.createElement('div'); d.className = 'mbig';
  d.innerHTML = `<div class="bh"><div class="bq ${qt.replace(/<[^>]*>/g, '').length > 16 ? 'l' : ''}">${qt}</div><div class="timer">${T('のこり')}<b id="btm">${($('tm') || $('ttm') || {}).textContent || ''}</b></div></div>
<div class="mt"><button class="btn xs" id="bun"><span>${T('1本もどす')}</span></button><button class="btn xs" id="bcl"><span>${T('全部消す')}</span></button><button class="btn main xs" id="bx"><span>${T('閉じる')}</span></button></div><div class="pad wide" id="bpad"></div>`;
  app.append(d);
  let pad, at;
  const build = () => {
    const el = d.querySelector('#bpad'), S = m.o.get(); el.innerHTML = '';
    pad = memoPad(el, s => m.o.set(memoMap(s, 1 / at.k, -at.dx / at.k))); at = memoFit(S, pad); pad.set(memoMap(S, at.k, at.dx));
  };
  build();
  const onSize = () => { if (d.isConnected) build(); else removeEventListener('resize', onSize); };
  addEventListener('resize', onSize);
  $('bun').onclick = () => { const n = pad.strokes().length; if (n) pad.remove([n - 1]); };
  $('bcl').onclick = () => pad.clear();
  const close = () => { removeEventListener('resize', onSize); window.BackFirst = null; if (!d.isConnected) return false; d.remove(); m.show(); return true; };
  $('bx').onclick = close;
  window.BackFirst = close;   /* 戻るボタンでも閉じる(index.html) */
}
const memoClose = () => { if (window.BackFirst) window.BackFirst(); };
/* 熟語の書き取り: 大きいマス2つ。書いたマス(押したマス)が、いま書いているマス(赤いわく) */
function drawJuku(q, a) {
  const n = [...q.a[0]].length, S = Math.min(156, Math.floor(((app.clientWidth || 360) - 44) / n));
  a.kst2 = a.kst2 && a.kst2.length === n ? a.kst2 : Array.from({ length: n }, () => []);
  tst.jf = Math.min(tst.jf || 0, n - 1);
  const pads = [];
  /* いま書いているマスは、わくを赤ペンに */
  const mark = () => pads.forEach((p, k) => { const on = k === tst.jf; if (p.on === on) return; p.on = on; p.el.querySelector('.pf').outerHTML = padFrame(S, on ? PP.RED : PP.INK, on ? 2.6 : 2); });
  for (let k = 0; k < n; k++) {
    const el = $('pad' + k); el.style.width = el.style.height = S + 'px';
    el.innerHTML = `${padFrame(S)}<svg class="pf" viewBox="0 0 ${S} ${S}"><g stroke-dasharray="5 5">${PP.line(S / 2, 8, S / 2, S - 8, '#b7c0d0', 1.3, .3)}${PP.line(8, S / 2, S - 8, S / 2, '#b7c0d0', 1.3, .3)}</g></svg>`;
    const p = Ink.pad(el, { size: S, width: 6.5 * S / 236, onChange: st => { a.kst2[k] = st; a.done = false; } });
    if (a.kst2[k].length) p.set(a.kst2[k]);
    el.addEventListener('pointerdown', () => { tst.jf = k; mark(); }, true);
    pads.push({ el, p });
  }
  mark();
  tst.pad = null;
  $('un').onclick = () => pads[tst.jf].p.undo();
  $('cl').onclick = () => { logDel(a, [...q.a[0]][tst.jf], pads[tst.jf].p.strokes()); pads[tst.jf].p.clear(); };
  $('ok').onclick = () => {
    a.kst2 = pads.map(x => x.p.strokes());
    const e = a.kst2.findIndex(st => !st.length);
    if (e >= 0) { tst.jf = e; mark(); return toast(T('マスに漢字を書いてね')); }
    a.done = true; tst.jf = 0; afterAnswer();
  };
}
/* 書き方の切りかえ(スラスラ / 1字ずつ)。選んだほうを覚えておく */
function modeHTML() {
  const sm = isSmooth(), b = (m, on, label) => `<button data-m="${m}" class="${on ? 'on' : ''}">${label}${on ? PP.ring(PP.RED, 'md' + m, 1.8) : ''}</button>`;
  return `<div class="mode">${b('smooth', sm, T('スラスラ'))}${b('one', !sm, T('1字ずつ'))}</div>`;
}
/* スラスラ書きの画面(横長のわく) */
function drawSmooth(q, a, padEl) {
  const W = Math.max(240, Math.round(padEl.clientWidth || 340)), H = 176;
  PP.sd('wpf');
  padEl.innerHTML = `<svg class="pf" viewBox="0 0 ${W} ${H}"><path d="M1,1H${W - 1}V${H - 1}H1Z" fill="#fff"/>${PP.line(-2, 1, W + 2, 1, PP.INK, 2, 1.4) + PP.line(W - 1, -2, W - 1, H + 2, PP.INK, 2, 1.4) + PP.line(W + 2, H - 1, -2, H - 1, PP.INK, 2, 1.4) + PP.line(1, H + 2, 1, -2, PP.INK, 2, 1.4)}<g stroke-dasharray="5 5">${PP.line(8, H / 2, W - 8, H / 2, '#d4dae4', 1.2, .3)}</g></svg>`;
  let gs = [], h = 0, job = 0;
  const show = () => { if (tst.pad) tst.pad.marks(gs.map(g => ({ x0: g.x0, x1: g.x1, bad: g.ch === '?' }))); };
  /* 読みなおす(すぐ) */
  const run = () => { clearTimeout(h); h = 0; job++; const r = rawOf(q, a, tst.fi, true); r.s = tst.pad.strokes(); gs = segApply(q, a, tst.fi); a.done = false; saveTest(); drawField(); show(); };
  /* 書いているあいだは読まない。手を止めたら、まだ読んでいない字を1つずつ読む(1つ読むたびに休んで、
     ペンが動いたらすぐやめる。スマホで線がおくれないように) */
  const later = () => {
    clearTimeout(h); const my = ++job;
    h = setTimeout(function step() {
      if (my !== job || !tst || !tst.pad) return;
      if (tst.pad.busy()) { h = setTimeout(step, 120); return; }
      const r = rawOf(q, a, tst.fi, true), cache = segCache[q.id] || (segCache[q.id] = {}), need = [];
      r.s = tst.pad.strokes();
      Ink.segment(r.s, () => ({ ch: '?', d: 1 }), { dot: q.k === 'kazu', marks: !isTwo(q) && q.k !== 'kazu' && q.k !== 'eigo', fixed: fixedOf(r), cache, key: skey, need });
      const t0 = performance.now();
      while (need.length && performance.now() - t0 < 25) { const n = need.shift(); if (!cache[n.key]) cache[n.key] = readR(q, n.idx.map(i => r.s[i]), false); }
      if (need.length) { h = setTimeout(step, 0); return; }
      run();
    }, 220);
  };
  tst.pad = Ink.wpad(padEl, { w: W, h: H, width: 6, onDown: () => { job++; clearTimeout(h); h = 1; }, onChange: later });
  tst.flush = () => { if (h) run(); };
  const load = () => { const r = rawOf(q, a, tst.fi, true); tst.pad.set(r.s); gs = segOf(q, r); show(); };
  load();
  /* 答えのらんの字を押したとき: その字を消して、書き直すところを点線で出す */
  tst.tapChar = (k, i) => {
    tst.flush();
    if (k !== tst.fi) { tst.fi = k; load(); drawField(); return; }
    const r = rawOf(q, a, k, true), nb = [...r.b].length;
    if (i < nb) { const cs = [...r.b]; logDel(a, cs[i], r.bc[i]); cs.splice(i, 1); r.b = cs.join(''); r.bc = r.bc.filter((_, j) => j !== i); run(); return; }
    const g = gs[i - nb]; if (!g) return;
    logDel(a, g.ch, Ink.toCell(g.idx.map(j => r.s[j])));
    tst.pad.remove(g.idx); run(); tst.pad.gap(g.x0, g.x1); tst.pad.view((g.x0 + g.x1) / 2);
    toast(T('点線のところに書き直してね'));
  };
  tst.back = () => {
    tst.flush(); const r = rawOf(q, a, tst.fi, true);
    if (gs.length) { const g = gs[gs.length - 1]; logDel(a, g.ch, Ink.toCell(g.idx.map(j => r.s[j]))); tst.pad.remove(g.idx); run(); return; }
    if (r.b) { const cs = [...r.b]; logDel(a, cs[cs.length - 1], r.bc[r.bc.length - 1]); cs.pop(); r.b = cs.join(''); r.bc = r.bc.slice(0, -1); run(); }
  };
  $('bs').onclick = () => tst.back();
  $('cl').onclick = () => { tst.flush(); const r = rawOf(q, a, tst.fi, true); [...r.b].forEach((c, j) => logDel(a, c, r.bc[j])); gs.forEach(g => logDel(a, g.ch, Ink.toCell(g.idx.map(j => r.s[j])))); r.b = ''; r.bc = []; r.sm = {}; r.fx = []; tst.pad.clear(); run(); };
  if ($('sm')) $('sm').onclick = () => {
    tst.flush(); const r = rawOf(q, a, tst.fi, true);
    if (gs.length) {
      const g = gs[gs.length - 1], key = gkey(r, g); if (r.sm[key]) delete r.sm[key]; else r.sm[key] = 1;
      /* 「小」を押した字は1字と決まったものとして、あとから書く字とくっつけない */
      const ks = g.idx.map(i => skey(r.s[i])); r.fx = (r.fx || []).filter(f => !f.some(k => ks.includes(k))).concat([ks]);
    }
    else if (r.b) { const cs = [...r.b]; cs[cs.length - 1] = flipSmall(cs[cs.length - 1]); r.b = cs.join(''); }
    run();
  };
  $('ok').onclick = () => {
    tst.flush();
    if (!hasValue(q, a)) return toast(T('答えを書いてね'));
    if ([].concat(a.v).join('').includes('?')) return toast(T('読みとれない字があります。赤い字を押して書き直してね'));
    a.done = true; afterAnswer();
  };
  bindField();
}
/* 答えのらん: らんを押すと、そのらんに書く / スラスラ書きでは字を押すと書き直す */
function bindField() {
  app.querySelectorAll('.ans .box').forEach(b => b.onclick = e => {
    const k = +b.dataset.f, c = e.target.closest('[data-c]');
    if (isSmooth() && tst.tapChar && !isKj(tst.qs[tst.i])) { if (c) return tst.tapChar(k, +c.dataset.c); if (k !== tst.fi) return tst.tapChar(k, -1); return; }
    commitPad(); tst.fi = k; drawField();
  });
}
/* 書くわくの手描きの四角(正方形) */
function padFrame(S, c = PP.INK, w = 2) { PP.sd('pf' + S); return `<svg class="pf" viewBox="0 0 ${S} ${S}"><path d="M1,1H${S - 1}V${S - 1}H1Z" fill="#fff"/>${PP.line(-2, 1, S + 2, 1, c, w, 1.4) + PP.line(S - 1, -2, S - 1, S + 2, c, w, 1.4) + PP.line(S + 2, S - 1, -2, S - 1, c, w, 1.4) + PP.line(1, S + 2, 1, -2, c, w, 1.4)}</svg>`; }
/* 消した字・読めなかった字を覚えておく(「手書きを送る」に入れる。v=13)。c: 読んだ字、s: 線(Ink.enc の形か、0〜109 のマスの線) */
function logDel(a, c, s) { if (!a || !s || !s.length) return; a.del = (a.del || []).concat([{ c: c || '', s: typeof s === 'string' ? s : Ink.enc(s) }]).slice(-30); }
const hasValue = (q, a) => (q.k === 'bunsu' || q.k === 'amari') ? !!(a.v && a.v[0] && a.v[1]) : !!a.v;
/* 答えのらんだけ描きなおす(書くわくは消さない) */
function drawField() {
  const q = tst.qs[tst.i], el = app.querySelector('.ans'); if (!el) return;
  el.outerHTML = fieldHTML(q, tst.a[tst.i]);
  $('bs').onclick = () => tst.back ? tst.back() : delChar();
  bindField();
}
function toast(t) { const el = $('toast'); if (!el) return; el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('on'), 1600); }
/* わくに書いてある字を、読み取って足す */
function commitPad() {
  if (!tst || !tst.pad || isKj(tst.qs[tst.i]) || isTap(tst.qs[tst.i])) return;
  if (tst.flush) return tst.flush();
  const s = tst.pad.strokes(); if (s.length) addChar(s);
}
function addChar(strokes) {
  const q = tst.qs[tst.i], a = tst.a[tst.i]; tst.pad.clear();
  /* 字を書いて手を止めたあとに「゛」「゜」だけを書いたら、前の字につける(が・ぱ など) */
  const two0 = isTwo(q), k0 = two0 ? tst.fi : 0, v0 = getV(q, a, k0), m = Ink.lateMark(strokes);
  if (m && v0 && tst.last && tst.last.q === tst.i && tst.last.k === k0) {
    const cs = [...v0], c2 = Ink.compose(cs[cs.length - 1], m);
    if (c2 && candsOf(q).includes(c2)) {
      cs[cs.length - 1] = c2; const all = tst.last.s.concat(strokes); tst.last.s = all;
      const chs = getC(q, a, k0).slice(); chs[chs.length - 1] = Ink.enc(all);
      setVC(q, a, k0, cs.join(''), chs); dropRaw(q, a, k0); a.done = false; saveTest(); drawField(); return;
    }
  }
  let ch = readChar(q, strokes); if (!v0) ch = capI(q, ch, strokes);
  if (!ch || ch === '?') { logDel(a, '?', strokes); toast(T('読みとれませんでした。もう一度書いてね')); return; }
  const two = q.k === 'bunsu' || q.k === 'amari';
  if (two) {
    a.v = a.v || ['', '']; a.chars = a.chars && a.chars.length === 2 ? a.chars : [[], []];
    if (a.v[tst.fi].length >= 4) return;
    a.v[tst.fi] += ch; a.chars[tst.fi].push(Ink.enc(strokes));
  } else {
    if ((a.v || '').length >= 14) return;
    a.v = (a.v || '') + ch; a.chars = (a.chars || []).concat([Ink.enc(strokes)]);
  }
  tst.last = { q: tst.i, k: two ? tst.fi : 0, s: strokes };
  dropRaw(q, a, two ? tst.fi : 0); a.done = false; saveTest(); drawField();
}
function delChar() {
  const q = tst.qs[tst.i], a = tst.a[tst.i]; tst.pad.clear();
  if (q.k === 'bunsu' || q.k === 'amari') { if (!a.v) return; const k = a.v[tst.fi] ? tst.fi : (a.v[0] ? 0 : 1); if (a.chars && a.chars[k]) logDel(a, a.v[k].slice(-1), a.chars[k][a.chars[k].length - 1]); a.v[k] = a.v[k].slice(0, -1); a.chars[k].pop(); }
  else { logDel(a, [...(a.v || '')].pop(), (a.chars || [])[(a.chars || []).length - 1]); a.v = [...(a.v || '')].slice(0, -1).join(''); (a.chars || []).pop(); }
  dropRaw(q, a, 0); if (isTwo(q)) a.raw = null; a.done = false; saveTest(); drawField();
}
/* 最後の字を小さい字にする(もう一度押すと もとにもどる) */
function smallChar() {
  const a = tst.a[tst.i], cs = [...(a.v || '')]; if (!cs.length) return;
  const c = cs[cs.length - 1], i = BIG.indexOf(c), j = SMALL.indexOf(c);
  if (i >= 0) cs[cs.length - 1] = SMALL[i]; else if (j >= 0) cs[cs.length - 1] = BIG[j]; else return;
  a.v = cs.join(''); a.raw = null; a.done = false; saveTest(); drawField();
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
    } else if (q.k === 'juku') {
      /* 1字5点(形4点・書き順1点)。ko は書き順だけまちがえた字の数 */
      const cs = [...q.a[0]], st = a.kst2 || [];
      const rs = cs.map((c, k) => st[k] && st[k].length ? Ink.kanji(st[k], c) : { rate: 0, order: false });
      mk.push(rs.reduce((t, r) => t + Math.round(5 * r.rate), 0)); ko.push(rs.filter(r => r.shape && !r.order).length); v.push('');
      ink.push(cs.map((c, k) => Ink.enc(st[k] || [])).join('|'));
    } else if (isTap(q)) {
      /* ink には計算メモの線を入れる(算数で、書いたときだけ) */
      const val = Array.isArray(a.v) ? a.v : String(a.v || '').replace(/\.$/, '');
      mk.push(correct(q, val) ? 10 : 0); ko.push(0); v.push(Array.isArray(val) ? val.join('|') : val);
      ink.push(hasMemo(q) && a.memo && a.memo.length ? Ink.encM(memoMap(a.memo, 1, Math.max(0, -Math.min(...a.memo.flat().map(p => p[0]))))) : '');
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
  commitPad(); if (!tst.solo) saveTest(); tst.sent = true; clearInterval(tst.timer); tst.pad && tst.pad.stop();
  const used = Math.min(DUR, (tst.solo ? Date.now() : nowS()) - tst.at), r = grade();
  const mine = Object.assign(r, { t: auto ? DUR : Math.max(0, used), nm: me.name || T('自分') });
  tst.mine = mine; if (tst.solo) LS.del('sa-t');   /* ルームでは、「テストにもどる」のために残す(結果の画面で消す) */
  if (tst.solo) { rv = null; return drawResult(); }
  ref.child('ans/' + me.id).set(mine).catch(e => { console.warn(e); });
  ref.child('prog/' + me.id).set(tst.qs.length).catch(() => { });
  drawWait();
}
/* 提出したあと、みんなを待つ。ほかの人のデータが変わったときは一覧だけ直す(ボタンを押すとちゅうで消えないように) */
function drawWait() {
  const ans = (room && room.ans) || {}, ps = plist(), again = page === 'wait' && drawWait.key === tst.key && app.querySelector('.waitp .lst');
  /* まだの人は、答えた問題の数を棒と数字で(v=41) */
  const prog = (room && room.prog) || {}, n = ((tst.qs && tst.qs.length) || (room && room.test && room.test.qs.length)) || 1;
  const bar = c => `<span class="pgb"><i style="width:${Math.min(100, c / n * 100)}%"></i></span><span class="pgn">${c}/${n}</span>`;
  const lst = `<div class="memo lst"><div class="mh">${T('提出')}</div>${ps.map(([u, p]) => `<div class="r">${PP.seal(colorOf(u), p.name)}<span class="nm" style="color:${colorOf(u)}">${esc(p.name)}</span>${ans[u] ? `<span class="ok">${PP.check}${T('提出')}</span>` : bar(Math.min(n, prog[u] || 0))}</div>`).join('')}</div>`;
  if (again) { again.outerHTML = lst; return; }
  page = 'wait'; guard('room', leave); drawWait.key = tst.key;
  app.innerHTML = `<div class="waitp"><div class="hd"><div class="ttl">${testTitle(tst.g, tst.s)}<small>${roundLabel()}</small></div>${logo(false)}</div>
${lst}
<div class="wtx">${PP.pencil}${T('みんなの提出を待っています')}<br><small>${T('のこり')} <b id="tm2">${mmss(tst.at + DUR - nowS())}</b></small></div>
${canBack() ? `<div class="bkt" id="bkt"><button class="btn" id="bt"><span>${T('テストにもどる')}</span></button><small>${T('提出を取り消して、続きから直せます')}<br>${T('全員が提出したら、すぐ結果に進みます')}</small></div>` : ''}</div>`;
  if ($('bt')) $('bt').onclick = backToTest;
  clearInterval(drawWait.h); drawWait.h = setInterval(() => { const el = $('tm2'); if (!el || page !== 'wait') return clearInterval(drawWait.h); el.textContent = mmss(tst.at + DUR - nowS()); if (left() <= 0 && $('bkt')) $('bkt').remove(); hostCheck(); }, 500);
}
/* ===== 提出を取り消して、テストにもどる(v=32。2026-12-25) =====
   5分たつ前で、まだ解いている人がいるときだけ。残り時間は止まらない。答えは、消さずに残してあるもの(読み直したあとは端末の sa-t)を使う */
const savedTest = key => { try { const v = JSON.parse(LS.get('sa-t') || 'null'); return !!(v && v.key === key && Array.isArray(v.a)); } catch (e) { return false; } };
const canBack = () => !!(tst && !tst.solo && tst.sent && left() > 0 && (tst.a.length || savedTest(tst.key)));
async function backToTest() {
  if (!canBack() || !ref || !room || room.state !== 'test' || allIn()) return;
  const my = tst, r = ref;
  my.sent = false; my.re = true; my.fi = 0;
  /* 先に自分の画面をもどしてから、提出を取り消す */
  if (my.a.length) { my.timer = setInterval(tick, 250); drawTest(); }
  const done = my.a.length ? answered() : JSON.parse(LS.get('sa-t')).a.filter(x => x.done).length;
  const up = r.update({ ['ans/' + me.id]: null, ['prog/' + me.id]: done }).catch(e => {
    /* 取り消せなかった: 前の提出のまま */
    console.warn(e); if (tst && tst.key === my.key && ref === r && room && room.state === 'test') { clearInterval(tst.timer); tst.sent = true; drawWait(); }
  });
  /* 読み直したあとは、字のデータと答えを読んでから始める */
  if (!my.a.length) { const b = beginTest({ g: my.g, s: my.s, seed: my.key.slice((code + ':' + my.n + ':').length), qs: my.qs, at: my.at, n: my.n }); if (tst) tst.re = true; await b; }
  await up;
}
/* もどったのと同時に結果へ進んでしまったとき: いまの答えで提出しなおす(0点・見学にならないように) */
function lateSubmit() {
  const t = room.test;
  if (!tst || !tst.re || tst.sent || !t || tst.key !== code + ':' + t.n + ':' + t.seed || (room.ans && room.ans[me.id]) || nowS() > tst.at + DUR + 15000) return;
  submit(left() <= 0);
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
/* ===== 手書きを送る(読み取りをよくするため。2026-12-19) =====
   結果の画面のボタンを押して、確かめてから送る。名前は送らない。sa-ink/{自動の番号} に {t, ver, g, s, d}(d は中身の JSON 文字列)
   中身: 問題ごとに {k(問題の種類), ans(正解), v(読んだ字), m('one' 1字ずつ / 'smooth' スラスラ), ch(1字ずつの線), raw(スラスラ書きの線)}
   漢字の書き取り・熟語も入れる(v=12〜): {k, ans, ks(字ごとの線。Ink.enc の形。Ink.dec でもどす), r(字ごとの判定: shape・order・mean・max・n・need)}
   ダブルス・4人でチャレンジも送る(v=26〜。team.js の teamInk): g は 'k'(子供)か 'a'(大人)、s は 'dbl' か 'quad'
   消した字・読めなかった字も入れる(v=13〜): del: [{c(読んだ字。漢字は答えの字、読めなかったら ?), s(線。Ink.enc の形)}](30まで) */
/* 漢字の判定(送るデータに入れる形) */
function inkJudge(st, c) { const r = Ink.kanji(st, c), f = x => x == null ? null : Math.round(x * 1000) / 1000; return { shape: r.shape, order: r.order, mean: f(r.mean), max: f(r.max), n: st.length, need: Ink.strokeCount(c) }; }
function inkLog() {
  if (!tst || !tst.a || !tst.a.length) return null;
  const r1 = p => p.map(([x, y]) => [Math.round(x), Math.round(y)]), out = [];
  tst.qs.forEach((q, i) => {
    const a = tst.a[i]; if (!a || isTap(q)) return;   /* ボタンで答える問題(計算メモも)は送らない */
    if (isKj(q)) {
      const cs = [...q.a[0]], sts = q.k === 'kanji' ? [a.kst || []] : (a.kst2 || []);
      if (!sts.some(st => st && st.length) && !a.del) return;
      out.push(Object.assign({ k: q.k, ans: [q.a[0]], ks: cs.map((c, k) => Ink.enc(sts[k] || [])), r: cs.map((c, k) => sts[k] && sts[k].length ? inkJudge(sts[k], c) : null) }, a.del ? { del: a.del } : {}));
      return;
    }
    if (!hasValue(q, a) && !a.del) return;
    const raws = [].concat(a.raw || []).filter(Boolean);
    out.push(Object.assign({ k: q.k, ans: q.a.slice(0, 3), v: a.v, m: raws.length ? 'smooth' : 'one', ch: a.chars, raw: raws.map(r => ({ b: r.b, s: r.s.map(r1) })) }, a.del ? { del: a.del } : {}));
  });
  return out.length ? out : null;
}
/* ボタン。done: もう送ったか(ダブルス・4人でチャレンジも同じボタン。team.js の teamInk) */
function inkSendBtn(done) {
  return `<div class="inks"><button class="btn xs" id="snd" ${done ? 'disabled' : ''}><span>${done ? T('送りました。ありがとう！') : T('📝 手書きを送って協力する')}</span></button><small>${T('手書きの読み取りをよくするために使います')}</small></div>`;
}
const inkSendHTML = () => inkLog() ? inkSendBtn(tst.inkSent) : '';
/* o: {g, s, log(), sent(), mark(送ったか)} */
function bindInkSend(o) {
  const b = $('snd'); if (!b) return;
  const my = tst; o = o || { g: my.g, s: my.s, log: inkLog, sent: () => my.inkSent, mark: v => { my.inkSent = v; } };
  b.onclick = () => {
    if (o.sent()) return;
    if (!confirm(T('書いた字の線と答えを、名前なしで送ります。手書きの読み取りをよくするためだけに使います。送りますか？'))) return;
    const log = o.log();
    if (!db || !log) return toast(T('送れませんでした'));
    const d = JSON.stringify(log);
    if (d.length > 100000) return toast(T('送れませんでした'));
    b.disabled = true;
    db.ref('sa-ink').push({ t: firebase.database.ServerValue.TIMESTAMP, ver: String(Ink.ver || ''), g: o.g, s: o.s, d })
      .then(() => { o.mark(true); b.querySelector('span').textContent = T('送りました。ありがとう！'); toast(T('送りました。ありがとう！')); })
      .catch(e => { console.warn(e); b.disabled = false; toast(T('送れませんでした')); });
  };
}
function drawResult() {
  page = 'result'; stopTest(); if (room) LS.del('sa-t');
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
    body += `<div class="btns"><button class="btn" id="rv"><span>${T('答え合わせ')}</span></button><button class="btn main" id="ag"><span>${T('もう一度')}</span></button></div><div class="btns"><button class="btn" id="bk"><span>${T('学年と教科を選ぶ')}</span></button></div>${inkSendHTML()}`;
    app.innerHTML = `<div class="result solo">${head}${body}<div class="toast" id="toast"></div></div>`;
    bindInkSend();
    $('rv').onclick = () => { rv = { i: 0 }; drawReview(); };
    $('ag').onclick = () => startSolo(tst.g, tst.s);
    $('bk').onclick = () => { tst = null; home(); };
    /* テストプレイ用のページだけ: 読み取りの記録(書いた線と、読んだ字)をコピーする(読み取りを直すため) */
    if (!/muddys-games\.com|github\.io/.test(location.hostname)) {
      app.querySelector('.result').insertAdjacentHTML('beforeend', `<div class="btns"><button class="btn xs" id="lg"><span>読み取りの記録をコピー(テスト用)</span></button></div><textarea id="lgt" class="lgt" readonly hidden></textarea>`);
      $('lg').onclick = () => {
        const r1 = p => p.map(([x, y]) => [Math.round(x), Math.round(y)]);
        const log = tst.qs.map((q, i) => { const a = tst.a[i], raws = [].concat(a.raw || []).filter(Boolean); return { k: q.k, ans: q.a[0], v: a.v, mode: raws.length ? 'smooth' : 'one', raw: raws.map(r => r.s.map(r1)), chars: a.chars, kst: (a.kst || []).map(r1) }; });
        const t = $('lgt'), txt = JSON.stringify({ ver: 5, ua: navigator.userAgent, log });
        t.hidden = false; t.value = txt; t.select();
        const ok = () => toast('コピーしました。チャットに貼ってください');
        try { navigator.clipboard.writeText(txt).then(ok, () => { document.execCommand('copy'); ok(); }); } catch (e) { try { document.execCommand('copy'); ok(); } catch (x) { } }
      };
    }
    return;
  }
  guard('room', leave);
  const rows = ranking(room.ans), sr = room.sr;
  body += `<div class="memo rank"><div class="mh"><span>${T('順位')}</span><span>${sr ? T('時間 ・ 点数 ・ ポイント') : T('時間 ・ 点数')}</span></div>${rows.map(r => `<div class="r"><span class="rk">${r.rk === 1 ? PP.ring(PP.RED, 'rk' + r.u, 2) : ''}${r.rk}</span>${PP.seal(colorOf(r.u), r.nm || pname(r.u))}<span class="nm"><span class="${r.u === me.id ? 'me' : ''}" style="color:${colorOf(r.u)}">${esc(r.nm || pname(r.u))}${r.u === me.id ? T('(自分)') : ''}</span></span><span class="tm">${mmss(r.t)}</span><span class="sc">${r.sc}</span>${sr ? `<span class="pt">+${r.pt}</span>` : ''}</div>`).join('')}</div>`;
  const host = isHost();
  body += `<div class="btns"><button class="btn" id="rv" ${mine || rows.length ? '' : 'disabled'}><span>${T('答え合わせ')}</span></button>${host ? `<button class="btn main" id="nx"><span>${T('次へ')}</span></button>` : ''}</div>
<div class="wait">${host ? (sr ? T('「次へ」で合計ポイントの表に進みます。') : T('「次へ」でロビーにもどります。')) : T('管理者が「次へ」を押すのを待っています')}</div>
${inkSendHTML()}<div class="bot"><button class="btn xs" id="lv"><span>${T('ルームを出る')}</span></button></div>`;
  app.innerHTML = `<div class="result">${head}${body}<div class="toast" id="toast"></div></div>`;
  bindInkSend();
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
/* 計算メモ(書いたところだけを、わくいっぱいに) */
function memoSVG(enc) {
  const S = Ink.dec(enc); if (!S.length) return '';
  const xs = S.flat().map(p => p[0]), ys = S.flat().map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  /* 少ししか書いていないときに、大きくなりすぎないように */
  const W = Math.max(w + 16, 200), H = Math.max(h + 16, 110);
  return `<svg class="mm" viewBox="${x + w / 2 - W / 2} ${y + h / 2 - H / 2} ${W} ${H}" preserveAspectRatio="xMidYMid meet"><path d="${Ink.svgPath(S)}" fill="none" stroke="#2b2f3a" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" style="stroke-width:1.7px"/></svg>`;
}
/* 「みんなの答え」で計算メモを押したとき、画面いっぱいに大きく見せる(v=41)。閉じるのは「閉じる」・メモを押す・戻るボタン */
function memoView(q, qt, a, u, i) {
  memoClose();
  const d = document.createElement('div'), nm = a.nm || pname(u), pt = (a.mk || [])[i] || 0; d.className = 'mbig vw';
  d.innerHTML = `<div class="bh"><div class="vn">${PP.seal(colorOf(u), nm)}<span style="color:${colorOf(u)}">${esc(nm)}</span></div><button class="btn main xs" id="bx"><span>${T('閉じる')}</span></button></div>
<div class="vq"><div class="bq ${qt.replace(/<[^>]*>/g, '').length > 16 ? 'l' : ''}">${qt}</div><div class="hw">${handHTML(q, a, i)}${pt > 0 ? PP.maru('v' + u + i) : PP.batsu('w' + u + i)}</div></div>
<div class="vm">${memoSVG(a.ink[i])}</div>`;
  app.append(d);
  const close = () => { window.BackFirst = null; if (!d.isConnected) return false; d.remove(); return true; };
  $('bx').onclick = d.querySelector('.vm').onclick = close; window.BackFirst = close;
}
function handHTML(q, a, i) {
  const ink = a.ink && a.ink[i], v = a.v && a.v[i];
  const kj = x => `<svg class="kj" viewBox="0 0 109 109"><g stroke-dasharray="4 5">${PP.line(54.5, 3, 54.5, 106, '#d4dae4', 1, .2)}${PP.line(3, 54.5, 106, 54.5, '#d4dae4', 1, .2)}</g><path d="${Ink.svgPath(Ink.dec(x))}" fill="none" stroke="#2b2f3a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (q.k === 'kanji') return kj(ink);
  if (q.k === 'juku') return `<span class="kjs">${String(ink || '').split('|').map(kj).join('')}</span>`;
  if (isTap(q)) {
    const [x, y] = String(v || '').split('|'), n = t => t ? esc(t) : '？';
    const t = !v || v === '|' ? `<span class="blank">${T('(白紙)')}</span>` : q.k === 'bunsu' ? `<span class="fr"><i>${n(x)}</i><i>${n(y)}</i></span>` : q.k === 'amari' ? `${n(x)}<small>${T('あまり')}</small>${n(y)}` : esc(v);
    return `<span class="tv">${t}</span>`;
  }
  return inkSVG(ink) + (v ? `<span class="rd">${esc(v)}</span>` : '');
}
/* お手本の漢字(押すと書き順のアニメ) */
function modelSVG(ch, anim, d0 = 0) {
  const S = Ink.model(ch), n = S.length;
  return `<svg class="mdl ${anim ? 'anim' : ''}" viewBox="0 0 109 109">${S.map((p, k) => `<path pathLength="1" style="animation-delay:${(d0 + k * .55).toFixed(2)}s" d="M${p.map(([x, y]) => x + ',' + y).join('L')}"/>`).join('')}</svg><span class="sn">${T('{n}画', { n })}</span>`;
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
  const qt = q.sen ? `<span class="sen">${senHTML(q.sen)}</span>` : q.t + (q.ch ? `<div class="chs sm">${q.ch.map(c => `<div>${esc(c)}</div>`).join('')}</div>` : '');
  const cor = isKj(q)
    ? `<div class="cor">${T('正解')}<b>${esc(q.a[0])}</b><span class="mdw">${[...q.a[0]].map((c, k, cs) => `<button class="bx" ${k ? '' : 'id="pl"'}>${modelSVG(c, anim, cs.slice(0, k).reduce((t, x) => t + Ink.model(x).length * .55, 0))}</button>`).join('')}<button class="pl" id="pl2">${T('▶ 書き順')}</button></span></div>
<div class="cor c2"><span class="ok">${T('正解 {a}/{b}人', { a: `<i>${okN}</i>`, b: users.length })}${users.length > 1 ? T('(書き順も合っていたのは{n}人)', { n: ordN }) : ''}</span></div>`
    : `<div class="cor">${T('正解')}<b>${answerText(q)}</b><span class="ok">${T('正解 {a}/{b}人', { a: `<i>${okN}</i>`, b: users.length })}</span></div>`;
  /* 算数: だれかが計算メモを書いていれば、数字の下にメモも出す */
  const memos = isNum(q) && users.some(u => (ansAll[u].ink || [])[i]);
  const cards = users.map((u, k) => {
    const a = ansAll[u], pt = (a.mk || [])[i] || 0, rot = [-1, .8, .5, -.7, 1, -.4, .6, -.9][k % 8];
    const nm = u === me.id ? T('自分') : esc(a.nm || pname(u));
    return `<div class="cd" style="transform:rotate(${rot}deg)"><div class="who">${PP.seal(colorOf(u), a.nm || pname(u))}<span class="${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${nm}</span><span class="pt">${pt}</span></div>
<div class="hw">${handHTML(q, a, i)}${pt > 0 ? PP.maru('o' + u + i) : PP.batsu('x' + u + i)}${q.k === 'kanji' && (a.ko || [])[i] ? `<span class="ng">${T('書き順 −2')}</span>` : ''}${q.k === 'juku' && (a.ko || [])[i] ? `<span class="ng">${T('書き順 −{n}', { n: (a.ko || [])[i] })}</span>` : ''}</div>${memos ? `${(a.ink || [])[i] ? `<button class="mb2" data-u="${u}" aria-label="${T('計算メモ')}">${memoSVG(a.ink[i])}<svg class="zm" viewBox="0 0 24 24"><path d="M10.5,4C14.5,4 17,7 17,10.4C17,14 14,17 10.4,17C6.7,17 4,14 4,10.4C4,7 6.5,4 10.5,4M15.4,15.6L20.5,20.7M10.5,7.5V13.5M7.5,10.5H13.5"/></svg></button>` : `<div class="mb2"><small>${T('メモなし')}</small></div>`}` : ''}</div>`;
  }).join('');
  app.innerHTML = `<div class="review"><div class="hd"><div class="ttl">${T('みんなの答え')}<small>${testTitle(g, s)}</small></div><button class="bk" id="bk">${T('結果にもどる')}</button></div>
${nums}<div class="q2"><b>${i + 1}</b>${tst && tst.s === 'all' || s === 'all' ? `<span class="sb">${subjName(q.s)}</span>` : ''}${qt}</div>${cor}
<div class="cards ${isKj(q) ? 'k' : ''} ${users.length === 1 ? 'one' : ''}">${cards}</div>
<div class="nav"><button class="btn" id="pv" ${i ? '' : 'disabled'}><span>${T('← 前の問題')}</span></button><button class="btn" id="nv" ${i < qs.length - 1 ? '' : 'disabled'}><span>${T('次の問題 →')}</span></button></div></div>`;
  guard(solo1 ? 'game' : 'room', () => drawResult());
  app.querySelectorAll('.nums button').forEach(b => b.onclick = () => { rv.i = +b.dataset.q; drawReview(); });
  $('bk').onclick = () => { rv = null; drawResult(); };
  app.querySelectorAll('.mb2[data-u]').forEach(b => b.onclick = () => memoView(q, qt, ansAll[b.dataset.u], b.dataset.u, i));
  $('pv').onclick = () => { rv.i--; drawReview(); };
  $('nv').onclick = () => { rv.i++; drawReview(); };
  if ($('pl')) app.querySelectorAll('.mdw .bx, #pl2').forEach(b => b.onclick = () => drawReview(true));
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
  if (!room.sr && teamSet().play !== 'test') return drawTeamLobby();
  page = 'lobby'; stopTest(); tst = null; rv = null; guard('room', leave);
  const host = isHost(), ps = plist(), hid = (ps[0] || [])[0], st = room.set || {}, sr = room.sr;
  const mode = sr ? 'official' : st.mode || 'normal', rounds = sr ? sr.rounds : st.rounds || 3, g = st.g || 3, subs = subjectsOf(g), s = subs.includes(st.s) ? st.s : 'san';
  const next = sr ? Object.keys(sr.hist || {}).filter(n => sr.hist[n]).length + 1 : 1;
  const pick = (k, v, label, sel, dis) => `<button class="pk ${dis ? 'off' : ''}" data-k="${k}" data-v="${v}" ${!host || dis ? 'disabled' : ''}>${label}${sel ? PP.ring(PP.RED, k + v, 2.2) : ''}</button>`;
  app.innerHTML = `<div class="lobby"><div class="hd">${logo(false)}<div class="tag rid">${T('ルームID')}<b>${esc(code)}</b></div></div>
<div class="memo mem"><div class="mh">${T('メンバー {n}/8', { n: ps.length })}</div><div class="ms">${ps.map(([u, p]) => `<div class="p">${PP.seal(colorOf(u), p.name)}<span class="${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${esc(p.name)}${u === me.id ? T('(自分)') : ''}</span>${u === hid ? PP.crown : ''}</div>`).join('')}</div></div>
<div class="set"><span class="ttl">${host ? T('設定(管理者)') : T('設定')}</span>${playRow('test', pick, !!sr)}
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
    up[k] = k === 'mode' || k === 'play' ? v : +v;
    if (k === 'g' && !subjectsOf(+v).includes(s)) up.s = 'san';
    if (k === 's') up.s = v;
    ref.child('set').update(up);
  });
  $('st').onclick = () => {
    const seed = Math.floor(Math.random() * 1e9), qs = buildTest(g, s, seed, seenAll());
    const pl = {}; ps.forEach(([u]) => pl[u] = 1);
    const up = { state: 'test', ans: null, prog: null, test: { n: mode === 'official' ? next : ((room.test && room.test.n) || 0) + 1, g, s, seed, qs, pl, at: TS() } };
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
    /* odSet は、入れ直しより先に消す(v=42)。あとだと「切れたら消す」の予約がぬけて、ページを閉じても名前が残った */
    if (!readd) { readd = true; odSet = false; ref.child('players/' + me.id).set({ name: me.name, joined: myJoined }).then(() => { readd = false; }).catch(() => { readd = false; }); }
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
  if (st === 'result') { lateSubmit(); if (page === 'review' && rv) return drawReview(); return drawResult(); }
  if (st === 'table') return drawTable(false);
  if (st === 'final') return drawTable(true);
  if (st === 'team' && room.tm) return onTeam();
  drawLobby();
}
/* 管理者: 全員が提出したか、5分(+少し)たったら、結果へ */
/* テストを受けている人(始まったときにいた人)が全員提出したか、5分(+少し)たったら、管理者が結果へ進める。
   接続が切れた人は60秒待つ(戻ってこなければ、その人は待たない) */
function allIn() {
  const ans = room.ans || {}, pl = room.players || {}, now = Date.now();
  const ps = Object.keys(room.test.pl || {}).length ? Object.keys(room.test.pl) : Object.keys(pl);
  return !!ps.length && ps.every(u => ans[u] || (!pl[u] && gone[u] && now - gone[u] >= GONE_WAIT));
}
function hostCheck() {
  if (!ref || !room || room.state !== 'test' || !isHost() || !room.test || typeof room.test.at !== 'number') return;
  if (allIn() || nowS() > room.test.at + DUR + 8000) ref.update({ state: 'result' });
}
/* 抜けた人を見つけた時刻(戻ってきたら消す) */
function watchGone() {
  const pl = room.players || {}, now = Date.now();
  Object.keys(Object.assign({}, room.test && room.test.pl, room.tm && room.tm.nm)).forEach(u => { if (pl[u]) delete gone[u]; else gone[u] = gone[u] || now; });
}
/* テスト中の時計で、管理者は結果に進めるか見る */
setInterval(() => { if (room && room.state === 'test') hostCheck(); }, 1000);

/* ===== 遊んだ人の手書きのお手本(v=14) =====
   Firebase の sa-hand に {t, d}(d は {字: [Ink.enc の形, …]} の JSON 文字列)。muddys-notes の GitHub Actions が1時間ごとに作りなおす。
   前に読んだものは この端末に覚えておいて、すぐ使う(つながらないときも効く) */
function useHand(d) { try { Ink.setHand(JSON.parse(d)); return true; } catch (e) { console.warn('sa-hand', e); return false; } }
function loadHand() {
  const old = LS.get('sa-hand'); if (old) useHand(old);
  if (!db) return;
  db.ref('sa-hand').once('value').then(s => { const v = s.val(); if (v && typeof v.d === 'string' && v.d !== old && useHand(v.d)) LS.set('sa-hand', v.d); }).catch(() => { });
}

/* ===== かな・カタカナ・英語を読む小さなAI(v=20。data/ai.js) =====
   読めたら、前の読み方で読んだ結果(segCache)は捨てる。読めなくても、前の読み方で遊べる */
let aiP = null;
function loadAI() {
  return aiP || (aiP = Ink.load('ai').then(() => { for (const k in segCache) delete segCache[k]; }).catch(e => { console.warn('ai', e); aiP = null; }));
}

/* ===== はじめに: Firebase につなぐ(だめでも、ひとりで練習はできる) ===== */
function boot() {
  loadAI();
  if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') { loadHand(); return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)')); }
  try {
    firebase.initializeApp(firebaseConfig);
    /* App Check: このサイトから来たアクセスだと証明する(サイトキーは公開してよいもの。失敗してもゲームは続ける) */
    try { firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(APP_CHECK_KEY), true); } catch (e) { console.warn('App Check', e); }
    db = firebase.database();
    db.ref('.info/serverTimeOffset').on('value', s => { off = s.val() || 0; });
  } catch (e) { console.warn(e); db = null; loadHand(); return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)')); }
  app.innerHTML = `<div class="loading">${logo(true)}<p>${T('接続中…')}</p></div>`;
  /* 見えない匿名ログイン。uid をそのままプレイヤーのIDにする */
  let started = false;
  const go = () => { if (started) return; started = true; loadHand(); home(); autoEnter(); };
  try { firebase.auth().signInAnonymously().then(c => { if (c && c.user && c.user.uid) me.id = c.user.uid; }).catch(e => console.warn('ログインできませんでした', e)).then(go); } catch (e) { go(); }
  setTimeout(go, 8000);
}
boot();
