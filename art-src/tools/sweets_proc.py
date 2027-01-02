# 과자 세트 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/sweets/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮, 1/3 크기)
# 가구 1칸 = 2.4픽셀이라 ver.세밀 폭은 data.js size의 (가로 + 세로) × 2.4 근처로 맞춥니다.
# 요청문: art-src/guide/gpt-request-sweets.md
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/sweets_proc.py
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from japanese_proc import same_size  # noqa: E402

SRC = "art-src/sweets/"
OUT = "img/furn/"

# 시트: (파일, 도트 크기 어림, 칸마다 가구 이름, ver.세밀 폭, 칸 크기 맞추기)
# 칸 크기 맞추기: 색 변형·켜짐 꺼짐처럼 바꿔 그리는 칸은 같은 크기로. 소파 앞뒤 그림은 따로
SHEETS = [
    ("gpt-macaron.webp", 11, ["macaronStool", "macaronStool_mint", "macaronStool_vanilla"], 29, True),
    ("gpt-cookie-rug.webp", 11, ["cookieRug"], 86, True),
    ("gpt-candy-lamp.png", 14, ["candyLamp", "candyLamp-off"], 19, True),
    ("gpt-cupcake-bed.webp", 8, ["cupcakeBed", "cupcakeBed_mint", "cupcakeBed_choco"], 43, True),
    ("gpt-wafer-bookcase.webp", 13, ["waferBookcase"], 43, True),
    ("gpt-roll-sofa.webp", 8, ["rollSofa", "rollSofaBack"], 82, False),
]


def main():
    os.makedirs(OUT + "s", exist_ok=True)
    for fname, p, names, width, same in SHEETS:
        a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
        m = alpha_mask(a)
        (y0, y1), = spans(m.any(1), int(p * 3))
        cols = spans(m[y0:y1].any(0), int(p * 3))
        assert len(cols) == len(names), (fname, cols)
        details, simples = [], []
        for (x0, x1), name in zip(cols, names):
            cm = m[y0:y1, x0:x1]
            ys, xs = np.nonzero(cm)
            ca = a[y0 + ys.min():y0 + ys.max() + 1, x0 + xs.min():x0 + xs.max() + 1]
            cm = cm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            details.append(pixelize(ca, cm, ca.shape[1] / width))
            simples.append(pixelize(ca, cm, ca.shape[1] / max(4, round(width / 3))))
        if same:
            details, simples = same_size(details), same_size(simples)
        else:
            details = [Image.fromarray(o) for o in details]
            simples = [Image.fromarray(o) for o in simples]
        for name, d, sm in zip(names, details, simples):
            d.save(OUT + name + ".png")
            sm.save(OUT + "s/" + name + ".png")
            print(name, "세밀", d.size, "하찮", sm.size)


if __name__ == "__main__":
    main()
