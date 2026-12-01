// 建物の外形を「辺を時計回りに、向きと長さで」入れる仕組み（任意の形）と、
// 写真の読み取り結果（トレースJSON）の検査・変換・正解との比較。
// 画面にもテストにも使う純粋な関数だけ（DOM を使わない）。
import { buildEdges, shapePoints, shapeProblem, DIR_JA, newState } from './model.js';

// 辺の進む向き（上から見て、北が上）。斜めは符号だけ（長さは閉じる条件から決める）
export const DIRS = ['E', 'S', 'W', 'N', 'SE', 'SW', 'NW', 'NE'];
export const DV = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1], SE: [1, 1], SW: [-1, 1], NW: [-1, -1], NE: [1, -1] };
export const DIR_LABEL = {
  E: '→ 東', S: '↓ 南', W: '← 西', N: '↑ 北',
  SE: '↘ 南東 斜め', SW: '↙ 南西 斜め', NW: '↖ 北西 斜め', NE: '↗ 北東 斜め',
};
export const DIR8_JA = { ...DIR_JA, SE: '南東', SW: '南西', NW: '北西', NE: '北東' };
export const isDiag = (d) => d && d.length === 2;
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** 形のひな形（長さは空。nominal は形の見本の図だけに使う。勝手に寸法にはしない） */
export const TEMPLATES = {
  rect: { name: '四角', icon: '▭', rows: [['E', 9000], ['S', 7200], ['W', 9000], ['N', 7200]] },
  L: { name: 'L字', icon: '┓', rows: [['E', 9000], ['S', 4000], ['W', 3600], ['S', 3000], ['W', 5400], ['N', 7000]] },
  totsu: { name: '凸字', icon: '凸', rows: [['E', 4800], ['S', 2400], ['E', 3000], ['S', 6000], ['W', 10800], ['N', 6000], ['E', 3000], ['N', 2400]] },
  kunoji: { name: 'くの字（ずれ）', icon: '⌐', rows: [['E', 6300], ['S', 2700], ['E', 4200], ['S', 4800], ['W', 6300], ['N', 2700], ['W', 4200], ['N', 4800]] },
  ko: { name: 'コの字', icon: '⊓', rows: [['E', 10800], ['S', 7200], ['W', 3600], ['N', 3600], ['W', 3600], ['S', 3600], ['W', 3600], ['N', 7200]] },
  daikei: { name: '台形（斜め）', icon: '⏢', rows: [['E', 9000], ['SE', 7800], ['W', 12000], ['N', 7200]] },
};
export function templateRows(key) {
  const t = TEMPLATES[key];
  return t ? t.rows.map(([dir, nominal]) => ({ dir, len: null, floor: null, nominal, status: 'manual' })) : [];
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

/**
 * 辺の列（時計回り）を解いて頂点にする。
 * 分からない長さ（空欄）は、形が閉じる条件から1つ（東西と南北で1つずつなら2つ）まで計算する。
 * 斜めの辺は1本まで（東西・南北の成分を閉じる条件から決め、書いてある長さと比べる）。
 * opts.nominal=true なら空欄に nominal（ひな形の長さ）を使う（見本の図用）
 * 戻り値 {ok, points, computed:{行:長さ}, diag:{行:[dx,dy]}, gap:[dx,dy], problems:[文], warnings:[文]}
 */
export function solveWalk(walk, opts = {}) {
  const problems = [];
  const warnings = [];
  const computed = {};
  const diag = {};
  if (!Array.isArray(walk) || walk.length < 3) return { ok: false, problems: ['辺が足りません（3本以上）'], warnings, computed, diag };
  let rx = 0, ry = 0;
  const unk = [];
  walk.forEach((r, i) => {
    const v = DV[r.dir];
    if (!v) { problems.push(`${i + 1}番目の辺の向きが分かりません`); return; }
    const len = num(r.len) ?? (opts.nominal ? num(r.nominal) : null);
    if (isDiag(r.dir) || len == null) unk.push({ i, v, len, diagonal: isDiag(r.dir) });
    else { rx += v[0] * len; ry += v[1] * len; }
  });
  if (problems.length) return { ok: false, problems, warnings, computed, diag };
  const R = [-rx, -ry]; // 分からない辺で埋める残り
  const vec = {}; // 行 → [dx,dy]
  const fail = (t) => ({ ok: false, problems: [t], warnings, computed, diag, gap: R });
  const sgnOk = (a, b) => (b === 0 ? a === 0 : Math.sign(a) === Math.sign(b));
  if (!unk.length) {
    if (R[0] !== 0 || R[1] !== 0) return fail(gapText(R));
  } else if (unk.length === 1) {
    const u = unk[0];
    if (u.diagonal) {
      if (!(sgnOk(R[0], u.v[0]) && sgnOk(R[1], u.v[1]))) return fail(`斜めの辺（${u.i + 1}番目）の向きと、ほかの辺の長さが合いません。${gapText(R)}`);
      vec[u.i] = R;
      diag[u.i] = R;
      const l = Math.hypot(R[0], R[1]);
      if (u.len != null && Math.abs(l - u.len) > Math.max(30, u.len * 0.005)) {
        warnings.push(`斜めの辺（${u.i + 1}番目）：書いてある長さ ${u.len.toLocaleString('en-US')} と、ほかの辺から計算した長さ ${Math.round(l).toLocaleString('en-US')} が合いません`);
      }
    } else {
      const along = u.v[0] !== 0 ? R[0] * u.v[0] : R[1] * u.v[1];
      const across = u.v[0] !== 0 ? R[1] : R[0];
      if (across !== 0 || along <= 0) return fail(`${u.i + 1}番目の辺の長さを計算できません。${gapText(R)}`);
      vec[u.i] = [u.v[0] * along, u.v[1] * along];
      computed[u.i] = along;
    }
  } else if (unk.length === 2 && unk.every((u) => !u.diagonal) && (unk[0].v[0] === 0) !== (unk[1].v[0] === 0)) {
    for (const u of unk) {
      const along = u.v[0] !== 0 ? R[0] * u.v[0] : R[1] * u.v[1];
      if (along <= 0) return fail(`${u.i + 1}番目の辺の長さを計算できません。${gapText(R)}`);
      vec[u.i] = [u.v[0] * along, u.v[1] * along];
      computed[u.i] = along;
    }
  } else {
    const nDiag = unk.filter((u) => u.diagonal).length;
    return fail(nDiag > 1 ? '斜めの辺が2本以上あると、形を決められません（試作の制限）' : `長さの分からない辺が ${unk.length} 本あります（${unk.map((u) => u.i + 1).join('・')}番目）。長さを入れてください`);
  }
  // 頂点
  let x = 0, y = 0;
  const pts = [];
  walk.forEach((r, i) => {
    pts.push([x, y]);
    const v = vec[i] || [DV[r.dir][0] * (num(r.len) ?? num(r.nominal)), DV[r.dir][1] * (num(r.len) ?? num(r.nominal))];
    x += v[0]; y += v[1];
  });
  const mx = Math.min(...pts.map((p) => p[0])), my = Math.min(...pts.map((p) => p[1]));
  const points = pts.map((p) => [p[0] - mx, p[1] - my]);
  // 向き（時計回り）・交差
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area <= 0) return { ok: false, problems: ['時計回り（右回り）になっていません。北西の角から東へ向かって、右回りに入れてください'], warnings, computed, diag, points };
  if (selfIntersects(points)) return { ok: false, problems: ['線が交差しています。向きと長さを確かめてください'], warnings, computed, diag, points };
  return { ok: true, points, computed, diag, problems, warnings };
}

