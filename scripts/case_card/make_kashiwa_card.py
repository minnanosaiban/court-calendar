"""柏市GH傷害致死事件の手作り Twitterカード（1200x630／正方形1200x1200）。make_amagai_card.py と同じ配色・フォント。
使い方: python make_kashiwa_card.py <public/fontsのパス> <出力png> [<正方形png>]"""
import sys
from PIL import Image, ImageDraw, ImageFont

FONTS, OUT = sys.argv[1], sys.argv[2]
BG, PAPER, INK, RED, GRAY, FAINT, RING = "#f3f2ee", "#fcfbf6", "#221f1a", "#b93226", "#6b695f", "#a8a59a", "#dedbd3"
MIN_B = FONTS + "/ShipporiMincho-Bold.ttf"
GO_M = FONTS + "/ZenKakuGothicNew-Medium.ttf"
GO_R = FONTS + "/ZenKakuGothicNew-Regular.ttf"
F = lambda p, s: ImageFont.truetype(p, s)
SS = 2


def stamp(size):
    s = size * 3
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = int(s * 0.07)
    d.rounded_rectangle((w, w, s - w, s - w), radius=int(s * 0.2), outline=RED, width=w)
    d.text((s / 2, s * 0.52), "傍聴", font=F(MIN_B, int(s * 0.36)), fill=RED, anchor="mm")
    im = im.rotate(-4, resample=Image.BICUBIC, expand=False)
    return im.resize((size, size), Image.LANCZOS)


def text(img, xy, t, font, fill, anchor="la", spacing=0):
    d = ImageDraw.Draw(img)
    x, y = xy
    if not spacing:
        d.text(xy, t, font=font, fill=fill, anchor=anchor)
        return x + d.textlength(t, font=font)
    for ch in t:
        d.text((x, y), ch, font=font, fill=fill, anchor=anchor)
        x += d.textlength(ch, font=font) + spacing
    return x


def runs(img, xy, parts, font, anchor="ls"):
    """[(文字列, 色), ...] を横に並べる"""
    x, y = xy
    for t, col in parts:
        x = text(img, (x, y), t, font, col, anchor=anchor)
    return x


