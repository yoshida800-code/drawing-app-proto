// サンプル現調メモ → 質問に先頭の選択肢で答える → 作図 → sample-drawing.svg / .png（Chrome headless）
// 使い方: node tools/render_sample.mjs [--preset L|rect] [--cmd "北面を900一つ増やす|E面を2階に" --out 名前] [--chrome パス]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compute, faceSummary } from '../js/model.js';
import { handle } from '../js/chat.js';
import { renderSVG } from '../js/render.js';
import { sampleState, rectSampleState } from '../js/sample.js';
import { traceToState } from '../js/outline.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
// --preset totsu|kunoji|daikei（読み取り結果 assets/trace-*.json から）| L（前の見本）| rect
// --trace パス で任意のトレースJSONから
const preset = arg('--preset', 'totsu');
const tracePath = arg('--trace', ['totsu', 'kunoji', 'daikei'].includes(preset) ? `assets/trace-${preset}.json` : null);
let s;
if (tracePath) {
  const r = traceToState(JSON.parse(fs.readFileSync(path.join(root, tracePath), 'utf8')));
  if (!r.state) throw new Error('形が決まりません: ' + r.ws.problems.join(' '));
  s = r.state;
  console.log('入力:', tracePath, '（写真:', JSON.parse(fs.readFileSync(path.join(root, tracePath), 'utf8')).image.path, '）');
  for (const q of r.draft.questions) console.log('読み取りの確認:', q);
} else s = (preset === 'rect' ? rectSampleState() : sampleState()).state;
let l = compute(s);
let guard = 0;
while (l.questions.length && guard++ < 8) {
  const q = l.questions[0];
  console.log('質問:', q.text, '\n  答え:', q.choices[0]);
  s = handle(s, q.choices[0]).state;
  l = compute(s);
}
for (const c of (arg('--cmd', '') || '').split('|').filter(Boolean)) {
  const r = handle(s, c);
  console.log('チャット:', c, '\n  →', r.reply);
  s = r.state;
  l = compute(s);
}
const outName = arg('--out', { rect: 'sample-drawing-rect', L: 'sample-drawing-L', totsu: 'sample-drawing' }[preset] || `sample-drawing-${preset}`);
console.log(faceSummary(l).join('\n'));
for (const i of l.issues) console.log(`[${i.level}] ${i.text}`);
const W = 3508, H = 2480;
fs.writeFileSync(path.join(root, outName + '.svg'), renderSVG(s, l));
const tmp = path.join(root, '.tmp-render.svg');
fs.writeFileSync(tmp, renderSVG(s, l, { width: `${W}px`, height: `${H}px` }));
const chrome = arg('--chrome', 'google-chrome');
execFileSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--window-size=${W},${H}`,
  `--screenshot=${path.join(root, outName + '.png')}`, 'file://' + tmp], { stdio: 'ignore' });
fs.unlinkSync(tmp);
console.log(`wrote ${outName}.svg / ${outName}.png`);
