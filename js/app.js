// 画面の制御（① 写真 → ② 確かめる → ③ 図面・チャット）
import { newState, compute, clone, buildEdges, shapeProblem, faceSummary, DIR_JA, posText, startDirOf, CUT_JA } from './model.js';
import { handle, HELP } from './chat.js';
import { renderSVG } from './render.js';
import { SAMPLE_MEMO } from './sample-trace.js';
import { sampleState } from './sample.js';
import { fmt } from './span.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const LS_KEY = 'scaffold-proto-v2';

let state = newState();
let draft = newState(); // ② の画面で入力中の状態
let history = [];
let messages = []; // {who:'bot'|'user', text, q?:bool, detail?}
let currentQ = null;
let zoom = 1;
let photoZoom = 1;
let lastSvg = '';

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
  const reader = new FileReader();
  reader.onload = () => {
    showPhoto(reader.result, null);
    const s = newState();
    s.source = 'photo';
    fillForm(s, {});
    $('#ocr-note').hidden = false;
    go('scr-trace');
  };
  reader.readAsDataURL(file);
}
$('#in-camera').addEventListener('change', (e) => loadPhotoFile(e.target.files[0]));
$('#in-photo').addEventListener('change', (e) => loadPhotoFile(e.target.files[0]));

$('#btn-sample').addEventListener('click', () => useSample());
$('#btn-manual').addEventListener('click', () => {
  const s = newState();
  s.source = 'manual';
  showPhoto(null, null);
  fillForm(s, {});
  $('#ocr-note').hidden = true;
  go('scr-trace');
});

function useSample() {
  // 見本：分かっている値で「読み取った後」の状態を再現（画像認識はしていない）
  const { state: s, status } = sampleState();
  showPhoto(SAMPLE_MEMO.src, SAMPLE_MEMO);
  fillForm(s, status);
  $('#ocr-note').hidden = true;
  go('scr-trace');
}

function valueText(f) {
  const v = f.value;
  if (v == null) return '？';
  if (f.key === 'shape') return v.type === 'L' ? `L字（${CUT_JA[v.cut]}が欠け）` : '四角';
  if (f.key === 'floors') return '右2F・左1F';
  if (f.key === 'stair') return `${v.edge}面 中央`;
  if (f.key === 'obstacle') return `${v.edge}面 幅${fmt(v.width)}`;
  if (typeof v === 'number') return fmt(v);
  return String(v);
}

function showPhoto(src, trace) {
  const img = $('#photo');
  const ov = $('#photo-overlay');
  img.onload = null;
  photoZoom = 1;
  $('#photo-inner').style.width = '100%';
  ov.innerHTML = '';
  $('#photo-wrap').hidden = !src;
  $('.zoomrow').hidden = !src;
  if (!src) return;
  if (trace) {
    ov.setAttribute('viewBox', `0 0 ${trace.width} ${trace.height}`);
    const col = { read: '#1a7f37', assumed: '#d9822b', unreadable: '#c00000' };
    ov.innerHTML = trace.fields.filter((f) => f.key !== 'shape').map((f) => {
      const [x, y, w, h] = f.box;
      const c = col[f.status];
      const label = `${f.label}：${valueText(f)}`;
      const lw = label.length * 22 + 16;
      const lx = Math.max(0, Math.min(x, trace.width - lw));
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" fill-opacity=".10" stroke="${c}" stroke-width="4" rx="8"/>`
        + `<rect x="${lx}" y="${y - 34}" width="${lw}" height="32" fill="${c}" rx="6"/>`
        + `<text x="${lx + 8}" y="${y - 10}" font-size="22" fill="#fff" font-family="sans-serif">${escapeHtml(label)}</text>`;
    }).join('');
  } else {
    img.onload = () => ov.setAttribute('viewBox', `0 0 ${img.naturalWidth} ${img.naturalHeight}`);
  }
  img.src = src;
}
$$('[data-pz]').forEach((b) => b.addEventListener('click', () => {
  photoZoom = Math.max(1, Math.min(4, photoZoom + Number(b.dataset.pz) * 0.5));
  $('#photo-inner').style.width = `${photoZoom * 100}%`;
}));

// ---------- ② 確かめる ----------
const ST_TEXT = { read: '読めた', assumed: '目安', unreadable: '読めない', manual: '入力' };
const form = $('#trace-form');

