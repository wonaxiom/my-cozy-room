# 붕어빵 미니게임 그림 정리: GPT 시트에서 배경을 지우고 칸을 나눈 뒤 1도트 = 1픽셀로 줄입니다.
# 원본: art-src/bungeoppang/gpt-*.webp (요청문: art-src/guide/gpt-request-bungeoppang.md)
# 결과: img/bungeoppang/*.png
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/bungeoppang_proc.py
# 배경 지우기, 칸 나누기, 도트로 줄이기는 카페 스크립트(cafe_proc.py)의 함수를 함께 씀
import os
import sys
from collections import Counter, deque
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from cafe_proc import alpha_mask, spans, pixelize  # noqa: E402

SRC = "art-src/bungeoppang/"
OUT = "img/bungeoppang/"
FILLINGS = ["red", "cream", "choco", "potato"]

# 한 줄짜리 시트: 파일, 도트 하나의 픽셀 크기, 칸 이름. 같은 줄은 같은 칸 크기에 바닥선을 맞춰 넣음
SHEETS = [
    ("gpt-fish.webp", 20.3, ["fish", *[f"filling-{f}" for f in FILLINGS]]),   # 붕어빵 폭 24도트
    ("gpt-tools.webp", 18, [*[f"tub-{f}" for f in FILLINGS], "trash", "bag"]),  # 속 통 폭 약 16도트
    ("gpt-upgrades.webp", 10, ["mold1", "mold2", "mold3", "fire", "lamp"]),     # 카페 장비 아이콘과 비슷한 크기
]

# 틀 한 칸 (2줄 × 6칸): 손잡이가 칸 밖으로 나와서 빈틈으로 나누지 않고 같은 크기의 칸으로 자름
# 3 × 3 틀이 굽기 화면 철판에 들어가게 틀 몸통이 약 24 × 16도트가 되도록 줄임
# 뒷면 굽는 중(cell-cook2)은 굽는 중(cell-cook)을 위아래로 뒤집어 씀 (손잡이를 축으로 틀을 뒤집은 모습)
CELLS = ("gpt-cells.webp", 14, [(60, 325), (330, 660)], [
    ["cell-empty", "cell-batter", *[f"cell-{f}" for f in FILLINGS]],
    ["cell-cook", "cell-flip", None, "cell-done", "cell-burnt", "cell-locked"],
])


