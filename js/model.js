// 図面の状態と計算（画面・SVG描画から独立。node のテストでも使う）
//
// 建物は「直交の多角形」（四角・L字・頂点を並べた単純な形）。上から見て時計回りに辺を並べ、
// 辺に A, B, C… の名前を付ける。各辺の外側に足場の面（同じ名前）が1つできる。
import { spanOptions, arrangeWith, stairIndexOf, nearbyDivisible, describeCount, describeSeq, fmt, divisible, isOdd } from './span.js';

export const DIR_JA = { N: '北', E: '東', S: '南', W: '西' };
// 辺の進む向き（時計回り）→ その辺の外側の方角
const FACING = { E: 'N', S: 'E', W: 'S', N: 'W' };
const VEC = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] };
export const HANARE_TARGET = 900; // 仕様 §4.2 の目標（現場ごとに確認：仮定）
export const FLOOR_CHOICES = [1, 2, 3];
export const CUT_JA = { NE: '北東', SE: '南東', SW: '南西', NW: '北西' };

export function newState() {
  return {
    siteName: '',
    // type: 'rect' | 'L' | 'poly'
    // rect: W=東西, D=南北 / L: さらに cut=欠けた角, cutW=欠けた所の東西, cutD=欠けた所の南北 / poly: points=[[x,y]…]（時計回り, mm, y=南向き）
    shape: { type: 'rect', W: null, D: null, cut: 'SW', cutW: null, cutD: null, points: null },
    floors: {}, // 辺ごとの階（1〜3）。段数として使う（仮定）
    hanare: {}, // 辺ごとの離れ（外壁→外側の柱の中心）
    hanareAll: null, // 全部の辺の離れ（辺ごとの値が無いとき使う）
    hanareAssumed: false, // 離れが「目安」（現場で確認）
    obstacles: [], // {edge:'B', from: 辺の始点からの距離, width, name:'配管'}
    ignoreObstacles: [], // 「気にせず描く」を選んだ障害物の index
    diagOk: false, // 斜めの壁を外側に直角でまわして描くことを了承した（仮）
    stair: { edge: null, pos: 'center', flip: false },
    faceRules: {}, // 辺ごと {prefer:1200, min:{900:1}, allowOdd:true}
    source: '', // 'sample' | 'photo' | 'manual'
  };
}

export function clone(s) {
  return JSON.parse(JSON.stringify(s));
}

/** 形の入力から、時計回りの頂点の列（左上＝北西を原点、mm、y は南向き）を作る */
export function shapePoints(shape) {
  if (!shape) return null;
  if (shape.type === 'poly') return shape.points && shape.points.length >= 4 ? shape.points.map((p) => [...p]) : null;
  const { W, D } = shape;
  if (!(W > 0 && D > 0)) return null;
  if (shape.type === 'rect') return [[0, 0], [W, 0], [W, D], [0, D]];
  const cw = shape.cutW, cd = shape.cutD;
  if (!(cw > 0 && cd > 0 && cw < W && cd < D)) return null;
  switch (shape.cut) {
    case 'NE': return [[0, 0], [W - cw, 0], [W - cw, cd], [W, cd], [W, D], [0, D]];
    case 'SE': return [[0, 0], [W, 0], [W, D - cd], [W - cw, D - cd], [W - cw, D], [0, D]];
    case 'NW': return [[cw, 0], [W, 0], [W, D], [0, D], [0, cd], [cw, cd]];
    case 'SW':
    default: return [[0, 0], [W, 0], [W, D], [cw, D], [cw, D - cd], [0, D - cd]];
  }
}

/** 形の入力の問題（閉じていない・直交でない等）。問題なければ null */
export function shapeProblem(shape) {
  const pts = shapePoints(shape);
  if (!pts) return '建物の寸法が足りません';
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (a[0] !== b[0] && a[1] !== b[1]) return '斜めの辺があります（直角の形だけ扱えます）';
    if (a[0] === b[0] && a[1] === b[1]) return '長さ0の辺があります';
  }
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area <= 0) return '頂点は時計回りに並べてください';
  return null;
}

/**
 * 辺の一覧。始点は「いちばん北の辺の西の端」、そこから時計回りに A, B, C…
 * {id, dir(外側の方角 N/E/S/W), travel(進む向き), len, p0, p1, convexStart, convexEnd}
 */
