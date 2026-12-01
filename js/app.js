// 画面の制御（① 写真 → ② 確かめる → ③ 図面・チャット）
import { newState, compute, clone, buildEdges, faceSummary, DIR_JA, posText, startDirOf } from './model.js';
import { handle, HELP } from './chat.js';
import { renderSVG } from './render.js';
import { SAMPLE_MEMO } from './sample-trace.js';
import { sampleState } from './sample.js';
import { SAMPLES } from './samples.js';
import { fmt } from './span.js';
import { DIRS, DIR_LABEL, TEMPLATES, templateRows, solveWalk, walkToShape, shapeToWalk, traceToDraft, validateTrace, isDiag } from './outline.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const LS_KEY = 'scaffold-proto-v3';

let state = newState();
// ② の画面で入力中の下書き
let draft = emptyDraft();
let history = [];
let messages = []; // {who:'bot'|'user', text, q?:bool, detail?}
let currentQ = null;
let zoom = 1;
let photoZoom = 1;
let lastSvg = '';
let photoFile = null; // 自分の写真（ローカルの読み取りに使う）
let aiAvailable = false; // ローカルの読み取りサーバがあるか（127.0.0.1 で動かしたときだけ）

function emptyDraft() {
  return { source: 'manual', siteName: '', walk: [], hanare: null, hanareAssumed: false, obstacles: [], stair: { face: '', pos: 'center' }, questions: [], diffs: [], readerName: '', status: {} };
}

