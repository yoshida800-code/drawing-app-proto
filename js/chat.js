// ルールベースの日本語チャット（直し・質問への答え）。AI は使わない。
import { SPANS, BANNED_SPANS, TEMP_SPANS, BRACKET_400, fmt, spanOptions, describeCount } from './span.js';
import {
  DIR_JA, clone, compute, faceLengths, buildEdges, faceName, posText, posFromDir, alongDirs, startDirOf, hanareOf,
} from './model.js';

const KANJI_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 壱: 1, 弐: 2 };
const DIR_OF = { 北: 'N', 東: 'E', 南: 'S', 西: 'W' };
// 面の指定：「B面」「Bの」「北面」
const FACE_RE = '([A-T]|北|東|南|西)';

export function normalize(text) {
  return String(text)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/(^|[^A-Za-z])([a-t])(?=面|の|を|は|に)/g, (m, p, c) => p + c.toUpperCase())
    .replace(/[，,、]/g, (m, off, s) => (/\d/.test(s[off - 1] || '') && /\d/.test(s[off + 1] || '') ? '' : ' '))
    .replace(/[．。]/g, ' ')
    .replace(/ｍｍ|mm|ミリ/gi, '')
    .replace(/[\s　]+/g, ' ')
    .trim();
}

function toInt(s) {
  if (s == null || s === '') return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (KANJI_NUM[s] != null) return KANJI_NUM[s];
  return null;
}

/** 「B」「北」→ 辺。方角が2つ以上の面に当たるときは聞き返す */
function resolveFace(edges, tok) {
  if (/^[A-T]$/.test(tok)) {
    const e = edges.find((x) => x.id === tok);
    return e ? { edge: e } : { ask: `${tok}面はありません。面は ${edges.map((x) => x.id).join('・')} です。` };
  }
  const d = DIR_OF[tok];
  const list = edges.filter((x) => x.dir === d);
  if (list.length === 1) return { edge: list[0] };
  if (!list.length) return { ask: `${tok}向きの面がありません。` };
  return { ask: `${tok}向きの面は ${list.map((x) => x.id + '面').join('と')} の${list.length}つあります。「${list[0].id}面」のように言ってください。` };
}

const SPAN_LIST = '1,800・1,200・900・600';

function badSpan(span) {
  if (BANNED_SPANS.includes(span)) return { type: 'reject', reply: '1,500 は使いません。1,800・1,200・900・600 から選んでください。' };
  if (span === BRACKET_400) return { type: 'ask', reply: '400 は「400ブラケット」で対応します（柱の間隔には使いません）。長さが合わないときは、角に自動で入れるか聞きます。' };
  if (TEMP_SPANS.includes(span)) return { type: 'ask', reply: `${span} は仮の部材（踏板なし）です。ちょうど割れないときだけ角に入れます。自分で増やすことはできません。` };
  return { type: 'ask', reply: `${fmt(span)} は使えません。${SPAN_LIST} から選んでください。` };
}

/**
 * 文を解釈してコマンドにする。edges は今の建物の辺（面の名前の解決に使う）。
 * 戻り値: {type:'...', ...}
 */