export function buildEdges(shape) {
  let pts = shapePoints(shape);
  if (!pts || shapeProblem(shape)) return [];
  // 同じ向きに続く頂点を1つにまとめる
  pts = pts.filter((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[i], p1 = pts[(i + 1) % n];
    const travel = p1[0] > p0[0] ? 'E' : p1[0] < p0[0] ? 'W' : p1[1] > p0[1] ? 'S' : 'N';
    raw.push({ p0, p1, travel, dir: FACING[travel], len: Math.abs(p1[0] - p0[0]) + Math.abs(p1[1] - p0[1]) });
  }
  // 始点：北向きの辺のうち y が最小、x が最小
  let s = 0;
  raw.forEach((e, i) => {
    const b = raw[s];
    if (e.dir === 'N' && (b.dir !== 'N' || e.p0[1] < b.p0[1] || (e.p0[1] === b.p0[1] && e.p0[0] < b.p0[0]))) s = i;
  });
  const edges = [...raw.slice(s), ...raw.slice(0, s)];
  edges.forEach((e, i) => {
    e.id = String.fromCharCode(65 + i);
    const prev = edges[(i - 1 + n) % n];
    const next = edges[(i + 1) % n];
    e.convexStart = cross(VEC[prev.travel], VEC[e.travel]) > 0;
    e.convexEnd = cross(VEC[e.travel], VEC[next.travel]) > 0;
  });
  return edges;
}
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];

/**
 * 斜めの壁を直角にまわした所（仮）が、その辺の中に何mmあるか。shape.virtual = [[p0,p1],…]
 */
export function virtualLength(shape, e) {
  if (!shape || !shape.virtual) return 0;
  let t = 0;
  for (const [a, b] of shape.virtual) {
    const on = (p) => (e.p0[0] === e.p1[0] ? p[0] === e.p0[0] && p[1] >= Math.min(e.p0[1], e.p1[1]) && p[1] <= Math.max(e.p0[1], e.p1[1])
      : p[1] === e.p0[1] && p[0] >= Math.min(e.p0[0], e.p1[0]) && p[0] <= Math.max(e.p0[0], e.p1[0]));
    if (on(a) && on(b)) t += Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
  }
  return t;
}

/** 面の呼び名（例「A面（北）」）。 */
export function faceName(e) {
  return `${e.id}面（${DIR_JA[e.dir]}）`;
}

/** 方角の言葉 → 辺（その方角を向いた辺が1つだけなら）。2つ以上なら配列 */
export function edgesFacing(edges, dir) {
  return edges.filter((e) => e.dir === dir);
}

export function hanareOf(state, id) {
  const v = state.hanare[id];
  return v != null ? v : state.hanareAll;
}

/**
 * 足場の面の幾何。辺 i の外側に離れ h_i だけ離した線どうしの交点を「角の柱」とする。
 * 出角は両面とも角の柱まで（仕様 §5.1）。入隅は線の交点で止め、入ってくる側の面を600延長する（§5.3）。
 */
export function faceGeometry(state, edges = buildEdges(state.shape)) {
  const n = edges.length;
  const hs = edges.map((e) => hanareOf(state, e.id));
  if (hs.some((h) => h == null)) return null;
  const off = (i) => { const v = VEC[edges[i].travel]; return [v[1] * hs[i], -v[0] * hs[i]]; }; // 外向き
  const corner = (i) => {
    const p = edges[i].p0;
    const a = off((i - 1 + n) % n), b = off(i);
    return [p[0] + a[0] + b[0], p[1] + a[1] + b[1]];
  };
  return edges.map((e, i) => {
    const c0 = corner(i), c1 = corner((i + 1) % n);
    const len = Math.abs(c1[0] - c0[0]) + Math.abs(c1[1] - c0[1]);
    const v = VEC[e.travel];
    // 建物の辺の始点が、足場の面の始点から何mmの所か（出角なら +離れ、入隅なら −離れ）
    const prevH = hs[(i - 1 + n) % n];
    const bStart = e.convexStart ? prevH : -prevH;
    return { id: e.id, p: c0, q: c1, d: v, out: [v[1], -v[0]], rot: { E: 0, S: 90, W: 180, N: 270 }[e.travel], length: len, bStart, hanare: hs[i] };
  });
}

