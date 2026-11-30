// 自動生成: tools/make_sample_memo.py（サンプル現調メモの既知の読み取り値。架空データ）
// box = [x, y, w, h]（画像ピクセル）。status: read=読取 / assumed=仮定 / unreadable=読めない
export const SAMPLE_MEMO = { src: "assets/sample-memo.png", width: 1080, height: 1440, fields: [
 {
  "key": "siteName",
  "label": "お客様",
  "value": "試作 花巻様邸",
  "status": "read",
  "box": [
   410,
   50,
   398,
   84
  ],
  "note": "架空のサンプル"
 },
 {
  "key": "system",
  "label": "足場",
  "value": "シンワキャッチャーAタイプ",
  "status": "read",
  "box": [
   130,
   140,
   550,
   76
  ],
  "note": "このアプリは専用"
 },
 {
  "key": "W",
  "label": "北 全体",
  "value": 11100,
  "status": "read",
  "box": [
   394,
   348,
   202,
   67
  ],
  "note": "外壁の外側の寸法として読んだ（仮定）"
 },
 {
  "key": "D",
  "label": "東 全体",
  "value": 8100,
  "status": "read",
  "box": [
   731,
   724,
   174,
   64
  ],
  "note": "外壁の外側の寸法として読んだ（仮定）"
 },
 {
  "key": "edgeC",
  "label": "南 右",
  "value": 6280,
  "status": "read",
  "box": [
   513,
   857,
   173,
   72
  ],
  "note": "11100−4820 と合う（確認用）"
 },
 {
  "key": "cutW",
  "label": "欠け 東西",
  "value": 4820,
  "status": "read",
  "box": [
   263,
   692,
   172,
   72
  ],
  "note": ""
 },
 {
  "key": "cutD",
  "label": "欠け 南北",
  "value": 3600,
  "status": "read",
  "box": [
   433,
   723,
   173,
   69
  ],
  "note": ""
 },
 {
  "key": "edgeF",
  "label": "西 1F",
  "value": 4500,
  "status": "read",
  "box": [
   40,
   541,
   173,
   71
  ],
  "note": "8100−3600 と合う（確認用）"
 },
 {
  "key": "shape",
  "label": "形",
  "value": {
   "type": "L",
   "cut": "SW"
  },
  "status": "read",
  "box": [
   205,
   470,
   519,
   384
  ],
  "note": "L字（南西が欠け）"
 },
 {
  "key": "floors",
  "label": "階",
  "value": {
   "A": 2,
   "B": 2,
   "C": 2,
   "D": 2,
   "E": 1,
   "F": 1
  },
  "status": "read",
  "box": [
   283,
   551,
   339,
   156
  ],
  "note": "右が2F・左が1F。北の面Aは1Fの部分もあるが高い方の2階にした（仮定）"
 },
 {
  "key": "north",
  "label": "方位",
  "value": "北＝図の上",
  "status": "read",
  "box": [
   135,
   225,
   80,
   210
  ],
  "note": ""
 },
 {
  "key": "obstacle",
  "label": "配管",
  "value": {
   "edge": "B",
   "from": 3000,
   "width": 800,
   "name": "配管"
  },
  "status": "read",
  "box": [
   704,
   555,
   230,
   160
  ],
  "note": "東の壁。奥行き・高さは書いていない"
 },
 {
  "key": "stair",
  "label": "階段",
  "value": {
   "edge": "C",
   "pos": "center"
  },
  "status": "read",
  "box": [
   363,
   904,
   420,
   130
  ],
  "note": "南の右の部分（C面）の中央として読んだ"
 },
 {
  "key": "hanare",
  "label": "離れ",
  "value": 900,
  "status": "assumed",
  "box": [
   130,
   1160,
   434,
   78
  ],
  "note": "「くらい」＝目安。900として仮定。要確認"
 },
 {
  "key": "boundary",
  "label": "境界",
  "value": "余裕あり（数値なし）",
  "status": "read",
  "box": [
   130,
   1280,
   330,
   77
  ],
  "note": "図面には使わない"
 }
] };