export function parse(input, edges = []) {
  const t = normalize(input);
  if (!t) return { type: 'unknown', reply: '何をしますか？' };
  let m;
  const face = (tok) => resolveFace(edges, tok);

  if (/^(元に戻|戻して|取り?消|アンドゥ|undo)/i.test(t)) return { type: 'undo' };
  if (/^(ヘルプ|help|使い方|何ができ|コマンド)/i.test(t)) return { type: 'help' };
  if (/(確認事項|要確認|確かめること)/.test(t) && t.length < 14) return { type: 'issues' };

  if (/1500/.test(t) && /(増|追加|足|入れ|中心|主体|使)/.test(t)) return badSpan(1500);

  // 斜めの壁の扱い（仮）
  if (/斜め/.test(t) && /(外側|まわ|回|直角|OK|よい|いい)/.test(t)) return { type: 'diagOk' };
  if (/(形|辺)を?直/.test(t)) return { type: 'ask', reply: '② 確かめる の画面で、辺の向きと長さを直してください（下の「②」を押します）。' };

  // 階段の向き
  if (/階段.*(向き|上り|昇り|のぼり).*(逆|反対|反転)/.test(t)) return { type: 'stairFlip' };
  // 階段の移動：「階段を南面の西寄りへ」「階段をC面の中央へ」
  if ((m = t.match(new RegExp(`階段を?\\s*${FACE_RE}面?(?:の)?\\s*(?:(北|東|南|西)寄り?|(中央|真ん中|中心|まんなか))?\\s*(?:へ|に|側)?`)))) {
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    const e = r.edge;
    let pos = 'center';
    if (m[2]) {
      pos = posFromDir(e, DIR_OF[m[2]]);
      if (!pos) return { type: 'ask', reply: `${faceName(e)}では「${m[2]}寄り」は言えません。${alongDirs(e).map((d) => DIR_JA[d] + '寄り').join('・')}・中央 のどれですか？` };
    }
    return { type: 'stair', edge: e.id, pos };
  }
  if (/階段/.test(t) && /(移|へ|に)/.test(t)) return { type: 'ask', reply: '階段をどの面のどこへ動かしますか？例：「階段をC面の中央へ」「階段を北面の東寄りへ」' };

  // 階（段数）
  if ((m = t.match(new RegExp(`${FACE_RE}面?\\s*(?:を|は|の階を?)?\\s*(\\d|[一二三])\\s*(?:階|段)`)))) {
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    const n = toInt(m[2]);
    if (!(n >= 1 && n <= 3)) return { type: 'ask', reply: '1階・2階・3階 のどれかで言ってください。' };
    return { type: 'floors', edges: [r.edge.id], n };
  }
  if ((m = t.match(/(?:段数|階数|全部|全面|すべて)\s*(?:を|は)?\s*(\d+|[一二三四五六七八九十])\s*(?:段|階)/)) || (m = t.match(/^(\d+|[一二三四五六七八九十])\s*(?:段|階)(?:建て)?(?:に|で|です|にして)?\s*$/))) {
    const n = toInt(m[1]);
    if (!n || n < 1 || n > 3) return { type: 'ask', reply: `「${m[1]}」は扱えません。1階・2階・3階 のどれかで言ってください。` };
    const all = /(段数|階数|全部|全面|すべて)/.test(t);
    return { type: 'floors', edges: all ? 'all' : 'missing', n };
  }

  // 割付の中心：「東面の割付を1200中心に」「C面を1200中心に」
  if ((m = t.match(new RegExp(`${FACE_RE}面?(?:の)?\\s*(?:割付|割り付け|スパン|組み方)?\\s*(?:を|は)?\\s*(\\d{3,4})\\s*(?:を)?\\s*(中心|主体|メイン|多め|多く)`)))) {
    const span = parseInt(m[2], 10);
    if (!SPANS.includes(span)) return badSpan(span);
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    return { type: 'prefer', edge: r.edge.id, span };
  }
  if ((m = t.match(new RegExp(`${FACE_RE}面?(?:の)?\\s*(?:割付|割り付け|組み方)\\s*(?:を)?\\s*(標準|ふつう|普通|元|自動|リセット|戻)`)))) {
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    return { type: 'resetFace', edge: r.edge.id };
  }
  if (/(全部|全面|すべて)の?(割付|組み方)を?(標準|ふつう|普通|元|自動|リセット)/.test(t)) return { type: 'resetAll' };

  // 「C面はこのまま（角に…）」：端の部材を使ってよい
  if ((m = t.match(new RegExp(`^${FACE_RE}面?(?:は)?\\s*このまま`)))) {
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    return { type: 'allowOdd', edge: r.edge.id };
  }

  // スパンの増減：「北面を900一つ増やす」「B面の600を1つ減らす」
  if ((m = t.match(new RegExp(`${FACE_RE}面?\\s*(?:を|の|に)?\\s*(\\d{3,4})\\s*(?:を|の|スパン)?\\s*(\\d+|[一二三四五])?\\s*(?:つ|個|本|スパン|枚|か所|ヶ所)?\\s*(増|追加|足|入|減|削|抜|へら)`)))) {
    const span = parseInt(m[2], 10);
    if (!SPANS.includes(span)) return badSpan(span);
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    const k = m[3] ? toInt(m[3]) : 1;
    const dec = /^(減|削|抜|へら)/.test(m[4]);
    return { type: dec ? 'removeSpan' : 'addSpan', edge: r.edge.id, span, k };
  }

  // 障害物
  if ((m = t.match(/(配管|室外機|エコキュート|給湯器|障害物|設備|\S+?)を?\s*(気にせず|無視)/))) return { type: 'ignoreObstacle', name: m[1] };
  if ((m = t.match(/(配管|室外機|エコキュート|給湯器|障害物|設備)を?\s*(消す|消して|削除|なし|無し)/))) return { type: 'removeObstacle', name: m[1] };
  if ((m = t.match(new RegExp(`${FACE_RE}面?の?\\s*(?:(北|東|南|西)の?端?から)?\\s*(\\d{2,5})\\s*(?:から)?\\s*幅\\s*(\\d{2,4})\\s*(?:に|の|で)?\\s*(配管|室外機|エコキュート|給湯器|障害物|設備)?`)))) {
    const r = face(m[1]);
    if (r.ask) return { type: 'ask', reply: r.ask };
    if (m[2] && DIR_OF[m[2]] !== startDirOf(r.edge) && posFromDir(r.edge, DIR_OF[m[2]]) !== 'end') {
      return { type: 'ask', reply: `${faceName(r.edge)}では「${m[2]}の端から」は言えません。${DIR_JA[startDirOf(r.edge)]}の端からの距離で言ってください。` };
    }
    let from = parseInt(m[3], 10);
    const width = parseInt(m[4], 10);
    if (m[2] && DIR_OF[m[2]] !== startDirOf(r.edge)) from = r.edge.len - from - width; // 反対の端から
    return { type: 'addObstacle', ob: { edge: r.edge.id, from, width, name: m[5] || '障害物' } };
  }

  // 離れ：「離れ900」「D面の離れ920」「北の離れ910 南の離れ910」
  const hs = [...t.matchAll(new RegExp(`(?:${FACE_RE}(?:面)?の?)?\\s*離れ\\s*(?:を|は)?\\s*(\\d{3,4})`, 'g'))];
  if (hs.length) {
    const set = {};
    let all = null;
    for (const h of hs) {
      const v = parseInt(h[2], 10);
      if (!h[1]) { all = v; continue; }
      if (/^[A-T]$/.test(h[1])) {
        const r = face(h[1]);
        if (r.ask) return { type: 'ask', reply: r.ask };
        set[r.edge.id] = v;
      } else {
        const list = edges.filter((x) => x.dir === DIR_OF[h[1]]);
        if (!list.length) return { type: 'ask', reply: `${h[1]}向きの面がありません。` };
        for (const e of list) set[e.id] = v; // 同じ向きの面が2つなら両方
      }
    }
    return { type: 'hanare', set, all };
  }

  // 建物寸法：「東西9100 南北7280」
  const bw = t.match(/東西\s*(?:は|を)?\s*(\d{4,5})/);
  const bd = t.match(/南北\s*(?:は|を)?\s*(\d{4,5})/);
  if (bw || bd) return { type: 'building', W: bw ? parseInt(bw[1], 10) : null, D: bd ? parseInt(bd[1], 10) : null };

  if ((m = t.match(/^(?:邸名|現場名|お客様名)\s*(?:は|を)?\s*(.+?)(?:に|で)?$/))) return { type: 'siteName', name: m[1] };

  if ((m = t.match(new RegExp(`${FACE_RE}面`)))) {
    return { type: 'ask', reply: `${m[1]}面をどうしますか？例：「${m[1]}面を900一つ増やす」「${m[1]}面を1200中心に」「${m[1]}面を2階に」` };
  }
  return {
    type: 'unknown',
    reply: 'すみません、分かりませんでした。下の点線のボタンを押すか、「北面を900一つ増やす」「階段をC面の中央へ」「E面を1階に」「元に戻す」のように書いてください。',
  };
}

