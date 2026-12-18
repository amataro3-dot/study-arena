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
  G.SA_STROKES = o => Object.assign(DB, o);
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
  function cloud(strokes) {
    /* 点だけの線(「i」の点など)は、少しだけ長さをもたせる */
    strokes = strokes.map(p => p.length > 1 && plen(p) > .5 ? p : [p[0], [p[0][0] + 1.5, p[0][1] + 1.5]]);
    const all = strokes.flat(), L = strokes.reduce((s, p) => s + plen(p), 0), I = L / (NP - 1);
    /* 線の上を同じ間かくで歩いて点を打つ(線と線のあいだ=ペンを上げたところは数えない) */
    const pts = [[strokes[0][0][0], strokes[0][0][1]]]; let D = 0;
    for (const s of strokes) {
      const q = s.map(a => [a[0], a[1]]);
      for (let i = 1; i < q.length; i++) {
        const d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
        if (D + d >= I && d > 0) { const t = (I - D) / d, x = q[i - 1][0] + t * (q[i][0] - q[i - 1][0]), y = q[i - 1][1] + t * (q[i][1] - q[i - 1][1]); pts.push([x, y]); q.splice(i, 0, [x, y]); D = 0; }
        else D += d;
      }
    }
    while (pts.length < NP) { const e = strokes[strokes.length - 1]; pts.push([e[e.length - 1][0], e[e.length - 1][1]]); }
    pts.length = NP;
    const b = bbox(all), s = Math.max(b.w, b.h) || 1;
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
  const MISS = .155;           /* これより遠いと「?」 */
  function read(strokes, cands, opt = {}) {
    strokes = strokes.filter(p => p.length);
    if (!strokes.length) return { ch: '', d: 1, list: [] };
    const b = bbox(strokes.flat());
    if (opt.dot && Math.max(b.w, b.h) < 16) return { ch: '.', d: 0, list: [] };
    const A = cloud(strokes), n = strokes.length, out = [], mk = marks(strokes);
    for (const c of cands) {
      if (!has(c)) continue;
      const tn = DB[c].length;
      /* 線の数がちがうほど、少し遠くする(つなげて書いても読めるくらいに軽く) */
      let d = match(A, tcloud(c)) * (1 + .07 * Math.min(4, Math.abs(n - tn)));
      /* 右上の「゛」「゜」らしい小さな線があれば、濁点・半濁点のある字を近くする(ないときは遠くする) */
      const cm = DAKU.includes(c) ? 1 : HANDAKU.includes(c) ? 2 : 0;
      if (mk === cm) d *= .82; else if (mk || cm) d *= 1.2;
      out.push([c, d]);
    }
    out.sort((a, b) => a[1] - b[1]);
    /* 漢字の候補は、線を1本ずつくらべて形が合うときだけ選ぶ(でたらめな線が答えの漢字にならないように)。
       形が合う漢字があれば、それを選ぶ。なければ漢字以外(かな)の中から選ぶ */
    const isK = c => /[\u4e00-\u9fff]/.test(c);
    const kOK = cands.filter(c => isK(c) && has(c) && DB[c].length === n).map(c => [c, kanji(strokes, c, { mean: .1, max: .2 })]).filter(([, r]) => r.shape).sort((x, y) => x[1].mean - y[1].mean);
    if (kOK.length) return { ch: kOK[0][0], d: kOK[0][1].mean, list: out.slice(0, 5) };
    const rest = out.filter(([c]) => !isK(c)), best = rest[0];
    if (!best || best[1] > (opt.miss || MISS)) return { ch: '?', d: best ? best[1] : 1, list: out.slice(0, 5) };
    return { ch: best[0], d: best[1], list: out.slice(0, 5) };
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
    let f = 0, r = 0;
    for (let i = 0; i < NS; i++) { f += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]); r += Math.hypot(a[i][0] - b[NS - 1 - i][0], a[i][1] - b[NS - 1 - i][1]); }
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
    const fit = k => { let sx = 0, st = 0, sxx = 0, sxt = 0, n = 0;
      D.forEach((p, i) => p.forEach((q, m) => { const t = sdir(p, T[a[i]]) ? T[a[i]][m] : T[a[i]][NS - 1 - m]; sx += q[k]; st += t[k]; sxx += q[k] * q[k]; sxt += q[k] * t[k]; n++; }));
      const den = n * sxx - sx * sx; let g = den > 1e-9 ? (n * sxt - sx * st) / den : 1; g = Math.max(.6, Math.min(1.6, g));
      return [g, (st - g * sx) / n]; };
    const [gx, ox] = fit(0), [gy, oy] = fit(1);
    return D.map(p => p.map(([x, y]) => [x * gx + ox, y * gy + oy]));
  }
  /* その線は、お手本と同じ向きか(向きは点数に入れないが、合わせなおすときに使う) */
  const sdir = (a, b) => { let f = 0, r = 0; for (let i = 0; i < NS; i++) { f += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]); r += Math.hypot(a[i][0] - b[NS - 1 - i][0], a[i][1] - b[NS - 1 - i][1]); } return f <= r; };
  /* 判定のきびしさ(線のずれ。いちばん長い辺を 1 とする) */
  const K = { MEAN: .085, MAX: .17, LEN: 1.5 };
  /* 書いた線(点の配列の配列)と字 → {shape, order, rate(0 / .8 / 1), detail} */
  function kanji(strokes, ch, o = {}) {
    strokes = strokes.filter(p => p.length);
    const T0 = DB[ch];
    if (!T0) return { shape: false, order: false, rate: 0, why: 'nodata' };
    if (strokes.length !== T0.length) return { shape: false, order: false, rate: 0, why: 'count', n: strokes.length, need: T0.length };
    const T = normSet(T0.map(toPts));
    let D = normSet(strokes), a = null, cost = null;
    for (let round = 0; round < 3; round++) {
      cost = D.map(p => T.map(q => sdist(p, q)));
      a = assign(cost);
      if (round < 2) D = refit(normSet(strokes), T, a);
    }
    const c = a.map((j, i) => cost[i][j]), mean = c.reduce((s, x) => s + x, 0) / c.length, max = Math.max(...c);
    /* 長さのくらべ: お手本で はっきり長さがちがう2本は、書いた線でも同じ順(「土」と「士」、「未」と「末」を見分ける) */
    let lenOK = true;
    const TL = T0.map(s => plen(toPts(s))), DL = strokes.map(plen);
    for (let i = 0; i < a.length && lenOK; i++) for (let j = 0; j < a.length; j++) {
      const ti = TL[a[i]], tj = TL[a[j]];
      if (ti > tj * K.LEN && DL[i] <= DL[j]) { lenOK = false; break; }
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
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(S, (e.clientX - r.left) / r.width * S)), Math.max(0, Math.min(S, (e.clientY - r.top) / r.height * S))]; };
    const idle = () => { clearTimeout(timer); const w = typeof o.wait === 'function' ? o.wait(strokes) : o.wait; if (w && strokes.length && o.onIdle) timer = setTimeout(() => o.onIdle(strokes.slice()), w); };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); clearTimeout(timer); try { cv.setPointerCapture(e.pointerId); } catch (x) { } cur = [pos(e)]; draw(); });
    cv.addEventListener('pointermove', e => { if (!cur) return; e.preventDefault(); const p = pos(e), q = cur[cur.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > .6) { cur.push(p); draw(); } });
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
  const dec = s => !s ? [] : s.split(',').filter(Boolean).map(t => { const p = []; for (let i = 0; i + 3 < t.length; i += 4) { const v = j => DIG.indexOf(t[i + j]) * 64 + DIG.indexOf(t[i + j + 1]); p.push([v(0), v(2)]); } return p; });
  /* 線を SVG の path に(0〜109 のマス) */
  const svgPath = strokes => strokes.map(p => 'M' + p.map(([x, y]) => (+x).toFixed(1) + ',' + (+y).toFixed(1)).join('L') + (p.length === 1 ? 'l.1,0' : '')).join('');
  /* お手本の線(書き順アニメにも使う) */
  const model = ch => (DB[ch] || []).map(toPts);

  G.Ink = { read, kanji, similar, near, pad, load, loadGrades, enc, dec, svgPath, model, has, strokeCount: c => DB[c] ? DB[c].length : 0, _DB: DB, _K: K };
})(typeof window !== 'undefined' ? window : globalThis);
