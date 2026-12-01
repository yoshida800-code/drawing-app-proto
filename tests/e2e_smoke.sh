#!/usr/bin/env bash
# ブラウザでの簡易確認：静的サーバを立て、Chrome headless（スマホ幅）で見本の流れを DOM で確かめる。
#  1) 凸字の見本（前もってAIで読み取った結果）→ ② 確かめる（壁の表・面の名前・読み取りの結果）
#  2) 凸字 → ③ 図面 → チャットで直す
#  3) 台形（斜め）→ 「斜めは外側でまわす（仮）」と聞いてから描く
#  4) くの字（ずれ）・前の L字見本（12,900＝900＋1,800×6＋1,200、割れない長さの質問）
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
q() { python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "$1"; }
open_() { "${CHROME[@]}" "http://127.0.0.1:$PORT/index.html?nosw&$1" 2>/dev/null; }

# 0) ① 写真：見本が4つ・公開ページでは読み取りはローカルだけと書いてある
DOM=$(open_ "x=1")
check 'シンワキャッチャーAタイプ専用' '画面に足場の規格を明記'
check 'data-sample="totsu"' '見本：凸字'
check 'data-sample="kunoji"' '見本：くの字'
check 'data-sample="daikei"' '見本：台形'
check '自動読み取りは、パソコンで動かす版だけ' '公開ページでは自動読み取りが無いと書いてある'

# 1) ② 確かめる（凸字）
DOM=$(open_ "demo=totsu&step=trace")
check '面は A・B・C・D・E・F・G・H の8つ' '凸字の面 A〜H（8面）'
check 'AI（Claude）の読み取り' '読んだのは AI（前もって）'
check '見本の正解（作った時の値）と<b>同じ</b>' '正解と比べた結果を出す'
check 'data-tpl="totsu"' '形のひな形（凸字）'
check 'data-tpl="kunoji"' '形のひな形（くの字）'
check 'class="wrow" data-row="7"' '壁の表（8行）'
check 'data-act="del"' '壁を消すボタン'
check 'data-act="ins"' '壁を足すボタン'
check '<option value="D" selected="">D面（東）</option>' 'よけたい物（室外機）が D面'
check '<option value="E" selected="">E面（南）</option>' '階段が E面'
check '<polygon points=' '写真の上に読み取った外形を重ねる'

# 2) ③ 凸字の図面とチャット
CMD=$(q 'H面を2階に|C面を900一つ増やす|階段をE面の東寄りへ|北面を1500一つ増やす|いい感じにして|北面を900一つ増やす')
DOM=$(open_ "demo=totsu&cmd=$CMD")
check '図面ができました' '凸字の見本から図面ができる'
check 'E面（南） 12,600：1,800×7' 'E面 12,600 は 1,800×7'
check '室外機は1,800でまたぎました' '室外機を1,800でまたぐ'
check '入隅2か所' '入隅2か所（600のばす）'
check 'H面を2階にしました' 'H面を2階に'
check '段数（面別）：A1・B1・C2・D2・E2・F2・G2・H2階' '図面の注記（面ごとの階）が更新'
check 'C面（北）の900を0→' 'C面を900一つ増やす'
check '階段をE面（南）の東寄りにしました' '階段をE面の東寄りへ'
check '1,500 は使いません' '1500は断る'
check '分かりませんでした' '分からない文は聞き返す'
check '北向きの面は A面とC面とG面 の3つあります' '同じ向きが複数なら聞き返す'
check '読み取りで確かめたいこと' 'AIの「分からない所」をチャットで出す'
check '<svg' '平面図が表示される'

# 3) 台形：斜めは聞いてから仮で描く
DOM=$(open_ "demo=daikei")
check '斜めの足場を描けません' '斜めの壁は聞く'
check '斜めは外側でまわす（仮）' '答え方のボタン'
check '外側に直角でまわした（仮）' '確認事項に仮と出る'
check '斜めの壁 7,800' '図面に斜めの壁の長さ'
check '図面ができました' '台形でも図面ができる'

# 4) くの字・前の L字見本
DOM=$(open_ "demo=kunoji")
check '給湯器は1,800でまたぎました' 'くの字：給湯器を1,800でまたぐ'
check 'A面（北） 8,100：900＋1,800×4' 'くの字：A面の割付'
DOM=$(open_ "demo=L")
check '8,080 は、1,800・1,200・900・600 でちょうど割れません' 'L字：割れない長さを質問'
check 'D面の離れ920' 'L字：質問の答え方'
check 'A面（北） 12,900：900＋1,800×6＋1,200' '12,900 は 900＋1,800×6＋1,200'
ncheck '1800×7' '1800×7+300 の割付は出ない'

# 5) ② 壁の表を手で操作（ひな形 → 長さを入れる → 計算 → 足す・消す → よけたい物 → ③）
DOM=$("${CHROME[@]}" "http://127.0.0.1:$PORT/tests/ui_walk.html" 2>/dev/null)
check 'same_inputs=true' '長さを入れている間、表を作り直さない（次の欄が消えない）'
check 'needs_length_confirmation=true' '空欄の長さは確認してから③へ進む'
check 'row8=2400' '空けた壁の長さを計算で入れる'
check 'letters=ABCDEFGH' '行ごとに面の名前が出る'
check 'after_ins=9' '＋で壁を足す'
check 'after_del=8 ok=true' '✕で壁を消す'
check '階 A1・B2・C2・D2・E2・F2・G2・H2、配管 D面' '手で入れた形・階・よけたい物で③へ'
check '階段をどの面に付けますか' '分からない所（階段）はチャットで聞く'
exit $fail