def label(img, xy, t, s):
    f = F(MIN_B, 34 * s)
    d0 = ImageDraw.Draw(img)
    pad_x, pad_y, sp = 22 * s, 10 * s, 4 * s
    tw = sum(d0.textlength(c, font=f) + sp for c in t) - sp
    w, h = int(tw + pad_x * 2), int(f.size + pad_y * 2)
    tile = Image.new("RGBA", (w + 20, h + 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(tile)
    d.rounded_rectangle((10, 10, 10 + w, 10 + h), radius=8 * s, outline=RED, width=4 * s)
    text(tile, (10 + pad_x, 10 + h / 2), t, f, RED, anchor="lm", spacing=sp)
    tile = tile.rotate(3, resample=Image.BICUBIC, expand=True)
    img.paste(tile, xy, tile)


def dateline(d, img, L, base, big, small, s, parts):
    x = L
    for t, fnt, gap in parts:
        d.text((x, base), t, font=fnt, fill=INK, anchor="ls")
        x += d.textlength(t, font=fnt) + gap * s


def main():
    W, H, s = 1200, 630, SS
    img = Image.new("RGBA", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    m = 40 * s
    d.rounded_rectangle((m, m, W * s - m, H * s - m), radius=28 * s, fill=PAPER, outline=RING, width=2 * s)
    L = m + 56 * s
    R = W * s - m - 56 * s
    B = H * s - m - 40 * s

    label(img, (L - 10, m + 30 * s), "初公判", s)
    fl = F(GO_M, 24 * s)
    flow = [("起訴", FAINT), ("  →  ", FAINT), ("初公判", RED), ("  →  ", FAINT), ("判決は後日", FAINT)]
    fw = sum(d.textlength(t, font=fl) for t, _ in flow)
    runs(img, (R - fw, m + 74 * s), flow, fl)

    ft = F(MIN_B, 52 * s)
    y = m + 112 * s
    for line in ["千葉県柏市の障害者グループホーム", "傷害致死事件"]:
        text(img, (L, y), line, ft, INK)
        y += int(52 * s * 1.3)

    fh = F(GO_M, 28 * s)
    y += 22 * s
    runs(img, (L, y + 28 * s), [("入居者の男性（当時19歳）が亡くなった事件の", GRAY), ("刑事裁判", RED), ("。", GRAY)], fh)

    big, small = F(MIN_B, 88 * s), F(MIN_B, 44 * s)
    base = y + 138 * s
    dateline(d, img, L, base, big, small, s,
             [("2026", small, 4), ("年", small, 18), ("12", big, 0), ("月", small, 8), ("7", big, 0),
              ("日", small, 26), ("月曜日", small, 36), ("10:00", big, 0)])

    fp = F(GO_M, 32 * s)
    y2 = base + 54 * s
    text(img, (L, y2), "千葉地裁 201法廷　裁判員裁判", fp, GRAY, anchor="ls")
    text(img, (L, y2 + 46 * s), "7日・8日・9日の3日間開かれます", F(MIN_B, 34 * s), RED, anchor="ls", spacing=3 * s)

    fb = F(MIN_B, 34 * s)
    name, sp = "応援傍聴ナビ", 3 * s
    tw = sum(d.textlength(c, font=fb) + sp for c in name) - sp
    ic, gap = 52 * s, 14 * s
    x0 = R - tw - gap - ic
    st = stamp(ic)
    img.paste(st, (int(x0), int(B - ic)), st)
    text(img, (x0 + ic + gap, B - ic / 2), name, fb, INK, anchor="lm", spacing=sp)
    img.convert("RGB").resize((W, H), Image.LANCZOS).save(OUT, optimize=True)


def main_square(out):
    W = H = 1200
    s = SS
    img = Image.new("RGBA", (W * s, H * s), BG)
    d = ImageDraw.Draw(img)
    m = 60 * s
    d.rounded_rectangle((m, m, W * s - m, H * s - m), radius=36 * s, fill=PAPER, outline=RING, width=2 * s)
    L = m + 72 * s
    R = W * s - m - 72 * s
    B = H * s - m - 60 * s

    label(img, (L - 10, m + 56 * s), "初公判", int(s * 1.25))
    fl = F(GO_M, 28 * s)
    runs(img, (L, m + 160 * s), [("起訴", FAINT), (" → ", FAINT), ("初公判", RED), (" → ", FAINT), ("判決は後日", FAINT)], fl)

    ft = F(MIN_B, 62 * s)
    y = m + 200 * s
    for line in ["千葉県柏市の", "障害者グループホーム", "傷害致死事件"]:
        text(img, (L, y), line, ft, INK)
        y += int(62 * s * 1.3)

    fh = F(GO_M, 34 * s)
    y += 20 * s
    runs(img, (L, y + 34 * s), [("入居者の男性（当時19歳）が", GRAY)], fh)
    runs(img, (L, y + 34 * s + 50 * s), [("亡くなった事件の", GRAY), ("刑事裁判", RED), ("。", GRAY)], fh)

    big, small = F(MIN_B, 120 * s), F(MIN_B, 56 * s)
    base = y + 285 * s
    text(img, (L, base - 130 * s), "2026年", F(MIN_B, 40 * s), GRAY, anchor="ls")
    dateline(d, img, L, base, big, small, s, [("12", big, 0), ("月", small, 10), ("7", big, 0), ("日", small, 30), ("月曜日", small, 0)])
    base2 = base + 130 * s
    dateline(d, img, L, base2, big, small, s, [("10:00", big, 24), ("開廷", small, 0)])

    y2 = base2 + 70 * s
    text(img, (L, y2), "千葉地裁 201法廷　裁判員裁判", F(GO_M, 38 * s), GRAY, anchor="ls")
    text(img, (L, y2 + 62 * s), "7日・8日・9日の3日間開廷", F(MIN_B, 40 * s), RED, anchor="ls", spacing=3 * s)

    fb = F(MIN_B, 40 * s)
    name, sp = "応援傍聴ナビ", 4 * s
    tw = sum(d.textlength(c, font=fb) + sp for c in name) - sp
    ic, gap = 62 * s, 16 * s
    x0 = R - tw - gap - ic
    st = stamp(ic)
    img.paste(st, (int(x0), int(B - ic)), st)
    text(img, (x0 + ic + gap, B - ic / 2), name, fb, INK, anchor="lm", spacing=sp)
    img.convert("RGB").resize((W, H), Image.LANCZOS).save(out, optimize=True)


main()
if len(sys.argv) > 3:
    main_square(sys.argv[3])
