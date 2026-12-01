#!/usr/bin/env python3
"""手書きの現調メモの写真を、ローカルの AI CLI（claude、無ければ codex）で読み取り、
トレースJSON（schema: scaffold-memo-trace/1）を出す。ローカル専用。

  python3 tools/trace_memo.py 写真.png                 # 標準出力に JSON
  python3 tools/trace_memo.py 写真.png -o assets/trace-x.json
  python3 tools/trace_memo.py 写真.png --reader codex  # codex を使う
  python3 tools/trace_memo.py 写真.png --truth assets/truth-x.json   # 正解と比べる（見本用。node が必要）

・認証は CLI に任せる（このスクリプトは APIキー・トークン・認証ファイルを読まない／書かない）。
・写真は一時フォルダにコピーしてから CLI に渡す（CLI にはリポジトリを見せない）。claude には Read だけ許す。
・読み取った値は直さない。分からない所は null と questions に入れてもらう。
"""
import argparse, datetime, json, os, pathlib, re, shutil, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCHEMA = 'scaffold-memo-trace/1'

PROMPT = """あなたは足場屋の現調メモ（手書き）の読み取り係です。画像ファイル {name} を Read ツールで開いて読み、JSON だけを出してください（説明文やコードブロック記号は不要）。

読むもの：
1. 建物の外形。上から見た略図の外周を、北西の角（いちばん左上の角）から時計回り（右回り）に1辺ずつ。
   各辺は「進む向き」と「書いてある長さ（mm）」。向きは E(東へ=右) S(南へ=下) W(西へ=左) N(北へ=上)、斜めの辺は SE SW NW NE。
   北の矢印が上でなければ、北を上として向きを決めてください。
   長さが書いていない・読めない辺は len を null にし、questions に書く。計算で出せても、書いていない数字は入れない。
   書き直し（線で消した数字）がある時は、消していない方を読み、note に書く。
2. 階：その辺が何階建ての部分の壁か（1/2/3）。分からなければ null。「総2F」なら全部2。
3. 離れ（壁から足場まで）：数字と「くらい・程度」が付いているか（approx）。無ければ null。
4. よけたい物（配管・室外機・給湯器など）：どの辺（edges の番号、0から）、どちらの端から（fromSide: N/E/S/W）、何mm（from）、幅（width）、名前。
5. 階段：どの辺（番号）、位置（center / start / end、または N/E/S/W 寄り）。
6. 邸名（あれば）。
7. 写真の上の位置：各辺の長さの文字の枠 box=[x,y,w,h]（ピクセル、画像の左上が原点）と、外形の各頂点のピクセル座標 points_px（edges と同じ順、各辺の始点）。だいたいでよい。
8. 自信のない所・分からない所は、短い日本語で questions に入れる（推測で埋めない）。

出す JSON の形（この通りのキー）：
{{
 "schema": "{schema}",
 "siteName": {{"value": "…" または null, "status": "read"}},
 "north": {{"value": "up" | "down" | "left" | "right" | null, "status": "read"}},
 "outline": {{
   "start": "どこから始めたか",
   "edges": [{{"dir": "E", "len": 4800, "floor": 2, "status": "read" | "unclear" | "unreadable", "text": "書いてある文字", "box": [x,y,w,h] または null, "note": ""}}],
   "points_px": [[x,y], ...]
 }},
 "hanare": {{"value": 900 または null, "approx": true/false, "status": "read" | "assumed" | "unreadable", "text": "…", "box": [x,y,w,h] または null}},
 "obstacles": [{{"edge": 3, "from": 2000, "fromSide": "N", "width": 900, "name": "室外機", "status": "read", "text": "…", "box": [x,y,w,h]}}],
 "stair": {{"edge": 4, "pos": "center", "status": "read", "text": "…", "box": [x,y,w,h]}} または null,
 "questions": ["…"]
}}
"""


def find_reader(pref):
    order = [pref] if pref != 'auto' else ['claude', 'codex']
    for r in order:
        if shutil.which(r):
            return r
    return None


def run_claude(img, timeout):
    prompt = PROMPT.format(name='./' + img.name, schema=SCHEMA)
    cmd = ['claude', '-p', prompt, '--tools', 'Read', '--allowedTools', 'Read', '--permission-mode', 'dontAsk']
    p = subprocess.run(cmd, cwd=img.parent, capture_output=True, text=True, timeout=timeout)
    if p.returncode != 0 or not p.stdout.strip():
        # 権限まわりで失敗したときだけ、指示どおりのフラグで再試行（使える道具は Read だけに絞ったまま）
        cmd = ['claude', '-p', prompt, '--tools', 'Read', '--dangerously-skip-permissions']
        p = subprocess.run(cmd, cwd=img.parent, capture_output=True, text=True, timeout=timeout)
    return p.stdout, p.returncode, p.stderr[-2000:]


def run_codex(img, timeout):
    prompt = PROMPT.format(name='（添付した画像）', schema=SCHEMA).replace('Read ツールで開いて', '')
    out = img.parent / 'last.txt'
    cmd = ['codex', 'exec', '--skip-git-repo-check', '-s', 'read-only', '-i', str(img), '-o', str(out), prompt]
    p = subprocess.run(cmd, cwd=img.parent, capture_output=True, text=True, timeout=timeout, stdin=subprocess.DEVNULL)
    text = out.read_text(encoding='utf8') if out.exists() else p.stdout
    return text, p.returncode, p.stderr[-2000:]


