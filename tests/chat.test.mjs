// チャット（ルールベース）のテスト: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, handle, normalize } from '../js/chat.js';
import { newState, compute, buildEdges } from '../js/model.js';
import { renderSVG } from '../js/render.js';
import { countsTotal } from '../js/span.js';
import { sampleState } from '../js/sample.js';

// 四角の家：A=北 B=東 C=南 D=西
function baseState() {
  const s = newState();
  s.siteName = '試作 花巻様邸';
  s.shape = { type: 'rect', W: 9000, D: 7280 };
  s.hanare = { A: 860, B: 900, C: 860, D: 900 };
  s.floors = { A: 2, B: 2, C: 2, D: 2 };
  s.stair = { edge: 'C', pos: 'center', flip: false };
  return s;
}

test('normalize：全角数字・カンマ・全角英字', () => {
  assert.equal(normalize('北面を９００一つ増やす'), '北面を900一つ増やす');
  assert.equal(normalize('離れ1,000'), '離れ1000');
  assert.equal(normalize('Ｄ面の離れ920'), 'D面の離れ920');
  assert.equal(normalize('d面の離れ920'), 'D面の離れ920');
});

test('「北面を900一つ増やす」→ 長さを変えずに900が入る', () => {
  const s = baseState();
  const before = compute(s).faces.A;
  assert.equal(before.length, 10800);
  assert.equal(before.count[900] || 0, 0);
  const r = handle(s, '北面を900一つ増やす');
  assert.equal(r.cmd.type, 'addSpan');
  assert.equal(r.changed, true);
  const after = compute(r.state).faces.A;
  assert.deepEqual(after.count, { 1800: 5, 900: 2 }); // 900×1 だけより 1800 が多い組合せ
  assert.match(r.reply, /0→2/);
  assert.equal(countsTotal(after.count), before.length);
});

test('「東面の割付を1200中心に」', () => {
  const s = baseState();
  const r = handle(s, '東面の割付を1200中心に');
  assert.deepEqual(r.cmd, { type: 'prefer', edge: 'B', span: 1200 });
  const b = compute(r.state).faces.B;
  assert.ok(b.count[1200] >= 5, JSON.stringify(b.count));
  assert.equal(countsTotal(b.count), b.length);
  assert.deepEqual(compute(r.state).faces.D.count, compute(s).faces.D.count); // ほかの面は同じ
});

test('「階段を南面の西寄りへ」', () => {
  const r = handle(baseState(), '階段を南面の西寄りへ');
  assert.deepEqual(r.cmd, { type: 'stair', edge: 'C', pos: 'end' }); // 南面は東→西に進むので西＝終わり側
  const f = compute(r.state).faces.C;
  assert.equal(f.stairIndex, f.seq.length - 2);
});

test('「階段を南面の北寄りへ」は向きが合わないので聞き返す', () => {
  const r = handle(baseState(), '階段を南面の北寄りへ');
  assert.equal(r.cmd.type, 'ask');
  assert.equal(r.changed, false);
  assert.match(r.reply, /西寄り|東寄り/);
});

test('「段数を3段に」→ 全部3階、階段は1800×3', () => {
  const r = handle(baseState(), '段数を3段に');
  assert.deepEqual(r.cmd, { type: 'floors', edges: 'all', n: 3 });
  assert.deepEqual(r.state.floors, { A: 3, B: 3, C: 3, D: 3 });
  const f = compute(r.state).faces.C;
  assert.ok(f.stairIndex != null);
  assert.ok(f.seq.slice(f.stairIndex, f.stairIndex + 3).every((x) => x === 1800));
});

test('面ごとの階：「B面を1階に」「全部2階に」「2階」', () => {
  const r = handle(baseState(), 'B面を1階に');
  assert.deepEqual(r.cmd, { type: 'floors', edges: ['B'], n: 1 });
  assert.equal(r.state.floors.B, 1);
  assert.equal(r.state.floors.A, 2);
  assert.deepEqual(parse('全部2階に'), { type: 'floors', edges: 'all', n: 2 });
  assert.deepEqual(parse('2階'), { type: 'floors', edges: 'missing', n: 2 });
  assert.deepEqual(parse('段数は三段'), { type: 'floors', edges: 'all', n: 3 });
  const svg = renderSVG(r.state, compute(r.state));
  assert.match(svg, /段数（面別）：A2・B1・C2・D2階/);
});

test('1500は断る。400・300・200 は通常のスパンとしては使わない', () => {
  const r = handle(baseState(), '北面を1500一つ増やす');
  assert.equal(r.cmd.type, 'reject');
  assert.match(r.reply, /1,500 は使いません/);
  const r4 = handle(baseState(), '北面を400一つ増やす');
  assert.equal(r4.cmd.type, 'ask');
  assert.match(r4.reply, /400ブラケット/);
  const r3 = handle(baseState(), '北面を300一つ増やす');
  assert.equal(r3.cmd.type, 'ask');
  assert.match(r3.reply, /仮/);
  assert.equal(handle(baseState(), '北面を700一つ増やす').cmd.type, 'ask');
});