def black_mask(a):
    """검은 배경: 바깥에서부터 이어진 아주 어두운 색만 지움 (진한 갈색 외곽선은 남김)"""
    h, w = a.shape[:2]
    dark = a[:, :, :3].max(2) < 45
    bg = np.zeros((h, w), bool)
    q = deque((y, x) for y in range(h) for x in (0, w - 1) if dark[y, x])
    q.extend((y, x) for x in range(w) for y in (0, h - 1) if dark[y, x])
    for y, x in q: bg[y, x] = True
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and dark[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    return ~bg


def load(fname):
    a = np.array(Image.open(SRC + fname).convert("RGBA")).astype(int)
    m = black_mask(a) if fname == "gpt-tools.webp" else alpha_mask(a)
    return a, m


def pixelize_to(a, tw, th):
    """정해진 크기(tw × th 도트)로 줄임 (가로세로 배율이 조금 달라도 됨, 배경용)"""
    H, W = a.shape[:2]
    px, py = W / tw, H / th
    o = np.zeros((th, tw, 4), np.uint8)
    for j in range(th):
        for i in range(tw):
            c = a[int(j * py):max(int(j * py) + 1, int((j + 1) * py)), int(i * px):max(int(i * px) + 1, int((i + 1) * px)), :3].reshape(-1, 3)
            key = Counter(tuple(v // 20) for v in c).most_common(1)[0][0]
            o[j, i, :3] = c[np.all(c // 20 == key, axis=1)].mean(0)
            o[j, i, 3] = 255
    return o


def biggest_part(o):
    """도트 그림에서 가장 큰 덩어리만 남김 (옆에 떨어진 느낌표 같은 장식 지우기)"""
    h, w = o.shape[:2]
    seen = np.zeros((h, w), bool)
    parts = []
    for y in range(h):
        for x in range(w):
            if o[y, x, 3] and not seen[y, x]:
                part, q = [], deque([(y, x)])
                seen[y, x] = True
                while q:
                    cy, cx = q.popleft(); part.append((cy, cx))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and o[ny, nx, 3] and not seen[ny, nx]:
                                seen[ny, nx] = True; q.append((ny, nx))
                parts.append(part)
    keep = max(parts, key=len)
    out = np.zeros_like(o)
    for y, x in keep: out[y, x] = o[y, x]
    ys, xs = np.nonzero(out[:, :, 3])
    return out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def save(o, name):
    Image.fromarray(o).save(OUT + name + ".png")


def main():
    os.makedirs(OUT, exist_ok=True)

    for fname, p, names in SHEETS:
        a, m = load(fname)
        (y0, y1), = spans(m.any(1), 25)
        cols = spans(m[y0:y1].any(0), 25)  # 칸 사이 빈틈이 좁은 시트가 있어서 25픽셀로 나눔
        assert len(cols) == len(names), (fname, cols)
        cells = []
        for (x0, x1), name in zip(cols, names):
            cm = m[y0:y1, x0:x1]
            ys, xs = np.nonzero(cm)
            cy0, cy1, cx0, cx1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            o = pixelize(a[y0 + cy0:y0 + cy1, x0 + cx0:x0 + cx1], cm[cy0:cy1, cx0:cx1], p)
            cells.append((name, o, cy1))
        # 붕어빵과 속은 칸에 넣지 않고 그림 크기 그대로, 나머지는 같은 칸에 바닥선을 맞춤
        if fname == "gpt-fish.webp":
            for name, o, _ in cells:
                save(o, name)
            print(fname, [(n, o.shape[1], o.shape[0]) for n, o, _ in cells])
            continue
        bottom = max(b for _, _, b in cells)
        cw = max(o.shape[1] for _, o, _ in cells)
        ch = max(o.shape[0] + round((bottom - b) / p) for _, o, b in cells)
        for name, o, b in cells:
            cell = Image.new("RGBA", (cw, ch))
            cell.alpha_composite(Image.fromarray(o), ((cw - o.shape[1]) // 2, ch - o.shape[0] - round((bottom - b) / p)))
            cell.save(OUT + name + ".png")
        print(fname, "칸 크기", (cw, ch), [n for n, _, _ in cells])

    # 틀 한 칸: 같은 크기의 칸으로 잘라서 줄이고, 줄마다 바닥선을 맞춤
    fname, p, row_ys, rows = CELLS
    a, m = load(fname)
    cw = a.shape[1] / 6
    out = {}
    for (y0, y1), names in zip(row_ys, rows):
        for i, name in enumerate(names):
            if not name: continue
            x0, x1 = round(i * cw), round((i + 1) * cw)
            out[name] = pixelize(a[y0:y1, x0:x1], m[y0:y1, x0:x1], p)
    o = out["cell-cook"]
    ys = np.nonzero(o[:, :, 3].any(1))[0]
    flip = o.copy()                                  # 빈 줄은 그대로 두고 몸통 줄만 뒤집음 (자리가 같게)
    flip[ys.min():ys.max() + 1] = o[ys.min():ys.max() + 1][::-1]
    out["cell-cook2"] = flip
    w = max(o.shape[1] for o in out.values())
    h = max(o.shape[0] for o in out.values())
    cells = {}
    for name, o in out.items():
        cell = np.zeros((h, w, 4), np.uint8)
        cell[h - o.shape[0]:, (w - o.shape[1]) // 2:(w - o.shape[1]) // 2 + o.shape[1]] = o
        cells[name] = cell
    # 모든 칸에서 비어 있는 아래 줄과 위 줄은 잘라 냄 (바닥선은 모든 칸이 같게)
    used = np.any([c[:, :, 3] > 0 for c in cells.values()], axis=0)
    ys = np.nonzero(used.any(1))[0]
    for name, cell in cells.items():
        save(cell[ys.min():ys.max() + 1], name)
    h = ys.max() - ys.min() + 1
    print(fname, "칸 크기", (w, h), list(out))

    # 단체 손님: 키 56도트 (모자 방울 포함), 옆의 느낌표는 지움
    a, m = load("gpt-guest-group.webp")
    ys, xs = np.nonzero(m)
    a, m = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    o = biggest_part(pixelize(a, m, a.shape[0] / 56))
    save(o, "guest-group")
    print("guest-group 크기", (o.shape[1], o.shape[0]))

    # 주문 화면 배경: 280 × 120
    a = np.array(Image.open(SRC + "gpt-bg.webp").convert("RGBA")).astype(int)
    save(pixelize_to(a, 280, 120), "bg")

    # 카운터: 주황 천막 벽은 빼고 나무 판부터. 가로 280으로 줄이고, 화면 아래까지(82도트) 맨 아래 줄을 늘여 채움
    a, m = load("gpt-counter.webp")
    (y0, y1), = spans(m.any(1), 30)
    (cx0, cx1), (rx0, rx1) = spans(m[y0:y1].any(0), 30)
    wood = 298  # 나무 판 윗면이 시작하는 줄 (둥근 모서리 뒤의 주황 벽이 보이지 않게)
    c = a[wood:y1, cx0 + 14:cx1 - 14]
    o = pixelize_to(c, 280, round(c.shape[0] * 280 / c.shape[1]))
    o = np.concatenate([o, np.repeat(o[-1:], 82 - o.shape[0], 0)]) if o.shape[0] < 82 else o[:82]
    save(o, "counter")
    # 진열대 (식힘망): 가로 110도트
    rm = m[y0:y1, rx0:rx1]
    ys, xs = np.nonzero(rm)
    r = a[y0 + ys.min():y0 + ys.max() + 1, rx0 + xs.min():rx0 + xs.max() + 1]
    o = pixelize(r, rm[ys.min():ys.max() + 1, xs.min():xs.max() + 1], r.shape[1] / 110)
    save(o, "rack")
    print("counter", (280, 82), "rack", (o.shape[1], o.shape[0]))

    # 굽기 화면 배경: 아래 서랍 판은 잘라 내고 140 × 100 (세로를 조금 늘임)
    a = np.array(Image.open(SRC + "gpt-brew-bg.webp").convert("RGBA")).astype(int)
    save(pixelize_to(a[:960], 140, 100), "brew-bg")
    print("brew-bg", (140, 100))


# ---- 팥과 초코 구분 ----
# 받은 그림은 팥과 초코가 거의 같은 붉은 갈색 덩어리라 작은 주문서에서 헷갈림.
# 팥은 자줏빛 빨강으로 바꾸고, 초코 아이콘은 판초콜릿 조각 모양으로 직접 그림. 속 통과 틀 속 그림은 속 부분만 색을 바꿈
def shift_filling(name, dh, sm, vm):
    import colorsys
    path = OUT + name + ".png"
    a = np.array(Image.open(path).convert("RGBA")).astype(float) / 255
    for y, x in zip(*np.nonzero(a[:, :, 3])):
        h, s, v = colorsys.rgb_to_hsv(*a[y, x, :3])
        if name.startswith("filling-") or ((h > 0.93 or h < 0.06) and s > 0.3 and 0.3 < v < 0.62):  # 속 통·틀은 붉은 갈색 속만 (더 어두운 외곽선은 그대로)
            a[y, x, :3] = colorsys.hsv_to_rgb((h + dh) % 1, min(1, s * sm), min(1, v * vm))
    save((a * 255).round().astype(np.uint8), name)


def choco_bar():
    # 13 × 10 판초콜릿 조각: 외곽선, 몸통, 칸 나눔 선, 칸마다 윗면 빛
    o = np.zeros((10, 13, 4), np.uint8)
    o[1:10, 0:13] = (58, 32, 22, 255)
    o[2:9, 1:12] = (104, 60, 40, 255)
    o[2:9, 4] = o[2:9, 8] = o[5, 1:12] = (72, 40, 26, 255)
    for x, y in [(1, 2), (5, 2), (9, 2), (1, 6), (5, 6), (9, 6)]:
        o[y, x] = (150, 96, 66, 255)
    save(o, "filling-choco")


def separate_red_choco():
    for n in ("filling-red", "tub-red", "cell-red"):
        shift_filling(n, -0.05, 1.25, 1.05)    # 팥: 자줏빛 빨강
    for n in ("tub-choco", "cell-choco"):
        shift_filling(n, 0.0, 0.75, 0.7)       # 초코: 더 어둡고 덜 붉게
    choco_bar()


if __name__ == "__main__":
    main()
    separate_red_choco()
