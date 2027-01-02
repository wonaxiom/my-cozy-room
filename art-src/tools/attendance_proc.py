# 출석 보상 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 방 크기로 줄입니다.
# 원본: art-src/attendance/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮, 1/3 크기)
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/attendance_proc.py
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from japanese_proc import same_size  # noqa: E402

SRC = "art-src/attendance/"
OUT = "img/furn/"

# 시트: (파일, 도트 크기, 칸마다 가구 이름, ver.세밀 폭)
SHEETS = [
    # 12월 이달의 가구: 하늘색 켜짐·꺼짐(20개 보상), 금색 켜짐·꺼짐(개근 보상)
    ("gpt-snowlamp.webp", 10, ["snowLamp", "snowLamp-off", "snowLampGold", "snowLampGold-off"], 22),
]


def main():
    os.makedirs(OUT + "s", exist_ok=True)
    for fname, p, names, width in SHEETS:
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
        for name, d, sm in zip(names, same_size(details), same_size(simples)):
            d.save(OUT + name + ".png")
            sm.save(OUT + "s/" + name + ".png")
            print(name, "세밀", d.size, "하찮", sm.size)


if __name__ == "__main__":
    main()