function gapText(R) {
  const t = [];
  if (R[0]) t.push(`東西で ${Math.abs(R[0]).toLocaleString('en-US')} ずれ`);
  if (R[1]) t.push(`南北で ${Math.abs(R[1]).toLocaleString('en-US')} ずれ`);
  return `形が閉じません（${t.join('・')}）`;
}

function segX(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
function selfIntersects(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segX(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

/**
 * 斜めの辺を「外側で直角にまわす」（仮）。斜めの辺の両端をつなぐ直角の角を、建物の外側に取る。
 * 戻り値 {points, segs:[{row, p0, p1, virtual}]}
 */
export function orthogonalize(points, diagRows = {}) {
  const out = [];
  const segs = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[i], p1 = points[(i + 1) % n];
    out.push(p0);
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
    if (dx !== 0 && dy !== 0) {
      // 時計回り（y は南向き）では、進む向きの左が外側。東西を先にする角が外側なのは dx*dy>0 のとき
      const c = dx * dy > 0 ? [p1[0], p0[1]] : [p0[0], p1[1]];
      out.push(c);
      segs.push({ row: i, p0, p1: c, virtual: true }, { row: i, p0: c, p1, virtual: true });
    } else segs.push({ row: i, p0, p1, virtual: false });
  }
  return { points: out, segs };
}

const onSeg = (p, a, b) => {
  if (a[0] === b[0]) return p[0] === a[0] && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
  if (a[1] === b[1]) return p[1] === a[1] && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]);
  return false;
};