test('分からない文は聞き返す（状態は変えない）', () => {
  const s = baseState();
  const r = handle(s, 'いい感じにして');
  assert.equal(r.cmd.type, 'unknown');
  assert.equal(r.changed, false);
  assert.equal(r.state, s);
  assert.equal(handle(s, '北面なんとかして').cmd.type, 'ask');
});

test('ちょうど割れない長さは質問になり、勝手に長さを変えない', () => {
  const s = baseState();
  s.hanare = {};
  s.hanareAll = 900;
  const l = compute(s);
  assert.equal(l.ready, false);
  const q = l.questions.find((x) => x.id === 'divide-B');
  assert.ok(q, 'divide-B の質問がある');
  assert.match(q.text, /9,080/);
  assert.equal(l.faces.B.seq.length, 0); // 描かない
  assert.equal(s.hanareAll, 900);
  const r = handle(s, q.choices[0]);
  assert.equal(r.cmd.type, 'hanare');
  const l2 = compute(r.state);
  assert.ok(!l2.questions.some((x) => x.id.startsWith('divide')));
  assert.equal(countsTotal(l2.faces.B.count), l2.faces.B.length);
});

test('割れない長さで「このまま」を選ぶと角に400ブラケット・仮の部材（端だけ）', () => {
  const s = baseState();
  s.shape = { type: 'rect', W: 9000, D: 7200 };
  s.hanare = {};
  s.hanareAll = 900;
  s.hanare.A = 800; // B面 = 7200+800+900 = 8,900：4種では割れない。400ブラケットなら 8,500+400
  const l = compute(s);
  const q = l.questions.find((x) => x.id === 'divide-B');
  assert.ok(q);
  const keep = q.choices.find((c) => /このまま/.test(c));
  assert.ok(keep, q.choices.join('/'));
  const r = handle(s, keep);
  assert.equal(r.cmd.type, 'allowOdd');
  const f = compute(r.state).faces.B;
  assert.equal(countsTotal(f.count), 8900);
  assert.ok([f.seq[0], f.seq[f.seq.length - 1]].includes(400));
  assert.ok(!f.seq.slice(1, -1).includes(400));
});

test('割付を標準に戻す・減らす', () => {
  const s = baseState();
  const r1 = handle(s, '北面を900一つ増やす');
  const r2 = handle(r1.state, '北面の割付を標準に');
  assert.equal(r2.cmd.type, 'resetFace');
  assert.deepEqual(compute(r2.state).faces.A.count, compute(s).faces.A.count);
  const r3 = handle(r1.state, '北面の900を一つ減らす');
  assert.equal(r3.cmd.type, 'removeSpan');
  assert.equal(compute(r3.state).faces.A.count[900] || 0, 0);
});

test('L字：同じ向きが2面あるときは「南面」だけでは聞き返す。「C面」で指定できる', () => {
  const { state } = sampleState();
  const r = handle(state, '南面を900一つ増やす');
  assert.equal(r.cmd.type, 'ask');
  assert.match(r.reply, /C面とE面/);
  assert.deepEqual(parse('D面の離れ920', buildEdges(state.shape)), { type: 'hanare', set: { D: 920 }, all: null });
});

test('障害物をチャットで入れる・消す', () => {
  const s = baseState();
  const r = handle(s, 'A面の西から2000 幅700に室外機');
  assert.equal(r.cmd.type, 'addObstacle');
  assert.deepEqual(r.state.obstacles[0], { edge: 'A', from: 2000, width: 700, name: '室外機' });
  const f = compute(r.state).faces.A;
  const posts = [0];
  for (const x of f.seq) posts.push(posts[posts.length - 1] + x);
  const a = 860 + 2000; // 面の始まり（角の柱）から：離れ＋端から
  assert.ok(!posts.some((p) => p > a && p < a + 700));
  const r2 = handle(r.state, '室外機を消す');
  assert.equal(r2.state.obstacles.length, 0);
});

test('見本（L字）：質問に答えると図面ができる', () => {
  let { state: s } = sampleState();
  assert.ok(!/[0-9]{3}-[0-9]{4}/.test(s.siteName)); // 架空名（住所などなし）
  let l = compute(s);
  assert.equal(l.ready, false);
  assert.ok(l.questions[0].id.startsWith('divide-'));
  assert.equal(l.questions[0].choices[0], 'D面の離れ920');
  let guard = 0;
  while (l.questions.length && guard++ < 5) {
    s = handle(s, l.questions[0].choices[0]).state;
    l = compute(s);
  }
  assert.equal(l.ready, true);
  assert.deepEqual(l.faces.A.seq, [900, 1800, 1800, 1800, 1800, 1800, 1800, 1200]); // 12,900
  const svg = renderSVG(s, l);
  assert.match(svg, /シンワキャッチャーAタイプ/);
  assert.match(svg, /<use /);
  assert.match(svg, /段数（面別）：A2・B2・C2・D2・E1・F1階/);
  assert.match(svg, /配管/);
  assert.match(svg, /1,500は使わない/);
  assert.equal((svg.match(/>1,500</g) || []).length, 0);
  for (const e of l.edges) for (const x of l.faces[e.id].seq) assert.ok([1800, 1200, 900, 600].includes(x));
});
