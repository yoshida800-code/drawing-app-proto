"""見本の手書き風メモ（架空データ）を3枚と、その「正解」（作った時に分かっている値）を作る。
  assets/sample-memo-totsu.png   凸字（北に玄関の出っぱり 1F、本体 2F、東に室外機、南に階段）
  assets/sample-memo-kunoji.png  くの字（ずれた2つの箱。左 2F・右 1F、書き直した数字あり、南に給湯器、北に階段）
  assets/sample-memo-daikei.png  台形（東が斜めの壁。総2階、南に階段）
  assets/truth-*.json            正解（トレースJSONと同じ形。reader.kind = "known"）
実在の顧客名・住所は使わない。使い方: python3 tools/make_sample_memos.py
"""
import json, math, random, pathlib
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
IW, IH = 1080, 1440
INK = (28, 40, 110)
JP = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
HAND = '/usr/share/fonts/truetype/sand-box/google/Gochi Hand/GochiHand-Regular.ttf'
DV = {'E': (1, 0), 'S': (0, 1), 'W': (-1, 0), 'N': (0, -1), 'SE': (1, 1), 'SW': (-1, 1), 'NW': (-1, -1), 'NE': (1, -1)}

SAMPLES = {
    'totsu': {
        'title': '見本1 凸の家', 'seed': 101,
        # 北西の角（出っぱりの左上）から時計回り：(向き, 長さ, 階)
        'walk': [('E', 4800, 1), ('S', 2400, 1), ('E', 3000, 2), ('S', 6000, 2), ('W', 10800, 2), ('N', 6000, 2), ('E', 3000, 2), ('N', 2400, 1)],
        'floors_text': [('2F', (2400, 5400)), ('1F', (5400, 1250))],
        'lab': {2: {'inside': True}, 6: {'inside': True}, 3: {'t': 0.82}},
        'obstacle': {'edge': 3, 'from': 2000, 'fromSide': 'N', 'width': 900, 'name': '室外機', 'label': ['室外機', '北から2000', '幅900']},
        'stair': {'edge': 4, 'pos': 'center', 'label': '階段 南 まん中'},
        'hanare': (900, True, '離れ 900くらい'),
    },
    'kunoji': {
        'title': '見本2 ずれた家', 'seed': 202,
        'walk': [('E', 6300, 2), ('S', 2700, 2), ('E', 4200, 1), ('S', 4800, 1), ('W', 6300, 1), ('N', 2700, 1), ('W', 4200, 2), ('N', 4800, 2)],
        'floors_text': [('2F', (2600, 2000)), ('1F', (7700, 5000))],
        'obstacle': {'edge': 4, 'from': 1500, 'fromSide': 'E', 'width': 700, 'name': '給湯器', 'label': ['給湯器', '東から1500', '幅700']},
        'stair': {'edge': 0, 'pos': 'center', 'label': '階段 北 まん中'},
        'hanare': (900, False, '離れ 900'),
        'corrected': 6,
        'lab': {1: {'inside': True}, 5: {'inside': True}, 6: {'t': 0.3}, 4: {'t': 0.75}},  # 6番目（0始まり）の辺の数字を書き直す（4500 を消して 4200）
    },
    'daikei': {
        'title': '見本3 台形の家', 'seed': 303,
        'walk': [('E', 9000, 2), ('SE', 7800, 2), ('W', 12000, 2), ('N', 7200, 2)],
        'floors_text': [('総2F', (5200, 3600))],
        'obstacle': None,
        'stair': {'edge': 2, 'pos': 'center', 'label': '階段 南 まん中'},
        'hanare': (900, True, '離れ 900くらい'),
    },
}


def points_of(walk):
    """斜めは1本だけ。閉じる条件から斜めの成分を出す（台形の見本用）"""
    rx = ry = 0
    for d, L, _ in walk:
        if len(d) == 1:
            rx += DV[d][0] * L
            ry += DV[d][1] * L
    x = y = 0
    pts = []
    for d, L, _ in walk:
        pts.append((x, y))
        if len(d) == 2:
            x, y = x - rx, y - ry
        else:
            x, y = x + DV[d][0] * L, y + DV[d][1] * L
    assert (x, y) == (0, 0) or len([1 for d, _, _ in walk if len(d) == 2]) == 1, 'walk does not close'
    mx, my = min(p[0] for p in pts), min(p[1] for p in pts)
    return [(p[0] - mx, p[1] - my) for p in pts]


