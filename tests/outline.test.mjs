// 任意の形（壁の表）・凸字/くの字/台形・読み取りJSON（トレース）のテスト: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  solveWalk, walkToShape, orthogonalize, templateRows, TEMPLATES, validateTrace, compareTrace, traceToState, traceToDraft, shapeToWalk,
} from '../js/outline.js';
import { compute, buildEdges } from '../js/model.js';
import { handle } from '../js/chat.js';
import { renderSVG } from '../js/render.js';
import { countsTotal, postsOf } from '../js/span.js';
import { SAMPLES } from '../js/samples.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const W = (rows) => rows.map(([dir, len, floor = 2]) => ({ dir, len, floor }));
const TOTSU = W([['E', 4800, 1], ['S', 2400, 1], ['E', 3000], ['S', 6000], ['W', 10800], ['N', 6000], ['E', 3000], ['N', 2400, 1]]);

test('凸字：8面・入隅2つ・面の名前は北の出っぱりから右回り', () => {
  const ws = walkToShape(TOTSU);
  assert.equal(ws.ok, true, ws.problems?.join());
  assert.deepEqual(ws.edges.map((e) => e.id + e.dir + e.len), ['AN4800', 'BE2400', 'CN3000', 'DE6000', 'ES10800', 'FW6000', 'GN3000', 'HW2400']);
  assert.equal(ws.edges.filter((e) => !e.convexStart).length, 2);
  // 階：出っぱり（A・B・H）は1階、本体は2階
  assert.deepEqual(ws.faceFloors, { A: 1, B: 1, C: 2, D: 2, E: 2, F: 2, G: 2, H: 1 });
});

test('凸字の作図：割付・入隅600・室外機を1800でまたぐ・階段・SVG', () => {
  const ws = walkToShape(TOTSU);
  const s = traceToState(readJSON('assets/truth-totsu.json')).state;
  assert.deepEqual(s.shape.points, ws.shape.points);
  const l = compute(s);
  assert.equal(l.ready, true, JSON.stringify(l.questions.map((q) => q.text)));
  for (const e of l.edges) assert.equal(countsTotal(l.faces[e.id].count), l.faces[e.id].length, e.id);
  assert.equal(l.faces.A.length, 6600); // 4,800＋900＋900
  assert.equal(l.faces.B.length, 2400); // 出角→入隅：2,400＋900−900
  assert.equal(l.faces.E.length, 12600);
  assert.deepEqual(l.faces.E.seq, Array(7).fill(1800));
  assert.equal(l.edges.filter((e) => l.faces[e.id].ext === 600).length, 2); // 入隅2つ
  // 室外機：D面 北の端から2,000・幅900 → 面の始まりから 2,900〜3,800 に柱が無い、そのスパンは1800
  const seq = l.faces.D.seq;
  const posts = postsOf(seq);
  assert.ok(!posts.some((p) => p > 2850 && p < 3850), seq.join(','));
  const i = posts.findIndex((p, k) => p <= 2900 && posts[k + 1] >= 3800);
  assert.equal(seq[i], 1800);
  // 階段：E面（2階）に 1800×2
  assert.deepEqual(l.faces.E.seq.slice(l.faces.E.stairIndex, l.faces.E.stairIndex + 2), [1800, 1800]);
  const svg = renderSVG(s, l);
  assert.match(svg, /段数（面別）：A1・B1・C2・D2・E2・F2・G2・H1階/);
  assert.match(svg, /入隅2か所/);
  assert.match(svg, /室外機：D面 北端から2,000/);
});

test('12,900 の割付は新しい形でも変わらない（900＋1,800×6＋1,200）', () => {
  const ws = walkToShape(W([['E', 11100], ['S', 7200], ['W', 11100], ['N', 7200]]));
  const s = traceToState({ ...readJSON('assets/truth-daikei.json'), outline: { edges: W([['E', 11100], ['S', 7200], ['W', 11100], ['N', 7200]]) }, stair: null, obstacles: [] }).state;
  assert.ok(ws.ok);
  const l = compute(s);
  assert.deepEqual(l.faces.A.seq, [900, 1800, 1800, 1800, 1800, 1800, 1800, 1200]);
});

test('くの字（ずれ）：8面・入隅2つ・給湯器をまたぐ・面の途中で階が変わる所は高い方', () => {
  const s = traceToState(readJSON('assets/truth-kunoji.json')).state;
  const l = compute(s);
  assert.equal(l.ready, true, JSON.stringify(l.questions.map((q) => q.text)));
  assert.equal(l.edges.length, 8);
  assert.equal(l.edges.filter((e) => !e.convexStart).length, 2);
  assert.deepEqual(s.floors, { A: 2, B: 2, C: 1, D: 1, E: 1, F: 1, G: 2, H: 2 });
  assert.ok(l.issues.some((i) => /給湯器は1,800でまたぎました/.test(i.text)));
  // 1本の壁を2行に分けて階を変える → 面は1つ、階は高い方（軍曹の回答で確定）
  const ws = walkToShape(W([['E', 4800, 1], ['E', 6300, 2], ['S', 8100], ['W', 11100], ['N', 8100]]));
  assert.equal(ws.edges.length, 4);
  assert.equal(ws.faceFloors.A, 2);
  assert.deepEqual(ws.rowFaces.map((r) => r.ids.join() + r.offset), ['A0', 'A4800', 'B0', 'C0', 'D0']);
});