// ---------- 画面切替 ----------
function go(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  $$('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.go === id));
  window.scrollTo(0, 0);
}
$$('.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));

// ---------- ① 写真 ----------
function loadPhotoFile(file) {
  if (!file) return;
  photoFile = file;
  const reader = new FileReader();
  reader.onload = () => {
    if (photoFile !== file) return;
    showPhoto(reader.result, null);
    const d = emptyDraft();
    d.source = 'photo';
    d.walk = templateRows('rect');
    setDraft(d);
    $('#ocr-note').hidden = aiAvailable;
    $('#ai-box').hidden = !aiAvailable;
    $('#ai-msg').textContent = aiAvailable ? 'このパソコンの AI（claude／codex）で読みます。1〜3分かかります。' : '';
    go('scr-trace');
  };
  reader.readAsDataURL(file);
}
$('#in-camera').addEventListener('change', (e) => loadPhotoFile(e.target.files[0]));
$('#in-photo').addEventListener('change', (e) => loadPhotoFile(e.target.files[0]));

$$('[data-sample]').forEach((b) => b.addEventListener('click', () => useSample(b.dataset.sample)));
$('#btn-manual').addEventListener('click', () => {
  photoFile = null;
  showPhoto(null, null);
  const d = emptyDraft();
  d.walk = templateRows('rect');
  setDraft(d);
  $('#ocr-note').hidden = true;
  $('#ai-box').hidden = true;
  go('scr-trace');
});

/** 見本：前もって読み取った結果（トレースJSON）を入れる。L字は前の見本（作った時の値） */
function useSample(key) {
  photoFile = null;
  $('#ai-box').hidden = true;
  $('#ocr-note').hidden = true;
  if (key === 'L') {
    const { state: s, status } = sampleState();
    showPhoto(SAMPLE_MEMO.src, { fields: SAMPLE_MEMO });
    const d = draftFromState(s);
    d.status = status;
    d.readerName = '前の見本（作った時の値。AIの読み取りではありません）';
    setDraft(d);
  } else {
    const smp = SAMPLES.find((x) => x.key === key) || SAMPLES[0];
    loadTrace(smp.trace, smp.trace.image.path, smp);
  }
  go('scr-trace');
}

/** トレースJSON → 下書き。smp（見本）なら正解とのずれも出す */
function loadTrace(trace, src, smp = null) {
  showPhoto(src, { trace });
  const t = traceToDraft(trace);
  const d = emptyDraft();
  d.source = smp ? 'sample' : 'photo';
  d.siteName = t.siteName;
  d.walk = t.walk;
  d.hanare = t.hanare;
  d.hanareAssumed = t.hanareAssumed;
  d.questions = t.questions;
  d.diffs = smp ? smp.check.diffs : [];
  d.readerName = smp ? `${readerText(trace.reader)}（前もって読み取った結果）` : readerText(trace.reader);
  d.sampleOk = smp ? smp.check.ok : null;
  d.status = t.status;
  // よけたい物・階段は「何番目の壁」で来るので、面の名前に直す（形が決まらないときは後で）
  d.pendingObs = t.obstacles;
  d.pendingStair = t.stair;
  setDraft(d);
}
function readerText(r) {
  if (!r) return '';
  if (r.kind === 'claude-cli') return 'AI（Claude）の読み取り';
  if (r.kind === 'codex-cli') return 'AI（Codex）の読み取り';
  if (r.kind === 'known') return '作った時の値';
  return r.kind;
}

/** 今の状態（四角・L字・多角形）→ 下書き */
function draftFromState(s) {
  const d = emptyDraft();
  d.source = s.source;
  d.siteName = s.siteName;
  d.walk = shapeToWalk(s.shape, s.floors).map((r) => ({ ...r, status: r.status || 'manual' }));
  // 行ごとの階が無ければ、面の階から
  const ws = walkToShape(d.walk);
  if (ws.ok) d.walk.forEach((r, i) => { if (r.floor == null) r.floor = s.floors[ws.rowFaces[i].ids[0]] ?? null; });
  d.hanare = s.hanareAll;
  d.hanareAssumed = s.hanareAssumed;
  d.obstacles = s.obstacles.map((o) => ({ face: o.edge, from: o.from, width: o.width, name: o.name }));
  d.stair = { face: s.stair.edge || '', pos: s.stair.pos || 'center' };
  return d;
}

// ---------- 写真と読み取りの重ね表示 ----------
const COL = { read: '#1a7f37', assumed: '#d9822b', unclear: '#d9822b', unreadable: '#c00000', computed: '#0b62c4', manual: '#1f4e79' };
function showPhoto(src, over) {
  const img = $('#photo');
  const ov = $('#photo-overlay');
  img.onload = null;
  photoZoom = 1;
  $('#photo-inner').style.width = '100%';
  ov.innerHTML = '';
  $('#photo-wrap').hidden = !src;
  $('.zoomrow').hidden = !src;
  if (!src) return;
  const boxSvg = (box, color, label) => {
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return '';
    const [x, y, w, h] = box;
    const lw = [...label].length * 22 + 16;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" fill-opacity=".10" stroke="${color}" stroke-width="4" rx="8"/>`
      + `<rect x="${Math.max(0, x)}" y="${y - 34}" width="${lw}" height="32" fill="${color}" rx="6"/>`
      + `<text x="${Math.max(0, x) + 8}" y="${y - 10}" font-size="22" fill="#fff" font-family="sans-serif">${escapeHtml(label)}</text>`;
  };
  if (over && over.trace) {
    const t = over.trace;
    ov.setAttribute('viewBox', `0 0 ${t.image.width} ${t.image.height}`);
    let g = '';
    const pts = t.outline.points_px;
    if (pts && pts.length >= 3 && pts.every((p) => p.every(Number.isFinite))) {
      g += `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="#0b62c4" fill-opacity=".08" stroke="#0b62c4" stroke-width="6" stroke-dasharray="18 10"/>`;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        g += `<circle cx="${mx}" cy="${my}" r="20" fill="#0b62c4"/><text x="${mx}" y="${my + 8}" font-size="24" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="700">${i + 1}</text>`;
      });
    }
    t.outline.edges.forEach((e, i) => { g += boxSvg(e.box, COL[e.status] || COL.read, `壁${i + 1}：${e.len != null ? fmt(e.len) : '？'}`); });
    if (t.hanare) g += boxSvg(t.hanare.box, COL[t.hanare.status] || COL.read, `離れ：${t.hanare.value != null ? fmt(t.hanare.value) : '？'}${t.hanare.approx ? '（目安）' : ''}`);
    for (const o of t.obstacles || []) g += boxSvg(o.box, COL[o.status] || COL.read, `${o.name || 'よけたい物'}：壁${o.edge + 1}`);
    if (t.stair) g += boxSvg(t.stair.box, COL[t.stair.status] || COL.read, `階段：壁${t.stair.edge + 1}`);
    ov.innerHTML = g;
  } else if (over && over.fields) {
    const trace = over.fields;
    ov.setAttribute('viewBox', `0 0 ${trace.width} ${trace.height}`);
    ov.innerHTML = trace.fields.filter((f) => f.key !== 'shape').map((f) => boxSvg(f.box, COL[f.status], `${f.label}：${fieldText(f)}`)).join('');
  } else {
    img.onload = () => ov.setAttribute('viewBox', `0 0 ${img.naturalWidth} ${img.naturalHeight}`);
  }
  img.src = src;
}
function fieldText(f) {
  const v = f.value;
  if (v == null) return '？';
  if (f.key === 'floors') return '右2F・左1F';
  if (f.key === 'stair') return `${v.edge}面 中央`;
  if (f.key === 'obstacle') return `${v.edge}面 幅${fmt(v.width)}`;
  if (typeof v === 'number') return fmt(v);
  return String(v);
}
$$('[data-pz]').forEach((b) => b.addEventListener('click', () => {
  photoZoom = Math.max(1, Math.min(4, photoZoom + Number(b.dataset.pz) * 0.5));
  $('#photo-inner').style.width = `${photoZoom * 100}%`;
}));
$('#ov-toggle').addEventListener('change', (e) => { $('#photo-overlay').style.display = e.target.checked ? '' : 'none'; });