def make(key, spec):
    random.seed(spec['seed'])
    img = Image.new('RGB', (IW, IH), (250, 246, 232))
    d = ImageDraw.Draw(img)
    for y in range(120, IH, 56):
        d.line([(40, y), (IW - 40, y)], fill=(200, 215, 235), width=2)
    d.line([(110, 0), (110, IH)], fill=(235, 190, 190), width=2)

    def font(path, size):
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            return ImageFont.truetype(JP, size)

    def hand_text(x, y, s, size=46, jitter=1.0):
        cx = x
        x1, y1 = x, y
        for ch in s:
            f = font(HAND, int(size * 1.25)) if ch.isdigit() or ch in ',.?' else font(JP, size)
            bb = f.getbbox(ch)
            cw, chh = bb[2] - bb[0] + 8, bb[3] - bb[1] + 16
            tile = Image.new('RGBA', (cw + 30, chh + 30), (0, 0, 0, 0))
            ImageDraw.Draw(tile).text((15 - bb[0], 15 - bb[1]), ch, font=f, fill=INK + (235,))
            tile = tile.rotate(random.uniform(-7, 7) * jitter, resample=Image.BICUBIC)
            oy = random.uniform(-4, 4) * jitter
            img.paste(tile, (int(cx - 15), int(y - 15 + oy)), tile)
            x1 = max(x1, cx + cw)
            y1 = max(y1, y + chh + oy)
            cx += cw + random.uniform(-2, 3) if ch != ' ' else size * 0.5
        return [int(x - 10), int(y - 10), int(x1 - x + 20), int(y1 - y + 20)]

    def text_w(s, size):
        return sum((font(HAND, int(size * 1.25)) if c.isdigit() else font(JP, size)).getbbox(c)[2] + 10 for c in s)

    def wobbly(p0, p1, width=4):
        n = 24
        pts = [(p0[0] + (p1[0] - p0[0]) * i / n + random.uniform(-2.2, 2.2), p0[1] + (p1[1] - p0[1]) * i / n + random.uniform(-2.2, 2.2)) for i in range(n + 1)]
        d.line(pts, fill=INK, width=width, joint='curve')

    walk = spec['walk']
    pts = points_of(walk)
    W = max(p[0] for p in pts)
    D = max(p[1] for p in pts)
    S = min(580 / W, 600 / D)
    ox = 215 + (580 - W * S) / 2
    oy = 380 + (640 - D * S) / 2
    P = lambda x, y: (ox + x * S, oy + y * S)

    hand_text(140, 50, '現調メモ', 56)
    b_site = hand_text(420, 60, spec['title'], 50)
    hand_text(140, 150, 'シンワ キャッチャーA', 44)

    n = len(pts)
    edges = []
    for i, (dname, L, fl) in enumerate(walk):
        a, b = pts[i], pts[(i + 1) % n]
        wobbly(P(*a), P(*b))
        # 寸法の文字：辺の外側（進む向きの左）
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy)
        ux, uy = dx / ln, dy / ln
        nx, ny = uy, -ux  # 外向き（y 下向き・時計回り）
        lab = spec.get('lab', {}).get(i, {})
        t = lab.get('t', 0.5)
        if lab.get('inside'):
            nx, ny = -nx, -ny
        mx, my = P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        label = str(L)
        size = 44
        tw = text_w(label, size)
        off = 34
        tx = mx + nx * off - tw / 2 + nx * tw / 2
        ty = my + ny * off - 30 + ny * 22
        if spec.get('corrected') == i:
            # 書き直し：最初に 4500 と書いて二重線で消し、となりに正しい数字
            wrong = hand_text(tx - 70, ty, '4500', size)
            wobbly((wrong[0] + 6, wrong[1] + wrong[3] / 2 - 4), (wrong[0] + wrong[2] - 6, wrong[1] + wrong[3] / 2 - 8), 3)
            wobbly((wrong[0] + 6, wrong[1] + wrong[3] / 2 + 6), (wrong[0] + wrong[2] - 6, wrong[1] + wrong[3] / 2 + 2), 3)
            box = hand_text(wrong[0] + 30, ty + 52, label, size)
        else:
            box = hand_text(tx, ty, label, size)
        edges.append({'dir': dname, 'len': L, 'floor': fl, 'status': 'read', 'text': label, 'box': box,
                      'note': '4500 を消して 4200 に書き直してある' if spec.get('corrected') == i else ''})

    for t, (x, y) in spec['floors_text']:
        cx, cy = P(x, y)
        hand_text(cx - text_w(t, 52) / 2, cy - 30, t, 52)

    # 北矢印
    wobbly((170, 360), (170, 250), 4); wobbly((170, 250), (150, 285), 4); wobbly((170, 250), (190, 285), 4)
    hand_text(148, 190, '北', 40)

    obstacles = []
    ob = spec.get('obstacle')
    if ob:
        i = ob['edge']
        a, b = pts[i], pts[(i + 1) % n]
        L = walk[i][1]
        dname = walk[i][0]
        start_side = {'E': 'W', 'W': 'E', 'S': 'N', 'N': 'S'}[dname]
        f = ob['from'] if ob['fromSide'] == start_side else L - ob['from'] - ob['width']
        ux, uy = DV[dname]
        nx, ny = uy, -ux
        q0 = (a[0] + ux * f, a[1] + uy * f)
        q1 = (q0[0] + ux * ob['width'], q0[1] + uy * ob['width'])
        dep = 500
        q2 = (q1[0] + nx * dep, q1[1] + ny * dep)
        q3 = (q0[0] + nx * dep, q0[1] + ny * dep)
        for p, q in [(q0, q1), (q1, q2), (q2, q3), (q3, q0)]:
            wobbly(P(*p), P(*q), 3)
        wobbly(P(*q0), P(*q2), 2)
        wobbly(P(*q1), P(*q3), 2)
        # 説明の文字（建物の外。面の外側方向へ）
        cx, cy = P((q0[0] + q2[0]) / 2, (q0[1] + q2[1]) / 2)
        if nx > 0:
            lx, ly = cx + 50, cy - 80
        elif nx < 0:
            lx, ly = cx - 230, cy - 80
        elif ny > 0:
            lx, ly = cx - 110, cy + 40
        else:
            lx, ly = cx - 110, cy - 200
        boxes = [hand_text(lx, ly + k * 44, s, 30 if k else 36) for k, s in enumerate(ob['label'])]
        x0 = min(bb[0] for bb in boxes); y0 = min(bb[1] for bb in boxes)
        x1 = max(bb[0] + bb[2] for bb in boxes); y1 = max(bb[1] + bb[3] for bb in boxes)
        obstacles.append({'edge': i, 'from': ob['from'], 'fromSide': ob['fromSide'], 'width': ob['width'], 'name': ob['name'],
                          'status': 'read', 'text': ' '.join(ob['label']), 'box': [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]})

    st = spec.get('stair')
    stair = None
    if st:
        i = st['edge']
        a, b = pts[i], pts[(i + 1) % n]
        ux, uy = DV[walk[i][0]]
        nx, ny = uy, -ux
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        far = 2400  # 寸法の文字より外
        cx, cy = P(mx + nx * far, my + ny * far)
        for k in range(6):
            wobbly((cx - 70 + k * 26, cy - 22), (cx - 70 + k * 26, cy + 22), 3)
        wobbly((cx - 80, cy - 22), (cx + 80, cy - 22), 3); wobbly((cx - 80, cy + 22), (cx + 80, cy + 22), 3)
        tw = text_w(st['label'], 38)
        bb = hand_text(cx - tw / 2, cy + (36 if ny >= 0 else -100), st['label'], 38)
        x0 = min(bb[0], cx - 90); y0 = min(bb[1], cy - 30)
        x1 = max(bb[0] + bb[2], cx + 90); y1 = max(bb[1] + bb[3], cy + 30)
        stair = {'edge': i, 'pos': st['pos'], 'status': 'read', 'text': st['label'], 'box': [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]}

    hv, approx, htext = spec['hanare']
    hb = hand_text(140, 1250, htext, 46)

    noise = Image.effect_noise((IW, IH), 10).convert('L')
    img = Image.blend(img, Image.merge('RGB', (noise, noise, noise)), 0.04)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    out = ROOT / 'assets' / f'sample-memo-{key}.png'
    img.save(out, optimize=True)

    truth = {
        'schema': 'scaffold-memo-trace/1',
        'image': {'path': f'assets/sample-memo-{key}.png', 'width': IW, 'height': IH},
        'reader': {'kind': 'known', 'note': 'tools/make_sample_memos.py で作った時の値（正解）。架空データ'},
        'siteName': {'value': spec['title'], 'status': 'read', 'box': b_site},
        'north': {'value': 'up', 'status': 'read'},
        'outline': {'start': '北西の角から時計回り', 'edges': edges,
                    'points_px': [[round(P(*p)[0]), round(P(*p)[1])] for p in pts]},
        'hanare': {'value': hv, 'approx': approx, 'status': 'assumed' if approx else 'read', 'text': htext, 'box': hb},
        'obstacles': obstacles,
        'stair': stair,
        'questions': [],
    }
    (ROOT / 'assets' / f'truth-{key}.json').write_text(json.dumps(truth, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    print('wrote', out.name, f'truth-{key}.json')


if __name__ == '__main__':
    for k, v in SAMPLES.items():
        make(k, v)