test('台形（斜め1本）：閉じる条件で斜めを解き、外側に直角でまわす。描く前に聞く', () => {
  const sol = solveWalk(W([['E', 9000], ['SE', 7800], ['W', 12000], ['N', 7200]]));
  assert.equal(sol.ok, true, sol.problems.join());
  assert.deepEqual(sol.diag[1], [3000, 7200]);
  assert.equal(sol.warnings.length, 0); // 3000・7200・7800 は合う
  const bad = solveWalk(W([['E', 9000], ['SE', 8000], ['W', 12000], ['N', 7200]]));
  assert.match(bad.warnings[0], /合いません/);
  const o = orthogonalize(sol.points);
  assert.deepEqual(o.points, [[0, 0], [9000, 0], [12000, 0], [12000, 7200], [0, 7200]]);
  const s = traceToState(readJSON('assets/truth-daikei.json')).state;
  const l = compute(s);
  const q = l.questions.find((x) => x.id === 'diag');
  assert.ok(q, '斜めの質問が出る');
  assert.match(q.text, /仮・要確認/);
  const r = handle(s, q.choices[0]);
  assert.equal(r.changed, true);
  const l2 = compute(r.state);
  assert.equal(l2.ready, true, JSON.stringify(l2.questions.map((x) => x.text)));
  assert.ok(l2.issues.some((i) => /斜めの壁 7,800：外側に直角でまわした（仮）/.test(i.text)));
  const svg = renderSVG(r.state, l2);
  assert.match(svg, /斜めの壁 7,800/);
  assert.match(svg, /斜めの壁は外側に直角でまわした（仮）/);
});

test('壁の表：空欄1つは計算、閉じない・反時計回り・交差は理由を返す', () => {
  const s1 = solveWalk(W([['E', 9000], ['S', 7200], ['W', null], ['N', 7200]]));
  assert.equal(s1.ok, true);
  assert.deepEqual(s1.computed, { 2: 9000 });
  const s2 = solveWalk(W([['E', 9000], ['S', null], ['W', null], ['N', 7200]]));
  assert.deepEqual(s2.computed, { 1: 7200, 2: 9000 });
  const s3 = solveWalk(W([['E', 9000], ['S', 7200], ['W', 8000], ['N', 7200]]));
  assert.equal(s3.ok, false);
  assert.match(s3.problems[0], /東西で 1,000 ずれ/);
  assert.equal(solveWalk(W([['S', 7200], ['E', 9000], ['N', 7200], ['W', 9000]])).ok, false); // 反時計回り
  assert.match(solveWalk(W([['E', 4000], ['S', 4000], ['W', 2000], ['N', 6000], ['E', 2000], ['S', 4000], ['W', 4000], ['N', 2000]])).problems.join(), /交差|時計回り/);
  // ひな形は全部、ひな形の長さで閉じる
  for (const k of Object.keys(TEMPLATES)) {
    const rows = templateRows(k);
    assert.ok(rows.every((r) => r.len == null), k);
    assert.equal(walkToShape(rows.map((r) => ({ ...r, len: r.nominal }))).ok, true, k);
  }
  // 四角・L字の状態 → 壁の表 → 同じ形
  const L = { type: 'L', W: 11100, D: 8100, cut: 'SW', cutW: 4820, cutD: 3600 };
  const back = walkToShape(shapeToWalk(L));
  assert.deepEqual(back.edges.map((e) => e.len), buildEdges(L).map((e) => e.len));
});

test('読み取りJSON（トレース）：スキーマ・正解との比較・見本の埋め込み', () => {
  for (const k of ['totsu', 'kunoji', 'daikei']) {
    const truth = readJSON(`assets/truth-${k}.json`);
    const read = readJSON(`assets/trace-${k}.json`);
    assert.deepEqual(validateTrace(truth), [], `truth-${k}`);
    assert.deepEqual(validateTrace(read), [], `trace-${k}`);
    assert.equal(read.reader.kind === 'claude-cli' || read.reader.kind === 'codex-cli', true);
    const c = compareTrace(read, truth);
    const saved = readJSON(`assets/trace-${k}.check.json`);
    assert.equal(c.ok, saved.ok, `${k}: 保存した比較結果と同じ`);
    assert.deepEqual(c.diffs, saved.diffs);
    const smp = SAMPLES.find((x) => x.key === k);
    assert.deepEqual(smp.trace, read, `${k}: 画面の見本は読み取り結果そのまま`);
    assert.ok(traceToState(read).state, `${k}: 読み取りから形が決まる`);
  }
  // 比較：長さのずれ・辺の数のずれは書き出す（黙って直さない）
  const truth = readJSON('assets/truth-totsu.json');
  const wrong = JSON.parse(JSON.stringify(truth));
  wrong.outline.edges[3].len = 6600;
  const c = compareTrace(wrong, truth);
  assert.equal(c.ok, false);
  assert.match(c.diffs.join(), /読み取り 6600・正解 6000/);
  const fewer = JSON.parse(JSON.stringify(truth));
  fewer.outline.edges.splice(1, 2);
  assert.match(compareTrace(fewer, truth).diffs.join(), /辺の数がちがいます/);
  // スキーマ違反
  assert.ok(validateTrace({ schema: 'x' }).length > 0);
  const badDir = JSON.parse(JSON.stringify(truth));
  badDir.outline.edges[0].dir = 'UP';
  assert.match(validateTrace(badDir).join(), /dir が不正/);
  // 読めない長さは null のまま下書きへ（勝手に埋めない）
  const unread = JSON.parse(JSON.stringify(truth));
  unread.outline.edges[4].len = null;
  unread.outline.edges[4].status = 'unreadable';
  const d = traceToDraft(unread);
  assert.equal(d.walk[4].len, null);
  assert.equal(walkToShape(d.walk).solve.computed[4], 10800); // 計算はできる（画面でボタンを押して確定）
});