/**
 * 辺の列 → 作図用の形（state.shape）と、行ごとの面の対応。
 * 戻り値 {ok, shape, rowFaces:[{ids:[面], offset}], faceFloors:{面:階}, solve}
 */
export function walkToShape(walk) {
  const sol = solveWalk(walk);
  if (!sol.ok) return { ok: false, solve: sol, problems: sol.problems };
  const hasDiag = Object.keys(sol.diag).length > 0;
  const { points, segs } = orthogonalize(sol.points);
  const shape = {
    type: 'poly',
    points,
    walk: walk.map((r) => ({ dir: r.dir, len: num(r.len) ?? sol.computed[walk.indexOf(r)] ?? null, floor: r.floor ?? null })),
  };
  if (hasDiag) {
    shape.original = sol.points;
    shape.virtual = segs.filter((s) => s.virtual).map((s) => [s.p0, s.p1]);
    shape.diag = Object.entries(sol.diag).map(([i, v]) => ({ row: Number(i), from: sol.points[Number(i)], to: sol.points[(Number(i) + 1) % sol.points.length], len: Math.round(Math.hypot(v[0], v[1])) }));
  }
  const prob = shapeProblem(shape);
  if (prob) return { ok: false, solve: sol, problems: [prob] };
  const edges = buildEdges(shape);
  const rowFaces = walk.map(() => ({ ids: [], offset: 0 }));
  for (const s of segs) {
    const e = edges.find((x) => onSeg(s.p0, x.p0, x.p1) && onSeg(s.p1, x.p0, x.p1));
    if (!e) continue;
    const rf = rowFaces[s.row];
    if (!rf.ids.length) rf.offset = Math.abs(s.p0[0] - e.p0[0]) + Math.abs(s.p0[1] - e.p0[1]);
    if (!rf.ids.includes(e.id)) rf.ids.push(e.id);
  }
  // 面の階：その面に入る行の階の最大（面の途中で階が変わるときは高い方。軍曹の回答で確定）。1つでも空なら空（聞く）
  const faceFloors = {};
  for (const e of edges) {
    const fl = walk.map((r, i) => (rowFaces[i].ids.includes(e.id) ? r.floor ?? null : undefined)).filter((v) => v !== undefined);
    faceFloors[e.id] = fl.length && fl.every((v) => v) ? Math.max(...fl) : null;
  }
  return { ok: true, shape, edges, rowFaces, faceFloors, solve: sol, problems: [] };
}

/** 今の形（四角・L字・多角形）→ 辺の列。shape.walk があればそれを使う */
export function shapeToWalk(shape, floors = {}) {
  if (shape && Array.isArray(shape.walk) && shape.walk.length) return shape.walk.map((r) => ({ ...r }));
  const edges = buildEdges(shape);
  if (!edges.length) {
    const pts = shapePoints(shape);
    if (!pts) return [];
  }
  return edges.map((e) => ({ dir: e.travel, len: e.len, floor: floors[e.id] ?? null, status: 'manual' }));
}

// ---------------------------------------------------------------------------
// 読み取り結果（トレースJSON）
// ---------------------------------------------------------------------------
export const TRACE_SCHEMA = 'scaffold-memo-trace/1';
const STATUSES = ['read', 'unclear', 'unreadable', 'computed', 'assumed', 'manual'];

