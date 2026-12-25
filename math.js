/* ===== Study Arena: 算数の問題をプログラムで作る =====
   毎回ちがう問題になる。同じ種(seed)なら、同じ問題(オンラインで全員同じテストにするため)。
   答えの形: kazu(数字1つ) / bunsu(分数: 分子と分母の2つのらん) / amari(わり算: 答えとあまりの2つのらん)
   分数の答えは、大きさが同じなら正解(約分していなくてもよい)。 */
(function (G) {
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  /* 小数を、0.30000000004 のようにならないように文字にする */
  const dec = v => String(Math.round(v * 1000) / 1000);
  const fr = (n, d) => `<span class="fr"><i>${n}</i><i>${d}</i></span>`;

  /* 学年ごとの問題の作り方。r(a,b) は a〜b の整数 */
  const MAKE = {
    1: [
      r => { const a = r(1, 9), b = r(1, 9); return [`${a} ＋ ${b} ＝`, a + b]; },
      r => { const a = r(6, 18), b = r(1, Math.min(9, a)); return [`${a} − ${b} ＝`, a - b]; },
      r => { const a = r(10, 20), b = r(1, 9); return [`${a} ＋ ${b} ＝`, a + b]; },
    ],
    2: [
      r => { const a = r(12, 79), b = r(11, 99 - a); return [`${a} ＋ ${b} ＝`, a + b]; },
      r => { const a = r(30, 99), b = r(11, a - 1); return [`${a} − ${b} ＝`, a - b]; },
      r => { const a = r(2, 9), b = r(2, 9); return [`${a} × ${b} ＝`, a * b]; },
      r => { const a = r(2, 9), b = r(2, 9); return [`${a} × ${b} ＝`, a * b]; },
    ],
    3: [
      r => { const a = r(120, 699), b = r(105, 999 - a); return [`${a} ＋ ${b} ＝`, a + b]; },
      r => { const a = r(300, 999), b = r(101, a - 50); return [`${a} − ${b} ＝`, a - b]; },
      r => { const a = r(12, 49), b = r(2, 9); return [`${a} × ${b} ＝`, a * b]; },
      r => { const b = r(2, 9), q = r(2, 9); return [`${b * q} ÷ ${b} ＝`, q]; },
      r => { const b = r(3, 9), q = r(2, 9), m = r(1, b - 1); return [`${b * q + m} ÷ ${b} ＝`, [q, m], 'amari']; },
    ],
    4: [
      r => { const a = r(12, 49), b = r(12, 39); return [`${a} × ${b} ＝`, a * b]; },
      r => { const b = r(2, 9), q = r(12, 99); return [`${b * q} ÷ ${b} ＝`, q]; },
      r => { const b = r(3, 9), q = r(11, 40), m = r(1, b - 1); return [`${b * q + m} ÷ ${b} ＝`, [q, m], 'amari']; },
      r => { const a = r(11, 89) / 10, b = r(11, 89) / 10; return [`${dec(a)} ＋ ${dec(b)} ＝`, dec(a + b)]; },
      r => { const a = r(50, 99) / 10, b = r(11, 49) / 10; return [`${dec(a)} − ${dec(b)} ＝`, dec(a - b)]; },
      r => { const a = r(2, 20), b = r(2, 9), c = r(2, 9); return [`${a} ＋ ${b} × ${c} ＝`, a + b * c]; },
    ],
    5: [
      r => { const a = r(12, 99) / 10, b = r(2, 9); return [`${dec(a)} × ${b} ＝`, dec(a * b)]; },
      r => { const a = r(11, 49) / 10, b = r(11, 29) / 10; return [`${dec(a)} × ${dec(b)} ＝`, dec(a * b)]; },
      r => { const b = r(2, 9), q = r(11, 99) / 10; return [`${dec(q * b)} ÷ ${b} ＝`, dec(q)]; },
      r => { const d = r(5, 12), a = r(1, d - 3), b = r(1, d - 1 - a); return [`${fr(a, d)} ＋ ${fr(b, d)} ＝`, [a + b, d], 'bunsu']; },
      r => { const p = [[2, 3], [2, 5], [3, 4], [3, 5], [4, 5], [2, 7], [3, 8], [4, 7]][r(0, 7)], a = 1, b = 1; return [`${fr(a, p[0])} ＋ ${fr(b, p[1])} ＝`, [a * p[1] + b * p[0], p[0] * p[1]], 'bunsu']; },
      r => { const p = [[2, 3], [3, 4], [4, 5], [2, 5], [3, 5]][r(0, 4)]; const a = p[0] - 1; return [`${fr(a, p[0])} − ${fr(1, p[1])} ＝`, [a * p[1] - p[0], p[0] * p[1]], 'bunsu']; },
    ],
    6: [
      r => { let a, b, c, d; do { a = r(1, 5); b = r(a + 1, 9); c = r(1, 5); d = r(c + 1, 9); } while ((a * c) % (b * d) === 0); return [`${fr(a, b)} × ${fr(c, d)} ＝`, [a * c, b * d], 'bunsu']; },
      r => { let a, b, c, d; do { a = r(1, 5); b = r(a + 1, 9); c = r(1, 5); d = r(c + 1, 9); } while ((a * d) % (b * c) === 0); return [`${fr(a, b)} ÷ ${fr(c, d)} ＝`, [a * d, b * c], 'bunsu']; },
      /* 分数×整数(答えが整数にならないもの) */
      r => { let a, b, c; do { b = r(3, 9); a = r(1, b - 1); c = r(2, 5); } while ((a * c) % b === 0); return [`${fr(a, b)} × ${c} ＝`, [a * c, b], 'bunsu']; },
      r => { const b = r(2, 9), q = r(12, 99) / 10; return [`${dec(q * b)} ÷ ${b} ＝`, dec(q)]; },
      r => { const a = r(12, 99) / 10, b = r(11, 39) / 10; return [`${dec(a)} × ${dec(b)} ＝`, dec(a * b)]; },
    ],
  };

  /* 種から決まる乱数 */
  function rng(seed) { let s = (seed % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  /* 学年 g の算数の問題を n 問作る */
  function make(g, n, seed) {
    const R = rng(seed), r = (a, b) => a + Math.floor(R() * (b - a + 1)), M = MAKE[g], out = [], seen = new Set();
    for (let i = 0, tries = 0; out.length < n && tries < n * 30; tries++) {
      const f = M[(i + Math.floor(R() * M.length)) % M.length], [t, ans, kind] = f(r);
      if (seen.has(t)) continue; seen.add(t); i++;
      out.push(kind ? { id: `${g}-san-${out.length}`, k: kind, t, a: [ans.map(String)] } : { id: `${g}-san-${out.length}`, k: 'kazu', t, a: [String(ans)] });
    }
    return out;
  }
  /* 分数の答えが合っているか(大きさが同じならよい。0 や 分母 0 はだめ) */
  const sameFrac = (x, y) => +x[1] > 0 && +y[1] > 0 && +x[0] * +y[1] === +y[0] * +x[1];

  /* 約分した分数 [分子, 分母]。もう約分できないときは null */
  const reduce = x => { let a = +x[0], b = +x[1]; while (b) [a, b] = [b, a % b]; return a > 1 ? [+x[0] / a, +x[1] / a] : null; };
  G.SAMath = { make, sameFrac, reduce, rng };
})(typeof window !== 'undefined' ? window : globalThis);
