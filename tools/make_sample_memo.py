"""サンプル現調メモ（手書き風PNG、架空データ。L字の建物）と、その「既知の読み取り値＋位置」を生成する。
出力: assets/sample-memo.png, js/sample-trace.js
実在の顧客名・住所は使わない（邸名は架空の「試作 花巻様邸」）。
使い方: python3 tools/make_sample_memo.py
"""
import json, math, random, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
random.seed(20261130)
IW, IH = 1080, 1440
INK = (28, 40, 110)
JP = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
HAND = '/usr/share/fonts/truetype/sand-box/google/Gochi Hand/GochiHand-Regular.ttf'

img = Image.new('RGB', (IW, IH), (250, 246, 232))
d = ImageDraw.Draw(img)
# 罫線（メモ帳風）
for y in range(120, IH, 56):
    d.line([(40, y), (IW - 40, y)], fill=(200, 215, 235), width=2)
d.line([(110, 0), (110, IH)], fill=(235, 190, 190), width=2)

def font(path, size, index=0):
    try:
        return ImageFont.truetype(path, size, index=index)
    except Exception:
        return ImageFont.truetype(JP, size)

def hand_text(x, y, s, size=46, jitter=1.0):
    """1文字ずつ少し回転・ずらして手書き風に描く。描いた範囲 [x,y,w,h] を返す"""
    cx = x
    x0, y0, x1, y1 = x, y, x, y
    for ch in s:
        f = font(HAND, int(size * 1.25)) if ch.isdigit() or ch in ',.?' else font(JP, size)
        bb = f.getbbox(ch)
        cw, chh = bb[2] - bb[0] + 8, bb[3] - bb[1] + 16
        tile = Image.new('RGBA', (cw + 30, chh + 30), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        td.text((15 - bb[0], 15 - bb[1]), ch, font=f, fill=INK + (235,))
        tile = tile.rotate(random.uniform(-7, 7) * jitter, resample=Image.BICUBIC, expand=False)
        oy = random.uniform(-4, 4) * jitter
        img.paste(tile, (int(cx - 15), int(y - 15 + oy)), tile)
        x1 = max(x1, cx + cw)
        y1 = max(y1, y + chh + oy)
        cx += cw + random.uniform(-2, 3) if ch != ' ' else size * 0.5
    return [x0 - 10, y0 - 10, int(x1 - x0 + 20), int(y1 - y0 + 20)]

def wobbly(p0, p1, width=4):
    n = 24
    pts = []
    for i in range(n + 1):
        t = i / n
        x = p0[0] + (p1[0] - p0[0]) * t + random.uniform(-2.2, 2.2)
        y = p0[1] + (p1[1] - p0[1]) * t + random.uniform(-2.2, 2.2)
        pts.append((x, y))
    d.line(pts, fill=INK, width=width, joint='curve')

fields = []
def field(key, label, value, status, box, note=''):
    fields.append({'key': key, 'label': label, 'value': value, 'status': status, 'box': [int(v) for v in box], 'note': note})

# 見出し
b = hand_text(140, 50, '現調メモ', 56)
b2 = hand_text(420, 60, '試作 花巻様邸', 50)
field('siteName', 'お客様', '試作 花巻様邸', 'read', b2, '架空のサンプル')
b = hand_text(140, 150, 'シンワ キャッチャーA', 44)
field('system', '足場', 'シンワキャッチャーAタイプ', 'read', b, 'このアプリは専用')

# 建物の略図（L字：北と東が長い。南西が欠けている）。縮尺 0.05 px/mm
W, D, CW, CD = 11100, 8100, 4820, 3600
S = 0.045
ox, oy = 215, 480
P = lambda x, y: (ox + x * S, oy + y * S)
pts = [(0, 0), (W, 0), (W, D), (CW, D), (CW, D - CD), (0, D - CD)]
for k in range(len(pts)):
    wobbly(P(*pts[k]), P(*pts[(k + 1) % len(pts)]))
# 1F と 2F の境目（点線っぽく）
for k in range(8):
    y0 = 0 + k * (D - CD) / 8
    wobbly(P(CW, y0 + 60), P(CW, y0 + (D - CD) / 8 - 160), 2)

# 寸法（手書き）
wobbly(P(0, -1100), P(W, -1100), 3); wobbly(P(0, -1500), P(0, -700), 3); wobbly(P(W, -1500), P(W, -700), 3)
b = hand_text(P(W / 2, 0)[0] - 60, P(0, -2700)[1], '11100', 48)
field('W', '北 全体', W, 'read', b, '外壁の外側の寸法として読んだ（仮定）')
wobbly(P(W + 5300, 0), P(W + 5300, D), 3); wobbly(P(W + 4900, 0), P(W + 5700, 0), 3); wobbly(P(W + 4900, D), P(W + 5700, D), 3)
b = hand_text(P(W + 600, 0)[0], P(0, D * 0.78)[1] - 30, '8100', 46)
field('D', '東 全体', D, 'read', b, '外壁の外側の寸法として読んだ（仮定）')
b = hand_text(P(CW + (W - CW) / 2, 0)[0] - 50, P(0, D + 500)[1], '6280', 46)
field('edgeC', '南 右', W - CW, 'read', b, '11100−4820 と合う（確認用）')
b = hand_text(P(CW / 2, 0)[0] - 50, P(0, D - CD + 450)[1], '4820', 46)
field('cutW', '欠け 東西', CW, 'read', b, '')
b = hand_text(P(CW + 250, 0)[0], P(0, D - CD / 2)[1] - 30, '3600', 46)
field('cutD', '欠け 南北', CD, 'read', b, '')
b = hand_text(ox - 165, P(0, (D - CD) / 2)[1] - 30, '4500', 44)
field('edgeF', '西 1F', D - CD, 'read', b, '8100−3600 と合う（確認用）')
field('shape', '形', {'type': 'L', 'cut': 'SW'}, 'read', [ox - 10, oy - 10, int(W * S) + 20, int(D * S) + 20], 'L字（南西が欠け）')

# 階
b1 = hand_text(P(CW + (W - CW) / 2, 0)[0] - 40, P(0, D / 2)[1] - 20, '2F', 56)
b2_ = hand_text(P(CW / 2, 0)[0] - 30, P(0, (D - CD) / 2)[1] - 20, '1F', 56)
x0 = min(b1[0], b2_[0]); y0 = min(b1[1], b2_[1])
x1 = max(b1[0] + b1[2], b2_[0] + b2_[2]); y1 = max(b1[1] + b1[3], b2_[1] + b2_[3])
field('floors', '階', {'A': 2, 'B': 2, 'C': 2, 'D': 2, 'E': 1, 'F': 1}, 'read', [x0, y0, x1 - x0, y1 - y0], '右が2F・左が1F。北の面Aは1Fの部分もあるが高い方の2階にした（仮定）')

# 北矢印
wobbly((170, 420), (170, 300), 4); wobbly((170, 300), (150, 335), 4); wobbly((170, 300), (190, 335), 4)
hand_text(148, 235, '北', 44)
field('north', '方位', '北＝図の上', 'read', [135, 225, 80, 210], '')

# 配管（東の壁の外、北から3000・幅800）
px0, py0 = P(W, 3000)
px1, py1 = P(W + 400, 3800)
wobbly((px0, py0), (px1, py0), 3); wobbly((px1, py0), (px1, py1), 3); wobbly((px1, py1), (px0, py1), 3)
for k in range(4):
    wobbly((px0, py0 + k * 10), (px1, py0 + k * 10 + 8), 2)
b = hand_text(px1 + 12, py0 - 50, '配管', 40)
b_ = hand_text(px1 + 8, py0 + 10, '北から3000', 30)
b__ = hand_text(px1 + 8, py0 + 55, '幅800', 30)
field('obstacle', '配管', {'edge': 'B', 'from': 3000, 'width': 800, 'name': '配管'}, 'read', [px0 - 10, py0 - 60, 230, 160], '東の壁。奥行き・高さは書いていない')

# 階段の印（南の右の部分のまん中）
cx = P(CW + (W - CW) / 2, 0)[0]
sy = P(0, D)[1] + 70
for k in range(6):
    wobbly((cx - 70 + k * 26, sy), (cx - 70 + k * 26, sy + 45), 3)
wobbly((cx - 80, sy), (cx + 80, sy), 3); wobbly((cx - 80, sy + 45), (cx + 80, sy + 45), 3)
b = hand_text(cx - 200, sy + 60, '階段 南 まん中', 40)
field('stair', '階段', {'edge': 'C', 'pos': 'center'}, 'read', [cx - 210, sy - 10, 420, 130], '南の右の部分（C面）の中央として読んだ')

# 離れ
b = hand_text(140, 1170, '離れ 900くらい', 46)
field('hanare', '離れ', 900, 'assumed', b, '「くらい」＝目安。900として仮定。要確認')

b = hand_text(140, 1290, '境界 余裕あり', 40)
field('boundary', '境界', '余裕あり（数値なし）', 'read', b, '図面には使わない')

# 紙の質感
noise = Image.effect_noise((IW, IH), 10).convert('L')
img = Image.blend(img, Image.merge('RGB', (noise, noise, noise)), 0.04)
img = img.filter(ImageFilter.GaussianBlur(0.6))
out = ROOT / 'assets' / 'sample-memo.png'
img.save(out, optimize=True)

js = ('// 自動生成: tools/make_sample_memo.py（サンプル現調メモの既知の読み取り値。架空データ）\n'
      '// box = [x, y, w, h]（画像ピクセル）。status: read=読取 / assumed=仮定 / unreadable=読めない\n'
      f'export const SAMPLE_MEMO = {{ src: "assets/sample-memo.png", width: {IW}, height: {IH}, fields: '
      + json.dumps(fields, ensure_ascii=False, indent=1) + ' };\n')
(ROOT / 'js' / 'sample-trace.js').write_text(js, encoding='utf8')
print('wrote', out, 'and js/sample-trace.js', len(fields), 'fields')