/** トレースJSONの形を検査する。問題の一覧（空なら OK） */
export function validateTrace(t) {
  const err = [];
  const isBox = (b) => b == null || (Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number'));
  if (!t || typeof t !== 'object') return ['オブジェクトではありません'];
  if (t.schema !== TRACE_SCHEMA) err.push(`schema が ${TRACE_SCHEMA} ではありません`);
  if (!t.image || typeof t.image.path !== 'string') err.push('image.path がありません');
  if (!t.reader || typeof t.reader.kind !== 'string') err.push('reader.kind がありません');
  const ol = t.outline;
  if (!ol || !Array.isArray(ol.edges)) err.push('outline.edges がありません');
  else {
    if (ol.edges.length < 3) err.push('outline.edges が3本未満');
    ol.edges.forEach((e, i) => {
      if (!DIRS.includes(e.dir)) err.push(`edges[${i}].dir が不正: ${e.dir}`);
      if (!(e.len == null || (Number.isInteger(e.len) && e.len > 0))) err.push(`edges[${i}].len が不正: ${e.len}`);
      if (e.floor != null && ![1, 2, 3].includes(e.floor)) err.push(`edges[${i}].floor が不正: ${e.floor}`);
      if (e.status && !STATUSES.includes(e.status)) err.push(`edges[${i}].status が不正: ${e.status}`);
      if (!isBox(e.box)) err.push(`edges[${i}].box が不正`);
    });
    if (ol.points_px != null && (!Array.isArray(ol.points_px) || ol.points_px.length !== ol.edges.length || !ol.points_px.every((p) => Array.isArray(p) && p.length === 2))) {
      err.push('outline.points_px の数が edges と合いません');
    }
  }
  if (t.hanare != null && !(t.hanare.value == null || (Number.isInteger(t.hanare.value) && t.hanare.value > 0))) err.push('hanare.value が不正');
  for (const [i, o] of (t.obstacles || []).entries()) {
    if (!Number.isInteger(o.edge) || !ol || o.edge < 0 || o.edge >= (ol.edges || []).length) err.push(`obstacles[${i}].edge が不正`);
    if (!(o.from == null || (Number.isInteger(o.from) && o.from >= 0))) err.push(`obstacles[${i}].from が不正`);
    if (!(o.width == null || (Number.isInteger(o.width) && o.width > 0))) err.push(`obstacles[${i}].width が不正`);
    if (o.fromSide != null && !['N', 'E', 'S', 'W'].includes(o.fromSide)) err.push(`obstacles[${i}].fromSide が不正`);
  }
  if (t.stair != null) {
    if (!Number.isInteger(t.stair.edge) || !ol || t.stair.edge < 0 || t.stair.edge >= (ol.edges || []).length) err.push('stair.edge が不正');
    if (t.stair.pos != null && !['center', 'start', 'end', 'N', 'E', 'S', 'W'].includes(t.stair.pos)) err.push('stair.pos が不正');
  }
  if (t.questions != null && !(Array.isArray(t.questions) && t.questions.every((q) => typeof q === 'string'))) err.push('questions は文字の配列');
  return err;
}

/** 同じ向きに続く辺を1本にまとめた (dir,len,floor,src) の列 */
function mergedRows(edges) {
  const rows = edges.map((e, i) => ({ dir: e.dir, len: e.len ?? null, floor: e.floor ?? null, src: [i] }));
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.dir === r.dir) {
      last.len = last.len != null && r.len != null ? last.len + r.len : null;
      last.floor = Math.max(last.floor || 0, r.floor || 0) || null;
      last.src.push(...r.src);
    } else out.push({ ...r, src: [...r.src] });
  }
  if (out.length > 1 && out[0].dir === out[out.length - 1].dir) {
    const f = out.shift();
    const l = out[out.length - 1];
    l.len = l.len != null && f.len != null ? l.len + f.len : null;
    l.floor = Math.max(l.floor || 0, f.floor || 0) || null;
    l.src.push(...f.src);
  }
  return out;
}

/** 障害物の「◯の端から」→ 辺の始点からの距離 */
export function obstacleFromStart(dir, len, o) {
  if (o.from == null || !o.fromSide) return null;
  if (o.fromSide === OPP[dir]) return o.from;
  if (o.fromSide === dir && len && o.width && o.from + o.width <= len) return len - o.from - o.width;
  return null;
}

