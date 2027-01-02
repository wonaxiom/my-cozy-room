# 과자 세트 ver.하찮 그림 다듬기
# sweets_proc.py가 ver.세밀 그림을 1/3로 줄이면 외곽선이 끊기고 잔무늬(소용돌이, 웨이퍼 격자)가 뭉개집니다.
# 그래서 sweets_proc.py를 돌린 뒤 이 스크립트로 아래 그림을 다시 만듭니다.
#   - 막대사탕 스탠드(켜짐·꺼짐), 웨이퍼 책장: 도트를 직접 찍어서 새로 그림
#   - 컵케이크 펫 쿠션(3색), 롤케이크 소파(앞·뒤): 튀어나온 점을 지우고 외곽선을 이어 줌
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/sweets_proc.py && python3 art-src/tools/sweets_simple_fix.py
import numpy as np
from PIL import Image

OUT = "img/furn/s/"
OUTLINE = (92, 52, 34)


def save(name, rows, pal):
    h, w = len(rows), len(rows[0])
    a = np.zeros((h, w, 4), np.uint8)
    for y, row in enumerate(rows):
        assert len(row) == w, (name, y, row)
        for x, ch in enumerate(row):
            if ch != ".":
                a[y, x, :3] = pal[ch]
                a[y, x, 3] = 255
    Image.fromarray(a).save(OUT + name + ".png")
    print(name, w, h)


# ---- 막대사탕 스탠드 (6 × 10) ----
# 위 5줄: 동그란 사탕(빨강·크림 빗금 줄무늬, 작아서 소용돌이 대신), 가운데 3줄: 막대, 아래 2줄: 받침
CANDY = [
    ".RRCC.",
    "RRCCRR",
    "RCCRRC",
    "CCRRCC",
    ".RRCC.",
    "..WG..",
    "..WG..",
    "..WG..",
    ".BBBB.",
    ".DDDD.",
]
CANDY_ON = {"R": (238, 104, 104), "C": (255, 238, 196), "W": (250, 246, 238), "G": (212, 204, 196),
            "B": (246, 226, 196), "D": (206, 172, 140)}
CANDY_OFF = dict(CANDY_ON, R=(206, 84, 108), C=(236, 214, 206))


# ---- 웨이퍼 책장 (14 × 24) ----
# 아이소메트릭 상자를 면마다 칠함: 왼쪽 옆면(웨이퍼 층과 크림 줄), 앞면(웨이퍼 틀, 책 두 칸), 윗면(초코 크림)
WAFER = {"O": OUTLINE, "S": (214, 148, 74), "F": (240, 186, 102), "T": (250, 208, 128), "K": (252, 242, 222),
         "D": (150, 94, 50), "C": (112, 62, 40), "c": (156, 96, 60),
         "g": (112, 152, 72), "y": (236, 192, 82), "r": (202, 78, 72), "b": (90, 122, 178), "w": (242, 236, 218)}
BOOKS = "gyrbwgr"  # 칸마다 왼쪽부터 책 색 (앞면 안쪽 7줄)


