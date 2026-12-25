/* ===== Study Arena: ダブルスと「4人でチャレンジ」(v=26。2026-12-23 決定) =====
   ダブルス: 2人1組。答えは必ず2文字で、1人が1文字ずつ書く。全部のペアが同じ問題を1問ずつ。1問30秒・10問。2文字そろって10点、片方だけ合っていたら5点(v=30〜)。
             追いつけなくなったらコールド。1組だけでも遊べる(そのときコールドはなし)
   4人でチャレンジ: 4文字の言葉を1人1文字ずつ。1問1分・10問。正解10点、合っていたのが1人だけなら +10点
   問題は questions2.js(SAQ2)。game.js より先に読む(game.js の中のものは、呼ばれたときに使う)。
   データの場所(sa-rooms/<ルームID> の中)
     set: {play: 'test'|'dbl'|'quad', lv: 'k'(子供)|'a'(大人), ts: 'koku'|'san'|'ri'|'sha'|'mix'}
     seat/<席>: uid   席は ダブルスが d0〜d7(2つで1組)、4人でチャレンジが q0〜q3
     state: 'team'
     tm: {n, kind, lv, ts, qs: [{id, s, t, a, k, b: [ほかの正解](あるときだけ)}], un: 組の一覧(ダブルスは [[uid, uid], …]、4人は [uid ×4]),
          od: 問題ごとの担当(ダブルスは 組ごとに 1なら1文字目と2文字目を入れかえ、4人は 何文字目をだれが書くか), nm/<uid>: 名前, cl/<uid>: 色,
          ans/q<問題の番号>/<uid>: {v: 読んだ字・数字, ink: 書いた線, ok: 合っている正解の印(1=a, 2=b[0], 4=b[1] …の足し算。0なら✕)},
          cur: {i: 問題の番号, ph: 'q'(答える)|'r'(発表)|'end'(おわり), at: 始まった時刻, sc: [この問題の前までの点], ok: [1文字ずつの〇✕], pt: [この問題の点], w: 大きく出す正解の番号, h: [問題ごとの点], cold: 1}}
   次へ進めるのは管理者(管理者のスマホが止まっているときは、5秒おくれてほかの人が進める)。cur はトランザクションで書きかえるので、2回進まない */
const TEAM = {
  NQ: 10, HALF: 5, DUR: { dbl: 30000, quad: 60000 }, LEAD: 3000, LATE: 2500,
  /* 発表の時間(ms): はじめの「答えの発表！」/ 1文字 / 全部出たあと / 正解の画面 */
  IN: 1000, ONE: 1500, GAP: 700, RES: 5550,
};
const PLAY = { test: 'テスト', dbl: 'ダブルス', quad: '4人でチャレンジ' };
const LV = { k: '子供(小6まで)', a: '大人(中3まで)' }, LVS = { k: '子供', a: '大人' };
const PAIR = ['A', 'B', 'C', 'D'];
const tsName = s => s === 'mix' ? T('まぜる') : subjName(s);
/* ルームの設定(その組み合わせがなければ直す) */
function teamSet() {
  const st = (room && room.set) || {}, lv = st.lv === 'a' ? 'a' : 'k', subs = SAQ2.subjects(lv).concat(['mix']);
  return { play: PLAY[st.play] ? st.play : 'test', lv, ts: subs.includes(st.ts) ? st.ts : 'mix', subs };
}
const teamLoad = lv => Promise.all([Ink.loadGrades([1, 2, 3, 4, 5, 6].concat(lv === 'a' ? [7] : [])), loadAI()]).catch(e => console.warn('team', e));

