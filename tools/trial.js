/* テストプレイ用のページだけで読む「お試し」(サイトの index.html には入れない。v=24)
   Firebase がなくても、相手のかわりにコンピューターが答えて、ダブルス・4人でチャレンジを見られる。
   使い方: index.html の game.js の前に <script src="trial.js"></script> を足す。最初の画面にボタンが出る。
   部屋のデータは、このページの中だけにある(にせの Firebase) */
window.SATrial = (() => {
  let data = {}, cb = null, tm = [], busy = '';
  const parts = p => p.split('/').filter(Boolean), clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
  const prune = o => { if (o && typeof o === 'object') { for (const k in o) { o[k] = prune(o[k]); if (o[k] === null) delete o[k]; } if (!Array.isArray(o) && !Object.keys(o).length) return null; } return o === undefined ? null : o; };
  const get = p => { let d = data; for (const k of parts(p)) { if (d == null || typeof d !== 'object') return null; d = d[k]; } return d === undefined ? null : d; };
  const put = (p, v) => { const ks = parts(p); if (!ks.length) { data = clone(v) || {}; return; } let d = data; ks.slice(0, -1).forEach(k => { if (!d[k] || typeof d[k] !== 'object') d[k] = {}; d = d[k]; }); d[ks[ks.length - 1]] = clone(v); };
  let pend = false; const fire = () => { data = prune(data) || {}; if (pend) return; pend = true; setTimeout(() => { pend = false; if (cb) cb(snap('')); bots(); }, 5); };
  const snap = p => ({ val: () => clone(get(p)), exists: () => get(p) !== null }), P = v => Promise.resolve(v);
  const mk = p => ({
    child: c => mk(p + '/' + c), set: v => { put(p, v); fire(); return P(); }, update: o => { for (const k in o) put(p + '/' + k, o[k]); fire(); return P(); }, remove: () => { put(p, null); fire(); return P(); },
    get: () => P(snap(p)), on: (e, f) => { cb = f; setTimeout(() => f(snap('')), 5); }, off: () => { cb = null; tm.forEach(clearTimeout); tm = []; busy = ''; },
    transaction: f => { const r = f(clone(get(p))); if (r === undefined) return P({ committed: false }); put(p, r); fire(); return P({ committed: true }); },
    onDisconnect: () => ({ remove: () => P(), cancel: () => P() }),
  });
  /* このページの中では confirm() が使えないので、いつも「はい」にする */
  try { window.confirm = () => true; } catch (e) { }
  const NAMES = ['けん', 'ゆうき', 'あや', 'たく', 'さくら', 'ハル', 'りん'];
  /* お手本の線を、人ごとに少しゆがめて「手書き」にする */
  function hand(ch, u) {
    const n = +u.slice(3), r = Array.from({ length: 6 }, () => Math.random() * 6.28), a = 1.4 + n * .35, w = (n % 2 ? 1 : -1) * .02 * n;
    return Ink.model(ch).map(p => p.flatMap((q, i) => { const s = p[i - 1]; return s ? [.25, .5, .75, 1].map(t => [s[0] + (q[0] - s[0]) * t, s[1] + (q[1] - s[1]) * t]) : [q]; }).map(([x, y]) => { const X = x - 54 + a * Math.sin(y / 23 + r[0]) + a * .5 * Math.sin(x / 17 + r[1]), Y = y - 54 + a * Math.sin(x / 25 + r[2]); return [54 + X * Math.cos(w) - Y * Math.sin(w), 54 + X * Math.sin(w) + Y * Math.cos(w)]; }));
  }
  function bots() {
    const t = data.tm, c = t && t.cur; if (data.state !== 'team' || !c || c.ph !== 'q') return;
    const key = t.n + ':' + c.i; if (busy === key) return; busy = key;
    const q = t.qs[c.i], all = ansAll(q), pick = [0, 1, 2, 3].map(() => all[Math.floor(Math.random() * all.length)]);   /* 正解が2つあるときは、組ごとにどちらかを書く */
    slotsOf(t, c.i).filter(s => s.u !== me.id).forEach(s => tm.push(setTimeout(() => {
      if (!data.tm || data.tm.n !== t.n || data.tm.cur.i !== c.i || data.tm.cur.ph !== 'q') return;
      const right = [...pick[t.kind === 'quad' ? 0 : s.g]][s.p]; let ch = right;
      if (Math.random() < .28) { const o = t.qs.filter(x => x.k === q.k).flatMap(x => [...x.a]).filter(x => x !== right); if (o.length) ch = o[Math.floor(Math.random() * o.length)]; }
      const ok = okBits(q, s.p, x => x === ch);
      put(`tm/ans/q${c.i}/${s.u}`, isDig(q) ? { v: ch, ok } : { v: q.k === 'kanji' ? '' : ch, ink: Ink.enc(hand(ch, s.u)), ok }); fire();
    }, (c.i ? 0 : 2000) + 2500 + Math.random() * 7000)));
  }
  async function start(play) {
    saveName(); if (!me.name) me.name = 'あなた';
    data = { state: 'lobby', set: { play, lv: 'k', ts: 'mix' }, players: { [me.id]: { name: me.name, joined: 1 } }, seat: {} };
    const n = play === 'quad' ? 4 : 7;
    NAMES.slice(0, n).forEach((nm, i) => { data.players['bot' + i] = { name: nm, joined: 2 + i }; data.seat[(play === 'quad' ? 'q' : 'd') + (i + 1)] = 'bot' + i; });
    if (play === 'quad') delete data.seat.q4;
    data.seat[play === 'quad' ? 'q0' : 'd0'] = me.id;
    await teamLoad('k'); code = 'お試し'; myJoined = 1; odSet = false; readd = false; gone = {}; tst = null; rv = null; solo = null;
    ref = mk(''); ref.on('value', s => { room = s.val(); onRoom(); });
  }
  return {
    home() {
      const so = document.getElementById('so'); if (!so || document.getElementById('tr1')) return;
      so.insertAdjacentHTML('afterend', `<h3 class="dash">お試し(相手はコンピューター)</h3><div class="btns" style="margin-top:4px"><button class="btn main" id="tr1"><span>ダブルス</span></button><button class="btn main" id="tr2"><span>4人でチャレンジ</span></button></div>`);
      document.getElementById('tr1').onclick = () => start('dbl'); document.getElementById('tr2').onclick = () => start('quad');
    },
    _data: () => data,
  };
})();
