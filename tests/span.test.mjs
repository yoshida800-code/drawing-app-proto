// 柱の間隔（スパン）の組合せのテスト: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import {
  spanOptions, arrange, arrangeWith, straddles, minSpans, SPANS, countsTotal, nearbyDivisible, stairIndexOf, postsOf, describeSeq,
} from '../js/span.js';

test('通常に使うのは 1800・1200・900・600 の4種だけ（400・300・200・1500 は入らない）', () => {
  assert.deepEqual([...SPANS], [1800, 1200, 900, 600]);
  for (const s of [1500, 400, 300, 200]) assert.ok(!SPANS.includes(s), String(s));
});

test('1500・400・300 を候補に渡すとエラー', () => {
  assert.throws(() => spanOptions(3000, { spans: [1800, 1500, 1200] }), /1500/);
  assert.throws(() => spanOptions(3000, { spans: [1800, 400] }), /400/);
  assert.throws(() => spanOptions(3000, { spans: [1800, 300] }), /300/);
});

test('ふつうの候補に 1500・400・300・200 は出ない', () => {
  for (let t = 600; t <= 16000; t += 100) {
    for (const o of spanOptions(t).slice(0, 5)) {
      for (const s of [1500, 400, 300, 200]) assert.ok(!o.count[s], `${t} に ${s}`);
    }
  }
});

test('必須：通し 12,900 の先頭は 900 + 1800×6 + 1200（1800×7+300 ではない）', () => {
  const o = spanOptions(12900)[0];
  assert.deepEqual(o.count, { 1800: 6, 1200: 1, 900: 1 });
  assert.ok(!o.count[300]);
  const seq = arrange(o.count);
  assert.equal(seq.length, 8);
  assert.deepEqual([seq[0], seq[seq.length - 1]].sort(), [1200, 900]); // 両端が 900 と 1200
  assert.deepEqual(seq.slice(1, -1), Array(6).fill(1800)); // 中央が 1800×6
  assert.equal(seq.reduce((a, b) => a + b, 0), 12900);
  assert.deepEqual(seq, [900, 1800, 1800, 1800, 1800, 1800, 1800, 1200]); // 仕様 §4.3-3 の書き方どおり
  assert.equal(describeSeq(seq), '900＋1,800×6＋1,200');
  // 端の部材を許しても、4種で割り切れるなら 4種が先（300 を足して 1800 を1本増やすやり方はしない）
  assert.deepEqual(spanOptions(12900, { allowOdd: true })[0].count, { 1800: 6, 1200: 1, 900: 1 });
});

test('候補の合計は必ず長さに一致する', () => {
  for (const t of [3000, 4500, 7200, 9000, 10800, 12900, 16200]) {
    const opts = spanOptions(t);
    assert.ok(opts.length > 0, String(t));
    for (const o of opts) assert.equal(countsTotal(o.count), t);
  }
});

test('優先順位：スパン数少 → 1800多 → 600少', () => {
  assert.deepEqual(spanOptions(4200)[0].count, { 1800: 2, 600: 1 });
  assert.deepEqual(spanOptions(3600)[0].count, { 1800: 2 });
  assert.deepEqual(spanOptions(2400)[0].count, { 1800: 1, 600: 1 }); // 1200+1200 より先
  assert.deepEqual(spanOptions(9900)[0].count, { 1800: 5, 900: 1 });
});

test('4種で割り切れない長さは候補なし（勝手に長さを変えない）', () => {
  assert.deepEqual(spanOptions(9080), []);
  assert.deepEqual(spanOptions(12800), []); // 100単位でも 300 の倍数でなければ割れない
  assert.equal(minSpans(9080), null);
  assert.deepEqual(nearbyDivisible(9080).sort(), [9000, 9300]);
});