// ---------- ② 確かめる ----------
const ST_TEXT = { read: '読めた', assumed: '目安', unclear: '自信なし', unreadable: '読めない', manual: '入力', computed: '計算' };
const form = $('#trace-form');

function setDraft(d) {
  draft = d;
  form.siteName.value = d.siteName || '';
  form.hanare.value = d.hanare ?? '';
  form.hanareAssumed.checked = !!d.hanareAssumed;
  $$('.st').forEach((el) => {
    const v = d.status[el.dataset.st];
    el.className = 'st' + (v ? ' ' + v : '');
    el.textContent = v ? ST_TEXT[v] || '' : '';
  });
  renderReadBox();
  renderShapeUI();
}

function renderReadBox() {
  const items = [];
  if (draft.readerName) items.push(`<li>読んだ人：${escapeHtml(draft.readerName)}</li>`);
  if (draft.sampleOk === true) items.push('<li>図面に使う値（壁・階・離れ・よけたい物・階段）は、見本の正解（作った時の値）と<b>同じ</b>でした</li>');
  for (const t of draft.diffs || []) items.push(`<li class="diff">正解とちがう：${escapeHtml(t)}</li>`);
  for (const q of draft.questions || []) items.push(`<li class="q">確かめたい：${escapeHtml(q)}</li>`);
  const unread = draft.walk.map((r, i) => (r.len == null && r.status !== 'manual' ? i + 1 : 0)).filter(Boolean);
  if (unread.length) items.push(`<li class="diff">長さが読めない壁：${unread.join('・')}番目（下の表で入れるか、計算で入れる）</li>`);
  $('#read-box').hidden = items.length === 0;
  $('#read-title').textContent = draft.source === 'sample' ? '読み取りの結果（見本）' : '読み取りの結果';
  $('#read-list').innerHTML = items.join('');
}

