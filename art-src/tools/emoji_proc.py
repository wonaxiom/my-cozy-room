"""몽글 이모티콘: GPT에서 받은 8프레임 그림을 대화용 움직이는 WebP로 만듦.

쓰는 법 (저장소 맨 위 폴더에서):
    python3 art-src/tools/emoji_proc.py art-src/emoji/monggle-hi monggle-hi
    python3 art-src/tools/emoji_proc.py 시트그림.webp monggle-hi --cols 2 --rows 4

- 입력은 프레임 PNG 여러 장이 든 폴더(이름 순서대로) 또는 한 장에 칸으로 나뉜 그림(왼쪽 위부터 가로로 읽음)
- 배경: 진짜 투명이면 그대로, 흰색·회색 체크무늬로 그려져 있으면 색이 없는 밝은 부분을 지움
  (몽글 몸은 따뜻한 크림색이라 지워지지 않음)
- 위치: GPT가 준 프레임은 보통 같은 자리에 맞춰져 있어서 그대로 씀 (몸을 흔드는 움직임도 살림)
  프레임마다 크게 어긋나 있을 때만 --align 으로 머리(귀) 가운데와 발바닥 높이를 맞춤
- 결과: img/emoji/<이름>.webp (128 × 128, 움직이는 WebP), 확인용 펼친 그림 art-src/emoji/<이름>/preview.png
"""
import argparse
import os
import sys

from PIL import Image

SIZE = 128          # 저장 크기 (대화창에서는 64 × 64로 보여 줌, 고해상도 화면에서도 선명하게)
MARGIN = 0.06       # --align 일 때 그림 둘레 여백 (그림 크기 대비)
INSET = 0.05        # 맞추지 않을 때 원본 칸 둘레에서 잘라 낼 비율 (모든 이모티콘이 같은 크기로 보이게)
FRAME_MS = 120      # 한 프레임 보여 주는 시간


def load_frames(src, cols, rows):
    if os.path.isdir(src):
        names = sorted(n for n in os.listdir(src) if n.lower().endswith((".png", ".webp")) and n != "preview.png")
        return [Image.open(os.path.join(src, n)).convert("RGBA") for n in names]
    sheet = Image.open(src).convert("RGBA")
    w, h = sheet.size
    cw, ch = w / cols, h / rows
    return [sheet.crop((round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch)))
            for r in range(rows) for c in range(cols)]


def clear_background(im):
    """색이 없는(회색·흰색) 밝은 점 중 그림 바깥과 이어진 것만 투명하게.
    (몸 안쪽의 비슷한 색 점은 남김) 외곽선과 반쯤 섞인 점은 조금 투명하게."""
    px = im.load()
    w, h = im.size

    def is_bg(x, y):
        r, g, b, a = px[x, y]
        return a == 0 or (max(r, g, b) - min(r, g, b) <= 14 and (r + g + b) / 3 >= 150)

    seen = bytearray(w * h)
    stack = [(x, y) for x in range(w) for y in (0, h - 1)] + [(x, y) for y in range(h) for x in (0, w - 1)]
    while stack:
        x, y = stack.pop()
        i = y * w + x
        if seen[i] or not is_bg(x, y):
            continue
        seen[i] = 1
        if x > 0: stack.append((x - 1, y))
        if x < w - 1: stack.append((x + 1, y))
        if y > 0: stack.append((x, y - 1))
        if y < h - 1: stack.append((x, y + 1))

    for y in range(h):
        for x in range(w):
            if not seen[y * w + x]:
                continue
            r, g, b, a = px[x, y]
            light = (r + g + b) / 3
            # 밝은 배경은 지우고, 외곽선과 섞인 점은 어두울수록 남김
            keep = 0.0 if light >= 200 else (200 - light) / 50
            px[x, y] = (r, g, b, int(a * max(0.0, min(1.0, keep))))
    return im


def anchor(im):
    """맞출 기준점: (머리 가운데 x, 발바닥 y). 효과(주황 선)는 빼고 외곽선(진한 갈색)만 봄."""
    px = im.load()
    w, h = im.size
    pts = []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 128 and r < 120 and g < 90 and b < 80:
                pts.append((x, y))
    if not pts:
        return w / 2, h
    top = min(p[1] for p in pts)
    bottom = max(p[1] for p in pts)
    head = [p[0] for p in pts if p[1] <= top + (bottom - top) * 0.3]
    return (min(head) + max(head)) / 2, bottom


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("name")
    ap.add_argument("--cols", type=int, default=2)
    ap.add_argument("--rows", type=int, default=4)
    ap.add_argument("--align", action="store_true", help="프레임마다 머리 가운데와 발바닥 높이를 맞춤")
    args = ap.parse_args()

    # 진짜 투명 배경이면 그대로 쓰고, 배경이 그려져 있을 때만 지움
    frames = [f if f.getchannel("A").getextrema()[0] == 0 else clear_background(f)
              for f in load_frames(args.src, args.cols, args.rows)]
    anchors = [anchor(f) for f in frames] if args.align else [(0, 0)] * len(frames)
    ax = sum(a[0] for a in anchors) / len(anchors)
    ay = max(a[1] for a in anchors)

    if not args.align:
        # 원본 칸을 그대로 같은 비율로 줄임 → 이모티콘끼리 몽글 크기가 같음
        w = max(f.width for f in frames)
        side_i = int(round(w * (1 - 2 * INSET)))
        cx = cy = w / 2
    else:
        side_i, cx, cy = fit_box(frames, anchors, ax, ay)

    out = []
    for f, (x, y) in zip(frames, anchors):
        canvas = Image.new("RGBA", (side_i, side_i), (0, 0, 0, 0))
        ox = int(round(side_i / 2 - cx + (ax - x)))
        oy = int(round(side_i / 2 - cy + (ay - y)))
        canvas.alpha_composite(f, (max(0, ox), max(0, oy)), (max(0, -ox), max(0, -oy)))
        out.append(canvas.resize((SIZE, SIZE), Image.LANCZOS))
    save(out, args.name)


def fit_box(frames, anchors, ax, ay):
    """기준점을 같은 자리에 두고 겹쳤을 때 모든 프레임이 들어가는 정사각형 (크기, 가운데 x, 가운데 y)"""
    boxes = []
    for f, (x, y) in zip(frames, anchors):
        bb = f.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
        dx, dy = ax - x, ay - y
        boxes.append((bb[0] + dx, bb[1] + dy, bb[2] + dx, bb[3] + dy))
    left = min(b[0] for b in boxes)
    top = min(b[1] for b in boxes)
    right = max(b[2] for b in boxes)
    bottom = max(b[3] for b in boxes)
    side = max(right - left, bottom - top) * (1 + 2 * MARGIN)
    return int(round(side)), (left + right) / 2, (top + bottom) / 2


def save(out, name):
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    dst = os.path.join(root, "img", "emoji", name + ".webp")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    out[0].save(dst, save_all=True, append_images=out[1:], duration=FRAME_MS, loop=0, lossless=False, quality=90, method=6)

    prev_dir = os.path.join(root, "art-src", "emoji", name)
    os.makedirs(prev_dir, exist_ok=True)
    strip = Image.new("RGBA", (SIZE * len(out), SIZE), (250, 248, 245, 255))
    for i, f in enumerate(out):
        strip.alpha_composite(f, (i * SIZE, 0))
    strip.save(os.path.join(prev_dir, "preview.png"))
    print(dst, os.path.getsize(dst), "bytes,", len(out), "frames")


if __name__ == "__main__":
    sys.exit(main())
