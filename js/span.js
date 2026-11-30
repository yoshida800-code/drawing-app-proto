// 柱の間隔（スパン）の組合せ（割付）— シンワキャッチャーAタイプ専用プロトタイプ
//
// 2026-12-01 軍曹の回答に合わせた規則：
//  - 通常に使うのは 1800・1200・900・600 の4種だけ（1500 は禁止）。
//  - 400 は「400ブラケット」で対応する（通常のスパン候補には入れない）。
//  - 300・200 は「仮」。踏板が無い。どうしても割り切れないときだけ、面の端（角）に置く。
//  - まず 4種だけで割り切れる組合せを探す。並びは短いものを両端、1800 を中央（例 900+1800×6+1200）。
//  - 同じ条件なら アスカ側 span_options.py と同じ「スパン数少 → 1800多 → 600少」。
// 端の部材（400ブラケット・仮300・仮200）は allowOdd を付けたときだけ使う（質問で「このまま」を選んだとき）。
// これは作図の比較であって数量計算ではない。

export const SPANS = Object.freeze([1800, 1200, 900, 600]);
export const BANNED_SPANS = Object.freeze([1500]);
export const BRACKET_400 = 400; // 400ブラケット（スパンではない）
export const TEMP_SPANS = Object.freeze([300, 200]); // 仮（踏板なし・端だけ）
export const ODD_PIECES = Object.freeze([400, 300, 200]); // 端に置く部材（400 は 400ブラケット）

const sum = (a) => a.reduce((s, v) => s + v, 0);

export function isAllowedSpan(s) {
  return SPANS.includes(Number(s));
}
export const isOdd = (s) => ODD_PIECES.includes(Number(s));

/** counts {1800:n,...} の総数（端の部材も含む） */
export function spanCount(counts) {
  return sum(Object.values(counts));
}

