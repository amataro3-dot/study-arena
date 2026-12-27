/* ===== Study Arena: 手書きの読み取りと、漢字の判定 =====
   外のサービスは使わない。お手本は KanjiVG の書き順データ(data/*.js。CC BY-SA 3.0)。
   - 1字ずつ書く答え(数字・かな・英語・理科社会の漢字): 書いた線を、候補の字のお手本とくらべて、いちばん近い字を選ぶ(Ink.read)。
     くらべ方は「点の集まり」どうし($P という方法)。書き順・線の向き・線をつなげて書いたかは気にしない。
   - 国語の漢字の書き取り: 線を1本ずつお手本と組み合わせて、形と書き順を見る(Ink.kanji)。
     形が合えば8割、書き順も全部合えば+2割。線の向きは見ない。
   - 書くわく(Ink.pad): 指やペンで書く。線は 0〜109 のマス(お手本と同じ大きさ)で持つ。
   ブラウザでも node(テスト)でも読める。 */
(function (G) {
  const DB = {};                 /* 字 → 線の配列([x0,y0,x1,y1,…]) */
  /* EX: 理科・社会の答えのためだけに足した字(data/kanjix.js。v=36)。書き取りの〇✕(rival)と、似た字さがしには使わない(前と同じ判定のまま) */
  const EX = new Set();
  G.SA_STROKES = (o, x) => { for (const c in o) { if (x && DB[c]) continue; DB[c] = o[c]; x ? EX.add(c) : EX.delete(c); } };
  const has = c => !!DB[c];

  /* ---------- 小さな道具 ---------- */
  const toPts = s => { const p = []; for (let i = 0; i < s.length; i += 2) p.push([s[i], s[i + 1]]); return p; };
  const plen = p => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
  /* 線を n 個の点に打ちなおす(同じ間かくで) */
  function resample(p, n) {
    if (p.length === 1) return Array.from({ length: n }, () => [p[0][0], p[0][1]]);
    const L = plen(p), I = L / (n - 1), out = [[p[0][0], p[0][1]]];
    if (!L) return Array.from({ length: n }, () => [p[0][0], p[0][1]]);
    let D = 0, q = p.map(a => [a[0], a[1]]);
    for (let i = 1; i < q.length; i++) {
      const d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      if (D + d >= I && d > 0) {
        const t = (I - D) / d, x = q[i - 1][0] + t * (q[i][0] - q[i - 1][0]), y = q[i - 1][1] + t * (q[i][1] - q[i - 1][1]);
        out.push([x, y]); q.splice(i, 0, [x, y]); D = 0;
      } else D += d;
      if (out.length === n) break;
    }
    while (out.length < n) out.push([q[q.length - 1][0], q[q.length - 1][1]]);
    return out;
  }
  const bbox = pts => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return { x: a, y: b, w: c - a, h: d - b }; };

  /* ---------- 1字の読み取り($P: 点の集まりどうしをくらべる) ---------- */
  const NP = 40;
  /* 線の配列(点の配列の配列)→ 32点の集まり(大きさをそろえ、重心をまん中に) */
  /* 線の上に同じ間かくで n 個の点を打つ */
  function walk(p, n) {
    const L = plen(p), out = [];
    if (n <= 1 || L === 0) { for (let k = 0; k < n; k++) out.push([p[0][0], p[0][1]]); return out; }
    let i = 1, acc = 0;
    for (let k = 0; k < n; k++) {
      const want = L * k / (n - 1);
      while (i < p.length - 1 && acc + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) < want) { acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); i++; }
      const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) || 1, t = Math.max(0, Math.min(1, (want - acc) / d));
      out.push([p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])]);
    }
    return out;
  }
  /* 点の集まりにする。線ごとの点の数は「線の長さ + 字の大きさ×CW.K」に合わせる
     (「う」の上の点や「゛」のような短い線も、ちゃんと数に入るように) */
  const CW = { K: .25 };
  let MKS = .55;              /* ゛゜と見る線の大きさ(字の大きさに対して) */
  function cloud(strokes) {
    strokes = strokes.map(p => p.length > 1 && plen(p) > .5 ? p : [p[0], [p[0][0] + 1.5, p[0][1] + 1.5]]);
    const all = strokes.flat(), b = bbox(all), s = Math.max(b.w, b.h) || 1;
    const w = strokes.map(p => plen(p) + s * CW.K), W = w.reduce((a, c) => a + c, 0);
    const cnt = w.map(v => Math.max(1, Math.floor(v / W * NP)));
    let rest = NP - cnt.reduce((a, c) => a + c, 0);
    const order = w.map((v, i) => [v / W * NP - Math.floor(v / W * NP), i]).sort((x, y) => y[0] - x[0]);
    for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) cnt[order[k][1]]++;
    for (let k = order.length - 1; rest < 0; k = (k - 1 + order.length) % order.length) if (cnt[order[k][1]] > 1) { cnt[order[k][1]]--; rest++; }
    const pts = strokes.flatMap((p, i) => walk(p, cnt[i])).slice(0, NP);
    let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= NP; cy /= NP;
    return pts.map(([x, y]) => [(x - cx) / s, (y - cy) / s]);
  }
  function cloudDist(A, B, start) {
    const used = new Uint8Array(NP); let sum = 0, i = start;
    do {
      let m = 1e9, mi = -1;
      for (let j = 0; j < NP; j++) if (!used[j]) { const dx = A[i][0] - B[j][0], dy = A[i][1] - B[j][1], d = dx * dx + dy * dy; if (d < m) { m = d; mi = j; } }
      used[mi] = 1; sum += (1 - ((i - start + NP) % NP) / NP) * Math.sqrt(m);
      i = (i + 1) % NP;
    } while (i !== start);
    return sum;
  }
  function match(A, B) {
    let m = 1e9; const step = Math.floor(Math.pow(NP, .5));
    for (let i = 0; i < NP; i += step) m = Math.min(m, cloudDist(A, B, i), cloudDist(B, A, i));
    return m / NP;   /* だいたい 0(同じ)〜0.3 */
  }
  const tcache = {};
  const tcloud = c => tcache[c] || (tcache[c] = cloud(DB[c].map(toPts)));
  /* 本物の手書きのお手本(1字に いくつでも)。テストの G.SA_HAND か、ゲームの setHand(Firebase の sa-hand)から入る。きれいなお手本とあわせて、いちばん近いものを使う */
  const XT = {}, xcache = {};
  /* 遊んだ人の手書きのお手本(Firebase の sa-hand。1時間ごとに作りなおす。v=14)。{字: [Ink.enc の形, …]}。前のものと入れかえる */
  const setHand = o => { for (const c in XT) delete XT[c]; for (const c in xcache) delete xcache[c];
    for (const c in o) if (Array.isArray(o[c])) XT[c] = o[c].map(dec).filter(t => t.length && t.every(p => p.length)); };
  G.SA_HAND = o => { for (const c in o) { XT[c] = (XT[c] || []).concat(o[c].map(t => t.map(p => { const q = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]); return q; }))); delete xcache[c]; } };
  const HN = 2;                 /* 本物の手書きのお手本を、1字につき いくつ しっかり くらべるか */
  const xclouds = c => xcache[c] || (xcache[c] = (XT[c] || []).map(t => ({ n: t.length, cl: cloud(t), s: t, f: t.map(p => p.flat()) })));
  /* 濁点・半濁点のある字 */
  const DAKU = 'がぎぐげござじずぜぞだぢづでどばびぶべぼガギグゲゴザジズゼゾダヂヅデドバビブベボヴ', HANDAKU = 'ぱぴぷぺぽパピプペポ';
  /* 右上の小さな線を見る: 2本の短い線 → 1(゛) / 小さな丸 → 2(゜) / なし → 0 */
  function marks(strokes) {
    if (strokes.length < 2) return 0;
    const B = bbox(strokes.flat()), S = Math.max(B.w, B.h) || 1;
    const sm = strokes.map(p => { const b = bbox(p); return { b, small: Math.max(b.w, b.h) < S * .24, tr: b.x + b.w / 2 > B.x + B.w * .62 && b.y + b.h / 2 < B.y + B.h * .45, L: plen(p), close: Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) }; });
    const tail = sm.slice(-2);
    if (tail.length === 2 && tail.every(t => t.small && t.tr)) return 1;
    const t = sm[sm.length - 1], d = Math.max(t.b.w, t.b.h);
    if (t.small && t.tr && d > S * .06 && t.close < d * .6 && t.L > d * 2.2) return 2;
    return 0;
  }
  /* 書いた線(点の配列の配列。0〜109 のマス)を、候補の字の中でいちばん近い字にする。
     近い字がないときは '?'。 小さな点だけのときは '.'(数字の小数点)
     返す: {ch, d(近さ。小さいほど近い), list(近い順の候補)} */
  const MISS = .155;            /* これより遠いと「?」 */
  const PRE = 24;               /* しっかり くらべる字の数 */
  /* CNT: 線の数のちがい1本ごとの遠さ / RR: 線を1本ずつくらべた ずれを、どれだけ足すか / RRB: そのめやす(これより合っていれば近くする) */
  const RP = { CNT: .07, RR: .4, RRB: .15, RRN: 12, SAME: 10 };
  /* 濁点・半濁点をつける: か+゛→が、は+゜→ぱ */
  const DK = 'かきくけこさしすせそたちつてとはひふへほカキクケコサシスセソタチツテトハヒフヘホウ', HK = 'はひふへほハヒフヘホ';
  const compose = (c, m) => m === 1 ? (c === 'ウ' ? 'ヴ' : DK.includes(c) ? String.fromCharCode(c.charCodeAt(0) + 1) : '') : m === 2 ? (HK.includes(c) ? String.fromCharCode(c.charCodeAt(0) + 2) : '') : c;
  /* 右上の小さな線(゛゜)を探す → [{base(残りの線), m(1 ゛ / 2 ゜), w(信じる度合い。小さいほど信じる)}]
     ゛は最後の2本(またはつなげて書いた1本)、゜は最後の1本の小さな丸 */
  function markTries(strokes) {
    const n = strokes.length, out = []; if (n < 2) return out;
    const B = bbox(strokes.flat()), S = Math.max(B.w, B.h) || 1;
    const I = strokes.map(p => { const b = bbox(p), sz = Math.max(b.w, b.h); return { sz, small: sz < S * MKS, tr: b.x + b.w / 2 > B.x + B.w * .55 && b.y + b.h / 2 < B.y + B.h * .45, close: Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]), L: plen(p) }; });
    const t = I[n - 1];
    if (t.small && t.tr) {
      if (t.sz > S * .05 && t.close < t.sz * .6 && t.L > t.sz * 2.2) out.push({ base: strokes.slice(0, -1), m: 2, w: .85 });
      else {
        if (n >= 3 && I[n - 2].small && I[n - 2].tr) out.push({ base: strokes.slice(0, -2), m: 1, w: .85 });
        out.push({ base: strokes.slice(0, -1), m: 1, w: 1.05 });   /* ゛をつなげて1本で書いた */
      }
    }
    return out;
  }
  /* かなの濁点・半濁点は、ふつうに読むのに加えて「右上の小さな線を外して もとの字(か・は など)を読み、゛゜をつける」も ためし、
     近いほうにする(お手本どうしでくらべるより、濁点の字を見分けやすい) */
  function readT(strokes, cands, opt = {}) {
    strokes = strokes.filter(p => p.length);
    if (!strokes.length) return { ch: '', d: 1, list: [] };
    const b = bbox(strokes.flat());
    if (opt.dot && Math.max(b.w, b.h) < 16) return { ch: '.', d: 0, list: [] };
    let best = read1(strokes, cands, opt);
    if (!cands.some(c => DAKU.includes(c) || HANDAKU.includes(c))) return best;
    for (const t of markTries(strokes)) {
      /* 2本だけの字は「し+つなげた゛」とは見ない(「い」が「じ」になるため。v=19) */
      const cs = cands.filter(c => !DAKU.includes(c) && !HANDAKU.includes(c) && cands.includes(compose(c, t.m)) && !(c === 'し' && strokes.length === 2 && cands.includes('い')));
      if (!cs.length || !t.base.length) continue;
      const r = read1(t.base, cs, opt);
      if (r.ch && r.ch !== '?' && (best.ch === '?' || r.d * t.w < best.d)) best = Object.assign(r, { ch: compose(r.ch, t.m), d: r.d * t.w });
    }
    return best;
  }
  function read1(strokes, cands, opt = {}) {
    const A = cloud(strokes), n = strokes.length, out = [], mk = marks(strokes);
    /* 速くするため: まず ざっと くらべて(はじまり1か所だけ)、近い字 PRE 個だけを しっかり くらべる */
    let cs = cands.filter(c => has(c) && !/[\u4e00-\u9fff]/.test(c));
    const q1 = B => cloudDist(A, B, 0) + cloudDist(B, A, 0);
    /* 本物の手書きのお手本は、ざっとくらべて近い HN 個だけを しっかり くらべる(全部くらべると重い。v=14) */
    const hq = {}, hbest = c => hq[c] || (hq[c] = xclouds(c).filter(x => Math.abs(x.n - n) <= 1).map(x => [x, q1(x.cl)]).sort((a, b) => a[1] - b[1]));
    if (cs.length > PRE) {
      const q = cs.map(c => [c, Math.min(q1(tcloud(c)), ...hbest(c).map(x => x[1]))]).sort((a, b) => a[1] - b[1]);
      /* 線の数が同じ字は、ざっとくらべて遠くても、近い6字までは しっかり くらべる(書き方のくせで形がずれても、線の数は合いやすい) */
      cs = [...new Set(q.slice(0, PRE).map(a => a[0]).concat(q.filter(a => DB[a[0]].length === n).slice(0, RP.SAME).map(a => a[0])))];
    }
    cs = cs.concat(cands.filter(c => has(c) && /[\u4e00-\u9fff]/.test(c)));
    const xd = {};
    for (const c of cs) {
      const tn = DB[c].length, xs = xd[c] = [];
      /* 線の数がちがうほど、少し遠くする(つなげて書いても読めるくらいに軽く) */
      const d1 = match(A, tcloud(c)) * (1 + RP.CNT * Math.min(4, Math.abs(n - tn))); let d = d1;
      for (const [x] of hbest(c).slice(0, HN)) { const hd = match(A, x.cl) * (1 + RP.CNT * Math.min(4, Math.abs(n - x.n))); xs.push([x, hd]); d = Math.min(d, hd); }
      /* 右上の「゛」「゜」らしい小さな線があれば、濁点・半濁点のある字を近くする(ないときは遠くする) */
      const cm = DAKU.includes(c) ? 1 : HANDAKU.includes(c) ? 2 : 0;
      const w = mk === cm ? .82 : mk || cm ? 1.2 : 1;
      out.push([c, d * w, w, d1]);   /* 字・近さ・濁点の重み・きれいなお手本との近さ */
    }
    out.sort((a, b) => a[1] - b[1]);
    /* 近い6字は、線の数が同じなら、線を1本ずつくらべた ずれ(漢字の判定と同じやり方)も足して並べなおす
       (点の集まりだけでは見分けにくい「は・ほ・け」「D・p」などに効く) */
    for (const t of out.slice(0, RP.RRN)) {
      const [c, , w, d0] = t; if (/[\u4e00-\u9fff]/.test(c)) continue;
      const rr = T0 => RP.RR * (kanji1(strokes, T0, { mean: 9, max: 9 }).mean - RP.RRB);
      /* 本物の手書きのお手本とも、線を1本ずつくらべる(v=15)。きれいなお手本は、1本で書く字では くらべない(数字・ひらがなが悪くなった) */
      let v = d0 * w + (n > 1 && DB[c].length === n ? rr(DB[c]) : 0);
      for (const [x, hd] of xd[c] || []) v = Math.min(v, hd * w + (x.n === n ? rr(x.f) : 0));
      t[1] = v;
    }
    out.sort((a, b) => a[1] - b[1]);
    /* 漢字の候補は、線を1本ずつくらべて形が合うときだけ選ぶ(でたらめな線が答えの漢字にならないように)。
       形が合う漢字があれば、それを選ぶ。なければ漢字以外(かな)の中から選ぶ */
    const isK = c => /[\u4e00-\u9fff]/.test(c);
    const kOK = kread(strokes, cands);
    if (kOK) return { ch: kOK[0], d: kOK[1], list: out.slice(0, 5) };
    const rest = out.filter(([c]) => !isK(c)), best = rest[0];
    if (!best || best[1] > (opt.miss || MISS)) return { ch: '?', d: best ? best[1] : 1, list: out.slice(0, 5) };
    return { ch: best[0], d: best[1], list: out.slice(0, 5) };
  }
  /* ---------- 小さなAIの読み取り(v=20。かな・カタカナ・英語だけ) ----------
     書いた線を 36×36 の絵にして、育てたAI(data/ai.js。1字ごとの「それらしさ」を出す)で読む。
     AIが選んだ上の AIP.TOP 字だけを お手本ともくらべて、両方を足した近さで決める。
     AIは「字ではない(字の半分・2字がくっついたもの・らくがき)」も答えるので、スラスラの字の分け方と「?」にも使う。
     data/ai.js がまだ読めていないとき・数字のときは、お手本とくらべるだけ(readT)。漢字の書き取りの〇✕(kanji)には使わない */
  let AI = null;
  /* TOP: お手本ともくらべる字の数 / LW: AIのそれらしさの重み / LMAX: それらしさの上限 / DW: お手本との近さの重み / MISS: これより遠いと「?」 */
  const AIP = { TOP: 4, LW: .03, LMAX: 8, DW: .6, MISS: .16, KM: .11, KN: 6 };
  /* {cl: 字のならび(最後が「字ではない」), net: [{t: 'c'|'d', sh, st, p, s(字の幅), b, w}]}。b・s は数、w は -127〜127 を base64 にしたもの */
  G.SA_AI = o => {
    const net = o.net.map(l => {
      const bin = atob(l.w), n = l.sh[l.sh.length - 1], w = new Float32Array(bin.length);
      for (let i = 0; i < bin.length; i++) { const v = bin.charCodeAt(i); w[i] = (v > 127 ? v - 256 : v) * l.s[i % n]; }
      return { t: l.t, sh: l.sh, st: l.st, p: l.p, b: Float32Array.from(l.b), w };
    });
    const ix = {}; [...o.cl].forEach((c, i) => ix[c] = i);
    AI = { net, ix, none: [...o.cl].length };
  };
  /* 線 → 36×36 の絵(0〜1)。いちばん長い辺を 30 にそろえて、まん中に太さ2で書く */
  function aiPic(strokes) {
    const M = 36, b = bbox(strokes.flat()), s = 30 / Math.max(b.w, b.h, 1), cx = b.x + b.w / 2, cy = b.y + b.h / 2, o = 53 / 3, im = new Float32Array(M * M);
    for (const p of strokes) for (let i = 0; i < Math.max(1, p.length - 1); i++) {
      const q = p[Math.min(i + 1, p.length - 1)], ax = (p[i][0] - cx) * s + o, ay = (p[i][1] - cy) * s + o, bx = (q[0] - cx) * s + o, by = (q[1] - cy) * s + o, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - 2)); y <= Math.min(M - 1, Math.ceil(Math.max(ay, by) + 2)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - 2)); x <= Math.min(M - 1, Math.ceil(Math.max(ax, bx) + 2)); x++) {
        const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0, v = Math.min(1, 1.55 - Math.hypot(x - ax - t * dx, y - ay - t * dy));
        if (v > im[y * M + x]) im[y * M + x] = v;
      }
    }
    return im;
  }
  function aiRun(x) {
    let h = 36, c = 1;
    AI.net.forEach((l, li) => {
      const last = li === AI.net.length - 1, W = l.w, B = l.b;
      if (l.t === 'd') {
        const n = l.sh[0], o = l.sh[1], y = Float32Array.from(B);
        for (let i = 0; i < n; i++) { const v = x[i]; if (v) for (let q = 0, k = i * o; q < o; q++) y[q] += v * W[k + q]; }
        if (!last) for (let q = 0; q < o; q++) if (y[q] < 0) y[q] = 0;
        x = y; return;
      }
      const k = l.sh[0], o = l.sh[3], s = l.st, H = Math.ceil(h / s), pt = Math.max(0, (H - 1) * s + k - h) >> 1; let y = new Float32Array(H * H * o);
      for (let i = 0; i < H; i++) for (let j = 0; j < H; j++) {
        const z = (i * H + j) * o; for (let q = 0; q < o; q++) y[z + q] = B[q];
        for (let a = 0; a < k; a++) { const r = i * s + a - pt; if (r < 0 || r >= h) continue;
          for (let d = 0; d < k; d++) { const t = j * s + d - pt; if (t < 0 || t >= h) continue;
            for (let e = 0; e < c; e++) { const v = x[(r * h + t) * c + e]; if (!v) continue; const wb = ((a * k + d) * c + e) * o; for (let q = 0; q < o; q++) y[z + q] += v * W[wb + q]; } } }
        for (let q = 0; q < o; q++) if (y[z + q] < 0) y[z + q] = 0;
      }
      x = y; h = H; c = o;
      if (l.p) { const P = h >> 1; y = new Float32Array(P * P * c); for (let i = 0; i < P; i++) for (let j = 0; j < P; j++) for (let q = 0; q < c; q++) { const u = (2 * i * h + 2 * j) * c + q, v = u + h * c; y[(i * P + j) * c + q] = Math.max(x[u], x[u + c], x[v], x[v + c]); } x = y; h = P; }
    });
    return x;
  }
  /* 候補の字の それらしさ(log。0 がいちばん) → {字(英語は小文字): 数, none: 字ではない} */
  function aiLog(strokes, cs) {
    const z = aiRun(aiPic(strokes)), ks = [...new Set(cs.map(c => c.toLowerCase()))].filter(c => AI.ix[c] !== undefined), v = ks.map(c => z[AI.ix[c]]).concat(z[AI.none]);
    const m = Math.max(...v), S = m + Math.log(v.reduce((a, b) => a + Math.exp(b - m), 0)), o = {}; ks.forEach((c, i) => o[c] = v[i] - S);
    return { lp: o, ks, none: v[v.length - 1] - S };
  }
  function read(strokes, cands, opt = {}) {
    strokes = strokes.filter(p => p.length);
    const isK = c => /[\u4e00-\u9fff]/.test(c), cs = cands.filter(c => !isK(c));
    if (!AI || !strokes.length || opt.old || cs.length < 20 || cs.some(c => c >= '0' && c <= '9')) return readT(strokes, cands, opt);
    /* 答えに漢字があるときは、先に漢字を見る(形が合うときだけ。前と同じ) */
    if (cs.length < cands.length) {
      const k = kread(strokes, cands);
      if (k) return { ch: k[0], d: k[1], list: [] };
    }
    const { lp, ks } = aiLog(strokes, cs), sc = {};
    ks.sort((a, b) => lp[b] - lp[a]);
    /* 1字の近さ(お手本との近さ + AIのそれらしさ) */
    const score = c => {
      if (sc[c]) return sc[c];
      const same = cs.filter(x => x.toLowerCase() === c); let d = 1, ch = same[0];
      for (const x of same) { const r = readT(strokes, [x], { miss: 9 }); if (r.ch && r.ch !== '?' && r.d < d) { d = r.d; ch = x; } }
      return (sc[c] = [ch, AIP.DW * d + AIP.LW * Math.min(AIP.LMAX, -lp[c])]);
    };
    const best = l => {
      const out = l.slice(0, AIP.TOP).map(score).sort((a, b) => a[1] - b[1]), b = out[0];
      return b[1] > (opt.miss || AIP.MISS) ? { ch: '?', d: b[1], list: out } : { ch: b[0], d: b[1], list: out, up: /[A-Z]/.test(b[0]) };   /* up: 英語の大文字の形 */
    };
    const r = best(ks);
    /* opt.two: カタカナだけで読んだとき(kata)と、ひらがなだけで読んだとき(hira)も返す(ー はどちらにも入れる)。segment の side で使う(v=25) */
    if (opt.two) { r.kata = best(ks.filter(c => !(c >= '\u3041' && c <= '\u3096'))); r.hira = best(ks.filter(c => !(c >= '\u30a1' && c <= '\u30fa'))); }
    return r;
  }
  /* 字の近さ(お手本どうし)。似た字を探すのに使う */
  const near = (a, b) => match(tcloud(a), tcloud(b));
  /* 答えの漢字に似た字を k 個(候補に混ぜて、てきとうに書いても答えの字にならないようにする) */
  function similar(ch, pool, k = 10) {
    if (!has(ch)) return [];
    const n = DB[ch].length;
    return pool.filter(c => c !== ch && has(c) && Math.abs(DB[c].length - n) <= 3).map(c => [c, near(ch, c)]).sort((a, b) => a[1] - b[1]).slice(0, k).map(a => a[0]);
  }

  /* ---------- 漢字の書き取りの判定 ---------- */
  const NS = 12;
  /* 線を NS 点にして、全体の箱でそろえる(まん中が 0、いちばん長い辺が 1) */
  function normSet(strokes) {
    const b = bbox(strokes.flat()), s = Math.max(b.w, b.h) || 1, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    return strokes.map(p => resample(p, NS).map(([x, y]) => [(x - cx) / s, (y - cy) / s]));
  }
  /* 2本の線のずれ(向きは見ない) */
  function sdist(a, b) {
    let f = 0, r = 0;   /* Math.hypot は遅いので使わない(v=31) */
    for (let i = 0; i < NS; i++) { const p = a[i], u = b[i], w = b[NS - 1 - i], x = p[0] - u[0], y = p[1] - u[1], s = p[0] - w[0], t = p[1] - w[1]; f += Math.sqrt(x * x + y * y); r += Math.sqrt(s * s + t * t); }
    return Math.min(f, r) / NS;
  }
  /* いちばんよい組み合わせ(ハンガリアン法)。cost[i][j] → 組み合わせ a[i]=j */
  function assign(cost) {
    const n = cost.length, INF = 1e18, u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const minv = new Array(n + 1).fill(INF), used = new Array(n + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const a = new Array(n); for (let j = 1; j <= n; j++) a[p[j] - 1] = j - 1; return a;
  }
  /* 横と縦の大きさ・場所を、お手本に合わせなおす(細長く書いた・平たく書いたを許す) */
  function refit(D, T, a) {
    const up = D.map((p, i) => sdir(p, T[a[i]]));
    const fit = k => { let sx = 0, st = 0, sxx = 0, sxt = 0, n = 0;
      D.forEach((p, i) => p.forEach((q, m) => { const t = up[i] ? T[a[i]][m] : T[a[i]][NS - 1 - m]; sx += q[k]; st += t[k]; sxx += q[k] * q[k]; sxt += q[k] * t[k]; n++; }));
      const den = n * sxx - sx * sx; let g = den > 1e-9 ? (n * sxt - sx * st) / den : 1; g = Math.max(.6, Math.min(1.6, g));
      return [g, (st - g * sx) / n]; };
    const [gx, ox] = fit(0), [gy, oy] = fit(1);
    return D.map(p => p.map(([x, y]) => [x * gx + ox, y * gy + oy]));
  }
  /* その線は、お手本と同じ向きか(向きは点数に入れないが、合わせなおすときに使う) */
  const sdir = (a, b) => { let f = 0, r = 0; for (let i = 0; i < NS; i++) { const p = a[i], u = b[i], w = b[NS - 1 - i], x = p[0] - u[0], y = p[1] - u[1], s = p[0] - w[0], t = p[1] - w[1]; f += Math.sqrt(x * x + y * y); r += Math.sqrt(s * s + t * t); } return f <= r; };
  /* 判定のきびしさ(線のずれ。いちばん長い辺を 1 とする) */
  /* v=12: 0.085/0.17 → 0.10/0.20(本物の手書きで、合っているのに✕になったため。2026-12-19) */
  /* v=17: 0.10 → 0.105(「内」「女」が、合っているのに ぎりぎり✕になったため。2026-12-22) */
  /* v=18: 0.105 → 0.11(「恩」「式」が ぎりぎり✕)。DOT: お手本で この長さより短い線(点など。1マスは 109)は、長さをくらべない(「結」「空」の点が長めで✕になったため。2026-12-22) */
  /* v=19: TOL: 長さのくらべは、長いはずの線が 短いはずの線の 9割より短いときだけ✕(「気」「集」「細」が、同じくらいの長さで✕になったため。2026-12-23) */
  const K = { MEAN: .11, MAX: .20, DOT: 40, TOL: .9, LEN: 1.5, MEAN1: .085, MAX1: .17, GAP: .12, LM: .135, LX: .27, LG: .01, LGL: .02, RO: .02, RN: 6 };
  /* v=31: ラインをこえても、LM・LX までなら「同じ画数の漢字を全部くらべて、答えの字がいちばん近い」ときだけ〇にする(「包」「菜」「男」など)。
     LG: 2番目の字より、これだけ近いこと(「力」と「刀」のような似た字は、差がないので✕のまま)。LGL: 長さのくらべに落ちた字は、もっとはっきり近いこと
     RO: 答えの字の書き順どおりに書けていて、くらべる字の書き順とは合わないとき、差がこれだけなら その字は無視する(「石」が「本」にじゃまされて✕にならないように。v=38)
     RN: 理科・社会で、画数のちがう漢字も読む(kread)のは、書いた線がこの数より多いか同じとき(かなとまちがえないように) */
  const kn = { size: 0, by: {} };
  const sameN = n => { const ks = Object.keys(DB); if (ks.length !== kn.size) { kn.size = ks.length; kn.by = {}; for (const c of ks) if (/[\u4e00-\u9fff]/.test(c) && !EX.has(c)) (kn.by[DB[c].length] = kn.by[DB[c].length] || []).push(c); } return kn.by[n] || []; };
  /* 書いた線と同じ画数の漢字に、ch のほかに ずれが lim より小さい字があるか */
  const inOrder = a => a.every((j, i) => j === i);
  function rival(strokes, ch, lim, ord) {
    const D0 = normSet(strokes);
    return sameN(strokes.length).some(c => {
      if (c === ch) return false;
      const q = pair(D0, kprep(DB[c]).T);
      return q.mean < lim && !(ord && q.mean >= lim - K.RO && !inOrder(q.a));
    });
  }
  const loose = (strokes, ch, r) => r.mean <= K.LM && r.max <= K.LX && !rival(strokes, ch, r.mean + (r.lenOK ? K.LG : K.LGL), r.lenOK && inOrder(r.a));
  /* 書いた線(点の配列の配列)と字 → {shape, order, rate(0 / .8 / 1), detail}
     線の数が1本ちがうときも見る(v=12): 1本少ない → 書いた線のどれかを2本に分けてみる(2本をつなげて書いた)。
     1本多い → となりの2本を1本にしてみる(1本を2回に分けて書いた)。いちばん合う分け方で形を見る。
     画数がちがうので、書き順の点はなし(形が合えば8割) */
  function kanji(strokes, ch, o = {}) {
    strokes = strokes.filter(p => p.length);
    const T0 = DB[ch];
    if (!T0) return { shape: false, order: false, rate: 0, why: 'nodata' };
    const n = strokes.length, need = T0.length;
    if (n === need) {
      const r = kanji1(strokes, T0, o);
      if (!r.shape && !o.mean && loose(strokes, ch, r)) { r.shape = r.loose = true; r.order = r.a.every((j, i) => j === i); r.rate = r.order ? 1 : .8; }
      return r;
    }
    if (o.exact || Math.abs(n - need) !== 1) return { shape: false, order: false, rate: 0, why: 'count', n, need };
    let best = null;
    const tryS = S => { const r = kanji1(S, T0, Object.assign({}, o, { mean: K.MEAN1, max: K.MAX1 })); if (!best || r.mean < best.mean) best = r; };
    const B = bbox(strokes.flat()), sz = Math.max(B.w, B.h) || 1;
    if (n === need - 1) {
      /* 分けるのは曲がり角だけ(まっすぐな線を2本にして、点などを作らない)。角2つのあいだ(つなぎの線)は捨ててもみる */
      for (let i = 0; i < n; i++) {
        const p = strokes[i]; if (p.length < 4) continue;
        const cs = cuts(p, sz);
        for (const k of cs) tryS(strokes.slice(0, i).concat([p.slice(0, k + 1), p.slice(k)], strokes.slice(i + 1)));
        for (const a of cs) for (const b of cs) if (a < b) tryS(strokes.slice(0, i).concat([p.slice(0, a + 1), p.slice(b)], strokes.slice(i + 1)));
      }
    } else {
      /* 1本にするのは、前の線の終わりと次の線の始まりが近いときだけ(はなれた点をくっつけない) */
      for (let i = 0; i + 1 < n; i++) {
        const e = strokes[i].at(-1), s = strokes[i + 1][0];
        if (Math.hypot(e[0] - s[0], e[1] - s[1]) > sz * K.GAP) continue;
        tryS(strokes.slice(0, i).concat([strokes[i].concat(strokes[i + 1])], strokes.slice(i + 2)));
      }
    }
    if (!best) return { shape: false, order: false, rate: 0, why: 'count', n, need };
    return Object.assign(best, { order: false, rate: best.shape ? .8 : 0, why: 'count1', n, need });
  }
  /* 漢字の書きはじめか(v=40): 書いた線が、その漢字のはじめの何画かと同じ形なら true。「1字ずつ」で、漢字のとちゅうで次のマスへ進まないように使う。
     4画以上のときだけ見る(3画までは かなと区別できない) */
  const BEGIN = { ORD: .12, ANY: .08 };   /* ORD: 書き順どおりのとき、ANY: 順番がちがうとき */
  function begun(strokes, ch) {
    const T0 = DB[ch], n = strokes.length;
    if (!T0 || n < 4 || n >= T0.length) return false;
    const r = pair(normSet(strokes), kprep(T0.slice(0, n)).T);
    if (r.mean >= (inOrder(r.a) ? BEGIN.ORD : BEGIN.ANY)) return false;
    return !kread(strokes, [ch]);   /* つなげて書いて、もう1字になっているときは待たない */
  }
  /* 2画少ない字(2か所つなげて書いた)。理科・社会の答えを読むときだけ使う(v=31。国語の書き取りでは使わない)
     1か所めの分け方を、ざっと(足りない線は「なし」として)くらべて、よい4つだけ、もう1か所も分けてみる */
  function kanji2(strokes, ch) {
    const T = kprep(DB[ch]).T, B = bbox(strokes.flat()), sz = Math.max(B.w, B.h) || 1, L = [];
    strokes.forEach((p, i) => {
      if (p.length < 4) return;
      const cs = cuts(p, sz), add = x => { const S = strokes.slice(0, i).concat(x, strokes.slice(i + 1)); L.push([S, pair(normSet(S), T).mean]); };
      for (const a of cs) { add([p.slice(0, a + 1), p.slice(a)]); for (const b of cs) if (a < b) add([p.slice(0, a + 1), p.slice(b)]); }
    });
    let best = null;
    for (const [S] of L.sort((x, y) => x[1] - y[1]).slice(0, 4)) { const r = kanji(S, ch); if (r.mean !== undefined && (!best || r.mean < best.mean)) best = r; }
    return best || { shape: false };
  }
  /* 理科・社会の答えの漢字を読む(候補の漢字のうち、形が合う いちばん近い字)。合う字がなければ null。
     ひらがなで書いても〇なので、書き取りより ゆるく見る(v=31): 6画以上の字は、1画多い・1〜2画少ない(つなげて書いた)ときも見る。
     どれも、同じ画数のほかの漢字のほうが近いときは読まない */
  function kread(strokes, cands) {
    const n = strokes.length, out = [];
    for (const c of cands) {
      if (!/[\u4e00-\u9fff]/.test(c) || !has(c)) continue;
      const need = DB[c].length, d = need - n;
      if (d === 0) {
        const r = kanji(strokes, c, { mean: need >= AIP.KN ? AIP.KM : .1, max: K.MAX });
        if (r.shape || (need >= AIP.KN && loose(strokes, c, r))) out.push([c, r.mean]);
      } else if (n >= K.RN && d >= -1 && d <= 2) {
        const r = d === 2 ? kanji2(strokes, c) : kanji(strokes, c);
        if (r.shape && !rival(strokes, c, r.mean + K.LGL)) out.push([c, r.mean + .01]);
      }
    }
    return out.sort((x, y) => x[1] - y[1])[0] || null;
  }
  /* 1本の線を分けるところの候補: 曲がり角(大きく向きが変わるところ。5つまで)。sz: 字の大きさ */
  function cuts(p, sz) {
    const L = plen(p), out = new Set(); let acc = 0; const at = [0];
    for (let i = 1; i < p.length; i++) at.push(acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const ang = [];
    for (let i = 1; i < p.length - 1; i++) {
      let a = i - 1, b = i + 1;
      const w = Math.min(L * .08, sz * .04);
      while (a > 0 && at[i] - at[a] < w) a--; while (b < p.length - 1 && at[b] - at[i] < w) b++;
      const v1 = [p[i][0] - p[a][0], p[i][1] - p[a][1]], v2 = [p[b][0] - p[i][0], p[b][1] - p[i][1]];
      const c = (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(...v1) * Math.hypot(...v2)) || 1);
      ang.push([i, c]);
    }
    /* 角の近くの点は1つにまとめる(いちばん曲がったところ) */
    const pick = [];
    for (const x of ang.filter(x => x[1] < .5).sort((x, y) => x[1] - y[1])) if (pick.length < 5 && pick.every(k => Math.abs(at[k] - at[x[0]]) > sz * .03)) pick.push(x[0]);
    pick.forEach(k => out.add(k));
    return [...out];
  }
  /* お手本の下ごしらえ(点の打ちなおし・線の長さ・線の向き)を覚えておく(v=31。全部の漢字とくらべることがあるので、速くするため) */
  const kcache = new WeakMap();
  function kprep(T0) {
    let t = kcache.get(T0);
    if (!t) { const P = T0.map(toPts); kcache.set(T0, t = { T: normSet(P), TL: P.map(plen), TA: P.map(p => { const q = p[p.length - 1]; return Math.atan2(q[1] - p[0][1], q[0] - p[0][0]); }) }); }
    return t;
  }
  /* 線の組み合わせを決める。D0: normSet した線。線がお手本より少ないときは、足りない分を「なし」の線として数える(v=31。kanji2 で使う) */
  function pair(D0, T) {
    const n = D0.length, none = Array.from({ length: T.length - n }, () => T.map(() => .12));
    let D = D0, a = null, cost = null;
    for (let round = 0; round < 3; round++) {
      cost = D.map(p => T.map(q => sdist(p, q)));
      a = assign(cost.concat(none)).slice(0, n);
      if (round < 2) D = refit(D0, T, a);
    }
    return { a, cost, mean: a.reduce((s, j, i) => s + cost[i][j], 0) / n };
  }
  function kanji1(strokes, T0, o) {
    const { T, TL, TA } = kprep(T0), { a, cost } = pair(normSet(strokes), T);
    const c = a.map((j, i) => cost[i][j]), mean = c.reduce((s, x) => s + x, 0) / c.length, max = Math.max(...c);
    /* 長さのくらべ: お手本で はっきり長さがちがう2本は、書いた線でも同じ順(「土」と「士」、「未」と「末」を見分ける) */
    let lenOK = true;
    const DL = strokes.map(plen);
    /* 向きが近い2本(横と横、縦と縦)だけくらべる(v=13。縦と横の長さは書き方のくせで変わりやすい) */
    const par = (x, y) => { let d = Math.abs(TA[x] - TA[y]) % Math.PI; d = Math.min(d, Math.PI - d); return d < Math.PI / 6; };
    for (let i = 0; i < a.length && lenOK; i++) for (let j = 0; j < a.length; j++) {
      const ti = TL[a[i]], tj = TL[a[j]];
      if (ti > K.DOT && ti > tj * K.LEN && DL[i] <= DL[j] * K.TOL && par(a[i], a[j])) { lenOK = false; break; }
    }
    const shape = mean <= (o.mean || K.MEAN) && max <= (o.max || K.MAX) && lenOK;
    const order = shape && a.every((j, i) => j === i);
    return { shape, order, rate: shape ? (order ? 1 : .8) : 0, mean, max, a, lenOK };
  }

  /* ---------- データを読む(学年ごとの漢字は、使うときに読む) ---------- */
  const VER = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=([^&#]+)/); return m ? m[1] : ''; } catch (e) { return ''; } })();
  const loading = {};
  function load(name) {
    if (loading[name]) return loading[name];
    return (loading[name] = new Promise((ok, ng) => {
      if (typeof document === 'undefined') return ok();
      const s = document.createElement('script');
      s.src = 'data/' + name + '.js' + (VER ? '?v=' + VER : '');
      s.onload = () => ok(); s.onerror = () => { delete loading[name]; ng(new Error('load ' + name)); };
      document.head.appendChild(s);
    }));
  }
  const loadGrades = gs => Promise.all(['base', ...gs.map(g => 'kanji' + g)].map(load));

  /* ---------- 書くわく ----------
     el: 入れる場所 / o.size: 見た目の大きさ(px) / o.ink: 線の色 / o.wait: 手を止めて次の字に進むまでの時間(ms、0 で進まない)
     o.onIdle(strokes): 手を止めたとき / o.onChange(strokes): 線がふえた・へったとき
     返す: {strokes(), undo(), clear(), set(strokes)} 線は 0〜109 のマス */
  function pad(el, o = {}) {
    const S = 109, cv = document.createElement('canvas'), dpr = Math.min(3, G.devicePixelRatio || 1), size = o.size || 212;
    cv.width = cv.height = Math.round(size * dpr); cv.style.width = cv.style.height = size + 'px'; cv.className = 'inkc';
    el.appendChild(cv);
    const cx = cv.getContext('2d'); let strokes = [], cur = null, timer = 0;
    const k = size * dpr / S, lw = (o.width || 5.2) * dpr * size / 212;
    function draw() {
      cx.clearRect(0, 0, cv.width, cv.height);
      cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = o.ink || '#26324d'; cx.lineWidth = lw;
      for (const p of strokes.concat(cur ? [cur] : [])) {
        cx.beginPath(); cx.moveTo(p[0][0] * k, p[0][1] * k);
        if (p.length === 1) cx.lineTo(p[0][0] * k + .1, p[0][1] * k);
        for (let i = 1; i < p.length; i++) cx.lineTo(p[i][0] * k, p[i][1] * k);
        cx.stroke();
      }
    }
    /* わくから少しはみ出しても、線の形はそのまま残す(はしで止めると「う」「ら」の下が切れて読めなくなる) */
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));
    const pos = e => { const r = cv.getBoundingClientRect(); return [lim((e.clientX - r.left) / r.width * S, -S * .4, S * 1.4), lim((e.clientY - r.top) / r.height * S, -S * .4, S * 1.4)]; };
    const idle = () => { clearTimeout(timer); const w = typeof o.wait === 'function' ? o.wait(strokes) : o.wait; if (w && strokes.length && o.onIdle) timer = setTimeout(() => { if (o.hold && o.hold(strokes)) return; o.onIdle(strokes.slice()); }, w); };
    const seg = (q, p) => { cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = o.ink || '#26324d'; cx.lineWidth = lw; cx.beginPath(); cx.moveTo(q[0] * k, q[1] * k); cx.lineTo(p[0] * k + (p === q ? .1 : 0), p[1] * k); cx.stroke(); };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); clearTimeout(timer); try { cv.setPointerCapture(e.pointerId); } catch (x) { } cur = [pos(e)]; seg(cur[0], cur[0]); });
    cv.addEventListener('pointermove', e => {
      if (!cur) return; e.preventDefault();
      for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : null) || [e]) { const p = pos(ev), q = cur[cur.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > .6) { cur.push(p); seg(q, p); } }
    });
    const up = () => { if (!cur) return; strokes.push(cur.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])); cur = null; draw(); o.onChange && o.onChange(strokes.slice()); idle(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    draw();
    return {
      strokes: () => strokes.slice(),
      undo() { clearTimeout(timer); strokes.pop(); draw(); o.onChange && o.onChange(strokes.slice()); },
      clear() { clearTimeout(timer); strokes = []; cur = null; draw(); o.onChange && o.onChange([]); },
      set(s) { strokes = (s || []).map(p => p.slice()); draw(); },
      stop() { clearTimeout(timer); },
    };
  }

  /* ---------- スラスラ書き: 続けて書いた線を、1字ずつに分けて読む ----------
     strokes: 横長のわくの線(高さは 0〜109、横は長い。左から書く)
     readFn(線) → {ch, d}(Ink.read と同じ形。'?' は読めない)
     o.dot: 小さな点を「.」にする(数字) / o.key(線): キャッシュ用の線の名前 / o.cache: 読んだ結果をためておく入れ物
     返す: 左から順に [{ch, d, idx(線の番号), x0, x1}]
     やり方: ①横に重なる線をまとめて「かたまり」にする ②となりどうしのかたまりを 1〜4 個合わせて1字にする分け方を
     全部ためし(動的計画法)、読んだ字の近さの合計がいちばん小さい分け方を選ぶ(「い」「け」「に」や「゛」もこれで1字になる) */
  const SEG = { ASP: .4, ASPT: .45, MUL: .7, KMUL: .2, KN: 4, LAM: 0, WIDE: 1.55, GAP: 1, TINY: .2, MAXK: 4, OFF: .06, EN: .05, BAR: .4, BARY: .45 };   /* BAR: 横長の「ー」は、字の大きさのこの割合より長ければ、お手本より短くても ななめでもよい(短いのは「ン」の点かもしれない。v=25) */
  const acache = {};
  const aspect = c => acache[c] || (acache[c] = (() => { const b = bbox(DB[c].map(toPts).flat()); return Math.max(b.w, 13) / Math.max(b.h, 13); })());
  function segment(strokes, readFn, o = {}) {
    const n = strokes.length; if (!n) return [];
    /* o.fixed: 1字と決まっている線の組([線の番号…]。「小」を押した字など)。ほかの線とは合わせない */
    const fx = (o.fixed || []).filter(g => g.length && g.every(i => i < n)), inFx = new Set(fx.flat());
    const st = strokes.map((p, i) => { const b = bbox(p); return { i, x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h }; }).filter(s => !inFx.has(s.i)).sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
    /* ① かたまり: 横の重なりが、細いほうの幅の4割以上なら同じかたまり */
    const bl = [];
    for (const s of st) {
      const c = bl[bl.length - 1], w = Math.max(3, s.x1 - s.x0);
      if (c) { const ov = Math.min(c.x1, s.x1) - Math.max(c.x0, s.x0), cw = Math.max(3, c.x1 - c.x0); if (ov >= .4 * Math.min(w, cw) || (s.x0 + s.x1) / 2 < c.x1 - 1) { c.idx.push(s.i); c.x1 = Math.max(c.x1, s.x1); c.y0 = Math.min(c.y0, s.y0); c.y1 = Math.max(c.y1, s.y1); continue; } }
      bl.push({ idx: [s.i], x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1 });
    }
    for (const g of fx) { const b = bbox(g.flatMap(i => strokes[i])); bl.push({ idx: g.slice(), x0: b.x, x1: b.x + b.w, y0: b.y, y1: b.y + b.h, fixed: true }); }
    bl.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
    /* 字の大きさのめやす(いちばん高いかたまり) */
    const em = Math.max(30, ...bl.map(b => Math.max(b.y1 - b.y0, (b.x1 - b.x0) * .8)));
    /* かなの「゛」「゜」: 前の字の右上にある小さなかたまりは、前の字にくっつける */
    if (o.marks) for (let i = 1; i < bl.length; i++) {
      const b = bl[i], p = bl[i - 1];
      if (!b.fixed && !p.fixed && Math.max(b.x1 - b.x0, b.y1 - b.y0) < em * .3 && (b.y0 + b.y1) / 2 < p.y0 + (p.y1 - p.y0) * .45 && b.x0 - p.x1 < em * .35) {
        p.idx.push(...b.idx); p.x1 = Math.max(p.x1, b.x1); p.y0 = Math.min(p.y0, b.y0); p.y1 = Math.max(p.y1, b.y1); bl.splice(i, 1); i--;
      }
    }
    const top = Math.min(...bl.map(b => b.y0)), bot = Math.max(...bl.map(b => b.y1));   /* 行の上と下 */
    const m = bl.length, best = new Array(m + 1).fill(1e9), from = new Array(m + 1).fill(0), res = new Array(m + 1);
    best[0] = 0;
    const cache = o.cache || {}, keyOf = o.key || (p => p.length + ':' + p[0] + ':' + p[p.length - 1]);
    for (let e = 1; e <= m; e++) for (let k = 1; k <= Math.min(SEG.MAXK, e); k++) {
      const g = bl.slice(e - k, e), x0 = Math.min(...g.map(b => b.x0)), x1 = Math.max(...g.map(b => b.x1)), y0 = Math.min(...g.map(b => b.y0)), y1 = Math.max(...g.map(b => b.y1));
      if (k > 1) {
        if (g.some(b => b.fixed)) continue;                     /* 決まった字は、ほかと合わせない */
        if (x1 - x0 > em * SEG.WIDE) break;                      /* 1字にしては横に長すぎる */
        let far = false; for (let t = 1; t < k; t++) if (g[t].x0 - Math.max(...g.slice(0, t).map(b => b.x1)) > em * SEG.GAP) far = true;
        if (far) break;                                          /* あいだが空きすぎ(べつの字) */
      }
      const idx = g.flatMap(b => b.idx).sort((a, b) => a - b), sz = Math.max(x1 - x0, y1 - y0);
      let r;
      if (o.dot && k === 1 && sz < em * SEG.TINY) r = { ch: '.', d: 0 };
      else {
        const key = idx.map(i => keyOf(strokes[i])).join('|');
        /* o.need: 読む前に「まだ読んでいない字」を集めるだけ(読むのは呼んだほうが少しずつ行う) */
        if (!cache[key] && o.need) { o.need.push({ key, idx }); r = { ch: '?', d: 1 }; }
        else r = cache[key] || (cache[key] = readFn(idx.map(i => strokes[i])));
        if (o.side && r[o.side]) r = r[o.side];
        r = { ch: r.ch, d: r.ch === '?' ? Math.max(.3, r.d) : r.d, up: r.up };
        if (sz < em * SEG.TINY) r.d += .12;                    /* 小さすぎる字は、となりと合わせやすく */
        /* 形の縦横の割合がお手本とちがうほど遠くする(「66」を横長の「9」と読まないように) */
        if (r.ch !== '?' && has(r.ch)) { const ga = Math.max(x1 - x0, em * .12) / Math.max(y1 - y0, em * .12), ta = aspect(r.ch); if (!(r.ch === 'ー' && ga >= 2 && x1 - x0 >= em * SEG.BAR && (y0 + y1) / 2 >= top + (bot - top) * SEG.BARY)) r.d += SEG.ASP * Math.max(0, Math.abs(Math.log(ga / ta)) - SEG.ASPT); }
      }
      /* EN: 英語で、はなれた線を合わせて大文字に見えるときは、合わせにくくする(「bl」を「H」と読まないように。v=20) */
      if (k > 1 && r.up) r.d += SEG.EN * (k - 1);
      /* KMUL: 4画(KN)以上で漢字(答えの字と、似た字)の形に合ったときは、はなれた線を合わせやすくする(「体」を「く」と「ま」に分けないように。v=37) */
      /* OFF: 近さは 0 より小さくもなるので、1字ごとに少し足す(足さないと、1本の線を1字と読んで分けすぎる。v=15) */
      const c = best[e - k] + (r.d + (r.ch === "." && r.d === 0 ? 0 : SEG.OFF)) * (1 + (idx.length >= SEG.KN && /[\u4e00-\u9fff]/.test(r.ch) ? SEG.KMUL : SEG.MUL) * (k - 1)) + SEG.LAM;
      if (c < best[e]) { best[e] = c; from[e] = e - k; res[e] = { ch: r.ch, d: r.d, idx, x0, x1 }; }
    }
    const out = []; for (let e = m; e > 0; e = from[e]) out.unshift(res[e]);
    out.cost = best[m];
    return out;
  }
  /* 横長のわくの1字分の線を、1字のマス(0〜109)に入れなおす(みんなの答えで1字ずつ並べるため) */
  function toCell(strokes) {
    const b = bbox(strokes.flat()), s = Math.min(1, 100 / Math.max(1, b.w)), cx = b.x + b.w / 2;
    return strokes.map(p => p.map(([x, y]) => [Math.round((54.5 + (x - cx) * s) * 10) / 10, y]));
  }

  /* ---------- 横長の書くわく(スラスラ書き) ----------
     o.w, o.h: 見た目の大きさ(px)。線は 高さ 0〜109 のマス、横は左からの長さ(同じ単位)。右に書きすすむと、見えるところが左へずれる
     o.onChange(strokes): 線がふえた・へったとき / o.ink: 線の色 / o.still: 見えるところをずらさない(計算メモ)
     返す: {strokes(), set(s), remove(番号の配列), clear(), view(x), marks(下線[{x0,x1,bad}]), gap(x0,x1 か null), stop()} */
  function wpad(el, o = {}) {
    const S = 109, W = o.w || 340, H = o.h || 150, dpr = Math.min(3, G.devicePixelRatio || 1), cv = document.createElement('canvas');
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.className = 'inkc';
    el.appendChild(cv);
    const cx = cv.getContext('2d'), k = H * dpr / S, VW = S * W / H, lw = (o.width || 5.2) * dpr * H / 212 * 1.25;
    let strokes = [], cur = null, ox = 0, ul = [], gp = null;
    function draw() {
      cx.clearRect(0, 0, cv.width, cv.height);
      cx.save(); cx.translate(-ox * k, 0);
      /* 前に消した字のところ(点線の四角) */
      if (gp) { cx.setLineDash([5 * dpr, 4 * dpr]); cx.strokeStyle = '#d63a2f'; cx.lineWidth = 1.5 * dpr; cx.strokeRect(gp[0] * k, 12 * k, (gp[1] - gp[0]) * k, 85 * k); cx.setLineDash([]); }
      /* 読みとった字の下線(1字ごと。読めない字は赤) */
      cx.lineCap = 'round';
      for (const u of ul) { cx.strokeStyle = u.bad ? '#d63a2f' : '#9aa6bd'; cx.lineWidth = (u.bad ? 3 : 2) * dpr; cx.beginPath(); cx.moveTo((u.x0 + 1.5) * k, 103 * k); cx.lineTo((u.x1 - 1.5) * k, 103 * k); cx.stroke(); }
      cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = o.ink || '#26324d'; cx.lineWidth = lw;
      for (const p of strokes.concat(cur ? [cur] : [])) {
        cx.beginPath(); cx.moveTo(p[0][0] * k, p[0][1] * k);
        if (p.length === 1) cx.lineTo(p[0][0] * k + .1, p[0][1] * k);
        for (let i = 1; i < p.length; i++) cx.lineTo(p[i][0] * k, p[i][1] * k);
        cx.stroke();
      }
      cx.restore();
    }
    /* わくから少しはみ出しても、線の形はそのまま残す */
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));
    const pos = e => { const r = cv.getBoundingClientRect(); return [ox + lim((e.clientX - r.left) / r.width * VW, -S * .3, VW + S * .3), lim((e.clientY - r.top) / r.height * S, -S * .4, S * 1.4)]; };
    /* 見えるところを、なめらかに to へずらす */
    let st = 0, anim = 0;
    const slide = to => { cancelAnimationFrame(anim); const from = ox, t0 = performance.now(); const f = t => { const u = Math.min(1, (t - t0) / 220); ox = from + (to - from) * (1 - (1 - u) * (1 - u)); draw(); if (u < 1) anim = requestAnimationFrame(f); }; anim = requestAnimationFrame(f); };
    /* 書いているあいだは、新しいところだけ描く(全部描きなおすと、スマホで線がおくれる) */
    const seg = (q, p) => { cx.save(); cx.translate(-ox * k, 0); cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = o.ink || '#26324d'; cx.lineWidth = lw; cx.beginPath(); cx.moveTo(q[0] * k, q[1] * k); cx.lineTo(p[0] * k + (p === q ? .1 : 0), p[1] * k); cx.stroke(); cx.restore(); };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); clearTimeout(st); cancelAnimationFrame(anim); try { cv.setPointerCapture(e.pointerId); } catch (x) { } cur = [pos(e)]; seg(cur[0], cur[0]); o.onDown && o.onDown(); });
    cv.addEventListener('pointermove', e => {
      if (!cur) return; e.preventDefault();
      for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : null) || [e]) { const p = pos(ev), q = cur[cur.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > .6) { cur.push(p); seg(q, p); } }
    });
    const up = () => {
      if (!cur) return;
      const p = cur.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]); strokes.push(p); cur = null; gp = null;
      draw(); o.onChange && o.onChange(strokes.slice());
      /* 右のはしの近くまで書いたら、手を止めたときに、見えるところを左へずらす(書いた字が左へ寄る)。
         字のとちゅうでずれないように、少し待ってから */
      clearTimeout(st); if (o.still) return;
      st = setTimeout(() => { const r = Math.max(...strokes.flat().map(q => q[0])); if (r > ox + VW * .72) slide(Math.max(0, r - VW * .45)); }, 600);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    /* 書いた字がぜんぶ見えるところ(右はしが見えるように) */
    const fit = () => { if (o.still) return; const r = strokes.length ? Math.max(...strokes.flat().map(q => q[0])) : 0; ox = Math.max(0, Math.min(ox, r - VW * .3), r - VW * .78); if (!strokes.length) ox = 0; };
    draw();
    return {
      strokes: () => strokes.slice(),
      set(s) { strokes = (s || []).map(p => p.slice()); gp = null; fit(); draw(); },
      busy: () => !!cur,
      remove(ids) { const del = new Set(ids); strokes = strokes.filter((_, i) => !del.has(i)); fit(); draw(); o.onChange && o.onChange(strokes.slice()); },
      clear() { strokes = []; cur = null; ox = 0; ul = []; gp = null; draw(); o.onChange && o.onChange([]); },
      /* x のあたりが見えるようにする */
      view(x) { if (x < ox + VW * .1 || x > ox + VW * .9) ox = Math.max(0, x - VW * .5); draw(); },
      marks(m) { ul = m || []; draw(); },
      gap(x0, x1) { gp = x0 == null ? null : [x0, x1]; draw(); },
      /* 次に書くところのめやす(いちばん右の字の右) */
      end: () => strokes.length ? Math.max(...strokes.flat().map(q => q[0])) : 0,
      stop() { clearTimeout(st); cancelAnimationFrame(anim); },
      off: () => ox,
      VW,
    };
  }

  /* ---------- 書いた線を短い文字にする(Firebase に送る・みんなの答えで出す) ----------
     線は 0〜109 → 間引いて、1点を2文字(0〜109 を 36進数ふう)。線は「,」、字は「;」で区切る */
  const DIG = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
  function simp(p, eps) {
    if (p.length < 3) return p;
    const [ax, ay] = p[0], [bx, by] = p[p.length - 1], L = Math.hypot(bx - ax, by - ay) || 1; let m = 0, mi = 0;
    const closed = Math.hypot(bx - ax, by - ay) < 1e-6;   /* 丸い線(はじめと終わりが同じ点) */
    for (let i = 1; i < p.length - 1; i++) { const d = closed ? Math.hypot(p[i][0] - ax, p[i][1] - ay) : Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / L; if (d > m) { m = d; mi = i; } }
    return m <= eps ? [p[0], p[p.length - 1]] : simp(p.slice(0, mi + 1), eps).slice(0, -1).concat(simp(p.slice(mi), eps));
  }
  const enc1 = v => { v = Math.max(0, Math.min(109, Math.round(v))); return DIG[Math.floor(v / 64)] + DIG[v % 64]; };
  const enc = strokes => strokes.map(p => simp(p, .8).map(([x, y]) => enc1(x) + enc1(y)).join('')).join(',');
  /* 計算メモ用: 横長のまま(109 より大きい数も)短い文字にする。長すぎるときは、あらく間引く。もどすのは同じ dec */
  const encM = strokes => {
    const e = v => { v = Math.max(0, Math.min(4095, Math.round(v * 2))); return DIG[Math.floor(v / 64)] + DIG[v % 64]; };
    let out = ''; for (const eps of [.5, 1, 2, 4]) { out = strokes.map(p => simp(p, eps).map(([x, y]) => e(x) + e(y)).join('')).join(','); if (out.length <= 6000) break; }
    return out.length > 12000 ? out.slice(0, out.lastIndexOf(',', 12000)) : out;
  };
  const dec = s => !s ? [] : s.split(',').filter(Boolean).map(t => { const p = []; for (let i = 0; i + 3 < t.length; i += 4) { const v = j => DIG.indexOf(t[i + j]) * 64 + DIG.indexOf(t[i + j + 1]); p.push([v(0), v(2)]); } return p; });
  /* 線を SVG の path に(0〜109 のマス) */
  const svgPath = strokes => strokes.map(p => 'M' + p.map(([x, y]) => (+x).toFixed(1) + ',' + (+y).toFixed(1)).join('L') + (p.length === 1 ? 'l.1,0' : '')).join('');
  /* お手本の線(書き順アニメにも使う) */
  const model = ch => (DB[ch] || []).map(toPts);

  /* 1字ずつ書くとき、字を書いて手を止めたあとに書いた「゛」「゜」だけの線か(右上の小さな線 1〜2本) → 0 / 1(゛) / 2(゜) */
  function lateMark(strokes) {
    if (!strokes.length || strokes.length > 2) return 0;
    for (const p of strokes) { const b = bbox(p); if (Math.max(b.w, b.h) > 45 || b.x + b.w / 2 < 52 || b.y + b.h / 2 > 55) return 0; }
    const p = strokes[0], b = bbox(p), sz = Math.max(b.w, b.h);
    if (strokes.length === 1 && sz > 5 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < sz * .6 && plen(p) > sz * 2.2) return 2;
    return 1;
  }
  G.Ink = { ver: VER, compose, lateMark, _mks: v => (MKS = v), _CW: CW, _RP: RP, _AIP: AIP, _aiPic: aiPic, _aiRun: aiRun, _aiLog: aiLog, aiReady: () => !!AI, aiOff: () => (AI = null), warm: c => { if (has(c)) tcloud(c); }, read, kanji, _kread: kread, similar, near, begun, pad, wpad, segment, toCell, load, loadGrades, enc, encM, dec, setHand, handCount: () => Object.values(XT).reduce((a, v) => a + v.length, 0), svgPath, model, has, isX: c => EX.has(c), strokeCount: c => DB[c] ? DB[c].length : 0, _DB: DB, _K: K, _SEG: SEG };
})(typeof window !== 'undefined' ? window : globalThis);
