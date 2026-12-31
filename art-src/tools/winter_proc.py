# 겨울 간식 세트 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/winter/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮)
# 가구 1칸 = 2.4픽셀이라 ver.세밀 폭은 data.js size의 (가로 + 세로) × 2.4 근처로 맞춥니다.
# ver.하찮 난로는 1/3로 줄이면 철망과 주전자가 뭉개져서 도트를 직접 찍습니다.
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
            fix_knob(d).save(OUT + name + ".png")
            print(name, "세밀", d.size)
    save_rows("oilStove", STOVE, STOVE_ON)
    save_rows("oilStove-off", STOVE, STOVE_OFF)


if __name__ == "__main__":
    main()