/** 面の長さ（角の柱〜角の柱） */
export function faceLengths(state) {
  const g = faceGeometry(state);
  if (!g) return null;
  const r = {};
  for (const f of g) r[f.id] = f.length;
  return r;
}

export function floorsOf(state, id) {
  return state.floors[id] ?? null;
}

/** 障害物の区間（面の始点からの距離）。面の向きに合わせる */
export function obstacleRange(state, geom, ob) {
  const f = geom.find((x) => x.id === ob.edge);
  if (!f) return null;
  const a = f.bStart + ob.from;
  return { a, b: a + ob.width };
}

/** 位置の言葉（start/end → 方角） */
export function posText(edge, pos) {
  if (!edge) return '中央';
  if (pos === 'start') return `${DIR_JA[opp(edge.travel)]}寄り`;
  if (pos === 'end') return `${DIR_JA[edge.travel]}寄り`;
  return '中央';
}
const opp = (d) => ({ N: 'S', S: 'N', E: 'W', W: 'E' }[d]);

/** 辺と方角から start/end（面に沿わない方角なら null） */
export function posFromDir(edge, dir) {
  if (!edge) return null;
  if (dir === opp(edge.travel)) return 'start';
  if (dir === edge.travel) return 'end';
  return null;
}
/** その面で「◯寄り」と言える方角 */
export function alongDirs(edge) {
  return [opp(edge.travel), edge.travel];
}
/** 辺の始点側の方角（「北の端から」など、障害物の位置の言い方） */
export function startDirOf(edge) {
  return opp(edge.travel);
}

/**
 * 離れを少し変えて、困っている面を解決する案を探す（質問の選択肢用）。
 * fix(trialState) が true になり、ほかの面は割り切れたまま、という案を、
 * 目安900からのずれが小さい順に返す。変えるのは困っている面の両隣の辺の離れ（1つか2つ）。
 */
export function hanareFixes(state, edges, faceIdx, fix, limit = 3) {
  const n = edges.length;
  const nb = [(faceIdx - 1 + n) % n, (faceIdx + 1) % n].map((i) => edges[i].id);
  const cur = Object.fromEntries(nb.map((id) => [id, hanareOf(state, id)]));
  const before = faceLengths(state) || {};
  const res = [];
  const vals = [];
  for (let v = 800; v <= 1000; v += 10) vals.push(v);
  const tryOne = (set) => {
    const t = clone(state);
    for (const [id, v] of Object.entries(set)) t.hanare[id] = v;
    const L = faceLengths(t);
    if (!L) return;
    for (const e of edges) if (e.id !== edges[faceIdx].id && divisible(before[e.id]) && !divisible(L[e.id])) return;
    if (!fix(t, L)) return;
    const dev = Object.entries(set).reduce((s, [id, v]) => s + Math.abs(v - cur[id]), 0);
    res.push({ set, dev, n: Object.keys(set).length });
  };
  for (const id of nb) for (const v of vals) if (v !== cur[id]) tryOne({ [id]: v });
  if (nb[0] !== nb[1]) for (const a of vals) for (const b of vals) if (a !== cur[nb[0]] && b !== cur[nb[1]]) tryOne({ [nb[0]]: a, [nb[1]]: b });
  res.sort((x, y) => x.n - y.n || x.dev - y.dev);
  return res.slice(0, limit);
}

function hanareChoice(edges, set) {
  return Object.entries(set).map(([id, v]) => `${id}面の離れ${v}`).join(' ');
}

/**
 * 状態から作図用のレイアウトと、確認事項・質問を計算する。
 * 戻り値: {edges, geom, faces:{A:{length, count, seq, ext, stairIndex, options}}, corners, issues, questions, ready}
 */
