# 인형의 집 세트 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/dollhouse/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮, 1/3 크기)
# 가구 1칸 = 2.4픽셀이라 ver.세밀 폭은 data.js size의 (가로 + 세로) × 2.4 근처로 맞춥니다.
# 요청문: art-src/guide/gpt-request-dollhouse.md
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/dollhouse_proc.py
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageOps

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from japanese_proc import same_size  # noqa: E402

SRC = "art-src/dollhouse/"
OUT = "img/furn/"

# 시트: (파일, 도트 크기 어림, 칸마다 가구 이름(None은 쓰지 않는 칸), ver.세밀 폭, 칸 크기 맞추기, 좌우 뒤집기)
SHEETS = [
    ("gpt-heart-chair-front.webp", 14, ["heartChair"], 34, True, False),
    ("gpt-heart-chair-v1.webp", 14, [None, "heartChairBack"], 34, True, False),  # 왼쪽 칸은 방향이 맞지 않아 안 씀
    ("gpt-lace-table.webp", 14, ["laceTable"], 48, True, False),
    ("gpt-ribbon-lamp.webp", 12, ["ribbonLamp", "ribbonLamp-off"], 24, True, False),
    ("gpt-heart-vanity.webp", 12, ["heartVanity"], 60, True, False),
    ("gpt-doll-wardrobe.webp", 14, ["dollWardrobe"], 58, True, False),
    ("gpt-ribbon-bed.webp", 8, ["ribbonBed", "ribbonBedBack"], 96, False, False),
]


def checker_mask(a):
    """GPT가 투명 대신 그려 넣은 회색·흰색 체크무늬 배경을 바깥에서부터 지움.
    그림은 진한 외곽선으로 둘러싸여 있어서 안쪽(거울 등)까지 번지지 않음"""
    rgb = a[:, :, :3]
    bg_like = (rgb.min(2) > 190) & (rgb.max(2) - rgb.min(2) < 12)
    h, w = bg_like.shape
    bg = np.zeros((h, w), bool)
    q = deque()
    for y in range(h):
        for x in (0, w - 1):
            if bg_like[y, x]:
                bg[y, x] = True; q.append((y, x))
    for x in range(w):
        for y in (0, h - 1):
            if bg_like[y, x] and not bg[y, x]:
                bg[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and bg_like[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    return ~bg


def main():
    os.makedirs(OUT + "s", exist_ok=True)
    for fname, p, names, width, same, flip in SHEETS:
        a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
        m = alpha_mask(a)
        if m.mean() > 0.9:  # 흰 배경이 아니라 체크무늬 배경
            m = checker_mask(a)
        (y0, y1), = spans(m.any(1), int(p * 3))
        cols = spans(m[y0:y1].any(0), int(p * 3))
        assert len(cols) == len(names), (fname, cols)
        details, simples, keep = [], [], []
        for (x0, x1), name in zip(cols, names):
            if name is None:
                continue
            cm = m[y0:y1, x0:x1]
            ys, xs = np.nonzero(cm)
            ca = a[y0 + ys.min():y0 + ys.max() + 1, x0 + xs.min():x0 + xs.max() + 1]
            cm = cm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            details.append(pixelize(ca, cm, ca.shape[1] / width))
            simples.append(pixelize(ca, cm, ca.shape[1] / max(4, round(width / 3))))
            keep.append(name)
        if same:
            details, simples = same_size(details), same_size(simples)
        else:
            details = [Image.fromarray(o) for o in details]
            simples = [Image.fromarray(o) for o in simples]
        for name, d, sm in zip(keep, details, simples):
            if flip:
                d, sm = ImageOps.mirror(d), ImageOps.mirror(sm)
            d.save(OUT + name + ".png")
            sm.save(OUT + "s/" + name + ".png")
            print(name, "세밀", d.size, "하찮", sm.size)


if __name__ == "__main__":
    main()
