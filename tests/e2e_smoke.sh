#!/usr/bin/env bash
# ブラウザでの簡易確認（任意）：静的サーバを立て、Chrome headless（スマホ幅）で ?demo=sample を開く。
# 見本（L字）を読み込み → 質問「C面の長さ 8,080 が割れない」に先頭の選択肢「D面の離れ920」で答える → 図面 → チャットで直す、の流れを DOM で確かめる。
# 使い方: bash tests/e2e_smoke.sh   （google-chrome と python3 が必要）
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-8766}
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV' EXIT
sleep 1
CHROME=(google-chrome --headless=new --no-sandbox --disable-gpu --window-size=390,844 --virtual-time-budget=6000 --dump-dom)
fail=0
check() { if grep -q -- "$1" <<<"$DOM"; then echo "ok   - $2"; else echo "FAIL - $2"; fail=1; fi; }
ncheck() { if grep -q -- "$1" <<<"$DOM"; then echo "FAIL - $2"; fail=1; else echo "ok   - $2"; fi; }

# 1) ② 確かめる 画面（L字・面ごとの階・配管・階段が入っている）
DOM=$("${CHROME[@]}" "http://127.0.0.1:$PORT/index.html?nosw&demo=sample&step=trace" 2>/dev/null)
check 'シンワキャッチャーAタイプ専用' '画面に足場の規格を明記'
check 'value="L" checked\|name="shapeType" value="L"' 'L字の選択がある'
check '面は A・B・C・D・E・F の6つ' 'L字の面 A〜F を表示'
check 'data-floor="E"' '面ごとに階を選べる'
check '<option value="B" selected="">B面（東）</option>' '配管の面（B）が入っている'
check '<option value="C" selected="">C面（南）</option>' '階段の面（C）が入っている'

# 2) ③ 図面：質問に答えて作図 → チャットで直す
CMD=$(python3 -c "import urllib.parse;print(urllib.parse.quote('北面を900一つ増やす|E面を2階に|階段をA面の東寄りへ|南面を900一つ増やす|いい感じにして|北面を1500一つ増やす|北面を300一つ増やす'))")
DOM=$("${CHROME[@]}" "http://127.0.0.1:$PORT/index.html?nosw&demo=sample&cmd=$CMD" 2>/dev/null)
check '8,080 は、1,800・1,200・900・600 でちょうど割れません' '割れない長さを質問'
check 'D面の離れ920' '質問の答え方（D面の離れ920）'
check '図面ができました' '見本から図面ができる'
check 'A面（北） 12,900：900＋1,800×6＋1,200' '12,900 は 900＋1,800×6＋1,200'
check '配管は1,800でまたぎました' '配管を1,800でまたぐ'
check 'A面（北）の900を1→3にしました' '北面を900一つ増やす'
check 'E面を2階にしました' 'E面を2階に'
check '階段をA面（北）の東寄りにしました' '階段をA面の東寄りへ'
check 'C面とE面 の2つあります' '同じ向きが2面なら聞き返す'
check '分かりませんでした' '分からない文は聞き返す'
check '1,500 は使いません' '1500は断る'
check '仮の部材（踏板なし）' '300は通常には使わない'
check '<svg' '平面図が表示される'
check '段数（面別）：A2・B2・C2・D2・E2・F1階' '図面の注記（面ごとの階）が更新される'
ncheck '1800×7' '1800×7+300 の割付は出ない'
exit $fail
