# 엔티크 가구 각도 바로잡기: 다시 받은 GPT 그림으로 앞쪽·뒤쪽 그림을 바꿉니다.
# 원본: art-src/antique_fix/  결과: img/furn/(ver.세밀), img/furn/s/(ver.하찮, 1/3 크기)
# 요청문: art-src/guide/gpt-request-antique-fix.md
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/antique_fix_proc.py
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, pixelize, spans  # noqa: E402
from dollhouse_proc import checker_mask  # noqa: E402

SRC = "art-src/antique_fix/"
OUT = "img/furn/"

# 시트: (파일, 도트 크기 어림, 칸마다 가구 이름, ver.세밀 폭)
SHEETS = [
    ("gpt-vanity.webp", 12, ["vanity", "vanityBack"], 60),
    ("gpt-wardrobe.webp", 12, ["wardrobe", "wardrobeBack"], 58),
    ("gpt-grandfather-clock.webp", 12, ["grandfatherClock", "grandfatherClockBack"], 29),
]


def main():
    for fname, p, names, width in SHEETS:
        if not os.path.exists(SRC + fname):
            continue
        a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
        m = alpha_mask(a)
        if m.mean() > 0.9:  # 흰 배경이 아니라 체크무늬 배경
            m = checker_mask(a)
        (y0, y1), = spans(m.any(1), int(p * 3))
        cols = spans(m[y0:y1].any(0), int(p * 3))
        assert len(cols) == len(names), (fname, cols)
        for (x0, x1), name in zip(cols, names):
            cm = m[y0:y1, x0:x1]
            ys, xs = np.nonzero(cm)
            ca = a[y0 + ys.min():y0 + ys.max() + 1, x0 + xs.min():x0 + xs.max() + 1]
            cm = cm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            d = Image.fromarray(pixelize(ca, cm, ca.shape[1] / width))
            s = Image.fromarray(pixelize(ca, cm, ca.shape[1] / max(4, round(width / 3))))
            d.save(OUT + name + ".png")
            s.save(OUT + "s/" + name + ".png")
            print(name, "세밀", d.size, "하찮", s.size)


if __name__ == "__main__":
    main()