function num(v) {
  const t = String(v ?? '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s]/g, '');
  return /^\d+$/.test(t) ? parseInt(t, 10) : null;
}

// ひな形のボタン
$('#tpl-grid').innerHTML = Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="tplbtn" data-tpl="${k}">${t.icon} ${t.name}</button>`).join('');
$$('[data-tpl]').forEach((b) => b.addEventListener('click', () => {
  if (draft.walk.some((r) => r.len != null) && !confirm('今の壁の表を消して、ひな形にしますか？')) return;
  draft.walk = templateRows(b.dataset.tpl);
  renderShapeUI();
}));

/** 形のミニ図（面の名前・長さ・階）。形が閉じないときは、ひな形の長さで点線・すき間を赤 */
function previewSVG(ws, sol) {
  let edges = ws.ok ? ws.edges : [];
  let poly = ws.ok ? (ws.shape.original || edges.map((e) => e.p0)) : sol.points;
  let open = null;
  if (!poly) {
    // 閉じない：分かる長さ（無ければひな形・1000）でつないで、すき間を赤で
    let x = 0, y = 0;
    poly = [];
    for (const r of draft.walk) {
      poly.push([x, y]);
      const L = num(r.len) ?? r.nominal ?? 1000;
      const v = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1], SE: [0.7, 0.7], SW: [-0.7, 0.7], NW: [-0.7, -0.7], NE: [0.7, -0.7] }[r.dir] || [0, 0];
      x += v[0] * L; y += v[1] * L;
    }
    open = [x, y];
  }
  if (!poly.length) return '';
  const all = open ? [...poly, open] : poly;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const W = Math.max(...xs) - Math.min(...xs) || 1, D = Math.max(...ys) - Math.min(...ys) || 1;
  const pad = Math.max(W, D) * 0.18;
  const vb = `${Math.min(...xs) - pad} ${Math.min(...ys) - pad} ${W + pad * 2} ${D + pad * 2}`;
  const fs = Math.max(W, D) * 0.065;
  let g = '';
  if (open) {
    g += `<polyline points="${[...poly, open].map((p) => p.join(',')).join(' ')}" fill="none" stroke="#1f4e79" stroke-width="${fs * 0.15}"/>`;
    g += `<line x1="${open[0]}" y1="${open[1]}" x2="${poly[0][0]}" y2="${poly[0][1]}" stroke="#c00000" stroke-width="${fs * 0.2}" stroke-dasharray="${fs * 0.5} ${fs * 0.3}"/>`;
    g += `<text x="${(open[0] + poly[0][0]) / 2}" y="${(open[1] + poly[0][1]) / 2}" font-size="${fs}" fill="#c00000" text-anchor="middle">すき間</text>`;
  } else {
    g += `<polygon points="${poly.map((p) => p.join(',')).join(' ')}" fill="#eef4fb" stroke="#1f4e79" stroke-width="${fs * 0.15}"${ws.ok ? '' : ` stroke-dasharray="${fs * 0.4} ${fs * 0.25}"`}/>`;
  }
  if (ws.ok) {
    for (const [a, b] of ws.shape.virtual || []) g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#888" stroke-width="${fs * 0.12}" stroke-dasharray="${fs * 0.4} ${fs * 0.25}"/>`;
    for (const e of edges) {
      const mx = (e.p0[0] + e.p1[0]) / 2, my = (e.p0[1] + e.p1[1]) / 2;
      const o = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[e.dir];
      const fl = ws.faceFloors[e.id];
      g += `<text x="${mx + o[0] * fs * 1.5}" y="${my + o[1] * fs * 1.5 + fs * 0.35}" font-size="${fs * 1.1}" text-anchor="middle" font-weight="700" fill="#1f4e79">${e.id}</text>`;
      const vertical = e.dir === 'E' || e.dir === 'W';
      const tx = mx - o[0] * fs * 1.2, ty = my - o[1] * fs * 1.2 + fs * 0.3;
      g += `<text x="${tx}" y="${ty}" font-size="${fs * 0.75}" text-anchor="middle" fill="#333"${vertical ? ` transform="rotate(-90 ${tx} ${ty})"` : ''}>${fmt(e.len)}${fl ? ` ${fl}階` : ''}</text>`;
    }
  } else {
    // 閉じていない・確かめ中：壁の番号
    draft.walk.forEach((r, i) => {
      const p = poly[i], q = poly[(i + 1) % poly.length] || open;
      if (!p || !q) return;
      g += `<text x="${(p[0] + q[0]) / 2}" y="${(p[1] + q[1]) / 2}" font-size="${fs * 0.8}" text-anchor="middle" fill="#c05000">${i + 1}${num(r.len) == null ? '？' : ''}</text>`;
    });
  }
  const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
  g += `<text x="${minX + fs * 0.4}" y="${minY + fs * 1.2}" font-size="${fs}" fill="#555">↑北</text>`;
  return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}

let lastWS = null;
function renderShapeUI(full = true) {
  const ws = walkToShape(draft.walk);
  const sol = ws.ok ? ws.solve : solveWalk(draft.walk, { nominal: true });
  lastWS = ws;
  // 読み取り・見本の「何番目の壁」を面の名前に直す（形が決まった時に1回）
  if (ws.ok && draft.pendingObs) {
    draft.obstacles = draft.pendingObs.map((o) => {
      const rf = ws.rowFaces[o.row];
      return { face: rf.ids[0] || '', from: o.from == null ? null : o.from + rf.offset, width: o.width, name: o.name };
    });
    draft.pendingObs = null;
  }
  if (ws.ok && draft.pendingStair) {
    const rf = ws.rowFaces[draft.pendingStair.row];
    draft.stair = { face: rf.ids[0] || '', pos: draft.pendingStair.pos };
    draft.pendingStair = null;
  }
  $('#shape-preview').innerHTML = previewSVG(ws, sol);
  const msg = [];
  if (ws.ok) {
    msg.push(`面は ${ws.edges.map((e) => e.id).join('・')} の${ws.edges.length}つ（北の面から右回り）。`);
    if (ws.shape.diag) msg.push('斜めの壁は、図面では外側に直角でまわして描きます（仮・③で聞きます）。');
    msg.push(...ws.solve.warnings);
    if (Object.keys(ws.solve.computed).length) msg.push(`空いていた所は計算で出しました：${Object.entries(ws.solve.computed).map(([i, v]) => `${Number(i) + 1}番目 ${fmt(v)}`).join('・')}（下のボタンで表に入れると確定）`);
  } else {
    msg.push('※ ' + (ws.problems || sol.problems || []).join(' '));
  }
  $('#shape-msg').textContent = msg.join(' ');
  $('#shape-msg').className = ws.ok ? 'hint' : 'errmsg';
  $('#calc-box').innerHTML = ws.ok && Object.keys(ws.solve.computed).length
    ? `<button type="button" class="smallbtn" id="btn-calc">計算した長さを表に入れる</button>` : '';
  if ($('#btn-calc')) $('#btn-calc').addEventListener('click', () => {
    for (const [i, v] of Object.entries(ws.solve.computed)) { draft.walk[i].len = v; draft.walk[i].status = 'computed'; }
    renderShapeUI();
  });
  if (full) renderWalk(ws);
  else {
    // 入力中は表を作り直さない（次に押した欄のフォーカスが消えないように）。面の名前だけ直す
    $$('#walk-list .wrow').forEach((row, i) => { const b = row.querySelector('.no b'); if (b) b.textContent = ws.ok ? ws.rowFaces[i].ids.join('') : ''; });
  }
  renderFacesSelects(ws);
  renderReadBox();
}