export function compute(state) {
  const issues = []; // {level:'block'|'warn'|'info', text}
  const questions = [];
  const faces = {};
  const edges = buildEdges(state.shape);
  const prob = shapeProblem(state.shape);
  if (prob || !edges.length) {
    questions.push({
      id: 'building',
      text: `建物の大きさが分かりません（${prob || '寸法なし'}）。例：「東西9100 南北7280」と入れてください。L字のときは ②確かめる の画面で入れられます。`,
    });
    return { edges: [], geom: [], faces, corners: {}, issues, questions, ready: false };
  }
  if (state.hanareAll == null && edges.some((e) => state.hanare[e.id] == null)) {
    questions.push({ id: 'hanare', text: '壁から足場までの距離（離れ）が分かりません。900くらいで良いですか？', choices: ['離れ900'] });
  }
  if (edges.some((e) => !floorsOf(state, e.id))) {
    const miss = edges.filter((e) => !floorsOf(state, e.id)).map((e) => e.id).join('・');
    questions.push({ id: 'floors', text: `${miss}面が何階か分かりません。何階ですか？`, choices: ['2階', '1階', '3階'] });
  }
  const stEdge = edges.find((e) => e.id === state.stair.edge) || null;
  if (!stEdge) {
    const longest = [...edges].sort((a, b) => b.len - a.len)[0];
    questions.push({ id: 'stair', text: '階段をどの面に付けますか？（ふつうは長い面のまん中）', choices: [`階段を${longest.id}面の中央へ`, ...edges.filter((e) => e !== longest).slice(0, 2).map((e) => `階段を${e.id}面の中央へ`)] });
  }

  // 斜めの壁：試作では斜めの足場は描けないので、外側に直角でまわす（仮）。勝手に決めずに聞く
  const diags = (state.shape && state.shape.diag) || [];
  if (diags.length) {
    // 斜めの壁から、近い方の足場までの距離の最大（目安）＝ 離れ ＋ |東西|×|南北|÷(|東西|＋|南北|)
    const gap = Math.round((Math.max(...diags.map((d) => {
      const ax = Math.abs(d.to[0] - d.from[0]), ay = Math.abs(d.to[1] - d.from[1]);
      return (ax * ay) / (ax + ay);
    })) + (state.hanareAll ?? HANARE_TARGET)) / 10) * 10;
    const what = diags.map((d) => `斜めの壁 ${fmt(d.len)}`).join('・');
    if (!state.diagOk) {
      questions.push({
        id: 'diag',
        text: `${what}があります。この試作は斜めの足場を描けません。図面では、斜めの所を外側に直角でまわして描きます（仮・要確認）。壁から足場まで最大 約${fmt(gap)} あきます。これで描きますか？`,
        choices: ['斜めは外側でまわす（仮）', '②で形を直す'],
      });
    }
    issues.push({ level: 'warn', text: `${what}：外側に直角でまわした（仮）。壁から足場まで最大 約${fmt(gap)}（要確認）` });
  }

  const geom = faceGeometry(state, edges);
  if (!geom) return { edges, geom: [], faces, corners: {}, issues, questions, ready: false };

  edges.forEach((e, i) => {
    const g = geom[i];
    const L = g.length;
    const rule = state.faceRules[e.id] || {};
    const face = { id: e.id, edge: e, length: L, count: null, seq: [], ext: 0, stairIndex: null, options: [], rule, obstacles: [] };
    faces[e.id] = face;
    // 入隅：入ってくる側（この面の終点が入隅）は600延長（仕様 §5.3-2。どちらを延ばすかは仮定）
    if (!e.convexEnd) face.ext = 600;
    if (L <= 0) {
      issues.push({ level: 'block', text: `${faceName(e)}：足場の長さが0以下です（形か離れを確認）` });
      return;
    }
    const obs = state.obstacles
      .map((ob, k) => ({ ob, k, r: obstacleRange(state, geom, ob) }))
      .filter((x) => x.ob.edge === e.id && x.r && !state.ignoreObstacles.includes(x.k));
    face.obstacles = obs;
    const stN = stEdge && stEdge.id === e.id ? floorsOf(state, e.id) || 0 : 0;

    const allowOdd = !!rule.allowOdd;
    let opts = spanOptions(L, { prefer: rule.prefer, min: rule.min, allowOdd });
    if (!opts.length && (rule.prefer || rule.min)) {
      opts = spanOptions(L, { allowOdd });
      if (opts.length) issues.push({ level: 'warn', text: `${faceName(e)}：指定（${ruleText(rule)}）では組めないので、ふつうの組み方にしました` });
    }
    if (!opts.length) {
      // 4種で割り切れない：長さは勝手に変えず質問する
      const fixes = hanareFixes(state, edges, i, (t, Lt) => divisible(Lt[e.id]));
      const odd = spanOptions(L, { allowOdd: true });
      const near = nearbyDivisible(L);
      const choices = fixes.map((f) => hanareChoice(edges, f.set));
      const details = fixes.map((f) => {
        const t = clone(state);
        Object.assign(t.hanare, f.set);
        const Lt = faceLengths(t);
        return `${e.id}面 ${fmt(Lt[e.id])}＝${describeCount(spanOptions(Lt[e.id])[0].count)}`;
      });
      if (odd.length) {
        choices.push(`${e.id}面はこのまま（角に${describeCount(Object.fromEntries(odd[0].odd.map((p) => [p, odd[0].odd.filter((x) => x === p).length])))}）`);
        details.push(`${e.id}面 ${fmt(L)}＝${describeCount(odd[0].count)}（角の部材は仮）`);
      }
      questions.push({
        id: `divide-${e.id}`,
        text:
          `${faceName(e)}の足場の長さ ${fmt(L)} は、1,800・1,200・900・600 でちょうど割れません。`
          + `長さは勝手に変えません。どうしますか？`
          + (near.length ? `（近いちょうどの長さ：${near.map(fmt).join('／')}）` : ''),
        choices,
        details,
      });
      issues.push({ level: 'block', text: `${faceName(e)} ${fmt(L)}：ちょうど割れない（確認待ち）` });
      return;
    }
    // 障害物・階段の条件に合う並びを、優先順の組合せから探す
    let chosen = null;
    const needStair = stN > 0;
    for (const o of opts.slice(0, 40)) {
      if (needStair && (o.count[1800] || 0) < stN) continue;
      const seq = arrangeWith(o.count, { main: rule.prefer || 1800, obstacles: obs.map((x) => x.r), stairN: stN });
      if (seq) { chosen = { o, seq }; break; }
    }
    if (!chosen && needStair) {
      // 1800 の多い組合せを探す（長さは変えない）
      const more = spanOptions(L, { prefer: rule.prefer, min: { ...(rule.min || {}), 1800: stN }, allowOdd });
      for (const o of more.slice(0, 40)) {
        const seq = arrangeWith(o.count, { main: rule.prefer || 1800, obstacles: obs.map((x) => x.r), stairN: stN });
        if (seq) { chosen = { o, seq }; break; }
      }
      if (chosen) issues.push({ level: 'info', text: `${faceName(e)}：階段に1,800×${stN}が要るので組み方を変えました` });
    }
    if (!chosen && obs.length) {
      // 障害物を1800でまたげない → 質問
      const k = obs[0].k;
      const ob = state.obstacles[k];
      const fixes = hanareFixes(state, edges, i, (t, Lt) => {
        const g2 = faceGeometry(t, edges);
        const r = obstacleRange(t, g2, ob);
        return spanOptions(Lt[e.id]).slice(0, 20).some((o) => arrangeWith(o.count, { obstacles: [r], stairN: stN }));
      });
      questions.push({
        id: `obstacle-${k}`,
        text: `${faceName(e)}の${ob.name || '障害物'}（${DIR_JA[startDirOf(e)]}の端から${fmt(ob.from)}・幅${fmt(ob.width)}）を、1,800 でまたぐ組み方が見つかりません。どうしますか？`,
        choices: [...fixes.map((f) => hanareChoice(edges, f.set)), `${ob.name || '障害物'}を気にせず描く`],
      });
      issues.push({ level: 'block', text: `${faceName(e)}：${ob.name || '障害物'}を1,800でまたげない（確認待ち）` });
      return;
    }
    if (!chosen && needStair) {
      issues.push({ level: 'block', text: `${faceName(e)}：階段の1,800×${stN}が取れません` });
      questions.push({
        id: 'stair-fit',
        text: `${faceName(e)}に階段（1,800×${stN}）が入りません。別の面にしますか？`,
        choices: edges.filter((x) => x.id !== e.id).slice(0, 3).map((x) => `階段を${x.id}面の中央へ`),
      });
      chosen = { o: opts[0], seq: arrangeWith(opts[0].count, { main: rule.prefer || 1800 }) };
    }
    face.options = opts.slice(0, 5);
    face.count = chosen.o.count;
    face.seq = chosen.seq;
    face.stairN = stN;
    if (needStair) face.stairIndex = stairIndexOf(face.seq, stN, state.stair.pos);
    if (obs.length) issues.push({ level: 'info', text: `${faceName(e)}：${obs.map((x) => x.ob.name || '障害物').join('・')}は1,800でまたぎました（柱を立てない）` });
    if (face.seq.some(isOdd)) {
      const parts = face.seq.filter(isOdd).map((s) => (s === 400 ? '400ブラケット' : `仮${s}（踏板なし）`));
      issues.push({ level: 'warn', text: `${faceName(e)}：角に ${parts.join('・')} を入れました（現場で確認）` });
    }
  });

  const corners = cornerInfo(edges, faces);

  // 確認事項（作図は止めない）
  if (state.hanareAssumed) issues.push({ level: 'info', text: `離れ${fmt(state.hanareAll ?? HANARE_TARGET)}は目安（現場で確認）` });
  for (const e of edges) {
    const h = hanareOf(state, e.id);
    if (h == null) continue;
    if (h % 10 !== 0) issues.push({ level: 'warn', text: `${faceName(e)}の離れ${fmt(h)}：一の位が0ではありません` });
    if (h < 800 || h > 1000) issues.push({ level: 'warn', text: `${faceName(e)}の離れ${fmt(h)}：目安800〜1,000の外（1,100をこえると板2枚）` });
  }
  if (stEdge) {
    const n = floorsOf(state, stEdge.id);
    if (n && ![2, 3].includes(n)) issues.push({ level: 'warn', text: `階段：${n}段用の図形が無いので紫の仮の絵（確認）` });
  }
  if (edges.some((e) => !e.convexEnd)) issues.push({ level: 'info', text: '入隅（へこんだ角）は600をのばして赤の踏板でつないだ' });
  for (const [k, ob] of state.obstacles.entries()) {
    if (!edges.find((e) => e.id === ob.edge)) issues.push({ level: 'warn', text: `${ob.name || '障害物'}：${ob.edge}面がありません` });
    if (state.ignoreObstacles.includes(k)) issues.push({ level: 'warn', text: `${ob.name || '障害物'}は気にせず描いた（柱が当たるかも）` });
  }

  const ready = !issues.some((i) => i.level === 'block') && questions.length === 0;
  return { edges, geom, faces, corners, issues, questions, ready };
}

