// サンプル（架空）の状態を作る。画面・テスト・サンプル図の作成で共通に使う。
import { newState } from './model.js';
import { SAMPLE_MEMO } from './sample-trace.js';

/** サンプル現調メモ（L字）の読み取り値 → 状態。status は欄ごとの {key: 'read'|'assumed'|'unreadable'} */
export function sampleState() {
  const s = newState();
  s.source = 'sample';
  const status = {};
  s.shape = { type: 'L', W: null, D: null, cut: 'SW', cutW: null, cutD: null, points: null };
  for (const f of SAMPLE_MEMO.fields) {
    status[f.key] = f.status;
    const v = f.value;
    if (f.key === 'siteName') s.siteName = v;
    if (f.key === 'W') s.shape.W = v;
    if (f.key === 'D') s.shape.D = v;
    if (f.key === 'cutW') s.shape.cutW = v;
    if (f.key === 'cutD') s.shape.cutD = v;
    if (f.key === 'shape' && v) { s.shape.type = v.type; s.shape.cut = v.cut; }
    if (f.key === 'floors' && v) s.floors = { ...v };
    if (f.key === 'hanare' && v != null) { s.hanareAll = v; s.hanareAssumed = f.status === 'assumed'; }
    if (f.key === 'obstacle' && v) s.obstacles.push({ ...v });
    if (f.key === 'stair' && v) s.stair = { edge: v.edge, pos: v.pos, flip: false };
  }
  return { state: s, status };
}

/** 旧サンプル（四角の建物 9,000×7,280・2階・南の中央に階段）。比較用 */
export function rectSampleState() {
  const s = newState();
  s.source = 'sample';
  s.siteName = '試作 花巻様邸（四角の例）';
  s.shape = { type: 'rect', W: 9000, D: 7280, cut: 'SW', cutW: null, cutD: null, points: null };
  s.hanareAll = 900;
  s.hanareAssumed = true;
  s.floors = { A: 2, B: 2, C: 2, D: 2 };
  s.stair = { edge: 'C', pos: 'center', flip: false };
  return { state: s, status: {} };
}