function renderWalk(ws) {
  const floorOpts = (sel) => '<option value="">？階</option>' + [1, 2, 3].map((n) => `<option value="${n}"${sel === n ? ' selected' : ''}>${n}階</option>`).join('');
  const dirOpts = (sel) => DIRS.map((d) => `<option value="${d}"${sel === d ? ' selected' : ''}>${DIR_LABEL[d]}</option>`).join('');
  $('#walk-list').innerHTML = draft.walk.map((r, i) => {
    const ids = ws.ok ? ws.rowFaces[i].ids.join('') : '';
    const st = r.len == null ? (r.status === 'manual' ? '' : 'unreadable') : (r.status || '');
    const ph = r.nominal ? `例 ${r.nominal}` : '長さ mm';
    const note = [r.note, r.status === 'unclear' ? 'AIの自信なし' : ''].filter(Boolean).join('・');
    return `<div class="wrow" data-row="${i}">`
      + `<div class="no">${i + 1}<b>${ids ? ids : ''}</b></div>`
      + `<select data-k="dir" aria-label="${i + 1}番目の壁の向き">${dirOpts(r.dir)}</select>`
      + `<input data-k="len" inputmode="numeric" class="${st}" value="${r.len ?? ''}" placeholder="${ph}" aria-label="${i + 1}番目の壁の長さ">`
      + `<select data-k="floor" aria-label="${i + 1}番目の壁の階">${floorOpts(r.floor ?? null)}</select>`
      + `<button type="button" class="ib" data-act="ins" aria-label="${i + 1}番目の下に壁を足す">＋</button>`
      + `<button type="button" class="ib del" data-act="del" aria-label="${i + 1}番目の壁を消す">✕</button>`
      + (note ? `<div class="rnote">${escapeHtml(note)}</div>` : '')
      + '</div>';
  }).join('');
}
// 表の操作（まとめて受ける）
$('#walk-list').addEventListener('change', (e) => {
  const row = e.target.closest('.wrow');
  if (!row) return;
  const r = draft.walk[Number(row.dataset.row)];
  const k = e.target.dataset.k;
  if (k === 'dir') r.dir = e.target.value;
  if (k === 'floor') r.floor = num(e.target.value);
  if (k === 'len') { r.len = num(e.target.value); r.status = 'manual'; e.target.className = r.len == null ? '' : 'manual'; }
  renderShapeUI(false);
});
$('#walk-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const i = Number(b.closest('.wrow').dataset.row);
  if (b.dataset.act === 'del') {
    if (draft.walk.length <= 3) { alert('壁は3本より少なくできません'); return; }
    draft.walk.splice(i, 1);
  } else {
    const prev = draft.walk[i];
    draft.walk.splice(i + 1, 0, { dir: nextDir(prev.dir), len: null, floor: prev.floor ?? null, status: 'manual' });
  }
  renderShapeUI();
});
$('#btn-addrow').addEventListener('click', () => {
  const last = draft.walk[draft.walk.length - 1];
  draft.walk.push({ dir: last ? nextDir(last.dir) : 'E', len: null, floor: last ? last.floor ?? null : null, status: 'manual' });
  renderShapeUI();
});
/** 右に曲がった向き（足すときの最初の案） */
function nextDir(d) { return { E: 'S', S: 'W', W: 'N', N: 'E' }[d] || 'E'; }
$$('[data-allfloor]').forEach((b) => b.addEventListener('click', () => {
  for (const r of draft.walk) r.floor = Number(b.dataset.allfloor);
  renderShapeUI();
}));

