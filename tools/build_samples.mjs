// 見本の読み取り結果（assets/trace-*.json）と正解との比較（*.check.json）を、画面用の js/samples.js にまとめる。
// 使い方: node tools/build_samples.mjs   （先に tools/trace_memo.py で読み取っておく）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIST = [
  { key: 'totsu', name: '凸字の家' },
  { key: 'kunoji', name: 'ずれた家（くの字）' },
  { key: 'daikei', name: '台形の家（斜め）' },
];
const out = LIST.map(({ key, name }) => {
  const trace = JSON.parse(fs.readFileSync(path.join(root, `assets/trace-${key}.json`), 'utf8'));
  const c = JSON.parse(fs.readFileSync(path.join(root, `assets/trace-${key}.check.json`), 'utf8'));
  return { key, name, trace, check: { ok: c.ok, diffs: [...c.diffs, ...(c.notes || []).map((n) => '（参考）' + n)], reader: c.reader } };
});
const js = '// 自動生成: tools/build_samples.mjs（見本メモの読み取り結果。架空データ。ローカルの AI CLI で前もって読み取ったもの）\n'
  + `export const SAMPLES = ${JSON.stringify(out, null, 1)};\n`;
fs.writeFileSync(path.join(root, 'js/samples.js'), js);
console.log('wrote js/samples.js', out.map((x) => `${x.key}:${x.check.ok ? '一致' : 'ずれあり'}`).join(' '));