def wafer_rows():
    w, h = 14, 24
    g = [["."] * w for _ in range(h)]

    # 윗면 네 모서리: 왼쪽 (0, 6.5), 앞 (5, 9), 오른쪽 (14, 4.5), 뒤 (9, 2). 모든 선이 가로 2칸에 세로 1칸
    def top_edge(x):    # 옆면·앞면이 시작하는 줄 (윗면 아래 선)
        cx = x + 0.5
        return round(6.5 + cx * 0.5) if cx <= 5 else round(9 - (cx - 5) * 0.5)

    def back_line(cx):  # 윗면 위 선
        return 6.5 - cx * 0.5 if cx <= 9 else 2 + (cx - 9) * 0.5

    for x in range(w):
        top = top_edge(x)
        for y in range(h):
            if back_line(x + 0.5) <= y + 0.5 and y < top:
                g[y][x] = "T"
        if x < 5:  # 왼쪽 옆면: 웨이퍼 층 사이 크림 줄
            for k in range(13):
                g[top + k][x] = "K" if k in (3, 6, 9) else "S"
        else:      # 앞면: 웨이퍼 틀, 책 두 칸, 칸마다 아래에 크림 줄
            for k in range(14):
                g[top + k][x] = "F"
            if 6 <= x <= 12:
                for k0 in (2, 8):
                    g[top + k0][x] = "D"
                    for k in range(1, 4):
                        g[top + k0 + k][x] = BOOKS[x - 6]
                    g[top + k0 + 4][x] = "K"
    # 초코 크림 (윗면 가운데에 한 덩이)
    for x, y, ch in [(7, 2, "C"), (6, 3, "C"), (7, 3, "c"), (8, 3, "C"), (5, 4, "C"), (6, 4, "C"), (7, 4, "c"),
                     (8, 4, "C"), (9, 4, "C"), (6, 5, "C"), (7, 5, "C"), (8, 5, "C")]:
        g[y][x] = ch
    rows = ["".join(r) for r in g]
    return outline(rows)


def outline(rows):
    """칠한 영역의 가장자리(바깥과 닿은 칸)를 외곽선으로. 초코 크림은 그대로"""
    h, w = len(rows), len(rows[0])
    g = [list(r) for r in rows]
    for y in range(h):
        for x in range(w):
            if rows[y][x] in ".Cc":
                continue
            edge = any(not (0 <= y + dy < h and 0 <= x + dx < w) or rows[y + dy][x + dx] == "."
                       for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if edge:
                g[y][x] = "O"
    return ["".join(r) for r in g]


# ---- 줄인 그림 외곽선 다듬기 (컵케이크, 소파) ----
def tidy(name):
    """튀어나온 점과 빈 구멍을 정리하고, 바깥과 닿은 칸을 외곽선으로 다시 칠함.
    안쪽에 섞여 들어온 외곽선 색 점은 주변 색으로 바꿈"""
    a = np.array(Image.open(OUT + name + ".png").convert("RGBA")).astype(int)
    m = a[:, :, 3] > 0
    h, w = m.shape

    def nb(mm, y, x):
        return sum(1 for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1))
                   if 0 <= y + dy < h and 0 <= x + dx < w and mm[y + dy, x + dx])

    for _ in range(2):
        m2 = m.copy()
        for y in range(h):
            for x in range(w):
                n = nb(m, y, x)
                if m[y, x] and n <= 1:
                    m2[y, x] = False          # 혼자 튀어나온 점
                elif not m[y, x] and n >= 3:
                    m2[y, x] = True           # 움푹 들어간 칸
        m = m2
    dark = (a[:, :, :3].sum(2) < 330)
    out = a.copy()
    for y in range(h):
        for x in range(w):
            if not m[y, x]:
                out[y, x] = 0
                continue
            edge = nb(m, y, x) < 4
            if edge:
                out[y, x, :3] = OUTLINE
            elif dark[y, x] or a[y, x, 3] == 0:
                # 안쪽의 외곽선 색 점, 새로 채운 칸: 위아래좌우의 밝은 색 평균
                cs = [a[y + dy, x + dx, :3] for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1))
                      if 0 <= y + dy < h and 0 <= x + dx < w and a[y + dy, x + dx, 3] and not dark[y + dy, x + dx]]
                if cs:
                    out[y, x, :3] = np.mean(cs, 0)
            out[y, x, 3] = 255
    Image.fromarray(out.astype(np.uint8)).save(OUT + name + ".png")
    print(name, "외곽선 정리")


def main():
    save("candyLamp", CANDY, CANDY_ON)
    save("candyLamp-off", CANDY, CANDY_OFF)
    save("waferBookcase", wafer_rows(), WAFER)
    for name in ["cupcakeBed", "cupcakeBed_mint", "cupcakeBed_choco", "rollSofa", "rollSofaBack"]:
        tidy(name)


if __name__ == "__main__":
    main()
