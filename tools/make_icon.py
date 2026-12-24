# -*- coding: utf-8 -*-
"""生成应用图标：渐变圆角方块 + 白色「译」字 + 星光。输出 assets/icon.png 与 assets/icon.ico"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
os.makedirs(OUT, exist_ok=True)
S = 1024


def make_gradient(size, c0, c1, c2):
    g = Image.new("RGB", (size, size))
    px = g.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            if t < 0.5:
                k = t * 2
                col = tuple(int(c0[i] + (c1[i] - c0[i]) * k) for i in range(3))
            else:
                k = (t - 0.5) * 2
                col = tuple(int(c1[i] + (c2[i] - c1[i]) * k) for i in range(3))
            px[x, y] = col
    return g


def star(cx, cy, s, alpha=255):
    pts = [(0, -s), (0.26 * s, -0.26 * s), (s, 0), (0.26 * s, 0.26 * s),
           (0, s), (-0.26 * s, 0.26 * s), (-s, 0), (-0.26 * s, -0.26 * s)]
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(layer).polygon([(cx + x, cy + y) for x, y in pts], fill=(255, 255, 255, alpha))
    return layer


def main():
    grad = make_gradient(256, (79, 70, 229), (124, 92, 246), (168, 85, 247)).resize((S, S), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=232, fill=255)
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    base.paste(grad, (0, 0), mask)

    # 顶部柔光
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([-160, -260, 620, 380], fill=(255, 255, 255, 46))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    glow.putalpha(Image.composite(glow.getchannel("A"), Image.new("L", (S, S), 0), mask))
    base = Image.alpha_composite(base, glow)

    font = None
    for name in ("msyhbd.ttc", "msyh.ttc", "simhei.ttf", "simsun.ttc"):
        p = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", name)
        if os.path.exists(p):
            font = ImageFont.truetype(p, 650)
            break
    if font is None:
        font = ImageFont.load_default()

    glyph = "译"
    tmp = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.text((S // 2 - 18, S // 2 - 6), glyph, font=font, fill=(255, 255, 255, 255), anchor="mm")
    # 阴影
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shadow.paste((30, 20, 90, 110), (0, 0), tmp.getchannel("A"))
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    shadow = Image.composite(shadow, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask)
    base = Image.alpha_composite(base, shadow)
    base.alpha_composite(tmp)

    # 星光
    base = Image.alpha_composite(base, star(790, 235, 78, 240))
    base = Image.alpha_composite(base, star(880, 330, 32, 220))

    # 顶部高光描边
    edge = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(edge).rounded_rectangle([3, 3, S - 4, S - 4], radius=230, outline=(255, 255, 255, 38), width=6)
    base = Image.alpha_composite(base, edge)

    png = base.resize((512, 512), Image.LANCZOS)
    png.save(os.path.join(OUT, "icon.png"))
    base.save(os.path.join(OUT, "icon.ico"), format="ICO",
              sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)])
    print("icon written:", os.path.join(OUT, "icon.ico"))


if __name__ == "__main__":
    main()
