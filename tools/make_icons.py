"""アプリのアイコン（簡単な足場の絵）を生成する。使い方: python3 tools/make_icons.py"""
import pathlib
from PIL import Image, ImageDraw, ImageFont
ROOT = pathlib.Path(__file__).resolve().parent.parent
def icon(n):
    im = Image.new('RGB', (n, n), (31, 78, 121)); d = ImageDraw.Draw(im); u = n / 16
    d.rectangle([3*u, 3*u, 13*u, 11*u], outline='white', width=max(2, int(u*0.5)))
    for i in range(4):  # 踏板（色分け：灰・緑・青・赤）
        x0 = 3*u + i*2.5*u
        d.line([x0, 12*u, x0 + 2.5*u, 13.5*u], fill=[(160,160,160),(0,190,0),(70,120,255),(255,40,80)][i], width=max(2, int(u*0.6)))
    f = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', int(4*u))
    d.text((8*u, 7*u), '足場', font=f, fill='white', anchor='mm')
    return im
out = ROOT / 'icons'
icon(192).save(out / 'icon-192.png'); icon(512).save(out / 'icon-512.png'); icon(180).save(out / 'apple-touch-icon.png')
print('icons ok')