def extract_json(text):
    m = re.search(r'```(?:json)?\s*(\{.*\})\s*```', text, re.S)
    if m:
        text = m.group(1)
    i, j = text.find('{'), text.rfind('}')
    if i < 0 or j < 0:
        raise ValueError('JSON が見つかりません')
    return json.loads(text[i:j + 1])


def to_int(v):
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return int(round(v))
    if isinstance(v, str):
        t = re.sub(r'[,，\s]', '', v)
        return int(t) if t.isdigit() else None
    return None


def normalize(raw, image_rel, w, h, reader, elapsed):
    """CLI の出力を、スキーマに合う形に整える（値の意味は変えない。型だけそろえる）"""
    t = dict(raw)
    t['schema'] = SCHEMA
    t['image'] = {'path': image_rel, 'width': w, 'height': h}
    t['reader'] = {'kind': f'{reader}-cli', 'at': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
                   'seconds': round(elapsed, 1), 'note': 'tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）'}
    ol = t.get('outline') or {}
    edges = []
    for e in ol.get('edges') or []:
        e = dict(e)
        e['dir'] = str(e.get('dir', '')).upper()
        e['len'] = to_int(e.get('len'))
        fl = to_int(e.get('floor'))
        e['floor'] = fl if fl in (1, 2, 3) else None
        if e.get('status') not in ('read', 'unclear', 'unreadable', 'computed', 'assumed', 'manual'):
            e['status'] = 'read' if e['len'] else 'unreadable'
        edges.append(e)
    ol['edges'] = edges
    if ol.get('points_px') is not None and len(ol['points_px']) != len(edges):
        t.setdefault('questions', []).append('写真の上の頂点の位置が辺の数と合わないので、重ね表示は使いません')
        ol['points_px'] = None
    t['outline'] = ol
    h_ = t.get('hanare') or {}
    if h_:
        h_['value'] = to_int(h_.get('value'))
        h_['approx'] = bool(h_.get('approx'))
    t['hanare'] = h_ or None
    obs = []
    for o in t.get('obstacles') or []:
        o = dict(o)
        for k in ('edge', 'from', 'width'):
            o[k] = to_int(o.get(k))
        if o.get('fromSide') not in ('N', 'E', 'S', 'W'):
            o['fromSide'] = None
        if o['edge'] is not None and 0 <= o['edge'] < len(edges):
            obs.append(o)
        else:
            t.setdefault('questions', []).append(f"よけたい物「{o.get('name', '？')}」がどの辺か分かりません")
    t['obstacles'] = obs
    st = t.get('stair')
    if st:
        st = dict(st)
        st['edge'] = to_int(st.get('edge'))
        if st['edge'] is None or not (0 <= st['edge'] < len(edges)):
            t.setdefault('questions', []).append('階段がどの辺か分かりません')
            st = None
    t['stair'] = st
    t['questions'] = [str(q) for q in (t.get('questions') or [])]
    return t


def trace(image, reader='auto', timeout=420):
    image = pathlib.Path(image).resolve()
    try:
        from PIL import Image  # 画像の大きさだけ使う（重ね表示の座標用）
        with Image.open(image) as im:
            w, h = im.size
    except Exception:  # Pillow が無い・開けない形式でも読み取りは続ける
        w = h = None
    r = find_reader(reader)
    if not r:
        raise SystemExit('claude も codex も見つかりません（ローカルの CLI が要ります）')
    try:
        image_rel = str(image.relative_to(ROOT))
    except ValueError:
        image_rel = image.name
    with tempfile.TemporaryDirectory(prefix='trace-') as d:
        tmp = pathlib.Path(d) / ('memo' + image.suffix.lower())
        shutil.copyfile(image, tmp)
        t0 = datetime.datetime.now()
        out, code, err = (run_claude if r == 'claude' else run_codex)(tmp, timeout)
        elapsed = (datetime.datetime.now() - t0).total_seconds()
    try:
        raw = extract_json(out)
    except Exception as ex:
        if reader == 'auto' and r == 'claude' and shutil.which('codex'):
            print(f'claude の出力を読めませんでした（{ex}）。codex で試します', file=sys.stderr)
            return trace(image, 'codex', timeout)
        raise SystemExit(f'{r} の出力から JSON を取り出せませんでした: {ex}\n--- 出力の先頭 ---\n{out[:800]}\n--- stderr ---\n{err}')
    return normalize(raw, image_rel, w, h, r, elapsed)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('image')
    ap.add_argument('-o', '--out')
    ap.add_argument('--reader', default='auto', choices=['auto', 'claude', 'codex'])
    ap.add_argument('--truth', help='正解のJSON（見本用）。比べた結果を <out>.check.json に書く')
    ap.add_argument('--timeout', type=int, default=420)
    a = ap.parse_args()
    t = trace(a.image, a.reader, a.timeout)
    js = json.dumps(t, ensure_ascii=False, indent=1) + '\n'
    if a.out:
        pathlib.Path(a.out).write_text(js, encoding='utf8')
        print('wrote', a.out, file=sys.stderr)
    else:
        sys.stdout.write(js)
    if a.truth and a.out:
        check = pathlib.Path(a.out).with_suffix('.check.json')
        subprocess.run(['node', str(ROOT / 'tools' / 'check_trace.mjs'), a.out, a.truth, '-o', str(check)], check=False)


if __name__ == '__main__':
    main()