export function countsTotal(counts) {
  return sum(Object.entries(counts).map(([k, v]) => Number(k) * v));
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 最小スパン数（割り切れなければ null）。DP。 */
export function minSpans(total, spans = SPANS) {
  if (!Number.isInteger(total) || total <= 0) return null;
  const g = spans.reduce((a, b) => gcd(a, b));
  if (total % g !== 0) return null;
  const n = total / g;
  const units = spans.map((s) => s / g);
  const dp = new Array(n + 1).fill(Infinity);
  dp[0] = 0;
  for (let i = 1; i <= n; i++) {
    for (const u of units) if (u <= i && dp[i - u] + 1 < dp[i]) dp[i] = dp[i - u] + 1;
  }
  return Number.isFinite(dp[n]) ? dp[n] : null;
}

/** 4種だけでぴったり割り切れるか */
export function divisible(total) {
  return minSpans(total) != null;
}

/** 標準の並べ順キー（小さいほど優先）。span_options.py と同じ3項目＋同点の決め方（仮定） */
export function defaultKey(c) {
  const g = (s) => c[s] || 0;
  return [
    g(300) + g(200),            // 0. 仮の300/200 は少ないほど良い（端の部材があるときだけ効く）
    g(400) + g(300) + g(200),   // 0'. 端の部材の数 少
    spanCount(c),               // 1. スパン数 少
    -g(1800),                   // 2. 1800 多
    g(600),                     // 3. 600 少
    -g(1200),                   // 4.（仮定）1200 多
    -g(900),                    // 5.（仮定）900 多
  ];
}

function cmpKey(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** 4種（または指定）での組合せを全部（スパン数の上限まで）列挙 */
function enumerate(total, spans, maxN) {
  const out = [];
  const cnt = {};
  const smallest = spans[spans.length - 1];
  const largest = spans[0];
  (function rec(i, rest, used) {
    if (rest === 0) {
      const c = {};
      for (const s of spans) if (cnt[s]) c[s] = cnt[s];
      out.push(c);
      return;
    }
    if (i === spans.length) return;
    if (used + Math.ceil(rest / largest) > maxN) return;
    if (rest < smallest) return;
    const s = spans[i];
    for (let k = Math.min(Math.floor(rest / s), maxN - used); k >= 0; k--) {
      cnt[s] = k;
      rec(i + 1, rest - k * s, used + k);
    }
    cnt[s] = 0;
  })(0, total, 0);
  return out;
}

/**
 * 長さ total に対する組合せ候補を優先順に返す（span_options.py と同じ考え方）。
 * opts.spans    使うスパン（既定 4種。1800/1200/900/600 以外はエラー）
 * opts.extra    最小スパン数から何本多い組合せまで探すか（既定 4）
 * opts.min      {900: 2} のような「この本数以上」の条件
 * opts.prefer   1200 など。その本数が多い順を最優先にする（「1200中心」）
 * opts.allowOdd true なら、4種で割り切れないときに端の部材（400ブラケット・仮300・仮200）を最大2つ（両端に1つずつ）使う
 * 戻り値: [{spans, count:{1800:n...}, n1800, n600, odd:[400...]}]（割り切れなければ []）
 */
export function spanOptions(total, opts = {}) {
  const spans = [...(opts.spans || SPANS)].sort((a, b) => b - a);
  for (const s of spans) {
    if (!SPANS.includes(s)) throw new Error(`${s} は使用禁止スパンです（使うのは 1800・1200・900・600）`);
  }
  if (spans.length === 0) return [];
  const main = mainOptions(total, spans, opts);
  if (main.length || !opts.allowOdd || divisible(total)) return main;
  // 4種で割り切れない → 端の部材を1つ、または両端に1つずつ
  const res = [];
  const combos = [];
  for (const a of ODD_PIECES) combos.push([a]);
  for (const a of ODD_PIECES) for (const b of ODD_PIECES) if (a >= b) combos.push([a, b]);
  for (const odd of combos) {
    const rest = total - sum(odd);
    if (rest <= 0) continue;
    for (const o of mainOptions(rest, spans, opts)) {
      const count = { ...o.count };
      for (const p of odd) count[p] = (count[p] || 0) + 1;
      res.push({ spans: spanCount(count), count, n1800: o.n1800, n600: o.n600, odd: [...odd] });
    }
  }
  const key = (r) => (opts.prefer ? [r.count[300] || 0, -(r.count[opts.prefer] || 0), ...defaultKey(r.count)] : defaultKey(r.count));
  res.sort((a, b) => cmpKey(key(a), key(b)));
  return res;
}

function mainOptions(total, spans, opts) {
  const m = minSpans(total, spans);
  if (m == null) return [];
  let maxN = m + (opts.extra ?? 4);
  if (opts.prefer) maxN = Math.max(maxN, Math.ceil(total / opts.prefer) + 3);
  if (opts.min) maxN = Math.max(maxN, m + sum(Object.values(opts.min)) * 2);
  let res = enumerate(total, spans, maxN)
    .map((count) => ({ spans: spanCount(count), count, n1800: count[1800] || 0, n600: count[600] || 0, odd: [] }))
    .filter((r) => !opts.min || Object.entries(opts.min).every(([s, k]) => (r.count[s] || 0) >= k));
  const key = (r) => (opts.prefer ? [-(r.count[opts.prefer] || 0), ...defaultKey(r.count)] : defaultKey(r.count));
  res.sort((a, b) => cmpKey(key(a), key(b)));
  return res;
}

/** 4種で割り切れない長さのとき、近い「割り切れる長さ」を返す（自動では採用しない。質問用） */
export function nearbyDivisible(total, spans = SPANS, range = 300) {
  const res = [];
  for (let d = 1; d <= range; d++) {
    for (const t of [total - d, total + d]) {
      if (t > 0 && minSpans(t, spans) != null && !res.includes(t)) res.push(t);
    }
    if (res.length >= 2) break;
  }
  return res;
}

/**
 * 組合せ（本数）を面の上の標準の並び順にする。
 *  - 端の部材（400ブラケット・仮300/200）はいちばん外側（角）。1つなら始点側。
 *  - 1800 以外の短いものを小さい順に「始点側 → 終点側 → 始点側…」と両端へ（例 900+1800×6+1200）。
 *  - 1800（「1200中心」なら1200も）を中央に揃える。
 */
export function arrange(count, main = 1800) {
  const odd = [];
  for (const s of ODD_PIECES) for (let i = 0; i < (count[s] || 0); i++) odd.push(s);
  const shorts = [];
  for (const s of [...SPANS].reverse()) if (s !== 1800 && s !== main) for (let i = 0; i < (count[s] || 0); i++) shorts.push(s);
  const startSide = [];
  const endSide = [];
  shorts.forEach((s, i) => (i % 2 === 0 ? startSide : endSide).push(s));
  const mains = main !== 1800 ? Array(count[main] || 0).fill(main) : [];
  const core = [...startSide, ...Array(count[1800] || 0).fill(1800), ...mains, ...endSide.reverse()];
  if (odd.length === 0) return core;
  if (odd.length === 1) return [odd[0], ...core];
  return [odd[0], ...core, odd[1]];
}

/** 並びの中の柱の位置（始点からの距離。両端を含む） */
export function postsOf(seq) {
  const p = [0];
  for (const s of seq) p.push(p[p.length - 1] + s);
  return p;
}

/** 1800 が n 本続く場所の先頭 index の一覧 */
export function runsOf1800(seq, n) {
  const res = [];
  for (let i = 0; i + n <= seq.length; i++) if (seq.slice(i, i + n).every((s) => s === 1800)) res.push(i);
  return res;
}

export const OBSTACLE_CLEAR = 50; // 障害物の端から柱までの最低の余裕 mm（仮定）

/**
 * 障害物の区間 [a,b]（面の始点からの距離）を 1800 でまたいでいるか。
 * 条件：区間（＋余裕）の中に柱が無い、かつ、その区間を含むスパンが 1800（仕様 §4.5「設備は1800でまたぐ」）。
 */
export function straddles(seq, ob) {
  const posts = postsOf(seq);
  const a = ob.a - OBSTACLE_CLEAR;
  const b = ob.b + OBSTACLE_CLEAR;
  if (posts.some((p) => p > a && p < b)) return false;
  for (let i = 0; i < seq.length; i++) {
    if (posts[i] <= a && posts[i + 1] >= b) return seq[i] === 1800;
  }
  return false; // 面の外にはみ出している
}

/**
 * 面の並びを決める。標準の並び（arrange）を基本にし、障害物・階段の条件に合わないときだけ並べ替える。
 * obstacles: [{a,b}]  stairN: 階段に要る 1800 の本数（0 なら不要）
 * 戻り値: 並び（配列）または null（どう並べても条件に合わない）
 */
export function arrangeWith(count, { main = 1800, obstacles = [], stairN = 0 } = {}) {
  const ok = (seq) => obstacles.every((o) => straddles(seq, o)) && (!stairN || runsOf1800(seq, stairN).length > 0);
  const def = arrange(count, main);
  if (ok(def)) return def;
  // すぐ分かる「無理」：1800 より広い障害物、1800 が無いのに障害物がある
  if (obstacles.some((o) => o.b - o.a + 2 * OBSTACLE_CLEAR > 1800)) return null;
  if (obstacles.length && !(count[1800] > 0)) return null;
  // 並べ替えを探す：端の部材は端に固定（どちらの端かは両方試す）、中身の並びを全部試す
  const odd = def.filter(isOdd);
  const core = def.filter((s) => !isOdd(s));
  const ends = odd.length === 1 ? [[odd[0], null], [null, odd[0]]] : odd.length === 2 ? [[odd[0], odd[1]], [odd[1], odd[0]]] : [[null, null]];
  let best = null;
  let bestScore = Infinity;
  let nodes = 0;
  const score = (seq) => {
    // 標準の並びとの違い（位置ごと）＋ 短いものが端に無いときの減点
    let d = 0;
    for (let i = 0; i < seq.length; i++) if (seq[i] !== def[i]) d++;
    const inner = seq.slice(1, -1).filter((s) => s !== 1800 && s !== main && !isOdd(s)).length;
    return d + inner * 0.5;
  };
  // 途中で柱が障害物に当たったら、その先は探さない（枝刈り）
  const zones = obstacles.map((o) => [o.a - OBSTACLE_CLEAR, o.b + OBSTACLE_CLEAR]);
  const spanOk = (p0, sp) => {
    const p1 = p0 + sp;
    for (const [a, b] of zones) {
      if (p1 > a && p1 < b) return false; // 柱が区間の中
      if (p0 <= a && p1 >= b && sp !== 1800) return false; // またぐのは1800だけ
    }
    return true;
  };
  for (const [e0, e1] of ends) {
    if (e0 && !spanOk(0, e0)) continue;
    const left = {};
    for (const s of core) left[s] = (left[s] || 0) + 1;
    const cur = [];
    const kinds = Object.keys(left).map(Number).sort((x, y) => y - x);
    (function rec(pos) {
      if (++nodes > 50000) return;
      if (cur.length === core.length) {
        const seq = [...(e0 ? [e0] : []), ...cur, ...(e1 ? [e1] : [])];
        if (ok(seq)) {
          const sc = score(seq);
          if (sc < bestScore) { bestScore = sc; best = seq; }
        }
        return;
      }
      for (const s of kinds) {
        if (!left[s] || !spanOk(pos, s)) continue;
        left[s]--; cur.push(s);
        rec(pos + s);
        cur.pop(); left[s]++;
      }
    })(e0 || 0);
  }
  return best;
}

/** 階段の位置（1800 が n 本続く所の中から、start=始点寄り / end=終点寄り / center=中央寄り） */
export function stairIndexOf(seq, n, pos = 'center') {
  const c = runsOf1800(seq, n);
  if (!c.length) return null;
  if (pos === 'start') return c[0];
  if (pos === 'end') return c[c.length - 1];
  const L = sum(seq);
  const mid = (i) => sum(seq.slice(0, i)) + (n * 1800) / 2;
  return c.reduce((best, i) => (Math.abs(mid(i) - L / 2) < Math.abs(mid(best) - L / 2) ? i : best), c[0]);
}

export function fmt(n) {
  return Number(n).toLocaleString('en-US');
}

export const PIECE_JA = { 400: '400ブラケット', 300: '仮300', 200: '仮200' };

export function describeCount(count) {
  const parts = SPANS.filter((s) => count[s]).map((s) => `${fmt(s)}×${count[s]}`);
  for (const s of ODD_PIECES) if (count[s]) parts.push(`${PIECE_JA[s]}${count[s] > 1 ? '×' + count[s] : ''}`);
  return parts.join(' + ');
}

/** 並びを文字にする（例 900＋1,800×6＋1,200） */
export function describeSeq(seq) {
  const out = [];
  for (const s of seq) {
    const last = out[out.length - 1];
    if (last && last.s === s) last.n++;
    else out.push({ s, n: 1 });
  }
  return out.map(({ s, n }) => (isOdd(s) ? PIECE_JA[s] : fmt(s)) + (n > 1 ? `×${n}` : '')).join('＋');
}