test('割れないときだけ（allowOdd）端の部材：400ブラケットが先、仮300/200は後', () => {
  // 12,800 = 1800×6+1200（12,000）＋ 400ブラケット×2
  const o = spanOptions(12800, { allowOdd: true })[0];
  assert.equal(countsTotal(o.count), 12800);
  assert.ok(!o.count[300] && !o.count[200]);
  assert.equal(o.count[400], 2);
  // 12,700 = 12,300 ＋ 400ブラケット
  assert.equal(spanOptions(12700, { allowOdd: true })[0].count[400], 1);
  // 2,000 → 1800 + 200（400ブラケットでは割れない：1600 は割れない）
  const t = spanOptions(2000, { allowOdd: true })[0];
  assert.equal(countsTotal(t.count), 2000);
  // 端の部材は必ず面の端（角）
  for (const L of [12800, 12700, 2000, 5000, 7400]) {
    const op = spanOptions(L, { allowOdd: true })[0];
    if (!op) continue;
    const seq = arrange(op.count);
    const inner = seq.slice(1, -1);
    assert.ok(!inner.some((s) => [400, 300, 200].includes(s)), `${L}: ${seq}`);
  }
});

test('通常の4種で割り切れる長さには、本数指定が合わなくても仮の部材を使わない', () => {
  assert.deepEqual(spanOptions(1200, { min: { 900: 1 }, allowOdd: true }), []);
});

test('prefer（1200中心）は1200が最も多い組合せ', () => {
  const opts = spanOptions(9000, { prefer: 1200 });
  const o = opts[0];
  assert.equal(countsTotal(o.count), 9000);
  for (const x of opts) assert.ok((x.count[1200] || 0) <= o.count[1200]);
  assert.ok(o.count[1200] >= 6);
});

test('min 条件（900を1つ以上）', () => {
  const o = spanOptions(10800, { min: { 900: 1 } })[0];
  assert.ok(o.count[900] >= 1);
  assert.equal(countsTotal(o.count), 10800);
});

test('並べ順：短いものを両端、1800を中央に揃える', () => {
  assert.deepEqual(arrange({ 1800: 4, 600: 2 }), [600, 1800, 1800, 1800, 1800, 600]);
  assert.deepEqual(arrange({ 1200: 7, 600: 1 }, 1200), [600, 1200, 1200, 1200, 1200, 1200, 1200, 1200]);
});

test('障害物：区間に柱を立てず、1800でまたぐ（必要なら並べ替える）', () => {
  // 9,900 = 900+1800×5。区間 3,900〜4,700 には標準の並びだと柱（4,500）が立つ
  const c = { 1800: 5, 900: 1 };
  const ob = { a: 3900, b: 4700 };
  assert.equal(straddles(arrange(c), ob), false);
  const seq = arrangeWith(c, { obstacles: [ob] });
  assert.ok(seq);
  assert.equal(seq.reduce((a, b) => a + b, 0), 9900);
  assert.ok(straddles(seq, ob));
  const posts = postsOf(seq);
  assert.ok(!posts.some((p) => p > ob.a && p < ob.b), '区間に柱が無い');
  const i = posts.findIndex((p, k) => p <= ob.a && posts[k + 1] >= ob.b);
  assert.equal(seq[i], 1800, 'またぐのは1800');
  // 900 や 1200 ではまたがない
  assert.equal(straddles([900, 900], { a: 950, b: 1700 }), false);
  // 1800 より広い区間はまたげない
  assert.equal(arrangeWith({ 1800: 3 }, { obstacles: [{ a: 100, b: 2000 }] }), null);
});

test('階段の位置（1800 が続く所の中で start/center/end）', () => {
  const seq = arrange({ 1800: 6, 600: 2 });
  assert.equal(stairIndexOf(seq, 2, 'start'), 1);
  assert.equal(stairIndexOf(seq, 2, 'center'), 3);
  assert.equal(stairIndexOf(seq, 2, 'end'), 5);
  assert.equal(stairIndexOf(arrange({ 1800: 1, 600: 2 }), 2), null);
});

// アスカ側 span_options.py（1800/1200/900/600）と先頭候補が一致するか（原本はパス参照のみ・変更しない）
const PY = '/home/box/agent-data/workflows/scaffold-drawing/tools/span_options.py';
test('span_options.py と先頭候補が一致（4種）', { skip: !fs.existsSync(PY) && 'span_options.py が無い' }, () => {
  for (const t of [3600, 4200, 5400, 7200, 9000, 10800, 12900, 13500, 6300]) {
    const out = execFileSync('python3', ['-I', PY, String(t), '--top', '1'], { encoding: 'utf8' });
    const first = out.split('\n')[0];
    const py = {};
    for (const m of first.matchAll(/(\d+)×(\d+)/g)) py[m[1]] = Number(m[2]);
    assert.deepEqual(spanOptions(t)[0].count, py, `${t}: py=${first}`);
  }
});
