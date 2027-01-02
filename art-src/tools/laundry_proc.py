# 빨래 세트 그림 정리: GPT 시트에서 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/laundry/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮)
# ver.하찮은 1/3로 줄이면 유리문과 봉이 뭉개져서 도트를 직접 찍습니다.
# 요청문: art-src/guide/gpt-request-laundry.md
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/laundry_proc.py
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from japanese_proc import same_size  # noqa: E402

SRC = "art-src/laundry/"
OUT = "img/furn/"
# 시트: (파일, 칸마다 이름, ver.세밀 폭 = (가로 + 세로) × 2.4)
SHEETS = [
    ("gpt-washer.png", ["washer", "washer-on", "washerBack"], 43),
    ("gpt-rack.png", ["laundryRack", "laundryRack-on"], 58),
]


def glass(img):
    """돌아가는 세탁기의 유리 안쪽 자리: 물 색에서 시작해 어두운 테두리를 만날 때까지"""
    px = img.load()
    cx, cy = next((x, y) for y in range(img.height) for x in range(img.width)
                  if px[x, y][3] and px[x, y][2] > px[x, y][0] + 40)
    seen, todo = set(), [(cx, cy)]
    while todo:
        x, y = todo.pop()
        r, g, b, a = px[x, y]
        beige = 0 <= r - g < 40 and 0 <= g - b < 30 and r < 235  # 문 테두리 색
        if (x, y) in seen or not a or beige:
            continue
        seen.add((x, y))
        todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    return seen


def washer_cells(idle, on):
    """멈춤과 돌아가는 중이 유리 안쪽만 다르게 (몸체는 한 그림을 같이 씀). 빨래가 위로 올라간 둘째 그림도 만듦"""
    g = glass(on)
    assert 120 < len(g) < 260, len(g)
    off, on2 = on.copy(), on.copy()
    sx = min(x for x, _ in g) + max(x for x, _ in g)
    sy = min(y for _, y in g) + max(y for _, y in g)
    for x, y in g:
        off.putpixel((x, y), idle.getpixel((x, y)))
        if (sx - x, sy - y) in g:
            on2.putpixel((x, y), on.getpixel((sx - x, sy - y)))  # 반 바퀴 돌린 모습
        elif on.getpixel((x, y))[2] < 170 or on.getpixel((x, y))[0] > 200:
            on2.putpixel((x, y), (108, 136, 166, 255))  # 마주 보는 점이 없는 가장자리는 물 색
    return off, on2


# ---- ver.하찮 세탁기 (14 × 19) ----
# 가운데가 앞 모서리인 상자. 앞면(오른쪽)은 (모서리에서 떨어진 칸 u, 바닥에서 올라온 칸 v)로 적음
W_PAL = {"T": (252, 238, 222), "L": (216, 196, 184), "F": (244, 226, 208), "E": (150, 122, 112), "r": (176, 152, 142), "k": (140, 112, 104)}
GLASS = {
    "washer": ["ddd", "ddl", "dld", "ldd"],
    "washer-on": ["bbw", "bwb", "wyy", "ppy"],
    "washer-on2": ["ypp", "yyw", "bwb", "wbb"],
}
G_PAL = {"d": (112, 92, 92), "l": (156, 136, 132), "b": (104, 142, 184), "w": (236, 244, 250), "p": (232, 138, 156), "y": (240, 200, 100)}