/**
 * 読み取り（read）と正解（truth）を比べる。同じ形かを、辺の列を回して一番合う所で比べる。
 * 戻り値 {ok, diffs:[文], matched:{edges, floors, obstacles, stair, hanare}}
 */
export function compareTrace(read, truth) {
  const diffs = [];
  const a = mergedRows(read.outline.edges);
  const b = mergedRows(truth.outline.edges);
  const matched = { edges: false, floors: false, obstacles: false, stair: false, hanare: false };
  let rot = -1;
  if (a.length === b.length) {
    let best = -1, bestScore = -1;
    for (let r = 0; r < a.length; r++) {
      let sc = 0;
      for (let i = 0; i < b.length; i++) if (a[(i + r) % a.length].dir === b[i].dir) sc++;
      if (sc > bestScore) { bestScore = sc; best = r; }
    }
    rot = best;
    if (bestScore < b.length) diffs.push(`辺の向きが ${b.length - bestScore} か所ちがいます`);
  } else {
    diffs.push(`辺の数がちがいます（読み取り ${a.length}・正解 ${b.length}）`);
  }
  const map = (i) => (rot >= 0 ? a[(i + rot) % a.length] : null);
  if (rot >= 0) {
    let lenOk = true, flOk = true;
    b.forEach((t, i) => {
      const r = map(i);
      if (r.len !== t.len) { lenOk = false; diffs.push(`${i + 1}番目の辺（${DIR8_JA[t.dir]}へ）の長さ：読み取り ${r.len ?? '？'}・正解 ${t.len}`); }
      if (r.floor !== t.floor) { flOk = false; diffs.push(`${i + 1}番目の辺（${DIR8_JA[t.dir]}へ）の階：読み取り ${r.floor ?? '？'}・正解 ${t.floor}`); }
    });
    matched.edges = lenOk && !diffs.some((d) => /向き/.test(d));
    matched.floors = flOk;
  }
  // 元の行 → まとめた行の番号
  const idxOf = (rows, k) => rows.findIndex((r) => r.src.includes(k));
  const placeOf = (t, rows, o) => {
    const mi = idxOf(rows, o.edge);
    if (mi < 0) return null;
    const row = rows[mi];
    const e = t.outline.edges[o.edge];
    const before = row.src.slice(0, row.src.indexOf(o.edge)).reduce((s, k) => s + (t.outline.edges[k].len || 0), 0);
    const f = obstacleFromStart(e.dir, e.len, o);
    return { mi, from: f == null ? null : before + f, width: o.width ?? null, name: o.name || '' };
  };
  const tObs = (truth.obstacles || []).map((o) => placeOf(truth, b, o));
  const rObs = (read.obstacles || []).map((o) => placeOf(read, a, o));
  let obOk = tObs.length === rObs.length;
  if (!obOk) diffs.push(`よけたい物の数：読み取り ${rObs.length}・正解 ${tObs.length}`);
  for (const t of tObs) {
    const want = rot >= 0 ? (t.mi + rot) % a.length : -1;
    const r = rObs.find((x) => x && x.mi === want);
    if (!r) { obOk = false; diffs.push(`よけたい物「${t.name}」が正解と同じ辺にありません`); continue; }
    if (r.from !== t.from || r.width !== t.width) { obOk = false; diffs.push(`よけたい物「${t.name}」：読み取り 端から${r.from ?? '？'}・幅${r.width ?? '？'}／正解 端から${t.from}・幅${t.width}`); }
  }
  matched.obstacles = obOk;
  if (truth.stair) {
    const want = rot >= 0 ? (idxOf(b, truth.stair.edge) + rot) % a.length : -1;
    const got = read.stair ? idxOf(a, read.stair.edge) : -2;
    matched.stair = got === want && normPos(read.stair, read) === normPos(truth.stair, truth);
    if (!matched.stair) diffs.push(`階段の場所：読み取りと正解がちがいます（読み取り ${read.stair ? `${read.stair.edge + 1}番目の辺・${read.stair.pos}` : 'なし'}）`);
  } else matched.stair = !read.stair;
  const hv = (t) => (t.hanare ? t.hanare.value ?? null : null);
  matched.hanare = hv(read) === hv(truth);
  if (!matched.hanare) diffs.push(`離れ：読み取り ${hv(read) ?? '？'}・正解 ${hv(truth) ?? '？'}`);
  // 邸名は図面の形に関係しないので、合否には入れず「参考」として出す
  const notes = [];
  const sn = (t) => (t.siteName && t.siteName.value) || null;
  if (sn(read) !== sn(truth)) notes.push(`邸名：読み取り ${sn(read) ?? '（なし）'}・正解 ${sn(truth) ?? '（なし）'}`);
  return { ok: diffs.length === 0, diffs, notes, matched };
}
function normPos(st, t) {
  const p = st.pos || 'center';
  if (['center', 'start', 'end'].includes(p)) return p;
  const d = t.outline.edges[st.edge]?.dir;
  if (p === OPP[d]) return 'start';
  if (p === d) return 'end';
  return p;
}