function faceOptions(ws, sel, empty) {
  const edges = ws && ws.ok ? ws.edges : [];
  return `<option value="">${empty}</option>` + edges.map((e) => `<option value="${e.id}"${sel === e.id ? ' selected' : ''}>${e.id}面（${DIR_JA[e.dir]}）</option>`).join('');
}
function renderFacesSelects(ws) {
  form.stairEdge.innerHTML = faceOptions(ws, draft.stair.face, 'まだ決めない');
  updateStairPos(ws);
  $('#ob-list').innerHTML = draft.obstacles.map((o, k) => {
    const e = ws.ok ? ws.edges.find((x) => x.id === o.face) : null;
    return `<div class="obrow" data-ob="${k}">`
      + `<select data-k="face" aria-label="よけたい物の面">${faceOptions(ws, o.face, 'どの面？')}</select>`
      + `<input data-k="name" value="${escapeHtml(o.name || '')}" placeholder="名前（配管など）">`
      + `<input data-k="from" inputmode="numeric" value="${o.from ?? ''}" placeholder="${e ? `${DIR_JA[startDirOf(e)]}の端から mm` : '端から mm'}">`
      + `<input data-k="width" inputmode="numeric" value="${o.width ?? ''}" placeholder="幅 mm">`
      + `<button type="button" class="ib del" data-act="delob">✕ このよけたい物を消す</button></div>`;
  }).join('');
}
$('#ob-list').addEventListener('change', (e) => {
  const row = e.target.closest('.obrow');
  if (!row) return;
  const o = draft.obstacles[Number(row.dataset.ob)];
  const k = e.target.dataset.k;
  if (k === 'face') o.face = e.target.value;
  if (k === 'name') o.name = e.target.value.trim();
  if (k === 'from') o.from = num(e.target.value);
  if (k === 'width') o.width = num(e.target.value);
  if (k === 'face') renderFacesSelects(lastWS);
});
$('#ob-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="delob"]');
  if (!b) return;
  draft.obstacles.splice(Number(b.closest('.obrow').dataset.ob), 1);
  renderFacesSelects(lastWS);
});
$('#btn-addob').addEventListener('click', () => {
  draft.obstacles.push({ face: '', from: null, width: null, name: '' });
  renderFacesSelects(lastWS);
});
function updateStairPos(ws) {
  const e = ws && ws.ok ? ws.edges.find((x) => x.id === form.stairEdge.value) : null;
  const cur = draft.stair.pos || 'center';
  const list = [['center', '中央'], ...(e ? [['start', posText(e, 'start')], ['end', posText(e, 'end')]] : [])];
  form.stairPos.innerHTML = list.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('');
}
form.stairEdge.addEventListener('change', () => { draft.stair = { face: form.stairEdge.value, pos: 'center' }; updateStairPos(lastWS); });
form.stairPos.addEventListener('change', () => { draft.stair.pos = form.stairPos.value; });

/** ② の内容 → 状態。形が決まらなければ null（理由を画面に出す） */
function readForm() {
  const ws = walkToShape(draft.walk);
  if (!ws.ok) return { error: (ws.problems || []).join(' ') || '形が決まりません' };
  if (Object.keys(ws.solve.computed).length) return { error: '空欄の長さを入力するか、「計算した長さを表に入れる」を押して確かめてください。' };
  const s = newState();
  s.source = draft.source;
  s.siteName = form.siteName.value.trim();
  s.shape = ws.shape;
  for (const [id, f] of Object.entries(ws.faceFloors)) if (f) s.floors[id] = f;
  s.hanareAll = num(form.hanare.value);
  s.hanareAssumed = s.hanareAll != null && form.hanareAssumed.checked;
  for (const o of draft.obstacles) {
    if (o.face && o.from != null && o.width) s.obstacles.push({ edge: o.face, from: o.from, width: o.width, name: o.name || '障害物' });
  }
  s.stair.edge = form.stairEdge.value || null;
  s.stair.pos = form.stairPos.value || 'center';
  return { state: s, ws };
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const r = readForm();
  if (r.error) {
    $('#submit-msg').hidden = false;
    $('#submit-msg').textContent = `まだ図面にできません：${r.error}`;
    $('#shape-preview').scrollIntoView({ block: 'center' });
    return;
  }
  $('#submit-msg').hidden = true;
  const s = r.state;
  state = s;
  history = [];
  messages = [];
  const edges = buildEdges(s.shape);
  const read = [];
  read.push(`${edges.length}面の家（${edges.map((x) => `${x.id}${fmt(x.len)}`).join('・')}）`);
  if (s.hanareAll != null) read.push(`離れ${fmt(s.hanareAll)}${s.hanareAssumed ? '（目安）' : ''}`);
  const fl = edges.filter((x) => s.floors[x.id]).map((x) => `${x.id}${s.floors[x.id]}`);
  if (fl.length) read.push(`階 ${fl.join('・')}`);
  for (const ob of s.obstacles) read.push(`${ob.name} ${ob.edge}面`);
  if (s.stair.edge) read.push(`階段 ${s.stair.edge}面`);
  bot(`受け取りました：${read.join('、')}。\n足場はシンワキャッチャーAタイプで描きます。`);
  const open = [...(draft.questions || [])];
  const lost = draft.obstacles.filter((o) => !(o.face && o.from != null && o.width));
  if (lost.length) open.push(`よけたい物「${lost.map((o) => o.name || '？').join('・')}」は、面・端から・幅のどれかが空なので入れていません`);
  if (open.length) bot(`読み取りで確かめたいこと（図面は進めます。違っていたら直してください）：\n${open.map((q) => '・' + q).join('\n')}`, { q: true });
  refresh(true);
  go('scr-draw');
});

