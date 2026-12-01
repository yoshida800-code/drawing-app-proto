// 自動生成: tools/build_samples.mjs（見本メモの読み取り結果。架空データ。ローカルの AI CLI で前もって読み取ったもの）
export const SAMPLES = [
 {
  "key": "totsu",
  "name": "凸字の家",
  "trace": {
   "schema": "scaffold-memo-trace/1",
   "siteName": {
    "value": null,
    "status": "unclear"
   },
   "north": {
    "value": "up",
    "status": "read"
   },
   "outline": {
    "start": "本体（2F部分）の北西角（左上）から時計回り。北に突き出た1F部分の左上角ではなく、本体の左上角を始点とした",
    "edges": [
     {
      "dir": "E",
      "len": 3000,
      "floor": 2,
      "status": "read",
      "text": "3000",
      "box": [
       215,
       625,
       150,
       40
      ],
      "note": "北面の西側"
     },
     {
      "dir": "N",
      "len": 2400,
      "floor": 1,
      "status": "read",
      "text": "2400",
      "box": [
       188,
       505,
       138,
       40
      ],
      "note": "1F張り出しの西面"
     },
     {
      "dir": "E",
      "len": 4800,
      "floor": 1,
      "status": "read",
      "text": "4800",
      "box": [
       425,
       383,
       140,
       40
      ],
      "note": "1F張り出しの北面"
     },
     {
      "dir": "S",
      "len": 2400,
      "floor": 1,
      "status": "read",
      "text": "2400",
      "box": [
       668,
       503,
       140,
       42
      ],
      "note": "1F張り出しの東面"
     },
     {
      "dir": "E",
      "len": 3000,
      "floor": 2,
      "status": "read",
      "text": "3000",
      "box": [
       636,
       625,
       145,
       40
      ],
      "note": "北面の東側"
     },
     {
      "dir": "S",
      "len": 6000,
      "floor": 2,
      "status": "read",
      "text": "6000",
      "box": [
       830,
       835,
       150,
       40
      ],
      "note": "東面（室外機あり）"
     },
     {
      "dir": "W",
      "len": 10800,
      "floor": 2,
      "status": "read",
      "text": "10800",
      "box": [
       405,
       948,
       175,
       40
      ],
      "note": "南面（階段あり）"
     },
     {
      "dir": "N",
      "len": 6000,
      "floor": 2,
      "status": "read",
      "text": "6000",
      "box": [
       22,
       732,
       145,
       40
      ],
      "note": "西面"
     }
    ],
    "points_px": [
     [
      215,
      605
     ],
     [
      377,
      605
     ],
     [
      377,
      475
     ],
     [
      635,
      475
     ],
     [
      635,
      605
     ],
     [
      795,
      605
     ],
     [
      795,
      925
     ],
     [
      215,
      925
     ]
    ]
   },
   "hanare": {
    "value": 900,
    "approx": true,
    "status": "read",
    "text": "離れ 900くらい",
    "box": [
     140,
     1245,
     405,
     55
    ]
   },
   "obstacles": [
    {
     "edge": 5,
     "from": 2000,
     "fromSide": "N",
     "width": 900,
     "name": "室外機",
     "status": "read",
     "text": "室外機 北から2000 幅900",
     "box": [
      858,
      655,
      222,
      115
     ]
    }
   ],
   "stair": {
    "edge": 6,
    "pos": "center",
    "status": "read",
    "text": "階段 南 まん中",
    "box": [
     343,
     1028,
     310,
     102
    ]
   },
   "questions": [
    "邸名が書いてありません。「シンワ キャッチャーA」と「見本1 凸の家」は邸名ですか？",
    "始点は本体2F部分の左上角にしました。1F張り出しの左上角から始める方がよいですか？",
    "1F張り出しの上にある2Fの北壁（張り出しの奥にある4800の部分）にも足場は必要ですか？",
    "室外機の出幅（壁から何mm出ているか）は書いてありません"
   ],
   "image": {
    "path": "assets/sample-memo-totsu.png",
    "width": 1080,
    "height": 1440
   },
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:11+09:00",
    "seconds": 25.7,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  },
  "check": {
   "ok": true,
   "diffs": [
    "（参考）邸名：読み取り （なし）・正解 見本1 凸の家"
   ],
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:11+09:00",
    "seconds": 25.7,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  }
 },
 {
  "key": "kunoji",
  "name": "ずれた家（くの字）",
  "trace": {
   "schema": "scaffold-memo-trace/1",
   "siteName": {
    "value": "シンワ キャッチャーA",
    "status": "unclear"
   },
   "north": {
    "value": "up",
    "status": "read"
   },
   "outline": {
    "start": "北西の角（左上、2F部分の左上角）から時計回り",
    "edges": [
     {
      "dir": "E",
      "len": 6300,
      "floor": 2,
      "status": "read",
      "text": "6300",
      "box": [
       308,
       400,
       150,
       42
      ],
      "note": "階段の絵の下に書かれた数字。北面の長さとして読んだ"
     },
     {
      "dir": "S",
      "len": 2700,
      "floor": 2,
      "status": "unclear",
      "text": "2700",
      "box": [
       370,
       530,
       145,
       40
      ],
      "note": "数字が辺の内側（左）の離れた所に書かれている。北面上部の2700をこの段差の辺の長さとして読んだ"
     },
     {
      "dir": "E",
      "len": 4200,
      "floor": 1,
      "status": "unclear",
      "text": "4200",
      "box": [
       598,
       548,
       145,
       44
      ],
      "note": "数字が段差の辺の右上に書かれている。この東向きの辺の長さとして読んだ"
     },
     {
      "dir": "S",
      "len": 4800,
      "floor": 1,
      "status": "read",
      "text": "4800",
      "box": [
       826,
       738,
       145,
       44
      ],
      "note": ""
     },
     {
      "dir": "W",
      "len": 6300,
      "floor": 1,
      "status": "read",
      "text": "6300",
      "box": [
       455,
       928,
       142,
       44
      ],
      "note": ""
     },
     {
      "dir": "N",
      "len": 2700,
      "floor": 1,
      "status": "unclear",
      "text": "2700",
      "box": [
       481,
       798,
       148,
       42
      ],
      "note": "数字が辺の内側（右）の1F部分に書かれている。この段差の辺の長さとして読んだ"
     },
     {
      "dir": "W",
      "len": 4200,
      "floor": 2,
      "status": "read",
      "text": "4500（線で消し）→4200",
      "box": [
       226,
       778,
       165,
       96
      ],
      "note": "4500が線で消されて、下に4200と書き直してある。4200を採用"
     },
     {
      "dir": "N",
      "len": 4800,
      "floor": 2,
      "status": "read",
      "text": "4800",
      "box": [
       22,
       588,
       148,
       44
      ],
      "note": ""
     }
    ],
    "points_px": [
     [
      213,
      492
     ],
     [
      565,
      492
     ],
     [
      565,
      642
     ],
     [
      795,
      642
     ],
     [
      795,
      905
     ],
     [
      447,
      905
     ],
     [
      447,
      757
     ],
     [
      213,
      757
     ]
    ]
   },
   "hanare": {
    "value": 900,
    "approx": false,
    "status": "read",
    "text": "離れ 900",
    "box": [
     140,
     1240,
     245,
     52
    ]
   },
   "obstacles": [
    {
     "edge": 4,
     "from": 1500,
     "fromSide": "E",
     "width": 700,
     "name": "給湯器",
     "status": "read",
     "text": "給湯器 東から1500 幅700",
     "box": [
      580,
      956,
      218,
      118
     ]
    }
   ],
   "stair": {
    "edge": 0,
    "pos": "center",
    "status": "read",
    "text": "階段 北 まん中",
    "box": [
     225,
     258,
     315,
     46
    ]
   },
   "questions": [
    "「シンワ キャッチャーA」は邸名ですか？それとも資材・機材の名前ですか？",
    "段差の辺の2700と4200は数字の位置が辺から離れています。北側の段差（南へ下がる辺）が2700、その先の東へ進む辺が4200で合っていますか？",
    "南西側の段差（北へ上がる辺）の2700は1F部分の中に書かれています。この辺の長さで合っていますか？",
    "1Fと2Fの境目の線が描かれていません。左上のかたまりを2F、右下のかたまりを1Fとして各辺の階を決めましたが、合っていますか？",
    "離れ900に「くらい・程度」は付いていないので approx=false としました。きっちり900でよいですか？"
   ],
   "image": {
    "path": "assets/sample-memo-kunoji.png",
    "width": 1080,
    "height": 1440
   },
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:44+09:00",
    "seconds": 33.7,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  },
  "check": {
   "ok": true,
   "diffs": [
    "（参考）邸名：読み取り シンワ キャッチャーA・正解 見本2 ずれた家"
   ],
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:44+09:00",
    "seconds": 33.7,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  }
 },
 {
  "key": "daikei",
  "name": "台形の家（斜め）",
  "trace": {
   "schema": "scaffold-memo-trace/1",
   "siteName": {
    "value": null,
    "status": "read"
   },
   "north": {
    "value": "up",
    "status": "read"
   },
   "outline": {
    "start": "北西の角（左上）から時計回り",
    "edges": [
     {
      "dir": "E",
      "len": 9000,
      "floor": 2,
      "status": "read",
      "text": "9000",
      "box": [
       352,
       436,
       146,
       38
      ],
      "note": ""
     },
     {
      "dir": "SE",
      "len": 7800,
      "floor": 2,
      "status": "read",
      "text": "7800",
      "box": [
       748,
       644,
       145,
       40
      ],
      "note": "斜めの辺（東側）"
     },
     {
      "dir": "W",
      "len": 12000,
      "floor": 2,
      "status": "read",
      "text": "12000",
      "box": [
       410,
       896,
       178,
       42
      ],
      "note": ""
     },
     {
      "dir": "N",
      "len": 7200,
      "floor": 2,
      "status": "read",
      "text": "7200",
      "box": [
       25,
       664,
       143,
       38
      ],
      "note": ""
     }
    ],
    "points_px": [
     [
      213,
      523
     ],
     [
      652,
      523
     ],
     [
      795,
      870
     ],
     [
      213,
      872
     ]
    ]
   },
   "hanare": {
    "value": 900,
    "approx": true,
    "status": "read",
    "text": "離れ 900くらい",
    "box": [
     140,
     1240,
     400,
     55
    ]
   },
   "obstacles": [],
   "stair": {
    "edge": 2,
    "pos": "center",
    "status": "read",
    "text": "階段 南 まん中",
    "box": [
     343,
     963,
     305,
     107
    ]
   },
   "questions": [
    "「シンワ キャッチャーA」は邸名ですか？「邸」の字がないので、邸名としては入れていません。"
   ],
   "image": {
    "path": "assets/sample-memo-daikei.png",
    "width": 1080,
    "height": 1440
   },
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:55+09:00",
    "seconds": 10.5,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  },
  "check": {
   "ok": true,
   "diffs": [
    "（参考）邸名：読み取り （なし）・正解 見本3 台形の家"
   ],
   "reader": {
    "kind": "claude-cli",
    "at": "2026-12-01T09:14:55+09:00",
    "seconds": 10.5,
    "note": "tools/trace_memo.py でローカルの CLI が読み取った結果（直していない）"
   }
  }
 }
];
