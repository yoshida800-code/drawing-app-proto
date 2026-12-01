// SVG 平面図の描画（A4横・1/100、モデル寸法 29,700×21,000 mm をそのまま SVG 座標にする）
import { SYMBOLS } from './symbols.js';
import { DIR_JA, cornerBoard, faceName, posText, floorsOf, startDirOf, virtualLength } from './model.js';
import { fmt, SPANS, isOdd } from './span.js';

export const SHEET = { w: 29700, h: 21000 };
const FONT = "'Noto Sans JP','Noto Sans CJK JP','Hiragino Sans','Hiragino Kaku Gothic ProN',sans-serif";
const LW = 10.6; // 通常線 0.3pt 相当（1/100）
const LW_COLOR = 21.2; // 色線は2倍（仕様 §1.2-3）

// DXF 色番号 → 紙向けの表示色（近似。仮定）
export const ACI = { 7: '#000000', 4: '#00a0c0', 9: '#808080', 230: '#ff0040', 5: '#0000ff', 92: '#00a000', 3: '#20b020', 1: '#ff0000', 6: '#c000c0' };
const COLORED = new Set([9, 230, 5, 92]);
// 踏板の色（600/900/1200/1800 は仕様。400/300/200 は仕様に無いので仮定）
export const BOARD_COLOR = { 1800: '#808080', 1200: '#00a000', 900: '#0000ff', 600: '#ff0040' };
export const BOARD_COLOR_NAME = { 1800: '灰', 1200: '緑', 900: '青', 600: '赤' };
const PROVISIONAL = '#9b30ff'; // 紫の仮図形（仕様 §14.1-5）

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function blockDefs(used) {
  let out = '';
  for (const name of used) {
    const id = blockId(name);
    out += `<g id="${id}">`;
    for (const p of SYMBOLS[name]) {
      const col = ACI[p.c] || '#000';
      const w = COLORED.has(p.c) ? LW_COLOR : LW;
      out += `<path d="${p.d}" stroke="${col}" stroke-width="${w}" fill="none"/>`;
    }
    out += '</g>';
  }
  return out;
}

const blockId = (name) => 'b' + [...name].map((c) => c.codePointAt(0).toString(36)).join('');

function use(name, transform) {
  const id = blockId(name);
  return `<use href="#${id}" xlink:href="#${id}" transform="${transform}"/>`;
}

function text(x, y, s, { size = 300, anchor = 'middle', rot = 0, color = '#000', weight = 'normal', baseline = 'auto', halo = false } = {}) {
  const tr = rot ? ` transform="rotate(${rot} ${r(x)} ${r(y)})"` : '';
  const db = baseline !== 'auto' ? ` dominant-baseline="${baseline}"` : '';
  // halo：線が文字に重なっても読めるよう、白い縁取り
  const h = halo ? ' stroke="#fff" stroke-width="70" stroke-linejoin="round" paint-order="stroke"' : '';
  return `<text x="${r(x)}" y="${r(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}" font-weight="${weight}"${db}${tr}${h}>${esc(s)}</text>`;
}

function line(x1, y1, x2, y2, { color = '#000', w = LW, dash = '' } = {}) {
  return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}
const r = (v) => Math.round(v * 10) / 10;

/** 仮300/200：図形集に無いので自作の仮の絵。手摺と柱だけ（踏板なし）。外枠は紫の点線（仕様 §14.1-5） */
function tempSpan(L) {
  let g = '';
  g += line(0, -18, L, -18) + line(0, 18, L, 18); // 外側の手摺
  g += line(0, 582, L, 582) + line(0, 618, L, 618); // 内側の手摺（簡略）
  g += `<circle cx="${L}" cy="0" r="24" fill="none" stroke="#000" stroke-width="${LW}"/>`;
  g += `<rect x="10" y="60" width="${L - 20}" height="480" fill="none" stroke="${PROVISIONAL}" stroke-width="${LW * 1.5}" stroke-dasharray="40 25"/>`;
  g += `<text x="${L / 2}" y="380" font-size="220" text-anchor="middle" fill="${PROVISIONAL}">仮</text>`;
  return g;
}

/**
 * 寸法鎖。p0 = 始点（絶対座標）, dir = 単位ベクトル（面の向き）, out = 外向き法線, segs = 長さ列
 */
