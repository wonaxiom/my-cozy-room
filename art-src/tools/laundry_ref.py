# 세탁기·빨래 건조대 GPT 요청에 첨부할 그림을 만듭니다.
#   laundry-ref.png        지금 게임에 있는 기준 가구 (8배)
#   laundry-washer-box.png 세탁기 상자 밑그림 (3칸)
#   laundry-rack-box.png   빨래 건조대 상자 밑그림 (2칸)
# 가구 1칸 = 2.4픽셀, 바닥선은 가로 2에 세로 1. 분홍 면이 가구의 앞면(오른쪽)입니다.
# 실행: 저장소 맨 위 폴더에서  python3 art-src/tools/laundry_ref.py
from PIL import Image, ImageDraw

OUT = "art-src/guide/"
K = 8  # 확대 배율
U = 2.4  # 가구 1칸의 가로 픽셀
LINE = (58, 42, 36)
FRONT, SIDE, TOP = (250, 203, 211), (226, 225, 232), (245, 240, 228)


def ref():
    names = ["fridge", "hobbangSteamer", "hobbangSteamerBack", "tallBookcase", "tallBookcaseBack", "desk", "stool"]
    ims = [Image.open(f"img/furn/{n}.png").convert("RGBA") for n in names]
    gap = 8
    w = sum(i.width for i in ims) + gap * (len(ims) + 1)
    h = max(i.height for i in ims) + gap * 2
    sheet = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    x = gap
    for i in ims:
        sheet.alpha_composite(i, (x, h - gap - i.height))
        x += i.width + gap
    sheet.convert("RGB").resize((w * K, h * K), Image.NEAREST).save(OUT + "laundry-ref.png")


def boxes(name, a, b, high, cells):
    """a: 왼쪽 옆면 길이(칸), b: 앞면 길이(칸), high: 높이(픽셀)"""
    pad = 10
    cw, ch = (a + b) * U + pad * 2, (a + b) * U / 2 + high + pad * 2
    im = Image.new("RGB", (round(cw * cells * K), round(ch * K)), (255, 255, 255))
    d = ImageDraw.Draw(im)
    for c in range(cells):
        def p(x, y, z):  # x: 앞쪽 꼭짓점에서 왼쪽 뒤로, y: 오른쪽 뒤로
            return ((c * cw + pad + (a - x + y) * U) * K, (ch - pad - (x + y) * U / 2 - z) * K)
        for face, col in [
            ([p(0, 0, 0), p(a, 0, 0), p(a, 0, high), p(0, 0, high)], SIDE),
            ([p(0, 0, 0), p(0, b, 0), p(0, b, high), p(0, 0, high)], FRONT),
            ([p(0, 0, high), p(a, 0, high), p(a, b, high), p(0, b, high)], TOP),
        ]:
            d.polygon(face, fill=col)
            d.line(face + face[:2], fill=LINE, width=K // 2, joint="curve")
    im.save(OUT + name)
    print(name, im.size, "가구 크기 %.0f x %.0f" % ((a + b) * U, (a + b) * U / 2 + high))


ref()
boxes("laundry-washer-box.png", 9, 9, 29, 3)
boxes("laundry-rack-box.png", 8, 16, 28, 2)