function fillForm(s, status) {
  draft = clone(s);
  form.siteName.value = s.siteName || '';
  form.shapeType.value = s.shape.type === 'L' ? 'L' : 'rect';
  form.W.value = s.shape.W ?? '';
  form.D.value = s.shape.D ?? '';
  form.cut.value = s.shape.cut || 'SW';
  form.cutW.value = s.shape.cutW ?? '';
  form.cutD.value = s.shape.cutD ?? '';
  form.hanare.value = s.hanareAll ?? '';
  form.hanareAssumed.checked = !!s.hanareAssumed;
  const ob = s.obstacles[0];
  form.obName.value = ob ? ob.name : '';
  form.obFrom.value = ob ? ob.from : '';
  form.obWidth.value = ob ? ob.width : '';
  renderShapeUI({ obEdge: ob ? ob.edge : '', stairEdge: s.stair.edge || '', stairPos: s.stair.pos || 'center' });
  $$('.st').forEach((el) => {
    const v = status[el.dataset.st];
    el.className = 'st' + (v ? ' ' + v : '');
    el.textContent = v ? ST_TEXT[v] : '';
  });
}

function num(v) {
  const t = String(v).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s]/g, '');
  return /^\d+$/.test(t) ? parseInt(t, 10) : null;
}

function readShape() {
  return {
    type: form.shapeType.value === 'L' ? 'L' : 'rect',
    W: num(form.W.value), D: num(form.D.value),
    cut: form.cut.value, cutW: num(form.cutW.value), cutD: num(form.cutD.value), points: null,
  };
}

/** 形のミニ図（面の名前と長さ） */
function previewSVG(edges) {
  if (!edges.length) return '';
  const xs = edges.map((e) => e.p0[0]), ys = edges.map((e) => e.p0[1]);
  const W = Math.max(...xs) - Math.min(...xs), D = Math.max(...ys) - Math.min(...ys);
  const pad = Math.max(W, D) * 0.16;
  const vb = `${Math.min(...xs) - pad} ${Math.min(...ys) - pad} ${W + pad * 2} ${D + pad * 2}`;
  const fs = Math.max(W, D) * 0.055;
  let g = `<polygon points="${edges.map((e) => e.p0.join(',')).join(' ')}" fill="#eef4fb" stroke="#1f4e79" stroke-width="${fs * 0.15}"/>`;
  for (const e of edges) {
    const mx = (e.p0[0] + e.p1[0]) / 2, my = (e.p0[1] + e.p1[1]) / 2;
    const o = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[e.dir];
    const fl = draft.floors[e.id];
    g += `<text x="${mx + o[0] * fs * 1.6}" y="${my + o[1] * fs * 1.6 + fs * 0.35}" font-size="${fs}" text-anchor="middle" font-weight="700" fill="#1f4e79">${e.id}</text>`;
    g += `<text x="${mx - o[0] * fs * 1.5}" y="${my - o[1] * fs * 1.5 + fs * 0.35}" font-size="${fs * 0.8}" text-anchor="middle" fill="#333">${fmt(e.len)}${fl ? ` ${fl}階` : ''}</text>`;
  }
  g += `<text x="${Math.min(...xs) - pad * 0.6}" y="${Math.min(...ys) - pad * 0.3}" font-size="${fs}" fill="#555">↑北</text>`;
  return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}

