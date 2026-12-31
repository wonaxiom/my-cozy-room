# 겨울 간식 세트 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/winter/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮)
# 가구 1칸 = 2.4픽셀이라 ver.세밀 폭은 data.js size의 (가로 + 세로) × 2.4 근처로 맞춥니다.
# ver.하찮은 1/3로 줄이면 철망·호빵·붕어빵이 뭉개져서 도트를 직접 찍습니다.
# 요청문: art-src/guide/gpt-request-winter.md
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/winter_proc.py
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from japanese_proc import same_size  # noqa: E402

SRC = "art-src/winter/"
OUT = "img/furn/"

# 시트: (파일, 도트 크기 어림, 칸마다 가구 이름, ver.세밀 폭)
SHEETS = [
    ("gpt-stove.webp", 9.5, ["oilStove", "oilStove-off"], 29),
    ("gpt-hobbang.webp", 8, ["hobbangSteamer", "hobbangSteamerBack"], 34),
    ("gpt-bungeo-plate.png", 17, ["bungeoPlate"], 26),
]

# ---- ver.하찮 등유 난로 (10 × 18) ----
# 위 6줄: 주전자, 2줄: 윗판, 6줄: 유리와 철망, 4줄: 기름통과 받침
STOVE = [
    "...HHHH...",
    "...K..K...",
    "...KGGK...",
    ".KGYYGGK..",
    "..KGGGGK..",
    ".TTKKKKTT.",
    "OTTTTTTTTO",
    ".OOOOOOOO.",
    ".O.CCCC.O.",
    ".OaabbaaO.",
    ".OTTTTTTO.",
    ".OabccbaO.",
    ".ObcddcbO.",
    ".OTTTTTTO.",
    ".OCCCCDDO.",
    "OTCCCCDDTO",
    "OTTTTTTTTO",
    ".OO....OO.",
]
STOVE_PAL = {
    "O": (74, 46, 42), "H": (74, 46, 42), "T": (120, 86, 82), "K": (104, 66, 34),
    "G": (206, 154, 84), "Y": (246, 214, 142), "C": (240, 224, 206), "D": (212, 186, 166),
}
STOVE_ON = dict(STOVE_PAL, a=(222, 108, 50), b=(232, 122, 52), c=(250, 176, 74), d=(255, 232, 140))
STOVE_OFF = dict(STOVE_PAL, a=(98, 66, 62), b=(90, 60, 56), c=(90, 60, 56), d=(116, 76, 54))


# ---- ver.하찮 붕어빵 접시 (10 × 6) ----
PLATE = [
    "..FFF..F..",
    ".FEFFFFF..",
    "WDDFFFD.FW",
    "WWFEFFFFFW",
    ".SDFFFDSF.",
    "..SSSSSS..",
]
PLATE_PAL = {"F": (244, 170, 72), "E": (110, 62, 34), "D": (196, 114, 42), "W": (250, 234, 214), "S": (222, 192, 168)}


# ---- ver.하찮 호빵 찜기 (12 × 20) ----
# 앞 모서리가 5번째 칸인 아이소메트릭 상자. 칸(세로줄)마다 아래에서부터 받침장 → 빨간 띠 → 유리 → 지붕 순서로 칠함
def steamer_rows(back):
    w, h = 12, 20
    g = [["."] * w for _ in range(h)]
    for x in range(w):
        left = x < 5
        b = 18 - ((5 - x) // 2 if left else (x - 5) // 2)  # 바닥선 (가로 2칸에 세로 1칸)
        for y in range(b - 3, b + 1):
            g[y][x] = "c" if left else "C"
        g[b - 4][x] = "r" if left else "R"
        frame = x in (0, 4, 11)
        # 유리 안: 위아래 두 단, 단마다 호빵 (윗줄은 한 칸, 아랫줄은 두 칸)
        for k in range(7):
            y = b - 11 + k
            if frame:
                g[y][x] = "r"
            elif back and not left:
                g[y][x] = "C"
            elif k in (3, 6):
                g[y][x] = "s"
            else:
                bun = x in (1, 2, 5, 6, 8, 9)
                yellow = (x in (8, 9)) == (k < 3) if not left else k > 3
                g[y][x] = "a" if not bun or k == 0 else "y" if yellow else "w"
        g[b - 12][x] = g[b - 13][x] = "r" if left else "R"
        top = 3 - x // 2 if x < 6 else 0 if x < 8 else (x - 6) // 2
        for y in range(top, b - 13):
            g[y][x] = "T"
    for x, y in ((0, 17), (4, 19), (5, 19), (11, 16)):
        g[y][x] = "f"
    return ["".join(r) for r in g]


STEAMER_PAL = {
    "T": (236, 116, 116), "R": (216, 84, 88), "r": (188, 66, 74), "C": (244, 226, 208), "c": (224, 200, 182),
    "a": (246, 200, 116), "s": (206, 160, 118), "w": (255, 248, 232), "y": (255, 224, 104), "f": (82, 52, 48),
}


def fix_knob(img):
    """줄이면서 깨진 앞면 손잡이를 동그랗게 다시 찍음 (4 × 4, 가운데)"""
    x, y = img.width // 2 - 2, 43
    ring, face = (150, 112, 98, 255), (246, 232, 216, 255)
    base = img.getpixel((x - 2, y + 1))
    for dy in range(-1, 6):
        for dx in range(-1, 5):
            if 0 <= dy < 4 and 0 <= dx < 4:
                edge = dx in (0, 3) or dy in (0, 3)
                corner = dx in (0, 3) and dy in (0, 3)
                img.putpixel((x + dx, y + dy), base if corner else ring if edge else face)
            elif dy >= 0:
                img.putpixel((x + dx, y + dy), base)
    return img


def save_rows(name, rows, pal):
    a = np.zeros((len(rows), len(rows[0]), 4), np.uint8)
    for y, row in enumerate(rows):
        assert len(row) == len(rows[0]), (name, y, row)
        for x, ch in enumerate(row):
            if ch != ".":
                a[y, x] = (*pal[ch], 255)
    Image.fromarray(a).save(OUT + "s/" + name + ".png")
    print(name, "하찮", a.shape[1::-1])


def main():
    for fname, p, names, width in SHEETS:
        a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
        m = alpha_mask(a)
        (y0, y1), = spans(m.any(1), int(p * 3))
        cols = spans(m[y0:y1].any(0), int(p * 3))
        assert len(cols) == len(names), (fname, cols)
        details = [pixelize(a[y0:y1, x0:x1], m[y0:y1, x0:x1], (x1 - x0) / width) for x0, x1 in cols]
        for name, d in zip(names, same_size(details)):
            if name.startswith("oilStove"):
                fix_knob(d)
            d.save(OUT + name + ".png")
            print(name, "세밀", d.size)
    save_rows("oilStove", STOVE, STOVE_ON)
    save_rows("oilStove-off", STOVE, STOVE_OFF)
    save_rows("hobbangSteamer", steamer_rows(False), STEAMER_PAL)
    save_rows("hobbangSteamerBack", steamer_rows(True), STEAMER_PAL)
    save_rows("bungeoPlate", PLATE, PLATE_PAL)


if __name__ == "__main__":
    main()