function dimChain(p0, dir, out, segs, offset, s0 = 0) {
  let g = '';
  const bx = p0[0] + out[0] * offset + dir[0] * s0;
  const by = p0[1] + out[1] * offset + dir[1] * s0;
  const total = segs.reduce((a, b) => a + b, 0);
  g += line(bx, by, bx + dir[0] * total, by + dir[1] * total);
  const vertical = dir[0] === 0;
  let acc = 0;
  const ticks = [0];
  segs.forEach((s) => ticks.push((acc += s)));
  for (const t of ticks) {
    const x = bx + dir[0] * t;
    const y = by + dir[1] * t;
    g += line(x - out[0] * 150, y - out[1] * 150, x + out[0] * 150, y + out[1] * 150);
  }
  acc = 0;
  let prevSmall = false;
  segs.forEach((s) => {
    const mid = acc + s / 2;
    acc += s;
    let lift = 110;
    const small = s < 600;
    if (small && prevSmall) lift += 320; // 短い寸法が続くときは文字をずらす
    prevSmall = small && !prevSmall;
    const x = bx + dir[0] * mid;
    const y = by + dir[1] * mid;
    if (vertical) {
      // 縦の寸法は文字を左向きに回転（下から読む）。線の外側に置く
      const tx = x + (out[0] < 0 ? -lift : lift + 250);
      g += text(tx, y, fmt(s), { rot: -90, halo: true });
    } else {
      const ty = y + (out[1] < 0 ? -lift : lift + 250);
      g += text(x, ty, fmt(s), { halo: true });
    }
  });
  return g;
}

const sumArr = (a) => a.reduce((x, y) => x + y, 0);
const MARGIN = 2100; // 足場の線から寸法2列の外まで

/**
 * 作図。state と compute() の結果 layout から SVG 文字列を返す。
 */