function renderShapeUI(keep = {}) {
  draft.shape = readShape();
  $('#l-fields').hidden = draft.shape.type !== 'L';
  const edges = buildEdges(draft.shape);
  const prob = shapeProblem(draft.shape);
  $('#shape-msg').textContent = prob ? `※ ${prob}` : `面は ${edges.map((e) => e.id).join('・')} の${edges.length}つ（北の面から時計回り）`;
  $('#shape-preview').innerHTML = previewSVG(edges);
  const opts = (sel) => '<option value="">？</option>' + [1, 2, 3].map((n) => `<option value="${n}"${sel === n ? ' selected' : ''}>${n}階</option>`).join('');
  $('#edge-table').innerHTML = edges.length
    ? '<tr><th>面</th><th>向き</th><th>壁の長さ</th><th>階</th></tr>' + edges.map((e) => `<tr><td class="eid">${e.id}</td><td>${DIR_JA[e.dir]}</td><td>${fmt(e.len)}</td><td><select data-floor="${e.id}" aria-label="${e.id}面の階">${opts(draft.floors[e.id] ?? null)}</select></td></tr>`).join('')
    : '';
  $$('#edge-table select').forEach((sel) => sel.addEventListener('change', () => {
    draft.floors[sel.dataset.floor] = num(sel.value);
    $('#shape-preview').innerHTML = previewSVG(edges);
  }));
  const ob = keep.obEdge ?? form.obEdge.value;
  form.obEdge.innerHTML = '<option value="">どの面？</option>' + edges.map((e) => `<option value="${e.id}"${ob === e.id ? ' selected' : ''}>${e.id}面（${DIR_JA[e.dir]}）</option>`).join('');
  const st = keep.stairEdge ?? form.stairEdge.value;
  form.stairEdge.innerHTML = '<option value="">まだ決めない</option>' + edges.map((e) => `<option value="${e.id}"${st === e.id ? ' selected' : ''}>${e.id}面（${DIR_JA[e.dir]}）</option>`).join('');
  updateStairPos(keep.stairPos);
  updateObHint();
}
function updateStairPos(keepPos) {
  const e = buildEdges(draft.shape).find((x) => x.id === form.stairEdge.value);
  const cur = keepPos ?? form.stairPos.value ?? 'center';
  const list = [['center', '中央'], ...(e ? [['start', posText(e, 'start')], ['end', posText(e, 'end')]] : [])];
  form.stairPos.innerHTML = list.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('');
}
function updateObHint() {
  const e = buildEdges(draft.shape).find((x) => x.id === form.obEdge.value);
  $('#ob-hint').textContent = e ? `「端から」は ${e.id}面の${DIR_JA[startDirOf(e)]}の端（壁の角）からの距離です。その間には柱を立てず、1,800でまたぎます。` : 'その間には柱を立てず、1,800でまたぎます。';
}
for (const n of ['shapeType', 'W', 'D', 'cut', 'cutW', 'cutD']) {
  const els = form.querySelectorAll(`[name="${n}"]`);
  els.forEach((el) => el.addEventListener(el.tagName === 'SELECT' || el.type === 'radio' ? 'change' : 'input', () => renderShapeUI()));
}
form.stairEdge.addEventListener('change', () => updateStairPos('center'));
form.obEdge.addEventListener('change', updateObHint);
$$('[data-allfloor]').forEach((b) => b.addEventListener('click', () => {
  for (const e of buildEdges(draft.shape)) draft.floors[e.id] = Number(b.dataset.allfloor);
  renderShapeUI();
}));

function readForm() {
  const s = newState();
  s.source = draft.source;
  s.siteName = form.siteName.value.trim();
  s.shape = readShape();
  const edges = buildEdges(s.shape);
  for (const e of edges) if (draft.floors[e.id]) s.floors[e.id] = draft.floors[e.id];
  s.hanareAll = num(form.hanare.value);
  s.hanareAssumed = s.hanareAll != null && form.hanareAssumed.checked;
  const ob = { edge: form.obEdge.value, from: num(form.obFrom.value), width: num(form.obWidth.value), name: form.obName.value.trim() || '障害物' };
  if (ob.edge && ob.from != null && ob.width) s.obstacles.push(ob);
  s.stair.edge = form.stairEdge.value || null;
  s.stair.pos = form.stairPos.value || 'center';
  return s;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const s = readForm();
  state = s;
  history = [];
  messages = [];
  const edges = buildEdges(s.shape);
  const read = [];
  if (edges.length) read.push(`${s.shape.type === 'L' ? 'L字' : '四角'}の家（東西${fmt(s.shape.W)}・南北${fmt(s.shape.D)}）`);
  if (s.hanareAll != null) read.push(`離れ${fmt(s.hanareAll)}${s.hanareAssumed ? '（目安）' : ''}`);
  const fl = edges.filter((x) => s.floors[x.id]).map((x) => `${x.id}${s.floors[x.id]}`);
  if (fl.length) read.push(`階 ${fl.join('・')}`);
  for (const ob of s.obstacles) read.push(`${ob.name} ${ob.edge}面`);
  if (s.stair.edge) read.push(`階段 ${s.stair.edge}面`);
  bot(`受け取りました：${read.join('、') || '（なし）'}。\n足場はシンワキャッチャーAタイプで描きます。`);
  refresh(true);
  go('scr-draw');
});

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

// ---------- デモ（スクリーンショット用）：?demo=sample でサンプルを読み込み、質問に先頭の選択肢で答える ----------
const params = new URLSearchParams(location.search);
if (params.get('demo') === 'sample') {
  useSample();
  if (params.get('step') !== 'trace') {
    form.requestSubmit();
    let guard = 0;
    while (currentQ && currentQ.choices && guard++ < 8) send(currentQ.choices[0]);
    for (const c of (params.get('cmd') || '').split('|').filter(Boolean)) send(c);
    if (params.get('view') === 'chat') setTimeout(() => $('#chat').scrollIntoView(), 100);
  }
}
window.__app = { get state() { return state; }, send, compute: () => compute(state), HELP };

// サービスワーカー（簡易・任意）
if ('serviceWorker' in navigator && location.protocol !== 'file:' && params.get('nosw') == null) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