// ---------- ローカルの読み取り（127.0.0.1 で tools/trace_server.py を動かしたときだけ） ----------
async function checkAI() {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  try {
    const r = await fetch('api/health', { cache: 'no-store' });
    const j = await r.json();
    aiAvailable = !!(j && j.ok);
    if (aiAvailable) $('#ai-note-pages').innerHTML = `このパソコンでは<b>写真の自動読み取りが使えます</b>（${escapeHtml(j.reader || '')}）`;
  } catch { aiAvailable = false; }
}
$('#btn-ai').addEventListener('click', async () => {
  const file = photoFile;
  if (!file) return;
  const btn = $('#btn-ai');
  btn.disabled = true;
  $('#ai-msg').textContent = '読み取り中…（1〜3分。この画面のまま待ってください）';
  try {
    const r = await fetch('api/trace', { method: 'POST', headers: { 'Content-Type': file.type || 'image/jpeg' }, body: file });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    if (photoFile !== file) return;
    if (validateTrace(j).length) throw new Error('読み取りの形式が合いません');
    loadTrace(j, $('#photo').src, null);
    $('#ai-msg').textContent = '読み取りました。下の表を確かめて、違う所を直してください。';
  } catch (err) {
    if (photoFile !== file) return;
    $('#ai-msg').textContent = `読み取れませんでした（${err.message}）。表に手で入れてください。`;
  } finally { btn.disabled = false; }
});
checkAI();

// ---------- ③ 図面・チャット ----------
function bot(text, extra = {}) { messages.push({ who: 'bot', text, ...extra }); }
function user(text) { messages.push({ who: 'user', text }); }

function refresh(askNext) {
  const layout = compute(state);
  lastSvg = renderSVG(state, layout);
  $('#btn-svg').disabled = false;
  $('#btn-png').disabled = false;
  $('#drawing').innerHTML = lastSvg;
  applyZoom();
  const items = [
    ...layout.questions.map((q) => ({ level: 'block', text: '質問：' + q.text.split('。')[0] })),
    ...layout.issues,
    { level: 'info', text: '断面の小さな図・階段の立体図はまだ描きません' },
  ];
  $('#issue-list').innerHTML = items.map((i) => `<li class="${i.level}">${escapeHtml(i.text)}</li>`).join('');
  $('#issue-count').textContent = `（${items.length}）`;
  currentQ = layout.questions[0] || null;
  if (askNext) {
    if (currentQ) {
      bot(currentQ.text, { q: true, detail: currentQ.details ? currentQ.choices.map((c, i) => (currentQ.details[i] ? `${c} → ${currentQ.details[i]}` : '')).filter(Boolean).join('\n') : '' });
    } else if (layout.ready) {
      bot(`図面ができました。\n${faceSummary(layout).join('\n')}\n直したいときは、下のボタンを押すか文字で書いてください。`);
    }
  }
  renderChat();
  save();
}