/* ===== 席 ===== */
const seatKeys = play => Array.from({ length: play === 'quad' ? 4 : 8 }, (_, i) => (play === 'quad' ? 'q' : 'd') + i);
/* その席の人(いなくなった人の席は、あいている席と同じ) */
const seatOf = k => { const u = room.seat && room.seat[k]; return u && room.players && room.players[u] ? u : null; };
/* そろっている組(ダブルスは席の番号 0〜3、4人は [0] か []) */
const readyUnits = play => play === 'quad' ? (seatKeys('quad').every(seatOf) ? [0] : []) : [0, 1, 2, 3].filter(i => seatOf('d' + i * 2) && seatOf('d' + (i * 2 + 1)));
async function sit(key) {
  const mine = seatKeys(key[0] === 'q' ? 'quad' : 'dbl').filter(k => room.seat && room.seat[k] === me.id);
  if (mine.includes(key)) return ref.child('seat/' + key).remove();
  if (seatOf(key)) return;
  const pl = room.players || {};
  try {
    const r = await ref.child('seat/' + key).transaction(u => u && u !== me.id && pl[u] ? undefined : me.id);
    if (!r || !r.committed || !ref) return;
    const up = {}; mine.forEach(k => up[k] = null);
    if (mine.length) await ref.child('seat').update(up);
  } catch (e) { console.warn(e); }
}
/* 全員をくじ引きで座らせる(管理者)。人数が多いときや奇数のときは、余った人が観戦 */
function seatRandom(play) {
  const us = shuffle(plist().map(([u]) => u)), ks = seatKeys(play), n = play === 'quad' ? 4 : Math.floor(us.length / 2) * 2, up = {};
  ks.forEach((k, i) => up[k] = i < n && us[i] ? us[i] : null);
  if (play === 'dbl' && us.length === 1) up.d0 = us[0];
  ref.child('seat').update(up);
}
function shuffle(a, R = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ===== ロビー(ダブルス・4人でチャレンジ) ===== */
/* 「遊び方」の行(ふつうのロビーにも出す) */
const playRow = (play, pick, dis) => `<div class="row"><i>${T('遊び方')}</i><div class="pick">${Object.keys(PLAY).map(v => pick('play', v, T(PLAY[v]), v === play, dis && v !== play)).join('')}</div></div>`;
function drawTeamLobby() {
  page = 'lobby'; stopTest(); tst = null; rv = null; guard('room', leave);
  const host = isHost(), { play, lv, ts, subs } = teamSet(), quad = play === 'quad', hid = (plist()[0] || [])[0], ks = seatKeys(play), rd = readyUnits(play);
  teamLoad(lv);
  const pick = (k, v, label, sel, dis) => `<button class="pk ${dis ? 'off' : ''}" data-k="${k}" data-v="${v}" ${!host || dis ? 'disabled' : ''}>${label}${sel ? PP.ring(PP.RED, k + v, 2.2) : ''}</button>`;
  const seat = k => {
    const u = seatOf(k);
    return `<button class="se ${u ? '' : 'no'}" data-seat="${k}">${PP.rectSvg(u ? PP.INK : '#9aa6bd', u ? 1.5 : 1.4, '#fff', u ? '' : '5 4', 'se' + k)}${u ? `${PP.seal(colorOf(u), pname(u))}<span class="nm ${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${esc(pname(u))}</span>${u === hid ? PP.crown : ''}` : `<span>${T('あいています')}</span>`}</button>`;
  };
  const seats = quad ? `<div class="seats four">${ks.map(seat).join('')}</div>`
    : `<div class="seats">${PAIR.map((L, i) => `<div class="pr ${rd.includes(i) ? 'on' : ''}" style="transform:rotate(${[-.7, .6, .5, -.6][i]}deg)"><div class="n"><b>${L}</b>${T('ペア')}</div>${seat('d' + i * 2)}${seat('d' + (i * 2 + 1))}</div>`).join('')}</div>`;
  const stand = plist().filter(([u]) => !ks.some(k => seatOf(k) === u));
  app.innerHTML = `<div class="lobby team"><div class="hd">${logo(false)}<div class="tag rid">${T('ルームID')}<b>${esc(code)}</b></div></div>
<div class="set"><span class="ttl">${host ? T('設定(管理者)') : T('設定')}</span>${playRow(play, pick)}
<div class="row"><i>${T('レベル')}</i><div class="pick">${['k', 'a'].map(v => pick('lv', v, T(LV[v]), v === lv)).join('')}</div></div>
${quad ? '' : `<div class="row"><i>${T('教科')}</i><div class="pick">${['koku', 'san', 'ri', 'sha', 'mix'].map(v => pick('ts', v, tsName(v), v === ts, !subs.includes(v))).join('')}</div></div>`}</div>
<div class="sh"><div>${T('席')}<small>${T('押すと座れます')}</small></div>${host ? `<button class="btn xs" id="rnd"><span>${T('ランダム')}</span></button>` : ''}</div>
${seats}
<div class="stand">${stand.length ? T('まだ座っていない人:') + stand.map(([u, p]) => `<span class="p">${PP.seal(colorOf(u), p.name)}<span class="${u === me.id ? 'me' : ''}" style="color:${colorOf(u)}">${esc(p.name)}</span></span>`).join('') : ''}</div>
${host ? `<button id="st" class="btn main wide" ${rd.length ? '' : 'disabled'}><span>${rd.length && !quad ? T('スタート({p})', { p: rd.map(i => PAIR[i]).join('・') }) : T('スタート')}</span></button>` : `<div class="wait">${T('管理者がスタートするのを待っています')}</div>`}
<div class="tfo"><div class="hint">${quad ? T('4つの席がうまると始められます。') : T('2人そろったペアが出ます。')}<br>${T('座らなかった人は観戦です。')}</div><button id="lv" class="btn xs"><span>${T('ルームを出る')}</span></button></div></div>`;
  $('lv').onclick = leave;
  app.querySelectorAll('[data-seat]').forEach(b => b.onclick = () => sit(b.dataset.seat));
  if (!host) return;
  app.querySelectorAll('.pk').forEach(b => b.onclick = () => ref.child('set').update({ [b.dataset.k]: b.dataset.v }));
  $('rnd').onclick = () => seatRandom(play);
  $('st').onclick = () => { $('st').disabled = true; startTeam(play, lv, ts); };
}

/* ===== 問題を選んで始める(管理者) ===== */
/* 最近出た問題は後回し(くじ引き → 前に出た順)。同じ答えは1回だけ */
function teamPick(list, n, used) {
  const seen = seenAll(), at = new Map(), out = [], by = {};
  /* 番号の種類(「d-k-koku」など)ごとに、その6割までの最近の問題を後回しにする */
  list.forEach(q => (by[seenKey(q.id)] ||= new Set()).add(q.id));
  for (const k in by) { const m = Math.floor(by[k].size * SEEN_R); if (m && Array.isArray(seen[k])) seen[k].filter(id => by[k].has(id)).slice(-m).forEach((id, i) => at.set(id, i + 1)); }
  for (const q of shuffle(list).sort((x, y) => (at.get(x.id) || 0) - (at.get(y.id) || 0))) { if (out.length >= n) break; const as = ansAll(q); if (as.some(a => used.has(a))) continue; as.forEach(a => used.add(a)); out.push(q); }
  return out;
}
/* ことわざを まぜる(v=33): n 問のうち約3割(10問なら3問、2〜4問なら1問) */
const KOTO_R = .3;
function withKoto(kind, lv, list, n, used) {
  const is = q => q.t.startsWith('ことわざ');   /* 前から国語に入っていることわざも、ことわざのほうで数える */
  const k = teamPick(SAQ2.koto(kind, lv).concat(list.filter(is)), Math.round(n * KOTO_R), used);
  return shuffle(k.concat(teamPick(list.filter(q => !is(q)), n - k.length, used)));
}
function teamQs(kind, lv, ts) {
  const N = TEAM.NQ, used = new Set();
  if (kind === 'quad') return withKoto('quad', lv, SAQ2.pool('quad', lv), N, used);
  const one = (s, n) => s === 'san' ? SAQ2.mathPair(n, Math.floor(Math.random() * 1e9)) : s === 'koku' ? withKoto('dbl', lv, SAQ2.pool('dbl', lv, s), n, used) : teamPick(SAQ2.pool('dbl', lv, s), n, used);
  if (ts !== 'mix') return one(ts, N);
  const subs = shuffle(SAQ2.subjects(lv));
  return shuffle(subs.flatMap((s, i) => one(s, Math.floor(N / subs.length) + (i < N % subs.length ? 1 : 0))));
}
function startTeam(kind, lv, ts) {
  const rd = readyUnits(kind); if (!rd.length) return;
  const un = kind === 'quad' ? seatKeys('quad').map(seatOf) : rd.map(i => [seatOf('d' + i * 2), seatOf('d' + (i * 2 + 1))]);
  const qs = teamQs(kind, lv, ts), nm = {}, cl = {};
  un.flat().forEach(u => { nm[u] = pname(u); cl[u] = colorOf(u); });
  const od = qs.map(() => kind === 'quad' ? shuffle([0, 1, 2, 3]) : un.map(() => Math.random() < .5 ? 1 : 0));
  ref.update({ state: 'team', test: null, ans: null, prog: null, tm: { n: Math.floor(Math.random() * 1e9), kind, lv, ts, qs, un, od, nm, cl, cur: { i: 0, ph: 'q', at: TS(), sc: un.map(() => 0) } } });
}

/* ===== 計算(だれがどの字か・点) ===== */
const teamDur = (tm, i) => TEAM.DUR[tm.kind] + (i === 0 ? TEAM.LEAD : 0);
/* 発表する順の一覧 [{u, g: 組の番号(4人なら人の番号), p: 何文字目}] */
function slotsOf(tm, i) {
  const o = tm.od[i];
  if (tm.kind === 'quad') return o.map((k, p) => ({ u: tm.un[k], g: k, p }));
  return tm.un.flatMap((us, g) => [0, 1].map(p => ({ u: us[o[g] ? 1 - p : p], g, p })));
}
const ansOf = (tm, i) => (tm.ans && tm.ans['q' + i]) || {};
const isDig = q => q.k === 'd2' || q.k === 'dot' || q.k === 'frac';
/* 正解の一覧(先に書いてあるほうが先) */
const ansAll = q => [q.a].concat(q.b || []);
/* p文字目に書いた字が、どの正解の字と合っているかの印(1=1つ目, 2=2つ目, 4=3つ目 …)。same(字) は、その字と合っているか */
const okBits = (q, p, same) => ansAll(q).reduce((n, a, k) => n | (same([...a][p]) ? 1 << k : 0), 0);
/* いちばん多くの字が合っている正解の番号(同じ数なら先のほう) */
function bestAns(q, bits) {
  let w = 0, m = -1; ansAll(q).forEach((_, k) => { const n = bits.filter(b => b >> k & 1).length; if (n > m) { m = n; w = k; } }); return { w, m };
}
/* 1問の点: {ok: [1文字ずつ], pt: [組・人ごとの点], w: 大きく出す正解の番号}
   正解が2つ以上あるときは、組(4人なら4人)の字をならべて、いちばん合っている1つの正解だけで〇✕をつける(おに+すび は✕) */
function teamScore(tm, i) {
  const q = tm.qs[i], A = ansOf(tm, i), S = slotsOf(tm, i), bits = S.map(s => (A[s.u] && +A[s.u].ok) || 0), pt = tm.un.map(() => 0), step = tm.kind === 'quad' ? S.length : 2, ok = [];
  let w = 0, m = -1;
  for (let k = 0; k < S.length; k += step) { const b = bits.slice(k, k + step), x = bestAns(q, b); b.forEach(v => ok.push(v >> x.w & 1)); if (x.m > m) { m = x.m; w = x.w; } }
  if (tm.kind === 'quad') { const n = ok.filter(Boolean).length; S.forEach((s, k) => { if (ok[k]) pt[s.g] = n === 1 ? 20 : 10; }); return { ok, pt, w }; }
  tm.un.forEach((_, g) => {
    const v = [0, 1].map(p => { const a = A[S[g * 2 + p].u]; return a && a.v != null ? String(a.v) : ''; });
    /* 分数は、大きさが同じなら2人とも〇。ちがうときは、数字が正解と同じ人だけ〇 */
    if (q.k === 'frac' && /^\d$/.test(v[0]) && /^\d$/.test(v[1])) { if (SAMath.sameFrac(v, [...q.a])) ok[g * 2] = ok[g * 2 + 1] = 1; }
    pt[g] = ok[g * 2] && ok[g * 2 + 1] ? 10 : ok[g * 2] || ok[g * 2 + 1] ? TEAM.HALF : 0;   /* 片方だけでも5点(v=30〜) */
  });
  return { ok, pt, w };
}
/* 追いつけない: 2位の組が残りを全部正解しても、1位に届かない(同点になれるなら続ける) */
function teamCold(tm, sc, i) {
  if (tm.kind !== 'dbl' || sc.length < 2) return false;
  const s = sc.slice().sort((a, b) => b - a);
  return i < tm.qs.length - 1 && s[0] > s[1] + (tm.qs.length - 1 - i) * 10;
}
const revealEnd = tm => TEAM.IN + slotsOf(tm, 0).length * TEAM.ONE + TEAM.GAP;

/* ===== 進める ===== */
let tgo = { key: '', t: 0 };
function teamCheck() {
  if (!ref || !room || room.state !== 'team' || !room.tm || !room.tm.cur) return;
  const tm = room.tm, c = tm.cur, now = nowS(); if (c.ph === 'end' || typeof c.at !== 'number') return;
  const el = now - c.at, A = ansOf(tm, c.i), pl = room.players || {};
  let late;   /* 進めてよい時刻をどれだけすぎたか(ms。まだなら負) */
  if (c.ph === 'q') {
    const all = slotsOf(tm, c.i).every(s => A[s.u] || (!pl[s.u] && gone[s.u] && Date.now() - gone[s.u] >= GONE_WAIT));
    if (all) { teamCheck.all = teamCheck.all && teamCheck.all.k === tm.n + ':' + c.i ? teamCheck.all : { k: tm.n + ':' + c.i, t: Date.now() }; late = Date.now() - teamCheck.all.t; }
    else late = el - teamDur(tm, c.i) - TEAM.LATE;
  } else late = el - revealEnd(tm) - TEAM.RES;
  if (late < (isHost() ? 0 : 5000)) return;
  const key = tm.n + ':' + c.i + c.ph; if (tgo.key === key && Date.now() - tgo.t < 3000) return;
  tgo = { key, t: Date.now() };
  let nx;
  if (c.ph === 'q') nx = Object.assign({ i: c.i, ph: 'r', at: TS(), sc: c.sc, h: c.h || null }, teamScore(tm, c.i));
  else {
    const sc = c.sc.map((x, g) => x + (c.pt[g] || 0)), h = (c.h || []).concat([c.pt]), cold = teamCold(tm, sc, c.i);
    nx = cold || c.i >= tm.qs.length - 1 ? { i: c.i, ph: 'end', at: TS(), sc, h, cold: cold ? 1 : null } : { i: c.i + 1, ph: 'q', at: TS(), sc, h };
  }
  ref.child('tm/cur').transaction(x => !x ? x : x.i === c.i && x.ph === c.ph ? nx : undefined).catch(e => console.warn(e));
}

/* ===== 画面 ===== */
let tui = null;   /* いま出している画面 {key, …} */
function stopTeam() { if (tui) { cancelAnimationFrame(tui.raf); clearInterval(tui.iv); tui.pad && tui.pad.stop && tui.pad.stop(); } tui = null; }
function onTeam() {
  const tm = room.tm, c = tm && tm.cur; if (!c || typeof c.at !== 'number') return;
  const key = tm.n + ':' + c.i + ':' + c.ph + (c.ph === 'end' && isHost() ? 'h' : '');
  if (!tui || tui.key !== key || page !== 'team') { stopTeam(); page = 'team'; guard('room', leave); const my = tui = { key, tm }; window.scrollTo(0, 0);
    /* とちゅうで読み直した人は、ロビーを通らないので、ここでも字のデータを読む(読んであれば、すぐ終わる) */
    my.ld = teamLoad(tm.lv).then(() => { my.rdy = true; });
    (c.ph === 'q' ? drawTeamQ : c.ph === 'r' ? drawTeamR : drawTeamEnd)(tm, c); }
  else if (c.ph === 'q') { tui.tm = tm; updateTeamQ(tm, c); }
  teamCheck();
}
const tmTitle = tm => `${T(PLAY[tm.kind])}<small>${T(LVS[tm.lv])}${tm.kind === 'dbl' ? '・' + tsName(tm.ts) : ''}</small>`;
const tseal = (tm, u) => PP.seal((tm.cl || {})[u] || PP.COLORS[0], (tm.nm || {})[u] || '？');
const tname = (tm, u, self) => `<span class="${u === me.id ? 'me' : ''}" style="color:${(tm.cl || {})[u] || PP.COLORS[0]}">${u === me.id && self ? T('自分') : esc((tm.nm || {})[u] || '？')}</span>`;
const kindName = (q, n) => T({ kanji: '漢字 {n}文字', hira: 'ひらがな {n}文字', kata: 'カタカナ {n}文字', d2: '2けたの数', dot: '小数', frac: '分数' }[q.k], { n });
/* 問題の文([ ] は下線)。算数の分数だけは HTML がそのまま入っている(mathPair が作ったもの) */
const teamQT = q => q.s === 'san' ? `<p class="math">${mathSafe(q.t)}</p>` : `<p>${senHTML(q.t)}</p>`;
const mathSafe = t => esc(t).replace(/&lt;span class=&quot;fr&quot;&gt;&lt;i&gt;(\d+)&lt;\/i&gt;&lt;i&gt;(\d+)&lt;\/i&gt;&lt;\/span&gt;/g, '<span class="fr"><i>$1</i><i>$2</i></span>');

/* ----- 答える画面 ----- */
function teamScoreHTML(tm, c) {
  const A = ansOf(tm, c.i), mark = u => `<span class="${A[u] ? 'dn' : ''}">${tseal(tm, u)}</span>`;
  return tm.un.map((x, g) => { const us = [].concat(x), on = tm.kind === 'dbl' && us.includes(me.id); return `<div>${PP.rectSvg(on ? PP.RED : '#9aa6bd', on ? 2 : 1.3, '#fff', '', 'ts' + g)}<div class="in">${tm.kind === 'dbl' ? `<b class="L">${PAIR[g]}</b>` : ''}${us.map(mark).join('')}</div><div class="s2"><b>${c.sc[g]}</b>${T('点')}</div></div>`; }).join('');
}
function teamSlotsHTML(tm, c) {
  const S = slotsOf(tm, c.i), mine = S.find(s => s.u === me.id), q = tm.qs[c.i], A = ansOf(tm, c.i);
  const show = tm.kind === 'quad' ? S : mine ? S.filter(s => s.g === mine.g) : [];
  return show.map((s, k) => {
    const on = s.u === me.id, txt = on ? (tui.val ? `<b>${esc(tui.val)}</b>` : `<em>${T('ここ')}</em>`) : A[s.u] ? T('書いた！') : T('考え中');
    return `${k && q.k === 'dot' ? '<i class="pt">.</i>' : ''}<div>${q.k === 'frac' ? `<small>${k ? T('下(分母)') : T('上(分子)')}</small>` : ''}<div class="c">${PP.rectSvg(on ? PP.RED : '#9aa6bd', on ? 2.4 : 1.4, on ? '#fff4f2' : '#f1f3f7', '', 'sl' + k)}<span>${txt}</span></div><div class="nm">${tseal(tm, s.u)}${tname(tm, s.u, true)}</div></div>`;
  }).join('');
}
function leadHTML(q, p) {
  const w = q.k === 'd2' ? T(p ? '一の位' : '十の位') : q.k === 'dot' ? T(p ? '小数点の右' : '小数点の左') : q.k === 'frac' ? T(p ? '下(分母)' : '上(分子)') : T('{n}文字目', { n: p + 1 });
  return isDig(q) ? T('あなたは {w} を入れてください', { w: `<b>${w}</b>` }) : T('あなたは {w} を書いてください', { w: `<b>${w}</b>` });
}
function updateTeamQ(tm, c) {
  const a = $('tsc'), b = $('tsl'); if (a) a.innerHTML = teamScoreHTML(tm, c); if (b) b.innerHTML = teamSlotsHTML(tm, c);
  if (!tui.sent && ansOf(tm, c.i)[me.id]) teamSentView();
}
function drawTeamQ(tm, c) {
  const q = tm.qs[c.i], S = slotsOf(tm, c.i), mine = S.find(s => s.u === me.id), n = tm.kind === 'quad' ? 4 : 2, dig = isDig(q);
  if (c.i === 0) markSeen(tm.qs);
  const area = !mine ? `<div class="wtx">${PP.pencil}${T('観戦中です。みんなの答えを待っています')}</div>`
    : dig ? `<div class="keys five">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(k => `<button class="btn" data-k="${k}"><span>${k}</span></button>`).join('')}</div><button class="btn main go" id="ok"><span>${T('答える')}</span></button><div class="mt"><span>${T('計算メモ')}</span><button class="btn xs" id="un"><span>${T('1本もどす')}</span></button><button class="btn xs" id="cl"><span>${T('全部消す')}</span></button></div><div class="pad wide memop lo" id="pad"></div>`
    : `<div class="kpad"><div class="pad" id="pad"></div></div><div class="krow"><button class="btn" id="un"><span>${T('1画もどす')}</span></button><button class="btn" id="cl"><span>${T('全部消す')}</span></button></div><button class="btn main go" id="ok"><span>${T('答える')}</span></button>`;
  app.innerHTML = `<div class="test teamq"><div class="hd"><div class="ttl">${tmTitle(tm)}</div><div class="timer">${T('のこり')}<b id="ttm"></b></div></div>
<div class="sc" id="tsc">${teamScoreHTML(tm, c)}</div>
<div class="q"><div class="no"><b>${c.i + 1}</b>${T('問目')}<small>/ ${T('{n}問', { n: tm.qs.length })}</small><span class="sb">${kindName(q, n)}</span></div>${teamQT(q)}</div>
<div class="sl" id="tsl">${teamSlotsHTML(tm, c)}</div>${mine ? `<div class="lead" id="tld">${leadHTML(q, mine.p)}</div>` : ''}
<div id="tar">${area}</div>
<div class="tbot"><button class="btn xs" id="qt"><span>${T('ルームを出る')}</span></button></div><div class="toast" id="toast"></div></div>`;
  $('qt').onclick = () => { if (confirm(T('ルームを出ますか？'))) leave(); };
  const my = tui, tick = () => {
    if (tui !== my) return;
    const l = c.at + teamDur(tm, c.i) - nowS(), el = $('ttm'); if (el) el.textContent = mmss(Math.min(l, TEAM.DUR[tm.kind]));
    if (l <= 0 && mine && !my.sent) teamSubmit(true);
    teamCheck();
  };
  my.iv = setInterval(tick, 200); tick();
  if (!mine) return;
  const bits = same => okBits(q, mine.p, same); my.val = ''; my.mine = mine;
  if (ansOf(tm, c.i)[me.id]) return teamSentView();
  const slots = () => { const b = $('tsl'); if (b) b.innerHTML = teamSlotsHTML(my.tm, c); };
  if (dig) {
    app.querySelectorAll('.keys button').forEach(b => b.onclick = () => { my.val = b.dataset.k; slots(); app.querySelectorAll('.keys button').forEach(x => x.classList.toggle('on', x === b)); });
    my.pad = memoPad($('pad')); my.make = () => ({ v: my.val, ok: bits(c => c === my.val) });
    $('un').onclick = () => { const k = my.pad.strokes().length; if (k) my.pad.remove([k - 1]); };
    $('cl').onclick = () => my.pad.clear();
  } else {
    const S0 = 212, el = $('pad'), cands = q.k === 'hira' ? HIRA : q.k === 'kata' ? KATA : null;
    el.innerHTML = `${padFrame(S0)}<svg class="pf" viewBox="0 0 ${S0} ${S0}"><g stroke-dasharray="5 5">${PP.line(S0 / 2, 8, S0 / 2, S0 - 8, '#b7c0d0', 1.3, .3)}${PP.line(8, S0 / 2, S0 - 8, S0 / 2, '#b7c0d0', 1.3, .3)}</g></svg>`;
    /* かなは、手を止めたら読んだ字を「ここ」に出す(まちがって読まれたら、書き直せる)。漢字は形だけを見るので出さない */
    const read = s => { const r = Ink.read(s, cands, {}); return r && r.ch && r.ch !== '?' ? r.ch : ''; };
    my.pad = Ink.pad(el, { size: S0, width: 6, wait: cands ? 450 : 0, onIdle: s => { if (tui !== my || my.sent) return; my.val = read(s); slots(); if (!my.val) toast(T('読みとれませんでした。もう一度書いてね')); }, onChange: () => { if (my.val) { my.val = ''; slots(); } } });
    my.make = () => {
      const s = my.pad.strokes(); if (!s.length) return { v: '', ok: 0 };
      if (cands) { const v = read(s); return { v, ink: Ink.enc(s), ok: bits(c => c === v) }; }
      return { v: '', ink: Ink.enc(s), ok: bits(c => Ink.kanji(s, c).shape) };
    };
    $('un').onclick = () => my.pad.undo();
    $('cl').onclick = () => { const s = my.pad.strokes(); if (s.length) logDel(teamDelOf(my.tm, c.i), cands ? my.val || read(s) || '?' : [...q.a][mine.p], s); my.pad.clear(); };
  }
  $('ok').onclick = () => {
    if (dig ? !my.val : !my.pad.strokes().length) return toast(dig ? T('数字を選んでね') : T('マスに字を書いてね'));
    teamSubmit(false);
  };
}
/* 計算メモのわく(読み取らない。みんなにも見せない) */
function memoPad(el) {
  const W = Math.max(240, Math.round(el.clientWidth || 324)), H = Math.round(el.clientHeight || 168);
  PP.sd('wpf');
  el.innerHTML = `<svg class="pf" viewBox="0 0 ${W} ${H}"><path d="M1,1H${W - 1}V${H - 1}H1Z" fill="#fffef8"/><g stroke-dasharray="6 5">${PP.line(-2, 1, W + 2, 1, '#9aa6bd', 1.6, 1) + PP.line(W - 1, -2, W - 1, H + 2, '#9aa6bd', 1.6, 1) + PP.line(W + 2, H - 1, -2, H - 1, '#9aa6bd', 1.6, 1) + PP.line(1, H + 2, 1, -2, '#9aa6bd', 1.6, 1)}</g></svg>`;
  return Ink.wpad(el, { w: W, h: H, width: 2.3, still: true });
}
function teamSubmit(auto) {
  const my = tui; if (!my || my.sent || !my.make || !room || !room.tm) return;
  const c = room.tm.cur; if (c.ph !== 'q') return;
  /* 字のデータがまだなら、読めてから〇✕をつけて送る */
  if (!my.rdy && !isDig(my.tm.qs[c.i])) { my.ld.then(() => { if (tui === my) teamSubmit(auto); }); return; }
  const a = my.make(); if (!auto && !isDig(my.tm.qs[c.i]) && my.tm.qs[c.i].k !== 'kanji' && !a.v) return toast(T('読みとれませんでした。もう一度書いてね'));
  my.last = a; my.val = a.v || '';
  /* 送れなかったら、もう一度押せるようにもどす */
  ref.child(`tm/ans/q${c.i}/${me.id}`).set(a).catch(e => { console.warn(e); });
  teamSentView();
}
/* 答えたあと: 自分の書いた字を見せて待つ */
function teamSentView() {
  const my = tui; if (!my || my.sent) return; my.sent = true;
  const c = room.tm.cur, a = my.last || ansOf(room.tm, c.i)[me.id] || {}, el = $('tar'), ld = $('tld');
  my.pad && my.pad.stop && my.pad.stop();
  if (ld) ld.innerHTML = T('答えました！');
  if (el) el.innerHTML = `<div class="tmy">${teamGlyph(a)}</div><div class="wait">${T('みんなの答えを待っています')}</div>`;
}
/* 書いた字(数字は活字)。白紙なら「(白紙)」 */
function teamGlyph(a) {
  if (a && a.ink) return `<svg class="hwg" viewBox="0 0 109 109"><path d="${Ink.svgPath(Ink.dec(a.ink))}" fill="none" stroke="#2b2f3a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (a && a.v) return `<svg class="hwg" viewBox="0 0 109 109"><text x="54.5" y="88" font-size="96" text-anchor="middle" fill="#2b2f3a" font-family="Yusei Magic,sans-serif">${esc(a.v)}</text></svg>`;
  return `<span class="blank">${T('(白紙)')}</span>`;
}

/* ----- 発表 → 正解と点。サーバーの時刻に合わせて動かすので、みんなの画面が同時に進む ----- */
function teamAnswer(q, w) {
  const all = ansAll(q), [x, y] = [...q.a];
  if (all.length > 1) return `${esc(all[w] || q.a)}<small>${T('{a} も〇', { a: all.filter((_, k) => k !== (all[w] ? w : 0)).map(esc).join('・') })}</small>`;
  return q.k === 'dot' ? `${x}.${y}` : q.k === 'frac' ? `<span class="fr"><i>${x}</i><i>${y}</i></span>` : esc(q.a);
}
function drawTeamR(tm, c) {
  const q = tm.qs[c.i], S = slotsOf(tm, c.i), A = ansOf(tm, c.i), quad = tm.kind === 'quad', { IN, ONE } = TEAM, T1 = revealEnd(tm), my = tui, U = quad ? S : tm.un.map((us, g) => ({ g }));
  const at = (k, p) => quad ? k : k * 2 + p, sep = p => p && q.k === 'dot' ? '<b class="dt">.</b>' : p && q.k === 'frac' ? '<b class="dt">/</b>' : '';
  const OK = teamScore(tm, c.i).ok;   /* 片方だけのとき(△)は、どちらの字が合っていたか、1文字ずつ〇✕を出す(v=35) */
  /* 赤ペンの線(字が出たとき) */
  let z = ''; PP.sd('burst'); for (let k = 0; k < 22; k++) { const t = k / 22 * 6.283, s = Math.sin(t), o = Math.cos(t); if (s < -.72) continue; const r = 1 / Math.max(Math.abs(o), Math.abs(s)), e = 148 + (k * 7) % 12; z += `<path d="M${o * 136 * r},${s * 136 * r}L${o * e * r},${s * e * r}"/>`; }
  const n0 = c.sc, last = c.i >= tm.qs.length - 1 || teamCold(tm, c.sc.map((x, g) => x + c.pt[g]), c.i);
  app.innerHTML = `<div class="teamr"><div class="hd"><div class="ttl">${tmTitle(tm)}</div><div class="timer y"><b>${c.i + 1}</b> / ${T('{n}問', { n: tm.qs.length })}</div></div>
<div class="q">${teamQT(q)}</div><div class="stage"><div class="intro"><span>${T('答えの発表！')}</span></div>
<div class="rv"><div class="who"></div><div class="big"><div class="pp"></div><svg class="bz" viewBox="-162 -162 324 324"><g stroke="${PP.RED}" stroke-width="3" stroke-linecap="round">${z}</g></svg><div class="g"></div></div>
<div class="mini ${quad ? 'q1' : ''}" style="grid-template-columns:repeat(4,1fr)">${U.map((x, k) => `<div>${PP.rectSvg('#9aa6bd', 1.3, '#fff', '', 'mi' + k)}<div class="h">${quad ? tseal(tm, x.u) + tname(tm, x.u) : `<b>${PAIR[k]}</b>` + [0, 1].map(p => tseal(tm, S[at(k, p)].u)).join('')}</div><div class="cs">${(quad ? [0] : [0, 1]).map(p => `${sep(p)}<div class="c"><span>?</span><i>${teamGlyph(A[S[at(k, p)].u])}</i></div>`).join('')}</div></div>`).join('')}</div></div>
<div class="rs"><div class="cor2"><span>${T('正解')}</span><b>${teamAnswer(q, c.w || 0)}</b></div><div class="cards2">${U.map((x, k) => {
    const g = x.g, us = quad ? [x.u] : [0, 1].map(p => S[at(k, p)].u), ok = c.pt[g] > 0, half = !quad && ok && c.pt[g] < 10;
    return `<div class="cd2" style="transform:rotate(${[-.8, .7, .6, -.7][k % 4]}deg)"><div class="w">${quad ? '' : `<b>${PAIR[k]}</b>`}${us.map(u => tseal(tm, u) + tname(tm, u)).join('')}</div><div class="hh ${quad ? 'one' : ''}">${us.map((u, p) => `${sep(p)}<i>${teamGlyph(A[u])}${A[u] && A[u].ink && A[u].v ? `<small>${esc(A[u].v)}</small>` : ''}${half ? `<span class="m1">${OK[at(k, p)] ? PP.maruS('m1' + k + p) : PP.batsuS('m1' + k + p)}</span>` : ''}</i>`).join('')}<span class="mkw">${half ? PP.sankaku('th' + k) : ok ? PP.maru('to' + k) : PP.batsu('tx' + k)}</span></div><div class="pt"><em>${c.pt[g] ? '+' + c.pt[g] : ''}</em><span><b class="s">${n0[g]}</b> ${T('点')}</span></div>${quad && c.pt[g] === 20 ? `<div class="bn">${T('1人だけ正解！ボーナス')}</div>` : ''}</div>`;
  }).join('')}</div><div class="nx">&nbsp;</div></div></div></div>`;
  const $1 = s => app.querySelector(s), it = $1('.intro'), rvE = $1('.rv'), rs = $1('.rs'), wh = $1('.who'), bg = $1('.big'), gl = $1('.g'), bz = $1('.bz'), co = $1('.cor2'), ca = $1('.cards2'), nx = $1('.nx'), bn = $1('.bn');
  const cs = [...app.querySelectorAll('.mini .c')], mk = [...app.querySelectorAll('.mkw')], m1 = [...app.querySelectorAll('.m1')], em = [...app.querySelectorAll('.pt em')], sE = [...app.querySelectorAll('.pt .s')];
  const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ez = v => 1 - (1 - cl(v)) ** 3, back = v => { v = cl(v) - 1; return 1 + 2.7 * v ** 3 + 1.7 * v ** 2; };
  const pop = (e, t, d = 260, from = 0, rot = '') => { e.style.opacity = t < 0 ? 0 : cl(t / 90); e.style.transform = `scale(${from + (1 - from) * back(t / d)})${rot}`; };
  let cur = -1;
  const setT = t => {
    const i = cl(Math.floor((t - IN) / ONE), 0, S.length - 1), u = t - IN - i * ONE, res = t >= T1;
    it.style.display = t < IN ? '' : 'none'; pop(it.firstChild, t, 300, 1.6, ' rotate(-3deg)');
    rvE.style.display = t < T1 + 250 ? '' : 'none'; rvE.style.opacity = res ? 1 - ez((t - T1) / 250) : 1; rs.style.display = res ? '' : 'none';
    wh.style.visibility = bg.style.visibility = t < IN ? 'hidden' : '';
    if (i !== cur) { cur = i; const s = S[i]; wh.innerHTML = `<small>${quad ? '' : `${T('{p}ペア', { p: PAIR[s.g] })} ・ `}${T('{n}文字目', { n: s.p + 1 })}</small><div>${tseal(tm, s.u)}<span>${T('{n}さんの答え！', { n: `<span style="color:${(tm.cl || {})[s.u]}">${esc(tm.nm[s.u])}</span>` })}</span></div>`; gl.innerHTML = teamGlyph(A[s.u]); }
    /* 名前がすべりこむ → 紙 → 字がドン */
    const a = ez(u / 260), b = ez(u / 240), v = u - 480, sh = v > 110 && v < 330 ? Math.sin(v / 16) * 4 * (1 - (v - 110) / 220) : 0;
    wh.style.transform = `translateX(${(1 - a) * -260}px)`; wh.style.opacity = a;
    bg.style.transform = `translate(${sh}px,${(1 - b) * 26 + sh * .6}px) rotate(${i % 2 ? .8 : -.8}deg)`; bg.style.opacity = b;
    gl.style.opacity = v < 0 ? 0 : cl(v / 70); gl.style.transform = `scale(${v < 110 ? 2.3 - 1.36 * cl(v / 110) : 1 - .06 * (1 - cl((v - 110) / 160))})`;
    const w = v - 100; bz.style.opacity = w < 0 ? 0 : w < 260 ? 1 : cl(1 - (w - 260) / 240); bz.style.transform = `scale(${.9 + .12 * ez(w / 260)})`;
    cs.forEach((e, k) => { const x = t - IN - k * ONE - 900; e.firstChild.style.display = x < 0 ? '' : 'none'; pop(e.lastChild, x, 260, .3); });
    const r = t - T1 - 250; pop(co, r, 320, .5); ca.style.opacity = ez(r / 250);
    U.forEach((q1, k) => { const g = q1.g, y = r - 1750; pop(mk[k], r - 700 - k * 220, 260, 1.7); pop(em[k], y, 260, .3); sE[k].textContent = n0[g] + Math.round(c.pt[g] * ez((y - 200) / 500)); });
    m1.forEach(e => pop(e, r - 1300, 260, 1.7));
    if (bn) pop(bn, r - 1900, 320, .2, ' rotate(5deg)');
    const m = r > 2300 ? T(last ? '結果まで {n}' : '次の問題まで {n}', { n: `<b>${cl(3 - Math.floor((r - 2300) / 1000), 1, 3)}</b>` }) : '&nbsp;'; if (my.nx !== m) nx.innerHTML = my.nx = m;
  };
  const loop = () => { if (tui !== my) return; setT(Math.max(0, nowS() - c.at)); my.raf = requestAnimationFrame(loop); };
  my.iv = setInterval(teamCheck, 250); loop();
}

/* ----- おわり: 順位(同じ点は引き分け) ----- */
/* ----- 手書きを送る(v=26〜)。自分の書いた字だけ。書いた線は部屋の答え(tm.ans)から取るので、とちゅうで読み直しても送れる。
   中身は game.js の inkLog と同じ形。かなは kd('hira'|'kata')もつける。数字・計算メモは送らない ----- */
let tdel = { n: null, q: {} };   /* 「全部消す」で消した字(この端末だけ。読み直すと消える) */
function teamDelOf(tm, i) { if (tdel.n !== tm.n) tdel = { n: tm.n, q: {} }; return tdel.q[i] = tdel.q[i] || {}; }
function teamInk(tm) {
  const out = [];
  tm.qs.forEach((q, i) => {
    if (isDig(q) || i > tm.cur.i) return;
    const m = slotsOf(tm, i).find(s => s.u === me.id); if (!m) return;
    const a = ansOf(tm, i)[me.id] || {}, del = teamDelOf(tm, i).del; if (!a.ink && !del) return;
    const cs = ansAll(q).map(w => [...w][m.p]), more = del ? { del } : {};
    if (q.k === 'kanji') {
      /* 正解が2つ以上あるときは、合っていた字(なければ1つ目)とくらべる */
      const c = cs[Math.max(0, cs.findIndex((_, k) => +a.ok >> k & 1))];
      out.push(Object.assign({ k: 'kanji', ans: [c], ks: [a.ink || ''], r: [a.ink ? inkJudge(Ink.dec(a.ink), c) : null] }, more));
    } else out.push(Object.assign({ k: 'kana', kd: q.k, ans: [...new Set(cs)], v: a.v || '', m: 'one', ch: a.ink ? [a.ink] : [], raw: [] }, more));
  });
  return out.length ? out : null;
}
const teamWrote = tm => tm.qs.some((q, i) => !isDig(q) && i <= tm.cur.i && ((ansOf(tm, i)[me.id] || {}).ink || teamDelOf(tm, i).del));
function drawTeamEnd(tm, c) {
  const quad = tm.kind === 'quad', h = c.h || [], host = isHost(), id = code + ':' + tm.n, sent = () => LS.get('sa-tsent') === id;
  const rows = tm.un.map((x, g) => ({ g, us: [].concat(x), sc: c.sc[g] })).sort((a, b) => b.sc - a.sc);
  rows.forEach((r, i) => { r.rk = i && r.sc === rows[i - 1].sc ? rows[i - 1].rk : i + 1; });
  const win = rows.filter(r => r.rk === 1), solo1 = rows.length === 1, lab = r => quad ? tname(tm, r.us[0]) : r.us.map(u => tname(tm, u)).join('<i>&amp;</i>');
  const word = solo1 ? T('おつかれさま！') : win.length > 1 ? T('引き分け！') : c.cold ? T('コールド勝ち！') : T('優勝！');
  app.innerHTML = `<div class="standings fin teame"><div class="hd"><div class="ttl">${tmTitle(tm)}</div>${logo(false)}</div>
<div class="win">${PP.hanamaru(48, PP.RED, 2.4)}<div class="stps n${Math.min(win.length, 4)}">${win.flatMap(r => r.us).map(u => tseal(tm, u)).join('')}</div><div class="wn">${win.map(r => (quad ? '' : `<b>${PAIR[r.g]}</b>`) + r.us.map(u => tname(tm, u)).join('・')).join(' / ')}</div><div class="wp"><b>${win[0].sc}</b>${T('点')}</div><div class="tag win2">${word}</div></div>${solo1 ? '' : PP.confetti()}
<div class="memo rank">${rows.map(r => `<div class="r"><span class="rk">${r.rk === 1 && !solo1 ? PP.ring(PP.RED, 'tk' + r.g, 2) : ''}${solo1 ? '' : r.rk}</span>${quad ? '' : `<b class="L">${PAIR[r.g]}</b>`}<span class="nm">${lab(r)}</span><span class="sc">${r.sc}</span></div><div class="r mk1">${h.map((p, i) => !quad && p[r.g] > 0 && p[r.g] < 10 ? PP.sankakuS('g' + r.g + i) : p[r.g] > 0 ? PP.maruS('e' + r.g + i) : PP.batsuS('f' + r.g + i)).join('')}</div>`).join('')}</div>
<div class="note">${c.cold ? T('{n}問目で、2位が追いつけなくなったので、コールドです。', { n: c.i + 1 }) : solo1 ? '' : T('同じ点なら引き分けです。')}</div>
<div class="btns"><button class="btn" id="rv"><span>${T('答え合わせ')}</span></button>${host ? `<button class="btn main" id="go"><span>${T('ロビーにもどる')}</span></button>` : ''}</div>${host ? '' : `<div class="wait">${T('管理者が「ロビーにもどる」を押すのを待っています')}</div>`}${teamWrote(tm) ? inkSendBtn(sent()) : ''}<div class="bot"><button class="btn xs" id="lv"><span>${T('ルームを出る')}</span></button></div><div class="toast" id="toast"></div></div>`;
  $('lv').onclick = leave;
  /* 答え合わせ(v=35)。書き順に字のデータがいるので、読めてから押せるようにする */
  const vb = $('rv'), my = tui; vb.disabled = !my.rdy; my.ld.then(() => { vb.disabled = false; });
  vb.onclick = () => { my.ri = my.ri || 0; drawTeamReview(tm, c); };
  /* 漢字の判定に字のデータがいるので、読めてから押せるようにする */
  const sb = $('snd'); if (sb && !sent()) { sb.disabled = true; tui.ld.then(() => { sb.disabled = sent(); }); }
  bindInkSend({ g: tm.lv, s: tm.kind, log: () => teamInk(tm), sent, mark: v => LS.set('sa-tsent', v ? id : '') });
  if (host) $('go').onclick = () => ref.update({ state: 'lobby', tm: null });
}

/* ----- 答え合わせ(v=35): おわりの画面から、1問ずつ見返す。それぞれが好きにめくる。コールドのときは、やった問題だけ -----
   ダブルスはペアごとに1枚(1文字ずつ〇✕、右上に点)、4人でチャレンジは1人1枚。漢字は書き順のアニメも見られる */
function drawTeamReview(tm, c, anim) {
  const my = tui, i = my.ri, q = tm.qs[i], S = slotsOf(tm, i), A = ansOf(tm, i), quad = tm.kind === 'quad', N = c.i + 1, { ok, pt, w } = teamScore(tm, i);
  const mineG = tm.un.findIndex(x => [].concat(x).includes(me.id));
  /* 問題番号のマス: 自分(のペア)が〇はピンク、△は黄色、✕は灰色 */
  const nums = Array.from({ length: N }, (_, k) => {
    const p = mineG < 0 ? 0 : teamScore(tm, k).pt[mineG], cur = k === i, on = p > 0, half = !quad && on && p < 10;
    return `<button data-q="${k}">${PP.rectSvg(cur ? PP.RED : on ? PP.INK : '#9aa6bd', cur ? 2.2 : 1.3, half ? '#fff3c4' : on ? '#ffe0dc' : '#e9ecf1', '', 'r' + k)}<i style="color:${cur ? PP.RED : on ? PP.INK : '#8a93a6'}">${k + 1}</i></button>`;
  }).join('');
  const word = [...(ansAll(q)[w] || q.a)], kj = q.k === 'kanji' && word.every(x => Ink.strokeCount(x));
  const model = kj ? `<span class="mdw">${word.map((x, k) => `<button class="bx">${modelSVG(x, anim, word.slice(0, k).reduce((t, y) => t + Ink.strokeCount(y) * .55, 0))}</button>`).join('')}<button class="pl" id="pl2">${T('▶ 書き順')}</button></span>` : '';
  const sep = s => s.p && !quad ? (q.k === 'dot' ? '<b class="dt">.</b>' : q.k === 'frac' ? '<b class="dt">/</b>' : '') : '';
  const one = (s, k) => { const a = A[s.u]; return `${sep(s)}<div class="ch1"><div class="n1">${tseal(tm, s.u)}${tname(tm, s.u, true)}</div><div class="g1">${teamGlyph(a)}${ok[k] ? PP.maru('o' + i + k) : PP.batsu('x' + i + k)}${a && a.ink && a.v ? `<small>${esc(a.v)}</small>` : ''}</div></div>`; };
  const card = (k, h, g, b) => `<div class="cd3" style="transform:rotate(${[-.8, .7, .6, -.7][k % 4]}deg)"><div class="w3">${h}<span class="pt">${pt[g]}</span></div><div class="two3">${b}</div></div>`;
  const cards = quad ? S.map((s, k) => card(k, `<small>${T('{n}文字目', { n: s.p + 1 })}</small>`, s.g, one(s, k)))
    : tm.un.map((_, g) => card(g, `<b>${PAIR[g]}</b>${pt[g] >= 10 ? PP.maruS('w' + g) : pt[g] ? PP.sankakuS('w' + g) : PP.batsuS('w' + g)}`, g, [0, 1].map(p => one(S[g * 2 + p], g * 2 + p)).join('')));
  app.innerHTML = `<div class="review teamv"><div class="hd"><div class="ttl">${T('答え合わせ')}<small>${T(PLAY[tm.kind])}</small></div><button class="bk" id="bk">${T('結果にもどる')}</button></div>
<div class="nums">${nums}</div><div class="q2 q3"><b>${i + 1}</b>${teamQT(q)}</div><div class="cor">${T('正解')}<b>${teamAnswer(q, w)}</b>${model}</div>
<div class="cards ${cards.length === 1 ? 'one' : ''}">${cards.join('')}</div>
<div class="nav"><button class="btn" id="pv" ${i ? '' : 'disabled'}><span>${T('← 前の問題')}</span></button><button class="btn" id="nv" ${i < N - 1 ? '' : 'disabled'}><span>${T('次の問題 →')}</span></button></div></div>`;
  const go = k => { my.ri = k; drawTeamReview(tm, c); }, back = () => { guard('room', leave); drawTeamEnd(tm, c); window.scrollTo(0, 0); };
  guard('room', back);
  app.querySelectorAll('.nums button').forEach(b => b.onclick = () => go(+b.dataset.q));
  $('bk').onclick = back; $('pv').onclick = () => go(i - 1); $('nv').onclick = () => go(i + 1);
  app.querySelectorAll('.mdw button').forEach(b => b.onclick = () => drawTeamReview(tm, c, true));
  if (!anim) window.scrollTo(0, 0);
}