def small_washer(name):
    a = np.zeros((19, 14, 4), np.uint8)
    back = name == "washerBack"
    for x in range(14):
        k = (6 - x) // 2 if x < 7 else (x - 7) // 2
        b = 18 - k
        for y in range(k, b + 1):
            a[y, x] = (*W_PAL["T" if y < b - 11 else "L" if x < 7 else "F"], 255)
        a[b, x, :3] = W_PAL["E"]
        if x in (0, 13):
            a[k + 1:b, x, :3] = W_PAL["r"]
        if x < 7:
            continue
        u = x - 7
        for v in range(1, 11):
            c = None
            if back:
                c = W_PAL["k"] if (u, v) in ((3, 6), (4, 6), (4, 5), (4, 4), (3, 3), (3, 2)) else None
            elif 1 <= u <= 5 and 2 <= v <= 7:
                if 2 <= u <= 4 and 3 <= v <= 6:
                    c = G_PAL[GLASS[name][6 - v][u - 2]]
                elif not (u in (1, 5) and v in (2, 7)):
                    c = W_PAL["r"]
            elif v == 10 and u in (1, 2, 4):
                c = W_PAL["k"] if u == 4 else W_PAL["r"]
            if c:
                a[b - v, x, :3] = c
    return a


# ---- ver.하찮 빨래 건조대 (20 × 18) ----
R_PAL = {"c": (255, 244, 228), "s": (150, 112, 96), "n": (226, 152, 92),
         "p": (244, 166, 172), "q": (216, 128, 140), "y": (252, 228, 184), "b": (148, 184, 224), "B": (114, 150, 198)}


def small_rack(hung):
    a = np.zeros((18, 20, 4), np.uint8)

    def dot(x, y, c):
        a[y, x] = (*R_PAL[c], 255)

    def rod(x0, y0, n):  # 오른쪽 위로 가로 2칸에 세로 1칸씩, 아래에 그늘 한 줄
        for i in range(n):
            dot(x0 + i, y0 - i // 2 + 1, "s")
        for i in range(n):
            dot(x0 + i, y0 - i // 2, "c")

    def legs(x, y):  # X자 다리 (짧은 옆면 쪽)
        for i, (l, r) in enumerate(((0, 5), (1, 4), (2, 3), (2, 3), (1, 4), (0, 5), (0, 5))):
            dot(x + l, y + i, "s")
            dot(x + r, y + i + 1, "c" if i < 6 else "n")
        dot(x, y + 6, "n")

    legs(14, 5)
    legs(0, 8)
    rod(1, 7, 13)
    rod(3, 8, 13)
    rod(6, 9, 13)
    for i in range(6):  # 짧은 틀
        dot(i + 1, 7 + i // 2, "c")
        dot(13 + i, 1 + i // 2, "c")
    for x, y in ((0, 7), (6, 10), (13, 1), (19, 3)):
        dot(x, y, "n")
    if hung:
        for x, y0, y1, c in ((8, 6, 10, "y"), (9, 6, 9, "y"), (10, 5, 9, "y"), (13, 3, 8, "b"), (14, 3, 7, "b"), (15, 2, 7, "B")):
            for y in range(y0, y1):
                dot(x, y, c)
        for y, row in enumerate(("..pp.", "ppppp", "pppqp", ".ppq.", ".ppq.", ".ppq.")):
            for x, c in enumerate(row):
                if c != ".":
                    dot(8 + x, 8 + y, c)
        for x, y in ((16, 5), (16, 6), (16, 7), (17, 7)):
            dot(x, y, "y")
    return a


def main():
    for fname, names, width in SHEETS:
        a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
        m = alpha_mask(a)
        (y0, y1), = spans(m.any(1), 30)
        cols = spans(m[y0:y1].any(0), 30)
        assert len(cols) == len(names), (fname, cols)
        cells = dict(zip(names, same_size([pixelize(a[y0:y1, p:q], m[y0:y1, p:q], (q - p) / width) for p, q in cols])))
        if "washer" in cells:
            cells["washer"], cells["washer-on2"] = washer_cells(cells["washer"], cells["washer-on"])
        for name, img in cells.items():
            img.save(OUT + name + ".png")
            s = Image.fromarray(small_washer(name) if name.startswith("washer") else small_rack(name.endswith("-on")))
            s.save(OUT + "s/" + name + ".png")
            print(name, "세밀", img.size, "하찮", s.size)


if __name__ == "__main__":
    main()