export const HELP = [
  'できること（ボタンと同じ言い方でOK）：',
  '・北面を900一つ増やす（足場の長さはそのまま）',
  '・B面の600を一つ減らす',
  '・東面を1200中心に／東面の割付を標準に',
  '・階段をC面の中央へ／階段を北面の東寄りへ／階段の向きを逆に',
  '・E面を1階に／全部2階に',
  '・離れ900／D面の離れ920',
  '・B面の北から3000 幅800に配管／配管を消す',
  '・東西9100 南北7280（四角の建物の大きさ）',
  '・元に戻す／確認事項',
].join('\n');

/**
 * コマンドを状態に適用する（純関数）。戻り値: {state, reply, changed}
 */
export function apply(state, cmd) {
  const s = clone(state);
  const edges = buildEdges(s.shape);
  const E = (id) => edges.find((x) => x.id === id);
  switch (cmd.type) {
    case 'floors': {
      const ids = cmd.edges === 'all' ? edges.map((e) => e.id)
        : cmd.edges === 'missing' ? (edges.some((e) => !s.floors[e.id]) ? edges.filter((e) => !s.floors[e.id]).map((e) => e.id) : edges.map((e) => e.id))
          : cmd.edges;
      for (const id of ids) s.floors[id] = cmd.n;
      const which = ids.length === edges.length ? '全部の面' : ids.map((id) => id + '面').join('・');
      return { state: s, changed: true, reply: `${which}を${cmd.n}階にしました。${s.stair.edge && ids.includes(s.stair.edge) && cmd.n >= 2 ? `階段は1,800×${cmd.n}です。` : ''}` };
    }
    case 'stair': {
      s.stair.edge = cmd.edge;
      s.stair.pos = cmd.pos;
      return { state: s, changed: true, reply: `階段を${faceName(E(cmd.edge))}の${posText(E(cmd.edge), cmd.pos)}にしました。` };
    }
    case 'stairFlip': {
      if (!s.stair.edge) return { state, changed: false, reply: '階段がまだありません。先に「階段をC面の中央へ」などで置いてください。' };
      s.stair.flip = !s.stair.flip;
      return { state: s, changed: true, reply: '階段の上る向きを逆にしました。' };
    }
    case 'prefer': {
      const L = (faceLengths(s) || {})[cmd.edge];
      if (L == null) return { state, changed: false, reply: `${cmd.edge}面の長さがまだ決まっていません。` };
      const opts = spanOptions(L, { prefer: cmd.span });
      if (!opts.length || !(opts[0].count[cmd.span] > 0)) {
        return { state, changed: false, reply: `${faceName(E(cmd.edge))}（${fmt(L)}）では${fmt(cmd.span)}を使う組み方が作れません。` };
      }
      s.faceRules[cmd.edge] = { prefer: cmd.span };
      return { state: s, changed: true, reply: `${faceName(E(cmd.edge))}を${fmt(cmd.span)}中心にしました：${describeCount(compute(s).faces[cmd.edge].count)}（長さ${fmt(L)}はそのまま）` };
    }
    case 'resetFace': {
      s.faceRules[cmd.edge] = {};
      return { state: s, changed: true, reply: `${faceName(E(cmd.edge))}をふつうの組み方に戻しました。` };
    }
    case 'resetAll': {
      s.faceRules = {};
      return { state: s, changed: true, reply: '全部の面をふつうの組み方に戻しました。' };
    }
    case 'allowOdd': {
      s.faceRules[cmd.edge] = { ...(s.faceRules[cmd.edge] || {}), allowOdd: true };
      const f = compute(s).faces[cmd.edge];
      return { state: s, changed: true, reply: `${faceName(E(cmd.edge))}は長さを変えず、角に部材を入れました：${f.count ? describeCount(f.count) : '（組めません）'}。仮の部材は現場で確かめてください。` };
    }
    case 'addSpan':
    case 'removeSpan': {
      const L = (faceLengths(s) || {})[cmd.edge];
      if (L == null) return { state, changed: false, reply: `${cmd.edge}面の長さがまだ決まっていません。` };
      const name = faceName(E(cmd.edge));
      const rule = s.faceRules[cmd.edge] || {};
      const cur = compute(state).faces[cmd.edge]?.count || {};
      const now = cur[cmd.span] || 0;
      if (cmd.type === 'addSpan') {
        const want = now + cmd.k;
        const min = { ...(rule.min || {}), [cmd.span]: want };
        const opts = spanOptions(L, { min, prefer: rule.prefer });
        if (!opts.length) {
          return { state, changed: false, reply: `${name}の長さ${fmt(L)}のままでは${fmt(cmd.span)}を${want}つにできません。離れを変えますか？例：「${cmd.edge}面の離れ1000」` };
        }
        s.faceRules[cmd.edge] = { ...rule, min };
        const nc = compute(s).faces[cmd.edge].count;
        const why = (nc[cmd.span] || 0) > want ? `（${want}つだけより、本数が少なく1,800が多い組み方のため）` : '';
        return { state: s, changed: true, reply: `${name}の${fmt(cmd.span)}を${now}→${nc[cmd.span] || 0}にしました${why}：${describeCount(nc)}（長さ${fmt(L)}はそのまま）` };
      }
      if (now < cmd.k) return { state, changed: false, reply: `${name}には${fmt(cmd.span)}が${now}つしかありません。` };
      const want = now - cmd.k;
      const all = spanOptions(L, { extra: 8 }).filter((o) => (o.count[cmd.span] || 0) <= want);
      if (!all.length) return { state, changed: false, reply: `${name}で${fmt(cmd.span)}を減らす組み方が作れません。` };
      const pick = all[0].count;
      s.faceRules[cmd.edge] = { min: { ...pick }, fixed: true };
      return { state: s, changed: true, reply: `${name}の${fmt(cmd.span)}を${now}→${pick[cmd.span] || 0}にしました：${describeCount(pick)}（長さ${fmt(L)}はそのまま）` };
    }
    case 'hanare': {
      if (cmd.all != null) { s.hanareAll = cmd.all; s.hanare = {}; s.hanareAssumed = false; }
      for (const [id, v] of Object.entries(cmd.set)) s.hanare[id] = v;
      for (const id of Object.keys(s.faceRules)) if (s.faceRules[id].fixed) s.faceRules[id] = {};
      const parts = [];
      if (cmd.all != null) parts.push(`全部${fmt(cmd.all)}`);
      for (const [id, v] of Object.entries(cmd.set)) parts.push(`${id}面${fmt(v)}`);
      const vals = [cmd.all, ...Object.values(cmd.set)].filter((v) => v != null);
      const warn = vals.some((v) => v % 10 !== 0) ? '（一の位が0ではありません）' : '';
      return { state: s, changed: true, reply: `離れを ${parts.join('・')} にしました${warn}。` };
    }
    case 'addObstacle': {
      s.obstacles.push(cmd.ob);
      const e = E(cmd.ob.edge);
      return { state: s, changed: true, reply: `${faceName(e)}の${DIR_JA[startDirOf(e)]}の端から${fmt(cmd.ob.from)}に、幅${fmt(cmd.ob.width)}の${cmd.ob.name}を入れました。柱を立てず1,800でまたぎます。` };
    }
    case 'removeObstacle':
    case 'ignoreObstacle': {
      const ks = s.obstacles.map((o, k) => (o.name === cmd.name || cmd.name === '障害物' || cmd.name === '設備' ? k : -1)).filter((k) => k >= 0);
      if (!ks.length) return { state, changed: false, reply: `${cmd.name}は入っていません。` };
      if (cmd.type === 'ignoreObstacle') {
        s.ignoreObstacles = [...new Set([...s.ignoreObstacles, ...ks])];
        return { state: s, changed: true, reply: `${cmd.name}を気にせずに描きます（柱が当たるかもしれません。現場で確かめてください）。` };
      }
      s.obstacles = s.obstacles.filter((o, k) => !ks.includes(k));
      s.ignoreObstacles = [];
      return { state: s, changed: true, reply: `${cmd.name}を消しました。` };
    }
    case 'diagOk': {
      if (!(s.shape.diag || []).length) return { state, changed: false, reply: '斜めの壁はありません。' };
      s.diagOk = true;
      return { state: s, changed: true, reply: '斜めの壁は、外側に直角でまわして描きます（仮）。図面の「要確認」に入れました。' };
    }
    case 'building': {
      if (s.shape.type === 'poly') s.shape = { type: 'rect', W: null, D: null, cut: 'SW', cutW: null, cutD: null, points: null };
      if (cmd.W) s.shape.W = cmd.W;
      if (cmd.D) s.shape.D = cmd.D;
      return { state: s, changed: true, reply: `建物の大きさを 東西${fmt(s.shape.W ?? '?')}・南北${fmt(s.shape.D ?? '?')} にしました。` };
    }
    case 'siteName': {
      s.siteName = cmd.name;
      return { state: s, changed: true, reply: `お客様名を「${cmd.name}」にしました。` };
    }
    case 'help':
      return { state, changed: false, reply: HELP };
    case 'issues': {
      const l = compute(state);
      const lines = [...l.questions.map((q) => '？ ' + q.text), ...l.issues.map((i) => '・' + i.text)];
      return { state, changed: false, reply: lines.length ? lines.join('\n') : '確かめることはありません。' };
    }
    default:
      return { state, changed: false, reply: cmd.reply || 'すみません、分かりませんでした。' };
  }
}

/** parse + apply をまとめたもの（「元に戻す」は画面側で扱う） */
export function handle(state, text) {
  const cmd = parse(text, buildEdges(state.shape));
  const r = apply(state, cmd);
  return { ...r, cmd };
}

export { posText, posFromDir, hanareOf };
