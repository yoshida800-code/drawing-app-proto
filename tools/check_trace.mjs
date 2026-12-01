// 読み取り（トレースJSON）を検査し、正解と比べる。ずれは隠さず書き出す（見本用）。
// 使い方: node tools/check_trace.mjs assets/trace-x.json assets/truth-x.json [-o assets/trace-x.check.json]
import fs from 'node:fs';
import { validateTrace, compareTrace, walkToShape, traceToDraft } from '../js/outline.js';

const [readPath, truthPath] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('-') && all[i - 1] !== '-o');
const oi = process.argv.indexOf('-o');
const outPath = oi > 0 ? process.argv[oi + 1] : null;
const read = JSON.parse(fs.readFileSync(readPath, 'utf8'));
const truth = JSON.parse(fs.readFileSync(truthPath, 'utf8'));
const schemaErrors = validateTrace(read);
const truthErrors = validateTrace(truth);
const cmp = schemaErrors.length ? { ok: false, diffs: ['スキーマの問題があるので比べられません'], matched: {} } : compareTrace(read, truth);
const shape = schemaErrors.length ? null : walkToShape(traceToDraft(read).walk);
const res = {
  read: readPath,
  truth: truthPath,
  reader: read.reader,
  schemaOk: schemaErrors.length === 0,
  schemaErrors,
  truthErrors,
  shapeOk: !!(shape && shape.ok),
  shapeProblems: shape ? [...(shape.problems || []), ...((shape.solve && shape.solve.warnings) || [])] : [],
  ok: cmp.ok && schemaErrors.length === 0,
  matched: cmp.matched,
  diffs: cmp.diffs,
  notes: cmp.notes || [],
  readerQuestions: read.questions || [],
};
const js = JSON.stringify(res, null, 1) + '\n';
if (outPath) fs.writeFileSync(outPath, js);
console.log(`${readPath}: ${res.ok ? '合格（正解と一致）' : '不一致あり'}  schema:${res.schemaOk ? 'OK' : 'NG'} 形:${res.shapeOk ? 'OK' : 'NG'}`);
for (const d of res.diffs) console.log('  - ' + d);
for (const n of res.notes) console.log('  （参考）' + n);
for (const q of res.readerQuestions) console.log('  ? ' + q);