/**
 * トレースJSON → ② 確かめる画面の下書き。
 * 戻り値 {siteName, walk:[{dir,len,floor,status,box,text}], hanare, hanareAssumed, obstacles:[{row, from, width, name, status}], stair:{row,pos}|null, questions:[文], status:{key:status}}
 */
export function traceToDraft(t) {
  const walk = t.outline.edges.map((e) => ({
    dir: e.dir, len: e.len ?? null, floor: e.floor ?? null, status: e.status || (e.len == null ? 'unreadable' : 'read'), box: e.box || null, text: e.text || '', note: e.note || '',
  }));
  const questions = [...(t.questions || [])];
  const obstacles = (t.obstacles || []).map((o) => {
    const e = t.outline.edges[o.edge];
    let from = obstacleFromStart(e.dir, e.len, o);
    if (from == null) questions.push(`よけたい物「${o.name || '？'}」の位置（どの端から何mmか）が分かりません`);
    return { row: o.edge, from, width: o.width ?? null, name: o.name || '障害物', status: o.status || 'read' };
  });
  let stair = null;
  if (t.stair) {
    const e = t.outline.edges[t.stair.edge];
    let pos = t.stair.pos;
    if (['N', 'E', 'S', 'W'].includes(pos)) pos = pos === OPP[e.dir] ? 'start' : pos === e.dir ? 'end' : null;
    if (pos) stair = { row: t.stair.edge, pos };
    else questions.push(`階段は${t.stair.edge + 1}番目の壁のどこに付けますか？`);
  }
  const h = t.hanare || {};
  return {
    siteName: t.siteName?.value || '',
    walk,
    hanare: h.value ?? null,
    hanareAssumed: !!h.approx,
    obstacles,
    stair,
    questions,
    status: { siteName: t.siteName?.value ? t.siteName.status : t.siteName ? 'unreadable' : undefined, hanare: h.value == null ? 'unreadable' : h.approx ? 'assumed' : 'read', stair: t.stair?.status, obstacle: t.obstacles?.[0]?.status },
  };
}

/**
 * トレースJSON → 作図の状態（見本の図・テスト用。画面の ② と同じ変換）。
 * 戻り値 {state, ws, draft}（形が決まらなければ state は null）
 */
export function traceToState(t) {
  const d = traceToDraft(t);
  const ws = walkToShape(d.walk);
  if (!ws.ok) return { state: null, ws, draft: d };
  const s = newState();
  s.source = 'sample';
  s.siteName = d.siteName;
  s.shape = ws.shape;
  for (const [k, v] of Object.entries(ws.faceFloors)) if (v) s.floors[k] = v;
  s.hanareAll = d.hanare;
  s.hanareAssumed = d.hanare != null && d.hanareAssumed;
  for (const o of d.obstacles) {
    const rf = ws.rowFaces[o.row];
    if (rf && rf.ids[0] && o.from != null && o.width) s.obstacles.push({ edge: rf.ids[0], from: o.from + rf.offset, width: o.width, name: o.name });
  }
  if (d.stair) {
    const rf = ws.rowFaces[d.stair.row];
    if (rf && rf.ids[0]) s.stair = { edge: rf.ids[0], pos: d.stair.pos, flip: false };
  }
  return { state: s, ws, draft: d };
}