export function ruleText(rule) {
  const t = [];
  if (rule.prefer) t.push(`${fmt(rule.prefer)}中心`);
  if (rule.min) for (const [s, k] of Object.entries(rule.min)) t.push(`${fmt(s)}を${k}以上`);
  return t.join('・') || 'ふつう';
}

/**
 * 角ごとの情報。角 i ＝ 辺 i の始点。convex（出角）か、両側の端が600か（仕様 §5.2 の踏板の判定）。
 */
export function cornerInfo(edges, faces) {
  const n = edges.length;
  const res = [];
  for (let i = 0; i < n; i++) {
    const prev = faces[edges[(i - 1 + n) % n].id];
    const cur = faces[edges[i].id];
    const a = prev?.seq?.length ? prev.seq[prev.seq.length - 1] : null;
    const b = cur?.seq?.length ? cur.seq[0] : null;
    res.push({ index: i, convex: edges[i].convexStart, both600: a === 600 && b === 600 });
  }
  return res;
}

/** 角600の踏板を描くか（仕様 §5.2）。出角の端の600だけ、折れた先も600のときに描く */
export function cornerBoard(layout, id, i) {
  const f = layout.faces[id];
  const seq = f.seq;
  if (seq[i] !== 600) return true;
  const isStart = i === 0, isEnd = i === seq.length - 1;
  if (!isStart && !isEnd) return true;
  const idx = layout.edges.findIndex((e) => e.id === id);
  const n = layout.edges.length;
  const c = layout.corners[isStart ? idx : (idx + 1) % n];
  if (!c || !c.convex) return true;
  return c.both600;
}

/** 面ごとの説明（チャット・確認用） */
export function faceSummary(layout) {
  return layout.edges.map((e) => {
    const f = layout.faces[e.id];
    return `${faceName(e)} ${fmt(f.length)}：${f.seq.length ? describeSeq(f.seq) : '（未定）'}${f.ext ? '＋入隅600' : ''}`;
  });
}

export { describeSeq };