export function renderSVG(state, layout, opts = {}) {
  const used = new Set();
  const body = [];
  const edges = layout.edges || [];
  const geom = layout.geom || [];
  const drawable = edges.length > 0 && geom.length === edges.length && edges.every((e) => layout.faces[e.id]?.seq?.length);
  const stairId = state.stair.edge;
  const stairFace = stairId && layout.faces[stairId];
  const stairDir = stairFace ? stairFace.edge.dir : null;

  // 配置：平面図の領域（左側）。右上＝注記、右下＝図面枠
  const region = { x0: 1300, y0: 1300, x1: 18600, y1: 19800 };
  let bb = { x0: 0, y0: 0, x1: 10000, y1: 8000 };
  if (geom.length) {
    const xs = geom.map((g) => g.p[0]), ys = geom.map((g) => g.p[1]);
    bb = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  } else if (edges.length) {
    const xs = edges.map((e) => e.p0[0]), ys = edges.map((e) => e.p0[1]);
    bb = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  const m = { N: MARGIN, E: MARGIN, S: MARGIN, W: MARGIN };
  if (stairDir && floorsOf(state, stairId)) m[stairDir] += 750;
  const needW = m.W + (bb.x1 - bb.x0) + m.E;
  const needH = m.N + (bb.y1 - bb.y0) + m.S;
  const fits = needW <= region.x1 - region.x0 && needH <= region.y1 - region.y0;
  const tx = Math.round(region.x0 + ((region.x1 - region.x0) - needW) / 2 + m.W - bb.x0);
  const ty = Math.round(region.y0 + ((region.y1 - region.y0) - needH) / 2 + m.N - bb.y0);
  const P = (p) => [p[0] + tx, p[1] + ty];

  // 建物（外壁外面）
  const shp = state.shape || {};
  if (edges.length) {
    const pts = (shp.original || edges.map((e) => e.p0)).map(P);
    body.push(`<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#000" stroke-width="${LW * 2}"/>`);
    // 斜めの壁：直角にまわした線（仮）を灰の点線、斜めの長さを文字で
    for (const [a, b] of shp.virtual || []) {
      const A = P(a), B = P(b);
      body.push(line(A[0], A[1], B[0], B[1], { color: '#888', w: LW * 2, dash: '120 80' }));
    }
    for (const d of shp.diag || []) {
      const A = P(d.from), B = P(d.to);
      let ang = (Math.atan2(B[1] - A[1], B[0] - A[0]) * 180) / Math.PI;
      if (ang > 90) ang -= 180;
      if (ang < -90) ang += 180;
      const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      const nx = -(B[1] - A[1]) / d.len, ny = (B[0] - A[0]) / d.len; // 内向き（時計回りでは進む向きの右）
      body.push(text(mx + nx * 450, my + ny * 450, `斜めの壁 ${fmt(d.len)}`, { size: 300, color: '#1f4e79', weight: 'bold', rot: ang, baseline: 'middle' }));
    }
    // 1階の部分と2階以上の部分の境目は描かない（辺ごとの階だけ）。辺の内側に「A 2階」
    for (const e of edges) {
      const a = P(e.p0), b = P(e.p1);
      const v = [(b[0] - a[0]) / e.len, (b[1] - a[1]) / e.len];
      const inward = [-v[1], v[0]];
      const mid = [(a[0] + b[0]) / 2 + inward[0] * 550, (a[1] + b[1]) / 2 + inward[1] * 550];
      const fl = floorsOf(state, e.id);
      const vl = virtualLength(shp, e);
      const label = `${e.id} ${fl ? fl + '階' : '？階'}${vl ? (e.len > vl ? `（壁${fmt(e.len - vl)}＋斜めの分・仮）` : '（斜めの分・仮）') : e.convexStart && e.convexEnd ? '' : `（壁${fmt(e.len)}）`}`;
      const vertical = e.dir === 'E' || e.dir === 'W';
      body.push(text(mid[0], mid[1] + (vertical ? 0 : 110), label, { size: 320, weight: 'bold', color: '#1f4e79', rot: vertical ? -90 : 0, baseline: vertical ? 'middle' : 'auto' }));
    }
    const cx = sumArr(edges.map((e) => P(e.p0)[0])) / edges.length;
    const cy = sumArr(edges.map((e) => P(e.p0)[1])) / edges.length;
    body.push(text(cx, cy, '建物', { size: 400, color: '#555' }));
  }

  // 障害物（壁と足場の間。奥行きは不明なので 400 の仮の大きさ）
  for (const [k, ob] of (state.obstacles || []).entries()) {
    const e = edges.find((x) => x.id === ob.edge);
    if (!e) continue;
    const a = P(e.p0);
    const v = [(e.p1[0] - e.p0[0]) / e.len, (e.p1[1] - e.p0[1]) / e.len];
    const out = [v[1], -v[0]];
    const depth = 400;
    const q0 = [a[0] + v[0] * ob.from, a[1] + v[1] * ob.from];
    const q1 = [q0[0] + v[0] * ob.width, q0[1] + v[1] * ob.width];
    const q2 = [q1[0] + out[0] * depth, q1[1] + out[1] * depth];
    const q3 = [q0[0] + out[0] * depth, q0[1] + out[1] * depth];
    const ign = (state.ignoreObstacles || []).includes(k);
    body.push(`<polygon points="${[q0, q1, q2, q3].map((p) => p.map(r).join(',')).join(' ')}" fill="#ffd9a8" fill-opacity=".7" stroke="#c05000" stroke-width="${LW * 2}" stroke-dasharray="${ign ? '60 40' : ''}"/>`);
    const c = [(q0[0] + q2[0]) / 2 - out[0] * 1500, (q0[1] + q2[1]) / 2 - out[1] * 1500];
    const vertical = e.dir === 'E' || e.dir === 'W';
    body.push(text(c[0], c[1], `${ob.name || '障害物'} 幅${fmt(ob.width)}`, { size: 260, color: '#c05000', weight: 'bold', rot: vertical ? -90 : 0, baseline: 'middle' }));
  }

  if (drawable) {
    edges.forEach((e, i) => {
      const fc = layout.faces[e.id];
      const g0 = geom[i];
      const g = { p: P(g0.p), d: g0.d, rot: g0.rot, out: g0.out };
      const at = (s) => [g.p[0] + g.d[0] * s, g.p[1] + g.d[1] * s];
      let acc = 0;
      fc.seq.forEach((s, k) => {
        const [x, y] = at(acc);
        const tr = `translate(${r(x)} ${r(y)}) rotate(${g.rot})`;
        if (s === 400) {
          // 400ブラケット：柱から角の方へ400（図形集 400ブラケット_色3。移動・回転のみ）
          used.add('400ブラケット_色3');
          const first = k === 0;
          const [px, py] = at(first ? acc + 400 : acc);
          const ang = g.rot + (first ? 180 : 0) + 90;
          body.push(use('400ブラケット_色3', `translate(${r(px)} ${r(py)}) rotate(${ang})`));
          body.push(line(x, y, ...at(acc + 400), { color: '#20b020', w: LW, dash: '60 40' }));
        } else if (isOdd(s)) {
          body.push(`<g transform="${tr}">${tempSpan(s)}</g>`);
        } else {
          let name = `標準スパン_${s}`;
          if (s === 600 && !cornerBoard(layout, e.id, k)) name = '標準スパン_600_踏板なし';
          used.add(name);
          body.push(use(name, tr));
        }
        acc += s;
      });
      if (fc.ext) {
        // 入隅：600 延長して赤の踏板（仕様 §5.3）
        used.add('標準スパン_600');
        const [x, y] = at(acc);
        body.push(use('標準スパン_600', `translate(${r(x)} ${r(y)}) rotate(${g.rot})`));
      }
      // 階段
      const n = fc.stairN;
      if (stairId === e.id && fc.stairIndex != null && n) {
        const s0 = sumArr(fc.seq.slice(0, fc.stairIndex));
        const flip = !!state.stair.flip;
        const a0 = at(s0);
        if (n === 2 || n === 3) {
          let name, trs;
          if (n === 3 && flip) {
            name = '階段_3スパン_下向き';
            trs = `translate(${r(a0[0])} ${r(a0[1])}) rotate(${g.rot}) matrix(0 1 -1 0 0 0)`;
          } else if (flip) {
            name = '階段_2スパン';
            const a1 = at(s0 + n * 1800);
            trs = `translate(${r(a1[0])} ${r(a1[1])}) rotate(${g.rot}) scale(-1 1) matrix(0 1 -1 0 0 0)`;
          } else {
            name = n === 2 ? '階段_2スパン' : '階段_3スパン_上向き';
            trs = `translate(${r(a0[0])} ${r(a0[1])}) rotate(${g.rot}) matrix(0 1 -1 0 0 0)`;
          }
          used.add(name);
          body.push(use(name, trs));
        } else {
          const L = n * 1800;
          body.push(`<g transform="translate(${r(a0[0])} ${r(a0[1])}) rotate(${g.rot})"><rect x="0" y="-640" width="${L}" height="610" fill="none" stroke="${PROVISIONAL}" stroke-width="${LW * 2}" stroke-dasharray="80 40"/>`
            + `<line x1="100" y1="-335" x2="${L - 100}" y2="-335" stroke="${PROVISIONAL}" stroke-width="${LW * 2}"/>`
            + `<text x="${L / 2}" y="-380" font-size="250" text-anchor="middle" fill="${PROVISIONAL}">階段${n}段（仮の絵・確認）</text></g>`);
        }
      }
    });

    // 出角の600ブラケット（2方向、仕様 §5.4）
    used.add('600ブラケット_色3');
    edges.forEach((e, i) => {
      if (!e.convexStart) return;
      const prev = geom[(i - 1 + edges.length) % edges.length];
      const [x, y] = P(geom[i].p);
      for (const v of [[-prev.d[0], -prev.d[1]], geom[i].d]) {
        const ang = (Math.atan2(v[1], v[0]) * 180) / Math.PI + 90;
        body.push(use('600ブラケット_色3', `translate(${r(x)} ${r(y)}) rotate(${r(ang)})`));
      }
    });

    // 寸法：足場寸法＝内側の列、建物寸法（離れ・建物・離れ）＝外側の列（仕様 §1.4）
    edges.forEach((e, i) => {
      const fc = layout.faces[e.id];
      const g0 = geom[i];
      // 入隅から始まる面は、手前の面の寸法の文字と重ならないよう1列外へ
      const off = 900 + (stairId === e.id && fc.stairN ? 750 : 0) + (e.convexStart ? 0 : 750);
      body.push(dimChain(P(g0.p), g0.d, g0.out, fc.seq, off));
      const prevH = geom[(i - 1 + edges.length) % edges.length].hanare;
      const nextH = geom[(i + 1) % edges.length].hanare;
      // 入隅に接する辺は、外側の建物寸法の列が入隅で交差して読めなくなるので、建物の長さは辺の内側の文字にする（簡略化）
      if (e.convexStart && e.convexEnd && !virtualLength(shp, e)) body.push(dimChain(P(g0.p), g0.d, g0.out, [prevH, e.len, nextH], off + 750));
    });
  } else {
    const cx = (region.x0 + region.x1) / 2;
    body.push(text(cx, region.y1 - 1500, '図面の前に確かめることがあります（チャットの質問に答えてください）', { size: 350, color: '#c00000' }));
  }

  // 北矢印（北＝図の上。仮定）
  const nx = 2300, ny = 3200;
  body.push(`<g><line x1="${nx}" y1="${ny}" x2="${nx}" y2="${ny - 1500}" stroke="#000" stroke-width="${LW * 2}"/>`
    + `<path d="M${nx} ${ny - 1900}L${nx - 300} ${ny - 1300}L${nx} ${ny - 1450}L${nx + 300} ${ny - 1300}Z" fill="none" stroke="#000" stroke-width="${LW * 2}"/>`
    + text(nx + 550, ny - 1550, '北', { size: 400 }) + '</g>');

  // 注記（最小限。仕様 §1.5）
  const notes = [];
  notes.push('シンワキャッチャーAタイプ 本足場（専用）');
  const fls = edges.map((e) => floorsOf(state, e.id));
  if (fls.length && fls.every((f) => f && f === fls[0])) notes.push(`段数：全周${fls[0]}階（${fls[0]}段）`);
  else if (fls.length) notes.push(`段数（面別）：${edges.map((e) => `${e.id}${floorsOf(state, e.id) ?? '？'}`).join('・')}階`);
  if (stairFace && stairFace.stairN) {
    const n = stairFace.stairN;
    notes.push(`階段：${stairId}面${posText(stairFace.edge, state.stair.pos)} 1,800×${n}${stairFace.stairIndex != null ? '' : '（未配置）'}・上り${climbDirection(stairFace.edge, !!state.stair.flip)}向き`);
  }
  for (const [k, ob] of (state.obstacles || []).entries()) {
    const e = edges.find((x) => x.id === ob.edge);
    if (!e) continue;
    const ign = (state.ignoreObstacles || []).includes(k);
    notes.push(`${ob.name || '障害物'}：${ob.edge}面 ${DIR_JA[startDirOf(e)]}端から${fmt(ob.from)}・幅${fmt(ob.width)}${ign ? '（またぎ未確認）' : '→1,800でまたぐ'}`);
  }
  const nConvex = edges.filter((e) => e.convexStart).length;
  notes.push(`600ブラケット：出角${nConvex}か所×2方向`);
  const nConcave = edges.length - nConvex;
  if (nConcave) notes.push(`入隅${nConcave}か所：600のばして赤の踏板`);
  notes.push('使うスパン：1,800・1,200・900・600（1,500は使わない）');
  const nx0 = 19200, ny0 = 1900;
  let ly = ny0;
  const noteSvg = [];
  for (const s of notes) { noteSvg.push(text(nx0, ly, s, { anchor: 'start', size: 280 })); ly += 400; }
  // 凡例
  noteSvg.push(text(nx0, ly, '踏板の色：', { anchor: 'start', size: 280 }));
  let lx = nx0 + 1500;
  SPANS.forEach((s) => {
    noteSvg.push(line(lx, ly - 100, lx + 450, ly - 100, { color: BOARD_COLOR[s], w: LW_COLOR * 2.5 }));
    const label = `${fmt(s)}${BOARD_COLOR_NAME[s]}`;
    noteSvg.push(text(lx + 520, ly, label, { anchor: 'start', size: 250 }));
    lx += 520 + label.length * 190 + 200;
  });
  ly += 400;
  const allSeq = edges.flatMap((e) => layout.faces[e.id]?.seq || []);
  if (allSeq.includes(400)) { noteSvg.push(text(nx0, ly, '角の400：400ブラケット（黄緑）', { anchor: 'start', size: 260 })); ly += 380; }
  if (allSeq.some((s) => s === 300 || s === 200)) { noteSvg.push(text(nx0, ly, '紫の点線＝仮300/200（踏板なし）', { anchor: 'start', size: 260, color: PROVISIONAL })); ly += 380; }
  ly += 150;
  // 要確認（短く）
  const kakunin = [];
  if (state.hanareAssumed) kakunin.push(`離れ${fmt(state.hanareAll ?? 900)}は目安`);
  if (allSeq.some(isOdd)) kakunin.push('角の400/300/200');
  if (stairFace && stairFace.stairN && ![2, 3].includes(stairFace.stairN)) kakunin.push('階段は仮の絵');
  if ((state.obstacles || []).length) kakunin.push('障害物の奥行き・高さ');
  if (edges.some((e) => !e.convexEnd)) kakunin.push('入隅600の踏板（未確認）');
  if ((shp.diag || []).length) kakunin.push('斜めの壁は外側に直角でまわした（仮）');
  kakunin.push('角のツノ付き手摺の消去は未反映');
  kakunin.push('床高・断面は未作図');
  for (const i of layout.issues.filter((i) => i.level === 'block')) kakunin.push(i.text);
  noteSvg.push(text(nx0, ly, '要確認', { anchor: 'start', size: 280, color: '#c00000' }));
  ly += 360;
  for (const k of kakunin.slice(0, 9)) { noteSvg.push(text(nx0 + 150, ly, '・' + k, { anchor: 'start', size: 250 })); ly += 340; }
  if (!fits) noteSvg.push(text(nx0, ly + 100, '※A4・1/100に収まりません（要確認）', { anchor: 'start', size: 280, color: '#c00000' }));

  // 図面枠（簡易）
  const frame = [];
  frame.push(`<rect x="1000" y="1000" width="27700" height="19000" fill="none" stroke="#000" stroke-width="${LW * 2}"/>`);
  const fx0 = 19000, fy0 = 17200, fx1 = 28700, fy1 = 20000;
  frame.push(`<rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" fill="#fff" stroke="#000" stroke-width="${LW * 2}"/>`);
  frame.push(line(fx0, fy0 + 1400, fx1, fy0 + 1400, { w: LW * 1.5 }));
  frame.push(line(fx0 + 7200, fy0, fx0 + 7200, fy0 + 1400, { w: LW * 1.5 }));
  frame.push(line(fx0 + 3900, fy0 + 1400, fx0 + 3900, fy1, { w: LW * 1.5 }));
  frame.push(text(fx0 + 150, fy0 + 420, '会社名', { anchor: 'start', size: 260 }));
  frame.push(text(fx0 + 150, fy0 + 1050, '合同会社ライズ', { anchor: 'start', size: 300 }));
  frame.push(text(fx0 + 2900, fy0 + 420, '現場名', { anchor: 'start', size: 260 }));
  frame.push(text(fx0 + 2900, fy0 + 1050, state.siteName || '（未入力）', { anchor: 'start', size: 300 }));
  frame.push(text(fx0 + 7350, fy0 + 420, '縮尺', { anchor: 'start', size: 260 }));
  frame.push(text(fx0 + 7350, fy0 + 1050, '1/100', { anchor: 'start', size: 300 }));
  frame.push(text(fx0 + 150, fy0 + 1850, '図名', { anchor: 'start', size: 260 }));
  frame.push(text(fx0 + 150, fy0 + 2450, '足場平面図（試作）', { anchor: 'start', size: 280 }));
  frame.push(text(fx0 + 4050, fy0 + 1850, '規格', { anchor: 'start', size: 260 }));
  frame.push(text(fx0 + 4050, fy0 + 2450, 'シンワキャッチャーAタイプ専用', { anchor: 'start', size: 300, weight: 'bold' }));
  frame.push(text(1300, 19750, '試作アプリ出力（案）。サンプルは架空データ。寸法は現調メモの値、離れは目安を含む。', { anchor: 'start', size: 250 }));

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${SHEET.w} ${SHEET.h}" width="${opts.width || '297mm'}" height="${opts.height || '210mm'}" font-family="${FONT}">`
    + `<defs>${blockDefs(used)}</defs>`
    + `<rect x="0" y="0" width="${SHEET.w}" height="${SHEET.h}" fill="#fff"/>`
    + `<g id="plan">${body.join('')}</g>`
    + `<g id="notes">${noteSvg.join('')}</g>`
    + `<g id="frame">${frame.join('')}</g>`
    + '</svg>';
}

/** 階段の上る向き（方角）。既定の配置ではブロックの矢印は面の進む向き（時計回り）を向く */
export function climbDirection(edge, flip) {
  const opp = { N: 'S', S: 'N', E: 'W', W: 'E' };
  return DIR_JA[flip ? opp[edge.travel] : edge.travel];
}