function renderChat() {
  $('#chat').innerHTML = messages.slice(-30).map((m) =>
    `<div class="msg ${m.who}${m.q ? ' q' : ''}">${escapeHtml(m.text)}${m.detail ? `<span class="detail">${escapeHtml(m.detail)}</span>` : ''}</div>`).join('');
  $('#quick').innerHTML = currentQ && currentQ.choices ? currentQ.choices.map((c) => `<button class="chip">${escapeHtml(c)}</button>`).join('') : '';
  $$('#quick .chip').forEach((b) => b.addEventListener('click', () => send(b.textContent)));
}

function send(text) {
  text = text.trim();
  if (!text) return;
  user(text);
  if (/②|形を直す|辺を直す|壁を直す/.test(text)) {
    bot('② 確かめる で、壁の向きと長さを直してください。直したら「③ 図面をつくる」をもう一度押します。');
    renderChat();
    setDraft(draftFromState(state));
    go('scr-trace');
    return;
  }
  if (/^(元に戻|戻して|取り?消|アンドゥ|undo)/i.test(text)) {
    if (history.length) { state = history.pop(); bot('1つ前に戻しました。'); refresh(false); }
    else { bot('戻せるものがありません。'); renderChat(); }
    scrollChat();
    return;
  }
  const r = handle(state, text);
  if (r.changed) {
    history.push(clone(state));
    state = r.state;
    bot(r.reply);
    refresh(true);
  } else {
    bot(r.reply);
    renderChat();
  }
  scrollChat();
}
function scrollChat() { setTimeout(() => $('#chat-form').scrollIntoView({ block: 'end', behavior: 'smooth' }), 50); }

$('#chat-form').addEventListener('submit', (e) => { e.preventDefault(); const i = $('#chat-in'); send(i.value); i.value = ''; });
$$('.examples .ex').forEach((b) => b.addEventListener('click', () => send(b.textContent)));

function applyZoom() {
  const svg = $('#drawing svg');
  if (svg) svg.style.width = `${zoom * 100}%`;
}
$$('[data-z]').forEach((b) => b.addEventListener('click', () => {
  const d = Number(b.dataset.z);
  zoom = d === 0 ? 1 : Math.max(1, Math.min(6, zoom * (d > 0 ? 1.5 : 1 / 1.5)));
  applyZoom();
}));

// ---------- 書き出し（クライアントサイド） ----------
function fileBase() { return `足場平面図_${(state.siteName || '試作').replace(/[\\/:*?"<>|\s]/g, '')}`; }
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
$('#btn-svg').addEventListener('click', () => download(new Blob([lastSvg], { type: 'image/svg+xml' }), fileBase() + '.svg'));
$('#btn-png').addEventListener('click', () => {
  const W = 3508, H = 2480; // A4横 300dpi 相当
  const name = fileBase() + '.png';
  const svg = lastSvg.replace(/width="[^"]*" height="[^"]*"/, `width="${W}" height="${H}"`);
  const img = new Image();
  const fail = () => {
    bot('画像の保存に失敗しました。となりの「SVG」で保存してください。');
    renderChat();
    scrollChat();
  };
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (!g) { fail(); return; }
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.drawImage(img, 0, 0, W, H);
    c.toBlob((b) => { if (b) download(b, name); else fail(); }, 'image/png');
  };
  img.onerror = fail;
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
});

// ---------- 保存・再開 ----------
function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify({ state, messages: messages.slice(-30) })); } catch { /* 容量など */ }
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved && saved.state) {
    $('#resume-box').hidden = false;
    $('#btn-resume').addEventListener('click', () => {
      state = saved.state; messages = saved.messages || []; history = [];
      refresh(false); go('scr-draw');
    });
  }
} catch { /* 無視 */ }

// ---------- デモ（スクリーンショット用）：?demo=totsu|kunoji|daikei|L（sample＝totsu）で見本を読み込み、質問に先頭の選択肢で答える ----------
const params = new URLSearchParams(location.search);
if (params.get('demo')) {
  const key = params.get('demo') === 'sample' ? 'totsu' : params.get('demo');
  useSample(key);
  if (params.get('step') !== 'trace') {
    form.requestSubmit();
    let guard = 0;
    while (currentQ && currentQ.choices && guard++ < 8) send(currentQ.choices[0]);
    for (const c of (params.get('cmd') || '').split('|').filter(Boolean)) send(c);
    if (params.get('view') === 'chat') setTimeout(() => $('#chat').scrollIntoView(), 100);
  }
}
window.__app = { get state() { return state; }, get draft() { return draft; }, send, compute: () => compute(state), HELP };

// サービスワーカー（簡易・任意）
if ('serviceWorker' in navigator && location.protocol !== 'file:' && params.get('nosw') == null) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
