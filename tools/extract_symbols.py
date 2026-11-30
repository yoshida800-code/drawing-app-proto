"""足場図形集.dxf（アスカ側の原本、読み取りのみ）から、プロトタイプで使うブロックだけを
SVG パス（y 軸反転＝SVG座標、単位 mm）に変換して js/symbols.js に書き出す。
原本は変更しない。形状は変換のみ（拡大縮小・切断なし）。ネストINSERT（階段矢印）は展開する。
使い方: python3 tools/extract_symbols.py [DXFパス]
"""
import sys, json, math, hashlib, pathlib
import ezdxf
from ezdxf.math import Matrix44

SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/box/agent-data/workflows/scaffold-drawing/足場図形集.dxf'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'js' / 'symbols.js'
NAMES = ['標準スパン_600', '標準スパン_900', '標準スパン_1200', '標準スパン_1800',
         '標準スパン_600_踏板なし', '600ブラケット_色3', '踏板_400x600_色230',
         '階段_2スパン', '階段_3スパン_上向き', '階段_3スパン_下向き', '400ブラケット_色3']

def r(v): return round(v, 1)

def collect(doc, name, m, out):
    for e in doc.blocks[name]:
        t = e.dxftype()
        c = e.dxf.get('color', 7)
        if t == 'INSERT':
            mm = e.matrix44() @ m  # ezdxf: row-vector convention, child then parent
            collect(doc, e.dxf.name, mm, out)
            continue
        if t == 'LINE':
            a = m.transform(e.dxf.start); b = m.transform(e.dxf.end)
            out.setdefault(c, []).append(f'M{r(a.x)} {r(-a.y)}L{r(b.x)} {r(-b.y)}')
        elif t in ('CIRCLE', 'ARC'):
            # 円弧は折れ線化（ネスト変換の倍率・回転にも対応するため）
            cen, rad = e.dxf.center, e.dxf.radius
            if t == 'CIRCLE': sa, ea = 0.0, 360.0
            else:
                sa, ea = e.dxf.start_angle, e.dxf.end_angle
                if ea <= sa: ea += 360
            n = max(4, int((ea - sa) / 20) + 1)
            pts = []
            for i in range(n + 1):
                th = math.radians(sa + (ea - sa) * i / n)
                p = m.transform((cen.x + rad * math.cos(th), cen.y + rad * math.sin(th), 0))
                pts.append(f'{r(p.x)} {r(-p.y)}')
            out.setdefault(c, []).append('M' + 'L'.join(pts) + ('Z' if t == 'CIRCLE' else ''))

def main():
    doc = ezdxf.readfile(SRC)
    res = {}
    for n in NAMES:
        out = {}
        collect(doc, n, Matrix44(), out)
        res[n] = [{'c': int(c), 'd': ''.join(ds)} for c, ds in sorted(out.items())]
    sha = hashlib.sha256(open(SRC, 'rb').read()).hexdigest()
    js = ('// 自動生成: tools/extract_symbols.py（編集しない）\n'
          f'// 出典: {SRC}\n// sha256: {sha}\n'
          '// 座標: DXFブロック座標の y を反転（SVG座標）。単位 mm（モデル寸法）。c = DXF色番号(ACI)\n'
          'export const SYMBOLS = ' + json.dumps(res, ensure_ascii=False) + ';\n')
    OUT.write_text(js, encoding='utf8')
    print('wrote', OUT, OUT.stat().st_size, 'bytes', 'sha256', sha)

if __name__ == '__main__':
    main()
