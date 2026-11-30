// 建物の形（四角・L字・多角形）、入隅、面ごとの階、障害物またぎのテスト: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, compute, buildEdges, faceLengths, shapeProblem } from '../js/model.js';
import { handle } from '../js/chat.js';
import { renderSVG } from '../js/render.js';
import { postsOf, countsTotal } from '../js/span.js';
import { sampleState } from '../js/sample.js';

const L = (cut) => ({ type: 'L', W: 11100, D: 8100, cut, cutW: 4820, cutD: 3600 });

test('四角：A=北 B=東 C=南 D=西、全部出角', () => {
  const e = buildEdges({ type: 'rect', W: 9000, D: 7200 });
  assert.deepEqual(e.map((x) => x.id + x.dir + x.len), ['AN9000', 'BE7200', 'CS9000', 'DW7200']);
  assert.ok(e.every((x) => x.convexStart && x.convexEnd));
});

test('L字：4つの欠け方どれでも6面・入隅1つ・形が閉じる', () => {
  for (const cut of ['SW', 'SE', 'NW', 'NE']) {
    const e = buildEdges(L(cut));
    assert.equal(e.length, 6, cut);
    assert.equal(e.filter((x) => !x.convexStart).length, 1, cut);
    assert.equal(shapeProblem(L(cut)), null);
    assert.equal(e[0].dir, 'N');
    // 北向きの長さの合計＝南向きの長さの合計、東＝西
    const sum = (d) => e.filter((x) => x.dir === d).reduce((a, x) => a + x.len, 0);
    assert.equal(sum('N'), sum('S'), cut);
    assert.equal(sum('E'), sum('W'), cut);
  }
  // 欠けが大きすぎる・寸法なしは形にならない
  assert.ok(shapeProblem({ type: 'L', W: 5000, D: 5000, cut: 'SW', cutW: 6000, cutD: 1000 }));
  assert.deepEqual(buildEdges({ type: 'rect', W: null, D: 7000 }), []);
});

test('足場の面の長さ：出角は離れを足し、入隅は離れを引く', () => {
  const s = newState();
  s.shape = L('SW');
  s.hanareAll = 900;
  const len = faceLengths(s);
  // A 11,100+900+900 / C 6,280+900+900 / D 3,600+900−900 / E 4,820−900+900
  assert.deepEqual(len, { A: 12900, B: 9900, C: 8080, D: 3600, E: 4820, F: 6300 });
});

test('見本のL字：12,900 は 900+1800×6+1200、入隅は600のばす、配管は1800でまたぐ', () => {
  const { state: s0 } = sampleState();
  const s = handle(s0, 'D面の離れ920').state;
  const l = compute(s);
  assert.equal(l.ready, true, JSON.stringify(l.questions));
  assert.deepEqual(l.faces.A.seq, [900, 1800, 1800, 1800, 1800, 1800, 1800, 1200]);
  for (const e of l.edges) assert.equal(countsTotal(l.faces[e.id].count), l.faces[e.id].length, e.id);
  // 入隅：D面（入隅で終わる）を600のばす
  assert.equal(l.faces.D.ext, 600);
  assert.equal(l.edges.filter((e) => l.faces[e.id].ext).length, 1);
  // 配管：B面 北の端から3,000・幅800 → 面の始まりから 900+3000=3,900〜4,700 に柱が無く、そこは1800
  const seq = l.faces.B.seq;
  const posts = postsOf(seq);
  assert.ok(!posts.some((p) => p > 3900 - 50 && p < 4700 + 50), seq.join(','));
  const i = posts.findIndex((p, k) => p <= 3900 && posts[k + 1] >= 4700);
  assert.equal(seq[i], 1800);
  // 標準の並び（900 が北の端）だと 4,500 に柱が立つので、並べ替えている
  assert.notEqual(seq[0], 900);
  // 階段（C面・2階）は 1800×2
  const c = l.faces.C;
  assert.deepEqual(c.seq.slice(c.stairIndex, c.stairIndex + 2), [1800, 1800]);
  const svg = renderSVG(s, l);
  assert.match(svg, /E 1階/);
  assert.match(svg, /A 2階/);
  assert.match(svg, /入隅1か所/);
});

test('障害物が1800でまたげないときは質問。「気にせず描く」で進める', () => {
  const s = newState();
  s.shape = { type: 'rect', W: 9000, D: 7200 };
  s.hanareAll = 900;
  s.floors = { A: 2, B: 2, C: 2, D: 2 };
  s.stair = { edge: 'A', pos: 'center' };
  s.obstacles = [{ edge: 'C', from: 2000, width: 2500, name: 'エコキュート' }]; // 1800 より広い
  const l = compute(s);
  const q = l.questions.find((x) => x.id === 'obstacle-0');
  assert.ok(q, JSON.stringify(l.questions));
  assert.match(q.text, /1,800 でまたぐ組み方が見つかりません/);
  const choice = q.choices.find((c) => /気にせず/.test(c));
  const r = handle(s, choice);
  assert.equal(r.changed, true);
  const l2 = compute(r.state);
  assert.equal(l2.ready, true);
  assert.ok(l2.issues.some((i) => /気にせず/.test(i.text)));
});

test('頂点を並べた多角形（ジョグのある形）も描ける', () => {
  const s = newState();
  // 北の壁の途中が1,800下がる形（凹み1つ・8頂点）
  s.shape = { type: 'poly', points: [[0, 0], [3600, 0], [3600, 1800], [7200, 1800], [7200, 0], [10800, 0], [10800, 7200], [0, 7200]] };
  assert.equal(shapeProblem(s.shape), null);
  const e = buildEdges(s.shape);
  assert.equal(e.length, 8);
  assert.equal(e.filter((x) => !x.convexStart).length, 2);
  s.hanareAll = 900;
  s.floors = Object.fromEntries(e.map((x) => [x.id, 2]));
  s.stair = { edge: e.find((x) => x.dir === 'S').id, pos: 'center' };
  const l = compute(s);
  assert.equal(l.ready, true, JSON.stringify(l.questions.map((q) => q.text)));
  const svg = renderSVG(s, l);
  assert.match(svg, /<polygon/);
  // 反時計回りは受け付けない
  assert.ok(shapeProblem({ type: 'poly', points: [[0, 0], [0, 100], [100, 100], [100, 0]] }));
});

test('面ごとに階が無いと聞く。「2階」で足りない面に入る', () => {
  const s = newState();
  s.shape = L('SW');
  s.hanare = { D: 920 };
  s.hanareAll = 900;
  s.floors = { A: 2, B: 2 };
  s.stair = { edge: 'A', pos: 'center' };
  const q = compute(s).questions.find((x) => x.id === 'floors');
  assert.match(q.text, /C・D・E・F面/);
  const r = handle(s, '1階');
  assert.deepEqual(r.state.floors, { A: 2, B: 2, C: 1, D: 1, E: 1, F: 1 });
});
